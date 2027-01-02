/**
 * A player's own order of the pages (#reader-rearrange): what is kept of a stored list, where each page then lies, and what
 * the Rearrange screen's buttons do to it. Run:
 *   node --experimental-strip-types src/director/member/pageOrder.selfcheck.ts
 */
import { inPosted } from './orderedDoc.ts';
import { pointAt, quarterCut, viewAt } from './pagePoints.ts';
import { asPosted, broughtBack, copied, eyeRows, pagesOf, spotsKept, spotsShown, fittedOrder, follow, lastShown, layOrder, movedTo, orderFor, packOrder, placeOf, rawOf, readOrder, takenOut, turnedBox, turnedPages, turnedPt, withBlank, without, type Item, type Order, type OrderPage } from './pageOrder.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const say = (l: readonly OrderPage[] | null) => l?.map(e => `${e.p}${e.q ? `@${e.q}` : ''}`).join(' ') ?? null;

// ── What is kept ──
const list: OrderPage[] = [{ p: 3 }, { p: 0 }, { p: 1, q: 90 }, { p: 3 }], ord = packOrder(list, 4, 'sha');
check(same(ord, [{ n: 4, of: 'sha' }, ...list]) && same(readOrder(ord), ord) && same(readOrder(JSON.parse(JSON.stringify(ord))), ord), 'an order is read back as it was written');
check(Array.isArray(ord), 'it is a list: a map saved with a merge would keep a page that was taken out');
check(same(packOrder(asPosted(4), 4, 'sha'), []) && packOrder(asPosted(3), 4, 'sha').length === 4 && packOrder([{ p: 1, q: 180 }], 1, 'sha').length === 2, 'as posted is nothing at all; a page less or a page turned is an order');
check(same(packOrder([{ p: 0 }], 4, 'sha'), []) && same(readOrder([{ n: 4 }, { p: 0 }]), []), 'blank pages alone are no part');
for (const v of [null, 'x', {}, [], [{ p: 1 }], [{ n: 0 }, { p: 1 }], [{ n: 2.5 }, { p: 2 }], [null, { p: 1 }], [{ n: 4 }], [{ n: 4 }, { p: 9 }]]) check(same(readOrder(v), []), `what is not an order is none (${JSON.stringify(v)})`);
check(same(readOrder([{ n: 4 }, null, 7, { p: -1 }, { p: 1.5 }, { p: 5 }, { p: '2' }, { p: 2, q: 45, later: 1 }, { p: 4 }]), [{ n: 4 }, { p: 2 }, { p: 4 }]), 'what it does not know is left out, and the rest is kept');
check(same(readOrder([{ n: 2 }, { p: 1 }, { p: 1, q: 90 }, { p: 2 }]), [{ n: 2 }, { p: 1, q: 90 }, { p: 1, q: 90 }, { p: 2 }]), 'every copy of a page is turned the same way');
check(readOrder([{ n: 2 }, ...Array.from({ length: 2000 }, () => ({ p: 2 }))]).length === 1000, 'it has an end');

// ── A replaced part ──
check(say(orderFor(ord, 4, 'sha')) === '3 0 1@90 3' && orderFor(ord, 5, 'sha') === null && orderFor([], 4, 'sha') === null && orderFor(undefined, 4, 'sha') === null, 'an order is used on the copy it was made for');
check(orderFor(ord, 4, 'new') === null && say(fittedOrder(ord, 4, 'new')) === '3 0 1@90 3', 'another copy with as many pages shows as posted, or a page left out that has music now would stay hidden; and the order is offered');
const bare = readOrder([{ n: 4 }, { p: 2 }]);
check(bare.length === 2 && orderFor(bare, 4, 'sha') === null && orderFor(bare, 4, '') === null && say(fittedOrder(bare, 4, 'sha')) === '2', 'one that does not say its copy hides nothing either, and is not lost');
check(say(fittedOrder(ord, 6, 'new')) === '3 0 1@90 3 5 6' && say(fittedOrder(ord, 2, 'new')) === '0 1@90' && fittedOrder(ord, 4, 'sha') === null && fittedOrder([], 4, 'sha') === null, 'it is offered again: new pages at the end, pages that are gone left out');
check(fittedOrder(packOrder([{ p: 3 }], 4, 'sha'), 2, 'new') === null, 'and not where nothing of it is left');

// ── A concert's whole book: its own page, a part, a TACET page, a part, the first part again ──
const A = { path: 'a', sha256: 'aa', count: 3 }, B = { path: 'b', sha256: 'bb', count: 2, part: 'B' };
const parts = [{ ...A, start: 2 }, { ...B, start: 6 }, { ...A, start: 8 }], orders = (o: Record<string, OrderPage[]>) => (path: string) => (o[path] ? packOrder(o[path], path === 'a' ? 3 : 2, path + path) : undefined);
check(layOrder(parts, 10, orders({})) === null && layOrder(parts, 10, () => []) === null, 'nothing rearranged: nothing is laid, and the reader is as it was');
const book = layOrder(parts, 10, orders({ a: [{ p: 3 }, { p: 1 }, { p: 2 }, { p: 0 }, { p: 1 }] }))!;
check(same(book.rows.map(r => r.raw), [1, 4, 2, 3, 0, 2, 5, 6, 7, 10, 8, 9, 0, 8]), `each part in its own order, the rest where it was (${book.rows.map(r => r.raw)})`);
check(same([...book.from], [[1, 1], [2, 2], [5, 7], [6, 8], [8, 10]]), `and each piece begins where its first page is now (${JSON.stringify([...book.from])})`);
// What `pageRef` makes of the runs is what the rows say, page by page.
const refAt = (o: Order, n: number) => { const s = o.parts.find(p => n >= p.start && n < p.start + p.count); return s ? [s.path, n - s.start + (s.first ?? 1)] : null; };
const posted = (raw: number) => { const s = raw ? parts.find(p => raw >= p.start && raw < p.start + p.count) : undefined; return s ? [s.path, raw - s.start + 1] : null; };
check(book.rows.every((r, i) => same(refAt(book, i + 1), posted(r.raw))), 'every page of the order is its part\'s own posted page: marks are found where they were kept');
check(book.parts.some(p => p.count === 2) && book.parts.every(p => p.part === (p.path === 'b' ? 'B' : undefined)) && book.rows[4].path === 'a', 'pages that follow on are one run, and a blank page is in its part');
const one = layOrder([{ path: 'c', sha256: 'sha', start: 1, count: Infinity }], 4, () => ord)!;
check(same(one.rows, [{ raw: 3, path: 'c', q: 0 }, { raw: 0, path: 'c', q: 0 }, { raw: 1, path: 'c', q: 90 }, { raw: 3, path: 'c', q: 0 }]), 'a single part, which says no count of its own');

// ── There and back ──
check(placeOf(null, 7) === 7 && placeOf(one, 3, 1) === 1 && placeOf(one, 3, 4) === 4 && placeOf(one, 2) === 0, 'a posted page is found, the nearest copy of it, and one that is out is not');
check(rawOf(null, 7) === 7 && rawOf(one, 1) === 3 && rawOf(one, 2) === 3 && rawOf(one, 99) === 3 && rawOf(layOrder([{ path: 'c', sha256: 'sha', start: 1, count: 2 }], 2, () => packOrder([{ p: 0 }, { p: 2 }], 2, 'sha')), 1) === 2, 'the page noted for a blank one is the page before it');
// Undo: page 2 of 'c' is out. What was done there waits, on its layers too; a step that reached a page in sight is taken whole.
const did = (...at: [string, number][]) => at.map(([path, page]) => ({ path, page })), whole = [{ path: 'c', sha256: 'sha', start: 1, count: Infinity }];
check(lastShown([did(['c', 1]), did(['c', 2])], one, whole) === 0 && lastShown([did(['c', 2]), did(['c#m7', 2])], one, whole) === -1 && lastShown([did(['c', 1]), did(['c', 2], ['c#o', 3])], one, whole) === 1
  && lastShown([did(['c', 1]), did(['c', 3], ['c', 2]), did(['c', 2])], one, whole) === 0 && lastShown([did(['c', 3]), did(['c', 3], ['c', 2]), did(['c', 2])], one, whole) === -1, 'Undo never changes a page that is taken out by itself, unseen, nor takes a step before one that waits for the same page');
check(lastShown([did(['c', 1]), did(['c', 2])], null, whole) === 1 && lastShown([], one, whole) === -1 && lastShown([], null, whole) === -1, 'and takes the last step where nothing is out');
check(follow(null, 1, one) === 3 && follow(null, 3, one) === 1 && follow(null, 3, one, 4) === 4 && follow(null, 3, one, 2) === 2 && follow(null, 1, one, 4) === 3, 'a list that comes late keeps the page on screen, and the copy of it that was noted');
check(follow(null, 2, one) === 1 && follow(null, 4, one) === 4, 'where that page is out, the next one that is there; after the last, the end');
const two = layOrder([{ path: 'c', sha256: 'sha', start: 1, count: 4 }], 4, () => packOrder([{ p: 1 }, { p: 3 }, { p: 2 }, { p: 3 }], 4, 'sha'));
check(follow(one, 4, two) === 4 && follow(one, 1, two) === 2 && follow(one, 4, null) === 3 && follow(two, 3, one) === 1, 'from one order to another it is the same copy of the same page');

check(same(turnedPt(0.25, 0, 90), [1, 0.25]) && same(turnedPt(0.25, 0, 180), [0.75, 1]) && same(turnedPt(0.25, 0, 270), [0, 0.75]), 'a place on a page turned to the right');
for (const q of [0, 90, 180, 270]) {
  const c = { x: 0.125, y: 0.25, w: 0.5, h: 0.25, r: 2 }, back = turnedBox(turnedBox(c, q), 360 - q);
  check(same(back, c) && turnedBox(c, q).w === (q % 180 ? 0.25 : 0.5), `a crop seen on a turned page, and back (${q})`);
}

// A page that stands on its side is turned with its marks by the reader, and as a picture by the other screens: all see one page.
const sheet = { width: 612, height: 792 }, close = (a: readonly number[], b: readonly number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
for (const q of [90, 180, 270]) {
  const c = quarterCut({ x: 0, y: 0, ...sheet }, q), g = { size: { width: c.width, height: c.height }, ox: c.x, oy: c.y, r: c.r, y0: 0, y1: 1, paper: sheet };
  const eye = turnedPt(100 / 612, 50 / 792, q);
  check(close(viewAt(g, 100, 50), eye) && close(pointAt(g, ...eye), [100, 50]), `a mark is seen and a touch lands where the picture of the page has them (${q})`);
  let m = [2, 0, 0, 2, 0, 0], kept = m;
  const ctx = { canvas: { width: c.width * 2, height: c.height * 2 }, getTransform: () => ({ a: 2 }), save: () => { kept = m; }, restore: () => { m = kept; },
    transform: (a: number, b: number, d: number, e: number, x: number, y: number) => { const [A, B, C, D, E, F] = m; m = [A * a + C * b, B * a + D * b, A * d + C * e, B * d + D * e, A * x + C * y + E, B * x + D * y + F]; } };
  let at = [0, 0];
  inPosted(ctx as unknown as CanvasRenderingContext2D, q, () => { at = [(m[0] * 100 + m[2] * 50 + m[4]) / ctx.canvas.width, (m[1] * 100 + m[3] * 50 + m[5]) / ctx.canvas.height]; });
  check(close(at, eye) && m[0] === 2, `and its marks are drawn there (${q})`);
  // A crop: the same part of the page, the small turn of Straighten kept.
  const cut = quarterCut({ x: 61.2, y: 79.2, width: 306, height: 198, r: 3 }, q), rows = eyeRows({ x: 61.2, y: 79.2, width: 306, height: 198 }, sheet, q), b = turnedBox({ x: 0.1, y: 0.1, w: 0.5, h: 0.25 }, q);
  check(cut.r === 3 + q && close([cut.x + cut.width / 2, cut.y + cut.height / 2], [214.2, 178.2]) && close([rows.cut!.y / rows.tall, rows.cut!.height / rows.tall], [b.y, b.h]) && Math.abs(rows.cut!.height - cut.height) < 1e-9, `a crop shows the same part, and the half turn's line goes across it as it is seen (${q})`);
}
check(eyeRows(null, sheet, 90).tall === 612 && eyeRows(null, sheet, 180).tall === 792 && eyeRows(null, sheet, 0).cut === null, 'how tall a whole page stands');

// ── Jumps and smart buttons, placed on the pages as they are shown ──
const spots = [{ p: 1, n: 'a', to: { p: 3 } }, { p: 2 }, { p: 3, to: { p: 2 } }, { p: 3 }, { p: 9 }];
const on = pagesOf(one, { path: 'c', sha256: 'sha', start: 1, count: Infinity }, 4), seen = spotsShown(spots, on.pages, 4);
check(same(on, { first: 1, pages: [3, 0, 1, 3] }) && same(pagesOf(null, { path: 'b', sha256: '', start: 6, count: 2 }, 2), { first: 6, pages: [1, 2] }) && same(pagesOf(book, { ...B, start: 6 }, 2), { first: 8, pages: [1, 2] }), 'the pages of one part, in the order they are shown');
check(same(seen.shown, [{ p: 3, n: 'a', to: { p: 1 } }, { p: 1 }, { p: 5 }]) && same(seen.aside, [{ p: 2 }, { p: 3, to: { p: 2 } }]), `a spot is where its page is; one on a page that is out is set aside; one on a page this copy never had is to be placed again (${JSON.stringify(seen)})`);
check(same([...spotsKept(seen.shown.slice(0, 2), on.pages), ...seen.aside], [{ p: 1, n: 'a', to: { p: 3 } }, { p: 3 }, { p: 2 }, { p: 3, to: { p: 2 } }]), 'and they are kept by the part\'s own page again, none lost');
check(same(spotsShown(spots.slice(0, 4), [1, 2, 3, 4], 4).shown, spots.slice(0, 4)), 'with no order of their own, nothing changes');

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
