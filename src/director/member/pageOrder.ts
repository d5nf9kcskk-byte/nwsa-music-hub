/**
 * A player's own order of a part's pages (#reader-rearrange): a list laid over the posted file, and nothing else. The file
 * never changes. Marks, bookmarks, jumps, crops and half turn lines stay kept by the page of the POSTED file, so no order
 * can move or lose one; a page shown twice is one page with one set of marks.
 *
 * Kept in the part's own settings (`prefs.ord`) as a LIST, saved whole: settings are saved with a merge, and a map would
 * keep a page that was taken out. Its first entry says which copy it was made for: how many pages that had, and its sha256. `[]`: as posted.
 * Two devices that change it at once keep the last save, as bookmarks do. Imports types only and runs nothing at import.
 */
import type { PartSpan } from './markings.ts';

/** How far a page is turned to stand upright, clockwise. */
export type Quarter = 0 | 90 | 180 | 270;
/** One page as it is shown: `p` is the posted file's page, 0 a blank one. `q`: turned; the same for every copy of a page. */
export interface OrderPage { p: number; q?: Quarter }
/** As it is kept: the copy it was made for first (`n` pages, `of` its sha256), then the pages. */
export type Ord = ({ n: number; of?: string } | OrderPage)[];
/** As many pages as an order can have, and a part in it. */
export const MAX_ORDER = 999;

const isPage = (n: unknown, lo: number): n is number => Number.isInteger(n) && (n as number) >= lo && (n as number) <= MAX_ORDER;
const isPosted = (list: readonly OrderPage[], n: number) => list.length === n && list.every((e, i) => e.p === i + 1 && !e.q);

/** An order as it is saved for the copy `of` (its sha256), of `n` pages: nothing at all where it is the posted one. */
export function packOrder(list: readonly OrderPage[], n: number, of: string | undefined): Ord {
  const turn = new Map<number, Quarter>();
  for (const { p, q } of list) if (p && q && !turn.has(p)) turn.set(p, q);
  const now = list.slice(0, MAX_ORDER).map(({ p }) => ({ p, ...(turn.has(p) ? { q: turn.get(p)! } : {}) }));
  return isPosted(now, n) || !now.some(e => e.p) ? [] : [{ n, ...(of ? { of } : {}) }, ...now];
}
/** Read through this, always: what it does not know is left out, and an order with no page of the part is none. */
export function readOrder(v: unknown): Ord {
  const [head, ...rest] = Array.isArray(v) ? v as (Record<string, unknown> | null)[] : [], n = head?.n;
  if (!isPage(n, 1)) return [];
  return packOrder(rest.flatMap(e => (isPage(e?.p, 0) && e.p <= n ? [{ p: e.p, ...(e.q === 90 || e.q === 180 || e.q === 270 ? { q: e.q as Quarter } : {}) }] : [])), n, typeof head?.of === 'string' ? head.of.slice(0, 64) : undefined);
}
const listOf = (ord: Ord) => ord.slice(1) as OrderPage[], madeFor = (ord: Ord) => ord[0] as { n: number; of?: string };
/**
 * The order to show the copy `of` (its sha256) in, of `count` pages, or null: as posted. One made for another copy is NOT
 * used, as many pages as it may have: its page 5 may be another page now, and a page left out then may be music now. One that
 * does not say which copy it was made for is not used either. Nothing is ever missing from what is shown as posted. The order
 * is kept, and Rearrange offers it again (`fittedOrder`).
 */
export const orderFor = (ord: Ord | undefined, count: number, of: string): OrderPage[] | null => (ord?.length && of && madeFor(ord).of === of && madeFor(ord).n === count ? listOf(ord) : null);
/** An order made for another copy, as it would lie on this one: pages that are gone are out, new ones at the end. null where
 *  there is none to offer. */
export function fittedOrder(ord: Ord | undefined, count: number, of: string): OrderPage[] | null {
  if (!ord?.length || orderFor(ord, count, of)) return null;
  const was = madeFor(ord).n, kept = listOf(ord).filter(e => e.p <= count), more = Array.from({ length: Math.max(0, count - was) }, (_, i) => ({ p: was + 1 + i }));
  return kept.some(e => e.p) || more.length ? [...kept, ...more] : null;
}
export const asPosted = (count: number): OrderPage[] => Array.from({ length: count }, (_, i) => ({ p: i + 1 }));

// ── What is open, in the player's order ──
/** One page as the reader turns to it: its page in the open document (0: a blank one), its part, and its turn. */
export interface Row { raw: number; path?: string; q: Quarter }
export interface Order {
  rows: readonly Row[];
  /** The parts, cut where the order breaks them: each run of pages that follow on (`first`: the posted page it begins on). */
  parts: PartSpan[];
  /** Where what begins on an open document's page begins now (a piece of a concert book). */
  from: ReadonlyMap<number, number>;
}
/** Every open page in its part's own order, or null where nothing is rearranged. A page of no part stays where it is. */
export function layOrder(parts: readonly PartSpan[], pages: number, ordOf: (path: string) => Ord | undefined): Order | null {
  const rows: Row[] = [], runs: PartSpan[] = [], from = new Map<number, number>();
  let any = false;
  for (let n = 1; n <= pages;) {
    const s = parts.find(p => n >= p.start && n < p.start + p.count);
    from.set(n, rows.length + 1);
    if (!s) { rows.push({ raw: n++, q: 0 }); continue; }
    const count = Math.min(s.count, pages - s.start + 1), own = orderFor(ordOf(s.path), count, s.sha256);
    if (own) any = true;
    let was = -1;
    for (const { p, q = 0 } of own ?? asPosted(count)) {
      rows.push({ raw: p && s.start + p - 1, path: s.path, q });
      if (p && p === was + 1) runs[runs.length - 1].count++;
      else if (p) runs.push({ ...s, start: rows.length, count: 1, first: p });
      was = p || -1;
    }
    n = s.start + count;
  }
  return any ? { rows, parts: runs, from } : null;
}
/** The reader's page that shows an open document's page, the nearest to `near` where it is shown twice; 0 where it is taken out. */
export function placeOf(order: Order | null, raw: number, near = 1): number {
  if (!order) return raw;
  let best = 0;
  order.rows.forEach((r, i) => { if (r.raw === raw && (!best || Math.abs(i + 1 - near) < Math.abs(best - near))) best = i + 1; });
  return best;
}
/** Which copy of its page a reader's page is (1: the first, or the only one), */
export const nthCopy = (order: Order | null, n: number): number => (order ? order.rows.slice(0, n).filter(r => r.raw === order.rows[n - 1]?.raw).length : 1);
/** and the reader's page that shows that copy: the last one where there are fewer now, 0 where the page is taken out. */
export const copyAt = (order: Order | null, raw: number, c = 1): number => {
  if (!order) return raw;
  const there = order.rows.flatMap((r, i) => (r.raw === raw ? [i + 1] : []));
  return there[Math.min(c, there.length) - 1] ?? 0;
};
/** The step Undo takes next, or -1: the last one that changed a page which is shown. One on a page that is taken out would change it
 *  unseen: it waits for the page to come back, and so does every step before it that reached the same page, or the two would be
 *  undone the wrong way round. `path`: a part's own, or one of its layers'. `parts`: as posted. */
export function lastShown(steps: readonly (readonly { path: string; page: number }[])[], order: Order | null, parts: readonly PartSpan[]): number {
  const waits = new Set<string>(), key = (w: { path: string; page: number }) => `${w.path}|${w.page}`;
  const out = ({ path, page }: { path: string; page: number }) => { const on = parts.filter(s => path === s.path || path.startsWith(`${s.path}#`)); return !!on.length && !on.some(s => placeOf(order, s.start + page - 1)); };
  let i = steps.length - 1;
  if (order) for (; i >= 0 && (steps[i].every(out) || steps[i].some(w => waits.has(key(w)))); i--) for (const w of steps[i]) waits.add(key(w));
  return i;
}
/** ...and the open document's page behind a reader's page: for a blank one, the page before it. */
export function rawOf(order: Order | null, n: number): number {
  if (!order) return n;
  for (let i = Math.min(n, order.rows.length) - 1; i >= 0; i--) if (order.rows[i].raw) return order.rows[i].raw;
  return order.rows.find(r => r.raw)?.raw ?? 1;
}
/** The order changed under the page on screen: the same page in the new one (the same copy of it), or the next one on where it is taken out.
 *  `at`: where it was noted to be in the new order, which is taken if that is the same page. */
export function follow(was: Order | null, n: number, now: Order | null, at = 0): number {
  const raw = rawOf(was, n);
  if (!now) return raw;
  if (at && at <= now.rows.length && rawOf(now, at) === raw) return at;
  const nth = was ? was.rows.slice(0, n).filter(r => r.raw === raw).length : 1;
  const there = now.rows.flatMap((r, i) => (r.raw === raw ? [i + 1] : []));
  if (there.length) return there[Math.min(Math.max(nth, 1), there.length) - 1];
  const next = now.rows.reduce((b, r) => (r.raw > raw && (!b || r.raw < b) ? r.raw : b), 0);
  return next ? placeOf(now, next) : now.rows.length;
}

/** A place on a page (shares of it, from the top left) once the page is turned `q`; `360 - q` is the way back. */
export const turnedPt = (x: number, y: number, q: number): [number, number] => (q === 90 ? [1 - y, x] : q === 180 ? [1 - x, 1 - y] : q === 270 ? [y, 1 - x] : [x, y]);
/** ...and a box on it. Its own small turn (Straighten) is the same seen from any side. */
export function turnedBox<T extends { x: number; y: number; w: number; h: number }>(c: T, q: number): T {
  const [ax, ay] = turnedPt(c.x, c.y, q), [bx, by] = turnedPt(c.x + c.w, c.y + c.h, q);
  return { ...c, x: Math.max(0, Math.min(ax, bx)), y: Math.max(0, Math.min(ay, by)), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

/** What shows of a page from top to bottom for the eye, as the half turn's line is kept by: its rows, and how tall the whole page stands. */
export function eyeRows(c: { x: number; y: number; width: number; height: number } | null, paper: { width: number; height: number }, q: number): { cut: { y: number; height: number } | null; tall: number } {
  const tall = q % 180 ? paper.width : paper.height;
  if (!q || !c) return { cut: c, tall };
  const b = turnedBox({ x: c.x / paper.width, y: c.y / paper.height, w: c.width / paper.width, h: c.height / paper.height }, q);
  return { cut: { y: b.y * tall, height: b.h * tall }, tall };
}

/** One part's pages as they are shown, for a screen that shows that part alone: the reader's page they begin on, and the part's page on each (0: a blank one). */
export function pagesOf(order: Order | null, span: PartSpan, count: number): { first: number; pages: number[] } {
  if (!order) return { first: span.start, pages: asPosted(count).map(e => e.p) };
  const first = order.from.get(span.start) ?? 1, end = order.from.get(span.start + count) ?? order.rows.length + 1;
  return { first, pages: order.rows.slice(first - 1, end - 1).map(r => r.raw && r.raw - span.start + 1) };
}
type Place = { p: number; to?: { p: number } };
/** Spots on the music by where their pages are shown, and those on a page that is taken out, which are kept as they are. One on a page
 *  this copy of `count` pages does not have comes after the last, where the screen asks for it to be placed again. */
export function spotsShown<T extends Place>(list: readonly T[], pages: readonly number[], count: number): { shown: T[]; aside: T[] } {
  const at = (p: number) => pages.indexOf(p) + 1 || (p > count ? pages.length + 1 : 0), has = (s: T) => at(s.p) > 0 && (!s.to || at(s.to.p) > 0);
  return { shown: list.filter(has).map(s => ({ ...s, p: at(s.p), ...(s.to && { to: { ...s.to, p: at(s.to.p) } }) })), aside: list.filter(s => !has(s)) };
}
/** ...and back, by the part's own pages. */
export const spotsKept = <T extends Place>(list: readonly T[], pages: readonly number[]): T[] => list.map(s => ({ ...s, p: pages[s.p - 1], ...(s.to && { to: { ...s.to, p: pages[s.to.p - 1] } }) }));

// ── What the Rearrange screen does to a list. Each page on it has an id of its own, for two copies are not one. ──
export interface Item extends OrderPage { id: number }
type Ids = ReadonlySet<number>;
const lastAt = (list: readonly Item[], ids: Ids) => list.reduce((b, e, i) => (ids.has(e.id) ? i : b), -1);
/** The pages picked, together and in the order they are in, put before page `to` (null: at the end). */
export function movedTo(list: readonly Item[], ids: Ids, to: number | null): Item[] {
  // Put before one of themselves, they go before the next page that stays.
  let i = to === null ? list.length : list.findIndex(e => e.id === to);
  while (i < list.length && ids.has(list[i].id)) i++;
  const before = list[i]?.id, rest = list.filter(e => !ids.has(e.id)), at = before === undefined ? rest.length : rest.findIndex(e => e.id === before);
  return [...rest.slice(0, at), ...list.filter(e => ids.has(e.id)), ...rest.slice(at)];
}
/** A quarter turn clockwise, on every copy of each page picked. A blank page has no way up. */
export function turnedPages(list: readonly Item[], ids: Ids): Item[] {
  const ps = new Set(list.filter(e => ids.has(e.id)).map(e => e.p));
  return list.map(({ q = 0, ...e }) => { const to = (e.p && ps.has(e.p) ? (q + 90) % 360 : q) as Quarter; return { ...e, ...(to ? { q: to } : {}) }; });
}
/** The pages picked once more, together, after the last of them. */
export function copied(list: readonly Item[], ids: Ids, id: () => number): Item[] {
  const at = lastAt(list, ids) + 1;
  return [...list.slice(0, at), ...list.filter(e => ids.has(e.id)).map(e => ({ ...e, id: id() })), ...list.slice(at)];
}
/** A blank page after the last one picked, or at the end. */
export function withBlank(list: readonly Item[], ids: Ids, id: number): Item[] {
  const at = lastAt(list, ids) + 1 || list.length;
  return [...list.slice(0, at), { id, p: 0 }, ...list.slice(at)];
}
/** Without the pages picked, or null: a part keeps one page at least. */
export function without(list: readonly Item[], ids: Ids): Item[] | null {
  const rest = list.filter(e => !ids.has(e.id));
  return rest.some(e => e.p) ? rest : null;
}
/** A page that was taken out, back: after the nearest page before it in the file that is there, or first. */
export function broughtBack(list: readonly Item[], p: number, id: number): Item[] {
  const near = list.reduce((b, e) => (e.p < p && e.p > b ? e.p : b), 0), at = near ? list.findLastIndex(e => e.p === near) + 1 : 0;
  return [...list.slice(0, at), { id, p }, ...list.slice(at)];
}
/** The pages of the posted file that are not shown. */
export const takenOut = (list: readonly OrderPage[], count: number): number[] => { const has = new Set(list.map(e => e.p)); return Array.from({ length: count }, (_, i) => i + 1).filter(p => !has.has(p)); };
