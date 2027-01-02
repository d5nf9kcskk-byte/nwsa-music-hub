/**
 * Shared layers on parts (#reader-layers): which pages a Send sends, what a
 * published page holds, what a reader draws, and the log. Run:
 *   node --experimental-strip-types src/director/member/layers.selfcheck.ts
 */
import { makePicture, makeStamp, makeStroke, markKey, stampBox, type Stroke } from './markings.ts';
import {
  LAYER_KINDS, MAX_LAYER_STROKES, MAX_SENDS, MAX_SENDS_TEXT, MAX_STROKES_TEXT, changedPages, draftLive, draftPath, layerDocId, layerHas, layerPagesPath, layerSends, layerStrokes, logDoc, fetchState, cropFor, packCrops, NO_PREFS, publishedPage, tagAt, readPrefs, unseenSends, withBookmark, MAX_BOOKMARKS, type Bookmark, type PartCrops } from './layers.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const pen = (t: number, xy = [10, 10, 20, 20]): Stroke => makeStroke('pen', 'k', xy, t);
const ids = (l: [string, Stroke][]) => l.map(([id]) => id).join();
/** A published doc's strokes, read back from its JSON text. */
const sk = (d: Record<string, unknown>): Record<string, Stroke> => JSON.parse(d.strokes as string);

// ── A layer's tag sits outside the mark it marks (review of #406): beside a tall clef or a long word, not on it ──
{
  for (const g of ['gclef', 'senza']) {
    const s = makeStamp(g as Stroke['g'] & string, 'k', 200, 300, 1, 18), b = stampBox(g, 18), [x, y] = tagAt(s, [200, 300]);
    check(!!b && x <= 200 - b.w / 2 && y <= 300 - b.h / 2, `the layer's tag on a ${g} stamp is up and left of the stamp's own box`);
  }
}
// ── Where things live ──
{
  check(layerDocId('s', 12, 'p1') === 's12_p1' && layerDocId('o', 0, 'staff:u1') === 'o0_staff:u1', 'a published doc is named by its kind, page and writer');
  check(layerPagesPath('k') === 'partLayers/k/pages', 'the shared pages of a part');
  const [part, o, s] = await Promise.all([markKey('a/b.pdf'), markKey(draftPath('a/b.pdf', 'o')), markKey(draftPath('a/b.pdf', 's'))]);
  check(new Set([part, o, s]).size === 3 && /^[0-9a-f]{40}$/.test(o), 'a draft has its own key: never the player\'s own marks, never the other layer\'s draft');
  check(LAYER_KINDS.join() === 'o,s', 'the Orchestra draws under the Section');
}

// ── A Send ──
{
  const draft = new Map<string, { strokes?: Record<string, unknown> }>([
    ['1', { strokes: { a: pen(1), b: { ...pen(2), x: 9 } } }],
    ['1b', { strokes: { c: pen(3) } }],
    ['4', { strokes: { z: { ...pen(4), x: 9 } } }],
  ]);
  check(ids(draftLive(draft, 1)) === 'a,c', 'a draft page is both of its docs, erased strokes left out');
  const none = new Map<string, unknown>();
  check(changedPages(draft, none, 's', 'p1').join() === '1', 'a page whose marks are all erased, and was never sent, is not sent');
  const { doc, left } = publishedPage('s', 'p1', 1, 'abc', draftLive(draft, 1), 50, 'a/b.pdf');
  check(left === 0 && typeof doc.strokes === 'string' && Object.keys(sk(doc)).join() === 'a,c' && doc.kind === 's' && doc.by === 'p1' && doc.page === 1 && doc.path === 'a/b.pdf', 'the published page is the live strokes and who sent them');
  check(!Object.values(sk(doc)).some(s => s.x !== undefined), 'no tombstone is ever published');
  const sent = new Map<string, unknown>([[layerDocId('s', 1, 'p1'), doc]]);
  check(changedPages(draft, sent, 's', 'p1').length === 0, 'once sent, nothing differs');
  check(changedPages(draft, sent, 's', 'p2').join() === '1' && changedPages(draft, sent, 'o', 'p1').join() === '1', 'another writer, or the other layer, has sent nothing yet');
  // Erase one, move a stamp, add one: each makes the page differ.
  const erased = new Map(draft).set('1', { strokes: { a: { ...pen(1), x: 60 }, b: { ...pen(2), x: 9 } } });
  check(changedPages(erased, sent, 's', 'p1').join() === '1', 'an erase since the last Send makes the page differ');
  const cleared = new Map<string, { strokes?: Record<string, unknown> }>([['1', { strokes: { a: { ...pen(1), x: 60 } } }]]);
  check(changedPages(cleared, sent, 's', 'p1').join() === '1' && Object.keys(sk(publishedPage('s', 'p1', 1, 'abc', draftLive(cleared, 1), 70).doc)).length === 0,
    'a page cleared in the draft is sent empty, so the section loses the marks too');
  check(changedPages(new Map(), sent, 's', 'p1').join() === '1', 'a draft that is gone still differs from what was sent');
  const stamp = makeStamp('down', 'k', 100, 100, 5);
  const moved = new Map([['2', { strokes: { st: { ...stamp, pts: makeStamp('down', 'k', 120, 100, 5).pts } } }]]);
  const sentStamp = new Map<string, unknown>([[layerDocId('s', 2, 'p1'), publishedPage('s', 'p1', 2, 'abc', [['st', stamp]], 1).doc]]);
  check(changedPages(moved, sentStamp, 's', 'p1').join() === '2', 'a moved stamp makes the page differ');
  // More than a published page may hold: the newest are left for the writer to see.
  const lots = Array.from({ length: MAX_LAYER_STROKES + 5 }, (_, i): [string, Stroke] => [`s${i}`, pen(i)]);
  const capped = publishedPage('o', 'staff:u', 3, 'abc', lots, 1);
  check(capped.left === 5 && Object.keys(sk(capped.doc)).length === MAX_LAYER_STROKES && 's0' in sk(capped.doc), 'a published page stops at 1,500 marks, oldest kept');
  // 200 strokes of 1,000 points each: 1.2 MB of points, twice what one doc takes.
  const heavy = Array.from({ length: 200 }, (_, i): [string, Stroke] => [`h${i}`, { ...pen(i), pts: 'AbCdEf'.repeat(1000) }]);
  const fit = publishedPage('o', 'staff:u', 3, 'abc', heavy, 1);
  check(fit.left > 150 && fit.left < 165 && (fit.doc.strokes as string).length <= MAX_STROKES_TEXT, 'and stops at the size the rules allow');
  // Ids that are names on every object: each is a key like any other, written and read back.
  const odd = publishedPage('s', 'p1', 9, 'abc', [['constructor', pen(1)], ['__proto__', pen(2)], ['toString', pen(3)]], 1);
  check(odd.left === 0 && ids(layerStrokes(new Map([[layerDocId('s', 9, 'p1'), odd.doc]]), 's', 9)) === 'constructor,__proto__,toString', 'a stroke id that names something on every object is only a key');
  // A picture (#reader-pictures) is never on a shared layer: its bytes are in the writer's own space, which nobody
  // else may read. A draft holding one sends without it, and a published page that somehow holds one draws without it.
  const pic = makePicture('P'.repeat(20), 10, 10, 90, 60, 5) as Stroke;
  const withPic = new Map<string, { strokes?: Record<string, unknown> }>([['1', { strokes: { a: pen(1), p: pic } }]]);
  check(ids(draftLive(withPic, 1)) === 'a', 'a picture in a draft is never sent to a layer');
  const forged = { ...publishedPage('s', 'p1', 5, 'abc', [['a', pen(1)]], 1).doc, strokes: JSON.stringify({ a: pen(1), p: pic }) };
  check(ids(layerStrokes(new Map([[layerDocId('s', 5, 'p1'), forged]]), 's', 5)) === 'a', 'a picture on a published page is left out by every reader');
  const other = new Map([['1', { strokes: { a: pen(1), p: { ...pic, i: 'Q'.repeat(20) } } }]]);
  check(changedPages(other, new Map([[layerDocId('s', 1, 'p1'), publishedPage('s', 'p1', 1, 'abc', draftLive(withPic, 1), 1).doc]]), 's', 'p1').length === 0,
    'pictures play no part in whether a page has changed since its Send');
}

// ── What a reader draws ──
{
  const page = (kind: 'o' | 's', by: string, n: number, strokes: Record<string, unknown>) => [layerDocId(kind, n, by), { kind, by, page: n, strokes: JSON.stringify(strokes) }] as const;
  const docs = new Map<string, unknown>([
    page('s', 'p1', 1, { a: pen(5), junk: { tool: 'laser' } }),
    page('s', 'p2', 1, { b: pen(2) }),
    page('o', 'staff:u', 1, { c: pen(1) }),
    page('s', 'p1', 2, { d: pen(1) }),
    // A doc whose fields do not match its id is not trusted (the rules refuse it; this is the belt).
    ['s1_p9', { kind: 'o', by: 'p9', page: 1, strokes: JSON.stringify({ forged: pen(1) }) }],
    // A map where text belongs (an old shape, or a made-up one), text that is no JSON, a stroke no pen could make: none is drawn.
    ['s1_p7', { kind: 's', by: 'p7', page: 1, strokes: { asMap: pen(1) } }],
    ['s1_p6', { kind: 's', by: 'p6', page: 1, strokes: '{not json' }],
    page('s', 'p5', 1, { heavy: { ...pen(1), pts: 'AbCdEf'.repeat(10_001) } }),
    // A player's id on the Orchestra layer, a staff id on the Section layer: not drawn (the rules refuse both).
    page('o', 'p4', 1, { wrongLayer: pen(1) }),
    page('s', 'staff:u', 1, { wrongLayer2: pen(1) }),
    ['s1_p8', 'not a doc'],
  ]);
  check(ids(layerStrokes(docs, 's', 1)) === 'b,a', 'every writer\'s marks on a page, oldest first, and nothing unreadable');
  check(ids(layerStrokes(docs, 's', 1, 'p1')) === 'b', 'a writer who is drafting leaves their own sent marks out');
  check(ids(layerStrokes(docs, 'o', 1)) === 'c' && layerStrokes(docs, 'o', 2).length === 0, 'the layers do not mix');
  check(layerHas(docs, 's') && layerHas(docs, 'o') && !layerHas(new Map([page('s', 'p1', 1, {})]), 's'), 'a layer whose pages were all sent empty has no switch (asked without reading the marks: it runs on every draw)');
  check(layerStrokes(new Map([page('s', 'p1', 1, Object.fromEntries(Array.from({ length: MAX_LAYER_STROKES + 50 }, (_, i) => [`k${i}`, pen(i)])))]), 's', 1).length === MAX_LAYER_STROKES,
    'a doc with more marks than a Send ever writes is drawn only so far');
}

// ── The log ──
{
  let log: unknown;
  for (let i = 1; i <= MAX_SENDS + 3; i++) log = logDoc('s', 'p1', 'Ana Ruiz', log, { at: i, pages: [i], note: i === MAX_SENDS + 3 ? '  Bowings  ' : '' });
  const stored = log as { sends: string; page: number; name?: string };
  const l = { ...stored, sends: JSON.parse(stored.sends) as { at: number; note?: string }[] };
  check(l.sends.length === MAX_SENDS && l.sends[0].at === 4 && l.sends.at(-1)!.note === 'Bowings' && l.page === 0, 'the log keeps the last thirty sends, notes trimmed');
  check(!('note' in l.sends[0]), 'a send with no note stores none');
  check(!('name' in stored) && logDoc('o', 'staff:u', 'Lena', undefined, { at: 1, pages: [1] }).name === 'Lena', 'a Section writer sends no name (the Hub writes it); staff sign the Orchestra layer');
  check((logDoc('o', 'staff:u', 'L', undefined, { at: 1, pages: Array.from({ length: 500 }, (_, i) => i + 1), note: 'n'.repeat(900) }).sends as string).length < MAX_SENDS_TEXT, 'one log line is cut to size');
  const docs = new Map<string, unknown>([
    [layerDocId('s', 0, 'p1'), { ...stored, name: 'Ana Ruiz' }],
    [layerDocId('o', 0, 'staff:u'), { kind: 'o', by: 'staff:u', page: 0, name: 'L'.repeat(500), sends: JSON.stringify([{ at: 999, pages: [2, 'x', -1, 3], note: 'n'.repeat(900) }, 'junk', { at: 'soon', pages: [] }, { at: null, pages: [1] }]) }],
    [layerDocId('o', 0, 'staff:v'), { kind: 'o', by: 'staff:v', page: 0, name: 'V', sends: [{ at: 5, pages: [1] }] }],
  ]);
  const sends = layerSends(docs, 5000);
  check(sends[0].at === 999 && sends[0].kind === 'o' && sends[0].pages.join() === '2,3' && sends[0].note!.length === 300 && sends[0].name.length === 100, 'a reader gets the newest first, cut to length, bad lines and pages dropped');
  check(sends.length === MAX_SENDS + 1 && sends[1].name === 'Ana Ruiz' && sends[1].by === 'p1', 'every writer\'s sends in one list');
  const ahead = (at?: number) => new Map([[layerDocId('o', 0, 'staff:u'), { kind: 'o', by: 'staff:u', page: 0, sends: JSON.stringify([{ at: 4102444800000, pages: [1, 1, 2, 1] }]), ...(at ? { at } : {}) }]]);
  check(layerSends(ahead(), 777)[0].at === 777, 'a send dated in the future reads as now');
  check(layerSends(ahead(500), 777)[0].at === 500 && layerSends(ahead(500), 999)[0].at === 500 && unseenSends(ahead(500), { ...readPrefs(null), seen: 500 }).length === 0,
    '...and never later than its log was written (the rules hold that to the server\'s clock), so once looked at it is not new again');
  check(layerSends(ahead(500))[0].pages.join() === '1,2', 'a page is listed once');
  check(changedPages(new Map([['1', { strokes: { a: pen(1) } }], ['201', { strokes: { b: pen(2) } }]]), new Map(), 's', 'p1').join() === '1', 'marks past the last page the rules take stay in the draft; the rest is sent');
  check(layerSends(new Map([[layerDocId('o', 0, 'staff:u'), { kind: 'o', by: 'staff:u', page: 0, at: 9e12, sends: JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ at: i + 1, pages: [1] }))) }]])).length === MAX_SENDS,
    'a log longer than a Send ever writes lists only its last sends');
  // Settings: read through a parser that drops what it does not know.
  const prefs = readPrefs({ path: 'x', prefs: { hide: ['s', 'zz', 3], seen: MAX_SENDS + 2, later: true } });
  check(prefs.hide.join() === 's' && prefs.seen === MAX_SENDS + 2 && readPrefs(null).seen === 0 && readPrefs({ prefs: 'no' }).hide.length === 0, 'settings are read through a parser');
  const view = readPrefs({ prefs: { trim: true, wide: 'yes', zoom: 2.25, boost: true } });
  check(view.trim && !view.wide && view.zoom === 2.25 && view.boost && readPrefs({ prefs: { zoom: 9 } }).zoom === 1 && readPrefs({ prefs: { zoom: 'big' } }).zoom === 1,
    'the view settings: only a true switch is on, and a zoom outside 1 to 3 is no zoom');
  check(JSON.stringify(readPrefs({ prefs: { ord: [{ n: 2 }, { p: 2 }, { p: 1, q: 90 }] } }).ord) === '[{"n":2},{"p":2},{"p":1,"q":90}]' && readPrefs({ prefs: { ord: { 0: 1 } } }).ord.length === 0 && readPrefs(null).ord.length === 0, 'the order of the pages (#reader-rearrange); what is not one is as posted');
  // Crop (#reader-crop): a box of fractions of the page; read through readCrop, dragged and slid within the page.
  const cropped = readPrefs({ prefs: { crop: { x: 0.1, y: 0.05, w: 0.8, h: 0.9 } } }).crop;
  check(cropped?.w === 0.8 && readPrefs({ prefs: { crop: { x: 0.5, y: 0, w: 0.9, h: 1 } } }).crop === null && readPrefs({ prefs: { crop: { x: 0, y: 0, w: 1, h: 1 } } }).crop === null && readPrefs({ prefs: { crop: 'box' } }).crop === null, 'a crop is a box on the page; one off the page, too small or whole reads as no crop');
  // Page by page: a list beside the crop for every page.
  const A = { x: 0.1, y: 0.05, w: 0.8, h: 0.9 }, B = { x: 0.2, y: 0.1, w: 0.6, h: 0.5 }, B2 = { x: 0.3, y: 0.2, w: 0.5, h: 0.6 }, J = JSON.stringify;
  const old = readPrefs({ prefs: { crop: A } }), kept = (c: PartCrops) => readPrefs({ prefs: JSON.parse(J(c)) });
  check(old.pc.length === 0 && [1, 2, 99].every(p => J(cropFor(old, p)) === J(A)) && cropFor(NO_PREFS, 1) === null, 'a crop from before the list cuts every page, as it did');
  const one = kept(packCrops(old, new Map([[3, B]]), 10));
  check(J(one.crop) === J(A) && J(one.pc) === J([{ p: 3, ...B }]) && J(cropFor(one, 3)) === J(B) && J(cropFor(one, 2)) === J(A), 'one page cut its own way; the others keep the crop they had');
  const none = kept(packCrops(one, new Map([[3, null], [4, null]]), 10));
  check(cropFor(none, 3) === null && cropFor(none, 4) === null && J(cropFor(none, 5)) === J(A), 'Reset this page: no crop on it, though every other page has one');
  const oddly = kept(packCrops(one, new Map([1, 3, 5, 7, 9].map(p => [p, B])), 10));
  check(Array.from({ length: 10 }, (_, i) => J(cropFor(oddly, i + 1))).every((c, i) => c === J(i % 2 ? A : B)) && oddly.pc.length === 5, 'the odd pages one way, the even pages as they were');
  const all = packCrops(oddly, new Map(Array.from({ length: 10 }, (_, i) => [i + 1, B])), 10);
  check(J(all) === J({ crop: B, pc: [], turn: [] }) && J(packCrops(oddly, new Map(Array.from({ length: 10 }, (_, i) => [i + 1, null])), 10)) === J({ crop: null, pc: [], turn: [] }), 'all pages alike are one crop and no list; Reset all leaves nothing');
  check(J(kept(packCrops(one, new Map(), 10))) === J(one) && J(kept(packCrops(one, new Map([[1, null]]), NaN))) === J(one) && [packCrops({ crop: A, pc: [{ p: 9, ...B }], turn: [{ p: 9, r: 2 }] }, new Map(), 4)].every(c => c.pc.every(k => k.p === 0) && !c.turn.length), 'nothing changed changes nothing; no page count loses nothing; an entry past the last page goes');
  // ...and WRITES: its crop or its Reset is for every page, and the merge leaves our list where it was. Its other settings say nothing of crops.
  const over = (c: PartCrops, its: object) => readPrefs({ prefs: { ...JSON.parse(J(packCrops(c, new Map(), 10))), ...its } });
  check([3, 2].every(p => J(cropFor(over(one, { crop: B2 }), p)) === J(B2) && cropFor(over(one, { crop: null }), p) === null), 'a crop or a Reset from an older app is for every page, those with their own included');
  check(J(cropFor(over(one, { trim: true }), 3)) === J(B) && J(cropFor(over(one, { crop: A }), 3)) === J(B), 'its other settings, or the same crop saved again, leave each page its own');
  check(J(kept(packCrops(over(one, { crop: B2 }), new Map([[5, A]]), 10)).pc) === J([{ p: 5, ...A }]), 'and what it did away with does not come back with the next save');
  // Straighten (#reader-straighten): the turns are a list of their own, which no app from before them writes.
  const T = { ...A, r: 1.25 }, level = { x: 0, y: 0, w: 1, h: 1, r: -2 };
  const turned = kept(packCrops(old, new Map([[2, T], [3, level]]), 4)), every = kept(packCrops(old, new Map([1, 2, 3, 4].map(p => [p, T])), 4));
  check(J(cropFor(turned, 2)) === J(T) && J(cropFor(turned, 3)) === J(level) && J(cropFor(turned, 1)) === J(A), 'a turned page keeps its turn, all of it shown or not');
  check(J(every.crop) === J(A) && !every.pc.length && [1, 2, 3, 4].every(p => J(cropFor(every, p)) === J(T)), 'every page turned alike: one crop, and a turn for each');
  check([46, -46, '3', NaN, 0].every(r => !readPrefs({ prefs: { turn: [{ p: 1, r }, { p: 0, r: 3 }, { r: 3 }, 'x'] } }).turn.length) && J(readPrefs({ prefs: { turn: [{ p: 2, r: 1 }, { p: 1, r: 45 }, { p: 2, r: 3, later: 1 }] } }).turn) === J([{ p: 1, r: 45 }, { p: 2, r: 3 }]), 'a turn past 45 degrees, or that is no number, or on no page, is left out; the later of two is kept');
  // What #605 writes over this, on another page: its two fields, whole, with no turn in them. And an app from before it: `crop` alone.
  const { crop: itsCrop, pc: itsPc } = packCrops({ ...turned, turn: [] }, new Map([[1, B]]), 4);
  check(J(cropFor(over(turned, { crop: itsCrop, pc: itsPc }), 2)) === J(T) && J(cropFor(over(turned, { crop: itsCrop, pc: itsPc }), 1)) === J(B) && J(cropFor(over(turned, { crop: B2 }), 2)) === J({ ...B2, r: 1.25 }), 'a crop from an older app leaves the turns');
  check(!packCrops(turned, new Map([[2, null], [3, A]]), 4).turn.length && J(packCrops(turned, new Map([[2, null]]), 4).turn) === J([{ p: 3, r: -2 }]), 'Reset, or a cut with no turn, clears it, on that page alone');
  // An app from before the list: it knows `crop` alone, and must always find one it can draw, or none.
  const before = (c: PartCrops) => { const k = JSON.parse(J(c)).crop; return k === null || (J(Object.keys(k)) === '["x","y","w","h"]' && k.x >= 0 && k.y >= 0 && k.w >= 0.05 && k.h >= 0.05 && k.x + k.w <= 1.0001 && k.y + k.h <= 1.0001); };
  check([old, one, none, oddly, all, turned, every, packCrops(NO_PREFS, new Map([[1, { x: 1 / 3, y: 2 / 3, w: 2 / 3, h: 1 / 3 }]]), 1)].every(before), 'whatever is saved, an older app reads a crop that is on the page, or none');
  const odd = readPrefs({ prefs: { crop: A, pc: [{ p: 0, ...A }, { p: 2, ...B }, { p: 2, ...A }, { p: 0, ...B }, { p: 1.5, ...B }, { p: 4, x: 0.5, y: 0, w: 0.9, h: 1 }, { p: 5 }, 'junk', null, { p: 1000, ...B }, { p: 1, ...B, later: 7 }] } }).pc;
  check(J(odd) === J([{ p: 1, ...B }, { p: 2, ...A }]) && readPrefs({ prefs: { pc: { 1: B } } }).pc.length === 0, 'the list is read through the parser: whole pages, boxes on the page, the later of two, nothing it does not know');
  check(J(readPrefs({ prefs: { hs: [{ p: 2, y: 0.4 }, { p: 3, y: 7 }, { p: -1, y: 0.5 }, 'x', { p: 0, y: 1 }] } }).hs) === J([{ p: 2, y: 0.4 }, { p: 0, y: 1 }]) && readPrefs({ prefs: { hs: { 2: 0.4 } } }).hs.length === 0 && NO_PREFS.hs.length === 0,
    'the half turn lines (#reader-half-split) are a list, read through the parser');
  // Bookmarks (#reader-bookmarks): one a page, in page order, named by the player.
  const bm = withBookmark(withBookmark(withBookmark([], 7, '  Trio  '), 2, 'Letter B'), 7, 'Coda');
  check(JSON.stringify(bm) === JSON.stringify([{ p: 2, n: 'Letter B' }, { p: 7, n: 'Coda' }]), 'a bookmark is a page and a name; a page has one, and they read in page order');
  check(withBookmark(bm, 2).length === 1 && withBookmark(bm, 2, '   ').length === 1 && withBookmark(bm, 9).length === 2, 'with no name the page\'s bookmark comes off');
  check(Array.from({ length: 50 }, (_, i) => i + 1).reduce((l, i) => withBookmark(l, i, `p${i}`), [] as Bookmark[]).length === MAX_BOOKMARKS, 'a part holds so many bookmarks and no more');
  const rec = { parts: { k1: { path: 'members/parts/p/Flute 1.pdf', at: 5, sha256: 'aa' }, k2: 'junk', k3: { path: 'members/parts/p/Oboe.pdf', at: 6 } } };
  check(fetchState(rec, { path: 'members/parts/p/Flute 1.pdf', sha256: 'aa' }) === 'has' && fetchState(rec, { path: 'members/parts/p/Flute 1.pdf', sha256: 'bb' }) === 'old'
    && fetchState(rec, { path: 'members/parts/p/Viola.pdf', sha256: 'aa' }) === null && fetchState(undefined, { path: 'x' }) === null && fetchState({ parts: 'no' }, { path: 'x' }) === null,
    'the Parts view: a player has the copy posted now, an older one, or no record');
  check(fetchState(rec, { path: 'members/parts/p/Oboe.pdf' }) === 'has' && fetchState(rec, { path: 'members/parts/p/Oboe.pdf', sha256: 'cc' }) === 'old', 'a part posted with no hash counts by its path alone');
  check(readPrefs({ prefs: { bare: true } }).bare && !readPrefs({ prefs: { bare: 'yes' } }).bare && !readPrefs(null).bare, 'marks go into Save and Print unless the player turned that off for the part');
  check(readPrefs({ prefs: { asis: true } }).asis && !readPrefs({ prefs: { asis: 1 } }).asis && !readPrefs(null).asis, 'and the crop and the page order, the same');
  check(readPrefs({ prefs: { two: true } }).two && !readPrefs({ prefs: { two: 1 } }).two && !readPrefs({ prefs: { two: 'yes' } }).two && !readPrefs(null).two,
    'score view (two pages) is on only when the player switched it on for the part');
  const read = readPrefs({ prefs: { bm: [{ p: 3, n: 'x'.repeat(90) }, { p: 0, n: 'no' }, { p: 2.5, n: 'no' }, { p: 4 }, 'junk', { p: 1, n: 'Top' }, { p: 3, n: 'Again' }] } }).bm;
  check(JSON.stringify(read.map(b => b.p)) === '[1,3]' && read[1].n === 'Again' && readPrefs({ prefs: { bm: 'all' } }).bm.length === 0 && readPrefs(null).bm.length === 0,
    'bookmarks are read through the parser: whole pages, named, the later of two on a page');
  check(unseenSends(docs, prefs).map(x => x.at).join() === `999,${MAX_SENDS + 3}`, 'Changes counts the sends newer than the last one looked at');
  check(unseenSends(docs, prefs, 'staff:u').map(x => x.at).join() === `${MAX_SENDS + 3}`, 'a writer\'s own sends are never news to them');
}

if (failures) { console.error(`layers.selfcheck: ${failures} failed`); process.exit(1); }
console.log('layers.selfcheck: all pass');
