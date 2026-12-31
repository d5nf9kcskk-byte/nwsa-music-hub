import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { getBlob, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { db } from '../firebase';
import { auth, storage } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import { MAX_FILE_BYTES, mb } from '../../shared/library';
import { NOT_AUDIO, audioKind, audioOf, audioPath, cleanRecordingName, recordingOf, recordingPath, type AudioType, type PieceAudio, type Recording, type RecordingMeta } from '../../shared/libraryAudio';
import { LibraryRefused, call } from './libraryStore';
import { RECORDINGS, deletePart, getPart, listParts, putPart } from './partStore';
import { takesOwner } from './takeStore';

/**
 * Audio with a piece, from the reader's side (#reader-longtail, personnel
 * orgs only; docs/reader-longtail.md). Loaded with the reader's tools, never
 * before. The piece's own record says whether it has audio; the bytes go
 * straight to and from Storage, onto a ticket the `memberLibrary` function
 * wrote, and are kept on this device with the parts (partStore.ts: IndexedDB,
 * deleted at sign-out). Nothing here is a limit: the Hub decides.
 */

// A fixture build has no Firestore or Storage: the audio sits in this page's memory. Gone on reload.
const fx = { audio: new Map<string, { a: PieceAudio; bytes: Uint8Array }>(), subs: new Set<() => void>() };
const fxOn = FIXTURES_ON && !db;
const fxTell = () => fx.subs.forEach(tell => tell());

/** Whether a piece has audio, kept current. `on(null)`: none, or the Hub refused the read. */
export function watchAudio(owner: string, fileId: string, on: (a: PieceAudio | null) => void): () => void {
  if (fxOn) {
    const tell = () => on(fx.audio.get(fileId)?.a ?? null);
    fx.subs.add(tell);
    tell();
    return () => { fx.subs.delete(tell); };
  }
  if (!db) { on(null); return () => {}; }
  return onSnapshot(doc(db, 'library', owner, 'files', fileId), s => on(audioOf(s.get('audio'))), () => on(null));
}

/** Whose copies on this device. */
export const uid = () => auth?.currentUser?.uid ?? (fxOn ? 'fixture' : '');
/** Whose takes on this device (#reader-takes): not the account's id, which a new password changes. */
export const takesOf = () => (auth ? takesOwner(auth.currentUser) : fxOn ? 'fixture' : '');

/** Sound straight to Storage, onto a ticket the Hub wrote. */
const putUp = (path: string, sound: Uint8Array | Blob, type: AudioType, onProgress: (done: number) => void) => new Promise<void>((resolve, reject) => {
  const task = uploadBytesResumable(storageRef(storage!, path), sound, { contentType: type });
  task.on('state_changed', s => onProgress(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0), reject, () => resolve());
});

/**
 * Attach one audio file to a piece: the Hub makes room for it (or refuses),
 * the bytes go to Storage under the ticket it wrote, and the Hub checks what
 * arrived. Refused early, in the Hub's words, for a file it would refuse
 * anyway. One already there is replaced.
 */
export async function attachAudio(owner: string, fileId: string, bytes: Uint8Array, onProgress: (done: number) => void): Promise<void> {
  if (bytes.length > MAX_FILE_BYTES) throw new LibraryRefused(`That file is ${mb(bytes.length)}. A recording can be ${mb(MAX_FILE_BYTES)} at most.`);
  const type = audioKind(bytes);
  if (!type) throw new LibraryRefused(NOT_AUDIO);
  if (fxOn) {
    fx.audio.set(fileId, { a: { state: 'ready', size: bytes.length, type, at: Date.now() }, bytes });
    onProgress(1);
    fxTell();
    return;
  }
  if (!storage) throw new Error('no storage');
  const { ticket } = await call<{ ticket: string }>('audioBegin', { fileId, size: bytes.length, type });
  await putUp(audioPath(owner, fileId), bytes, type, onProgress);
  await call('audioCommit', { fileId, ticket });
}

/** A piece's audio, ready to play: from this device if it is the same one, else from Storage (and then kept). */
export async function fetchAudio(owner: string, fileId: string, a: PieceAudio): Promise<Blob> {
  if (fxOn) { const f = fx.audio.get(fileId); if (!f) throw new Error('gone'); return new Blob([f.bytes as BlobPart], { type: f.a.type }); }
  const path = audioPath(owner, fileId), me = uid(), mark = String(a.at);
  const kept = me ? await getPart(me, path).catch(() => undefined) : undefined;
  if (kept?.label === mark) return new Blob([kept.bytes as BlobPart], { type: a.type });
  if (!storage) throw new Error('no storage');
  const bytes = new Uint8Array(await (await getBlob(storageRef(storage, path))).arrayBuffer());
  if (me) await putPart(me, { path, label: mark, pieceTitle: '', bytes }).catch(() => {});
  return new Blob([bytes as BlobPart], { type: a.type });
}

/** Take the audio off a piece, here and on the Hub. The piece stays. */
export async function removeAudio(owner: string, fileId: string): Promise<void> {
  if (fxOn) { fx.audio.delete(fileId); fxTell(); return; }
  await call('audioDelete', { fileId });
  const me = uid();
  if (me) await deletePart(me, audioPath(owner, fileId)).catch(() => {});
}

// ── Recordings with any piece (#reader-recordings; docs/reader-longtail.md) ──
// Every row a person has, on every piece: the reader shows the rows whose
// `piece` is pieceKeyOf(the page's file), and the rest apart, so someone whose
// space is full can always find what to delete.

const fxRec = { rows: [] as Recording[], sound: new Map<string, Blob>(), subs: new Set<() => void>() };
const fxRows = (rows: Recording[]) => { fxRec.rows = rows; fxRec.subs.forEach(tell => tell()); };

/** One person's recordings, newest last, kept current. `on(null)`: the Hub refused the read, or has not been reached and nothing is kept here: never "you have none" on this device's word. */
export function watchRecordings(owner: string, on: (rows: Recording[] | null) => void): () => void {
  if (fxOn) {
    const tell = () => on(fxRec.rows);
    fxRec.subs.add(tell);
    tell();
    return () => { fxRec.subs.delete(tell); };
  }
  if (!db || !owner) { on(null); return () => {}; }
  // Metadata too: the Hub agreeing that there are none is a change of nothing else.
  return onSnapshot(collection(db, 'library', owner, 'recordings'), { includeMetadataChanges: true }, s => {
    if (s.empty && s.metadata.fromCache) { on(null); return; }
    on(s.docs.map(d => recordingOf(d.id, d.data())).filter((r): r is Recording => !!r).sort((a, b) => a.at - b.at));
    // One deleted on another device leaves this one too. Only on the Hub's own word, never a cached list's.
    if (!s.metadata.fromCache) void dropOthers(owner, new Set(s.docs.map(d => d.id))).catch(() => {});
  }, () => on(null));
}

async function dropOthers(owner: string, ids: ReadonlySet<string>): Promise<void> {
  const me = uid(), under = `${RECORDINGS}${owner}/`;
  if (!me) return;
  for (const p of await listParts(me, under)) if (!ids.has(p.path.slice(under.length))) await deletePart(me, p.path);
}

/** Add a sound file to a piece. Only its first bytes are read here; the rest goes up from the file itself. Refused early, in the Hub's words, for what the Hub would refuse. */
export async function addRecording(owner: string, given: Omit<RecordingMeta, 'video' | 'kind'>, sound: Blob, onProgress: (done: number) => void): Promise<string> {
  if (sound.size > MAX_FILE_BYTES) throw new LibraryRefused(`That file is ${mb(sound.size)}. A recording can be ${mb(MAX_FILE_BYTES)} at most.`);
  const row = { ...given, kind: 'file' as const };
  const type = audioKind(new Uint8Array(await sound.slice(0, 64).arrayBuffer()));
  if (!type) throw new LibraryRefused(NOT_AUDIO);
  if (fxOn) {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    fxRec.sound.set(id, new Blob([sound], { type }));
    onProgress(1);
    fxRows([...fxRec.rows, { ...row, id, state: 'ready', size: sound.size, type, at: Date.now() }]);
    return id;
  }
  if (!storage) throw new Error('no storage');
  const { id } = await call<{ id: string }>('recBegin', { ...row, size: sound.size, type });
  // An upload that failed gives its room back at once. Not after recCommit: that may have gone through, with its answer lost.
  try { await putUp(recordingPath(owner, id), sound, type, onProgress); }
  catch (e) { await call('recDelete', { id }).catch(() => {}); throw e; }
  await call('recCommit', { id });
  // Kept here at once, so the first play needs no download. A full device only means it is fetched later.
  await keep(owner, id, sound).catch(() => {});
  return id;
}

/** Add a YouTube video to a piece, under a name the person typed or confirmed. */
export async function addVideo(row: { piece: string; title: string; name: string; video: string }): Promise<string> {
  if (fxOn) {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    fxRows([...fxRec.rows, { ...row, kind: 'youtube', id, state: 'ready', size: 0, at: Date.now() }]);
    return id;
  }
  return (await call<{ id: string }>('recBegin', { ...row, kind: 'youtube' })).id;
}

async function keep(owner: string, id: string, sound: Blob): Promise<void> {
  const me = uid();
  if (me) await putPart(me, { path: recordingPath(owner, id), label: '', pieceTitle: '', bytes: new Uint8Array(await sound.arrayBuffer()) });
}

/** A recording's sound, from this device or else from Storage (and then kept). An id's sound never changes. */
export async function fetchRecording(owner: string, r: Recording): Promise<Blob> {
  if (fxOn) { const b = fxRec.sound.get(r.id); if (!b) throw new Error('gone'); return b; }
  const path = recordingPath(owner, r.id), me = uid();
  const kept = me ? await getPart(me, path).catch(() => undefined) : undefined;
  if (kept) return new Blob([kept.bytes as BlobPart], { type: r.type });
  if (!storage) throw new Error('no storage');
  const sound = await getBlob(storageRef(storage, path));
  await keep(owner, r.id, sound).catch(() => {});
  return new Blob([sound], { type: r.type });
}

/** Change a recording's name, and nothing else. An empty name changes nothing. */
export async function renameRecording(owner: string, id: string, typed: string): Promise<void> {
  const name = cleanRecordingName(typed);
  if (!name) return;
  if (fxOn) { fxRows(fxRec.rows.map(r => (r.id === id ? { ...r, name } : r))); return; }
  if (!db) throw new Error('no database');
  await updateDoc(doc(db, 'library', owner, 'recordings', id), { name });
}

/** Delete a recording, on the Hub and here. */
export async function deleteRecording(owner: string, id: string): Promise<void> {
  if (fxOn) { fxRec.sound.delete(id); fxRows(fxRec.rows.filter(r => r.id !== id)); return; }
  await call('recDelete', { id });
  const me = uid();
  if (me) await deletePart(me, recordingPath(owner, id)).catch(() => {});
}
