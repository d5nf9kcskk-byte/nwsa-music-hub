/** Where things go round the marks Select holds (#reader-select-menu). Pure. */
import { spun, toPart, type Laid } from './pagePoints.ts';

export interface Rect { l: number; t: number; r: number; b: number }

/** Two fingers need this much room to be put on what is held, in screen pixels: a smaller box counts as this large. */
export const TWIST_ROOM = 96;
const GAP = 14;
/** The round handle reaches this far under the box's corner. */
const HANDLE = 40;
const within = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/** The menu beside the marks, all in screen pixels: over their top right, under them when there is no room above, and
 *  always whole inside `room` (the page between the bars). Off the room two fingers need, or the upper one lands on it. */
export function menuPlace(box: Rect, w: number, h: number, room: Rect): { left: number; top: number } {
  const left = within(box.r - w / 2, room.l + 8, room.r - w - 8);
  const mid = (box.t + box.b) / 2, above = Math.min(box.t, mid - TWIST_ROOM / 2) - GAP - h, below = Math.max(box.b + HANDLE, mid + TWIST_ROOM / 2) + GAP;
  const top = above >= room.t + 8 ? above : below + h <= room.b - 8 ? below : room.t + 8;
  return { left: Math.round(left), top: Math.round(top) };
}

/** `room` less the marking tools that lie over it (`bar`): the side of them the marks are on, unless that side is too thin. */
export function clearOf(room: Rect, bar: Rect | undefined, box: Rect): Rect {
  if (!bar || bar.b <= room.t || bar.t >= room.b || bar.r <= room.l || bar.l >= room.r) return room;
  const over = { ...room, b: bar.t }, under = { ...room, t: bar.b }, tall = (r: Rect) => r.b - r.t;
  const [near, far] = box.t + box.b < bar.t + bar.b ? [over, under] : [under, over];
  return tall(near) >= 180 || tall(near) >= tall(far) ? near : far;
}

type Pt = readonly [number, number];
export interface Twist { dx: number; dy: number; k: number; deg: number; cx: number; cy: number }
/** Turning begins past this, and is counted from there: two fingers that only spread never tilt what they hold. */
export const TURN_FROM = 4;

/** What two fingers did, from where they landed (a, b) to where they are (c, d): move by (dx, dy), then size by `k` and turn
 *  by `deg` (clockwise on the page) about (cx, cy), the middle between them. */
export function twist(a: Pt, b: Pt, c: Pt, d: Pt): Twist {
  const cx = (c[0] + d[0]) / 2, cy = (c[1] + d[1]) / 2;
  const was = Math.hypot(b[0] - a[0], b[1] - a[1]), now = Math.hypot(d[0] - c[0], d[1] - c[1]);
  const raw = ((Math.atan2(d[1] - c[1], d[0] - c[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])) * 180) / Math.PI;
  const turn = raw > 180 ? raw - 360 : raw <= -180 ? raw + 360 : raw;
  return {
    dx: cx - (a[0] + b[0]) / 2, dy: cy - (a[1] + b[1]) / 2,
    k: was > 0 ? within(now / was, 0.2, 5) : 1,
    deg: Math.sign(turn) * Math.max(0, Math.abs(turn) - TURN_FROM),
    cx, cy,
  };
}

/** One mark as `heldTo` has it: its points; or, for one that stays upright (a stamp, words), its middle and half its size. */
export interface Part { xy: readonly number[]; w?: number; h?: number }

/**
 * The same, held to the page: never larger than it, and never past an edge. Points are kept at 0 or more, so what went over
 * the top or the left would come back squashed. `parts`: the marks held. `page`: what the reader shows of the page
 * (trimmed margins are not); `room`: the part of it in sight (half of it, in a half turn), which is kept to by all that fits it.
 * `stays`: what was past an edge already may stay there. Not for a paste: where it was copied from says nothing of here.
 */
export function heldTo(parts: readonly Part[], t: Twist, page: Rect, room: Rect = page, stays = true): Twist {
  const a = (t.deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  /** The box round `ps` once `q` is done to them. */
  const round = (q: Twist, ps = parts): Rect => {
    const a = (q.deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const b = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    for (const { xy, w = 0, h = 0 } of ps) for (let i = 0; i + 1 < xy.length; i += 2) {
      const x = (xy[i] + q.dx - q.cx) * q.k, y = (xy[i + 1] + q.dy - q.cy) * q.k, px = q.cx + x * c - y * s, py = q.cy + x * s + y * c;
      b.l = Math.min(b.l, px - w * q.k); b.r = Math.max(b.r, px + w * q.k); b.t = Math.min(b.t, py - h * q.k); b.b = Math.max(b.b, py + h * q.k);
    }
    return b;
  };
  const was = round({ dx: 0, dy: 0, k: 1, deg: 0, cx: 0, cy: 0 });
  const wide = (r: Rect): Rect => (stays ? { l: Math.min(r.l, was.l), t: Math.min(r.t, was.t), r: Math.max(r.r, was.r), b: Math.max(r.b, was.b) } : r);
  const most = wide(page), near = wide(room), full = round(t);
  const k = t.k * Math.min(1, (most.r - most.l) / Math.max(full.r - full.l, 1e-6), (most.b - most.t) / Math.max(full.b - full.t, 1e-6)), b = round({ ...t, k });
  // How far to push [lo, hi] so it is in the part in sight, or, too long for that, on the page.
  const push = (lo: number, hi: number, n0: number, n1: number, m0: number, m1: number) => { const [a0, a1] = hi - lo <= n1 - n0 ? [n0, n1] : [m0, m1]; return Math.max(a0 - lo, 0) || Math.min(a1 - hi, 0); };
  // Moved before it is sized and turned, so the nudge goes back through both.
  let nx = push(b.l, b.r, near.l, near.r, most.l, most.r), ny = push(b.t, b.b, near.t, near.b, most.t, most.b);
  // A stamp may hang over the top or the left, where it was; the points of a line with it may not, or they are cut flat there.
  const cut = round({ ...t, k }, parts.filter(p => p.w === undefined));
  nx += Math.max(0, -cut.l - nx); ny += Math.max(0, -cut.t - ny);
  return { ...t, k, dx: t.dx + (nx * c + ny * s) / k, dy: t.dy + (ny * c - nx * s) / k };
}

/** `heldTo` for a page as it lies in the view (#reader-straighten). What shows of a turned page is not square to the paper, so
 *  the marks are held to the one and the other in turn. The paper comes last: past its top or left no point can be kept. */
export function heldOn(g: Laid, parts: readonly Part[], t: Twist, stays = true): Twist {
  const { width: w, height: h } = g.size, tall = Math.min(h, g.tall ?? h), l = g.ox ?? 0, top = g.oy ?? 0;
  if (!g.r || !g.paper) return heldTo(parts, t, { l, t: top, r: l + w, b: top + tall }, { l, t: top + g.y0 * h, r: l + w, b: top + g.y1 * h }, stays);
  // Far from 0, which `heldTo` takes for the paper's own edge.
  const FAR = 1e5, at = (x: number, y: number) => toPart(g, x, y).map(v => v + FAR) as [number, number];
  const lain = parts.map(p => ({ ...p, xy: Array.from({ length: p.xy.length >> 1 }, (_, i) => at(p.xy[2 * i], p.xy[2 * i + 1])).flat() }));
  const shown: Rect = { l: FAR, t: FAR, r: FAR + w, b: FAR + tall }, room = { ...shown, t: FAR + g.y0 * h, b: FAR + g.y1 * h }, paper = { l: 0, t: 0, r: g.paper.width, b: g.paper.height };
  let q = t;
  for (let i = 0; i < 24; i++) {
    const [dx, dy] = spun(q.dx, q.dy, g.r), [cx, cy] = at(q.cx, q.cy), p = heldTo(lain, { ...q, dx, dy, cx, cy }, shown, room, stays), [bx, by] = spun(p.dx, p.dy, -g.r);
    q = heldTo(parts, { ...q, k: p.k, dx: bx, dy: by }, paper, paper, stays);
    // In sight and on the paper at once: done, and in one round when nothing is near an edge.
    if (i && Math.hypot(p.dx - dx, p.dy - dy) < 0.05) break;
  }
  return q;
}
