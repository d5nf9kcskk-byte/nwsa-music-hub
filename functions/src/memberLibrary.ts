/**
 * A member's own library (#reader-library, personnel orgs;
 * docs/reader-library.md): the server's half. The `memberLibrary` function
 * (personnelIndex.ts) finds out who is asking, then calls one of these.
 *
 * Why a server at all: a Storage rule may read two Firestore documents and
 * telling an active player takes both, so no rule can count a quota. So the
 * bytes go straight to Storage, but only onto a ticket this file wrote
 * (`begin`: a `pending` file doc, after the quota was summed in a
 * transaction), and they count as the member's file only once this file has
 * looked at them (`commit`: real size, a PDF's first bytes, its sha256).
 * Delete, and a piece sent to a colleague, are here too, because they touch
 * bytes and another member's space, which no client may.
 *
 * Plain values only in what is written (no FieldValue, Timestamp or
 * FieldPath): the rules proof hands in a `db` from another copy of the Admin
 * SDK (the same care as grantSectionWriter in memberPart.ts).
 */
import { createHash, randomInt } from 'node:crypto';
import type { Firestore, DocumentData, QueryDocumentSnapshot, Transaction } from 'firebase-admin/firestore';
import {
  FILE_ID, MAX_FILES, MAX_FILE_BYTES, MAX_WAITING, OFFER_MS, PENDING_MS, QUOTA_BYTES, SENDS_A_DAY, cleanMeta, libraryPath, mb, sendable,
} from '../../src/shared/library.ts';
import { NOT_AUDIO, audioKind, audioPath, cleanRecording, isAudioType, recordingPath, type AudioType } from '../../src/shared/libraryAudio.ts';
import { IMAGE_ID, isStroke, markImagePath } from '../../src/director/member/markings.ts';
import { FIRST, MAX_EVER, MAX_OWN, liveOwn, ownPath, readOwn } from '../../src/director/member/ownLayers.ts';
import { partKey } from './memberPart.ts';
import { isMemberEntry, playerEnded } from './memberToken.ts';
import { displayName } from '../../src/shared/personName.ts';

/** Who is asking: their library's owner id (a roster id, or `staff:<uid>`), their account, and the name a colleague is shown. */
export interface LibraryCaller { owner: string; uid: string; name: string }

type LibFile = {
  exists(): Promise<[boolean]>;
  getMetadata(): Promise<[{ size?: string | number; contentType?: string; metadata?: Record<string, unknown> | null }, ...unknown[]]>;
  download(opts?: { decompress?: boolean }): Promise<[Buffer]>;
  delete(opts?: { ignoreNotFound?: boolean; ifGenerationMatch?: number | string }): Promise<unknown>;
  copy(dest: string): Promise<unknown>;
  setMetadata(meta: Record<string, unknown>): Promise<unknown>;
};
export type LibraryBucket = { file(path: string): LibFile; getFiles(query: { prefix: string }): Promise<[{ name: string; metadata?: { timeCreated?: string; generation?: string | number; metadata?: Record<string, unknown> } }[], ...unknown[]]> };

export type Refusal = { status: 400 | 403 | 404 | 409 | 410 | 413 | 415 | 429; message: string };
type Ok<T> = { status: 200 } & T;
export const no = (status: Refusal['status'], message: string): Refusal => ({ status, message });

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const newId = () => Array.from({ length: 20 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const filesOf = (db: Firestore, owner: string) => db.collection(`library/${owner}/files`);
export const recordingsOf = (db: Firestore, owner: string) => db.collection(`library/${owner}/recordings`);
const WHICH = 'Which piece?';
const LATE = 'That upload ran out of time. Add the piece again.';

/**
 * An object as the library keeps it: no link (the download token Firebase's
 * own upload leaves), and nothing of the uploader's choosing riding on it: a
 * download filename, an encoding, cache words, custom keys. A copy carries
 * its source's, so a sent piece is made plain again. Not best effort: a
 * piece that cannot be made plain is not checked in.
 */
export async function plain(f: LibFile): Promise<void> {
  const [meta] = await f.getMetadata();
  const custom = Object.fromEntries(Object.keys(meta.metadata ?? {}).map(k => [k, null]));
  await f.setMetadata({ contentDisposition: null, contentEncoding: null, cacheControl: null, contentLanguage: null, metadata: { ...custom, firebaseStorageDownloadTokens: null } });
}

/**
 * A download link is taken off (security review, 2026-12-14). The owner of an
 * object the rules let them read can ask Storage for a link to it, and that
 * link needs no sign-in: it would go on opening the piece after they left the
 * roster. Checking a piece in takes any link off; this takes off one made
 * since, on every sweep (each import, and the clock). The app never
 * asks for one, so nothing of the app's stops working.
 */
async function unlink(bucket: LibraryBucket, o: { name: string; metadata?: { metadata?: Record<string, unknown> } }): Promise<void> {
  if (o.metadata?.metadata?.firebaseStorageDownloadTokens) await plain(bucket.file(o.name)).catch(() => {});
}

/** The bytes one record holds room for: the piece, and the audio attached to it (#reader-longtail), ready or still arriving. */
const held = (d: QueryDocumentSnapshot) => (Number(d.get('size')) || 0) + (Number(d.get('audio.size')) || 0);

/** All of one member's space, read inside the transaction that takes some: pieces, the audio on them, and recordings (#reader-recordings) count toward one quota. */
async function space(tx: Transaction, db: Firestore, owner: string) {
  const ownerRef = db.doc(`library/${owner}`);
  const [own, files, recordings] = await Promise.all([tx.get(ownerRef), tx.get(filesOf(db, owner)), tx.get(recordingsOf(db, owner))]);
  const raised = own.get('quota') as unknown;
  return {
    ownerRef, files, recordings,
    quota: typeof raised === 'number' && raised > 0 ? raised : QUOTA_BYTES,
    used: [...files.docs, ...recordings.docs].reduce((n, d) => n + held(d), 0),
  };
}

/**
 * A place in the member's library, taken inside one transaction: every file
 * doc of theirs is read (ready, pending and copying all count), and the new
 * doc is written only if the count and the bytes still fit. The owner doc is
 * read and written too, so two of these at once cannot both fit the last
 * megabyte.
 */
export async function reserve(db: Firestore, caller: LibraryCaller, size: number, doc: DocumentData, now: number): Promise<Refusal | { fileId: string }> {
  const fileId = newId();
  return db.runTransaction(async tx => {
    const { ownerRef, files, quota, used } = await space(tx, db, caller.owner);
    if (files.size >= MAX_FILES) return no(409, `Your library holds ${MAX_FILES} pieces, which is all it can. Delete one first.`);
    if (used + size > quota) return no(413, `Your library is full: ${mb(used)} of ${mb(quota)} used, and this piece is ${mb(size)}. Delete something first.`);
    tx.set(ownerRef, { at: now }, { merge: true });
    tx.set(filesOf(db, caller.owner).doc(fileId), { ...doc, uid: caller.uid, size, at: now, exp: now + PENDING_MS });
    return { fileId };
  });
}

/** The member's marks and settings for one path (`markings/{owner}/parts/{key}` and its pages). */
const marksRef = (db: Firestore, owner: string, path: string) => db.doc(`markings/${owner}/parts/${partKey(path)}`);
/** The member's own layers on one path (#reader-own-layers), deleted ones too: each but the first is a marks space of its own, and only the settings doc names it. */
const ownLayers = async (db: Firestore, owner: string, path: string) => readOwn((await marksRef(db, owner, path).get()).get('prefs.own'));
/** ...and the ones they show, the lowest first: what "Send my marks too" sends. */
const shownLayers = async (db: Firestore, owner: string, path: string) => liveOwn(await ownLayers(db, owner, path)).filter(l => !l.hidden).slice(-MAX_OWN).reverse();

/**
 * One file gone, in the order that leaves nothing behind (security review,
 * 2026-12-14): the record first, because it is the upload's ticket and
 * while it stands bytes can still land; then the bytes, the member's marks
 * on them, and the bytes once more for an upload already on its way.
 * The record is not deleted first but made a `gone` one, and deleted last
 * (2026-12-14, Phase 6): a `gone` record is no ticket, no client shows it,
 * and it holds no room, yet if this function dies half way the record is
 * still there to say so, and the next sweep (`exp: 0`) finishes the job.
 * Deleted first, a death here left the marks behind with nothing to name them.
 * The recordings kept with the piece (#reader-recordings; the key is
 * pieceKeyOf's) go while that record stands, for the same reason: a row that
 * is still there is kept by every sweep.
 */
export async function gone(db: Firestore, bucket: LibraryBucket, owner: string, fileId: string): Promise<void> {
  const path = libraryPath(owner, fileId);
  const ref = filesOf(db, owner).doc(fileId);
  await ref.set({ state: 'gone', exp: 0 });
  await bucket.file(path).delete({ ignoreNotFound: true });
  // The layers they added go first: the settings doc that names them goes with the first layer's marks, so a run that dies here finds them again.
  for (const l of (await ownLayers(db, owner, path)).filter(l => l.id !== FIRST).slice(0, MAX_EVER)) await db.recursiveDelete(marksRef(db, owner, ownPath(path, l.id)));
  await db.recursiveDelete(marksRef(db, owner, path));
  await bucket.file(path).delete({ ignoreNotFound: true });
  await dropRecordings(db, bucket, owner, (await recordingsOf(db, owner).where('piece', '==', `lib/${fileId}`).get()).docs);
  await ref.delete();
}

/** How many stale tickets one sweep clears at a time. One after another, 500 of them held their owner's next import for minutes. */
const SWEEP_AT_ONCE = 25;

/**
 * Uploads let in and never finished, and copies that failed: past their time
 * they go, and the room comes back. Then bytes with no record at all (a
 * function that died half way): nothing counts them, so nothing keeps them.
 * The objects are listed BEFORE the records are read: an object's record is
 * written before its bytes, so one listed here with no record has lost it.
 */
export async function sweep(db: Firestore, bucket: LibraryBucket, owner: string, now: number): Promise<void> {
  await sweepAudio(db, bucket, owner, now);
  await sweepRecordings(db, bucket, owner, now);
  const stale = await filesOf(db, owner).where('exp', '<', now).get();
  const dead = stale.docs.filter(d => d.get('state') !== 'ready');
  for (let i = 0; i < dead.length; i += SWEEP_AT_ONCE) await Promise.all(dead.slice(i, i + SWEEP_AT_ONCE).map(d => gone(db, bucket, owner, d.id)));
  const [objects] = await bucket.getFiles({ prefix: libraryPath(owner, '') });
  if (!objects.length) return;
  const known = new Set((await filesOf(db, owner).select().get()).docs.map(d => d.id));
  for (const o of objects) {
    if (known.has(o.name.slice(o.name.lastIndexOf('/') + 1))) await unlink(bucket, o);
    else await bucket.file(o.name).delete({ ignoreNotFound: true });
  }
}

/**
 * A piece's audio gone (#reader-longtail): the record first, because while it
 * says `pending` it is an upload's ticket; then the bytes. `only`: leave a
 * record that no longer says this (a ticket used, or written again, since it
 * was read).
 */
async function dropAudio(db: Firestore, bucket: LibraryBucket, owner: string, fileId: string, only?: (audio: DocumentData) => boolean): Promise<void> {
  const ref = filesOf(db, owner).doc(fileId);
  const went = await db.runTransaction(async tx => {
    const cur = await tx.get(ref);
    const audio = cur.get('audio') as DocumentData | null | undefined;
    if (!cur.exists) return true;
    if (!audio) return true;
    if (only && !only(audio)) return false;
    tx.update(ref, { audio: null });
    return true;
  });
  if (went) await bucket.file(audioPath(owner, fileId)).delete({ ignoreNotFound: true });
}

/**
 * The audio's own sweep: tickets let in and never used, then bytes no record
 * names. A piece's audio is always at the same path, so "listed before the
 * records are read" does not protect it as it protects a piece (security
 * review, 2026-12-14): between the listing and the delete the member can take
 * the audio off and attach another. So only an object older than any ticket
 * can be goes, and only the very object that was listed (its generation).
 */
async function sweepAudio(db: Firestore, bucket: LibraryBucket, owner: string, now: number): Promise<void> {
  const late = await filesOf(db, owner).where('audio.exp', '<', now).get();
  for (const d of late.docs) await dropAudio(db, bucket, owner, d.id, a => a.state === 'pending' && Number(a.exp) < now);
  const [objects] = await bucket.getFiles({ prefix: audioPath(owner, '') });
  if (!objects.length) return;
  const named = new Set((await filesOf(db, owner).select('audio').get()).docs.filter(d => d.get('audio')).map(d => d.id));
  for (const o of objects) {
    const born = Date.parse(o.metadata?.timeCreated ?? ''), generation = o.metadata?.generation;
    if (named.has(o.name.slice(o.name.lastIndexOf('/') + 1))) { await unlink(bucket, o); continue; }
    if (!(born < now - PENDING_MS) || generation === undefined) continue;
    // Not the listed object any more: it is someone's new upload, and stays.
    await bucket.file(o.name).delete({ ignoreNotFound: true, ifGenerationMatch: generation }).catch(() => {});
  }
}

const LATE_AUDIO = 'That upload ran out of time. Add the recording again.';
/** Which recordings are shared with players (#reader-share, recordingShare.ts): a pointer, by the recording's id. The choice itself is on the recording's row. */
export const shareRef = (db: Firestore, id: string) => db.doc(`recordingShares/${id}`);
export const WHICH_RECORDING = 'Which recording?';
const NO_PIECE = 'That piece is not in your library.';

/**
 * Audio with a piece, step 1 (#reader-longtail; docs/reader-longtail.md):
 * may this member attach an audio file of this size to this piece of theirs?
 * The same quota as the pieces, summed in one transaction; one audio a
 * piece, so one already there gives its room back and is deleted. Yes: the
 * piece's record carries a pending `audio`, the ticket the Storage rule
 * reads. `ticket` names this ticket and no other: the commit must say it, so
 * a commit from a tab whose ticket was replaced checks in nothing (security
 * review, 2026-12-14).
 */
export async function audioBegin(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, body: { fileId?: unknown; size?: unknown; type?: unknown }, now = Date.now(),
): Promise<Refusal | Ok<{ path: string; ticket: string }>> {
  const { fileId, size, type } = body;
  const ticket = newId();
  if (typeof fileId !== 'string' || !FILE_ID.test(fileId)) return no(400, WHICH);
  if (!isAudioType(type)) return no(415, NOT_AUDIO);
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return no(400, 'That file is empty.');
  if (size > MAX_FILE_BYTES) return no(413, `That file is ${mb(size)}. A recording can be ${mb(MAX_FILE_BYTES)} at most.`);
  await sweep(db, bucket, caller.owner, now);
  const refused = await db.runTransaction(async tx => {
    const { ownerRef, files, quota, used: all } = await space(tx, db, caller.owner);
    const piece = files.docs.find(d => d.id === fileId);
    if (!piece || piece.get('state') !== 'ready') return no(404, NO_PIECE);
    // Without the audio this piece has now: it goes when this one is let in.
    const used = all - (Number(piece.get('audio.size')) || 0);
    if (used + size > quota) return no(413, `Your library is full: ${mb(used)} of ${mb(quota)} used, and this recording is ${mb(size)}. Delete something first.`);
    tx.set(ownerRef, { at: now }, { merge: true });
    tx.update(piece.ref, { audio: { state: 'pending', uid: caller.uid, size, type, exp: now + PENDING_MS, n: ticket } });
    return null;
  });
  if (refused) return refused;
  // The one before it: its record is already this ticket, and an upload is refused over an object that is there.
  await bucket.file(audioPath(caller.owner, fileId)).delete({ ignoreNotFound: true });
  return { status: 200, path: audioPath(caller.owner, fileId), ticket };
}

/** Uploaded sound, looked at: its real size against its ticket's and the limit, and an MP3's, MP4's or WAV's own first bytes. A 409 has not arrived yet; anything else refused is to be deleted. */
async function lookAtSound(file: LibFile, room: unknown): Promise<Refusal | { size: number; type: AudioType }> {
  if (!(await file.exists())[0]) return no(409, 'The upload did not finish. Try again.');
  const [meta] = await file.getMetadata();
  const size = Number(meta.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_FILE_BYTES || size > Number(room)) return no(413, `That file is larger than it said. A recording can be ${mb(MAX_FILE_BYTES)} at most.`);
  const [bytes] = await file.download({ decompress: false });
  const type = audioKind(bytes);
  // What the bytes are, and what the object says it is, agree: nothing is stored as one kind and labelled another.
  return bytes.length !== size || !type || meta.contentType !== type ? no(415, NOT_AUDIO) : { size, type };
}

/**
 * Step 3: the bytes are up; look at them, as `commit` looks at a PDF. The
 * real size against the ticket and the limit, and an MP3's, MP4's or WAV's
 * own first bytes. Anything wrong and the object and the ticket go; the
 * piece stays.
 */
export async function audioCommit(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, fileId: unknown, ticket: unknown, now = Date.now(),
): Promise<Refusal | Ok<{ size: number }>> {
  if (typeof fileId !== 'string' || !FILE_ID.test(fileId) || typeof ticket !== 'string' || !FILE_ID.test(ticket)) return no(400, WHICH);
  const ref = filesOf(db, caller.owner).doc(fileId);
  const a = (await ref.get()).get('audio') as DocumentData | null | undefined;
  if (!a) return no(404, LATE_AUDIO);
  if (a.state === 'ready') return { status: 200, size: Number(a.size) || 0 };
  // The ticket this caller was given, and no later one: a second tab may have asked again since, and its bytes are not these.
  const pending = (x: DocumentData) => x.state === 'pending' && x.n === ticket;
  if (!pending(a)) return no(409, 'Another upload of a recording to this piece took this one\'s place.');
  if (Number(a.exp) < now) { await dropAudio(db, bucket, caller.owner, fileId, pending); return no(404, LATE_AUDIO); }
  const file = bucket.file(audioPath(caller.owner, fileId));
  const seen = await lookAtSound(file, a.size);
  if ('status' in seen) {
    if (seen.status !== 409) await dropAudio(db, bucket, caller.owner, fileId, pending);
    return seen;
  }
  const { size, type } = seen;
  await plain(file);
  const done = await db.runTransaction(async tx => {
    const cur = (await tx.get(ref)).get('audio') as DocumentData | null | undefined;
    if (!cur) return false;
    if (cur.state === 'ready') return true;
    if (!pending(cur) || Number(cur.exp) < Date.now()) return false;
    tx.update(ref, { audio: { state: 'ready', size, type, at: now } });
    return true;
  });
  if (!done) { await dropAudio(db, bucket, caller.owner, fileId, pending); return no(404, LATE_AUDIO); }
  return { status: 200, size };
}

/** Take the audio off a piece: its bytes and its record. The piece stays. */
export async function audioRemove(db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, fileId: unknown): Promise<Refusal | Ok<object>> {
  if (typeof fileId !== 'string' || !FILE_ID.test(fileId)) return no(400, WHICH);
  await dropAudio(db, bucket, caller.owner, fileId);
  return { status: 200 };
}

/**
 * One recording gone (#reader-recordings), in `gone`'s order: the record
 * stops being a ticket and leaves every screen first, then the bytes, and the
 * record goes last, so a delete that dies half way is finished by the next
 * sweep. `only`: leave a record that is no longer as it was read. A share
 * (#reader-share) ends in that same first step, and only for a row that is
 * this owner's: the id alone names somebody else's share as well.
 */
async function dropRecording(db: Firestore, bucket: LibraryBucket, owner: string, id: string, only: (r: DocumentData) => boolean = () => true): Promise<void> {
  const ref = recordingsOf(db, owner).doc(id);
  const went = await db.runTransaction(async tx => {
    const cur = (await tx.get(ref)).data();
    if (cur && !only(cur)) return false;
    if (cur) { tx.set(ref, { state: 'gone', exp: 0 }); tx.delete(shareRef(db, id)); }
    return true;
  });
  if (!went) return;
  await bucket.file(recordingPath(owner, id)).delete({ ignoreNotFound: true });
  await ref.delete();
}

/** Several, a few at a time. */
async function dropRecordings(db: Firestore, bucket: LibraryBucket, owner: string, rows: { id: string }[], only?: (r: DocumentData) => boolean): Promise<void> {
  for (let i = 0; i < rows.length; i += SWEEP_AT_ONCE) await Promise.all(rows.slice(i, i + SWEEP_AT_ONCE).map(d => dropRecording(db, bucket, owner, d.id, only)));
}

/**
 * The recordings' sweep: tickets never used and deletes that died half way,
 * then sound no record names. A record is written before its bytes and its id
 * is never used twice, so with the objects listed BEFORE the records are read,
 * one with no record has lost it.
 */
async function sweepRecordings(db: Firestore, bucket: LibraryBucket, owner: string, now: number): Promise<void> {
  const dead = (r: DocumentData) => r.state !== 'ready' && Number(r.exp) < now;
  const late = (await recordingsOf(db, owner).where('exp', '<', now).get()).docs.filter(d => dead(d.data()));
  await dropRecordings(db, bucket, owner, late, dead);
  const [objects] = await bucket.getFiles({ prefix: recordingPath(owner, '') });
  if (!objects.length) return;
  const named = new Set((await recordingsOf(db, owner).select().get()).docs.map(d => d.id));
  for (const o of objects) {
    if (named.has(o.name.slice(o.name.lastIndexOf('/') + 1))) await unlink(bucket, o);
    else await bucket.file(o.name).delete({ ignoreNotFound: true });
  }
}

/**
 * A recording with any piece, step 1 (#reader-recordings;
 * docs/reader-longtail.md): may this member keep this one? As many as they
 * like on a piece, MAX_FILES in all, inside the same quota as their library.
 * Yes: a pending row, the ticket the Storage rule reads. A YouTube row has no
 * bytes, so it is ready at once and has no `path`; its name may be empty (the
 * reader shows YouTube's title, which is never kept here), and one already on
 * the piece is answered with its own row (`had`), never added twice.
 */
export async function recBegin(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, body: Record<string, unknown>, now = Date.now(),
): Promise<Refusal | Ok<{ id: string; path?: string; had?: true }>> {
  const row = cleanRecording(body);
  if (!row) return no(400, 'Give the recording a name.');
  const sound = row.kind !== 'youtube', size = sound ? body.size : 0, type = body.type;
  if (sound && !isAudioType(type)) return no(415, NOT_AUDIO);
  if (typeof size !== 'number' || !Number.isInteger(size) || (sound && size <= 0)) return no(400, 'That file is empty.');
  if (size > MAX_FILE_BYTES) return no(413, `That file is ${mb(size)}. A recording can be ${mb(MAX_FILE_BYTES)} at most.`);
  if (sound) await sweep(db, bucket, caller.owner, now);
  const id = newId();
  const answered = await db.runTransaction(async tx => {
    const { ownerRef, files, recordings, quota, used } = await space(tx, db, caller.owner);
    // A piece of their own library must be there still: one being deleted takes its recordings with it, and this would be left behind.
    if (row.piece.startsWith('lib/') && !files.docs.some(d => row.piece === `lib/${d.id}` && d.get('state') === 'ready')) return no(404, NO_PIECE);
    const had = !sound && recordings.docs.find(d => d.get('kind') === 'youtube' && d.get('piece') === row.piece && d.get('video') === row.video);
    if (had) {
      // A reader from before this still asks for a name, and the one just typed is the one meant.
      if (row.name) tx.update(had.ref, { name: row.name });
      return { status: 200 as const, id: had.id, had: true as const };
    }
    if (recordings.size >= MAX_FILES) return no(409, `You have ${MAX_FILES} recordings, which is the most the Hub keeps for one person. Delete one first.`);
    if (sound && used + size > quota) return no(413, `Your space is full: ${mb(used)} of ${mb(quota)} used, and this recording is ${mb(size)}. Delete something first.`);
    tx.set(ownerRef, { at: now }, { merge: true });
    tx.set(recordingsOf(db, caller.owner).doc(id), { ...row, size, at: now, ...(sound ? { state: 'pending', type, uid: caller.uid, exp: now + PENDING_MS } : { state: 'ready' }) });
    return null;
  });
  if (answered) return answered;
  return { status: 200, id, ...(sound ? { path: recordingPath(caller.owner, id) } : {}) };
}

/** Step 3: the sound is up; look at it (`lookAtSound`). Anything wrong and the object and the row go. */
export async function recCommit(db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, id: unknown, now = Date.now()): Promise<Refusal | Ok<{ size: number }>> {
  if (typeof id !== 'string' || !FILE_ID.test(id)) return no(400, WHICH_RECORDING);
  const ref = recordingsOf(db, caller.owner).doc(id);
  const r = (await ref.get()).data();
  const pending = (x: DocumentData) => x.state === 'pending';
  if (r?.state === 'ready') return { status: 200, size: Number(r.size) || 0 };
  if (!r || !pending(r)) return no(404, LATE_AUDIO);
  if (Number(r.exp) < now) { await dropRecording(db, bucket, caller.owner, id, pending); return no(404, LATE_AUDIO); }
  const file = bucket.file(recordingPath(caller.owner, id));
  const seen = await lookAtSound(file, r.size);
  if ('status' in seen) {
    if (seen.status !== 409) await dropRecording(db, bucket, caller.owner, id, pending);
    return seen;
  }
  await plain(file);
  const done = await db.runTransaction(async tx => {
    const cur = (await tx.get(ref)).data();
    if (cur?.state === 'ready') return true;
    if (!cur || !pending(cur) || Number(cur.exp) < Date.now()) return false;
    tx.set(ref, { ...cleanRecording(cur), at: cur.at, ...seen, state: 'ready' });
    return true;
  });
  if (!done) { await dropRecording(db, bucket, caller.owner, id, pending); return no(404, LATE_AUDIO); }
  return { status: 200, size: seen.size };
}

/** Delete one recording: its row and its sound. The piece, and every other recording, stay. */
export async function recDelete(db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, id: unknown): Promise<Refusal | Ok<object>> {
  if (typeof id !== 'string' || !FILE_ID.test(id)) return no(400, WHICH_RECORDING);
  await dropRecording(db, bucket, caller.owner, id);
  return { status: 200 };
}

/**
 * Every library, on a clock (scripts/aiso-library-sweep.mjs; how often, see its workflow): an upload its
 * owner never checks in does not wait for that owner's next import. The
 * owners are those with a record, and those with only bytes.
 */
export async function sweepAll(db: Firestore, bucket: LibraryBucket, now = Date.now()): Promise<number> {
  const owners = new Set((await db.collection('library').listDocuments()).map(d => d.id));
  for (const root of [libraryPath('', ''), recordingPath('', '')].map(p => p.slice(0, -1))) {
    for (const o of (await bucket.getFiles({ prefix: root }))[0]) owners.add(o.name.slice(root.length).split('/')[0]);
  }
  owners.delete('');
  // ponytail: one owner after another, and one listing of every object; fan out by owner if a run nears its timeout.
  // One library that fails does not stop the rest; the run still fails, so the log says so.
  let failed: unknown;
  for (const owner of owners) await sweep(db, bucket, owner, now).catch(err => { failed ??= err; });
  if (failed) throw failed;
  return owners.size;
}

/** Step 1 of an import: may this member add a PDF of this size? Yes: a ticket the Storage rule will read. */
export async function begin(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, body: { size?: unknown; title?: unknown; composer?: unknown; tags?: unknown; hire?: unknown }, now = Date.now(),
): Promise<Refusal | Ok<{ fileId: string; path: string }>> {
  const meta = cleanMeta(body);
  if (!meta) return no(400, 'Give the piece a title.');
  const size = body.size;
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return no(400, 'That file is empty.');
  if (size > MAX_FILE_BYTES) return no(413, `That file is ${mb(size)}. One piece can be ${mb(MAX_FILE_BYTES)} at most.`);
  await sweep(db, bucket, caller.owner, now);
  const got = await reserve(db, caller, size, { ...meta, state: 'pending' }, now);
  if ('status' in got) return got;
  return { status: 200, fileId: got.fileId, path: libraryPath(caller.owner, got.fileId) };
}

/**
 * Step 3: the bytes are up; look at them. The real size against the ticket
 * and the limit, a PDF's own first bytes (the type a browser names is only a
 * word), and the sha256 the reader checks a kept copy against. Anything
 * wrong and the object and the doc are deleted.
 */
export async function commit(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, fileId: unknown, now = Date.now(),
): Promise<Refusal | Ok<{ sha256: string; size: number }>> {
  if (typeof fileId !== 'string' || !FILE_ID.test(fileId)) return no(400, WHICH);
  const ref = filesOf(db, caller.owner).doc(fileId);
  const snap = await ref.get();
  if (!snap.exists) return no(404, LATE);
  if (snap.get('state') === 'ready') return { status: 200, sha256: String(snap.get('sha256') ?? ''), size: Number(snap.get('size')) || 0 };
  if (snap.get('state') !== 'pending') return no(409, 'That piece is still arriving.');
  // A ticket past its time is the sweep's to remove: checking it in now could hand back a piece the sweep then deletes.
  if (Number(snap.get('exp')) < now) { await gone(db, bucket, caller.owner, fileId); return no(404, LATE); }
  const file = bucket.file(libraryPath(caller.owner, fileId));
  if (!(await file.exists())[0]) return no(409, 'The upload did not finish. Try again.');
  const [meta] = await file.getMetadata();
  const size = Number(meta.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_FILE_BYTES || size > Number(snap.get('size'))) {
    await gone(db, bucket, caller.owner, fileId);
    return no(413, `That file is larger than it said. One piece can be ${mb(MAX_FILE_BYTES)} at most.`);
  }
  // As stored: bytes marked as gzip are not unpacked here (they would be, in memory, before any length test).
  const [bytes] = await file.download({ decompress: false });
  // A PDF starts "%PDF-" (readers allow a little junk before it; this allows none past the first kilobyte).
  if (bytes.length !== size || !bytes.subarray(0, 1024).includes('%PDF-')) {
    await gone(db, bucket, caller.owner, fileId);
    return no(415, 'That file is not a PDF, so it was not added.');
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  await plain(file);
  const done = await db.runTransaction(async tx => {
    const cur = await tx.get(ref);
    if (!cur.exists) return false;
    // Checked in already (the same commit from a second tab): it stands.
    if (cur.get('state') === 'ready') return true;
    if (Number(cur.get('exp')) < Date.now()) return false;
    const { exp: _exp, ...rest } = cur.data() ?? {};
    tx.set(ref, { ...rest, state: 'ready', size, sha256 });
    return true;
  });
  if (!done) { await gone(db, bucket, caller.owner, fileId); return no(404, LATE); }
  return { status: 200, sha256, size };
}

/** Delete one piece: its doc, its bytes, and the member's marks and settings on it (`gone`). The screen asked first. */
export async function remove(db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, fileId: unknown): Promise<Refusal | Ok<object>> {
  if (typeof fileId !== 'string' || !FILE_ID.test(fileId)) return no(400, WHICH);
  await gone(db, bucket, caller.owner, fileId);
  // Its audio goes with it (#reader-longtail), after the record, which was also the audio's ticket. Only a piece
  // deleted here can have any: every other `gone` is of a piece that never became ready. One that lands late is the sweep's.
  await bucket.file(audioPath(caller.owner, fileId)).delete({ ignoreNotFound: true });
  return { status: 200 };
}

/** What every send answers, whether or not the address is a player's: the roster is not the sender's to learn. */
export const SENT_WORDS = 'If that address is on the roster, they will see it in their library.';

/** Is this sha256 a part the Hub posts? Such a file is the orchestra's to hand out, not a member's to send. */
async function isHubPart(db: Firestore, sha256: string): Promise<boolean> {
  // ponytail: every piece is read (a season is a few hundred cards); keep a sha256 index if sends ever get frequent.
  const pieces = await db.collection('repertoire').select('memberParts').get();
  return pieces.docs.some(d => (Array.isArray(d.get('memberParts')) ? d.get('memberParts') as { sha256?: unknown }[] : [])
    .some(m => typeof m?.sha256 === 'string' && m.sha256.toLowerCase() === sha256));
}

/**
 * Offer one of the caller's own pieces to a colleague, by their Hub email.
 * Refused aloud: a piece that arrived by a send, hire or rental music, a part
 * the Hub posts, and more than SENDS_A_DAY in a day. Everything about the
 * recipient is silent: not a player, archived, themself, or already holding
 * MAX_WAITING offers all get the same answer as a send that landed.
 * Nothing is copied here; the recipient's quota is asked only when they accept.
 */
export async function send(
  db: Firestore, caller: LibraryCaller, body: { fileId?: unknown; email?: unknown; marks?: unknown }, now = Date.now(),
): Promise<Refusal | Ok<{ message: string }>> {
  const { fileId, email } = body;
  if (typeof fileId !== 'string' || !FILE_ID.test(fileId)) return no(400, WHICH);
  if (typeof email !== 'string' || email.length > 320 || !/^[^\s@/]+@[^\s@/]+$/.test(email.trim())) return no(400, 'Type the email they use for the Hub.');
  const snap = await filesOf(db, caller.owner).doc(fileId).get();
  const f = snap.data();
  // Its words as the rules let them be stored, cleaned again: they are about to be shown to someone else.
  const meta = cleanMeta(f);
  if (!f || !meta || f.state !== 'ready') return no(404, 'That piece is not in your library.');
  if (f.from) return no(403, 'A piece someone sent you cannot be sent on. Ask them to send it.');
  if (f.hire === true) return no(403, 'This piece is marked as hire or rental music, so it cannot be sent.');
  if (!sendable(f as { state: string })) return no(403, 'That piece cannot be sent.');
  // The day's count first, so a guess at an address costs a send whether or not it lands, and so the read of every
  // piece below (isHubPart) is asked for at most SENDS_A_DAY times a day by one sender (security review, 2026-12-14).
  const day = new Date(now).toISOString().slice(0, 10);
  const ownerRef = db.doc(`library/${caller.owner}`);
  const within = await db.runTransaction(async tx => {
    const own = await tx.get(ownerRef);
    const count = own.get('sentDay') === day ? Number(own.get('sentCount')) || 0 : 0;
    if (count >= SENDS_A_DAY) return false;
    tx.set(ownerRef, { sentDay: day, sentCount: count + 1 }, { merge: true });
    return true;
  });
  if (!within) return no(429, `You have sent ${SENDS_A_DAY} pieces today, which is the most in a day. Try again tomorrow.`);
  if (typeof f.sha256 === 'string' && await isHubPart(db, f.sha256)) return no(403, 'That is a part the Hub hands out, so it cannot be sent this way.');
  const answer = { status: 200 as const, message: SENT_WORDS };
  const entry = (await db.doc(`directors/${email.trim().toLowerCase()}`).get()).data();
  const to = isMemberEntry(entry) && typeof entry.personnelId === 'string' ? entry.personnelId : '';
  if (!to || to.includes('/') || to.startsWith('staff:') || to === caller.owner) return answer;
  if (playerEnded((await db.doc(`personnel/${to}`).get()).data())) return answer;
  const offers = db.collection(`library/${to}/offers`);
  // Offers past their time go here: the screen does not show them, so nobody could clear them, and they must not fill the 30.
  const old = await offers.where('exp', '<=', now).limit(MAX_WAITING * 2).get();
  await Promise.all(old.docs.map(d => d.ref.delete()));
  // One sender holds at most MAX_FROM_ONE of a colleague's waiting places (security review, 2026-12-14): thirty
  // sends from one person would otherwise shut everyone else out of that library until the offers ran out.
  const waiting = (await offers.where('exp', '>', now).select('from').get()).docs;
  if (waiting.length >= MAX_WAITING || waiting.filter(d => d.get('from') === caller.owner).length >= MAX_FROM_ONE) return answer;
  // The layers they show NOW are the ones they are sending (#reader-own-layers), by id and with no name. One they add or
  // show after this is not sent, however long the offer waits.
  const layers = body.marks === true ? (await shownLayers(db, caller.owner, libraryPath(caller.owner, fileId))).map(l => l.id) : [];
  await offers.doc(newId()).set({
    from: caller.owner, fromName: caller.name.slice(0, 100), fileId, title: meta.title, composer: meta.composer,
    size: Number(f.size) || 0, marks: body.marks === true, layers, at: now, exp: now + OFFER_MS,
  });
  return answer;
}

/**
 * The name a staff account's offers carry. A staff name is whatever the Owner
 * typed on the Directors list, so "(office)" says where the piece came from
 * and no offer from the office reads as one from a player (security review,
 * 2026-12-14).
 */
export const officeName = (name: unknown): string => typeof name === 'string' && name.trim() ? `${name.trim().slice(0, 90)} (office)` : 'The office';

/** How many of one colleague's MAX_WAITING places a single sender may hold. */
const MAX_FROM_ONE = 5;

const GONE = 'That piece is no longer there to take.';
/** The most of a sender's marks one accept copies, all their layers together: pages, and the size of their strokes together. */
const SENT_MARKS_PAGES = 300, SENT_MARKS_BYTES = 8 * 1024 * 1024;
/** ...and the most pictures on them (#reader-pictures), each a JPEG of at most 2 MB, copied one at a time inside the function's minute. */
const SENT_PICTURES = 40;

/**
 * The sender's marks, made the recipient's own. Each stroke is rebuilt from
 * the fields the reader knows and given a new id here: a map key another
 * account chose (`constructor`, `toString`) latches the Firestore SDK of
 * whoever listens to the doc (security review of the shared layers,
 * 2026-12-13), and the recipient listens to these. A picture (#reader-pictures)
 * names the recipient's own copy of its image (`pictures`, old id to new); one
 * not copied is left out.
 */
export function ownStrokes(strokes: unknown, pictures: ReadonlyMap<string, string> = new Map()): Record<string, DocumentData> {
  const out: Record<string, DocumentData> = {};
  for (const s of Object.values((strokes && typeof strokes === 'object' ? strokes : {}) as Record<string, unknown>)) {
    if (!isStroke(s) || s.x !== undefined) continue;
    const i = s.tool === 'im' ? pictures.get(s.i ?? '') : undefined;
    if (s.tool === 'im' && !i) continue;
    out[newId()] = {
      tool: s.tool, color: s.color, w: s.w, pts: s.pts, t: s.t,
      ...(s.tool === 'st' ? { g: s.g } : {}), ...(s.tool === 'tx' ? { s: s.s } : {}), ...(s.a !== undefined ? { a: s.a } : {}), ...(s.k ? { k: s.k } : {}), ...(s.f ? { f: s.f } : {}),
      ...(i ? { i } : {}), ...(s.r && (i || s.tool === 'st' || s.tool === 'tx') ? { r: s.r } : {}),
    };
  }
  return out;
}

/**
 * The pictures on a page of the sender's marks, copied into the recipient's
 * own space (`pictures` gains old id to new, or to '' for one that could not
 * be copied), at most SENT_PICTURES an accept. Storage copies the bytes; no
 * download link goes with them.
 */
async function ownPictures(bucket: LibraryBucket, from: string, to: string, strokes: unknown, pictures: Map<string, string>): Promise<void> {
  for (const s of Object.values((strokes && typeof strokes === 'object' ? strokes : {}) as Record<string, unknown>)) {
    if (!isStroke(s) || s.x !== undefined || s.tool !== 'im' || !s.i || pictures.has(s.i) || pictures.size >= SENT_PICTURES) continue;
    const id = newId(), dst = markImagePath(to, id);
    const ok = await bucket.file(markImagePath(from, s.i)).copy(dst).then(() => plain(bucket.file(dst))).then(() => true, () => false);
    pictures.set(s.i, ok ? id : '');
  }
}

/**
 * A picture on the caller's own marks (#reader-pictures), just uploaded by
 * their device: its download link, download name and custom metadata taken
 * off (`plain`), as a library file's are at commit (security review,
 * 2026-12-14). Storage gives every upload a link that needs no sign-in; the
 * owner could ask for it and it would go on working after they left. The
 * device keeps the picture "waiting" until this answers. Only the caller's own
 * space: the path is built from their owner id, never sent. A link the owner
 * made LATER, on any of their pictures, goes too (`unlink`, as the library's
 * sweep does), and the after-concert cleanup takes off any left.
 */
export async function pictureCommit(bucket: LibraryBucket, caller: LibraryCaller, id: unknown): Promise<Refusal | Ok<object>> {
  if (typeof id !== 'string' || !IMAGE_ID.test(id)) return no(400, 'Which picture?');
  const f = bucket.file(markImagePath(caller.owner, id));
  if (!(await f.exists())[0]) return no(404, 'That picture has not reached the Hub.');
  await plain(f);
  const [mine] = await bucket.getFiles({ prefix: markImagePath(caller.owner, '') });
  for (const o of mine) await unlink(bucket, o);
  return { status: 200 };
}

/**
 * Take a piece a colleague sent. Only now is it copied, and only if it fits
 * the recipient's own library (reserve). The sender may have deleted it, or
 * marked it hire, since: then there is nothing to take. Marks come only if
 * the sender ticked so.
 */
export async function accept(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, offerId: unknown, now = Date.now(),
): Promise<Refusal | Ok<{ fileId: string }>> {
  if (typeof offerId !== 'string' || !FILE_ID.test(offerId)) return no(400, WHICH);
  const offerRef = db.doc(`library/${caller.owner}/offers/${offerId}`);
  const offer = (await offerRef.get()).data();
  if (!offer) return no(404, GONE);
  const from = String(offer.from ?? ''), srcId = String(offer.fileId ?? '');
  // A sender who has left the roster since (security review, 2026-12-14): their library is theirs no longer to hand on.
  const left = !!from && !from.includes('/') && !from.startsWith('staff:') && playerEnded((await db.doc(`personnel/${from}`).get()).data());
  const src = FILE_ID.test(srcId) && from && !from.includes('/') && !left ? (await filesOf(db, from).doc(srcId).get()).data() : undefined;
  // The words the recipient was shown when it was offered, not what the sender has called it since.
  const meta = cleanMeta({ title: offer.title, composer: offer.composer });
  if (Number(offer.exp) < now || !src || !meta || !sendable(src as { state: string })) { await offerRef.delete(); return no(410, GONE); }
  const srcPath = libraryPath(from, srcId);
  const size = Number(src.size) || 0;
  await sweep(db, bucket, caller.owner, now);
  const got = await reserve(db, caller, size, {
    state: 'copying', title: meta.title, composer: meta.composer, tags: [], hire: false, from: { name: String(offer.fromName ?? '').slice(0, 100) },
  }, now);
  if ('status' in got) return got;
  const dstPath = libraryPath(caller.owner, got.fileId);
  const dstRef = filesOf(db, caller.owner).doc(got.fileId);
  try {
    await bucket.file(srcPath).copy(dstPath);
    await plain(bucket.file(dstPath));
    if (offer.marks === true) {
      // One page at a time, and no more than SENT_MARKS_BYTES of them: the sender's marks are theirs to make as many as they like, not this function's to hold all at once.
      let room = SENT_MARKS_BYTES, left = SENT_MARKS_PAGES;
      const pictures = new Map<string, string>();
      // Each layer the sender showed when they sent it, and shows still, arrives as a layer (#reader-own-layers). No name
      // goes with any: those are the sender's own words, so the recipient's are "My marks", "Layer 2", "Layer 3". An offer
      // from before layers names none, and is of the first.
      const sent: unknown[] = Array.isArray(offer.layers) ? offer.layers : [FIRST];
      const layers = (await shownLayers(db, from, srcPath)).filter(l => sent.includes(l.id));
      let n = 1;
      for (const [i, l] of layers.entries()) {
        const to = ownPath(dstPath, l.id);
        // The first layer is always there, with its own name; it is written down only where it was not the lowest.
        let named = l.id === FIRST && !i;
        if (left <= 0) break;
        for await (const one of marksRef(db, from, ownPath(srcPath, l.id)).collection('pages').limit(left).stream()) {
          left--;
          const p = one as unknown as QueryDocumentSnapshot;
          const raw = p.get('strokes') as unknown;
          // Charged as it was read, live ink or erased: either way this function held it.
          room -= JSON.stringify(raw ?? {}).length;
          if (room < 0) break;
          if (!/^[1-9][0-9]{0,3}b?$/.test(p.id)) continue;
          await ownPictures(bucket, from, caller.owner, raw, pictures);
          const strokes = ownStrokes(raw, pictures);
          if (!Object.keys(strokes).length) continue;
          // The list first, so no mark is ever in a space the settings do not name (`gone` finds them there).
          if (!named) { await marksRef(db, caller.owner, dstPath).set({ path: dstPath, prefs: { own: { [l.id]: { ...(l.id === FIRST ? {} : { n: `Layer ${++n}` }), o: i + 1 } } } }, { merge: true }); named = true; }
          // A page too big to store under its new ids is left behind; the piece still arrives.
          await marksRef(db, caller.owner, to).collection('pages').doc(p.id).set({ sha256: String(src.sha256 ?? ''), strokes, path: to }).catch(() => {});
        }
        if (room < 0) break;
      }
    }
  } catch {
    await gone(db, bucket, caller.owner, got.fileId);
    return no(410, GONE);
  }
  // Still theirs to finish? They may have deleted it while it was arriving: then the copy goes too, and nothing is left uncounted.
  // And is the offer still there? Two devices accepting at once must not both keep a copy.
  const done = await db.runTransaction(async tx => {
    const [cur, still] = await Promise.all([tx.get(dstRef), tx.get(offerRef)]);
    if (!still.exists || !cur.exists || cur.get('state') !== 'copying') return false;
    const { exp: _exp, ...rest } = cur.data() ?? {};
    tx.set(dstRef, { ...rest, state: 'ready', sha256: String(src.sha256 ?? '') });
    tx.delete(offerRef);
    return true;
  });
  if (!done) { await gone(db, bucket, caller.owner, got.fileId); return no(410, GONE); }
  return { status: 200, fileId: got.fileId };
}

/** "No thanks": the offer goes; nothing was ever copied. */
export async function decline(db: Firestore, caller: LibraryCaller, offerId: unknown): Promise<Refusal | Ok<object>> {
  if (typeof offerId !== 'string' || !FILE_ID.test(offerId)) return no(400, WHICH);
  await db.doc(`library/${caller.owner}/offers/${offerId}`).delete();
  return { status: 200 };
}

/** A staff account with a library: the roles that own a marks space (markOwner in scripts/gate-rules.mjs). */
export const libraryStaff = (d: Record<string, unknown> | undefined): boolean => {
  const roles = !d ? [] : Array.isArray(d.roles) ? d.roles as unknown[] : [d.role ?? 'director'];
  return roles.some(r => r === 'owner' || r === 'director' || r === 'personnel' || r === 'librarian');
};

/** The name a colleague is shown for a player: the roster's, as the section layer's log shows it. */
export const rosterName = (row: Record<string, unknown> | undefined) => displayName(typeof row?.name === 'string' ? row.name : '').slice(0, 100);
