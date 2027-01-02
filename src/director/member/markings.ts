/**
 * A player's own marks on a part (#reader-markings, personnel orgs only): the
 * half with no Firestore and no screen in it. The whole design is one page,
 * docs/reader-markings.md.
 *
 * A mark is a stroke. Its points are PDF points on the page as the reader
 * shows it at scale 1 (pdf.js's viewport), from the top-left, so zoom and the
 * sideways fit never move a mark. A page's strokes live in one Firestore doc,
 * in a map keyed by stroke id, and every write is a merge at `strokes.<id>`:
 * two devices adding marks never write the same field. Erasing sets `x` on the
 * stroke (a tombstone); nothing is deleted while the doc has room.
 *
 * One import, stamps.ts, which imports nothing (with its .ts, so the selfcheck
 * and the emulator checks still load this file in plain Node). Pinned by
 * markings.selfcheck.ts.
 */

/**
 * `st`: a stamp (#reader-stamps), stored and merged exactly as a stroke is.
 * `tx`: a line of typed text; `wo`: white-out, a stroke of paper white that
 * the reader draws UNDER all ink (#reader-tools); `im`: a picture (#reader-pictures),
 * a snippet of a printed page or a photo, whose bytes are in Storage under the
 * owner's own path (markImagePath) and which the reader draws on that same
 * paper canvas. A build that does not know a tool or a stamp skips it
 * (isStroke), so a newer mark never draws wrong.
 */
import { STAMPS, type StampDef } from './stamps.ts';

export type Tool = 'pen' | 'hi' | 'st' | 'tx' | 'wo' | 'im';
/**
 * A colour as stored: one of the three letters every mark was kept with
 * before #reader-palette (the pen's black, red and blue; the highlighter's
 * yellow, pink and blue), or the paint itself, `#rrggbb` in lower case. A
 * build from before the palette skips a mark in a colour it does not know.
 */
export type Color = 'k' | 'r' | 'b' | `#${string}`;
const LETTERS: readonly unknown[] = ['k', 'r', 'b'];
const HEX = /^#[0-9a-f]{6}$/;
export const isColor = (c: unknown): c is Color => LETTERS.includes(c) || (typeof c === 'string' && HEX.test(c));
/**
 * The stamps (#reader-stamps, #reader-stamp-tray): STAMPS in stamps.ts, generated from the Bravura font's outlines
 * (SMuFL, SIL OFL 1.1) and a list of words. A stamp's id is stored on the mark: never rename one.
 */
export type Glyph = string;
/** The stamp with this id, or undefined (a stamp a newer build added: skipped, never drawn wrong). Built on first use. */
let BY_ID: Map<string, StampDef> | undefined;
export const stampOf = (g: unknown): StampDef | undefined => {
  if (!BY_ID) BY_ID = new Map(STAMPS.map(d => [d.id, d]));
  return typeof g === 'string' ? BY_ID.get(g) : undefined;
};
export const stampName = (g: unknown): string => stampOf(g)?.name ?? 'Stamp';
/** The tray's pages, in order: the musician's groups. The stamps of one, in the order they were added. */
export const STAMP_CATS: readonly { id: StampDef['cat']; word: string }[] = [
  { id: 'dyn', word: 'Dynamics' }, { id: 'art', word: 'Articulation' }, { id: 'str', word: 'Strings' }, { id: 'fing', word: 'Fingering' },
  { id: 'br', word: 'Breath' }, { id: 'acc', word: 'Accidentals' }, { id: 'clef', word: 'Clefs' }, { id: 'orn', word: 'Ornaments' },
  { id: 'tempo', word: 'Tempo' }, { id: 'nav', word: 'Repeats' }, { id: 'cue', word: 'Cues' }, { id: 'gtr', word: 'Guitar' }, { id: 'other', word: 'More' },
];
export const stampsIn = (cat: unknown): StampDef[] => STAMPS.filter(d => d.cat === cat);
/** A stamp's em, in PDF points, at its stored size `w`. With `emOf`'s corrections it keeps the first 17 stamps (drawn by
 *  hand before the Bravura drawings) within 15% of the height they had, so a mark already on a part keeps its size. */
export const STAMP_EM = 1.7;
/** One stamp's em at size `w`, in thousandths: Bravura's proportions, except the fingerings, the staccato dot, the breath
 *  mark and the up-bow, which the hand drawings drew larger or smaller than an engraver would (a conditional, not a
 *  table: nothing runs at import, and no table lands in the school's bundle). */
const emOf = (g: unknown, size: number): number =>
  (size * STAMP_EM * (g === 'stac' ? 1.33 : g === 'br' ? 1.47 : g === 'up' ? 0.7 : stampOf(g)?.cat === 'fing' ? 1.15 : 1)) / 1000;
/** Words on a stamp are this share of its size. */
const WORDS = 0.8;
/** Typed text is this long at most (#reader-page-text), and twice that as it is kept, with a line break after every letter at
 *  worst. A build from before 2027 skips one over 80, and a tab open since 1 January 2027 cuts it to 80 when it is opened there. */
export const MAX_TYPED = 500;
export const MAX_TEXT = 1000;
/** From one line of typed text to the next, as a share of its size. */
const LINE = 1.2;
export interface Stroke {
  tool: Tool;
  color: Color;
  /** Width in PDF points. A stamp's size: the height of its letters. */
  w: number;
  /** The points (encodePts). A stamp has one: its centre. */
  pts: string;
  /** A stamp only: which one. */
  g?: Glyph;
  /** Typed text only: the words. Its one point is the left end of the line, half-way up the letters. */
  s?: string;
  /** How see-through it is, 0.1 to 1 (#reader-opacity). Absent: the tool's own (ALPHA). */
  a?: number;
  /** A pen line whose points are joined straight, corners kept (#reader-shapes): a shape, or a line held still to
   *  straighten. Absent: drawn smooth. A build before shapes draws it smooth, which only rounds its corners. */
  k?: 1;
  /** A closed shape filled in its colour (#reader-shapes). A build before shapes draws only its outline. */
  f?: 1;
  /** A picture only (#reader-pictures): its image's id (IMAGE_ID), under the owner's own path. Its points are the box it
   *  is drawn in, top left then bottom right. */
  i?: string;
  /** A picture only (#reader-twist): how far it is turned, in degrees clockwise about the middle of its box (keptTurn).
   *  Absent: upright. With it, `pts` is two corners as drawn (`upright`), which a build before this leaves out or draws upright. */
  r?: number;
  /** Made at, ms. Strokes draw in this order. */
  t: number;
  /** Erased at, ms: the tombstone. Absent on a live stroke. */
  x?: number;
}

/** Tunable by feel (Grant's Pencil test): each tool's starting width in PDF points (a stamp's and text's: the height of the letters). */
export const WIDTH: Record<Tool, number> = { pen: 1.4, hi: 11, st: 18, tx: 12, wo: 9, im: 1 };
/**
 * How thick a line, or how tall a stamp or a line of text, may be (#reader-width): the ends of the
 * size slider, in PDF points. Kept on the stroke as `w`, so every reader, the marked copy and the
 * batch print draw it from the stroke alone. Never past what `isStroke` reads (40).
 */
export const WIDTH_RANGE: Record<Tool, readonly [number, number]> = { pen: [0.4, 10], hi: [3, 30], st: [6, 40], tx: [6, 36], wo: [3, 30], im: [1, 1] };
/** A width as stored: inside its tool's range, in tenths of a point. */
export const clampWidth = (tool: Tool, w: number): number =>
  Math.min(WIDTH_RANGE[tool][1], Math.max(WIDTH_RANGE[tool][0], Math.round((Number.isFinite(w) ? w : WIDTH[tool]) * 10) / 10));
/** White-out is the paper's white whatever colour is picked. On screen the reader passes the page's own colour instead (#reader-sepia). */
export const PAPER = '#ffffff';
/** The three letters' paints (marks kept before #reader-palette). */
export const INK: Record<'k' | 'r' | 'b', string> = { k: '#111111', r: '#d11a2a', b: '#1d4ed8' };
/** The highlighter's three: the ink canvas multiplies over the page, so notes show through. */
export const HILITE: Record<'k' | 'r' | 'b', string> = { k: '#facc15', r: '#fb7185', b: '#38bdf8' };
/**
 * Every main colour, for the pen, the highlighter, stamps and text alike (#reader-palette; Grant,
 * 2026-12-18: "all the main colors available on any marking either normal or highlight"). Each
 * has the ink a pen, a stamp or text draws in, and the lighter shade a highlighter lays down. The
 * three letters' paints are in it, so an old mark is named as it always was. No white: the ink is
 * multiplied over the page, where white shows nothing (White-out is the tool for that). Literals only, never
 * INK.k: a property read is a statement the bundler keeps, and this file is in the school's build.
 * Green and purple are not the shared layers' own (LAYER_INK); a shared layer's marks also carry its shape (drawLayerTag).
 */
export interface Hue { name: string; ink: string; hi: string }
export const PALETTE: readonly Hue[] = [
  { name: 'Black', ink: '#111111', hi: '#71717a' },
  { name: 'Gray', ink: '#6b7280', hi: '#c4c4cc' },
  { name: 'Red', ink: '#d11a2a', hi: '#f87171' },
  { name: 'Orange', ink: '#ea580c', hi: '#fb923c' },
  { name: 'Yellow', ink: '#ca8a04', hi: '#facc15' },
  { name: 'Green', ink: '#16a34a', hi: '#4ade80' },
  { name: 'Teal', ink: '#0f766e', hi: '#2dd4bf' },
  { name: 'Blue', ink: '#1d4ed8', hi: '#38bdf8' },
  { name: 'Purple', ink: '#9333ea', hi: '#c084fc' },
  { name: 'Pink', ink: '#db2777', hi: '#fb7185' },
  { name: 'Brown', ink: '#92400e', hi: '#d6a46b' },
];
/** A colour as it is kept: a hex that is one of the three letters' paints for this tool is kept as that letter, so a mark
 *  in black, red or blue (a highlighter's yellow, pink or blue) reads the same on a build from before the palette. */
export const keptColor = (tool: Tool, c: Color): Color => (['k', 'r', 'b'] as const).find(l => paintOf(tool, l) === c) ?? c;
/** What a colour paints with this tool: a letter by the tool (#hilite-colors: a highlighter's black is yellow), a hex as itself. */
export const paintOf = (tool: Tool | 'erase', c: Color): string =>
  c === 'k' || c === 'r' || c === 'b' ? (tool === 'hi' ? HILITE[c] : INK[c]) : c;
/** A colour as a person sees it with this tool: its swatch and its name, said as it looks. */
export const swatchOf = (tool: Tool | 'erase', c: Color) => {
  const fill = paintOf(tool, c);
  return { fill, name: PALETTE.find(h => (tool === 'hi' ? h.hi : h.ink) === fill)?.name ?? PALETTE.find(h => h.ink === fill || h.hi === fill)?.name ?? 'Custom colour' };
};
/** How see-through each tool draws when nobody chose (#reader-opacity): the highlighter lets the notes through. White-out is always solid. */
export const ALPHA: Record<Tool, number> = { pen: 1, hi: 0.45, st: 1, tx: 1, wo: 1, im: 1 };
export const MIN_ALPHA = 0.05;
/** An opacity as stored: 0.1 to 1 in hundredths, or undefined when it is the tool's own (so an ordinary mark is no bigger than before). */
export const keptAlpha = (tool: Tool, a?: number): number | undefined => {
  if (a === undefined || tool === 'wo' || !Number.isFinite(a)) return undefined;
  const v = Math.min(1, Math.max(MIN_ALPHA, Math.round(a * 100) / 100));
  return v === ALPHA[tool] ? undefined : v;
};
/** How see-through a mark draws. */
export const alphaOf = (m: { tool: Tool; a?: number }): number => (m.tool === 'wo' ? 1 : m.a ?? ALPHA[m.tool]);

// ── Points: a tenth of a PDF point, three base64url characters a number ──
const Q = 10;
const MAX_N = 64 ** 3 - 1;
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
// Built on first use, not at import: a top-level loop is a side effect the
// bundler keeps, and it would land in the school build (which has no marks).
let VALS: Int16Array | undefined;
function vals(): Int16Array {
  if (!VALS) {
    VALS = new Int16Array(128).fill(-1);
    for (let i = 0; i < 64; i++) VALS[ABC.charCodeAt(i)] = i;
  }
  return VALS;
}

/** Flat `[x0, y0, x1, y1, ...]` in PDF points to the stored string. */
export function encodePts(xy: readonly number[]): string {
  let s = '';
  for (const v of xy) {
    const n = Math.min(MAX_N, Math.max(0, Math.round(v * Q)));
    s += ABC[n >> 12] + ABC[(n >> 6) & 63] + ABC[n & 63];
  }
  return s;
}
export function decodePts(s: string): number[] {
  const out = new Array<number>(Math.floor(s.length / 3));
  const VAL = vals();
  for (let i = 0; i < out.length; i++) {
    out[i] = ((VAL[s.charCodeAt(i * 3)] << 12) | (VAL[s.charCodeAt(i * 3 + 1)] << 6) | VAL[s.charCodeAt(i * 3 + 2)]) / Q;
  }
  return out;
}

/** How far (px, py) is from the segment a to b. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Fewer points, same line within `tol` points (Ramer-Douglas-Peucker). Ends are kept. */
export function thin(xy: readonly number[], tol: number): number[] {
  const n = xy.length >> 1;
  if (n <= 2) return xy.slice(0, n * 2);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!;
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(xy[i * 2], xy[i * 2 + 1], xy[a * 2], xy[a * 2 + 1], xy[b * 2], xy[b * 2 + 1]);
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tol) { keep[at] = 1; stack.push(a, at, at, b); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(xy[i * 2], xy[i * 2 + 1]);
  return out;
}

/** One stroke never takes more than this many points: thinned harder until it fits. */
export const MAX_STROKE_POINTS = 2000;
/** How far a pen's line may be moved to clean it (#reader-smooth), in PDF points: under a third of its own width. A highlighter's, twice that. */
export const SMOOTH_MOST = 0.4;
/** The longest reach of the smoothing each way along a pen's line, in PDF points. */
const SMOOTH_REACH = 20;
/**
 * A hand's line with the wobble taken out (#reader-smooth). An iPad says where the pen is in steps of half a CSS pixel, about
 * 0.37pt on a whole page, so a slow curve arrives as stairs. Each point goes to where a parabola through its neighbours
 * passes, over the longest reach that keeps close to them: long on a gentle curve, short in a small letter, never across a
 * corner. No point moves more than SMOOTH_MOST; the two ends and the corners do not move. Only the last part of a growing
 * line can still change, by no more than that, so the line in hand and the line kept are one line.
 */
export function smooth(xy: readonly number[], tool: Tool = 'pen'): number[] {
  const wide = tool === 'hi' ? 2 : 1, most = SMOOTH_MOST * wide, reach = SMOOTH_REACH * wide;
  const X: number[] = [], Y: number[] = [], S: number[] = [], last = xy.length - 2;
  // Points on top of one another (a pen at rest) count once, or a pause would pull the line to it.
  for (let i = 0; i <= last; i += 2) {
    const k = X.length, d = k ? Math.hypot(xy[i] - X[k - 1], xy[i + 1] - Y[k - 1]) : 0;
    if (k && d < 0.2 && i < last) continue;
    if (k > 1 && d < 0.2) { X.pop(); Y.pop(); S.pop(); }
    const n = X.length;
    X.push(xy[i]); Y.push(xy[i + 1]); S.push(n ? S[n - 1] + Math.hypot(xy[i] - X[n - 1], xy[i + 1] - Y[n - 1]) : 0);
  }
  const n = X.length;
  if (n < 5) return xy.slice();
  // Corners: a sharp turn that is as sharp close by as farther off (a small round letter turns less close by).
  const turn = (i: number, r: number) => {
    let a = i, b = i;
    while (a > 0 && S[i] - S[a] < r) a--;
    while (b < n - 1 && S[b] - S[i] < r) b++;
    const ux = X[i] - X[a], uy = Y[i] - Y[a], vx = X[b] - X[i], vy = Y[b] - Y[i];
    return a === i || b === i ? 0 : Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const fixed = new Uint8Array(n), T = X.map((_, i) => turn(i, 2));
  fixed[0] = fixed[n - 1] = 1;
  for (let i = 1; i < n - 1; i++) {
    if (T[i] < 1.05) continue;
    let top = true;
    for (let j = i - 1; top && j > 0 && S[i] - S[j] < 2; j--) top = T[j] < T[i];
    for (let j = i + 1; top && j < n - 1 && S[j] - S[i] < 2; j++) top = T[j] <= T[i];
    if (!top) continue;
    // The sample that turns most may be the one beside the tip. The tip is the one that sticks out farthest.
    let a = i, b = i, tip = i, far = 0;
    while (a > 0 && S[i] - S[a] < 2) a--;
    while (b < n - 1 && S[b] - S[i] < 2) b++;
    for (let j = a + 1; j < b; j++) {
      const d = Math.hypot(X[j] - X[a], Y[j] - Y[a]) + Math.hypot(X[j] - X[b], Y[j] - Y[b]);
      if (d > far) { far = d; tip = j; }
    }
    if (turn(tip, 1) >= T[i] * 0.65) fixed[tip] = 1;
  }
  let px = 0, py = 0;
  /** The parabola round point `i` over `h` each way: its place there in px, py. False: it strays too far from the points. */
  const fit = (i: number, h: number, judge: boolean): boolean => {
    let a = i, b = i;
    while (!fixed[a] && S[i] - S[a - 1] < h) a--;
    while (!fixed[b] && S[b + 1] - S[i] < h) b++;
    px = X[i]; py = Y[i];
    if (b - a < 3) return true;
    let m0 = 0, m1 = 0, m2 = 0, m3 = 0, m4 = 0, x0 = 0, x1 = 0, x2 = 0, y0 = 0, y1 = 0, y2 = 0;
    for (let j = a; j <= b; j++) {
      const u = (S[j] - S[i]) / h, q = 1 - u * u, w = fixed[j] ? 1000 * q : q * q, wu = w * u, wuu = wu * u, x = X[j] - X[i], y = Y[j] - Y[i];
      m0 += w; m1 += wu; m2 += wuu; m3 += wuu * u; m4 += wuu * u * u;
      x0 += w * x; x1 += wu * x; x2 += wuu * x; y0 += w * y; y1 += wu * y; y2 += wuu * y;
    }
    // Least squares, by Cramer's rule: the inverse of a three by three, symmetric.
    const c0 = m2 * m4 - m3 * m3, c1 = m2 * m3 - m1 * m4, c2 = m1 * m3 - m2 * m2, det = m0 * c0 + m1 * c1 + m2 * c2;
    if (!(det > 1e-9)) return true;
    const d1 = m0 * m4 - m2 * m2, d2 = m1 * m2 - m0 * m3, e2 = m0 * m2 - m1 * m1;
    const ax = (c0 * x0 + c1 * x1 + c2 * x2) / det, ay = (c0 * y0 + c1 * y1 + c2 * y2) / det;
    if (judge) {
      // A long reach is let off a stray sample or two; a letter's short one is not, or it would lose its shape.
      const near = h > reach / 4 ? most * 1.3 : most;
      const bx = (c1 * x0 + d1 * x1 + d2 * x2) / det, by = (c1 * y0 + d1 * y1 + d2 * y2) / det;
      const cx = (c2 * x0 + d2 * x1 + e2 * x2) / det, cy = (c2 * y0 + d2 * y1 + e2 * y2) / det;
      for (let j = a; j <= b; j++) {
        const u = (S[j] - S[i]) / h;
        if (Math.hypot(ax + (bx + cx * u) * u - X[j] + X[i], ay + (by + cy * u) * u - Y[j] + Y[i]) * (1 - u * u) > near) return false;
      }
    }
    px += ax; py += ay;
    return true;
  };
  // Each point's reach: tried from a little over its neighbour's, down. Then it changes little by little along the line, or
  // the line would step where one reach gives way to another.
  const H = new Float64Array(n);
  let h = reach;
  for (let i = 0; i < n; i++) {
    for (h = Math.min(reach, h * 1.5); h > 0.6 && !fit(i, h, true);) h *= 0.8;
    H[i] = h = Math.max(h, 0.6);
  }
  for (let i = 1; i < n; i++) H[i] = Math.min(H[i], H[i - 1] + (S[i] - S[i - 1]) * 0.4);
  for (let i = n - 2; i >= 0; i--) H[i] = Math.min(H[i], H[i + 1] + (S[i + 1] - S[i]) * 0.4);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    px = X[i]; py = Y[i];
    if (!fixed[i]) fit(i, H[i], false);
    const dx = px - X[i], dy = py - Y[i], k = Math.min(1, most / (Math.hypot(dx, dy) || 1));
    out.push(X[i] + dx * k, Y[i] + dy * k);
  }
  return out;
}

/**
 * The points that keep a smoothed line as it was drawn (#reader-smooth). `thin` keeps points unevenly, and drawStroke bends the
 * line from half-way to the point before to half-way to the one after: a gentle curve came out in flats, and an L lost its
 * corner as the pen lifted, its neighbours being far off. Here the points are taken along the drawn line itself, as far apart
 * as the curve allows, 5pt at most, closer at a bend, and each where storing it in tenths of a point moves the line least.
 */
function spaced(xy: readonly number[]): number[] {
  if (xy.length <= 4) return xy.slice(); // a dot, or two points
  // The line as drawStroke draws it, in steps of a quarter of a point. A sample where it turns back is a corner, and stays.
  const P: number[] = [xy[0], xy[1]], must = new Set<number>(), last = xy.length - 2;
  const to = (x: number, y: number, cx?: number, cy = 0) => {
    const x0 = P[P.length - 2], y0 = P[P.length - 1], n = Math.ceil(Math.hypot(x - x0, y - y0) * 4) || 1;
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      if (cx === undefined) P.push(x0 + (x - x0) * t, y0 + (y - y0) * t);
      else P.push(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y);
    }
  };
  for (let i = 2; i < last; i += 2) {
    const mx = (xy[i] + xy[i + 2]) / 2, my = (xy[i + 1] + xy[i + 3]) / 2;
    if ((xy[i] - xy[i - 2]) * (xy[i + 2] - xy[i]) + (xy[i + 1] - xy[i - 1]) * (xy[i + 3] - xy[i + 1]) < 0) {
      to(xy[i], xy[i + 1]);
      must.add(P.length / 2 - 1);
      to(mx, my);
    } else to(mx, my, xy[i], xy[i + 1]);
  }
  to(xy[last], xy[last + 1]);
  const n = P.length / 2, keep = [0];
  const far = (a: number, b: number) => Math.hypot(P[2 * a] - P[2 * b], P[2 * a + 1] - P[2 * b + 1]);
  const off = (a: number, b: number) => { let m = 0; for (let j = a + 1; j < b; j++) m = Math.max(m, segDist(P[2 * j], P[2 * j + 1], P[2 * a], P[2 * a + 1], P[2 * b], P[2 * b + 1])); return m; };
  /** How far a point's stored place is off the line, across it. */
  const err = (i: number) => {
    const dx = P[2 * i + 2] - P[2 * i - 2], dy = P[2 * i + 3] - P[2 * i - 1], x = P[2 * i], y = P[2 * i + 1];
    return Math.abs((Math.round(x * Q) / Q - x) * dy - (Math.round(y * Q) / Q - y) * dx) / (Math.hypot(dx, dy) || 1);
  };
  const best = (from: number, b: number) => { let at = b; for (let i = b - 1; i > from; i--) if (err(i) < err(at)) at = i; return at; };
  for (let a = 0; a < n - 1;) {
    let b = a + 1;
    while (b < n - 1 && !must.has(b) && far(a, b + 1) <= 5 && off(a, b + 1) <= 0.05) b++;
    if (b < n - 1 && !must.has(b)) b = best(a + ((b - a) >> 1), b);
    keep.push(a = b);
  }
  const all = new Set(keep);
  for (let k = 1; k < keep.length - 1; k++) {
    const i = keep[k];
    let a = keep[k - 1], b = keep[k + 1];
    // How far from this point the drawn line passes.
    while (Math.hypot(P[2 * a] + P[2 * b] - 2 * P[2 * i], P[2 * a + 1] + P[2 * b + 1] - 2 * P[2 * i + 1]) / 8 > 0.08 && b - a > 2) {
      if (b - i < 2 || (i - a > 1 && far(a, i) >= far(b, i))) a++; else b--;
    }
    all.add(a).add(b);
  }
  return [...all].sort((p, q) => p - q).flatMap(i => [P[2 * i], P[2 * i + 1]]);
}

/** A finished stroke, ready to store. `xy` is what the pointer drew, in PDF points. `w`: its width (the tool's own
 *  when absent); `a`: how see-through, kept only when it is not the tool's own; `hand`: drawn by hand and not made a
 *  clean shape, so a pen or highlighter line is smoothed (`smooth`). Once, here: nothing smooths a kept line again. */
export function makeStroke(tool: Tool, color: Color, xy: readonly number[], t: number, w?: number, a?: number, hand = false): Stroke {
  let tol = tool === 'hi' || tool === 'wo' ? 0.5 : 0.12;
  if (hand && (tool === 'pen' || tool === 'hi')) {
    xy = smooth(xy, tool);
    const line = spaced(xy);
    if (line.length / 2 <= MAX_STROKE_POINTS) return withAlpha({ tool, color: keptColor(tool, color), w: clampWidth(tool, w ?? WIDTH[tool]), pts: encodePts(line), t }, a);
  }
  let out = thin(xy, tol);
  while (out.length / 2 > MAX_STROKE_POINTS) out = thin(xy, tol *= 2);
  return withAlpha({ tool, color: keptColor(tool, color), w: clampWidth(tool, w ?? WIDTH[tool]), pts: encodePts(out), t }, a);
}
const withAlpha = (s: Stroke, a?: number): Stroke => { const k = keptAlpha(s.tool, a); return k === undefined ? s : { ...s, a: k }; };

/** A stamp, ready to store: `w` high (the tool's own when absent), its centre at (x, y) in PDF points. */
export const makeStamp = (g: Glyph, color: Color, x: number, y: number, t: number, w?: number, a?: number): Stroke =>
  withAlpha({ tool: 'st', g, color: keptColor('st', color), w: clampWidth('st', w ?? WIDTH.st), pts: encodePts([x, y]), t }, a);

/** Typed text, ready to store; null when there is nothing to keep. (x, y): the left end of its first line, half-way up. */
export const makeText = (text: string, color: Color, x: number, y: number, t: number, w?: number, a?: number): Stroke | null => {
  const s = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).join('\n').trim().slice(0, MAX_TEXT);
  return s ? withAlpha({ tool: 'tx', s, color: keptColor('tx', color), w: clampWidth('tx', w ?? WIDTH.tx), pts: encodePts([x, y]), t }, a) : null;
};

/**
 * Pictures (#reader-pictures): a snippet of a printed page, or a photo. The image is a JPEG of at most PICTURE_EDGE
 * pixels on its long side and MAX_PICTURE_BYTES, at `members/markImages/<owner>/<id>` in Storage (only its owner reads or
 * writes it there: AISO's storage rules) and kept on the device with the parts. The mark holds its id and its box.
 */
export const IMAGE_ID = /^[A-Za-z0-9]{20}$/;
export const PICTURE_EDGE = 1600;
export const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
export const markImagePath = (owner: string, id: string) => `members/markImages/${owner}/${id}`;
/** A picture's box needs at least this much each way, in PDF points. */
export const MIN_PICTURE = 4;
/** A picture, ready to store: drawn in the box (x0, y0) to (x1, y1). Null when the box is too small or the id is not one. */
export const makePicture = (i: string, x0: number, y0: number, x1: number, y1: number, t: number): Stroke | null =>
  IMAGE_ID.test(i) && x1 - x0 >= MIN_PICTURE && y1 - y0 >= MIN_PICTURE ? { tool: 'im', color: 'k', w: 1, pts: encodePts([x0, y0, x1, y1]), i, t } : null;
/** Drawn on the paper's canvas, under every other mark (and never multiplied over the page): white-out and pictures. */
export const onPaper = (s: { tool: Tool }) => s.tool === 'wo' || s.tool === 'im';

/** Letters and digits only: it is a Firestore field name. */
export const newStrokeId = (now = Date.now()) => now.toString(36) + Math.random().toString(36).slice(2, 8).padEnd(6, '0');

/** A stroke the reader can draw. Anything else in the map is skipped, never thrown on. */
export function isStroke(v: unknown): v is Stroke {
  const s = v as Stroke | null;
  return !!s && typeof s === 'object'
    && (s.tool === 'pen' || s.tool === 'hi' || s.tool === 'st' || s.tool === 'tx' || s.tool === 'wo' || s.tool === 'im')
    && isColor(s.color)
    && typeof s.w === 'number' && s.w > 0 && s.w <= 40
    && (s.r === undefined || (typeof s.r === 'number' && Number.isFinite(s.r)))
    && (s.a === undefined || (typeof s.a === 'number' && s.a >= MIN_ALPHA && s.a <= 1))
    && typeof s.pts === 'string' && s.pts.length >= 6 && s.pts.length % 6 === 0 && /^[A-Za-z0-9_-]+$/.test(s.pts)
    // A stamp is one point and one of the eleven; one this build does not know is skipped, never drawn wrong.
    && (s.tool !== 'st' || (s.pts.length === 6 && !!stampOf(s.g)))
    && (s.tool !== 'tx' || (s.pts.length === 6 && typeof s.s === 'string' && s.s.length > 0 && s.s.length <= MAX_TEXT))
    // A picture is its id and a box with room in it, top left first.
    && (s.tool !== 'im' || (s.pts.length === 12 && typeof s.i === 'string' && IMAGE_ID.test(s.i) && pictureBox(s.pts, s.r) !== null))
    && typeof s.t === 'number'
    && (s.k === undefined || s.k === 1) && (s.f === undefined || s.f === 1)
    && (s.x === undefined || typeof s.x === 'number');
}

/** A turn as it is kept: from -180 up to 180 degrees, in tenths. Undefined for none. */
export const keptTurn = (deg: number): number | undefined => {
  const tenths = Math.round(deg * 10);
  return ((((tenths % 3600) + 5400) % 3600) - 1800) / 10 || undefined;
};
/** (x, y) turned `deg` degrees clockwise (as the page is seen) about (cx, cy). */
export const turned = (x: number, y: number, cx: number, cy: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
};
/** A picture's box as it lies upright, from its points. A turned one (`r`) is kept by two opposite corners AS DRAWN: those are on
 *  the page wherever the picture is, and its upright box need not be, where points cannot be kept (they are 0 or more). Points
 *  and turn are always written together (`pairOf`); where they do not fit all the same, the points are its box. */
export const upright = (xy: readonly number[], r?: number): number[] => {
  if (!r) return xy.slice(0, 4);
  const mx = (xy[0] + xy[2]) / 2, my = (xy[1] + xy[3]) / 2, b = [...turned(xy[0], xy[1], mx, my, -r), ...turned(xy[2], xy[3], mx, my, -r)];
  return b[2] - b[0] >= 1 && b[3] - b[1] >= 1 ? b : [Math.min(xy[0], xy[2]), Math.min(xy[1], xy[3]), Math.max(xy[0], xy[2]), Math.max(xy[1], xy[3])];
};
/** A picture's four corners as it lies on the page, from its upright box and its turn. */
const corners = ([x0, y0, x1, y1]: readonly number[], deg = 0): number[] =>
  [x0, y0, x1, y0, x1, y1, x0, y1].reduce<number[]>((out, v, i, all) => (i % 2 ? out : [...out, ...turned(v, all[i + 1], (x0 + x1) / 2, (y0 + y1) / 2, deg)]), []);
/** Where (x, y) is on a picture, as if it lay upright. */
const onPicture = (s: Stroke, [x0, y0, x1, y1]: readonly number[], x: number, y: number): [number, number] =>
  s.r ? turned(x, y, (x0 + x1) / 2, (y0 + y1) / 2, -s.r) : [x, y];

type StrokeMap = Record<string, unknown>;
/** A picture's box from its points, or null when it has no room. */
function pictureBox(pts: string, r?: number): Box | null {
  const [x0, y0, x1, y1] = upright(decodePts(pts), r);
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}

/**
 * The strokes of a page's docs that were erased in the last 30 days, the
 * newest erase first: what a player can still bring back (#reader-longtail).
 * That is the time a tombstone is surely still stored (TOMBSTONE_KEEP_MS).
 * An erase stamped ahead of this device's clock counts as just now.
 */
export function erasedStrokes(now: number, ...maps: (StrokeMap | undefined)[]): [string, Stroke][] {
  const out: [string, Stroke][] = [];
  for (const m of maps) for (const [id, s] of Object.entries(m ?? {})) if (isStroke(s) && s.x !== undefined && now - s.x < TOMBSTONE_KEEP_MS) out.push([id, s]);
  return out.sort((a, b) => (b[1].x ?? 0) - (a[1].x ?? 0) || (a[0] < b[0] ? -1 : 1));
}

/** The strokes to draw from a page's docs: well-formed, not erased, oldest first. */
export function liveStrokes(...maps: (StrokeMap | undefined)[]): [string, Stroke][] {
  const out: [string, Stroke][] = [];
  for (const m of maps) for (const [id, s] of Object.entries(m ?? {})) if (isStroke(s) && s.x === undefined) out.push([id, s]);
  return out.sort((a, b) => a[1].t - b[1].t || (a[0] < b[0] ? -1 : 1));
}

/** Does a touch at (x, y), `r` points wide, land on this stroke? */
export function hitsStroke(s: Stroke, x: number, y: number, r: number): boolean {
  const xy = decodePts(s.pts);
  // A stamp: the box it is drawn in (stampBox), and never less than a quarter of its size each way, so a staccato dot,
  // engraved true to size, can still be found with a fingertip.
  if (s.tool === 'st') {
    const b = stampBox(s.g, s.w), least = s.w / 4;
    if (!b) return false;
    const dx = Math.abs(x - xy[0]), dy = Math.abs(y - xy[1]), hw = Math.max(b.w / 2, least), hh = Math.max(b.h / 2, least);
    if (dx > r + hw || dy > r + hh) return false;
    // A chord box (#reader-guitar) is found on its top and bottom edges and outside its sides only, so a finger dot, an x
    // or an o goes inside it, on the outer strings too (the sides ARE strings 6 and 1): a tap there puts one down, and
    // the eraser takes a dot, not the box. A fingertip's reach counts in full outside and a quarter of it inside, or a
    // finger would find the whole of a small box. Outside a side only past a band too: a finger aimed at string 6 or 1
    // lands just outside the line as often as just inside.
    const band = r / 4 + Math.min(b.w, b.h) * 0.06;
    return !(s.g === 'fret6' || s.g === 'fret6u' || s.g === 'fret4') || dy >= hh - band || dx > hw + band;
  }
  // A picture: its box.
  if (s.tool === 'im') { const xy = upright(decodePts(s.pts), s.r), [px, py] = onPicture(s, xy, x, y); return px >= xy[0] - r && px <= xy[2] + r && py >= xy[1] - r && py <= xy[3] + r; }
  // Typed text: the box its lines sit in.
  if (s.tool === 'tx') { const b = markBox(s); return x >= b.x0 - r && x <= b.x1 + r && y >= b.y0 - r && y <= b.y1 + r; }
  const reach = r + s.w / 2;
  if (s.f && inPoly(x, y, xy)) return true;
  if (xy.length === 2) return Math.hypot(x - xy[0], y - xy[1]) <= reach;
  for (let i = 2; i < xy.length; i += 2) if (segDist(x, y, xy[i - 2], xy[i - 1], xy[i], xy[i + 1]) <= reach) return true;
  return false;
}

/**
 * What the eraser takes (#reader-pictures): every mark it touches, but a picture only by its edge. Ink written on a
 * snippet is rubbed out without the snippet; the snippet goes when the eraser crosses its edge, or with Select's Delete.
 */
export function rubsOut(s: Stroke, x: number, y: number, r: number): boolean {
  if (s.tool !== 'im') return hitsStroke(s, x, y, r);
  // Its full reach outside the box, a quarter of it inside: rubbing out a fingering near the edge of a one-staff snippet
  // must not take the snippet.
  const xy = upright(decodePts(s.pts), s.r), [x0, y0, x1, y1] = xy, [px, py] = onPicture(s, xy, x, y), i = r / 4;
  return hitsStroke(s, x, y, r) && !(px > x0 + i && px < x1 - i && py > y0 + i && py < y1 - i);
}

/** The precise eraser (#reader-eraser) rubs out part of a pen or highlighter line, not a filled shape, a stamp, words or
 *  white-out (those go whole). */
export const cutsPart = (s: Stroke) => (s.tool === 'pen' || s.tool === 'hi') && !s.f;
/**
 * Part of a line rubbed out (#reader-eraser): what is left of `xy` once a circle of radius `r` round (cx, cy) is taken
 * out, as runs of at least two points, each cut exactly where the line crosses the circle. `null`: the circle misses the
 * line (nothing changes). `[]`: all of it was inside.
 */
export function cutLine(xy: readonly number[], cx: number, cy: number, r: number): number[][] | null {
  const n = xy.length >> 1;
  const inside = (i: number) => Math.hypot(xy[2 * i] - cx, xy[2 * i + 1] - cy) <= r;
  if (n < 2) return n === 1 && inside(0) ? [] : null;
  const runs: number[][] = [];
  let cur: number[] = inside(0) ? [] : [xy[0], xy[1]], hit = false;
  for (let i = 1; i < n; i++) {
    const ax = xy[2 * i - 2], ay = xy[2 * i - 1], bx = xy[2 * i], by = xy[2 * i + 1];
    const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy;
    const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * a * c;
    const t0 = a && disc >= 0 ? (-b - Math.sqrt(disc)) / (2 * a) : Infinity, t1 = a && disc >= 0 ? (-b + Math.sqrt(disc)) / (2 * a) : -Infinity;
    if (t1 < 0 || t0 > 1) {
      // The circle misses this piece: it is kept whole. A zero-length piece (a dot is kept as two equal points) whose point
      // is inside is rubbed out.
      if (a || !inside(i)) { if (!cur.length) cur.push(ax, ay); cur.push(bx, by); } else hit = true;
      continue;
    }
    hit = true;
    if (t0 > 0) { cur.push(ax + t0 * dx, ay + t0 * dy); runs.push(cur); }
    else if (cur.length) runs.push(cur);
    cur = t1 < 1 ? [ax + t1 * dx, ay + t1 * dy, bx, by] : [];
  }
  if (cur.length) runs.push(cur);
  return hit ? runs.filter(run => run.length >= 4) : null;
}
/** The same line to within `tol` points, point for point: a cut a hair off an end already cut (points are kept to
 *  0.1pt) changes nothing. */
export const sameLine = (a: readonly number[], b: readonly number[], tol = 0.15) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);

// ── Shapes (#reader-shapes): drawn from where the pointer went down to where it is ──
export type ShapeKind = 'line' | 'arrow' | 'cresc' | 'dim' | 'slur' | 'rect' | 'oval' | 'rectf' | 'ovalf' | 'staff' | 'tuplet';
/**
 * The points of a shape dragged from (x0, y0) to (x1, y1), in PDF points; `w` is the pen's width (an arrow's head grows
 * with it). Empty when the drag is too short to be a shape. A hairpin opens to a sixth of its length (3 to 9 points
 * each side); a slur bows to the left of the way it was drawn (up, drawn left to right), a sixth of its length (2 to 18).
 * A tuplet bracket hooks to the right of the way it was drawn (down, drawn left to right), an eighth of its length (3 to
 * 6). A staff fills the box dragged: five lines, a barline at each end, as ONE line (each part drawn once).
 */
export function shapePts(kind: ShapeKind, x0: number, y0: number, x1: number, y1: number, w: number): number[] {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  if (len < 2) return [];
  const ux = dx / len, uy = dy / len, nx = uy, ny = -ux; // along, and to the left (up for a drag to the right)
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const out = (pts: number[]) => pts.map(r1);
  if (kind === 'line') return out([x0, y0, x1, y1]);
  if (kind === 'arrow') {
    const h = Math.min(Math.max(6, w * 4), len * 0.45), c = Math.cos(0.45), s = Math.sin(0.45);
    const bx = -ux * h, by = -uy * h;
    return out([x0, y0, x1, y1, x1 + bx * c - by * s, y1 + bx * s + by * c, x1, y1, x1 + bx * c + by * s, y1 - bx * s + by * c]);
  }
  if (kind === 'cresc' || kind === 'dim') {
    const o = Math.min(Math.max(len / 6, 3), 9);
    const [ax, ay, ex, ey] = kind === 'cresc' ? [x0, y0, x1, y1] : [x1, y1, x0, y0];
    return out([ex + nx * o, ey + ny * o, ax, ay, ex - nx * o, ey - ny * o]);
  }
  if (kind === 'tuplet') {
    const h = Math.min(Math.max(len / 8, 3), 6);
    return out([x0 - nx * h, y0 - ny * h, x0, y0, x1, y1, x1 - nx * h, y1 - ny * h]);
  }
  if (kind === 'staff') {
    const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), sp = Math.max((Math.max(y0, y1) - ly) / 4, 1.5);
    const y = (i: number) => ly + i * sp;
    // Lines 1 to 5 back and forth, the right barline up, line 1 back, the left barline down.
    return out([lx, y(0), hx, y(0), hx, y(1), lx, y(1), lx, y(2), hx, y(2), hx, y(3), lx, y(3), lx, y(4), hx, y(4), hx, y(0), lx, y(0), lx, y(4)]);
  }
  if (kind === 'slur') {
    const b = Math.min(Math.max(len / 6, 2), 18), cx = (x0 + x1) / 2 + nx * b * 2, cy = (y0 + y1) / 2 + ny * b * 2, pts: number[] = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, m = 1 - t; pts.push(m * m * x0 + 2 * m * t * cx + t * t * x1, m * m * y0 + 2 * m * t * cy + t * t * y1); }
    return out(pts);
  }
  const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
  if (kind === 'rect' || kind === 'rectf') return out([lx, ly, hx, ly, hx, hy, lx, hy, lx, ly]);
  const cx = (lx + hx) / 2, cy = (ly + hy) / 2, rx = Math.max((hx - lx) / 2, 1), ry = Math.max((hy - ly) / 2, 1), pts: number[] = [];
  for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a)); }
  return out(pts);
}
/** What a drawn line held still becomes (#reader-snap): a straight line (`line`, which then follows the pointer), or a
 *  clean shape with its points, joined straight (`k`) but a slur's. */
export type Snapped = { kind: 'line' } | { kind: 'shape'; pts: number[]; k?: 1 };
/**
 * A pen or highlighter line held still is made clean (#reader-snap, Newzik's hold to snap). Closed (it comes back near
 * where it began, overshoot or not): four corners that hold the loop's area are a box (upright when its sides are
 * within 8 degrees of upright), three a triangle; a loop that keeps close to the ellipse of its own area and spread is
 * a circle or an ellipse, at its own slant (upright within 8 degrees). Open: one corner sharper than 75 degrees with
 * arms of like length is a hairpin or an accent, made even; bowed one way with no sharp corner, a slur, made even;
 * anything else, a straight line. Null: smaller than `min` (PDF points across), or a closed line that is none of those:
 * it stays as drawn.
 */
export function snapDrawn(xy: readonly number[], min: number): Snapped | null {
  const n = xy.length >> 1;
  if (n < 2) return null;
  let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
  for (let i = 0; i < n; i++) { lx = Math.min(lx, xy[2 * i]); hx = Math.max(hx, xy[2 * i]); ly = Math.min(ly, xy[2 * i + 1]); hy = Math.max(hy, xy[2 * i + 1]); }
  const diag = Math.hypot(hx - lx, hy - ly);
  if (diag < min) return null;
  const sx = xy[0], sy = xy[1], ex = xy[2 * n - 2], ey = xy[2 * n - 1], gap = Math.hypot(ex - sx, ey - sy), tol = Math.max(diag * 0.08, 1);
  const r1 = (v: number) => Math.round(v * 10) / 10, out = (pts: number[], k?: 1): Snapped => ({ kind: 'shape', pts: pts.map(r1), ...(k ? { k } : {}) });
  /** The turn at (bx, by), signed; 0 is straight on. */
  const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    const ux = bx - ax, uy = by - ay, vx = cx - bx, vy = cy - by;
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  };
  /** A closed polygon's area, unsigned. */
  const area = (p: readonly number[]) => {
    let a = 0;
    for (let i = 0, k = p.length >> 1; i < k; i++) { const j = (i + 1) % k; a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]; }
    return Math.abs(a / 2);
  };
  const near = (deg: number) => { const m = Math.abs(deg) % 90; return Math.min(m, 90 - m) <= 8; };
  // Closed: the nearest point to the start in the second half is close to it (a circle drawn round once and a little
  // more, or a little less, or round again). The loop is cut there.
  let cut = n - 1;
  for (let i = n >> 1; i < n; i++) if (Math.hypot(xy[2 * i] - sx, xy[2 * i + 1] - sy) < Math.hypot(xy[2 * cut] - sx, xy[2 * cut + 1] - sy)) cut = i;
  const loopXy = xy.slice(0, 2 * cut + 2), c = thin(xy, tol), m = loopXy.length >> 1;
  let qx0 = Infinity, qy0 = Infinity, qx1 = -Infinity, qy1 = -Infinity, tail = 0;
  for (let i = 0; i < m; i++) { qx0 = Math.min(qx0, loopXy[2 * i]); qx1 = Math.max(qx1, loopXy[2 * i]); qy0 = Math.min(qy0, loopXy[2 * i + 1]); qy1 = Math.max(qy1, loopXy[2 * i + 1]); }
  // The tail: how far anything after the cut goes outside the loop's own box (going on round the loop is no tail).
  for (let i = cut; i < n; i++) tail = Math.max(tail, qx0 - xy[2 * i], xy[2 * i] - qx1, qy0 - xy[2 * i + 1], xy[2 * i + 1] - qy1);
  const loopDiag = Math.hypot(qx1 - qx0, qy1 - qy0), A = m >= 4 ? area(loopXy) : 0, lc = thin(loopXy, Math.max(loopDiag * 0.08, 1));
  /** How much of a box at slant `phi` the loop fills, and that box (its corners, in order). The box leaves out the
   *  outermost 2% of points each way, so a hand's jitter does not swell it. */
  const boxAt = (phi: number) => {
    const C = Math.cos(phi), S = Math.sin(phi), us: number[] = [], vs: number[] = [], lo = Math.floor(m * 0.02), hi = Math.max(lo, m - 1 - lo);
    for (let i = 0; i < m; i++) { us.push(loopXy[2 * i] * C + loopXy[2 * i + 1] * S); vs.push(-loopXy[2 * i] * S + loopXy[2 * i + 1] * C); }
    us.sort((p, q) => p - q); vs.sort((p, q) => p - q);
    const u0 = us[lo], u1 = us[hi], v0 = vs[lo], v1 = vs[hi];
    const back = (u: number, v: number) => [u * C - v * S, u * S + v * C];
    return { fill: A / Math.max((u1 - u0) * (v1 - v0), 1e-9), pts: [...back(u0, v0), ...back(u1, v0), ...back(u1, v1), ...back(u0, v1), ...back(u0, v0)] };
  };
  // The slant of the loop's sides: the mean of four times each thinned side's angle, weighted by its length (a box's
  // four sides agree; a rounded corner barely counts).
  let s4 = 0, c4 = 0;
  for (let i = 0; i + 3 < lc.length; i += 2) { const dx = lc[i + 2] - lc[i], dy = lc[i + 3] - lc[i + 1], L = Math.hypot(dx, dy), t = 4 * Math.atan2(dy, dx); s4 += L * Math.sin(t); c4 += L * Math.cos(t); }
  const phi = Math.atan2(s4, c4) / 4, slanted = boxAt(phi), upright = boxAt(0);
  const bx = { fill: Math.max(slanted.fill, upright.fill), pts: near((phi * 180) / Math.PI) || upright.fill >= slanted.fill ? upright.pts : slanted.pts };
  if (n >= 4 && A > 0 && Math.hypot(xy[2 * cut] - sx, xy[2 * cut + 1] - sy) < loopDiag * 0.25 && (lc.length > 6 || bx.fill > 0.88)) {
    // A loop with a tail out to a remark stays as drawn: neither the loop nor the tail is lost.
    if (tail > loopDiag * 0.25) return null;
    // A box: the loop fills nearly all of the box of its own slant (a rounded corner loses little), upright within 8
    // degrees. A circle fills at most about 79% of any box, a triangle half.
    if (bx.fill > 0.88 && bx.fill < 1.1) return out(bx.pts, 1);
    // A triangle: three corners that hold the loop's area.
    const loop = lc.slice(0, -2), k = loop.length >> 1, at = (i: number) => [loop[2 * ((i + k) % k)], loop[2 * ((i + k) % k) + 1]] as const;
    const turns = Array.from({ length: k }, (_, i) => turn(...at(i - 1), ...at(i), ...at(i + 1)));
    const corner = turns.map((t, i) => [t, i]).filter(([t]) => Math.abs(t) > Math.PI / 5);
    const p = corner.flatMap(([, i]) => at(i)), r = area(p) / A;
    if (corner.length === 3 && r > 0.85 && r < 1.18) return out([...p, p[0], p[1]], 1);
    // The ellipse with the loop's own area, centre and spread (its second moments): a loop that keeps near it is one.
    let a2 = 0, cx = 0, cy = 0, ixx = 0, iyy = 0, ixy = 0;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, x0 = loopXy[2 * i], y0 = loopXy[2 * i + 1], x1 = loopXy[2 * j], y1 = loopXy[2 * j + 1], q = x0 * y1 - x1 * y0;
      a2 += q; cx += (x0 + x1) * q; cy += (y0 + y1) * q;
      ixx += (x0 * x0 + x0 * x1 + x1 * x1) * q; iyy += (y0 * y0 + y0 * y1 + y1 * y1) * q; ixy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * q;
    }
    cx /= 3 * a2; cy /= 3 * a2;
    const vxx = ixx / (6 * a2) - cx * cx, vyy = iyy / (6 * a2) - cy * cy, vxy = ixy / (12 * a2) - cx * cy;
    const mid = (vxx + vyy) / 2, d = Math.hypot((vxx - vyy) / 2, vxy), ra = 2 * Math.sqrt(Math.max(mid + d, 0)), rb = 2 * Math.sqrt(Math.max(mid - d, 0));
    if (!(ra > 0 && rb > 0)) return null;
    let th = Math.atan2(2 * vxy, vxx - vyy) / 2;
    const cs = Math.cos(th), sn = Math.sin(th);
    let worst = 0, sum = 0;
    for (let i = 0; i < m; i++) {
      const u = (loopXy[2 * i] - cx) * cs + (loopXy[2 * i + 1] - cy) * sn, v = -(loopXy[2 * i] - cx) * sn + (loopXy[2 * i + 1] - cy) * cs, e = Math.abs(Math.hypot(u / ra, v / rb) - 1);
      worst = Math.max(worst, e); sum += e;
    }
    if (worst > 0.25 || sum / m > 0.1) return null;
    if (near((th * 180) / Math.PI)) th = Math.round(th / (Math.PI / 2)) * (Math.PI / 2);
    const pts: number[] = [], C = Math.cos(th), S = Math.sin(th);
    for (let i = 0; i <= 48; i++) { const t = (i / 48) * 2 * Math.PI, u = ra * Math.cos(t), v = rb * Math.sin(t); pts.push(cx + u * C - v * S, cy + u * S + v * C); }
    return out(pts, 1);
  }
  const mc = c.length >> 1;
  // Open, one corner sharper than 75 degrees and arms of like length (the shorter at least 0.6 of the longer): a hairpin
  // or an accent, made even (equal arms, opening even about the middle). Arms between 0.35 and 0.6 (a check mark, a
  // lopsided hairpin) are left as drawn; a V with one long arm, or a line drawn back on itself, is neither.
  if (mc === 3) {
    const vx = c[2], vy = c[3], ax = c[0] - vx, ay = c[1] - vy, bx = c[4] - vx, by = c[5] - vy, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    const ang = la && lb ? Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) : 0, arms = Math.min(la, lb) / Math.max(la, lb, 1e-9);
    if (ang < (75 * Math.PI) / 180 && ang > (3 * Math.PI) / 180 && arms >= 0.35 && arms < 0.6) return null;
    if (ang < (75 * Math.PI) / 180 && ang > (3 * Math.PI) / 180 && arms >= 0.6) {
      const ux0 = ax / la + bx / lb, uy0 = ay / la + by / lb, ul = Math.hypot(ux0, uy0) || 1, ux = ux0 / ul, uy = uy0 / ul, h = ang / 2, L = (la + lb) / 2;
      const s = ux * ay - uy * ax >= 0 ? 1 : -1, rot = (t: number) => [vx + L * (ux * Math.cos(t) - uy * Math.sin(t)), vy + L * (ux * Math.sin(t) + uy * Math.cos(t))];
      return out([...rot(s * h), vx, vy, ...rot(-s * h)], 1);
    }
  }
  // Open and bowed one way, with no sharp corner, and clear of the line between its ends: a slur, made even.
  if (mc >= 3 && gap > diag * 0.6) {
    const nx = -(ey - sy) / gap, ny = (ex - sx) / gap;
    let most = 0, least = 0;
    for (let i = 0; i < n; i++) { const d = (xy[2 * i] - sx) * nx + (xy[2 * i + 1] - sy) * ny; most = Math.max(most, d); least = Math.min(least, d); }
    const bow = Math.abs(most) >= Math.abs(least) ? most : least, other = bow === most ? -least : most;
    let smooth = true;
    for (let i = 1; i + 1 < mc; i++) if (Math.abs(turn(c[2 * i - 2], c[2 * i - 1], c[2 * i], c[2 * i + 1], c[2 * i + 2], c[2 * i + 3])) > (70 * Math.PI) / 180) smooth = false;
    if (smooth && Math.abs(bow) > gap * 0.06 && Math.abs(other) < Math.abs(bow) * 0.15) {
      const qx = (sx + ex) / 2 + nx * bow * 2, qy = (sy + ey) / 2 + ny * bow * 2, pts: number[] = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24, u = 1 - t; pts.push(u * u * sx + 2 * u * t * qx + t * t * ex, u * u * sy + 2 * u * t * qy + t * t * ey); }
      return out(pts);
    }
  }
  return { kind: 'line' };
}
// ── Picking marks: the Select tool (#reader-select) ──
/** A box in PDF points. */
export interface Box { x0: number; y0: number; x1: number; y1: number }
/** How far typed text reaches from its point, at size `w`: to the right, and down to the middle of its last line. A letter is about half as wide as it is tall. */
const textSpan = (s: string | undefined, w: number): [number, number] => {
  const lines = (s ?? '').split('\n');
  return [Math.max(...lines.map(l => l.length)) * w * 0.55, (lines.length - 1) * w * LINE];
};
/** What a mark covers on the page, in PDF points: a line with its width, a stamp its box, text its lines. */
export function markBox(s: Stroke): Box {
  const xy = decodePts(s.pts);
  if (s.tool === 'st') { const b = stampBox(s.g, s.w) ?? { w: 0, h: 0 }; return { x0: xy[0] - b.w / 2, y0: xy[1] - b.h / 2, x1: xy[0] + b.w / 2, y1: xy[1] + b.h / 2 }; }
  if (s.tool === 'tx') { const [across, down] = textSpan(s.s, s.w); return { x0: xy[0], y0: xy[1] - s.w * 0.6, x1: xy[0] + across, y1: xy[1] + down + s.w * 0.6 }; }
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, r = s.tool === 'im' ? 0 : s.w / 2;
  if (s.tool === 'im') xy.splice(0, 4, ...corners(upright(xy, s.r), s.r));
  for (let i = 0; i + 1 < xy.length; i += 2) { b.x0 = Math.min(b.x0, xy[i] - r); b.x1 = Math.max(b.x1, xy[i] + r); b.y0 = Math.min(b.y0, xy[i + 1] - r); b.y1 = Math.max(b.y1, xy[i + 1] + r); }
  return b;
}
/** The box round several marks, or null for none. */
export function boxOf(list: readonly Stroke[]): Box | null {
  if (!list.length) return null;
  const bs = list.map(markBox);
  return { x0: Math.min(...bs.map(b => b.x0)), y0: Math.min(...bs.map(b => b.y0)), x1: Math.max(...bs.map(b => b.x1)), y1: Math.max(...bs.map(b => b.y1)) };
}
/** Is (x, y) inside the closed path `poly` ([x, y, x, y, ...])? Even-odd, so a lasso that crosses itself still works. */
export function inPoly(x: number, y: number, poly: readonly number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i + 1 < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i], poly[i + 1], poly[j], poly[j + 1]];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** The path a line or a shape is drawn along, as `drawStroke` draws it, its curves in short straight pieces. */
function inkPath(s: Stroke): number[] {
  const out: number[] = [], to = (x: number, y: number) => { out.push(x, y); }, none = () => {};
  const curve = (cx: number, cy: number, x: number, y: number) => {
    const [ax, ay] = out.slice(-2);
    for (let t = 0.25; t <= 1; t += 0.25) to(ax * (1 - t) ** 2 + 2 * cx * t * (1 - t) + x * t * t, ay * (1 - t) ** 2 + 2 * cy * t * (1 - t) + y * t * t);
  };
  drawStroke({ beginPath: none, moveTo: to, lineTo: to, quadraticCurveTo: curve, arc: to, closePath: none, stroke: none, fill: none } as unknown as Pen, s, decodePts(s.pts));
  return out;
}
/** Does the closed loop `poly` reach within `r` of the path `ink`, or hold any point of it? */
function reached(ink: readonly number[], poly: readonly number[], r: number): boolean {
  for (let i = 0; i + 1 < ink.length; i += 2) {
    const ax = ink[i], ay = ink[i + 1], bx = ink[i + 2] ?? ax, by = ink[i + 3] ?? ay;
    if (inPoly(ax, ay, poly)) return true;
    for (let j = 0, k = poly.length - 2; j + 1 < poly.length; k = j, j += 2) {
      const cx = poly[k], cy = poly[k + 1], dx = poly[j], dy = poly[j + 1];
      const side = (px: number, py: number, qx: number, qy: number, x: number, y: number) => (qx - px) * (y - py) - (qy - py) * (x - px);
      if (side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0) return true;
      if (Math.min(segDist(ax, ay, cx, cy, dx, dy), segDist(bx, by, cx, cy, dx, dy), segDist(cx, cy, ax, ay, bx, by), segDist(dx, dy, ax, ay, bx, by)) <= r) return true;
    }
  }
  return false;
}
/** The marks a lasso takes (#reader-select-part): every mark the loop encloses or touches any part of. A line or a shape by its
 *  drawn ink, its width counted; a filled shape, a stamp, words and a picture by all they cover. */
export function lassoed(list: readonly (readonly [string, Stroke])[], poly: readonly number[]): string[] {
  if (poly.length < 4) return [];
  const xs = poly.filter((_, i) => !(i % 2)), ys = poly.filter((_, i) => i % 2);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return list.filter(([, s]) => {
    const b = markBox(s);
    if (b.x0 > x1 || b.x1 < x0 || b.y0 > y1 || b.y1 < y0) return false; // nowhere near: most marks
    const line = s.tool !== 'st' && s.tool !== 'tx' && s.tool !== 'im';
    if (line && !s.f) return reached(inkPath(s), poly, s.w / 2);
    // What covers an area: the loop reaches its edge, or lies wholly inside it.
    const area = line ? inkPath(s) : s.tool === 'im' ? reaches(s) : [b.x0, b.y0, b.x1, b.y0, b.x1, b.y1, b.x0, b.y1];
    return reached([...area, area[0], area[1]], poly, 0) || inPoly(poly[0], poly[1], area);
  }).map(([id]) => id);
}
/** A mark moved by (dx, dy), then scaled by `k` and turned by `deg` about (cx, cy): its new points, its new width (kept in its
 *  tool's range) and, for a picture that was turned, its angle (null: upright again). A line turns point by point. A stamp and
 *  words go round with the rest and stay upright, to be read (#reader-twist). */
export function moved(s: Stroke, dx: number, dy: number, k = 1, cx = 0, cy = 0, deg = 0): { pts: string; w: number; r?: number | null } {
  if (s.tool === 'im') {
    // Never too small to be a picture, or it could not be drawn or taken again: smaller each time, it was gone.
    const [x0, y0, x1, y1] = upright(decodePts(s.pts), s.r), least = MIN_PICTURE / Math.min(x1 - x0, y1 - y0), by = Math.max(k, Math.min(1, least));
    const [mx, my] = turned(cx + ((x0 + x1) / 2 + dx - cx) * k, cy + ((y0 + y1) / 2 + dy - cy) * k, cx, cy, deg), hw = ((x1 - x0) * by) / 2, hh = ((y1 - y0) * by) / 2;
    const r = keptTurn((s.r ?? 0) + deg), c = corners([mx - hw, my - hh, mx + hw, my + hh], r);
    // Past the top or left edge it is brought back whole (#reader-pictures): points are kept at 0 or more, and a box cut
    // there would come back squashed.
    const sx = Math.max(0, -Math.min(c[0], c[2], c[4], c[6])), sy = Math.max(0, -Math.min(c[1], c[3], c[5], c[7]));
    return { pts: encodePts([c[0] + sx, c[1] + sy, c[4] + sx, c[5] + sy]), w: clampWidth(s.tool, s.w * k), ...(deg ? { r: r ?? null } : {}) };
  }
  const xy = decodePts(s.pts).map((v, i) => (i % 2 ? cy + (v + dy - cy) * k : cx + (v + dx - cx) * k)), w = clampWidth(s.tool, s.w * k);
  if (deg) {
    // Words are kept by the left end of their first line: it is their middle that goes round.
    const [hx, hy] = s.tool === 'tx' ? textSpan(s.s, w).map(v => v / 2) : [0, 0];
    for (let i = 0; i + 1 < xy.length; i += 2) { const [x, y] = turned(xy[i] + hx, xy[i + 1] + hy, cx, cy, deg); xy[i] = x - hx; xy[i + 1] = y - hy; }
  }
  return { pts: encodePts(xy), w };
}
/** A picture's points are read by the turn they were made with, so a write of one carries the other, changed or not: two devices
 *  then leave one whole picture or the other's, never the points of one under the turn of the other. */
export const pairOf = (s: Stroke, v: { r?: unknown }): { r?: number | null } => (s.tool === 'im' && v.r === undefined ? { r: s.r ?? null } : {});
/** The points a mark reaches to, [x, y, x, y, ...]: a line's own, or a picture's corners. */
export function reaches(s: Stroke): number[] {
  const xy = decodePts(s.pts);
  return s.tool === 'im' ? corners(upright(xy, s.r), s.r) : xy;
}
/** A mark for `heldTo`: a stamp and words by their middle and half their size, as they stay upright when the rest turns. */
export function partOf(s: Stroke): { xy: number[]; w?: number; h?: number } {
  if (s.tool !== 'st' && s.tool !== 'tx') return { xy: reaches(s) };
  const b = markBox(s);
  return { xy: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], w: (b.x1 - b.x0) / 2, h: (b.y1 - b.y0) / 2 };
}
/** A copy of a mark for a paste: a new time, moved by (dx, dy), never a tombstone. */
export function pasted(s: Stroke, dx: number, dy: number, t: number): Stroke {
  const { x: _gone, ...rest } = s;
  void _gone;
  return { ...rest, pts: moved(s, dx, dy).pts, t };
}

// ── Writes ──
/**
 * What one write changes in a page doc's `strokes`: a whole stroke (new),
 * `{ x: <ms> }` (erase), `{ x: null }` (bring back), `{ pts }` (moved), `{ w }` (sized), `{ color, a }` (recoloured;
 * `a: null` back to the tool's own),
 * or `null` (drop the entry).
 */
export type StrokePatch = Record<string, Stroke | { x: number | null } | Partial<Record<'pts' | 'w' | 'color' | 'a' | 's' | 'r', string | number | null>> | null>;

/**
 * The ONE shape a write takes, sent with `{ merge: true }`: `del` is
 * deleteField(). `sha256` only when the write keeps the marks on the open
 * copy (a new stroke, Keep). No `strokes` key at all when nothing in it
 * changes: an EMPTY map in a merge replaces the whole map, every stroke gone.
 * `on` (with `sha256`): the part's Storage path and its label, in words, so
 * the marks can be found again if the file is replaced under another name.
 */
export function pageWrite(patch: StrokePatch, del: unknown, sha256?: string, on?: { path: string; part?: string }): Record<string, unknown> {
  const strokes = Object.fromEntries(Object.entries(patch).map(([id, v]) => [id,
    v === null ? del : Object.fromEntries(Object.entries(v).map(([k, f]) => [k, f === null ? del : f]))]));
  const named = sha256 === undefined || !on ? {} : { path: on.path.slice(0, 500), ...(on.part ? { part: on.part.slice(0, 200) } : {}) };
  return { ...(sha256 === undefined ? {} : { sha256 }), ...named, ...(Object.keys(strokes).length ? { strokes } : {}) };
}

/** What Firestore's merge leaves: each named field set or removed, every other stroke untouched. */
export function applyPatch(strokes: StrokeMap | undefined, patch: StrokePatch): StrokeMap {
  const out: StrokeMap = { ...strokes };
  for (const [id, v] of Object.entries(patch)) {
    if (v === null) { delete out[id]; continue; }
    const was = out[id];
    const next: Record<string, unknown> = was && typeof was === 'object' ? { ...was } : {};
    for (const [k, f] of Object.entries(v)) { if (f === null) delete next[k]; else next[k] = f; }
    out[id] = next;
  }
  return out;
}

/**
 * What was written on one page doc and the Hub has not settled yet (#reader-fast-pen): each write in order, and what they come
 * to together. Firestore answers a write only once this device's own store has it, tens of milliseconds later and far more when
 * marks come fast, and every answer is the whole page: drawn as it came, it took the newest marks off the screen.
 */
export type Unheard = { sha256?: string; writes: readonly StrokePatch[]; strokes: StrokePatch };
const lay = (strokes: StrokePatch, patch: StrokePatch) => { for (const [id, v] of Object.entries(patch)) strokes[id] = (v && strokes[id] ? { ...strokes[id], ...v } : v) as StrokePatch[string]; };
export function addUnheard(was: Unheard | undefined, patch: StrokePatch, sha256 = was?.sha256): Unheard {
  const strokes: StrokePatch = { ...was?.strokes };
  lay(strokes, patch);
  return { sha256, writes: [...was?.writes ?? [], patch], strokes };
}
/** One write is settled, kept or refused: the listener's page is right about it, and only the others still lie over it. Never
 *  sooner: an answer that looks like the newest value may be older than a write still waiting (a mark moved and put back). */
export function settleUnheard(w: Unheard, patch: StrokePatch): Unheard | undefined {
  const writes = w.writes.filter(p => p !== patch), strokes: StrokePatch = {};
  for (const p of writes) lay(strokes, p);
  return writes.length ? { ...w, writes, strokes } : undefined;
}

// ── Size: a page doc stays well under Firestore's 1 MiB ──
export const MAX_DOC_BYTES = 600_000;
/**
 * Firestore also caps a document's INDEX entries: 40,000 of them, 8 MiB in
 * all. Unless the `strokes` field is exempted from indexing (AISO's is:
 * firestore.aiso.indexes.json) every stroke costs about 14 entries (two for
 * the stroke, two for each of its fields) of some 300 bytes each plus the
 * values, so the byte budget runs out near 2,000 strokes. 1,000 stays well
 * inside it in a project that forgot the exemption.
 */
export const MAX_DOC_STROKES = 1000;
/** An erased stroke stays at least this long (30 days) before a full doc may drop it. */
export const TOMBSTONE_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** A page's docs, in the order they fill: `<page>`, then `<page>b`. */
export const SPILLS = ['', 'b'] as const;
export type Spill = typeof SPILLS[number];

const entryBytes = (id: string, s: unknown) => id.length + 64 + (isStroke(s) ? s.pts.length + (s.s?.length ?? 0) * 3 : JSON.stringify(s ?? null).length);
export const strokeBytes = (id: string, s: Stroke) => entryBytes(id, s);
export const docBytes = (strokes: StrokeMap | undefined) => Object.entries(strokes ?? {}).reduce((n, [id, s]) => n + entryBytes(id, s), 0);

/**
 * Which of a page's docs takes a new stroke of `bytes`: the first with room.
 * A full doc first lets go of strokes erased more than a week ago (`drop`).
 * `null`: the page is full.
 */
export function placeStroke(docs: readonly (StrokeMap | undefined)[], bytes: number, now: number): { spill: Spill; drop: string[] } | null {
  for (let i = 0; i < SPILLS.length; i++) {
    const m = docs[i] ?? {};
    const fits = (map: StrokeMap) => Object.keys(map).length < MAX_DOC_STROKES && docBytes(map) + bytes <= MAX_DOC_BYTES;
    if (fits(m)) return { spill: SPILLS[i], drop: [] };
    const drop = Object.entries(m).filter(([, s]) => isStroke(s) && s.x !== undefined && now - s.x > TOMBSTONE_KEEP_MS).map(([id]) => id);
    if (drop.length && fits(Object.fromEntries(Object.entries(m).filter(([id]) => !drop.includes(id))))) return { spill: SPILLS[i], drop };
  }
  return null;
}

// ── Which part and page a reader page is ──
/** One part inside what the reader shows: its Storage path, the sha256 of the
 *  copy that is open, the reader page it starts on (from 1) and its pages. */
export interface PartSpan { path: string; sha256: string; start: number; count: number; part?: string }
export interface PageRef { path: string; sha256: string; page: number }

/** What the reader is told so it can keep marks: whose they are (a player's
 *  personnelId, or staffOwnerId) and which part each of its pages is.
 *  A seat (#reader-layers, layers.ts) is the shared layer this person writes
 *  on ONE part: which layer, the id and name they publish under, and
 *  `grant`, which asks the Hub to let a Send through (a Section writer;
 *  false is a refusal, a throw is no answer). `layerFor` gives the seat by
 *  the part's path, so a book holds one on some of its parts and none on
 *  others; it is asked on every draw, so give it a table made as the part
 *  opens, not a search. `layer`: the same seat on every part here (a single
 *  part opened from Repertoire). */
export interface LayerSeat { kind: 'o' | 's'; by: string; name: string; grant?: (path: string) => Promise<boolean> }
export interface ReaderMarks { ownerId: string; parts: PartSpan[]; layer?: LayerSeat; layerFor?: (path: string) => LayerSeat | undefined }

/** A single part: every reader page is that part's page. */
export const wholePart = (path: string, sha256: string, part?: string): PartSpan[] => [{ path, sha256, start: 1, count: Infinity, ...(part ? { part } : {}) }];

/** A part's name in words, written with its marks (`part`): the piece, then the part. A Storage path names a file; this names the music. */
export const partWords = (pieceTitle: string, label: string): string => `${pieceTitle}: ${label}`;

/** A concert book's parts, in order, with their page counts. A TACET page has no path: it takes no marks. */
export function bookSpans(entries: readonly { path?: string; sha256?: string; pages: number; part?: string }[]): PartSpan[] {
  const out: PartSpan[] = [];
  let start = 1;
  for (const e of entries) {
    if (e.path) out.push({ path: e.path, sha256: e.sha256 ?? '', start, count: e.pages, ...(e.part ? { part: e.part } : {}) });
    start += e.pages;
  }
  return out;
}

/** One piece of a book (#book-pieces): its title and the reader page it begins on. Never stored: the reader lists it from the book's own entries. */
/** `no`: its number in the concert's program (#concert-front), when the book does not hold every piece; 0 for none. */
export interface BookPiece { title: string; at: number; composer?: string; no?: number }

/** Which piece reader page `n` is in: its index in `pieces`, or -1 before the first one. */
export const pieceAt = (pieces: readonly BookPiece[], n: number): number => pieces.reduce((c, p, i) => (p.at <= n ? i : c), -1);

/**
 * A book's pieces, in the order the book runs, each at its first reader page. Entries are the same ones `bookSpans`
 * takes, each with the title of its piece (`piece`); a TACET entry has one too, so a piece the player sits out is there,
 * at its TACET page. Parts of one piece that run together (a flute and its piccolo) are one piece. An entry with no
 * title takes its pages and starts nothing. ponytail: two pieces with one title side by side read as one piece.
 */
export function pieceStarts(entries: readonly { pages: number; piece?: string; composer?: string }[]): BookPiece[] {
  const out: BookPiece[] = [];
  let start = 1;
  for (const e of entries) {
    if (e.piece && out[out.length - 1]?.title !== e.piece) out.push({ title: e.piece, at: start, ...(e.composer ? { composer: e.composer } : {}) });
    start += e.pages;
  }
  return out;
}

/** The part and its own page number behind reader page `n`, or null (a TACET page). */
export function pageRef(spans: readonly PartSpan[], n: number): PageRef | null {
  const s = spans.find(p => n >= p.start && n < p.start + p.count);
  return s ? { path: s.path, sha256: s.sha256, page: n - s.start + 1 } : null;
}

// ── Score view (#reader-score-view): two pages side by side ──
/** The reader pages on screen at page `n` of `pages`: n alone, or with `two`, n and the next beside it (a last odd page alone, on the left). */
export const spreadPages = (n: number, pages: number, two: boolean, starts: readonly number[] = []): number[] => (two && n < pages && !starts.includes(n + 1) ? [n, n + 1] : [n]);
/** Where a turn `by` lands from page `n`: a page, or with two showing two pages. Never before page 1; forward from the last spread stays.
 *  `starts` are the pages pieces begin on: a spread never crosses one (the last page of a piece shows alone), and a turn back lands on the
 *  piece's own spread start (pairs count from the piece's first page). `single`: one page a turn, back by the same steps as forward. */
export const turnLands = (n: number, pages: number, by: 1 | -1, two: boolean, starts: readonly number[] = [], single = false): number => {
  const last = spreadPages(n, pages, two, starts).at(-1) ?? n;
  // One of the two at a time: the right page becomes the left one, until the piece's last page shows at the right.
  if (by > 0) return last >= pages ? n : single && !starts.includes(last + 1) ? n + 1 : last + 1;
  if (n <= 1) return 1;
  if (!two || (single && !starts.includes(n))) return n - 1;
  const p = n - 1, s = starts.reduce((c, x) => (x <= p && x > c ? x : c), 1);
  if (single) return Math.max(s, p - 1);
  return s + Math.floor((p - s) / 2) * 2;
};
/** A share of the page canvas: columns `x0`..`x1` (all of it when absent) and rows `y0`..`y1`, as 0..1 of its width and height. */
export interface Share { x0?: number; x1?: number; y0: number; y1: number }
/** The share a point of the canvas (`fx`,`fy` as 0..1 of it) falls in; the left one on a shared edge. */
export const regionAt = <T extends Share>(list: readonly T[], fx: number, fy: number): T | undefined =>
  list.find(q => fx >= (q.x0 ?? 0) && fx <= (q.x1 ?? 1) && fy >= q.y0 && fy < q.y1);

// ── Pen or finger (#pen-finger, Grant 2026-12-18): who writes and who moves the page ──
/** A finger down this soon after the stylus is the hand that holds it: not a tap or a swipe. Tune by feel. */
export const PALM_MS = 500;
/** Where a stylus is in use, a finger turns the page only on a clean tap: down and up inside this long, and
 *  nearly still. A web page is told nothing about palms. Starting values: tune them on a real iPad. */
export const TAP_MS = 250;
/** ...and a swipe that turns is over inside this long. */
export const SWIPE_MS = 600;
/**
 * What a pointer going down on a part does: write (`ink`), move the page (`move`: drag, scroll, a swipe or a
 * side tap to turn, pinch), or nothing (`none`); and whether the stroke a finger is drawing right now is dropped.
 *  1. A stylus and a finger both write, and no button but Mark is needed: the stylus at any time, a finger while marking.
 *  2. Once a stylus has been on the page, it writes and the hand moves the page. A finger down while it draws is the
 *     hand holding it, and does nothing (the reader's PALM_MS and `handTurns` keep a resting palm from turning too).
 *  3. With no stylus seen, one finger writes. A second finger moves, zooms or turns, and drops what the first started.
 *  4. The stylus landing drops a finger's stroke too (it was a palm), and holds for the rest of that reading: the
 *     reader keeps it while the part is open, never on the device, so a finger always writes again on the next opening.
 * `kind`: the pointerType. `fingers`: touches down, this one counted. `marking`: Mark is on (never in concert mode).
 * `drawing`: the pointerType of the stroke being drawn now, if any. A mouse writes while marking.
 */
export function pointerRole(kind: string, fingers: number, penSeen: boolean, marking: boolean, drawing?: string): { role: 'ink' | 'move' | 'none'; drop: boolean } {
  const drop = drawing === 'touch';
  if (kind === 'pen') return { role: 'ink', drop };
  if (kind === 'touch' && drawing === 'pen') return { role: 'none', drop: false };
  return { role: marking && (kind !== 'touch' || (fingers === 1 && !penSeen)) ? 'ink' : 'move', drop };
}
/** A finger lifts where a stylus is in use (rule 2): what may it turn the page with? Down within PALM_MS of the
 *  stylus, or held past SWIPE_MS, it is a palm: nothing. A quick still touch may tap; anything else only swipe. */
export const handTurns = (sincePen: number, held: number, moved: boolean): 'tap' | 'swipe' | null =>
  sincePen < PALM_MS || held > SWIPE_MS ? null : !moved && held <= TAP_MS ? 'tap' : 'swipe';

/** How far ahead of the pen its line is ever drawn, in CSS pixels: about 2 mm on an iPad. */
export const AHEAD_PX = 12;
/**
 * The line drawn a little ahead of the pen, to where the browser says it goes next (#reader-pen-lag): the screen shows a page a
 * moment late, so without this the ink trails the tip. `xy`: the line, its tip last; `now` and `was`: how far the pen came in
 * this event and in the one before; `guess`: the browser's points. Never farther than the pen has just come, less as it slows
 * or turns, and nothing at a sharp turn, so no hook shows there and next to nothing is taken back at the lift. Never kept.
 */
export function aheadOf(xy: readonly number[], now: readonly [number, number], was: readonly [number, number], guess: readonly number[], most: number): number[] {
  const step = Math.hypot(...now), before = Math.hypot(...was), out: number[] = [];
  if (!step || !before) return out;
  const bend = (now[0] * was[0] + now[1] * was[1]) / (step * before);
  let left = Math.min(step, (step * step) / before, most) * Math.max(0, 2 * bend - 1);
  let x = xy[xy.length - 2], y = xy[xy.length - 1];
  for (let i = 0; i + 1 < guess.length && left > 0; i += 2) {
    const dx = guess[i] - x, dy = guess[i + 1] - y, d = Math.hypot(dx, dy);
    if (!d) continue;
    // A guess that leaves the way the pen is going is no guess of this pen's.
    if (dx * now[0] + dy * now[1] < 0.5 * d * step) break;
    const share = Math.min(1, left / d);
    x += dx * share; y += dy * share; left -= d;
    out.push(x, y);
  }
  return out;
}

// ── Pen test (#pen-test): what the page was sent while one line was drawn ──
/** One line as the page received it: `n` pen points (the first one counted) in `events` pointer events between `t0`
 *  and `t1` (ms), `paint` ms spent drawing it as it grew in `draws` drawings, and the farthest it was drawn ahead of
 *  the tip (CSS px). `wait`: ms from the pen moving to its ink being drawn, added up; `late`: the longest of those, over the short lines just before too. */
export interface PenTally { n: number; events: number; t0: number; t1: number; paint: number; draws: number; ahead: number; wait: number; late: number }
/** The pen test's numbers for that line: points and events a second, ms a drawing, and ms from the pen to the ink, usual and longest.
 *  Null: a line under a quarter of a second (a dot, a flick) is too short to say. */
export const penRate = (t: PenTally): { points: number; events: number; paintMs: number; ahead: number; waitMs: number; lateMs: number } | null => {
  const s = (t.t1 - t.t0) / 1000;
  return t.n < 2 || !(s >= 0.25) ? null
    : { points: Math.round((t.n - 1) / s), events: Math.round(t.events / s), paintMs: Math.round((t.paint / Math.max(t.draws, 1)) * 10) / 10, ahead: Math.round(t.ahead),
      waitMs: Math.round(t.wait / Math.max(t.draws, 1)), lateMs: Math.round(t.late) };
};
// ── Where the marking tools sit (#reader-toolbar, Newzik's draggable toolbar) ──
/** A box on the screen, in CSS pixels. */
export interface ScreenBox { x: number; y: number; w: number; h: number }
// They go up and down only, in the middle across. Their place is one number, how far down the free room they sit: 0 is
// against the top edge, 1 the bottom, so tools on an edge stay on it when the device turns.
/** Where they start: along the bottom of the page. */
export const BAR_START = 1;
/** The shape the place is kept in on the device. A kept place of any other version is read as BAR_START. */
export const BAR_VERSION = 2;
/** The tools stay this far inside their room. */
export const BAR_EDGE = 4;
/** Tools let go moving at least this fast, in points a second, are thrown (#reader-throw): they go all the way to the edge
 *  they were headed for. Slower, they stay where they were let go. (Newzik throws at 1,440 and not at 120.) */
export const BAR_THROW = 500;
/** Slower than a throw, the tools take hold of an edge this near (#reader-bar-edge), the finger still down, and of no more
 *  than a quarter of the way between the edges, so a small screen keeps a middle. */
export const BAR_PULL = 90;
/** A press on the grip moves the tools only once it has gone this far; less is a tap, which opens the grip's menu. */
export const BAR_LIFT = 6;
/** A panel opens this far from the tools. */
export const BAR_GAP = 6;
/** An arrow key on the grip moves the tools this far (with Shift, four times as far). */
export const BAR_STEP = 16;
/** The area the tools may sit in: the gap the bars leave (beside a score, the page's own pane) within the screen's safe area (clear of the notch and the home
 *  bar), BAR_EDGE in from each side. Never less than nothing. */
export function barArea(stage: ScreenBox, safe: ScreenBox): ScreenBox {
  const x = Math.max(stage.x, safe.x) + BAR_EDGE, y = Math.max(stage.y, safe.y) + BAR_EDGE;
  const r = Math.min(stage.x + stage.w, safe.x + safe.w) - BAR_EDGE, b = Math.min(stage.y + stage.h, safe.y + safe.h) - BAR_EDGE;
  return { x, y, w: Math.max(0, r - x), h: Math.max(0, b - y) };
}
/** Tools whose top is put at `y`, held wholly inside the area. Too tall to fit, they start at its top and scroll. */
export const barKeep = (y: number, size: { h: number }, area: ScreenBox) => Math.min(Math.max(y, area.y), area.y + Math.max(0, area.h - size.h));
/** Where the tools are under a finger that puts their top at `y`, moving at `speed` points a second: on an edge that is
 *  near, unless it is fast enough to be a throw. Off it in this drag (`was`, where they were a moment ago), it takes hold
 *  again only at half that speed: a shaky hand near the line would throw them back and forth. */
export function barHeld(y: number, speed: number, size: { h: number }, area: ScreenBox, was?: number): number {
  const top = area.y, low = barKeep(Infinity, size, area), at = barKeep(y, size, area), near = Math.min(BAR_PULL, (low - top) / 4);
  const fast = was === undefined || was === top || was === low ? BAR_THROW : BAR_THROW / 2;
  return Math.abs(speed) >= fast ? at : at - top <= near ? top : low - at <= near ? low : at;
}
/** Is `y` near enough to an edge to be taken by it, and not on it? Tools picked up or caught there stay under the finger (`loose`)
 *  until they have been on the edge or clear of it: no edge takes them back from where they were put or caught. */
export const barLoose = (y: number, size: { h: number }, area: ScreenBox) => Math.abs(barHeld(y, 0, size, area) - barKeep(y, size, area)) > BAR_LIFT;
/** Where the tools sit for a place: their top left corner, in the middle across and wholly inside the area. */
export const barAt = (at: number, area: ScreenBox, size: { w: number; h: number }) =>
  ({ x: area.x + Math.max(0, area.w - size.w) / 2, y: area.y + at * Math.max(0, area.h - size.h) });
/** The place of tools whose top is at `y`. With no room to move, where they start. */
export function barPlace(y: number, size: { h: number }, area: ScreenBox): number {
  const free = area.h - size.h;
  return free > 0 ? Math.round(Math.min(1, Math.max(0, (y - area.y) / free)) * 1e4) / 1e4 : BAR_START;
}
/** Where tools let go with their top at `y` come to rest: `speed` is the finger's or the Pencil's, down the page, in points a
 *  second. Thrown, they carry on to the edge they were headed for; else they stay, or take the edge that is near (not when `loose`). */
export const barLand = (y: number, speed: number, size: { h: number }, area: ScreenBox, loose = false): number =>
  barHeld(Math.abs(speed) < BAR_THROW ? y : speed > 0 ? Infinity : -Infinity, loose ? Infinity : speed, size, area);
/** The edge tools at a place rest against, in a word; '' anywhere between. */
export const barEdge = (at: number): 'top' | 'bottom' | '' => (at === 0 ? 'top' : at === 1 ? 'bottom' : '');
/** A kept place read back: BAR_START for anything this version did not write (an older one could be docked in the bar under
 *  the page, or down a side; both are gone). */
export function barPlaceOf(v: unknown): number {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return o.v === BAR_VERSION && typeof o.at === 'number' && Number.isFinite(o.at) ? Math.min(1, Math.max(0, o.at)) : BAR_START;
}
/** What is kept on the device for a place. */
export const barKept = (at: number) => ({ v: BAR_VERSION, at });
/** The room a panel (Color, the stamps, Select's actions, the grip's menu) opens into: above the tools or below them,
 *  whichever has more. `x`,`y` is the point the panel hangs from: the middle of the room's edge by the tools. */
export function barRoom(y: number, size: { h: number }, area: ScreenBox): { open: 'up' | 'down'; x: number; y: number; w: number; h: number } {
  const above = y - BAR_GAP - area.y, below = area.y + area.h - (y + size.h + BAR_GAP), x = area.x + area.w / 2;
  return below > above ? { open: 'down', x, y: y + size.h + BAR_GAP, w: area.w, h: Math.max(0, below) } : { open: 'up', x, y: y - BAR_GAP, w: area.w, h: Math.max(0, above) };
}

/** The marks were made on another copy of this part (it was replaced since). Unknown hashes never say so. */
export const madeOnOlderCopy = (marksSha: unknown, openSha: string): boolean =>
  typeof marksSha === 'string' && !!marksSha && !!openSha && marksSha !== openSha;

// ── Where a page's marks live ──
/** The part's key: 40 hex of the sha256 of its Storage path (as partLockKey, functions/src/partReplace.ts). */
export async function markKey(path: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path)));
  return Array.from(d, b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}
export const staffOwnerId = (uid: string) => `staff:${uid}`;
export const pagesPath = (ownerId: string, key: string) => `markings/${ownerId}/parts/${key}/pages`;
export const pageDocId = (page: number, spill: Spill = '') => `${page}${spill}`;

// ── Drawing ──
/** The slice of a canvas context a stroke needs (a real one, or the selfcheck's). */
type Pen = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'bezierCurveTo' | 'closePath' | 'stroke' | 'arc' | 'fill' | 'fillText'
  | 'lineWidth' | 'lineCap' | 'lineJoin' | 'strokeStyle' | 'fillStyle' | 'globalAlpha' | 'font' | 'textAlign' | 'textBaseline'>;

/** The box a stamp is drawn in, in PDF points, centred on its point: its glyph's, or its words' (letters about half as wide as tall). */
export function stampBox(g: unknown, size: number): { w: number; h: number } | null {
  const d = stampOf(g);
  if (!d) return null;
  if (d.t !== undefined) { const px = size * WORDS; return { w: Math.max(1, d.t.length) * px * 0.48, h: px * 0.9 }; }
  const k = emOf(g, size);
  return { w: (d.w ?? 0) * k, h: (d.h ?? 0) * k };
}

/**
 * Draw one stamp, `size` its stored size, centred on (x, y). A sign is its Bravura outline, filled (moveTo, lineTo
 * and the two curves: the office's batch print draws the same calls in PDF operators); words are italic letters.
 */
export function drawGlyph(ctx: Pen, g: Glyph, x: number, y: number, size: number, paint: string, alpha = 1): void {
  const d = stampOf(g);
  if (!d) return;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ctx.fillStyle = paint;
  ctx.beginPath();
  if (d.t !== undefined) {
    ctx.font = `italic ${size * WORDS}px "Times New Roman", Times, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.t, x, y);
    return;
  }
  const k = emOf(g, size);
  for (const [, c, args] of (d.d ?? '').matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const n = args.split(/[ ,]/).filter(Boolean).map(v => Number(v) * k);
    if (c === 'M') ctx.moveTo(x + n[0], y + n[1]);
    else if (c === 'L') ctx.lineTo(x + n[0], y + n[1]);
    else if (c === 'Q') ctx.quadraticCurveTo(x + n[0], y + n[1], x + n[2], y + n[3]);
    else if (c === 'C') ctx.bezierCurveTo(x + n[0], y + n[1], x + n[2], y + n[3], x + n[4], y + n[5]);
    else ctx.closePath();
  }
  ctx.fill();
}

/**
 * Where a picture of a page's marks goes in the PDF itself (#reader-marked-pdf).
 * Marks are kept in the page AS SHOWN: its crop box, turned by its /Rotate,
 * from the top left. A PDF draws from the bottom left of the unturned page.
 * `width` and `height` are the shown page's; `x`, `y` and `rotate` (degrees,
 * anticlockwise about that point) place the picture's bottom left corner.
 */
export function overlayPlace(rotation: number, box: { x: number; y: number; width: number; height: number }) {
  const r = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  const turned = r === 90 || r === 270;
  return {
    x: box.x + (r === 90 || r === 180 ? box.width : 0),
    y: box.y + (r === 180 || r === 270 ? box.height : 0),
    width: turned ? box.height : box.width,
    height: turned ? box.width : box.height,
    rotate: r,
  };
}

/**
 * The page as a reader shows it, before its turn: the crop box inside the
 * media box, whichever way round each was written. Null when nothing is left.
 * One answer for the marked copy a device makes (markedPdf.ts) and the batch
 * the Hub prints (functions/src/sectionPrint.ts).
 */
export function shownBox(crop: PdfBox, media: PdfBox): PdfBox | null {
  const lo = (b: PdfBox, d: 'x' | 'y') => Math.min(b[d], b[d] + (d === 'x' ? b.width : b.height));
  const hi = (b: PdfBox, d: 'x' | 'y') => Math.max(b[d], b[d] + (d === 'x' ? b.width : b.height));
  const x = Math.max(lo(crop, 'x'), lo(media, 'x')), y = Math.max(lo(crop, 'y'), lo(media, 'y'));
  const width = Math.min(hi(crop, 'x'), hi(media, 'x')) - x, height = Math.min(hi(crop, 'y'), hi(media, 'y')) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}
interface PdfBox { x: number; y: number; width: number; height: number }

/** What drawing a mark needs: a kept stroke, or the one being drawn. */
export type Mark = Pick<Stroke, 'tool' | 'color' | 'w'> & Partial<Pick<Stroke, 'g' | 's' | 'a' | 'k' | 'f' | 'r'>>;
/** Draw one stroke, one stamp (`g`) or one line of text (`s`), at the points `xy`. The context is already scaled so one unit is one PDF point.
 *  `ink`: drawn in this colour whatever pen made it (a shared layer's, #reader-layers). White-out never is: it is `paper`, the colour of the page it covers. */
export function drawStroke(ctx: Pen, m: Mark, xy: readonly number[], ink?: string, paper = PAPER): void {
  const { tool, w } = m, a = alphaOf(m);
  // A picture's bytes are the reader's to draw (#reader-pictures); here, with none, a frame shows where it is.
  if (tool === 'im') {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = corners(upright(xy, m.r), m.r);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#9ca3af';
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
    ctx.moveTo(x0, y0); ctx.lineTo(x2, y2); ctx.moveTo(x1, y1); ctx.lineTo(x3, y3);
    ctx.stroke();
    return;
  }
  if (tool === 'st') {
    if (m.g) drawGlyph(ctx, m.g, xy[0], xy[1], w, ink ?? paintOf(tool, m.color), a);
    return;
  }
  if (tool === 'tx') {
    ctx.globalAlpha = a;
    ctx.fillStyle = ink ?? paintOf(tool, m.color);
    ctx.font = `${w}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (m.s) m.s.split('\n').forEach((l, i) => { ctx.fillText(l, xy[0], xy[1] + i * w * LINE); });
    return;
  }
  const paint = tool === 'wo' ? paper : ink ?? paintOf(tool, m.color);
  ctx.globalAlpha = a;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = w;
  ctx.strokeStyle = ctx.fillStyle = paint;
  ctx.beginPath();
  // A dot, however often the pen said it was there (it presses harder and lighter): Safari draws nothing for a line of no length (#reader-fast-pen).
  if (xy.every((v, i) => v === xy[i % 2])) {
    ctx.arc(xy[0], xy[1], w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.moveTo(xy[0], xy[1]);
  // A shape: straight from point to point, its corners kept; filled, then outlined so its edge is as wide as the pen.
  if (m.k || m.f) {
    for (let i = 2; i + 1 < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
    // A filled shape is filled only: an outline over a see-through fill would draw a darker rim, and the same shape must
    // not grow by half a line when its opacity reaches 100%.
    if (m.f) { ctx.closePath(); ctx.fill(); return; }
    ctx.stroke();
    return;
  }
  // Through the middle of each pair, so corners between samples are round.
  for (let i = 2; i < xy.length - 2; i += 2) {
    const mx = (xy[i] + xy[i + 2]) / 2, my = (xy[i + 1] + xy[i + 3]) / 2;
    // Where the line turns back on itself the sample is a corner, not a curve: Safari's canvas leaves
    // a hole in a wide stroke at a hairpin curve (the gaps in a highlighter line on an iPad, Dec 2026).
    if ((xy[i] - xy[i - 2]) * (xy[i + 2] - xy[i]) + (xy[i + 1] - xy[i - 1]) * (xy[i + 3] - xy[i + 1]) < 0) {
      ctx.lineTo(xy[i], xy[i + 1]);
      ctx.lineTo(mx, my);
    } else ctx.quadraticCurveTo(xy[i], xy[i + 1], mx, my);
  }
  ctx.lineTo(xy[xy.length - 2], xy[xy.length - 1]);
  ctx.stroke();
}

/** How much of the page's width, at each side, a tap turns (#tap-zones; Grant, 2026-12-31): a quarter, so the middle is half. */
export const SIDE_ZONE = 0.25;
