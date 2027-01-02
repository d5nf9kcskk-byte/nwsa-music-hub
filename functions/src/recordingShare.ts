/**
 * A recording shared with the orchestra (#reader-share, personnel orgs;
 * docs/reader-longtail.md, "Shared with the orchestra"). Ops of the
 * `memberLibrary` function (personnelIndex.ts).
 *
 * The recording stays where it is, its owner's: one sound, one row. The choice
 * of parts is `share` on that row, and `recordingShares/{the recording's id}`
 * only points at it, so the recordings of one piece can be found. No rule
 * matches that collection. A pointer grants nothing by itself: every list and
 * every piece of sound reads the row again, asks what the player holds now
 * (heldParts, memberPart's own reading), and asks whether the person who
 * shared it still may.
 *
 * Plain values only in what is written, as in memberLibrary.ts.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { FILE_ID } from '../../src/shared/library.ts';
import { SOUND_SLICE, recordingOf, recordingPath, shareOf, shareReaches, type Recording, type SharedRecording } from '../../src/shared/libraryAudio.ts';
import { heldParts, isPieceId } from './memberPart.ts';
import { WHICH_RECORDING, no, recordingsOf, shareRef, type LibraryCaller, type Refusal } from './memberLibrary.ts';

type Clock = { today: string; now: string };
type SoundBucket = { file(path: string): { download(opts: { start: number; end: number; decompress: boolean }): Promise<[Buffer]> } };

/** The repertoire card a recording's piece key names, or '': a piece of one's own library has no parts to share with. */
const cardOf = (piece: unknown): string => {
  const id = typeof piece === 'string' && piece.startsWith('part/') ? piece.slice(5) : '';
  return isPieceId(id) ? id : '';
};

/**
 * May this account share, and is what it shared still good? The roles that
 * post parts (addPart: Owner, Admin, Librarian), read from the entry that
 * names this very sign-in account. Asked at the press and again at every
 * hearing: when somebody leaves the office, nobody is left who could stop
 * their shares, so nobody hears them. Given the role back on the same
 * account, their shares are heard again.
 */
async function sharer(db: Firestore, owner: string): Promise<boolean> {
  const uid = owner.startsWith('staff:') ? owner.slice(6) : '';
  if (!uid) return false;
  const entries = (await db.collection('directors').where('boundUid', '==', uid).get()).docs.map(d => d.data());
  return entries.some(d => (Array.isArray(d.roles) ? d.roles as unknown[] : [d.role ?? 'director']).some(r => r === 'owner' || r === 'director' || r === 'librarian'));
}

/** Share one of the caller's recordings, or change who has it: `{ id, all: true }` or `{ id, parts: [labels] }`. */
export async function recShare(db: Firestore, caller: LibraryCaller, body: Record<string, unknown>, now = Date.now()): Promise<Refusal | { status: 200 }> {
  const { id } = body, share = shareOf({ all: body.all, parts: body.parts });
  if (typeof id !== 'string' || !FILE_ID.test(id)) return no(400, WHICH_RECORDING);
  if (!share) return no(400, 'Choose the parts to share it with.');
  if (!(await sharer(db, caller.owner))) return no(403, 'Only an Owner, Admin or Librarian can share a recording with the orchestra.');
  const ref = recordingsOf(db, caller.owner).doc(id);
  return db.runTransaction(async tx => {
    const row = recordingOf(id, (await tx.get(ref)).data());
    if (row?.state !== 'ready') return no(404, 'That recording is not there any more.');
    const card = cardOf(row.piece);
    if (!card) return no(400, 'Only a recording of a piece the Hub hands out can be shared.');
    const piece = await tx.get(db.doc(`repertoire/${card}`));
    if (!piece.exists) return no(404, 'That piece is not in the Hub any more.');
    const posted = (Array.isArray(piece.get('memberParts')) ? piece.get('memberParts') as { label?: unknown }[] : []).map(m => m?.label);
    if ('parts' in share && share.parts.some(p => !posted.includes(p))) return no(409, 'The parts of this piece have changed. Close this and choose again.');
    tx.update(ref, { share });
    tx.set(shareRef(db, id), { owner: caller.owner, piece: row.piece, share, at: now });
    return { status: 200 as const };
  });
}

/** Stop sharing one of the caller's recordings: anyone who still has a library may (libraryStaff), not only those who may share. */
export async function recUnshare(db: Firestore, caller: LibraryCaller, id: unknown): Promise<Refusal | { status: 200 }> {
  if (typeof id !== 'string' || !FILE_ID.test(id)) return no(400, WHICH_RECORDING);
  const ref = recordingsOf(db, caller.owner).doc(id);
  await db.runTransaction(async tx => {
    // Their own row, or nothing: the id alone names another person's share too.
    if (!(await tx.get(ref)).get('share')) return;
    tx.update(ref, { share: null });
    tx.delete(shareRef(db, id));
  });
  return { status: 200 };
}

/** The recording a pointer names, if it is shared with someone who holds these parts, now. */
async function reaching(db: Firestore, pointer: { id: string; get(field: string): unknown }, held: string[]): Promise<Recording | null> {
  const owner = pointer.get('owner');
  if (!held.length || typeof owner !== 'string' || !owner || owner.includes('/')) return null;
  const row = recordingOf(pointer.id, (await recordingsOf(db, owner).doc(pointer.id).get()).data());
  if (row?.state !== 'ready' || row.piece !== pointer.get('piece') || !row.share || !shareReaches(row.share, held)) return null;
  return await sharer(db, owner) ? row : null;
}

/** The recordings of one piece shared with this player's part. Nobody else's name, and not who else has them. */
export async function sharedWithMe(db: Firestore, caller: LibraryCaller, piece: unknown, clock: Clock): Promise<Refusal | { status: 200; recordings: SharedRecording[] }> {
  const card = cardOf(piece);
  if (!card) return no(400, 'Which piece?');
  const none = { status: 200 as const, recordings: [] };
  // A staff account holds no part: it has its own recordings and nobody else's.
  if (caller.owner.startsWith('staff:')) return none;
  const pointers = (await db.collection('recordingShares').where('piece', '==', piece).get()).docs;
  if (!pointers.length) return none;
  const held = await heldParts(db, caller.owner, card, clock);
  const rows = (await Promise.all(pointers.map(d => reaching(db, d, held)))).filter(r => r !== null);
  return { status: 200, recordings: rows.sort((a, b) => a.at - b.at).map(({ id, kind, name, video, size, type, at }) =>
    ({ id, kind, name, ...(video ? { video } : {}), size, ...(type ? { type } : {}), at })) };
}

/** One answer for every no, so an id tells nobody whether there is such a recording. */
const NOT_SHARED = 'That recording is not shared with your part any more.';

/**
 * A shared recording's sound, from byte `from`, at most SOUND_SLICE of it. The
 * device asks for the next piece until it has the size its list gave, and
 * every piece is asked for in full: there is no link, and none to pass on.
 */
export async function sharedSound(db: Firestore, bucket: SoundBucket, caller: LibraryCaller, body: Record<string, unknown>, clock: Clock): Promise<Refusal | { status: 200; bytes: Buffer; type: string }> {
  const { id, from } = body;
  if (typeof id !== 'string' || !FILE_ID.test(id) || typeof from !== 'number' || !Number.isInteger(from) || from < 0) return no(400, WHICH_RECORDING);
  if (caller.owner.startsWith('staff:')) return no(404, NOT_SHARED);
  const pointer = await shareRef(db, id).get();
  const card = pointer.exists ? cardOf(pointer.get('piece')) : '';
  const row = card ? await reaching(db, pointer, await heldParts(db, caller.owner, card, clock)) : null;
  if (!row || !row.type) return no(404, NOT_SHARED);
  if (from >= row.size) return no(400, 'There is no more of that recording.');
  try {
    const [bytes] = await bucket.file(recordingPath(pointer.get('owner') as string, id)).download({ start: from, end: Math.min(from + SOUND_SLICE, row.size) - 1, decompress: false });
    return { status: 200, bytes, type: row.type };
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === 404) return no(404, NOT_SHARED); // Deleted since the row was read.
    throw e;
  }
}
