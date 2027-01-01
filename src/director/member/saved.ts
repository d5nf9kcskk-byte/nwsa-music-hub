import { doc, getDocFromServer, waitForPendingWrites } from 'firebase/firestore';
import { db, persisting } from '../firebase';

declare const __ORG_STANDALONE__: boolean;

/**
 * Whether what a person wrote on their music is on the Hub (#reader-saved, AISO; `.claude/rules/aiso-reader-saved.md`).
 *
 * "Saved" needs all of these, and is said only then:
 *  - every write made in this tab was accepted (`flying`);
 *  - this device's own store has nothing left to send, in any tab and from any earlier visit (`waitForPendingWrites`);
 *  - every picture is in Storage;
 *  - what an earlier visit or another tab left unsettled (`hub.unsent.*`) is read on the Hub itself. A write refused while the
 *    app was shut tells nobody, and a tab that lives in memory (firestoreCache.ts) cannot see the device's store at all.
 */
export type Saved = 'saved' | 'saving' | 'waiting' | 'late' | 'lost';

/** Online this long with something not taken yet, and "Saving" is no longer the word. */
export const SLOW_MS = 6_000;
/** How often it is asked again while something is not saved. */
const AGAIN_MS = 3_000;
/** A write the Hub takes at once is never noted on the device. */
const NOTE_MS = 1_000;
const PRE = 'hub.unsent.';
const ME = PRE + Math.random().toString(36).slice(2, 10);

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** A short number for a value, the keys in order: the Hub hands them back in an order of its own. Nothing there is ''. */
const sumOf = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  let h = 5381;
  for (const c of JSON.stringify(v, (_, x: unknown) => (plain(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))) h = Math.imul(h, 33) ^ c.charCodeAt(0);
  return (h >>> 0).toString(36);
};
/** Each field a merge sets, as `strokes/<id>/pts`, with what it should then hold. */
const fieldsOf = (v: unknown, at = ''): [string, string][] => (v === undefined ? []
  : plain(v) && (!at || Object.keys(v).length) ? Object.entries(v).flatMap(([k, x]) => fieldsOf(x, at ? `${at}/${k}` : k)) : [[at, sumOf(v)]]);
/** One is the other, or is inside it: of two writes that are, only the later can be read on the Hub. */
const overlaps = (a: string, b: string) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
const fieldAt = (d: unknown, at: string) => at.split('/').reduce<unknown>((v, k) => (plain(v) ? v[k] : undefined), d);

// ── What this tab has written ──
type Note = { h: string; lost?: boolean };
/** What is not settled, by doc and field. One object a write, so an answer never settles a later write to the same field. */
const notes = new Map<string, Map<string, Note>>();
const flying = new Set<Promise<unknown>>();
/** Fields written here since the last note: an older note of them, from another tab or visit, has nothing more to say. */
const fresh = new Map<string, Set<string>>();
let since = 0, noteTimer: ReturnType<typeof setTimeout> | undefined, noted = false;
const hears = new Set<() => void>();

const keep = () => {
  clearTimeout(noteTimer);
  noteTimer = undefined;
  // Not from a tab in memory: the older write may still be in the device's store, to be sent over this one.
  if (fresh.size && persisting) for (const key of others()) renote(key, (at, k, h) => (!h.startsWith('!') && [...fresh.get(at) ?? []].some(f => overlaps(f, k)) ? null : h));
  fresh.clear();
  try {
    if (notes.size) localStorage.setItem(ME, JSON.stringify(Object.fromEntries([...notes].map(([at, of]) => [at, Object.fromEntries([...of].map(([k, n]) => [k, (n.lost ? '!' : '') + n.h]))]))));
    else if (noted) localStorage.removeItem(ME);
    noted = notes.size > 0;
  } catch { /* no room, or private mode: the device's own store is still asked */ }
};
// ponytail: the whole note is written again, at most once a second; note by document if someone writes thousands of marks offline.
const keepSoon = () => { noteTimer ??= setTimeout(keep, NOTE_MS); };
if (typeof window !== 'undefined') {
  // A Home Screen app is ended with no word but this one.
  window.addEventListener('pagehide', () => { if (noteTimer) keep(); });
  document.addEventListener('visibilitychange', () => { if (noteTimer && document.visibilityState === 'hidden') keep(); });
}

/** Every write of a part's things goes through here: `data` is what is merged into the doc `at` (null: that field taken out).
 *  A store that throws at once (firestoreCache.ts) has refused like any other. */
export function track(at: string, data: Record<string, unknown>, write: () => Promise<unknown>): Promise<void> {
  // The reader on its own shows no sign, so nothing there would ever read a note (#reader-standalone).
  if (__ORG_STANDALONE__) return write().then(() => {});
  const mine = fieldsOf(data).map(([k, h]) => [k, { h } as Note] as const), of = notes.get(at) ?? new Map<string, Note>();
  if (mine.length) notes.set(at, of);
  if (mine.length && !fresh.has(at)) fresh.set(at, new Set());
  for (const k of of.keys()) if (mine.some(([m]) => overlaps(m, k))) of.delete(k);
  for (const [k, n] of mine) { of.set(k, n); fresh.get(at)?.add(k); }
  let sent: Promise<void>;
  try { sent = write().then(() => {}); } catch (e) { sent = Promise.reject(e); }
  if (!flying.size) since = Date.now();
  flying.add(sent);
  const settled = (ok: boolean) => {
    flying.delete(sent);
    for (const [k, n] of mine) if (of.get(k) === n) { if (ok) of.delete(k); else n.lost = true; }
    if (!of.size && notes.get(at) === of) notes.delete(at);
    keepSoon();
    for (const f of hears) f();
  };
  sent.then(() => settled(true), () => settled(false));
  keepSoon();
  for (const f of hears) f();
  return sent;
}

// ── What another tab or an earlier visit left ──
type Left = Record<string, Record<string, string>>;
const others = (): string[] => { try { return Object.keys(localStorage).filter(k => k.startsWith(PRE) && k !== ME); } catch { return []; } };
const leftIn = (key: string): Left => { try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? '{}'); return plain(v) ? v as Left : {}; } catch { return {}; } };
/** A note changed as it is now, in one go: its own tab may have written it again meanwhile. `f`: what a field's becomes, or null for none. */
const renote = (key: string, f: (at: string, k: string, h: string) => string | null) => {
  const left = leftIn(key), was = JSON.stringify(left);
  for (const [at, of] of Object.entries(left)) {
    for (const [k, h] of Object.entries(of)) { const now = f(at, k, h); if (now === null) delete of[k]; else of[k] = now; }
    if (!Object.keys(of).length) delete left[at];
  }
  const now = JSON.stringify(left);
  if (now !== was) try { if (now === '{}') localStorage.removeItem(key); else localStorage.setItem(key, now); } catch { /* as `keep` */ }
};
const mineIn = (owner: string, left: Left) => Object.entries(left).filter(([at]) => at.startsWith(`markings/${owner}/`));
/** Fields the Hub did not hold, and when that was first seen. Still missing a second later, it is lost: once may be another tab in the middle of a change. */
const missed = new Map<string, number>();
/** Ask the Hub for what was left. Throws with no answer. True once none of it is in doubt.
 *  ponytail: a list another device saved since reads as lost here too. That says "look", never "saved". */
async function settleLeft(owner: string): Promise<boolean> {
  let sure = true;
  if (!db) return sure; // a fixture has no Hub to ask
  for (const key of others()) for (const [at, of] of mineIn(owner, leftIn(key))) {
    const now = (await getDocFromServer(doc(db, at))).data();
    renote(key, (on, k, h) => {
      if (on !== at) return h;
      const id = `${key} ${at} ${k} ${h}`;
      if (of[k] !== h) { sure = false; return h; }
      if (sumOf(fieldAt(now, k)) === h.replace('!', '')) { missed.delete(id); return null; }
      if (h.startsWith('!')) return h;
      // A tab in memory cannot see whether the device's store still has it to send: not saved, and not lost either.
      if (!persisting) { sure = false; return h; }
      const first = missed.get(id) ?? Date.now();
      if (Date.now() - first >= NOTE_MS) { missed.delete(id); return `!${h}`; }
      missed.set(id, first);
      sure = false;
      return h;
    });
  }
  return sure;
}

const anyLost = (owner: string) => [...notes].some(([at, of]) => at.startsWith(`markings/${owner}/`) && [...of.values()].some(n => n.lost))
  || others().some(key => mineIn(owner, leftIn(key)).some(([, of]) => Object.values(of).some(h => h.startsWith('!'))));
/** The person has read that something was not saved. */
export function forgetLost(owner: string): void {
  for (const [at, of] of notes) if (at.startsWith(`markings/${owner}/`)) { for (const [k, n] of of) if (n.lost) of.delete(k); if (!of.size) notes.delete(at); }
  keep();
  for (const key of others()) renote(key, (at, _, h) => (h.startsWith('!') && at.startsWith(`markings/${owner}/`) ? null : h));
  for (const f of hears) f();
}

/** Told how `owner`'s things stand, now and at each change; null until it is known. `pictures`: how many are not in Storage yet. */
export function watchSaved(owner: string, pictures: () => Promise<number>, on: (s: Saved | null) => void): () => void {
  let clear = false, round = 0, from = Date.now(), told: Saved | null = null, off = false;
  const tell = () => {
    if (off) return;
    const at = flying.size ? Math.min(since, from) : from;
    told = anyLost(owner) ? 'lost' : clear && !flying.size ? 'saved' : navigator.onLine === false ? 'waiting' : Date.now() - at > SLOW_MS ? 'late' : flying.size || told ? 'saving' : null;
    on(told);
  };
  const ask = async () => {
    const n = ++round;
    let ok = false;
    try {
      if (db) await waitForPendingWrites(db); else await Promise.allSettled([...flying]);
      // With no signal every ask waits here, and they are all let go at once: only the last one goes on.
      if (n !== round) return;
      ok = !(await pictures()) && await settleLeft(owner);
    } catch { /* no answer: not known to be saved */ }
    if (n !== round) return;
    if (clear && !ok) from = Date.now();
    clear = ok;
    tell();
  };
  /** Something was written, here or in another tab: in doubt until asked. */
  const doubt = () => { if (clear) from = Date.now(); clear = false; tell(); void ask(); };
  const stored = (e: StorageEvent) => { if (e.key?.startsWith(PRE)) doubt(); };
  const back = () => { tell(); void ask(); };
  const timer = setInterval(() => { if (told !== 'saved') back(); }, AGAIN_MS);
  hears.add(doubt);
  window.addEventListener('storage', stored);
  window.addEventListener('online', back);
  window.addEventListener('offline', back);
  document.addEventListener('visibilitychange', back);
  back();
  return () => {
    off = true; clearInterval(timer); hears.delete(doubt);
    window.removeEventListener('storage', stored); window.removeEventListener('online', back); window.removeEventListener('offline', back);
    document.removeEventListener('visibilitychange', back);
  };
}
