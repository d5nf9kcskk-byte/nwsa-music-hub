/**
 * The reader's setup follows the ACCOUNT (#reader-setup; Grant, 2026-12-31: "how I set it up under my account should
 * always show up the same for every single view"). One small doc, `readerSetup/{sign-in account id}`: never the marks'
 * owner, which is another id in the office than on the player page.
 *
 * localStorage stays the copy the reader draws from, so the bar is there at once and with no signal. The account's copy is
 * one text (`v`, JSON): each item with the time it last changed, `{ "style.pen": [time, value], … }`, so two devices that
 * change different things keep both; the later change of one item stands, and on a tie the account's. The pens are merged
 * as a list (`mergePens`). Nothing is sent before the Hub has answered with what it holds, so an old change made with no
 * signal never covers a newer one unseen.
 *
 * A NEW KEY of the reader is per device unless it is named in WHOLE or SPLIT here. Pure but for the storage and the two
 * calls it is handed; pinned by readerSetup.selfcheck.ts.
 */
import { ALPHA, MIN_ALPHA, WIDTH, clampWidth, isColor, paintOf, type Color, type Tool } from './markings.ts';
import { clampAccuracy, clampBeats, clampBpm, clampCountBars, clampRef, clampSub, clampTranspose, clampVol, seeOf, soundOf, toneOf } from './practice.ts';
import { ACCOUNT_KEY, DEFAULT_SETTINGS, SETUP_KEYS, claimSetup, type SetupRecord } from './readerSettings.ts';

/** Each tool's own colour, width and opacity, as last picked (#reader-palette). */
export type Style = { c: Color; w: number; a: number };
/** A pen on the bar (#reader-pens): a pen or highlighter with its colour, width and opacity. The list's order is the bar's. */
export type SavedPen = { t: 'pen' | 'hi' } & Style;
export const PENS_MAX = 24;
/** What has a colour, width and opacity of its own: each tool, and the shapes, which are pen lines but keep their own (#reader-shape-look). */
export const STYLE_IDS = ['pen', 'hi', 'st', 'tx', 'wo', 'sh'] as const;
export type StyleId = Tool | 'sh';
/** The tool whose widths and starting look it has. */
export const styledAs = (id: StyleId): Tool => (id === 'sh' ? 'pen' : id);
const startsAs = (id: StyleId): Style => ({ c: 'k', w: WIDTH[styledAs(id)], a: ALPHA[styledAs(id)] });
/** The pens on the bar until there is a list of one's own: shown, and not written until one is added or taken off. */
export const FIRST_PENS: SavedPen[] = [...(['k', 'r', 'b', '#16a34a'] as const).map(c => ({ t: 'pen' as const, c, w: WIDTH.pen, a: ALPHA.pen })), { t: 'hi', c: 'k', w: WIDTH.hi, a: ALPHA.hi }];
export const cleanPens = (v: unknown): SavedPen[] => (Array.isArray(v) ? v as unknown[] : [])
  .filter((x): x is SavedPen => { const p = x as SavedPen | null; return !!p && (p.t === 'pen' || p.t === 'hi') && isColor(p.c) && typeof p.w === 'number' && typeof p.a === 'number' && p.a >= MIN_ALPHA && p.a <= 1; })
  .slice(0, PENS_MAX).map(p => ({ t: p.t, c: p.c, w: clampWidth(p.t, p.w), a: p.a }));
/** One pen and another write alike: the same colour as it is seen (the first black is kept as a letter, the palette's as a number), thickness and opacity. */
export const samePen = (p: SavedPen, q: SavedPen) => p.t === q.t && paintOf(p.t, p.c) === paintOf(q.t, q.c) && p.w === q.w && p.a === q.a;
const has = (list: readonly SavedPen[], p: SavedPen) => list.some(q => samePen(p, q));
/** `list` with one pen out for each in `gone`. Two pens may be alike (#reader-pen-copy), so pens are counted, never only looked up. */
const less = (list: readonly SavedPen[], gone: readonly SavedPen[]): SavedPen[] => {
  const left = [...gone];
  return list.filter(p => { const i = left.findIndex(q => samePen(p, q)); if (i >= 0) left.splice(i, 1); return i < 0; });
};

/** The pens were put in another order since `base`: more than taken off, or added at the end. */
const moved = (base: readonly SavedPen[], list: readonly SavedPen[]) => {
  const added = less(list, base);
  let at = 0, past = false;
  return list.some(p => {
    const i = base.findIndex((q, n) => n >= at && samePen(p, q));
    if (i < 0) { past = true; return !has(added, p); }
    at = i + 1;
    return past;
  });
};

/** Two devices' lists since they last agreed (`base`): the account's order, less what was taken off here, then what was
 *  added here. The order is this device's when only this one moved a pen (#reader-pen-order). With no base (each had pens before
 *  there was an account copy) it is every pen of both. The same pen added on both is added once. */
export function mergePens(base: readonly SavedPen[], here: readonly SavedPen[], there: readonly SavedPen[]): SavedPen[] {
  const [lead, rest] = moved(base, here) && !moved(base, there) ? [here, there] : [there, here];
  return [...less(lead, less(base, rest)), ...less(less(rest, base), less(lead, base))].slice(0, PENS_MAX);
}

/** In hand and not on the bar, which is full: known, so a value that a drag passes does not take up the pen that is like it. */
export const OFF_BAR = -2;
/** The pen in hand, at `at` on the bar, is changed to `next` where it stands (#reader-pen-copy). One that is not on the bar
 *  (below 0) goes on the end, or stays off a full bar (OFF_BAR). `at`: where it is now. */
export function changedPen(pens: readonly SavedPen[], at: number, next: SavedPen): { pens: SavedPen[]; at: number } {
  if (at >= 0) return { pens: pens.map((p, i) => (i === at ? next : p)), at };
  return pens.length < PENS_MAX ? { pens: [...pens, next], at: pens.length } : { pens: [...pens], at: OFF_BAR };
}
/** Which pen of the bar is in hand: the one last taken up (`at`) while it is still that pen, else the first like it, or -1. Off a
 *  full bar (OFF_BAR), none is. */
export const penIn = (pens: readonly SavedPen[], at: number, now: SavedPen): number =>
  (at === OFF_BAR ? -1 : pens[at] && samePen(pens[at], now) ? at : pens.findIndex(p => samePen(p, now)));

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** An item: when it last changed (0: never, as it came; 1: before there was an account copy), and its value. */
type Item = [number, unknown];
export type Items = Record<string, Item>;
const key = (name: string) => `hub.partReader.${name}`;
/** Keys whose value is one item, and keys that hold several, each an item of its own. */
const WHOLE = SETUP_KEYS.whole, SPLIT = SETUP_KEYS.split;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const read = (ls: Store, k: string): unknown => { try { return JSON.parse(ls.getItem(k) ?? 'null'); } catch { return null; } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What this device's keys hold now, item by item. */
function here(ls: Store): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of WHOLE) { const v = read(ls, key(k)); if (v !== null) out[k] = v; }
  for (const k of SPLIT) for (const [id, v] of Object.entries(obj(read(ls, key(k))))) out[`${k}.${id}`] = v;
  return out;
}
function putHere(ls: Store, items: Items, names: readonly string[]) {
  for (const k of WHOLE) if (names.includes(k)) ls.setItem(key(k), JSON.stringify(items[k][1]));
  for (const k of SPLIT) {
    const mine = names.filter(n => n.startsWith(`${k}.`));
    if (mine.length) ls.setItem(key(k), JSON.stringify({ ...obj(read(ls, key(k))), ...Object.fromEntries(mine.map(n => [n.slice(k.length + 1), items[n][1]])) }));
  }
}

/** The account's copy as stored. Nothing in it is trusted: an item that is not [time, value] is left out. */
export function readItems(v: unknown): Items {
  let all: unknown = null;
  try { all = typeof v === 'string' ? JSON.parse(v) : null; } catch { /* not ours */ }
  return Object.fromEntries(Object.entries(obj(all)).filter((e): e is [string, Item] => Array.isArray(e[1]) && e[1].length === 2 && Number.isFinite(e[1][0]) && e[1][0] > 0 && e[1][1] !== null));
}

/** The metronome's, the tuner's and the A began to follow the account after records were already kept (#reader-tool-settings). */
const LATE = /^(metro\.|tuner\.|a4$)/;
/** What a newer app brings that an older one's record lacks, as it starts: each setting, and the shapes' own look. */
const BROUGHT: Record<string, unknown> = { ...Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [`settings.${k}`, v])), 'style.sh': startsAs('sh') };
/** The metronome's and the tuner's settings as a card starts them. An app from before these followed the account kept the whole
 *  card when one thing was touched, so one of these still at its start was not chosen. */
const PLAIN: Record<string, unknown> = {
  'metro.bpm': clampBpm(undefined), 'metro.beats': clampBeats(undefined), 'metro.sub': clampSub(undefined), 'metro.sound': soundOf(undefined).id, 'metro.vol': clampVol(undefined),
  'metro.accent': true, 'metro.see': seeOf(undefined), 'metro.lead': false, 'metro.bars': clampCountBars(undefined), 'metro.along': false,
  'tuner.shift': clampTranspose(undefined), 'tuner.ref': clampRef(undefined), 'tuner.acc': clampAccuracy(undefined), 'tuner.tone': toneOf(undefined),
};
/** This device's items with a new time on each that changed since they were last looked at. One of those this record never had, at its
 *  start, is one the app has just brought: nobody chose it, so it takes no time, and what another device chose stands. */
function noted(rec: SetupRecord, ls: Store, now: number, first: boolean): Items {
  const at = { ...rec.at } as Items;
  for (const [n, v] of Object.entries(here(ls))) if (!at[n] || !same(at[n][1], v)) at[n] = [!at[n] && same(v, BROUGHT[n] ?? (first ? PLAIN[n] : undefined)) ? 0 : first ? 1 : Math.max(now, (at[n]?.[0] ?? 0) + 1), v];
  return at;
}

/** The device's items and the account's made one. `take`: what changes here; `send`: the account lacks something. */
export function mergeSetup(at: Items, base: SetupRecord['base'], there: Items, now: number): { at: Items; base: SetupRecord['base']; take: string[]; send: boolean } {
  const out = { ...at }, take: string[] = [];
  let send = false;
  for (const n of new Set([...Object.keys(at), ...Object.keys(there)])) {
    const h = at[n] as Item | undefined, t = there[n] as Item | undefined;
    if (n === 'pens' && h && t && h[0] > base.t && t[0] > base.t && !same(h[1], t[1])) {
      const list = mergePens(base.pens as SavedPen[], cleanPens(h[1]), cleanPens(t[1]));
      if (same(list, t[1])) out[n] = t; else { out[n] = [Math.max(now, h[0], t[0]) + 1, list]; send = true; }
    } else if (t && (!h || t[0] >= h[0] || (n === 'pens' && h[0] <= base.t && t[0] > base.t))) out[n] = t;
    else if (h && h[0] > 0) send = true;
    if (!h || !same(h[1], out[n][1])) take.push(n);
  }
  // What the account holds is what the two agreed on: an unsent change here stays newer than it.
  return { at: out, base: there.pens ? { t: there.pens[0], pens: cleanPens(there.pens[1]) } : base, take, send };
}

const record = (ls: Store) => read(ls, ACCOUNT_KEY) as SetupRecord | null;

/**
 * Before the reader draws: the setup on this device is this account's (claimSetup), and it has a record to compare with.
 * The first time, a pen in hand that was never kept (the bar said "not saved") is kept: it is one he made.
 */
export function openSetup(ls: Store, who: { uid: string; email?: string | null }): void {
  try {
    claimSetup(ls, who);
    const rec = record(ls);
    if (rec?.at) {
      // An older app keeps only the settings and tools it knows: one it dropped is put back as it was last chosen here.
      const now = here(ls), lost = Object.keys(rec.at).filter(n => (n.startsWith('settings.') || n.startsWith('style.')) && (rec.at as Items)[n][0] > 0 && !(n in now));
      if (lost.length) putHere(ls, rec.at as Items, lost);
    }
    // Once per record (`v`): an app from before these followed the account noted another device's without putting them here, so
    // they are forgotten, and what this device already had counts as from before there was an account copy.
    if (rec?.at && rec.v !== 2) {
      const at = Object.fromEntries(Object.entries(rec.at as Items).filter(([n]) => !LATE.test(n)));
      for (const [n, v] of Object.entries(here(ls))) if (LATE.test(n)) at[n] = [same(v, PLAIN[n]) ? 0 : 1, v];
      ls.setItem(ACCOUNT_KEY, JSON.stringify({ ...rec, at, v: 2 }));
    }
    if (!rec || rec.at) return;
    const own = read(ls, key('pens')), styles = obj(read(ls, key('style')));
    const pens = Array.isArray(own) ? cleanPens(own) : FIRST_PENS;
    const loose = cleanPens((['pen', 'hi'] as const).filter(t => styles[t]).map(t => ({ t, ...obj(styles[t]) }))).filter(p => !has(pens, p));
    if (loose.length) ls.setItem(key('pens'), JSON.stringify([...pens, ...loose].slice(0, PENS_MAX)));
    const at: Items = {};
    for (const t of STYLE_IDS) at[`style.${t}`] = [0, startsAs(t)];
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) at[`settings.${k}`] = [0, v];
    const next: SetupRecord = { ...rec, v: 2, base: { t: 0, pens: Array.isArray(own) ? [] : FIRST_PENS } };
    ls.setItem(ACCOUNT_KEY, JSON.stringify({ ...next, at: noted({ ...next, at }, ls, 1, true) }));
  } catch { /* private mode: the setup lasts as long as the page */ }
}

/** How long after the last change it is sent, and how often a change that waits for the hand to lift looks again. */
export const SETTLE_MS = 700;

/**
 * Keeps this device and the account one while a reader is open. `watch` tells what the account holds, or null while the
 * Hub is out of reach; `put` writes a text ONLY over the one it was made from (`was`), so of two devices that write at the
 * same moment the second is refused, hears of the first, and merges; `busy`: a stroke is in hand, or concert mode is on, so nothing on screen may change yet; `apply`:
 * the device's keys changed, read them again. Call `changed` after any change to a key, `elsewhere`
 * when another tab changed one, `stop` as the reader closes.
 */
export function keepSetup(o: {
  ls: Store; who: { uid: string; email?: string | null };
  watch: (on: (v: unknown) => void) => () => void; put: (v: string, was: unknown) => Promise<unknown>;
  busy: () => boolean; apply: () => void; now?: () => number;
}): { changed: () => void; settle: () => void; elsewhere: () => void; stop: () => void } {
  let there: Items | null = null, was: unknown, timer: ReturnType<typeof setTimeout> | undefined, ended = false, sent = '', stale = false, wait = SETTLE_MS;
  const own = new Set<string>();
  const later = (ms = SETTLE_MS) => { clearTimeout(timer); if (!ended) timer = setTimeout(settle, ms); };
  /** The Hub holds a text this reader sent: that is what the two agree on, so a change made since is newer than it, not beside it. */
  const agreed = (v: string) => {
    try {
      const rec = record(o.ls), pens = readItems(v).pens as Item | undefined;
      if (rec?.at && rec.uid === o.who.uid && pens && pens[0] > rec.base.t) o.ls.setItem(ACCOUNT_KEY, JSON.stringify({ ...rec, base: { t: pens[0], pens: cleanPens(pens[1]) } }));
    } catch { /* private mode */ }
  };
  const show = () => { stale = false; if (!ended) o.apply(); };
  function settle() {
    clearTimeout(timer);
    if (!ended && o.busy()) { later(); return; }
    try {
      openSetup(o.ls, o.who);
      const rec = record(o.ls), now = (o.now ?? Date.now)();
      if (!rec?.at || !rec.base) return;
      const at = noted(rec, o.ls, now, false);
      if (!there) { o.ls.setItem(ACCOUNT_KEY, JSON.stringify({ ...rec, at })); if (stale) show(); return; }
      const got = mergeSetup(at, rec.base, there, now);
      putHere(o.ls, got.at, got.take);
      o.ls.setItem(ACCOUNT_KEY, JSON.stringify({ ...rec, at: got.at, base: got.base }));
      // A text the Hub refuses is not sent again until something changes or a reader opens. Any other failure is tried again.
      const v = got.send ? JSON.stringify({ ...there, ...Object.fromEntries(Object.entries(got.at).filter(([, i]) => i[0] > 0)) }) : '';
      if (v && v !== sent) {
        sent = v; own.add(v);
        o.put(v, was).then(() => { wait = SETTLE_MS; agreed(v); }, (e: { code?: string }) => { if (e?.code !== 'permission-denied') { sent = ''; later(wait); wait = Math.min(wait * 2, 60_000); } });
      }
      if (got.take.length || stale) show();
    } catch { /* private mode, or full */ }
  }
  const off = o.watch(v => { if (ended) return; if (typeof v === 'string' && own.has(v)) agreed(v); was = v; there = v === null ? null : readItems(v); settle(); });
  return { changed: () => later(), settle, elsewhere: () => { stale = true; later(); }, stop: () => { ended = true; settle(); off(); } };
}
