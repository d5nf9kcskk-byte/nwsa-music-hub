/**
 * The shapes (#reader-shapes): how the 13 are drawn, that a kept mark is known for what it is (or left alone), and what the
 * handles and Size do. Run: node --experimental-strip-types src/director/member/shapes.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { decodePts, encodePts, isStroke, makeStroke, markBox, moved, shapePts, type ShapeKind, type Stroke } from './markings.ts';
import { SHAPE_LIST, findShape, gripsOf, isShapeId, nearest, newShape, placedAt, pullEnd, pullSide, resized, scaled, shapeLine, type Found, type Grip, type ShapeId } from './shapes.ts';

let failures = 0;
const check = (ok: boolean, what: string) => { if (!ok) { failures++; console.error(`FAIL: ${what}`); } };
// The same drags every run.
let seed = 7;
const rnd = (lo: number, hi: number) => { seed = (seed * 16807) % 2147483647; return lo + (seed / 2147483647) * (hi - lo); };
const make = (id: ShapeId, x0 = 100, y0 = 200, x1 = 160, y1 = 220, w = 1.4) => newShape(id, 'k', x0, y0, x1, y1, 5, w)!;
const ends = (f: Found | null) => (f && 'ends' in f ? f : null), box = (f: Found | null) => (f && 'box' in f ? f : null);
const near = (a: readonly number[], b: readonly number[], tol = 0.11) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const ys = (p: number[]) => p.filter((_, i) => i % 2);

check(SHAPE_LIST.map(d => d.id).join() === 'slur,slurd,tuplet,tupletu,cresc,dim,line,arrow,staff,rect,rectf,oval,ovalf', 'thirteen shapes, in Newzik\'s order');
// As players drew them before the 13 (Dec 2026): the same field for field, so what is on their pages is still known.
const OLD: ShapeKind[] = ['line', 'arrow', 'cresc', 'dim', 'slur', 'rect', 'oval', 'rectf', 'ovalf', 'staff', 'tuplet'];
const oldShape = (k: ShapeKind, x0: number, y0: number, x1: number, y1: number, w: number): Stroke => ({ tool: 'pen', color: 'k', w, pts: encodePts(shapePts(k, x0, y0, x1, y1, w)), t: 5,
  ...(k === 'slur' ? {} : { k: 1 as const }), ...(k === 'rectf' || k === 'ovalf' ? { f: 1 as const } : {}) });
check(OLD.every(isShapeId) && !isShapeId('constructor') && !isShapeId(null), 'the shape a device kept last is still one; nothing else is');

// ── Drawing ──
for (const [x0, x1] of [[100, 160], [160, 100]]) {
  const y = (id: ShapeId) => ys(shapeLine(id, x0, 200, x1, 200, 1.4)), way = x0 < x1 ? 'left to right' : 'right to left';
  check(Math.min(...y('slur')) < 195 && Math.max(...y('slur')) <= 200 && Math.max(...y('slurd')) > 205 && Math.min(...y('slurd')) >= 200, `slur up is up and slur down is down, drawn ${way}`);
  check(Math.max(...y('tuplet')) === 206 && Math.min(...y('tuplet')) === 200 && Math.min(...y('tupletu')) === 194 && Math.max(...y('tupletu')) === 200, `a bracket's hooks go down or up as chosen, drawn ${way}`);
  check(near(shapeLine('cresc', x0, 200, x1, 212, 1), [160, 188, 100, 200, 160, 212]) && near(shapeLine('dim', x0, 200, x1, 188, 1), [100, 188, 160, 200, 100, 212]),
    `a hairpin is level, opens as far as the finger went up or down, and grows (or fades) to the right, drawn ${way}`);
  check(near(ys(shapeLine('cresc', x0, 200, x1, 200, 1)), [197, 200, 203]), 'a level drag still opens: never a flat line');
}
{
  const top = shapeLine('cresc', 100, 20, 200, 60, 1), edge = shapeLine('dim', 100, 1, 200, 40, 1);
  check(near(ys(top), [0, 20, 40]) && near(ys(edge), [0, 3, 6]), 'at the top of the page a hairpin is still level: it opens no farther than the room above it');
  check((['slur', 'slurd', 'tuplet', 'tupletu'] as const).every(id => [200, 60].every(y1 => findShape(make(id, 100, 100, 100, y1))?.id === id)), 'one drawn straight up or down is known for what was picked');
}
check(SHAPE_LIST.every(d => newShape(d.id, 'k', 100, 200, 101, 200.5, 5) === null), 'a drag under two points is no shape');
{
  // The head is solid: no spot inside it is farther from the line than half the line's width, at every width.
  const far = (p: number[], x: number, y: number) => {
    let d = Infinity;
    for (let i = 2; i < p.length; i += 2) {
      const dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - p[i - 2]) * dx + (y - p[i - 1]) * dy) / l)) : 0;
      d = Math.min(d, Math.hypot(x - p[i - 2] - t * dx, y - p[i - 1] - t * dy));
    }
    return d;
  };
  let hole = 0;
  for (let w = 0.4; w <= 8.01; w += 0.1) for (const [x1, y1] of [[180, 200], [130, 260], [104, 203]]) {
    const s = make('arrow', 100, 200, x1, y1, w), p = decodePts(s.pts);
    for (let i = 0; i <= 12; i++) for (let j = 0; i + j <= 12; j++) {
      const [a, b] = [i / 12, j / 12], c = 1 - a - b;
      hole = Math.max(hole, far(p, a * p[2] + b * p[4] + c * p[6], a * p[3] + b * p[5] + c * p[7]) - s.w / 2);
    }
  }
  check(hole <= 0.02, `an arrow's head has no hole in it at any width (${hole.toFixed(3)} pt)`);
  let torn = 0, lost = 0;
  for (const w of [0.4, 1.4, 4, 6, 8]) for (const k of [0.3, 1.5, 2, 3, 5]) {
    const s = make('arrow', 100, 200, 180, 230, w), big = { ...s, ...scaled(s, k, 100, 200) } as Stroke, p = decodePts(big.pts), f = findShape(big);
    if (f?.id !== 'arrow' || !('ends' in f) || !near(f.ends, [100, 200, 100 + 80 * k, 200 + 30 * k], 0.2)) lost++;
    for (let i = 0; i <= 12; i++) for (let j = 0; i + j <= 12; j++) {
      const [a, b] = [i / 12, j / 12], c = 1 - a - b;
      torn = Math.max(torn, far(p, a * p[2] + b * p[4] + c * p[6], a * p[3] + b * p[5] + c * p[7]) - big.w / 2);
    }
  }
  check(torn <= 0.02 && !lost, `nor once Select made it larger or smaller, and it is still an arrow (${torn.toFixed(3)} pt, ${lost} lost)`);
  check(decodePts(make('arrow', 100, 200, 180, 200, 0.4).pts).length < 80, 'and it stays a small mark');
}
{
  const s = newShape('rectf', '#d11a2a', 100, 200, 160, 240, 5, 2, 0.4)!;
  check(isStroke(s) && s.tool === 'pen' && s.color === 'r' && s.k === 1 && s.f === 1 && s.a === 0.4 && s.w === 2 && make('slur').k === undefined && make('slurd').k === undefined && !('a' in make('line')),
    'a shape is kept as a pen line with the fields a mark already has, and no other');
}

// ── What a kept mark is ──
{
  const missed = new Set<string>(), wrong = new Set<string>();
  for (let i = 0; i < 6000; i++) {
    const d = SHAPE_LIST[i % 13], x0 = rnd(60, 500), y0 = rnd(60, 700), s = newShape(d.id, 'k', x0, y0, x0 + rnd(-200, 200), y0 + rnd(-55, 90), 5, rnd(0.4, 8));
    if (!s || markBox(s).x0 < 0 || markBox(s).y0 < 0) continue;
    const f = findShape(s), b = markBox(s);
    if (!f) { if (Math.hypot(b.x1 - b.x0, b.y1 - b.y0) - s.w > 14) missed.add(d.id); } else if (f.id !== d.id) wrong.add(`${d.id} as ${f.id}`);
  }
  check(!missed.size, `each shape is known again wherever and however large it was drawn (missed: ${[...missed]})`);
  check(!wrong.size, `and never as another (${[...wrong]})`);
}
{
  const old = (k: ShapeKind, x0 = 100, y0 = 200, x1 = 170, y1 = 200) => findShape(oldShape(k, x0, y0, x1, y1, 1.4));
  check(OLD.every(k => old(k, 100, 200, 170, k === 'cresc' || k === 'dim' ? 200 : 230)?.id === k), 'every shape a player drew before is known');
  check(old('slur', 170, 200, 100, 200)?.id === 'slurd' && old('tuplet', 170, 200, 100, 200)?.id === 'tupletu' && old('cresc', 170, 200, 100, 200)?.id === 'dim', 'one drawn right to left is what it looks like');
  check(old('cresc', 100, 200, 170, 230) === null, 'a slanted hairpin from before keeps the older handle');
}
{
  const hand = makeStroke('pen', 'k', Array.from({ length: 80 }, (_, i) => [100 + i, 200 + 6 * Math.sin(i / 9)]).flat(), 5);
  const tilted: Stroke = { ...make('rect'), pts: encodePts([100, 200, 160, 210, 156, 240, 96, 230, 100, 200]) };
  const grown = { ...make('arrow', 100, 200, 160, 200, 1), ...moved(make('arrow', 100, 200, 160, 200, 1), 0, 0, 2.5, 130, 200) } as Stroke;
  check(findShape(hand) === null && findShape(tilted) === null && findShape(grown) === null && findShape({ ...hand, k: 1 }) === null, 'handwriting, a slanted box and an arrow scaled out of its shape are not guessed at');
  check(findShape(makeStroke('pen', 'k', [100, 200, 100, 200], 5)) === null && findShape(makeStroke('hi', 'k', [100, 200, 180, 204], 5))?.id === 'line' && findShape({ ...make('line'), tool: 'wo' }) === null,
    'a dot is no line; a highlighter line held straight is; white-out is not a shape');
}

// ── Ends ──
for (const { id } of SHAPE_LIST) {
  const s = make(id), f = ends(findShape(s));
  if (!f) continue;
  for (const end of [0, 1] as const) {
    // Past the other end too: the shape stays the one it is.
    for (const [x, y] of [[230, 260], [20, 150]]) {
      const to = pullEnd(s, f, end, x, y), g = to && ends(findShape({ ...s, ...to }));
      const stays = end ? [f.ends[0], f.ends[1]] : [f.ends[2], f.ends[3]], has = (p: number[]) => !!g && (near(g.ends.slice(0, 2), p) || near(g.ends.slice(2), p));
      check(g?.id === id && has(stays) && has([x, y]), `${id}: an end is pulled to where the finger is, the other stays, and it is still that shape`);
    }
  }
  check(pullEnd(s, f, 1, f.ends[0] + 1, f.ends[1]) === null, `${id}: ends brought together make no shape (the last one stays)`);
}
{
  const s = oldShape('arrow', 100, 200, 160, 200, 1.4), f = ends(findShape(s))!, to = pullEnd(s, f, 1, 200, 240)!;
  check(f.open === true && near(decodePts(to.pts), shapePts('arrow', 100, 200, 200, 240, 1.4)), 'an arrow from before keeps its open head when an end is pulled');
}

// ── Sides ──
for (const id of ['staff', 'rect', 'rectf', 'oval', 'ovalf', 'cresc', 'dim'] as const) {
  const s = make(id, 100, 200, 180, 240), f = box(findShape(s));
  check(!!f, `${id}: held by its sides`);
  if (!f) continue;
  for (const g of gripsOf(400, 400)) {
    const { x0, y0, x1, y1 } = f.box, to = pullSide(f, g, g[0] < 0 ? x0 - 20 : x1 + 20, g[1] < 0 ? y0 - 12 : y1 + 12), now = box(findShape({ ...s, pts: to.pts }));
    const want = [g[0] < 0 ? x0 - 20 : x0, g[1] < 0 ? y0 - 12 : y0, g[0] > 0 ? x1 + 20 : x1, g[1] > 0 ? y1 + 12 : y1];
    check(!('w' in to) && now?.id === id && near([now.box.x0, now.box.y0, now.box.x1, now.box.y1], want), `${id}: handle ${g} moves its own side and no other, and leaves the line's thickness`);
    const back = pullSide(f, g, g[0] < 0 ? 900 : 1, g[1] < 0 ? 900 : 1).box;
    check(back.x1 - back.x0 >= 2 && back.y1 - back.y0 >= 2 && (g[0] >= 0 || back.x1 === x1) && (g[0] <= 0 || back.x0 === x0), `${id}: handle ${g} never turns it over`);
    // Off the page, and hard against the other side from any start: still that shape, and never empty.
    let bad = 0;
    for (let i = 0; i < 400; i++) {
      const x = rnd(20, 90), y = rnd(20, 90), m = make(id, x, y, x + rnd(8, 80), y + rnd(8, 40)), h = box(findShape(m));
      if (!h) continue;
      for (const [px, py] of [[-20, -20], [g[0] < 0 ? 900 : -9, g[1] < 0 ? 900 : -9]]) {
        const pulled = { ...m, pts: pullSide(h, g, px, py).pts };
        if (!isStroke(pulled) || findShape(pulled)?.id !== id) bad++;
      }
    }
    check(!bad, `${id}: handle ${g} pulled past the page's edge or the other side leaves a whole ${id} (${bad})`);
  }
}

// ── Size ──
{
  const s = make('arrow', 100, 200, 200, 200, 1), big = { ...s, ...resized(s, 6) }, f = ends(findShape(big));
  check(big.w === 6 && f?.id === 'arrow' && near(f.ends, [100, 200, 200, 200]) && markBox(big).y1 - markBox(big).y0 > 2 * (markBox(s).y1 - markBox(s).y0), 'an arrow\'s head grows with its line');
  check(Object.keys(resized(make('staff'), 3)).join() === 'w' && resized(make('line'), 99).w === 10, 'anything else only gets thicker, inside the range');
}

// ── Handles on screen ──
{
  {
    // Thinner than the least, at the page's very top or left: pulled there, it stays on the page.
    const f0 = { id: 'rect' as const, box: { x0: 0, y0: 0, x1: 2, y1: 2 } }, b0 = pullSide(f0, [-1, -1], -50, -50).box;
    check(b0.x0 === 0 && b0.y0 === 0 && b0.x1 === 3 && b0.y1 === 3, 'a thin shape at the page\'s edge is pushed out, never off the page');
  }
  {
    // Kept points stop at 0, so a shape pulled against the page's top or left is still known.
    const kept = (k: ShapeId, ...xy: [number, number, number, number]) => { const s = newShape(k, 'k', 100, 100, 200, 100, 1)!; return findShape({ ...s, pts: pullEnd(s, findShape(s) as Extract<Found, { ends: unknown }>, 1, xy[2], xy[3])!.pts })?.id; };
    check(kept('slur', 0, 0, 230, 0) === 'slur' && kept('arrow', 0, 0, 1, 150) === 'arrow' && (() => { const s = newShape('slur', 'k', 100, 12, 230, 12, 1)!; return findShape({ ...s, pts: pullEnd(s, { id: 'slur', ends: [100, 20, 220, 20] }, 1, 230, 12)!.pts })?.id === 'slur'; })(), 'a shape against the page\'s top or left keeps its handles');
  }
  const say = (w: number, h: number) => gripsOf(w, h).map(g => g.join(':')).join(' ');
  check(gripsOf(200, 200).length === 8 && gripsOf(40, 40).length === 4 && gripsOf(10, 10).length === 0 && say(200, 12) === '1:0 0:1 -1:0' && say(12, 200) === '0:-1 1:0 0:1', 'eight handles where there is room, fewer on a small shape, none on a tiny one');
  let close = Infinity;
  for (let w = 24; w < 120; w += 3) for (let h = 6; h < 120; h += 3) {
    const at = gripsOf(w, h).map(([x, y]: Grip) => [((x + 1) / 2) * w, ((y + 1) / 2) * h] as const);
    at.forEach((a, i) => at.slice(i + 1).forEach(b => { close = Math.min(close, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
  }
  check(close >= 23.9, `no two handles lie on each other (${close.toFixed(1)} px)`);
  check(nearest([[0, 0], [30, 0]], 16, 3) === 1 && nearest([[0, 0], [30, 0]], 14, 3) === 0 && nearest([[0, 0]], 30, 0) === -1 && nearest([], 0, 0) === -1, 'a touch takes the nearest handle in reach, or none');
}

// ── Where the magnifier looks ──
for (const id of ['cresc', 'dim'] as const) for (const x of [300, 100]) for (const y of [240, 160]) {
  const xy = decodePts(newShape(id, 'k', 200, 200, x, y, 0, 1, 1)!.pts), [px, py] = placedAt(id, xy, x, y), tip = (id === 'cresc') === (x < 200);
  check(Math.abs(px - x) < 0.2 && Math.abs(py - (tip ? 200 : y)) < 0.2, `${id} dragged to ${x}, ${y}: the magnifier is on its ${tip ? 'tip' : 'open end'} (${px}, ${py})`);
}
check(placedAt('line', [0, 0, 5, 5], 5, 5).join() === '5,5', 'any other shape: under the finger');

// ── The card ──
{
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8'), card = read('./ShapesCard.tsx'), css = read('./shapesCard.css').replace(/\/\*[\s\S]*?\*\//g, '');
  check(/aria-pressed=\{id === d\.id\} aria-label=\{d\.word\} title=\{d\.word\}/.test(card), 'each drawing on the card has its name');
  check(/onChange=\{e => onLook\(read\(Number\(e\.target\.value\)\), false\)\}[^<]*?onPointerUp=\{e => \{ const el = e\.currentTarget; window\.setTimeout\(\(\) => \{ onLook\(\{\}, true\); giveBack\(el\); \}\); \}\}\s*ref=\{el => \{ if \(el\) el\.onchange = \(\) => \{ onLook\(read\(Number\(el\.value\)\), true\); giveBack\(el\); \}; \}\}/.test(card), 'a slider says each move live, and once that it was let go');
  check((card.match(/giveBack\(/g) ?? []).length === 4, 'drawings, dots and sliders hand the keyboard back to the reader after a touch, for the pedal');
  check(/<input type="color"[^<]*?if \(isColor\(c\)\) onLook\(\{ c \}, true\); \}; \}\} \/>/.test(card) && !/color-swatch/.test(css), 'the colour picker opens on an iPad, and stays open from one colour to the next');
  check(!/transition|animation|@keyframes/.test(css), 'no motion of its own: a card grows by readerMotion.css');
}

if (failures) { console.error(`\nshapes.selfcheck: ${failures} FAILED`); process.exit(1); }
console.log('shapes.selfcheck: all checks passed');
