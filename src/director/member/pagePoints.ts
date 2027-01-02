/**
 * Where a place on the screen is on the page, and back (#reader-crop). Every touch that becomes a page point, and every
 * mark that becomes a box on the screen, goes through `pointAt` and `viewAt`, so a page that is cut, turned, halved or
 * beside another is worked out here and nowhere else.
 *
 * Page points are the PDF's own, as marks are kept: nothing here is ever stored, and turning a page rewrites no mark.
 * With no turn the sums are the ones the reader always did. Imports nothing and runs nothing at import.
 */
type Size = { width: number; height: number };
type Box = { x0: number; y0: number; x1: number; y1: number };
type Pt = [number, number];

/** A page as it lies in the view. It fills columns `x0`..`x1` of it (all, when absent), and its rows `y0`..`y1` show: shares
 *  of the view. `size` is the part of the page shown, in points, `ox`,`oy` its corner on the whole page. `r` turns the page
 *  about the middle of that part, in degrees, clockwise as seen; `paper` is then the whole page's size, which the part shown
 *  can reach past at its corners. `tall`: where `size` is taller than that part (the next page's top in a half turn), how
 *  tall the part is. */
export interface Laid { size: Size; x0?: number; x1?: number; y0: number; y1: number; ox?: number; oy?: number; r?: number; paper?: Size; tall?: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
/** The quarter turns in a turn: 0 where a page is only straightened (at most 45 degrees), more where it stands on its side (#reader-rearrange). */
export const quarterOf = (r = 0): number => (Math.abs(r) > 45 ? Math.round(r / 90) * 90 : 0);
/** (x, y) turned by `deg` degrees, clockwise as seen (y runs down). */
export const spun = (x: number, y: number, deg: number): Pt => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
};
/** A page point in the part shown, in points from its corner; and back. */
export const toPart = (g: Laid, x: number, y: number): Pt => {
  const px = x - (g.ox ?? 0), py = y - (g.oy ?? 0);
  if (!g.r) return [px, py];
  const cx = g.size.width / 2, cy = g.size.height / 2, [dx, dy] = spun(px - cx, py - cy, g.r);
  return [cx + dx, cy + dy];
};
const fromPart = (g: Laid, u: number, v: number): Pt => {
  if (!g.r) return [(g.ox ?? 0) + u, (g.oy ?? 0) + v];
  const cx = g.size.width / 2, cy = g.size.height / 2, [dx, dy] = spun(u - cx, v - cy, -g.r);
  return [(g.ox ?? 0) + cx + dx, (g.oy ?? 0) + cy + dy];
};

/** The same page at the same scale in a view of another height, in points: a half turn lays the next page's top in this page's
 *  view. Its turning point stays the middle of its own part, so its corner is named anew. */
export const inHeight = (g: Laid, height: number): Laid => {
  const size = { width: g.size.width, height }, tall = g.size.height, d = (height - g.size.height) / 2;
  if (!g.r) return { ...g, size, tall };
  const [dx, dy] = spun(0, d, -g.r);
  return { ...g, size, tall, ox: (g.ox ?? 0) + dx, oy: (g.oy ?? 0) + dy - d };
};

/** Page points as they lie for the eye, level with the view, and back: what is drawn by its sides (a box, a snippet) is made
 *  there, so that on a turned page it holds what was dragged round. Well away from 0, under which no point can be kept. */
const CLEAR = 2000;
export const levelled = (g: Pick<Laid, 'r'>, xy: readonly number[], back = false): number[] => {
  const out: number[] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) {
    if (back) out.push(...spun(xy[i] - CLEAR, xy[i + 1] - CLEAR, -(g.r ?? 0)));
    else { const [x, y] = spun(xy[i], xy[i + 1], g.r ?? 0); out.push(x + CLEAR, y + CLEAR); }
  }
  return out;
};
/** How far up and down from a level place a thing may reach before one end of it is past the paper's top or left. */
export const roomAt = (g: Pick<Laid, 'r'>, x: number, y: number): number => {
  const at = levelled(g, [x, y], true), by = spun(0, 1, -(g.r ?? 0));
  return Math.max(0, Math.min(...at.map((v, i) => (by[i] ? v / Math.abs(by[i]) : Infinity))));
};
const around = (xy: readonly number[], deg: number): number[] => xy.flatMap((v, i) => (i % 2 ? spun(xy[i - 1] - CLEAR, v - CLEAR, deg).map(n => n + CLEAR) : []));
/** What is level, brought in where a corner of the box round it is past the paper's top or left: that side alone comes in, and the
 *  other three stay where they were dragged. A page on its side (#reader-rearrange) is asked as if it stood: a quarter turn keeps what is level level. */
export const onSheet = (g: Pick<Laid, 'r'>, xy: readonly number[]): number[] => {
  const q = quarterOf(g.r);
  if (q) return around(onSheet({ r: g.r! - q }, around(xy, -q)), q);
  const xs = xy.filter((_, i) => !(i % 2)).map(v => v - CLEAR), ys = xy.filter((_, i) => i % 2).map(v => v - CLEAR), lean = Math.tan(((g.r ?? 0) * Math.PI) / 180);
  const top = Math.max(...[Math.min(...xs), Math.max(...xs)].map(x => x * lean)) + CLEAR, left = Math.max(...[Math.max(top - CLEAR, Math.min(...ys)), Math.max(...ys)].map(y => -y * lean)) + CLEAR;
  return xy.map((v, i) => Math.max(v, i % 2 ? top : left));
};
/** ...and for the printed page, as pdf.js takes it: the level box whose corner is (x, y), `k` pixels to a point. */
export const levelTurn = (g: Pick<Laid, 'r'>, x: number, y: number, k: number): number[] => {
  const [c, s] = spun(1, 0, g.r ?? 0);
  return [c, s, -s, c, (CLEAR - x) * k, (CLEAR - y) * k];
};

/** The page point at a place in the view (`fx`, `fy`: shares of it). Not held to the page: `heldPt` does that. */
export const pointAt = (g: Laid, fx: number, fy: number): Pt => {
  const x0 = g.x0 ?? 0;
  return fromPart(g, ((fx - x0) / ((g.x1 ?? 1) - x0)) * g.size.width, fy * g.size.height);
};
/** ...and where a page point is in the view. */
export const viewAt = (g: Laid, x: number, y: number): Pt => {
  const x0 = g.x0 ?? 0, [u, v] = toPart(g, x, y);
  return [x0 + (u / g.size.width) * ((g.x1 ?? 1) - x0), v / g.size.height];
};

/** Does a page point show? `give`: points of give at each edge. */
export const shows = (g: Laid, x: number, y: number, give = 0): boolean => {
  const [u, v] = toPart(g, x, y), { width, height } = g.size;
  return u >= -give && u <= width + give && v >= g.y0 * height - give && v <= g.y1 * height + give;
};
/** Is a page point off the paper: in a corner that a turn leaves empty? */
export const offPaper = (g: Laid, x: number, y: number): boolean => !!g.r && !!g.paper && (x < 0 || y < 0 || x > g.paper.width || y > g.paper.height);

/** A page point held to what shows of the page, and to the paper. `was`: where it began, which it may always go back to. */
export function heldPt(g: Laid, x: number, y: number, was?: readonly [number, number]): Pt {
  const { width, height } = g.size, top = g.y0 * height, bottom = g.y1 * height, paper = g.r ? g.paper : undefined;
  const [wu, wv] = was ? toPart(g, ...was) : [0, top], [wx, wy] = was ?? [0, 0];
  let p: Pt = [x, y];
  for (let i = 0; i < (paper ? 30 : 1); i++) {
    const [u, v] = toPart(g, ...p);
    p = fromPart(g, clamp(u, Math.min(0, wu), Math.max(width, wu)), clamp(v, Math.min(top, wv), Math.max(bottom, wv)));
    if (paper) p = [clamp(p[0], Math.min(0, wx), Math.max(paper.width, wx)), clamp(p[1], Math.min(0, wy), Math.max(paper.height, wy))];
  }
  return p;
}

/** A box of the page, `pad` points larger each way, as the style of an element over the view whose own middle is its place
 *  (member.css moves it half its size back): it turns with the page. */
export const boxStyle = (g: Laid, b: Box, pad: number): { left: string; top: string; width: string; height: string; transform?: string } => {
  const [x, y] = viewAt(g, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
  return {
    left: `${x * 100}%`, top: `${y * 100}%`,
    width: `${((b.x1 - b.x0 + 2 * pad) / g.size.width) * ((g.x1 ?? 1) - (g.x0 ?? 0)) * 100}%`, height: `${((b.y1 - b.y0 + 2 * pad) / g.size.height) * 100}%`,
    ...(g.r ? { transform: `translate(-50%, -50%) rotate(${g.r}deg)` } : {}),
  };
};

/** The upright box in the view round a box of the page, `pad` points larger each way: for what stands beside marks. */
export function viewBox(g: Laid, b: Box, pad = 0): { l: number; t: number; r: number; b: number } {
  const at = ([[b.x0 - pad, b.y0 - pad], [b.x1 + pad, b.y0 - pad], [b.x1 + pad, b.y1 + pad], [b.x0 - pad, b.y1 + pad]] as const).map(([x, y]) => viewAt(g, x, y)), xs = at.map(p => p[0]), ys = at.map(p => p[1]);
  return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
}

/** Takes a canvas that draws in points from the corner of the part shown to one that draws in the page's own points. */
export function toPagePoints(ctx: Pick<CanvasRenderingContext2D, 'translate' | 'rotate'>, g: Laid) {
  const ox = g.ox ?? 0, oy = g.oy ?? 0;
  if (!g.r) { ctx.translate(-ox, -oy); return; }
  const cx = g.size.width / 2, cy = g.size.height / 2;
  ctx.translate(cx, cy);
  ctx.rotate((g.r * Math.PI) / 180);
  ctx.translate(-(ox + cx), -(oy + cy));
}
/** The same turn for the printed page, as pdf.js takes it (`transform`, in the canvas's pixels, `k` to a point). */
export const turnOf = (g: Pick<Laid, 'size' | 'r'>, k: number): number[] | undefined => {
  if (!g.r) return undefined;
  const cx = (g.size.width * k) / 2, cy = (g.size.height * k) / 2, [c, s] = spun(1, 0, g.r);
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
};

/** What shows of a page, in its points, once the page stands `q` degrees of quarter turns round (#reader-rearrange): the same part of it about the same middle. */
export const quarterCut = (c: Size & { x: number; y: number; r?: number }, q: number) => {
  const [width, height] = q % 180 ? [c.height, c.width] : [c.width, c.height];
  return { x: c.x + (c.width - width) / 2, y: c.y + (c.height - height) / 2, width, height, r: (c.r ?? 0) + q };
};

/** The part shown, as shares of the whole page, and how far the page is turned about its middle. */
export interface Cut { x: number; y: number; w: number; h: number; r?: number }
/** Crop mode's two fingers (#reader-crop): the cut that puts what was under `a` under `b`, `k` times as large. `a` and `b` are
 *  shares of the frame, `paper` the page's size. The frame keeps its shape, and the cut stays on the page. It goes no smaller
 *  than `least` of the page, or than it was. */
export function recut(c: Cut, paper: Size, a: readonly [number, number], b: readonly [number, number], k: number, least = 0.2): Cut {
  const s = clamp(1 / k, Math.min(1, Math.max(least / c.w, least / c.h)), Math.max(1, Math.min(1 / c.w, 1 / c.h))), w = c.w * s, h = c.h * s;
  const lay = (q: Cut): Laid => ({ size: { width: q.w * paper.width, height: q.h * paper.height }, y0: 0, y1: 1, ox: q.x * paper.width, oy: q.y * paper.height, r: c.r });
  const [px, py] = pointAt(lay(c), ...a), [qx, qy] = pointAt(lay({ x: 0, y: 0, w, h }), ...b);
  return { x: clamp((px - qx) / paper.width, 0, Math.max(0, 1 - w)), y: clamp((py - qy) / paper.height, 0, Math.max(0, 1 - h)), w, h, ...(c.r ? { r: c.r } : {}) };
}
