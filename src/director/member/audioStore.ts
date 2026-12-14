import { doc, onSnapshot } from 'firebase/firestore';
import { getBlob, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { db } from '../firebase';
import { auth, storage } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import { MAX_FILE_BYTES, mb } from '../../shared/library';
import { NOT_AUDIO, audioKind, audioOf, audioPath, type PieceAudio } from '../../shared/libraryAudio';
import { deletePart, getPart, putPart } from './partStore';

/**
 * Audio with a piece, from the reader's side (#reader-longtail, personnel
 * orgs only; docs/reader-longtail.md). Loaded with the reader's tools, never
 * before. The piece's own record says whether it has audio; the bytes go
 * straight to and from Storage, onto a ticket the `memberLibrary` function
 * wrote, and are kept on this device with the parts (partStore.ts: IndexedDB,
 * deleted at sign-out). Nothing here is a limit: the Hub decides.
 */

/** The Hub answered no, in its own words. Anything else thrown is "no answer". */
export class AudioRefused extends Error {}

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

// ponytail: the library's own caller is private to libraryStore.ts (open pull requests are in that file); one caller once they land.
async function call<T = object>(op: string, body: object): Promise<T> {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const user = auth?.currentUser;
  if (!projectId || !user) throw new Error('signed out');
  const res = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/memberLibrary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...body }),
  });
  const answer = await res.json().catch(() => null) as ({ ok?: boolean; message?: string } & T) | null;
  if (!res.ok || !answer?.ok) {
    if (res.status >= 400 && res.status < 500 && answer?.message) throw new AudioRefused(answer.message);
    throw new Error(`memberLibrary ${res.status}`);
  }
  return answer;
}

const uid = () => auth?.currentUser?.uid ?? (fxOn ? 'fixture' : '');

/**
 * Attach one audio file to a piece: the Hub makes room for it (or refuses),
 * the bytes go to Storage under the ticket it wrote, and the Hub checks what
 * arrived. Refused early, in the Hub's words, for a file it would refuse
 * anyway. One already there is replaced.
 */
export async function attachAudio(owner: string, fileId: string, bytes: Uint8Array, onProgress: (done: number) => void): Promise<void> {
  if (bytes.length > MAX_FILE_BYTES) throw new AudioRefused(`That file is ${mb(bytes.length)}. A recording can be ${mb(MAX_FILE_BYTES)} at most.`);
  const type = audioKind(bytes);
  if (!type) throw new AudioRefused(NOT_AUDIO);
  if (fxOn) {
    fx.audio.set(fileId, { a: { state: 'ready', size: bytes.length, type, at: Date.now() }, bytes });
    onProgress(1);
    fxTell();
    return;
  }
  if (!storage) throw new Error('no storage');
  const { ticket } = await call<{ ticket: string }>('audioBegin', { fileId, size: bytes.length, type });
  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef(storage!, audioPath(owner, fileId)), bytes, { contentType: type });
    task.on('state_changed', s => onProgress(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0), reject, () => resolve());
  });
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
