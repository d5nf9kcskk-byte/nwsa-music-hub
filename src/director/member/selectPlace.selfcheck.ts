/** node src/director/member/selectPlace.selfcheck.ts */
import assert from 'node:assert/strict';
import { TURN_FROM, clearOf, heldTo, menuPlace, twist, type Twist } from './selectPlace.ts';

const room = { l: 0, t: 100, r: 800, b: 1000 };
const whole = (p: { left: number; top: number }, w: number, h: number) => p.left >= 0 && p.left + w <= 800 && p.top >= 100 && p.top + h <= 1000;
assert.deepEqual(menuPlace({ l: 300, t: 500, r: 400, b: 560 }, 200, 50, room), { left: 300, top: 436 }, 'over the top right');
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
  const held = heldTo(box, t, pageBox), xy = go(box, held), xs = xy.filter((_, i) => !(i % 2)), ys = xy.filter((_, i) => i % 2);
  assert.ok(Math.min(...xs, ...ys) >= -1e-6 && Math.max(...xs) <= 400 + 1e-6 && Math.max(...ys) <= 300 + 1e-6, `inside the page: ${xy.map(Math.round)}`);
  assert.equal(held.deg, t.deg);
}
const free = { dx: 5, dy: 5, k: 1.2, deg: 10, cx: 70, cy: 55 };
assert.deepEqual(heldTo(box, free, pageBox), free, 'well inside, nothing changes');
assert.equal(heldTo([450, 50, 460, 60], { dx: 0, dy: 3, k: 1, deg: 0, cx: 0, cy: 0 }, pageBox).dx, 0, 'past the right already, it may stay');
// Trimmed margins, and the half of the page in sight (a half turn): all of it lands where it can be seen, unless it is too tall for that.
const trimmed = { l: 15, t: 25, r: 380, b: 290 }, half = { ...trimmed, t: 150 }, low = [20, 160, 120, 160, 120, 210, 20, 210], up = { dx: -60, dy: -90, k: 1, deg: 0, cx: 0, cy: 0 };
assert.deepEqual(go(low, heldTo(low, up, trimmed, half)).slice(0, 2), [15, 150], 'kept to what shows');
assert.deepEqual(go(box, heldTo(box, { ...up, dx: 0, dy: 0 }, trimmed, half)).slice(0, 2), [20, 30], 'past the half already, it may stay');
assert.deepEqual(go(box, heldTo(box, { ...up, dx: 0, dy: 0 }, trimmed, half, false)).slice(0, 2), [20, 150], 'a paste may not');
const tall = [20, 30, 60, 30, 60, 230, 20, 230];
assert.deepEqual(go(tall, heldTo(tall, { ...up, dx: 0, dy: -20 }, trimmed, half, false)).slice(0, 2), [20, 25], 'taller than the half: on the page');
// The tools' bar takes its side of the room; the marks say which side is kept, unless a menu would not fit there.
const r = (l: number, t2: number, rr: number, b: number) => ({ l, t: t2, r: rr, b });
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 700, 392, 790), r(50, 100, 90, 140)), r(0, 0, 400, 700), 'marks over the bar: the room over it');
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 10, 392, 100), r(50, 300, 90, 340)), r(0, 100, 400, 800), 'marks under the bar: the room under it');
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 100, 392, 200), r(50, 20, 90, 60)), r(0, 200, 400, 800), 'too low over the bar for a menu: under it');
assert.deepEqual(clearOf(r(0, 0, 400, 800), r(8, 810, 392, 900), r(50, 20, 90, 60)), r(0, 0, 400, 800), 'a bar outside takes nothing');
console.log('selectPlace: ok');
