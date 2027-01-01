/**
 * The 13 shapes (#reader-shapes, AISO): how each is drawn, what shape a kept mark is, and what its handles do.
 *
 * A shape is a plain pen line and is kept as one: no field says which shape it is. `findShape` tells by making the shape
 * again from the mark's own ends (or box) and comparing. Anything that does not come out the same (handwriting, a shape
 * scaled or slanted by the older handle) is null and keeps that handle: never a guess.
 *
 * `shapePts` in markings.ts stays as it is: it is how the marks already on players' pages were drawn. Two shapes are drawn
 * differently now: a hairpin is level and opens as far as the finger goes up or down, and an arrow's head is solid.
 *
 * Imports markings.ts alone (with its .ts, so shapes.selfcheck.ts runs in plain Node). Nothing runs at import.
 */
import { clampWidth, decodePts, encodePts, keptAlpha, keptColor, moved, sameLine, shapePts, turned, WIDTH, type Box, type Color, type Stroke } from './markings.ts';

export type ShapeId = 'slur' | 'slurd' | 'tuplet' | 'tupletu' | 'cresc' | 'dim' | 'line' | 'arrow' | 'staff' | 'rect' | 'rectf' | 'oval' | 'ovalf';
/** In Newzik's order, two to a row. An id a device already keeps as the last shape used keeps its meaning. */
export const SHAPE_LIST: readonly { id: ShapeId; word: string }[] = [
  { id: 'slur', word: 'Slur up' }, { id: 'slurd', word: 'Slur down' },
  { id: 'tuplet', word: 'Bracket, hooks down' }, { id: 'tupletu', word: 'Bracket, hooks up' },
  { id: 'cresc', word: 'Crescendo' }, { id: 'dim', word: 'Diminuendo' },
  { id: 'line', word: 'Line' }, { id: 'arrow', word: 'Arrow' },
  { id: 'staff', word: 'Staff' }, { id: 'rect', word: 'Box' },
  { id: 'rectf', word: 'Filled box' }, { id: 'oval', word: 'Circle' },
  { id: 'ovalf', word: 'Filled circle' },
];
export const isShapeId = (v: unknown): v is ShapeId => SHAPE_LIST.some(d => d.id === v);

/** A hairpin opens at least this much each side of its middle, so a level drag is never a flat line. */
const MIN_OPEN = 3;
/** The shortest drag that is a shape, in PDF points, and the least a side is pulled to: a little more, so rounding to tenths
 *  can never take a pulled shape under the first. */
const MIN_SIDE = 2, LEAST_SIDE = 3;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** An arrow with a solid head: the shaft, then the head's edge, then smaller triangles inside it until nothing shows
 *  through. One line, so a see-through arrow is no darker anywhere, and print and the shared layers need nothing new. */
function arrowPts(x0: number, y0: number, x1: number, y1: number, w: number): number[] {
  const open = shapePts('arrow', x0, y0, x1, y1, w);
  if (!open.length) return open;
  const [, , tx, ty, ax, ay, , , bx, by] = open, a = Math.hypot(bx - ax, by - ay), b = Math.hypot(tx - ax, ty - ay), c = Math.hypot(tx - bx, ty - by), sum = a + b + c;
  const ix = (a * tx + b * bx + c * ax) / sum, iy = (a * ty + b * by + c * ay) / sum;
  // Counted from the width alone (a head is never longer than this one), so the same arrow made again has the same points.
  const inner = 0.28 * Math.max(6, w * 4), n = Math.ceil(inner / (w * 0.6)), out = [x0, y0];
  for (let i = 0; i < n; i++) for (const [x, y] of [[tx, ty], [ax, ay], [bx, by], [tx, ty]]) out.push(ix + (x - ix) * (1 - i / n), iy + (y - iy) * (1 - i / n));
  return out.map(r1);
}

/** Whether a line runs left to right, in the tenths it is kept in; one straight up and down has no up, so down the page counts. */
const rightward = (x0: number, y0: number, x1: number, y1: number) => r1(x0) < r1(x1) || (r1(x0) === r1(x1) && y0 <= y1);

/** The points of a shape dragged from (x0, y0) to (x1, y1), in PDF points; empty when the drag is too short to be one.
 *  Up is up and a crescendo grows to the right whichever way the hand went. */
export function shapeLine(id: ShapeId, x0: number, y0: number, x1: number, y1: number, w: number): number[] {
  if (id === 'arrow') return arrowPts(x0, y0, x1, y1, w);
  if (id === 'cresc' || id === 'dim') {
    if (Math.abs(x1 - x0) < MIN_SIDE) return [];
    // Level at the page's top too: no point is kept above it, so it opens no farther than the room there.
    const mid = Math.max(y0, MIN_OPEN), o = Math.min(Math.max(Math.abs(y1 - y0), MIN_OPEN), mid), lx = Math.min(x0, x1), hx = Math.max(x0, x1), [tip, end] = id === 'cresc' ? [lx, hx] : [hx, lx];
    return [end, mid - o, tip, mid, end, mid + o].map(r1);
  }
  if (id === 'slur' || id === 'slurd' || id === 'tuplet' || id === 'tupletu') {
    // shapePts bows (and hooks) by the way it is drawn: left to right for up (and hooks down), right to left for the other.
    const kind = id === 'slurd' ? 'slur' : id === 'tupletu' ? 'tuplet' : id, back = (id === kind) !== rightward(x0, y0, x1, y1);
    return back ? shapePts(kind, x1, y1, x0, y0, w) : shapePts(kind, x0, y0, x1, y1, w);
  }
  return shapePts(id, x0, y0, x1, y1, w);
}

/** Where the end being dragged to (x, y) is on the shape drawn: under the finger, but on a hairpin, whose middle stays where
 *  the drag began, its tip or the nearer of its two open ends. */
export const placedAt = (id: ShapeId, xy: readonly number[], x: number, y: number): [number, number] => {
  if (id !== 'cresc' && id !== 'dim') return [x, y];
  const off = (i: number) => Math.abs(xy[i] - x) * 1000 + Math.abs(xy[i + 1] - y), i = [0, 2, 4].reduce((a, b) => (off(b) < off(a) ? b : a));
  return [xy[i], xy[i + 1]];
};
/** A shape, ready to keep; null when the drag was too short. */
export function newShape(id: ShapeId, color: Color, x0: number, y0: number, x1: number, y1: number, t: number, w?: number, a?: number): Stroke | null {
  const width = clampWidth('pen', w ?? WIDTH.pen), pts = shapeLine(id, x0, y0, x1, y1, width), alpha = keptAlpha('pen', a);
  if (!pts.length) return null;
  return { tool: 'pen', color: keptColor('pen', color), w: width, pts: encodePts(pts), t, ...(id === 'slur' || id === 'slurd' ? {} : { k: 1 as const }),
    ...(id === 'rectf' || id === 'ovalf' ? { f: 1 as const } : {}), ...(alpha === undefined ? {} : { a: alpha }) };
}

/** What a kept mark is. `ends`: a shape held by its two ends, [x0, y0, x1, y1] (`open`: an arrow from before, whose head is
 *  two strokes and stays so). `box`: one held by its sides. */
export type Found = { id: ShapeId; ends: [number, number, number, number]; open?: true } | { id: ShapeId; box: Box };
/** Points are kept in tenths, and so are the ends a shape is made again from: this much apart is the same line. */
const SAME = 0.25;

export function findShape(s: Stroke): Found | null {
  if (s.tool !== 'pen' && s.tool !== 'hi') return null;
  const p = decodePts(s.pts), n = p.length, is = (pts: number[]) => pts.length > 0 && sameLine(p, pts.map(v => Math.max(0, v)), SAME); // kept points stop at the page's top and left
  const ends = (i: number, j: number): [number, number, number, number] => [p[i], p[i + 1], p[j], p[j + 1]];
  if (s.f) {
    const b = boxFrom(p);
    return is(fromBox('rect', b)) ? { id: 'rectf', box: b } : is(fromBox('oval', b)) ? { id: 'ovalf', box: b } : null;
  }
  // A straight line, by Shapes or held still to straighten.
  if (n === 4) return is(shapePts('line', p[0], p[1], p[2], p[3], s.w)) ? { id: 'line', ends: ends(0, 2) } : null;
  if (!s.k) {
    const e = ends(0, n - 2);
    return is(shapePts('slur', ...e, s.w)) ? { id: rightward(...e) ? 'slur' : 'slurd', ends: e } : null;
  }
  if (n === 8) {
    const e = ends(2, 4);
    return is(shapePts('tuplet', ...e, s.w)) ? { id: rightward(...e) ? 'tuplet' : 'tupletu', ends: e } : null;
  }
  const b = boxFrom(p);
  if (n === 6) {
    // Level hairpins alone, whichever side was drawn first; a slanted one from before keeps the older handle.
    const id = p[0] > p[2] ? 'cresc' : 'dim', q = fromBox(id, b);
    return is(q) || is([q[4], q[5], q[2], q[3], q[0], q[1]]) ? { id, box: b } : null;
  }
  for (const id of ['rect', 'staff', 'oval'] as const) if (is(fromBox(id, b))) return { id, box: b };
  const e = ends(0, 2);
  return is(shapePts('arrow', ...e, s.w)) ? { id: 'arrow', ends: e, open: true } : is(arrowPts(...e, s.w)) ? { id: 'arrow', ends: e } : null;
}
/** The box round the points themselves, without the line's thickness. */
function boxFrom(p: readonly number[]): Box {
  const xs = p.filter((_, i) => !(i % 2)), ys = p.filter((_, i) => i % 2);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
/** A shape held by its sides, filling `b`. */
function fromBox(id: ShapeId, b: Box): number[] {
  // A hairpin's drag runs along its middle, and goes as far up or down as it opens.
  const mid = (b.y0 + b.y1) / 2;
  return id === 'cresc' || id === 'dim' ? shapeLine(id, b.x0, mid, b.x1, b.y1, 1) : shapeLine(id, b.x0, b.y0, b.x1, b.y1, 1);
}

/** One end (0 the first, 1 the last) pulled to (x, y): the other stays, and the shape is made again between them. Null when
 *  they come too close to be a shape. `f` is what the mark was as the drag began, all through it. */
export function pullEnd(s: Stroke, f: Extract<Found, { ends: unknown }>, end: 0 | 1, x: number, y: number): { pts: string } | null {
  const [x0, y0, x1, y1] = end ? [f.ends[0], f.ends[1], x, y] : [x, y, f.ends[2], f.ends[3]];
  const pts = f.open ? shapePts('arrow', x0, y0, x1, y1, s.w) : shapeLine(f.id, x0, y0, x1, y1, s.w);
  return pts.length ? { pts: encodePts(pts) } : null;
}

/** A handle on a box: -1 the left or top side, 1 the right or bottom one, 0 the middle (that direction does not change). */
export type Grip = readonly [-1 | 0 | 1, -1 | 0 | 1];
export const GRIPS: readonly Grip[] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
/** A box's side or corner pulled to (x, y): the opposite one stays, width and height change apart, and the line keeps its
 *  thickness. A side stops short of the opposite one, and at the page's top and left; it never turns the shape over. One
 *  thinner than the least, at that edge, pushes the opposite side out instead of leaving the page. */
export function pullSide(f: Extract<Found, { box: unknown }>, [gx, gy]: Grip, toX: number, toY: number): { pts: string; box: Box } {
  const x = Math.max(0, r1(toX)), y = Math.max(0, r1(toY));
  const b = { ...f.box }, least = f.id === 'staff' || f.id === 'cresc' || f.id === 'dim' ? 2 * MIN_OPEN : LEAST_SIDE;
  if (gx < 0) { b.x0 = Math.max(0, Math.min(x, b.x1 - LEAST_SIDE)); b.x1 = Math.max(b.x1, b.x0 + LEAST_SIDE); }
  if (gx > 0) b.x1 = Math.max(x, b.x0 + LEAST_SIDE);
  if (gy < 0) { b.y0 = Math.max(0, Math.min(y, b.y1 - least)); b.y1 = Math.max(b.y1, b.y0 + least); }
  if (gy > 0) b.y1 = Math.max(y, b.y0 + least);
  return { pts: encodePts(fromBox(f.id, b)), box: b };
}

/** A mark at a new size: its width, and an arrow's head, which grows with the line. */
export function resized(s: Stroke, to: number): { w: number; pts?: string } {
  const w = clampWidth(s.tool, to), f = findShape(s);
  if (f?.id !== 'arrow' || !('ends' in f)) return { w };
  return { w, ...pullEnd({ ...s, w }, f, 1, f.ends[2], f.ends[3]) };
}

/** `moved`, for a mark made larger, smaller or turned (moved by (dx, dy) first): an arrow with a solid head is made again at its new ends and width. Its points
 *  scaled apart would leave bare stripes in the head, since the line stops growing at the pen's widest. */
export function scaled(s: Stroke, k: number, cx: number, cy: number, dx = 0, dy = 0, deg = 0): ReturnType<typeof moved> {
  const m = moved(s, dx, dy, k, cx, cy, deg), f = findShape(s);
  if (f?.id !== 'arrow' || !('ends' in f) || f.open) return m;
  const [ax, ay, bx, by] = f.ends.map((v, i) => (i % 2 ? cy + (v + dy - cy) * k : cx + (v + dx - cx) * k));
  const [x0, y0] = turned(ax, ay, cx, cy, deg), [x1, y1] = turned(bx, by, cx, cy, deg), pts = shapeLine('arrow', x0, y0, x1, y1, m.w);
  return pts.length ? { pts: encodePts(pts), w: m.w } : m;
}

/** The handles a box has room for at `w` by `h` screen pixels: all eight, or fewer on a small one, so two never lie on each
 *  other. None at all: too small, and the mark keeps the one older handle. */
export function gripsOf(w: number, h: number): Grip[] {
  const APART = 24, all = GRIPS;
  if (w < APART && h < APART) return [];
  // Thin: the two far ends, and one side to make it thicker.
  if (h < APART) return all.filter(([x, y]) => (y === 0) || (x === 0 && y === 1 && w >= 2 * APART));
  if (w < APART) return all.filter(([x, y]) => (x === 0) || (y === 0 && x === 1 && h >= 2 * APART));
  return all.filter(([x, y]) => (x !== 0 || w >= 2 * APART) && (y !== 0 || h >= 2 * APART));
}
/** Which of the handles at `at` (screen pixels, [x, y] each) a touch takes: the nearest within `reach`, or -1. Their touch
 *  areas (44 px each) overlap on a small shape, so it is measured and not left to whichever is drawn last. */
export function nearest(at: readonly (readonly [number, number])[], x: number, y: number, reach = 22): number {
  let best = -1, d = reach;
  at.forEach(([ax, ay], i) => { const k = Math.hypot(x - ax, y - ay); if (k <= d) { d = k; best = i; } });
  return best;
}
