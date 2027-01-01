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
export type Saved = 'saved' | 'saving' | 'waiting' | 'late' | 'shut' | 'lost';
/** `shut`: a tab in memory that has sent all of its own. What is left is in the device's store, and only a Hub opened afresh sends that. */

/** Online this long with something not taken yet, and "Saving" is no longer the word. */
export const SLOW_MS = 6_000;
/** How often it is asked again while something is not saved. */
const AGAIN_MS = 3_000;
/** A write the Hub takes at once is never noted on the device. */
const NOTE_MS = 1_000;
const PRE = 'hub.unsent.';
const ME = PRE + Math.random().toString(36).slice(2, 10);
/** What a tab in memory had taken while an older write of the same field may still be in the device's store, to be sent over it. */
const ASIDE = `${ME}.`;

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
const upOf = (k: string) => k.split('/').map((_, i, all) => all.slice(0, i + 1).join('/'));
/** Whether a field is one of these, is inside one, or holds one: of two writes that are, only the later can be read on the Hub. */
const overlap = (fields: Iterable<string>) => {
  const all = new Set(fields), up = new Set([...all].flatMap(upOf));
  return (k: string) => up.has(k) || upOf(k).some(u => all.has(u));
};
const fieldAt = (d: unknown, at: string) => at.split('/').reduce<unknown>((v, k) => (plain(v) ? v[k] : undefined), d);

// ── What this tab has written ──
/** `part`: a piece of it was written again here, which does not put right a refusal of the whole; false: all of it was. `kept`: it is in this tab's note. */
type Note = { h: string; lost?: boolean; part?: boolean; kept?: boolean };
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
  if (fresh.size && persisting) {
    const newer = new Map([...fresh].map(([at, f]) => [at, overlap(f)]));
    for (const key of others()) renote(key, (at, k, h) => (!h.startsWith('!') && newer.get(at)?.(k) ? null : h));
  }
  fresh.clear();
  // And what another tab took out of this one's note, for the same reason or because it was read there, stays out.
  const mine = leftIn(ME);
  for (const [at, of] of notes) { for (const [k, n] of of) if (n.kept && mine[at]?.[k] === undefined) of.delete(k); if (!of.size) notes.delete(at); }
  try {
    if (notes.size) localStorage.setItem(ME, JSON.stringify(Object.fromEntries([...notes].map(([at, of]) => [at, Object.fromEntries([...of].map(([k, n]) => [k, (n.lost ? '!' : '') + n.h]))]))));
    else if (noted) localStorage.removeItem(ME);
    noted = notes.size > 0;
    for (const of of notes.values()) for (const n of of.values()) n.kept = true;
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
  const now = overlap(mine.map(([k]) => k)), set = new Set(mine.map(([k]) => k));
  for (const [k, n] of of) if (now(k)) { n.part = !set.has(k) && !upOf(k).some(u => set.has(u)); if (!n.part || !n.lost) of.delete(k); }
  for (const [k, n] of mine) { of.set(k, n); fresh.get(at)?.add(k); }
  let sent: Promise<void>;
  try { sent = write().then(() => {}); } catch (e) { sent = Promise.reject(e); }
  if (!flying.size) since = Date.now();
  flying.add(sent);
  const settled = (ok: boolean) => {
    flying.delete(sent);
    if (ok && !persisting) putAside(at, mine.filter(([k, n]) => notes.get(at)?.get(k) === n));
    const left = notes.get(at) ?? of;
    for (const [k, n] of mine) if (ok) { if (left.get(k) === n) left.delete(k); } else if (left.get(k) === n || (n.part !== false && !left.has(k))) { n.lost = true; n.kept = false; left.set(k, n); }
    if (left.size) notes.set(at, left); else notes.delete(at);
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
const putAside = (at: string, took: (readonly [string, Note])[]) => {
  const older = others().filter(key => key !== ASIDE).map(key => overlap(Object.keys(leftIn(key)[at] ?? {})));
  const held = took.filter(([k]) => older.some(o => o(k)));
  if (!held.length) return;
  const left = leftIn(ASIDE), now = overlap(held.map(([k]) => k));
  left[at] = { ...Object.fromEntries(Object.entries(left[at] ?? {}).filter(([k]) => !now(k))), ...Object.fromEntries(held.map(([k, n]) => [k, n.h])) };
  try { localStorage.setItem(ASIDE, JSON.stringify(left)); } catch { /* as `keep` */ }
};
const mineIn = (owner: string, left: Left) => Object.entries(left).filter(([at]) => at.startsWith(`markings/${owner}/`));
/** Fields the Hub did not hold, and when that was first seen. Still missing a second later, it is lost: once may be another tab in the middle of a change. */
const missed = new Map<string, number>();
/** Ask the Hub for what was left. Throws with no answer. True once none of it is in doubt.
 *  ponytail: a list another device saved since reads as lost here too. That says "look", never "saved". */
async function settleLeft(owner: string): Promise<boolean> {
  let sure = true;
  if (!db) return sure; // a fixture has no Hub to ask
  for (const key of others()) {
    const left = mineIn(owner, leftIn(key)), got = new Map<string, unknown>();
    const heard = await Promise.allSettled(left.map(async ([at]) => { got.set(at, (await getDocFromServer(doc(db!, at))).data()); }));
    const was = Object.fromEntries(left);
    renote(key, (at, k, h) => {
      if (!got.has(at)) return h;
      const id = `${key} ${at} ${k} ${h}`;
      if (was[at][k] !== h) { sure = false; return h; }
      if (sumOf(fieldAt(got.get(at), k)) === h.replace('!', '')) {
        missed.delete(id);
        // In memory: there now, but a write still in the device's store may come over it. The note stays for whoever can see the store.
        return persisting ? null : h;
      }
      if (h.startsWith('!')) return h;
      // A tab in memory cannot see whether the device's store still has it to send: not saved, and not lost either.
      if (!persisting) { sure = false; return h; }
      const first = missed.get(id) ?? Date.now();
      if (Date.now() - first >= NOTE_MS) { missed.delete(id); return `!${h}`; }
      missed.set(id, first);
      sure = false;
      return h;
    });
    const no = heard.find(x => x.status === 'rejected');
    if (no) throw no.reason;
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
  let clear = false, round = 0, reading = 0, asked = 0, from = Date.now(), told: Saved | null = null, off = false, theirs = false;
  const tell = () => {
    if (off) return;
    const at = flying.size ? Math.min(since, from) : from;
    told = anyLost(owner) ? 'lost' : clear && !flying.size ? 'saved' : navigator.onLine === false ? 'waiting' : Date.now() - at > SLOW_MS ? (theirs && !flying.size ? 'shut' : 'late') : flying.size || told ? 'saving' : null;
    on(told);
  };
  /** A round is reading the Hub. One that has had no answer for half a minute is not waited for. */
  const busy = () => Date.now() - reading < 10 * AGAIN_MS;
  const ask = async () => {
    const n = ++round;
    asked = Date.now();
    const was = theirs;
    theirs = false; // while this waits on a write not tracked here (a Send), keep it open
    let ok = false, me = 0;
    try {
      if (db) await waitForPendingWrites(db); else await Promise.allSettled([...flying]);
      // With no signal every ask waits here. Only the newest may read: one from before the last write has not waited for it, and what
      // it read could be written over. A newer one that comes while this reads is asked at its end. A sign taken down asks nothing more.
      if (off || n !== round || busy()) return;
      reading = me = Date.now();
      theirs = was; // a slow round does not change the words back and forth
      const some = await pictures();
      ok = !some && await settleLeft(owner);
      theirs = !some && !ok && !persisting;
    } catch { theirs = false; /* no answer: not known to be saved */ }
    if (me && me === reading) reading = 0;
    if (n !== round) { if (me) void ask(); return; }
    if (clear && !ok) from = Date.now();
    clear = ok;
    tell();
  };
  /** Something was written, here or in another tab: in doubt until asked. */
  const doubt = () => { if (clear) from = Date.now(); clear = false; tell(); void ask(); };
  const stored = (e: StorageEvent) => { if (e.key?.startsWith(PRE)) doubt(); };
  const back = () => { tell(); void ask(); };
  // Something lost stays said until it is read: no need to read it all again every three seconds meanwhile.
  const timer = setInterval(() => { if (told !== 'saved') tell(); if (told !== 'saved' && !busy() && (told !== 'lost' || !clear || Date.now() - asked >= 10 * AGAIN_MS)) void ask(); }, AGAIN_MS);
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
