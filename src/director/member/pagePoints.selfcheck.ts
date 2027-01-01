/**
 * Where a touch lands on the page and where a mark shows (#reader-crop): there and back is the same point, turned or not,
 * and the page, the marks and the touch all turn the same way. Run:
 *   node --experimental-strip-types src/director/member/pagePoints.selfcheck.ts
 */
import { boxStyle, heldMove, heldPt, offPaper, pointAt, recut, shows, toPagePoints, turnOf, viewAt, type Cut, type Laid } from './pagePoints.ts';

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
const whole = turned(ways.whole, 45);
check(offPaper(whole, ...pointAt(whole, 0.01, 0.01)) && !offPaper(whole, 306, 396) && !offPaper(ways.cut, -5, -5), 'the corner a turn leaves empty is no paper; with no turn there is none');

const flat = boxStyle(ways.right, box(112, 140, 212, 340), 4), spun = boxStyle(turned(ways.right, 45), box(112, 140, 212, 340), 4);
check(near([flat.left, flat.top, flat.width, flat.height].map(parseFloat), [(0.48 + 0.3 * 0.52) * 100, (200 / 700) * 100, (108 / 500) * 52, (208 / 700) * 100]) && !('transform' in flat), 'a box lies on its marks');
check(spun.width === flat.width && spun.transform === 'translate(-50%, -50%) rotate(45deg)', 'a box turns with the page and keeps its size');

// Crop mode's two fingers: what was under them still is, unless the edge of the page says no.
const of = (c: Cut, [fx, fy]: readonly number[]) => [c.x + fx * c.w, c.y + fy * c.h];
let slipped = 0, past = 0, bent = 0;
for (let i = 0; i < 4000; i++) {
  const w = 0.25 + some(0, 1) * 0.75, h = 0.25 + some(0, 1) * 0.75, c: Cut = { x: some(0, 1) * (1 - w), y: some(0, 1) * (1 - h), w, h };
  const a = [some(0, 1), some(0, 1)] as const, b = [some(0, 1), some(0, 1)] as const, n = recut(c, paper, a, b, 0.3 + some(0, 1) * 3);
  if (n.x < 0 || n.y < 0 || n.x + n.w > 1 + 1e-9 || n.y + n.h > 1 + 1e-9 || Math.min(n.w, n.h) < 0.2 - 1e-9) past++;
  if (Math.abs(n.w / n.h - w / h) > 1e-9) bent++;
  if (n.x > 1e-9 && n.y > 1e-9 && n.x + n.w < 1 - 1e-9 && n.y + n.h < 1 - 1e-9 && !near(of(n, b), of(c, a), 1e-9)) slipped++;
}
check(!slipped && !past && !bent, `two fingers keep hold of the music, on the page, in a frame of one shape (${slipped} slipped, ${past} off the page, ${bent} bent)`);
const small = { x: 0.4, y: 0.4, w: 0.08, h: 0.1 };
check(near(Object.values(recut(small, paper, [0.5, 0.5], [0.5, 0.5], 9)), Object.values(small)) && near(Object.values(recut(small, paper, [0.5, 0.5], [0.5, 0.5], 0.5)), [0.36, 0.35, 0.16, 0.2]), 'a crop from before, smaller than that, grows no smaller and can be let out');

if (failures) { console.error(`pagePoints.selfcheck: ${failures} failed`); process.exit(1); }
console.log('pagePoints.selfcheck: ok');
