/**
 * A player's own order of the pages (#reader-rearrange): what is kept of a stored list, where each page then lies, and what
 * the Rearrange screen's buttons do to it. Run:
 *   node --experimental-strip-types src/director/member/pageOrder.selfcheck.ts
 */
import { asPosted, broughtBack, copied, fittedOrder, follow, layOrder, movedTo, orderFor, packOrder, placeOf, rawOf, readOrder, takenOut, turnedBox, turnedPages, turnedPt, withBlank, without, type Item, type Order, type OrderPage } from './pageOrder.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const say = (l: readonly OrderPage[] | null) => l?.map(e => `${e.p}${e.q ? `@${e.q}` : ''}`).join(' ') ?? null;

// ── What is kept ──
const list: OrderPage[] = [{ p: 3 }, { p: 0 }, { p: 1, q: 90 }, { p: 3 }], ord = packOrder(list, 4);
check(same(ord, [{ n: 4 }, ...list]) && same(readOrder(ord), ord) && same(readOrder(JSON.parse(JSON.stringify(ord))), ord), 'an order is read back as it was written');
check(Array.isArray(ord), 'it is a list: a map saved with a merge would keep a page that was taken out');
check(same(packOrder(asPosted(4), 4), []) && packOrder(asPosted(3), 4).length === 4 && packOrder([{ p: 1, q: 180 }], 1).length === 2, 'as posted is nothing at all; a page less or a page turned is an order');
check(same(packOrder([{ p: 0 }], 4), []) && same(readOrder([{ n: 4 }, { p: 0 }]), []), 'blank pages alone are no part');
for (const v of [null, 'x', {}, [], [{ p: 1 }], [{ n: 0 }, { p: 1 }], [{ n: 2.5 }, { p: 2 }], [null, { p: 1 }], [{ n: 4 }], [{ n: 4 }, { p: 9 }]]) check(same(readOrder(v), []), `what is not an order is none (${JSON.stringify(v)})`);
check(same(readOrder([{ n: 4 }, null, 7, { p: -1 }, { p: 1.5 }, { p: 5 }, { p: '2' }, { p: 2, q: 45, later: 1 }, { p: 4 }]), [{ n: 4 }, { p: 2 }, { p: 4 }]), 'what it does not know is left out, and the rest is kept');
check(same(readOrder([{ n: 2 }, { p: 1 }, { p: 1, q: 90 }, { p: 2 }]), [{ n: 2 }, { p: 1, q: 90 }, { p: 1, q: 90 }, { p: 2 }]), 'every copy of a page is turned the same way');
check(readOrder([{ n: 2 }, ...Array.from({ length: 2000 }, () => ({ p: 2 }))]).length === 1000, 'it has an end');

// ── A replaced part ──
check(say(orderFor(ord, 4)) === '3 0 1@90 3' && orderFor(ord, 5) === null && orderFor(ord, 3) === null && orderFor([], 4) === null && orderFor(undefined, 4) === null, 'an order is used on a copy with as many pages, and a copy with more or fewer shows as posted');
check(say(fittedOrder(ord, 6)) === '3 0 1@90 3 5 6' && say(fittedOrder(ord, 2)) === '0 1@90' && fittedOrder(ord, 4) === null && fittedOrder([], 4) === null, 'it is offered again: new pages at the end, pages that are gone left out');
check(fittedOrder(packOrder([{ p: 3 }], 4), 2) === null, 'and not where nothing of it is left');

// ── A concert's whole book: its own page, a part, a TACET page, a part, the first part again ──
const A = { path: 'a', sha256: 'aa', count: 3 }, B = { path: 'b', sha256: 'bb', count: 2, part: 'B' };
const parts = [{ ...A, start: 2 }, { ...B, start: 6 }, { ...A, start: 8 }], orders = (o: Record<string, OrderPage[]>) => (path: string) => (o[path] ? packOrder(o[path], path === 'a' ? 3 : 2) : undefined);
check(layOrder(parts, 10, orders({})) === null && layOrder(parts, 10, () => []) === null, 'nothing rearranged: nothing is laid, and the reader is as it was');
const book = layOrder(parts, 10, orders({ a: [{ p: 3 }, { p: 1 }, { p: 2 }, { p: 0 }, { p: 1 }] }))!;
check(same(book.rows.map(r => r.raw), [1, 4, 2, 3, 0, 2, 5, 6, 7, 10, 8, 9, 0, 8]), `each part in its own order, the rest where it was (${book.rows.map(r => r.raw)})`);
check(same([...book.from], [[1, 1], [2, 2], [5, 7], [6, 8], [8, 10]]), `and each piece begins where its first page is now (${JSON.stringify([...book.from])})`);
// What `pageRef` makes of the runs is what the rows say, page by page.
const refAt = (o: Order, n: number) => { const s = o.parts.find(p => n >= p.start && n < p.start + p.count); return s ? [s.path, n - s.start + (s.first ?? 1)] : null; };
const posted = (raw: number) => { const s = raw ? parts.find(p => raw >= p.start && raw < p.start + p.count) : undefined; return s ? [s.path, raw - s.start + 1] : null; };
check(book.rows.every((r, i) => same(refAt(book, i + 1), posted(r.raw))), 'every page of the order is its part\'s own posted page: marks are found where they were kept');
check(book.parts.some(p => p.count === 2) && book.parts.every(p => p.part === (p.path === 'b' ? 'B' : undefined)) && book.rows[4].path === 'a', 'pages that follow on are one run, and a blank page is in its part');
const one = layOrder([{ path: 'c', sha256: '', start: 1, count: Infinity }], 4, () => ord)!;
check(same(one.rows, [{ raw: 3, path: 'c', q: 0 }, { raw: 0, path: 'c', q: 0 }, { raw: 1, path: 'c', q: 90 }, { raw: 3, path: 'c', q: 0 }]), 'a single part, which says no count of its own');

// ── There and back ──
check(placeOf(null, 7) === 7 && placeOf(one, 3, 1) === 1 && placeOf(one, 3, 4) === 4 && placeOf(one, 2) === 0, 'a posted page is found, the nearest copy of it, and one that is out is not');
check(rawOf(null, 7) === 7 && rawOf(one, 1) === 3 && rawOf(one, 2) === 3 && rawOf(one, 99) === 3 && rawOf(layOrder([{ path: 'c', sha256: '', start: 1, count: 2 }], 2, () => packOrder([{ p: 0 }, { p: 2 }], 2)), 1) === 2, 'the page noted for a blank one is the page before it');
check(follow(null, 1, one) === 3 && follow(null, 3, one) === 1 && follow(null, 3, one, 4) === 4 && follow(null, 3, one, 2) === 2 && follow(null, 1, one, 4) === 3, 'a list that comes late keeps the page on screen, and the copy of it that was noted');
check(follow(null, 2, one) === 1 && follow(null, 4, one) === 4, 'where that page is out, the next one that is there; after the last, the end');
const two = layOrder([{ path: 'c', sha256: '', start: 1, count: 4 }], 4, () => packOrder([{ p: 1 }, { p: 3 }, { p: 2 }, { p: 3 }], 4));
check(follow(one, 4, two) === 4 && follow(one, 1, two) === 2 && follow(one, 4, null) === 3 && follow(two, 3, one) === 1, 'from one order to another it is the same copy of the same page');

check(same(turnedPt(0.25, 0, 90), [1, 0.25]) && same(turnedPt(0.25, 0, 180), [0.75, 1]) && same(turnedPt(0.25, 0, 270), [0, 0.75]), 'a place on a page turned to the right');
for (const q of [0, 90, 180, 270]) {
  const c = { x: 0.125, y: 0.25, w: 0.5, h: 0.25, r: 2 }, back = turnedBox(turnedBox(c, q), 360 - q);
  check(same(back, c) && turnedBox(c, q).w === (q % 180 ? 0.25 : 0.5), `a crop seen on a turned page, and back (${q})`);
}

// ── The screen's buttons ──
let id = 100;
const next = () => ++id, items = (...ps: number[]): Item[] => ps.map((p, i) => ({ id: i, p })), ids = (...n: number[]) => new Set(n), base = items(1, 2, 3, 4, 5);
check(say(movedTo(base, ids(0), 3)) === '2 3 1 4 5' && say(movedTo(base, ids(4), 0)) === '5 1 2 3 4' && say(movedTo(base, ids(1, 3), null)) === '1 3 5 2 4' && say(movedTo(base, ids(1, 3), 1)) === '1 2 4 3 5' && say(movedTo(base, ids(2), 2)) === '1 2 3 4 5' && say(movedTo(base, ids(3, 4), 3)) === '1 2 3 4 5', 'pages picked move together, in their order');
const turned = turnedPages(copied(base, ids(1), next), ids(1));
check(say(turned) === '1 2@90 2@90 3 4 5' && say(turnedPages(turnedPages(turnedPages(turned, ids(1)), ids(1)), ids(1))) === '1 2 2 3 4 5' && !('q' in turnedPages([{ id: 1, p: 0 }], ids(1))[0]), 'a turn is a quarter, on every copy, and four of them are none');
const more = copied(base, ids(1, 2), next);
check(say(more) === '1 2 3 2 3 4 5' && new Set(more.map(e => e.id)).size === 7, 'copies stand together after the last page picked, each its own');
check(say(withBlank(base, ids(1), next())) === '1 2 0 3 4 5' && say(withBlank(base, ids(), next())) === '1 2 3 4 5 0', 'a blank page goes after the last page picked, or at the end');
check(say(without(base, ids(1, 2))) === '1 4 5' && without(base, ids(0, 1, 2, 3, 4)) === null && without([{ id: 1, p: 0 }, { id: 2, p: 1 }], ids(2)) === null, 'the last page of a part cannot be taken out');
check(same(takenOut([{ p: 3 }, { p: 0 }, { p: 1 }, { p: 3 }], 4), [2, 4]) && say(broughtBack(items(5, 1, 3), 4, next())) === '5 1 3 4' && say(broughtBack(items(5, 3), 1, next())) === '1 5 3', 'a page that is out comes back after the one before it');

if (failures) { console.error(`\n${failures} page-order check(s) failed.`); process.exit(1); }
console.log('✓ page order: kept as a list, laid over the posted file, and every page is its own posted page.');
