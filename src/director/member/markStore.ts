import { collection, deleteDoc, deleteField, doc, getDoc, getDocFromCache, getDocFromServer, getDocs, onSnapshot, runTransaction, setDoc, writeBatch } from 'firebase/firestore';
import { db, persisting } from '../firebase';
import { auth } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import { currentDirectorRoles } from '../currentDirector';
import { looksOnly } from '../scopedRoles';
import { addUnheard, applyPatch, markKey, pageDocId, pagesPath, pageWrite, settleUnheard, type Spill, type StrokePatch, type Unheard } from './markings';
import { layerPagesPath } from './layers';
import { track } from './saved';
import { FIRST, liveOwn, mergeOwn, ownPath, readOwn, type OwnPatch } from './ownLayers';

/**
 * A player's marks in Firestore (#reader-markings, personnel orgs only;
 * docs/reader-markings.md). Loaded with the reader, never before it.
 *
 * One listener a part, on its `pages` collection, so every page of a part
 * opened once with signal is there with none. One kind of write: a merge of
 * `pageWrite` into the page's doc, which works whether or not the doc exists
 * and queues with no signal (the app's Firestore cache, firestoreCache.ts).
 * The listener is the one source of what is on a page. A write shows up in it
 * before the server has it, but not at once: this device's own store has to
 * answer first. Until it does, `watchMarks` lays the write over what the
 * listener says (`unheard`, #reader-fast-pen).
 */

/** The standalone reader (docs/fair-copy/reader-standalone.md). Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;

/** A part's page docs by id (`3`, `3b`), as stored. Read through liveStrokes: nothing here is trusted. */
export type PartMarks = Map<string, { sha256?: unknown; strokes?: Record<string, unknown> }>;

// A fixture build has no Firestore: its marks sit in this browser, so the
// preview draws, erases and keeps marks over a reload like the real thing.
const FX_KEY = 'hub.fixture.marks';
const fxSubs = new Map<string, Set<() => void>>();
const fxRead = (): Record<string, Record<string, { sha256?: string; strokes?: Record<string, unknown> }>> => {
  try { return JSON.parse(localStorage.getItem(FX_KEY) ?? '{}'); } catch { return {}; }
};
const fxWatch = (path: string, emit: () => void): (() => void) => {
  const subs = fxSubs.get(path) ?? new Set();
  fxSubs.set(path, subs);
  subs.add(emit);
  emit();
  return () => { subs.delete(emit); };
};
/** Those listening hear of a write. The Hub's own answer comes after the write, never within it: a check asks for that here, in ms. */
const fxTell = (path: string) => {
  const tell = () => fxSubs.get(path)?.forEach(f => f()), late = Number(localStorage.getItem('hub.fixture.late'));
  if (late) setTimeout(tell, late); else tell();
};
/** Settings merged as the Hub merges them: key by key, and the player's own layers (`own`) one by one. */
const fxPrefs = (was: unknown, p: Record<string, unknown>) => {
  const old = (was ?? {}) as Record<string, unknown>;
  return { ...old, ...p, ...(p.own ? { own: mergeOwn(old.own, p.own as OwnPatch) } : {}) };
};
/** Put whole docs in the fixture's store. `merge`: over what is there, `prefs` key by key. */
const fxPut = (path: string, docs: readonly (readonly [string, Record<string, unknown>])[], merge = false): Promise<void> => {
  const all = fxRead() as Record<string, Record<string, Record<string, unknown>>>;
  for (const [id, d] of docs) {
    const was = all[path]?.[id];
    all[path] = { ...all[path], [id]: merge && was ? { ...was, ...d, ...(d.prefs ? { prefs: fxPrefs(was.prefs, d.prefs as Record<string, unknown>) } : {}) } : d };
  }
  try { localStorage.setItem(FX_KEY, JSON.stringify(all)); } catch { return Promise.reject(new Error('not saved')); }
  fxTell(path);
  return Promise.resolve();
};

// Another tab of the same fixture is a second device: what it stores shows here too.
if (FIXTURES_ON && typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === FX_KEY) fxSubs.forEach(subs => subs.forEach(f => f())); });

/** Replace one doc whole, or with `null` delete it. Rejects when the Hub refuses; with no signal it waits. */
export function putDoc(path: string, id: string, data: Record<string, unknown> | null): Promise<void> {
  if (db) return data ? setDoc(doc(db, path, id), data) : deleteDoc(doc(db, path, id));
  if (!FIXTURES_ON) return Promise.reject(new Error('no database'));
  if (data) return fxPut(path, [[id, data]]);
  const all = fxRead();
  delete all[path]?.[id];
  try { localStorage.setItem(FX_KEY, JSON.stringify(all)); } catch { return Promise.reject(new Error('not saved')); }
  fxTell(path);
  return Promise.resolve();
}

/** Watch every doc of one collection, by id. */
export function watch<T>(path: string, onChange: (docs: Map<string, T>) => void, onError: () => void): () => void {
  if (db) {
    // Only what changed is read again: a page not written to is the object it was, however long the part.
    let docs = new Map<string, T>();
    return onSnapshot(collection(db, path), snap => {
      docs = new Map(docs);
      for (const { type, doc: d } of snap.docChanges()) if (type === 'removed') docs.delete(d.id); else docs.set(d.id, d.data() as T);
      onChange(docs);
    }, onError);
  }
  if (!FIXTURES_ON) { onError(); return () => {}; }
  return fxWatch(path, () => onChange(new Map(Object.entries(fxRead()[path] ?? {})) as Map<string, T>));
}

// ── The reader's setup, by sign-in account (#reader-setup, readerSetup.ts) ──
/** Whose setup: the sign-in account. Null: nobody is signed in. */
export const setupAccount = (): { uid: string; email?: string | null } | null => (db ? auth?.currentUser ?? null : FIXTURES_ON ? { uid: 'fixture' } : null);
/** The account's copy as the Hub itself holds it: undefined for none yet, null while the Hub is out of reach. */
export function watchSetup(uid: string, on: (v: unknown) => void): () => void {
  if (db) return onSnapshot(doc(db, 'readerSetup', uid), { includeMetadataChanges: true }, s => { if (s.metadata.fromCache) on(null); else if (!s.metadata.hasPendingWrites) on(s.get('v')); }, () => on(null));
  return FIXTURES_ON ? fxWatch('readerSetup', () => on((fxRead() as Record<string, Record<string, { v?: unknown }>>).readerSetup?.[uid]?.v)) : () => {};
}
/** Written only over the copy it was made from (`was`), so a device never writes over one it has not seen. Needs the signal:
 *  with none it fails, and the change waits on the device. */
export function putSetup(uid: string, v: string, was: unknown): Promise<void> {
  if (looksOnly({ roles: currentDirectorRoles() })) return Promise.resolve(); // the Executive Director's stays on the device (#executive-view)
  if (!db) return putDoc('readerSetup', uid, { v });
  const at = doc(db, 'readerSetup', uid);
  return runTransaction(db, async t => { if ((await t.get(at)).get('v') !== was) throw new Error('changed'); t.set(at, { v }); });
}

/** Writes the Hub has not settled yet, by collection and page doc, and who is told of a new one. */
const unheard = new Map<string, Map<string, Unheard>>();
const markSubs = new Map<string, Set<(own: boolean, kept?: { id: string; patch: StrokePatch }) => void>>();
const sameMark = (a: unknown, b: unknown) => { const x = (a ?? {}) as Record<string, unknown>, y = (b ?? {}) as Record<string, unknown>; return Object.keys({ ...x, ...y }).every(k => x[k] === y[k]); };
const samePages = (a: PartMarks, b: PartMarks) => a.size === b.size && [...b].every(([id, d]) => {
  const was = a.get(id), x = was?.strokes ?? {}, y = d.strokes ?? {};
  return was === d || (!!was && was.sha256 === d.sha256 && Object.keys({ ...x, ...y }).every(k => x[k] === y[k] || sameMark(x[k], y[k])));
});
const setUnheard = (path: string, id: string, w: Unheard | undefined) => {
  const docs = unheard.get(path) ?? new Map<string, Unheard>();
  if (w) unheard.set(path, docs.set(id, w));
  else if (docs.delete(id) && !docs.size) unheard.delete(path);
};

/** Watch one part's marks. `own`: only a write made here just now is new, and whoever made it has drawn it, or waits for the
 *  listener to. `onError`: they could not be read (signed out, or no longer on the roster). `known`: what is there already, for a
 *  layer just made: a write on it is told at once, not once the Hub has first answered. `same`: the listener's answer to a write
 *  made here, with nothing in it that was not told already. It comes as the next line begins, so it must not be painted (#reader-pen-lag). */
export function watchMarks(ownerId: string, key: string, onChange: (pages: PartMarks, own: boolean, same: boolean) => void, onError: () => void, known: PartMarks | null = null): () => void {
  const path = pagesPath(ownerId, key);
  let heard = known, told: PartMarks | null = null;
  const tell = (own: boolean, kept?: { id: string; patch: StrokePatch }) => {
    if (!heard) return;
    const pages: PartMarks = new Map(heard);
    for (const [id, w] of unheard.get(path) ?? []) pages.set(id, { sha256: w.sha256, ...heard.get(id), strokes: applyPatch(heard.get(id)?.strokes, w.strokes) });
    // A write that is kept nearly always leaves the page as it was, and a repaint would come under the next line.
    if (kept && told && Object.keys(kept.patch).every(k => sameMark(told?.get(kept.id)?.strokes?.[k], pages.get(kept.id)?.strokes?.[k]))) return;
    const same = !own && !!told && samePages(told, pages);
    if (!same) told = pages;
    onChange(told ?? pages, own, same);
  };
  const subs = markSubs.get(path) ?? new Set();
  markSubs.set(path, subs.add(tell));
  const off = watch<{ sha256?: unknown; strokes?: Record<string, unknown> }>(path, docs => {
    heard = docs;
    tell(false);
  }, onError);
  return () => { off(); subs.delete(tell); if (!subs.size && markSubs.get(path) === subs) markSubs.delete(path); };
}

// ── Shared layers and a part's settings (#reader-layers, docs/reader-layers.md) ──
/** A part's published layer docs by id (`s3_<writer>`), as stored. Read through layers.ts: nothing here is trusted. */
export type LayerDocs = Map<string, unknown>;

/** Watch what has been sent on one part: every layer, every writer, one listener. */
export function watchLayers(key: string, onChange: (docs: LayerDocs) => void, onError: () => void): () => void {
  // The standalone reader has no shared layers and its project no rule for them: nothing to listen to.
  return __ORG_STANDALONE__ ? () => {} : watch(layerPagesPath(key), onChange, onError);
}

/** Staff: every player's record of the parts their device was handed (#reader-fetch-table). Says nothing when it cannot be read. */
export function watchFetches(onChange: (docs: LayerDocs) => void): () => void {
  return watch('partFetches', onChange, () => {});
}

/** The rules read three docs for each Section write, and a batch may read twenty in all: six writes stay under that however they are counted. */
const SEND_BATCH = 6;

/**
 * One Send: each page doc replaced whole, then the writer's log merged (a
 * Section writer's name on it is the Hub's, and stays). Pages first, the log
 * last, in batches of SEND_BATCH. Rejects when the Hub refuses any of it;
 * with no signal it waits and goes later.
 */
export function sendLayers(key: string, pages: readonly (readonly [string, Record<string, unknown>])[], log: readonly [string, Record<string, unknown>]): Promise<void> {
  const path = layerPagesPath(key);
  if (!db) return FIXTURES_ON ? fxPut(path, pages).then(() => fxPut(path, [log], true)) : Promise.reject(new Error('no database'));
  const store = db;
  const sets: ((b: ReturnType<typeof writeBatch>) => void)[] = [
    ...pages.map(([id, d]) => (b: ReturnType<typeof writeBatch>) => { b.set(doc(store, path, id), d); }),
    b => { b.set(doc(store, path, log[0]), log[1], { merge: true }); },
  ];
  const commits: Promise<void>[] = [];
  for (let i = 0; i < sets.length; i += SEND_BATCH) {
    const batch = writeBatch(store);
    for (const set of sets.slice(i, i + SEND_BATCH)) set(batch);
    commits.push(batch.commit());
  }
  return Promise.all(commits).then(() => {});
}

/** Watch a player's settings doc for one part (read it through readPrefs). `known`: false when there is none on this device and no signal to ask the Hub. */
export function watchPrefs(ownerId: string, key: string, onChange: (data: unknown, known: boolean) => void): () => void {
  const path = `markings/${ownerId}/parts`;
  if (db) return onSnapshot(doc(db, path, key), snap => onChange(snap.data(), snap.exists() || !snap.metadata.fromCache), () => {});
  return FIXTURES_ON ? fxWatch(path, () => onChange(fxRead()[path]?.[key], true)) : () => {};
}

/** This device's word that its copy of a part's settings began as the Hub's own, whole. Kept beside that copy, across loads;
 *  a tab whose copies live in memory has none to vouch for, and leaves the other tabs' word alone. */
const wasRead = (ownerId: string, key: string, now?: boolean): boolean => {
  if (!persisting) return !!now;
  const k = `hub.settingsRead.${ownerId}/${key}`;
  try {
    if (now === false) localStorage.removeItem(k);
    else if (now) localStorage.setItem(k, '1');
    return localStorage.getItem(k) === '1';
  } catch { return !!now; } // private mode: only what is in hand now counts
};
/**
 * Calls `ready` once what a part keeps in `field` is really in hand, its bookmarks (`bm`, #reader-bookmarks), its crops
 * (`crop`, saved always with `pc`, #reader-crop), its jumps and smart buttons (`btn`, #reader-jumps), its half turn lines (`hs`, #reader-half-split) or the order of its pages (`ord`, #reader-rearrange): the Hub's copy; a copy here that holds it, or that began as the Hub's
 * (`wasRead`); or this device's own word that there is no settings doc. With no signal and none of those, an empty list is
 * not known to be empty, and saving over it would lose every one on the part. "Nothing unsent" is no proof: a
 * setting sent from a device that never read the part leaves a copy here with that one setting in it and nothing unsent.
 */
export function whenKnown(ownerId: string, key: string, field: 'bm' | 'crop' | 'btn' | 'hs' | 'ord' | 'fol', ready: () => void): () => void {
  if (!db) { ready(); return () => {}; }
  const ref = doc(db, `markings/${ownerId}/parts`, key);
  // No copy here any more: forget the part, or one this device makes after this would be trusted next time.
  getDocFromCache(ref).then(s => { if (wasRead(ownerId, key, s.exists() ? undefined : true) || !s.exists()) ready(); }, () => { wasRead(ownerId, key, false); });
  return onSnapshot(ref, { includeMetadataChanges: true }, s => {
    if (!s.metadata.fromCache) wasRead(ownerId, key, true);
    if (!s.metadata.fromCache || s.get(`prefs.${field}`) !== undefined) ready();
  }, () => {});
}

/** The settings placed by hand: the player's own layers, bookmarks, crops and turns, jumps and smart buttons, half turn lines, turns that follow a recording, the order of the pages. */
const PLACED = ['own', 'bm', 'crop', 'pc', 'turn', 'btn', 'hs', 'fol', 'ord'];
/** Merge settings into that doc. A setting that did not save is not worth a word to the player; what they placed by hand is (`failed`). */
export function writePrefs(ownerId: string, key: string, partPath: string, prefs: Record<string, unknown>, failed: () => void = () => {}): void {
  const path = `markings/${ownerId}/parts`;
  const data = { path: partPath.slice(0, 500), prefs };
  // What they placed by hand is what the saved sign answers for (#reader-saved); a switch or a zoom only makes it wait.
  const placed = Object.fromEntries(PLACED.filter(k => k in prefs).map(k => [k, prefs[k]]));
  void track(`${path}/${key}`, Object.keys(placed).length ? { prefs: placed } : {}, () => (db ? setDoc(doc(db, path, key), data, { merge: true }) : FIXTURES_ON ? fxPut(path, [[key, data]], true) : Promise.reject(new Error('no database')))).catch(failed);
}

/** Save one change to the player's own layers on a part (#reader-own-layers): the one way the list is written, always a patch and always merged, so it never takes a layer off that another device added. */
export function writeOwn(ownerId: string, key: string, partPath: string, patch: OwnPatch): void {
  if (Object.keys(patch).length) writePrefs(ownerId, key, partPath, { own: patch });
}

/**
 * Read a part's marks once, so the app's own offline copy (firestoreCache.ts)
 * has them before the hall: the settings, which name the player's own layers
 * (#reader-own-layers), and the marks on each of those. Hands back whether the Hub answered for all of it.
 */
export async function primeMarks(ownerId: string, key: string): Promise<boolean> {
  if (!db) return true;
  const store = db;
  const read = (k: string) => getDocs(collection(store, pagesPath(ownerId, k)));
  const [part, marks] = await Promise.all([getDoc(doc(store, `markings/${ownerId}/parts`, key)), read(key)]);
  const path: unknown = part.get('path');
  const own = typeof path === 'string' ? await Promise.all(liveOwn(readOwn(part.get('prefs.own'))).filter(l => l.id !== FIRST).map(async l => read(await markKey(ownPath(path, l.id))))) : [];
  // Last, and only when the Hub answered for all of it: a list of marks that came from here, empty, would never be asked for again.
  const heard = [part, marks, ...own].every(s => !s.metadata.fromCache);
  if (heard) wasRead(ownerId, key, true);
  return heard;
}

/**
 * For a copy to keep (#save-all): waits for the Hub's own answer on all the marks of a part, the player's, what others have sent on it
 * and, for a writer, their draft. A listener is told of this device's older copy first, and cannot say so. False with no signal.
 */
export async function marksAsked(ownerId: string, key: string, draftKey: string): Promise<boolean> {
  if (!db) return true;
  const store = db;
  const fresh = (path: string) => getDocs(collection(store, path)).then(s => !s.metadata.fromCache);
  // Shared layers refused (PartReader's `handed`) are an answer too.
  return (await Promise.all([primeMarks(ownerId, key), fresh(layerPagesPath(key)).catch(() => true), !draftKey || fresh(pagesPath(ownerId, draftKey))])).every(Boolean);
}

/**
 * For every part that opens with no signal, at each visit (`keepAhead`), so that a bookmark or a crop can be made in a hall with no
 * signal. The settings are asked of the Hub every time: a copy read here long ago is taken for the kept list there, and one
 * bookmark made on it would be saved over all that another device has added since. The marks are read once, with the first
 * copy, and again when that copy is gone (signed out, the cache cleared).
 */
export async function readAhead(ownerId: string, key: string): Promise<void> {
  if (!db || !persisting) return;
  const ref = doc(db, `markings/${ownerId}/parts`, key);
  if (wasRead(ownerId, key) && await getDocFromCache(ref).then(() => true, () => false)) await getDocFromServer(ref);
  else {
    wasRead(ownerId, key, false); // a note left from before signing out says nothing of what is read now
    await primeMarks(ownerId, key);
    if (!wasRead(ownerId, key)) throw new Error('not read from the Hub');
  }
}
/** A round of `readAhead` now, and at every visit after: the app back in front (a Home Screen app is left open for days), or the
 *  signal back. Not twice in half a minute. A round that missed a part is made again by itself, for no event need tell that a
 *  weak signal is good now: after half a minute, then twice as long each time, to ten minutes. Hands back how to stop. */
export function keepAhead(ownerId: string, paths: () => Promise<string[]>): () => void {
  const REST = 30_000;
  let on = true, next = 0, wait = REST, timer: ReturnType<typeof setTimeout> | undefined;
  const go = async () => {
    if (!on || document.visibilityState === 'hidden' || Date.now() < next) return;
    clearTimeout(timer);
    next = Date.now() + REST;
    // ponytail: side by side, so one that hangs holds up no other; a few at a time if a large library slows an old iPad.
    const got = await paths().then(all => Promise.allSettled([...new Set(all)].map(async p => readAhead(ownerId, await markKey(p))))).catch(() => null);
    if (got?.every(r => r.status === 'fulfilled')) { wait = REST; return; }
    next = 0;
    clearTimeout(timer);
    if (on) timer = setTimeout(go, wait);
    wait = Math.min(wait * 2, 600_000);
  };
  void go();
  document.addEventListener('visibilitychange', go);
  window.addEventListener('online', go);
  return () => { on = false; clearTimeout(timer); document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go); };
}

/** Merge one change into a page's doc. Rejects only when the Hub refuses it; with no signal it waits. */
export function writeMarks(ownerId: string, key: string, page: number, spill: Spill, patch: StrokePatch, sha256?: string, partPath?: string, partName?: string): Promise<void> {
  const path = pagesPath(ownerId, key);
  // `partPath`, `partName`: which file these marks are on and which music, in the clear (the key is only a hash).
  // The name is what brings them back when the piece is programmed again under a new file.
  const on = partPath ? { path: partPath, part: partName } : undefined;
  const fxWrite = (): Promise<void> => {
    const all = fxRead(), was = all[path]?.[pageDocId(page, spill)] ?? {};
    all[path] = { ...all[path], [pageDocId(page, spill)]: { ...was, ...pageWrite({}, null, sha256, on), strokes: applyPatch(was.strokes, patch) } };
    try { localStorage.setItem(FX_KEY, JSON.stringify(all)); } catch { return Promise.reject(new Error('not saved')); }
    fxSubs.get(path)?.forEach(f => f());
    return Promise.resolve();
  };
  // A fixture can answer late, as the Hub does: so many ms after each write (reader-shapes.browser-check.mjs).
  const late = !db && FIXTURES_ON ? Number(localStorage.getItem('hub.fixture.late')) : 0;
  if (db || late) {
    // Its own object, so that Redo sending one patch twice is two writes to settle.
    const mine = { ...patch };
    const id = pageDocId(page, spill), store = db;
    const sent = track(`${path}/${id}`, Object.keys(patch).length ? { strokes: patch } : { sha256 }, () => (store ? setDoc(doc(store, path, id), pageWrite(patch, deleteField(), sha256, on), { merge: true }) : new Promise(r => setTimeout(r, late)).then(fxWrite)));
    if (Object.keys(patch).length) setUnheard(path, id, addUnheard(unheard.get(path)?.get(id), mine, sha256));
    const tell = (own: boolean) => markSubs.get(path)?.forEach(f => f(own));
    const settled = () => { const w = unheard.get(path)?.get(id); if (w) setUnheard(path, id, settleUnheard(w, mine)); };
    tell(true);
    // Kept: the listener has had it since this device's own store took it. It says nothing more, so the page is looked at
    // again: another device may have changed the same mark meanwhile. Refused: it comes off the page.
    // ponytail: with no signal, a second tab's change to a mark this tab has just changed too shows here only once both are kept.
    return sent.then(() => { settled(); markSubs.get(path)?.forEach(f => f(false, { id, patch: mine })); }, e => { settled(); tell(false); throw e; });
  }
  return FIXTURES_ON ? track(`${path}/${pageDocId(page, spill)}`, { strokes: patch }, fxWrite) : Promise.reject(new Error('no database'));
}
