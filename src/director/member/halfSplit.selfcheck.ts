/** Run: node --experimental-strip-types src/director/member/halfSplit.selfcheck.ts */
import assert from 'node:assert/strict';
import { readSplits, splitAt, splitOn, withSplit, withoutSplit, type Split } from './halfSplit.ts';

const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-3, `${a} is not ${b}`);
const TALL = 800, cut = { y: 80, height: 600 };
near(splitOn([], 3, null, TALL), 0.5); // nobody has dragged it: the middle of what shows, cropped or not
near(splitOn([], 3, cut, TALL), 0.5);
const one = withSplit([], 3, splitAt(0.7, cut, TALL));
near(splitOn(one, 3, cut, TALL), 0.7); // where it was dropped
near(splitOn(one, 3, null, TALL), (80 + 0.7 * 600) / TALL); // the crop goes: the same place on the paper
near(splitOn(one, 4, cut, TALL), 0.5); // that page only
near(splitOn(one, 3, { y: 700, height: 100 }, TALL), 0.1); // a crop that leaves the line out: as near as it goes
// Off for one page, and on again at the part's own line; "every page" leaves an off page off.
const off = withSplit(one, 5, splitAt(0.97, cut, TALL));
assert.equal(splitOn(off, 5, cut, TALL), null);
const all = withSplit(off, 0, splitAt(0.3, null, TALL));
near(splitOn(all, 3, null, TALL), 0.3);
near(splitOn(all, 99, null, TALL), 0.3);
assert.equal(splitOn(all, 5, null, TALL), null);
near(splitOn(withoutSplit(all, 5), 5, null, TALL), 0.3);
// A page turned on its side (#reader-rearrange): that height is in other music, so its line is the usual one until it is turned back.
near(splitOn(one, 3, null, TALL, 90), 0.5);
const turned = readSplits(JSON.parse(JSON.stringify(withSplit([], 3, 0.25, 90))));
near(splitOn(turned, 3, null, TALL, 90), 0.25);
near(splitOn(turned, 3, null, TALL), 0.5);
const both = withSplit(one, 3, 0.25, 90); // each way up keeps its own
near(splitOn(both, 3, null, TALL, 90), 0.25);
near(splitOn(both, 3, cut, TALL), 0.7);
assert.ok(both.every(s => s.p <= 999 || s.p === 90003)); // an app from before takes 1 to 999 alone, so it never cuts an upright page there
assert.deepEqual(withSplit(both, 3, 1), [{ p: 3, y: 1 }]);
assert.equal(withoutSplit(both, 3).length, 0);
near(splitOn(withSplit(withSplit(both, 3, 1), 3, 0.4, 90), 3, null, TALL, 90), 0.4);
near(splitOn(withSplit(turned, 0, 0.3), 3, null, TALL, 180), 0.3); // the line for every page is for every page
assert.equal(splitOn(off, 5, null, TALL, 90), null); // no half turn on a page is that, whichever way up it is
assert.ok(splitAt(0.9, { y: 400, height: 400 }, TALL) < 1, 'a low line on a page cut at its foot is a line, not off');
// What was stored is read with care.
assert.deepEqual(readSplits([{ p: 1, y: 0.4 }, { p: 1, y: 0.6 }, { p: -1, y: 0.5 }, { p: 2, y: 0 }, { p: 2, y: NaN }, null, 'x', { p: 1.5, y: 0.5 }]), [{ p: 1, y: 0.6 }] satisfies Split[]);
assert.deepEqual(readSplits({ 0: { p: 1, y: 0.5 } }), []);
assert.ok(readSplits(Array.from({ length: 999 }, (_, i) => ({ p: i, y: 0.5 }))).length <= 300);
console.log('halfSplit: ok');
