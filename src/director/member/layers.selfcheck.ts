/**
 * Shared layers on parts (#reader-layers): which pages a Send sends, what a
 * published page holds, what a reader draws, and the log. Run:
 *   node --experimental-strip-types src/director/member/layers.selfcheck.ts
 */
import { MAX_DOC_BYTES, makeStamp, makeStroke, markKey, type Stroke } from './markings.ts';
import {
  LAYER_KINDS, MAX_LAYER_STROKES, MAX_SENDS, changedPages, draftLive, draftPath, layerDocId, layerHas, layerPagesPath, layerSends, layerStrokes, logDoc, publishedPage,
} from './layers.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const pen = (t: number, xy = [10, 10, 20, 20]): Stroke => makeStroke('pen', 'k', xy, t);
const ids = (l: [string, Stroke][]) => l.map(([id]) => id).join();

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
  check(left === 0 && Object.keys(doc.strokes as object).join() === 'a,c' && doc.kind === 's' && doc.by === 'p1' && doc.page === 1 && doc.path === 'a/b.pdf', 'the published page is the live strokes and who sent them');
  check(!Object.values(doc.strokes as Record<string, Stroke>).some(s => s.x !== undefined), 'no tombstone is ever published');
  const sent = new Map<string, unknown>([[layerDocId('s', 1, 'p1'), doc]]);
  check(changedPages(draft, sent, 's', 'p1').length === 0, 'once sent, nothing differs');
  check(changedPages(draft, sent, 's', 'p2').join() === '1' && changedPages(draft, sent, 'o', 'p1').join() === '1', 'another writer, or the other layer, has sent nothing yet');
  // Erase one, move a stamp, add one: each makes the page differ.
  const erased = new Map(draft).set('1', { strokes: { a: { ...pen(1), x: 60 }, b: { ...pen(2), x: 9 } } });
  check(changedPages(erased, sent, 's', 'p1').join() === '1', 'an erase since the last Send makes the page differ');
  const cleared = new Map<string, { strokes?: Record<string, unknown> }>([['1', { strokes: { a: { ...pen(1), x: 60 } } }]]);
  check(changedPages(cleared, sent, 's', 'p1').join() === '1' && Object.keys(publishedPage('s', 'p1', 1, 'abc', draftLive(cleared, 1), 70).doc.strokes as object).length === 0,
    'a page cleared in the draft is sent empty, so the section loses the marks too');
  check(changedPages(new Map(), sent, 's', 'p1').join() === '1', 'a draft that is gone still differs from what was sent');
  const stamp = makeStamp('down', 'k', 100, 100, 5);
  const moved = new Map([['2', { strokes: { st: { ...stamp, pts: makeStamp('down', 'k', 120, 100, 5).pts } } }]]);
  const sentStamp = new Map<string, unknown>([[layerDocId('s', 2, 'p1'), publishedPage('s', 'p1', 2, 'abc', [['st', stamp]], 1).doc]]);
  check(changedPages(moved, sentStamp, 's', 'p1').join() === '2', 'a moved stamp makes the page differ');
  // More than a published page may hold: the newest are left for the writer to see.
  const lots = Array.from({ length: MAX_LAYER_STROKES + 5 }, (_, i): [string, Stroke] => [`s${i}`, pen(i)]);
  const capped = publishedPage('o', 'staff:u', 3, 'abc', lots, 1);
  check(capped.left === 5 && Object.keys(capped.doc.strokes as object).length === MAX_LAYER_STROKES && 's0' in (capped.doc.strokes as object), 'a published page stops at the rules\' cap, oldest kept');
  // 200 strokes of 1,000 points each: 1.2 MB of points, twice what one doc takes.
  const heavy = Array.from({ length: 200 }, (_, i): [string, Stroke] => [`h${i}`, { ...pen(i), pts: 'AbCdEf'.repeat(1000) }]);
  const fit = publishedPage('o', 'staff:u', 3, 'abc', heavy, 1);
  check(fit.left > 90 && fit.left < 110 && JSON.stringify(fit.doc).length < MAX_DOC_BYTES * 1.2, 'and stops short of the doc size limit');
}

// ── What a reader draws ──
{
  const page = (kind: 'o' | 's', by: string, n: number, strokes: Record<string, unknown>) => [layerDocId(kind, n, by), { kind, by, page: n, strokes }] as const;
  const docs = new Map<string, unknown>([
    page('s', 'p1', 1, { a: pen(5), junk: { tool: 'laser' } }),
    page('s', 'p2', 1, { b: pen(2) }),
    page('o', 'staff:u', 1, { c: pen(1) }),
    page('s', 'p1', 2, { d: pen(1) }),
    // A doc whose fields do not match its id is not trusted (the rules refuse it; this is the belt).
    ['s1_p9', { kind: 'o', by: 'p9', page: 1, strokes: { forged: pen(1) } }],
    ['s1_p8', 'not a doc'],
  ]);
  check(ids(layerStrokes(docs, 's', 1)) === 'b,a', 'every writer\'s marks on a page, oldest first, and nothing unreadable');
  check(ids(layerStrokes(docs, 's', 1, 'p1')) === 'b', 'a writer who is drafting leaves their own sent marks out');
  check(ids(layerStrokes(docs, 'o', 1)) === 'c' && layerStrokes(docs, 'o', 2).length === 0, 'the layers do not mix');
  check(layerHas(docs, 's') && layerHas(docs, 'o') && !layerHas(new Map([page('s', 'p1', 1, { a: { ...pen(1), x: 3 } })]), 's'), 'a layer with nothing live has no switch');
}

// ── The log ──
{
  let log: unknown;
  for (let i = 1; i <= MAX_SENDS + 3; i++) log = logDoc('s', 'p1', 'Ana Ruiz', log, { at: i, pages: [i], note: i === MAX_SENDS + 3 ? '  Bowings  ' : '' });
  const l = log as { sends: { at: number; note?: string }[]; page: number; name: string };
  check(l.sends.length === MAX_SENDS && l.sends[0].at === 4 && l.sends.at(-1)!.note === 'Bowings' && l.page === 0, 'the log keeps the last thirty sends, notes trimmed');
  check(!('note' in l.sends[0]), 'a send with no note stores none');
  const docs = new Map<string, unknown>([
    [layerDocId('s', 0, 'p1'), log],
    [layerDocId('o', 0, 'staff:u'), { kind: 'o', by: 'staff:u', page: 0, name: 'L'.repeat(500), sends: [{ at: 999, pages: [2, 'x', -1, 3], note: 'n'.repeat(900) }, 'junk', { at: 'soon', pages: [] }] }],
  ]);
  const sends = layerSends(docs);
  check(sends[0].at === 999 && sends[0].kind === 'o' && sends[0].pages.join() === '2,3' && sends[0].note!.length === 300 && sends[0].name.length === 100, 'a reader gets the newest first, cut to length, bad lines and pages dropped');
  check(sends.length === MAX_SENDS + 1 && sends[1].name === 'Ana Ruiz' && sends[1].by === 'p1', 'every writer\'s sends in one list');
}

if (failures) { console.error(`layers.selfcheck: ${failures} failed`); process.exit(1); }
console.log('layers.selfcheck: all pass');
