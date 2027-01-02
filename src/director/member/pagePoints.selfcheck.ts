/**
 * Where a touch lands on the page and where a mark shows (#reader-crop): there and back is the same point, turned or not,
 * and the page, the marks and the touch all turn the same way. Run:
 *   node --experimental-strip-types src/director/member/pagePoints.selfcheck.ts
 */
import { heldOn } from './selectPlace.ts';
import { inHeight, quarterCut, boxStyle, heldPt, levelled, levelTurn, onSheet, roomAt, offPaper, pointAt, recut, shows, spun as turnedBy, toPagePoints, turnOf, viewAt, viewBox, type Cut, type Laid } from './pagePoints.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const near = (a: readonly number[], b: readonly number[], by = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < by);

const paper = { width: 612, height: 792 };
/** The ways a page lies in the view: whole, cut, either half of a half turn, either of two side by side. */
const ways: Record<string, Laid> = {
  whole: { size: paper, y0: 0, y1: 1 },
  cut: { size: { width: 400, height: 600 }, ox: 90, oy: 70, y0: 0, y1: 1 },
  top: { size: { width: 400, height: 600 }, ox: 90, oy: 70, y0: 0, y1: 0.5 },
  bottom: { size: paper, y0: 0.5, y1: 1 },
  left: { size: paper, x0: 0, x1: 0.48, y0: 0, y1: 1 },
  right: { size: { width: 500, height: 700 }, ox: 12, oy: 40, x0: 0.48, x1: 1, y0: 0, y1: 1 },
};
/** At the corner of the paper, where a turn leaves most of it empty: what shows and the paper pull against each other. */
ways.corner = { size: { width: 560, height: 200 }, ox: 0, oy: 0, y0: 0.5, y1: 1 };
const turned = (g: Laid, r: number): Laid => ({ ...g, r, paper });
/** What a canvas would do with a page point, `k` pixels to a point of the part shown. */
const drawnAt = (g: Laid, x: number, y: number, k: number) => {
  let m = [k, 0, 0, k, 0, 0];
  const mul = ([a, b, c, d, e, f]: number[]) => { const [A, B, C, D, E, F] = m; m = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F]; };
  toPagePoints({ translate: (e, f) => mul([1, 0, 0, 1, e, f]), rotate: a => mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]) }, g);
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
};

for (const [name, flat] of Object.entries(ways)) for (const r of [0, 1, 45, -1, -45, 7.5]) {
  const g = turned(flat, r), x0 = g.x0 ?? 0, w = (g.x1 ?? 1) - x0;
  for (const [fx, fy] of [[x0 + w * 0.5, 0.5], [x0, 0], [x0 + w, 1], [x0 + w * 0.21, 0.83]]) {
    const p = pointAt(g, fx, fy), back = viewAt(g, ...p);
    check(near(back, [fx, fy], 1e-9), `${name} at ${r}: a touch goes to the page and back to where it was`);
    check(near(pointAt(g, ...viewAt(g, ...p)), p), `${name} at ${r}: a page point goes to the view and back`);
    // The ink, the printed page and the touch: one place.
    const k = 2.5, part = [((fx - x0) / w) * g.size.width * k, fy * g.size.height * k];
    check(near(drawnAt(g, ...p, k), part), `${name} at ${r}: ink is drawn where the touch was`);
    const [a, b, c, d, e, f] = turnOf(g, k) ?? [1, 0, 0, 1, 0, 0], X = (p[0] - (g.ox ?? 0)) * k, Y = (p[1] - (g.oy ?? 0)) * k;
    check(near([a * X + c * Y + e, b * X + d * Y + f], part), `${name} at ${r}: the printed page turns with the ink`);
  }
}

// No turn is today's sum, to the last digit: nothing a player has moves.
const cut = ways.right, [fx, fy] = [0.71, 0.33];
check(near(pointAt(cut, fx, fy), [12 + ((fx - 0.48) / 0.52) * 500, 40 + fy * 700], 1e-9) && turnOf(cut, 2) === undefined && turnOf(turned(cut, 0), 2) === undefined, 'a page that is not turned is worked out as it always was');
// Which way: to the right is clockwise, so what was at the top of the page goes to the right.
check(viewAt(turned(ways.whole, 10), 306, 0)[0] > 0.5 && viewAt(turned(ways.whole, -10), 306, 0)[0] < 0.5, 'a turn to the right is clockwise');

/** Marks dragged by one finger, as the reader holds them (keepDelta). */
const heldMove = (g: Laid, b: { x0: number; y0: number; x1: number; y1: number }, dx: number, dy: number): [number, number] => { const t = heldOn(g, [{ xy: [b.x0, b.y0, b.x1, b.y0, b.x1, b.y1, b.x0, b.y1] }], { dx, dy, k: 1, deg: 0, cx: 0, cy: 0 }); return [t.dx, t.dy]; };
const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });
check(near(heldMove(ways.cut, box(100, 100, 120, 120), -50, 1000), [-10, 550]) && near(heldMove(ways.top, box(100, 100, 120, 120), 0, 1000), [0, 250]), 'marks dragged past an edge stop at it, and never go under the other half');
check(near(heldMove(ways.cut, box(50, 100, 60, 120), -5, 0), [0, 0]), 'marks already past an edge are not pushed, and go no further');
for (const r of [0.5, 1, 20, 45, -45]) for (const name of ['whole', 'cut', 'top', 'bottom']) {
  const g = turned(ways[name], r), mid = pointAt(g, 0.5, name === 'bottom' ? 0.75 : name === 'top' ? 0.25 : 0.5), b = box(mid[0] - 10, mid[1] - 10, mid[0] + 10, mid[1] + 10);
  check(near(heldMove(g, b, 3, -4), [3, -4]), `${name} at ${r}: a move inside the page is the move asked for`);
  for (const [dx, dy] of [[900, 0], [-900, 0], [0, 900], [0, -900], [700, 800], [-700, -800]]) {
    const [mx, my] = heldMove(g, b, dx, dy), at = box(b.x0 + mx, b.y0 + my, b.x1 + mx, b.y1 + my);
    check([[at.x0, at.y0], [at.x1, at.y0], [at.x1, at.y1], [at.x0, at.y1]].every(([x, y]) => shows(g, x, y, 0.05)) && at.x0 >= 0 && at.y0 >= 0 && at.x1 <= 612 && at.y1 <= 792, `${name} at ${r}: marks thrown ${dx},${dy} stay in sight and on the paper`);
    const [x, y] = heldPt(g, mid[0] + dx, mid[1] + dy);
    check(shows(g, x, y, 0.05) && !offPaper(g, x, y), `${name} at ${r}: a line drawn off at ${dx},${dy} stays in sight and on the paper`);
  }
}
// From anywhere, to anywhere: the same made-up places each run.
let seed = 7;
const some = (lo: number, hi: number) => { seed = (seed * 16807) % 2147483647; return lo + (seed / 2147483647) * (hi - lo); };
let out = 0;
for (let i = 0; i < 12000; i++) {
  const g = turned(ways[['whole', 'cut', 'top', 'bottom', 'corner', 'corner'][i % 6]], some(-45, 45)), [x, y] = [some(10, 602), some(10, 782)], b = box(x - 8, y - 8, x + 8, y + 8);
  if (![[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].every(([u, v]) => shows(g, u, v))) continue;
  const [dx, dy] = heldMove(g, b, some(-900, 900), some(-900, 900)), [px, py] = heldPt(g, some(-300, 900), some(-300, 1100));
  if (![[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].every(([u, v]) => shows(g, u + dx, v + dy, 0.05) && !offPaper(g, u + dx, v + dy)) || !shows(g, px, py, 0.05) || offPaper(g, px, py)) out++;
}
check(out === 0, `marks and lines stay in sight and on the paper from anywhere (${out} did not)`);
check(near(heldPt(ways.cut, 0, 2000), [90, 670]) && near(heldPt(ways.cut, 0, 100, [40, 100]), [40, 100]), 'a point is held to what shows, or to where it began');
// The same page in a view of another height (a half turn): every point as far from the top, in points, as it was.
for (const r of [0, 1, -20, 45]) for (const tall of [300, 792, 1400]) {
  const g: Laid = { size: { width: 500, height: 200 }, y0: 0, y1: 0.5, ox: 40, oy: 250, ...(r ? { r, paper: { width: 612, height: 792 } } : {}) }, other = inHeight(g, tall);
  for (const [fx, v] of [[0, 0], [0.3, 60], [1, 180]]) { const a = pointAt(g, fx, v / 200), b = pointAt(other, fx, v / tall); check(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9, `a view ${tall} tall, turned ${r}: the page lies where it did`); }
}
// An upright line by the slanted edge of the view goes as far as it has room, and no box round it says otherwise.
{ const g = turned(ways.whole, 45), [x, y] = pointAt(g, 0.86, 0.5), [ux, uy] = turnedBy(0, 45, -45), xy = [x - ux, y - uy, x + ux, y + uy], [dx, dy] = turnedBy(60, 0, -45), t = heldOn(g, [{ xy }], { dx, dy, k: 1, deg: 0, cx: 0, cy: 0 }); check(near([t.dx, t.dy], [dx, dy]), `a slanted line near the edge is free to move (${t.dx}, ${t.dy})`); }
// Level with the view and back; and the printed page lies in a level box where its points do.
for (const r of [0, 1, -7.25, 45, 90, 180, 270, 86, 225]) for (const [x, y] of [[0, 0], [12.5, 700], [612, 3]]) {
  const g = { r }, [u, v] = levelled(g, [x, y]), back = levelled(g, [u, v], true), [a, b, c, d, e, f] = levelTurn(g, 1990, 2010, 3);
  check(near(back, [x, y]) && u > 0 && v > 0 && near([a * x * 3 + c * y * 3 + e, b * x * 3 + d * y * 3 + f], [(u - 1990) * 3, (v - 2010) * 3]), `level at ${r} and back`);
}
// A level box with a corner past the paper's edge: that side comes in, the other three stay.
for (const r of [12, -12, 3, 45, -45]) for (const at of [[60, 5, 500, 90], [5, 200, 90, 640], [300, 300, 400, 400]]) {
  const g = { r }, box = levelled(g, [at[0], at[1]]).concat(levelled(g, [at[2], at[3]])), [x0, y0, x1, y1] = [Math.min(box[0], box[2]), Math.min(box[1], box[3]), Math.max(box[0], box[2]), Math.max(box[1], box[3])];
  const now = onSheet(g, [x0, y0, x1, y1]), back = levelled(g, [now[0], now[1], now[2], now[1], now[2], now[3], now[0], now[3]], true);
  check(back.every(v => v > -1e-6) && now[2] === x1 && now[3] === y1 && (at[0] !== 300 || near(now, [x0, y0, x1, y1])), `a level box at ${r} keeps to the paper by its own side (${now.map(v => v - 2000)})`);
}
// ...and on a page on its side (#reader-rearrange), by whichever sides are the paper's there. One well inside is left alone.
for (const [r, q] of [[90, 90], [180, 180], [270, 270], [102, 90], [168, 180], [315, 270], [135, 90], [135, 180], [45, 90]]) for (const at of [[60, -5, 500, 90], [-5, 200, 90, 640], [300, 300, 400, 400]]) {
  const g = { r, q }, box = levelled(g, [at[0], at[1], at[2], at[3]]), was = [Math.min(box[0], box[2]), Math.min(box[1], box[3]), Math.max(box[0], box[2]), Math.max(box[1], box[3])];
  const now = onSheet(g, was), back = levelled(g, [now[0], now[1], now[2], now[1], now[2], now[3], now[0], now[3]], true), stays = now.filter((v, i) => Math.abs(v - was[i]) < 1e-6).length;
  check(back.every(v => v > -1e-6) && stays >= 2 && (at[0] !== 300 || stays === 4), `a level box at ${r} keeps to the paper (${now.map(v => v - 2000)})`);
}
// Which way up a page stands is said, never worked out from its turn: 90 and 45 more is 180 and 45 less, and 90 and 45 less is 45.
{ const c = (r: number, q: number) => quarterCut({ x: 0, y: 0, width: 612, height: 792, r }, q), got = [c(45, 90), c(-45, 180), c(-45, 90), c(45, 270), c(0, 90)];
  check(got[0].r === got[1].r && got.map(g => g.q).join() === '90,180,90,270,90', `a page straightened as far as it goes still stands the way it was turned (${got.map(g => `${g.r}@${g.q}`)})`); }
// A hairpin's two arms: as far as the paper goes, and no farther (#reader-straighten).
for (const r of [3, -3, 30, -45, 180]) {
  const g = { r }, [x, y] = levelled(g, [300, 30]), room = roomAt(g, x, y), ends = levelled(g, [x, y - room, x, y + room], true);
  check(near([Math.min(...ends)], [0]) && Math.abs(r) + room > 30, `a hairpin at ${r} has the same room both ways (${room})`);
}
check(roomAt({ r: 0 }, 2300, 2030) === 30, 'on a level page, the room above it');
const whole = turned(ways.whole, 45);
check(offPaper(whole, ...pointAt(whole, 0.01, 0.01)) && !offPaper(whole, 306, 396) && !offPaper(ways.cut, -5, -5), 'the corner a turn leaves empty is no paper; with no turn there is none');

const flat = boxStyle(ways.right, box(112, 140, 212, 340), 4), spun = boxStyle(turned(ways.right, 45), box(112, 140, 212, 340), 4);
check(near([flat.left, flat.top, flat.width, flat.height].map(parseFloat), [(0.48 + 0.3 * 0.52) * 100, (200 / 700) * 100, (108 / 500) * 52, (208 / 700) * 100]) && !('transform' in flat), 'a box lies on its marks');
const upright = viewBox(ways.right, box(112, 140, 212, 340), 4), round = viewBox(turned(ways.whole, 45), box(256, 346, 356, 446));
check(near([upright.l, upright.t, upright.r, upright.b], [0.48 + (96 / 500) * 0.52, 96 / 700, 0.48 + (204 / 500) * 0.52, 304 / 700]) && near([round.l * 612, round.r * 612, round.t * 792, round.b * 792], [306 - 50 * Math.SQRT2, 306 + 50 * Math.SQRT2, 396 - 50 * Math.SQRT2, 396 + 50 * Math.SQRT2]), 'the upright box round marks, turned or not');
check(spun.width === flat.width && spun.transform === 'translate(-50%, -50%) rotate(45deg)', 'a box turns with the page and keeps its size');

// Crop mode's two fingers: what was under them still is, unless the edge of the page says no.
const of = (c: Cut, [fx, fy]: readonly number[]) => pointAt({ size: { width: c.w * paper.width, height: c.h * paper.height }, y0: 0, y1: 1, ox: c.x * paper.width, oy: c.y * paper.height, r: c.r }, fx, fy);
let slipped = 0, past = 0, bent = 0;
for (let i = 0; i < 4000; i++) {
  const w = 0.25 + some(0, 1) * 0.75, h = 0.25 + some(0, 1) * 0.75, c: Cut = { x: some(0, 1) * (1 - w), y: some(0, 1) * (1 - h), w, h, ...(i % 2 ? { r: some(-45, 45) } : {}) };
  const a = [some(0, 1), some(0, 1)] as const, b = [some(0, 1), some(0, 1)] as const, n = recut(c, paper, a, b, 0.3 + some(0, 1) * 3);
  if (n.x < 0 || n.y < 0 || n.x + n.w > 1 + 1e-9 || n.y + n.h > 1 + 1e-9 || Math.min(n.w, n.h) < 0.2 - 1e-9) past++;
  if (Math.abs(n.w / n.h - w / h) > 1e-9) bent++;
  if (n.x > 1e-9 && n.y > 1e-9 && n.x + n.w < 1 - 1e-9 && n.y + n.h < 1 - 1e-9 && !near(of(n, b), of(c, a), 1e-6)) slipped++;
}
check(!slipped && !past && !bent, `two fingers keep hold of the music, on the page, in a frame of one shape (${slipped} slipped, ${past} off the page, ${bent} bent)`);
const small = { x: 0.4, y: 0.4, w: 0.08, h: 0.1 };
check(near(Object.values(recut(small, paper, [0.5, 0.5], [0.5, 0.5], 9)), Object.values(small)) && near(Object.values(recut(small, paper, [0.5, 0.5], [0.5, 0.5], 0.5)), [0.36, 0.35, 0.16, 0.2]), 'a crop from before, smaller than that, grows no smaller and can be let out');

if (failures) { console.error(`pagePoints.selfcheck: ${failures} failed`); process.exit(1); }
console.log('pagePoints.selfcheck: ok');
