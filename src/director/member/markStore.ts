import { collection, deleteField, doc, getDocs, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { FIXTURES_ON } from '../hooks/fixtures';
import { applyPatch, pageDocId, pagesPath, pageWrite, type Spill, type StrokePatch } from './markings';

/**
 * A player's marks in Firestore (#reader-markings, personnel orgs only;
 * docs/reader-markings.md). Loaded with the reader, never before it.
 *
 * One listener a part, on its `pages` collection, so every page of a part
 * opened once with signal is there with none. One kind of write: a merge of
 * `pageWrite` into the page's doc, which works whether or not the doc exists
 * and queues with no signal (the app's Firestore cache, firestoreCache.ts).
 * The listener is the one source of what is on a page: a write shows up in it
 * at once, before the server has it.
 */

/** A part's page docs by id (`3`, `3b`), as stored. Read through liveStrokes: nothing here is trusted. */
export type PartMarks = Map<string, { sha256?: unknown; strokes?: Record<string, unknown> }>;

// A fixture build has no Firestore: its marks sit in this browser, so the
// preview draws, erases and keeps marks over a reload like the real thing.
const FX_KEY = 'hub.fixture.marks';
const fxSubs = new Map<string, Set<() => void>>();
const fxRead = (): Record<string, Record<string, { sha256?: string; strokes?: Record<string, unknown> }>> => {
  try { return JSON.parse(localStorage.getItem(FX_KEY) ?? '{}'); } catch { return {}; }
};

/** Watch one part's marks. `onError`: they could not be read (signed out, or no longer on the roster). */
export function watchMarks(ownerId: string, key: string, onChange: (pages: PartMarks) => void, onError: () => void): () => void {
  const path = pagesPath(ownerId, key);
  if (db) {
    return onSnapshot(collection(db, path), snap => {
      const pages: PartMarks = new Map();
      snap.forEach(d => { pages.set(d.id, d.data()); });
      onChange(pages);
    }, onError);
  }
  if (!FIXTURES_ON) { onError(); return () => {}; }
  const emit = () => onChange(new Map(Object.entries(fxRead()[path] ?? {})));
  const subs = fxSubs.get(path) ?? new Set();
  fxSubs.set(path, subs);
  subs.add(emit);
  emit();
  return () => { subs.delete(emit); };
}

/** Read a part's marks once, so the app's own offline copy (firestoreCache.ts) has them before the hall. */
export async function primeMarks(ownerId: string, key: string): Promise<void> {
  if (db) await getDocs(collection(db, pagesPath(ownerId, key)));
}

/** Merge one change into a page's doc. Rejects only when the Hub refuses it; with no signal it waits. */
export function writeMarks(ownerId: string, key: string, page: number, spill: Spill, patch: StrokePatch, sha256?: string, partPath?: string, partName?: string): Promise<void> {
  const path = pagesPath(ownerId, key);
  // `partPath`, `partName`: which file these marks are on and which music, in the clear (the key is only a hash).
  // The name is what brings them back when the piece is programmed again under a new file.
  const on = partPath ? { path: partPath, part: partName } : undefined;
  if (db) return setDoc(doc(db, path, pageDocId(page, spill)), pageWrite(patch, deleteField(), sha256, on), { merge: true });
  if (!FIXTURES_ON) return Promise.reject(new Error('no database'));
  const all = fxRead();
  const was = all[path]?.[pageDocId(page, spill)] ?? {};
  all[path] = { ...all[path], [pageDocId(page, spill)]: { ...was, ...pageWrite({}, null, sha256, on), strokes: applyPatch(was.strokes, patch) } };
  try { localStorage.setItem(FX_KEY, JSON.stringify(all)); } catch { return Promise.reject(new Error('not saved')); }
  fxSubs.get(path)?.forEach(f => f());
  return Promise.resolve();
}
