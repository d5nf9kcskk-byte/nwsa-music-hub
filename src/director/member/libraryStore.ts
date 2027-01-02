import { collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { getBlob, ref as storageRef } from 'firebase/storage';
import { orLost } from '../../shared/orLost';
import { putFile } from '../../shared/putFile';
import { db } from '../firebase';
import { audioOf } from '../../shared/libraryAudio';
import { READER_FILE_BYTES } from '../../shared/readerLimits';
import { auth, storage } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import { MAX_FILE_BYTES, cleanItems, cleanMeta, itemsFrom, itemsText, libraryPath, mb, type LibraryFile, type LibraryMeta, type LibraryOffer, type Setlist, type SetlistItem } from '../../shared/library';

/**
 * A member's own library, from the screen's side (#reader-library, personnel
 * orgs only; docs/reader-library.md). Loaded with the library, never before.
 *
 * The lists are Firestore listeners under `library/{owner}`, so they sync
 * across devices and are there with no signal (the app's Firestore cache).
 * The bytes go straight to and from Storage. Everything that counts against
 * the quota, deletes bytes or reaches another person goes through the
 * `memberLibrary` function, which decides; nothing here is a limit.
 */

/** The standalone reader (docs/fair-copy/reader-standalone.md) takes larger files. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;

/** The Hub answered no, in its own words. Anything else thrown is "no answer". */
export class LibraryRefused extends Error {}

export interface LibraryLists { files: LibraryFile[]; setlists: Setlist[]; offers: LibraryOffer[]; quota?: number }

// A fixture build has no Firestore or Storage: its library sits in this
// page's memory, so the preview adds, opens, renames and deletes like the
// real thing. Gone on reload. It enforces nothing: the limits are the Hub's.
const fx = { lists: { files: [], setlists: [], offers: [{ id: 'fxoffer0000000000001', fromName: 'Ana Flores', title: 'Syrinx', composer: 'Claude Debussy', size: 1_300_000, marks: true, at: Date.now(), exp: Date.now() + 864e5 }] } as LibraryLists, bytes: new Map<string, Uint8Array>(), subs: new Set<() => void>() };
const fxOn = FIXTURES_ON && !db;
const fxSet = (lists: Partial<LibraryLists>) => { fx.lists = { ...fx.lists, ...lists }; fx.subs.forEach(tell => tell()); };
const fxId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** One file doc as the screen reads it. Nothing stored is trusted: a doc with no title is left out. */
function fileOf(id: string, d: Record<string, unknown>): LibraryFile | null {
  const meta = cleanMeta(d);
  const state = d.state === 'ready' || d.state === 'pending' || d.state === 'copying' ? d.state : null;
  if (!meta || !state) return null;
  const from = d.from && typeof d.from === 'object' ? { name: str((d.from as { name?: unknown }).name) } : undefined;
  return { ...meta, id, state, size: num(d.size), audio: audioOf(d.audio)?.size || undefined, sha256: str(d.sha256) || undefined, from, at: num(d.at) };
}

/**
 * Every list of one owner's library, kept current. `on` is told the whole
 * state each time any part changes; `onError` when the Hub refuses the read.
 */
export function watchLibrary(owner: string, on: (lists: LibraryLists) => void, onError: () => void): () => void {
  if (fxOn) {
    const emit = () => on({ ...fx.lists });
    fx.subs.add(emit);
    emit();
    return () => { fx.subs.delete(emit); };
  }
  if (!db || !owner) { onError(); return () => {}; }
  const at = doc(db, 'library', owner);
  const now: LibraryLists = { files: [], setlists: [], offers: [] };
  const tell = () => on({ ...now });
  const stops = [
    onSnapshot(at, s => { const q = s.get('quota'); now.quota = typeof q === 'number' && q > 0 ? q : undefined; tell(); }, onError),
    onSnapshot(collection(at, 'files'), s => {
      now.files = s.docs.map(x => fileOf(x.id, x.data())).filter((f): f is LibraryFile => !!f);
      tell();
    }, onError),
    onSnapshot(collection(at, 'setlists'), s => {
      now.setlists = s.docs.map(x => ({ id: x.id, name: str(x.get('name')) || 'Setlist', items: itemsFrom(x.get('items')), at: num(x.get('at')) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      tell();
    }, onError),
    onSnapshot(collection(at, 'offers'), s => {
      now.offers = s.docs.map(x => ({ id: x.id, fromName: str(x.get('fromName')), title: str(x.get('title')), composer: str(x.get('composer')), size: num(x.get('size')), marks: x.get('marks') === true, at: num(x.get('at')), exp: num(x.get('exp')) }))
        .filter(o => o.title && o.exp > Date.now())
        .sort((a, b) => b.at - a.at);
      tell();
    }, onError),
  ];
  return () => stops.forEach(stop => stop());
}

/** One call to the `memberLibrary` function (or `fn`, which answers the same way). A refusal throws the Hub's own words. */
export async function call<T = object>(op: string, body: object, fn = 'memberLibrary'): Promise<T> {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const user = auth?.currentUser;
  if (!projectId || !user) throw new Error('signed out');
  const res = await orLost(fetch(`https://us-central1-${projectId}.cloudfunctions.net/${fn}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...body }),
  }));
  const answer = await res.json().catch(() => null) as ({ ok?: boolean; message?: string } & T) | null;
  if (!res.ok || !answer?.ok) {
    if (res.status >= 400 && res.status < 500 && answer?.message) throw new LibraryRefused(answer.message);
    throw new Error(`${fn} ${res.status}`);
  }
  return answer;
}

/** The same call, for an op that answers a file: a PDF (`print`, the office's batch of marked parts) or a sound (`sharedSound`). A refusal still comes as words. */
export async function callBytes(op: string, body: object, type: string): Promise<Uint8Array> {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const user = auth?.currentUser;
  if (!projectId || !user) throw new Error('signed out');
  const res = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/memberLibrary`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...body }),
  });
  if (res.ok && res.headers.get('Content-Type')?.includes(type)) return new Uint8Array(await res.arrayBuffer());
  const answer = await res.json().catch(() => null) as { message?: string } | null;
  if (res.status >= 400 && res.status < 500 && answer?.message) throw new LibraryRefused(answer.message);
  throw new Error(`memberLibrary ${res.status}`);
}

/** The Hub's own words for a file over the limit, said before anything is read or sent. */
export const tooBig = (size: number) => `That file is ${mb(size)}. One piece can be ${mb(__ORG_STANDALONE__ ? READER_FILE_BYTES : MAX_FILE_BYTES)} at most.`;

/** A PDF starts with "%PDF-" in its first 1024 bytes. The Hub checks again once it has the file. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 1024);
  for (let i = 0; i + 4 < head.length; i++) {
    if (head[i] === 0x25 && head[i + 1] === 0x50 && head[i + 2] === 0x44 && head[i + 3] === 0x46 && head[i + 4] === 0x2d) return true;
  }
  return false;
}

/** A file that is up, whose check the Hub never answered: the same file tried again is checked again, not added twice. */
let unsure: { same: string; fileId: string } | null = null;

/**
 * Import one PDF: the Hub makes room for it (or refuses), the bytes go to
 * Storage under the ticket it wrote, and the Hub checks what arrived. Resolves
 * with the new file's id and hash. Refused early, in the Hub's words, for a
 * file it would refuse anyway, so nobody uploads 30 MB to be told no.
 */
export async function importPdf(owner: string, bytes: Uint8Array, meta: LibraryMeta, onProgress: (done: number) => void): Promise<{ fileId: string; sha256: string }> {
  if (bytes.length > (__ORG_STANDALONE__ ? READER_FILE_BYTES : MAX_FILE_BYTES)) throw new LibraryRefused(tooBig(bytes.length));
  if (!looksLikePdf(bytes)) throw new LibraryRefused('That file is not a PDF.');
  if (fxOn) {
    const fileId = fxId();
    const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)), b => b.toString(16).padStart(2, '0')).join('');
    fx.bytes.set(fileId, bytes);
    onProgress(1);
    fxSet({ files: [...fx.lists.files, { ...meta, id: fileId, state: 'ready', size: bytes.length, sha256, at: Date.now() }] });
    return { fileId, sha256 };
  }
  if (!storage) throw new Error('no storage');
  const same = `${owner}|${meta.title}|${bytes.length}`;
  let fileId = unsure?.same === same ? unsure.fileId : '';
  unsure = null;
  if (!fileId) {
    ({ fileId } = await call<{ fileId: string }>('begin', { ...meta, size: bytes.length }));
    await putFile(storageRef(storage, libraryPath(owner, fileId)), bytes, { contentType: 'application/pdf' }, onProgress);
  }
  try {
    const { sha256 } = await call<{ sha256: string }>('commit', { fileId });
    return { fileId, sha256 };
  } catch (e) {
    if (!(e instanceof LibraryRefused)) unsure = { same, fileId };
    throw e;
  }
}

/** One file's bytes, from Storage. Only its owner is let in (storage rules). */
export async function fetchFile(owner: string, fileId: string): Promise<Uint8Array> {
  if (fxOn) { const b = fx.bytes.get(fileId); if (!b) throw new Error('gone'); return b; }
  if (!storage) throw new Error('no storage');
  return new Uint8Array(await (await getBlob(storageRef(storage, libraryPath(owner, fileId)))).arrayBuffer());
}

/** Rename or retag. Queues with no signal, like a mark. */
export function saveMeta(owner: string, fileId: string, meta: LibraryMeta): Promise<void> {
  if (fxOn) { fxSet({ files: fx.lists.files.map(f => (f.id === fileId ? { ...f, ...meta } : f)) }); return Promise.resolve(); }
  if (!db) return Promise.reject(new Error('no database'));
  return updateDoc(doc(db, 'library', owner, 'files', fileId), { ...meta });
}

/** The file, its bytes and its marks, gone. */
export async function removeFile(fileId: string): Promise<void> {
  if (fxOn) { fx.bytes.delete(fileId); fxSet({ files: fx.lists.files.filter(f => f.id !== fileId) }); return; }
  await call('delete', { fileId });
}

export function saveSetlist(owner: string, id: string, name: string, items: SetlistItem[]): Promise<void> {
  if (fxOn) {
    fxSet({ setlists: [...fx.lists.setlists.filter(l => l.id !== id), { id, name, items: cleanItems(items), at: Date.now() }].sort((a, b) => a.name.localeCompare(b.name)) });
    return Promise.resolve();
  }
  if (!db) return Promise.reject(new Error('no database'));
  return setDoc(doc(db, 'library', owner, 'setlists', id), { name, items: itemsText(items), at: Date.now() });
}

export function removeSetlist(owner: string, id: string): Promise<void> {
  if (fxOn) { fxSet({ setlists: fx.lists.setlists.filter(l => l.id !== id) }); return Promise.resolve(); }
  if (!db) return Promise.reject(new Error('no database'));
  return deleteDoc(doc(db, 'library', owner, 'setlists', id));
}

/** Offer one of my own files to a colleague by their Hub email. The answer is the same whoever that is. */
export async function sendFile(fileId: string, email: string, marks: boolean): Promise<{ message: string }> {
  if (fxOn) return { message: 'If that address is on the roster, they will see it in their library.' };
  return call<{ message: string }>('send', { fileId, email, marks });
}
export async function acceptOffer(offerId: string): Promise<void> {
  if (fxOn) {
    const o = fx.lists.offers.find(x => x.id === offerId);
    if (!o) return;
    const { fixturePartPdf } = await import('../hooks/fixturePartPdf');
    const bytes = await fixturePartPdf('Flute', o.title);
    const fileId = fxId();
    fx.bytes.set(fileId, bytes);
    fxSet({ offers: fx.lists.offers.filter(x => x.id !== offerId), files: [...fx.lists.files, { id: fileId, state: 'ready', title: o.title, composer: o.composer, tags: [], hire: false, size: bytes.length, from: { name: o.fromName }, at: Date.now() }] });
    return;
  }
  await call('accept', { offerId });
}
export async function declineOffer(offerId: string): Promise<void> {
  if (fxOn) { fxSet({ offers: fx.lists.offers.filter(x => x.id !== offerId) }); return; }
  await call('decline', { offerId });
}
