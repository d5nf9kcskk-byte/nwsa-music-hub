/** Run: node --experimental-strip-types src/director/member/layerCopy.selfcheck.ts */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anew, copyOf, fitting, keepLayer, keptLayer } from './layerCopy.ts';
import { makeStroke, makeText, markBox } from './markings.ts';

const line = makeStroke('pen', 'r', [1, 1, 9, 9], 1), words = makeText('dolce', 'k', 5, 5, 2)!;
const docs = new Map<string, { sha256?: unknown; strokes?: Record<string, unknown> }>([
  ['10', { sha256: 'a', strokes: { j: line } }], ['2b', { strokes: { k: words } }], ['2', { sha256: 'a', strokes: { m: line, erased: { ...line, x: 5 }, strange: { tool: 'laser' } } }],
  ['3', { strokes: { gone: { ...line, x: 5 } } }], ['4', {}], ['0', { strokes: { z: line } }], ['x', { strokes: { z: line } }],
]);
const got = copyOf(docs);
assert.deepEqual(got.map(p => [p.page, p.spill, Object.keys(p.strokes)]), [[2, '', ['m']], [2, 'b', ['k']], [10, '', ['j']]], 'every page in order, what was erased or is unknown left out, and no page with nothing on it');
assert.deepEqual(got[0].strokes.m, line, 'a mark is copied as it is');
assert.equal(got[0].sha256, 'a');
assert.ok(!('sha256' in got[1]), 'never an undefined field: the Hub refuses one');
assert.equal(docs.get('2')!.strokes!.erased !== undefined, true, 'the layer itself is not touched');

keepLayer({ owner: 'p1', name: 'Bowings', pages: got });
assert.equal(keptLayer('p2'), null, 'nobody else can paste it');
assert.deepEqual(fitting(keptLayer('p1')!, 4).map(p => p.page), [2, 2], 'a page the other part does not have is left out');
const low = makeStroke('pen', 'r', [500, 800, 560, 830], 1), two = { b: low, a: line }, own = anew(two), small = anew(two, { width: 540, height: 792 });
assert.deepEqual(Object.values(own), [line, low], 'a copy has the same marks in the same order');
assert.ok(Object.keys(own).every(k => !(k in two)) && Object.keys(own).join() === Object.keys(own).sort().join(), 'under ids of their own: one dragged on the copy leaves the first in sight');
const at = markBox(Object.values(small)[1]);
assert.ok(at.x1 <= 540.1 && at.y1 <= 792.1 && at.x1 > 530 && Object.values(small)[0].pts === line.pts, 'on smaller paper a mark past its edge is brought onto it, and the others stay');
const letter = { width: 612, height: 792 }, note = { n: makeText('a long note that runs on to the edge of the page here', 'k', 300, 100, 2, 14)!, hi: makeStroke('hi', 'k', [400, 60, 611, 60], 1) };
assert.ok(markBox(note.n).x1 > 612 && markBox(note.hi).x1 > 612, 'boxes past the edge');
assert.deepEqual(Object.values(anew(note, letter, letter)), [note.hi, note.n], 'on paper of the same size nothing moves, however wide its box is guessed');
assert.ok(Math.abs(markBox(Object.values(anew(note, { width: 595, height: 842 }, letter))[1]).x0 - 283) < 0.2, 'nor farther than the paper shrank');
const high = Object.values(anew({ h: makeStroke('hi', 'k', [400, 2, 611, 2], 1) }, { width: 595, height: 842 }, letter))[0], top = markBox(high);
assert.ok(top.y0 < 0 && Math.abs(markBox(makeStroke('hi', 'k', [400, 2, 611, 2], 1)).y0 - top.y0) < 0.1, 'and a mark over the top edge is not pushed down where only the width shrank');
const src = readFileSync(new URL('./layerCopy.ts', import.meta.url), 'utf8').replace(/^\s*(\/?\*|\/\/).*$/gm, '');
assert.ok(!/localStorage|sessionStorage|indexedDB|firebase/.test(src), 'what is copied is in memory only');
console.log('layerCopy: all checks pass');
