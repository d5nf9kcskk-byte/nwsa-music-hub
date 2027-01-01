/** Where things go round the marks Select holds (#reader-select-menu). Pure, no imports. */

export interface Rect { l: number; t: number; r: number; b: number }

const GAP = 14;
/** The round handle reaches this far under the box's corner. */
const HANDLE = 40;
const within = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/** The menu beside the marks, all in screen pixels: over their top right, under them when there is no room above, and
 *  always whole inside `room` (the page between the bars). */
export function menuPlace(box: Rect, w: number, h: number, room: Rect): { left: number; top: number } {
  const left = within(box.r - w / 2, room.l + 8, room.r - w - 8);
  const above = box.t - GAP - h, below = box.b + HANDLE + GAP;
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

/**
 * The same, held to the page: never larger than it, and never past an edge. Points are kept at 0 or more, so what went over
 * the top or the left would come back squashed. `xy`: every point of what is held. `page`: what the reader shows of the page
 * (trimmed margins are not); `room`: the part of it in sight (half of it, in a half turn), which is kept to by all that fits it.
 * `stays`: what was past an edge already may stay there. Not for a paste: where it was copied from says nothing of here.
 */
export function heldTo(xy: readonly number[], t: Twist, page: Rect, room: Rect = page, stays = true): Twist {
  const a = (t.deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const size = (k: number) => {
    const b = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    for (let i = 0; i + 1 < xy.length; i += 2) {
      const x = (xy[i] + t.dx - t.cx) * k, y = (xy[i + 1] + t.dy - t.cy) * k, px = t.cx + x * c - y * s, py = t.cy + x * s + y * c;
      b.l = Math.min(b.l, px); b.r = Math.max(b.r, px); b.t = Math.min(b.t, py); b.b = Math.max(b.b, py);
    }
    return b;
  };
  const xs = xy.filter((_, j) => j % 2 === 0), ys = xy.filter((_, j) => j % 2);
  const wide = (r: Rect): Rect => (stays ? { l: Math.min(r.l, ...xs), t: Math.min(r.t, ...ys), r: Math.max(r.r, ...xs), b: Math.max(r.b, ...ys) } : r);
  const most = wide(page), near = wide(room), full = size(t.k);
  const k = t.k * Math.min(1, (most.r - most.l) / Math.max(full.r - full.l, 1e-6), (most.b - most.t) / Math.max(full.b - full.t, 1e-6)), b = size(k);
  // How far to push [lo, hi] so it is in the part in sight, or, too long for that, on the page.
  const push = (lo: number, hi: number, n0: number, n1: number, m0: number, m1: number) => { const [a0, a1] = hi - lo <= n1 - n0 ? [n0, n1] : [m0, m1]; return Math.max(a0 - lo, 0) || Math.min(a1 - hi, 0); };
  // Moved before it is sized and turned, so the nudge goes back through both.
  const nx = push(b.l, b.r, near.l, near.r, most.l, most.r), ny = push(b.t, b.b, near.t, near.b, most.t, most.b);
  return { ...t, k, dx: t.dx + (nx * c + ny * s) / k, dy: t.dy + (ny * c - nx * s) / k };
}
