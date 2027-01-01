/** node src/director/member/selectPlace.selfcheck.ts */
import assert from 'node:assert/strict';
import { TURN_FROM, TWIST_ROOM, clearOf, heldOn, heldTo, menuPlace, twist, type Twist } from './selectPlace.ts';
import { inHeight, toPart, type Laid } from './pagePoints.ts';

const room = { l: 0, t: 100, r: 800, b: 1000 };
const whole = (p: { left: number; top: number }, w: number, h: number) => p.left >= 0 && p.left + w <= 800 && p.top >= 100 && p.top + h <= 1000;
assert.deepEqual(menuPlace({ l: 300, t: 500, r: 400, b: 560 }, 200, 50, room), { left: 300, top: 418 }, 'over the top right');
for (const y of [300, 130]) {
  const at = menuPlace({ l: 300, t: y, r: 320, b: y + 10 }, 200, 50, room);
  assert.ok(at.top + 50 <= y + 5 - TWIST_ROOM / 2 || at.top >= y + 5 + TWIST_ROOM / 2, `a small mark at ${y}: two fingers, one above the other, have room (${at.top})`);
}
assert.deepEqual(menuPlace({ l: 300, t: 120, r: 400, b: 200 }, 200, 50, room), { left: 300, top: 254 }, 'no room above: under the handle');
for (const box of [{ l: 0, t: 100, r: 800, b: 1000 }, { l: 780, t: 300, r: 800, b: 320 }, { l: 0, t: 950, r: 10, b: 1000 }, { l: -50, t: 0, r: 5, b: 90 }])
  assert.ok(whole(menuPlace(box, 250, 50, room), 250, 50), `whole on screen for ${JSON.stringify(box)}`);

assert.deepEqual(twist([0, 0], [10, 0], [5, 5], [15, 5]), { dx: 5, dy: 5, k: 1, deg: 0, cx: 10, cy: 5 }, 'both fingers moved: a move alone');
assert.equal(twist([0, 0], [10, 0], [0, 0], [20, 0]).k, 2);
assert.equal(twist([0, 0], [10, 0], [0, 0], [1000, 0]).k, 5, 'never past five times');
assert.equal(twist([5, 5], [5, 5], [0, 0], [9, 0]).k, 1, 'two fingers on one point size nothing');
assert.ok(Math.abs(twist([0, 0], [10, 0], [0, 0], [0, 10]).deg - (90 - TURN_FROM)) < 1e-9, 'a quarter turn clockwise');
assert.equal(twist([0, 0], [100, 0], [0, 0], [100, 5]).deg, 0, 'a small slip does not tilt');
const over = twist([0, 0], [-10, -1], [0, 0], [-10, 1]).deg;
assert.ok(Math.abs(over) < 20, `the short way round past half a turn (${over})`);

// Held to the page: a box of points near each edge, moved, sized and turned past it, comes back inside, and its shape is as asked.
const go = (xy: number[], t: Twist) => { const a = (t.deg * Math.PI) / 180; return xy.reduce<number[]>((o, _, i) => { if (i % 2) return o; const x = (xy[i] + t.dx - t.cx) * t.k, y = (xy[i + 1] + t.dy - t.cy) * t.k; return [...o, t.cx + x * Math.cos(a) - y * Math.sin(a), t.cy + x * Math.sin(a) + y * Math.cos(a)]; }, []); };
const pageBox = { l: 0, t: 0, r: 400, b: 300 };
const box = [20, 30, 120, 30, 120, 80, 20, 80];
for (const t of [{ dx: -90, dy: -90, k: 1, deg: 0, cx: 0, cy: 0 }, { dx: -40, dy: 10, k: 2, deg: 37, cx: 60, cy: 60 }, { dx: 900, dy: 1200, k: 1.5, deg: -120, cx: 500, cy: 700 }, { dx: 0, dy: 0, k: 5, deg: 90, cx: 70, cy: 55 }]) {
  const held = heldTo([{ xy: box }], t, pageBox), xy = go(box, held), xs = xy.filter((_, i) => !(i % 2)), ys = xy.filter((_, i) => i % 2);
  assert.ok(Math.min(...xs, ...ys) >= -1e-6 && Math.max(...xs) <= 400 + 1e-6 && Math.max(...ys) <= 300 + 1e-6, `inside the page: ${xy.map(Math.round)}`);
  assert.equal(held.deg, t.deg);
}
const free = { dx: 5, dy: 5, k: 1.2, deg: 10, cx: 70, cy: 55 };
assert.deepEqual(heldTo([{ xy: box }], free, pageBox), free, 'well inside, nothing changes');
assert.equal(heldTo([{ xy: [450, 50, 460, 60] }], { dx: 0, dy: 3, k: 1, deg: 0, cx: 0, cy: 0 }, pageBox).dx, 0, 'past the right already, it may stay');
// Trimmed margins, and the half of the page in sight (a half turn): all of it lands where it can be seen, unless it is too tall for that.
const trimmed = { l: 15, t: 25, r: 380, b: 290 }, half = { ...trimmed, t: 150 }, low = [20, 160, 120, 160, 120, 210, 20, 210], up = { dx: -60, dy: -90, k: 1, deg: 0, cx: 0, cy: 0 };
assert.deepEqual(go(low, heldTo([{ xy: low }], up, trimmed, half)).slice(0, 2), [15, 150], 'kept to what shows');
assert.deepEqual(go(box, heldTo([{ xy: box }], { ...up, dx: 0, dy: 0 }, trimmed, half)).slice(0, 2), [20, 30], 'past the half already, it may stay');
assert.deepEqual(go(box, heldTo([{ xy: box }], { ...up, dx: 0, dy: 0 }, trimmed, half, false)).slice(0, 2), [20, 150], 'a paste may not');
const tall = [20, 30, 60, 30, 60, 230, 20, 230];
assert.deepEqual(go(tall, heldTo([{ xy: tall }], { ...up, dx: 0, dy: -20 }, trimmed, half, false)).slice(0, 2), [20, 25], 'taller than the half: on the page');
// Words and stamps go round by their middle and stay upright: what is held to the page is the box they really have.
const words = [{ xy: [100, 30], w: 90, h: 7 }], sixty = { dx: 0, dy: 0, k: 1, deg: 60, cx: 100, cy: 30 };
assert.deepEqual(heldTo(words, sixty, pageBox), sixty, 'turned about their middle, words near the top stay where they are');
{ const e = heldTo(words, { ...sixty, dx: 250, cx: 350 }, pageBox), x = go([100, 30], e)[0]; assert.ok(Math.abs(x - 310) < 1e-6, `and by the right edge they end on the paper (${x})`); }
// A stamp that hangs over the left edge may stay there; a line held with it is not cut flat at 0.
{ const line = [10, 50, 60, 50], e = heldTo([{ xy: line }, { xy: [4, 100], w: 20, h: 20 }], { dx: 0, dy: 0, k: 1, deg: 180, cx: 22, cy: 60 }, pageBox); assert.ok(Math.min(...go(line, e)) >= -1e-9, `the line stays whole (${go(line, e)})`); }
// The tools' bar takes its side of the room; the marks say which side is kept, unless a menu would not fit there.
const r = (l: number, t2: number, rr: number, b: number) => ({ l, t: t2, r: rr, b });
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 700, 392, 790), r(50, 100, 90, 140)), r(0, 0, 400, 700), 'marks over the bar: the room over it');
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 10, 392, 100), r(50, 300, 90, 340)), r(0, 100, 400, 800), 'marks under the bar: the room under it');
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 100, 392, 200), r(50, 20, 90, 60)), r(0, 200, 400, 800), 'too low over the bar for a menu: under it');
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 810, 392, 900), r(50, 20, 90, 60)), r(0, 0, 400, 800), 'a bar outside takes nothing');
// A page that is turned (#reader-straighten): what two fingers do to marks leaves them on the paper and in sight, from anywhere.
{
  let seed = 11, off = 0, unseen = 0, bent = 0;
  const some = (lo: number, hi: number) => { seed = (seed * 16807) % 2147483647; return lo + (seed / 2147483647) * (hi - lo); };
  const paper = { width: 612, height: 792 };
  for (let i = 0; i < 3000; i++) {
    const width = some(250, 612), height = some(300, 792), g: Laid = { size: { width, height }, ox: some(0, 612 - width), oy: some(0, 792 - height), y0: i % 3 ? 0 : 0.5, y1: 1, r: some(-45, 45), paper };
    const x = g.ox! + width / 2, y = g.oy! + height * (g.y0 + 1) / 2, xy = [x - 15, y - 8, x + 15, y - 8, x + 15, y + 8, x - 15, y + 8];
    const t = { dx: some(-500, 500), dy: some(-500, 500), k: some(0.5, 2), deg: some(-90, 90), cx: x, cy: y }, e = heldOn(g, [{ xy }], t), now = go(xy, e);
    const sees = ([u, v]: number[], by: number) => u >= -by && v >= g.y0 * height - by && u <= width + by && v <= height + by;
    const began = [0, 2, 4, 6].every(n => sees(toPart(g, xy[n], xy[n + 1]), 0)); // partly out of sight already, it may stay
    for (let n = 0; n < 8; n += 2) {
      if (now[n] < -1e-6 || now[n + 1] < -1e-6 || now[n] > 612 + 1e-6 || now[n + 1] > 792 + 1e-6) off++;
      if (began && !sees(toPart(g, now[n], now[n + 1]), 0.5)) unseen++;
    }
    if (e.deg !== t.deg || Math.abs(e.k - t.k) > 1e-9) bent++;
  }
  assert.deepEqual([off, unseen, bent], [0, 0, 0], 'on the paper, in sight, as large and as turned as asked');
  const flat: Laid = { size: { width: 365, height: 265 }, ox: 15, oy: 25, y0: 0.5, y1: 1 }, t = { dx: -60, dy: -90, k: 1.1, deg: 12, cx: 70, cy: 55 };
  assert.deepEqual(heldOn(flat, [{ xy: low }], t), heldTo([{ xy: low }], t, { l: 15, t: 25, r: 380, b: 290 }, { l: 15, t: 157.5, r: 380, b: 290 }), 'with no turn, just what it was');
}
// The next page's top in a half turn, cut shallower than the view it lies in: a mark is sized down to what the page shows of itself.
for (const r of [0, 1, -12, 33, 45]) {
  const paper = { width: 612, height: 792 }, g = inHeight({ size: { width: 550, height: 198 }, ox: 31, oy: 554, y0: 0, y1: 0.25, ...(r ? { r, paper } : {}) }, 786), xy = [300, 400, 320, 400, 320, 740, 300, 740];
  const now = go(xy, heldOn(g, [{ xy }], { dx: 0, dy: 0, k: 1, deg: 0, cx: 310, cy: 570 }, false));
  for (let n = 0; n < 8; n += 2) { const [u, v] = toPart(g, now[n], now[n + 1]); assert.ok(u > -0.5 && u < 550.5 && v > -0.5 && v < 198.5 && now[n + 1] <= 792 + 1e-6, `turned ${r}: a mark stays on a shallow next page (${u}, ${v})`); }
}
console.log('selectPlace: ok');
