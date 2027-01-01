/**
 * A page taller than the screen scrolls before it turns (#reader-scroll-first, AISO), as in Newzik: a tap or a pedal goes down
 * most of a screen in about 0.3 s, and the next one, with nothing left below, turns. It knows nothing about the page:
 * the caller says where it stands and puts it where this says. Zero imports, and nothing runs at import.
 */
export const GLIDE_MS = 300;
/** With Slow scroll on: slow enough for the eye to follow a line on its way up. */
export const SLOW_MS = 1200;
/** How much of what is in sight one press moves: the last line read stays on screen. */
const SHARE = 0.85;
/** A press never moves less than this, in CSS pixels, nor leaves less: a press that moves the page a hair looks like none. */
const LEAST = 40;

export interface Where {
  /** How far down it is scrolled, and how far down it can be. */
  top: number; max: number;
  /** The height of page the bars leave in sight. */
  seen: number;
}

export function scrollFirst() {
  let g: { from: number; to: number; t: number; ms: number } | null = null;
  /** Where the page is going, or stands. */
  const base = ({ top, max }: Omit<Where, 'seen'>) => (g ? Math.min(g.to, max) : top);
  return {
    /** How much is left that way once an unfinished glide has landed. */
    left: (by: 1 | -1, w: Omit<Where, 'seen'>): number => (by > 0 ? w.max - base(w) : base(w)),
    /** A press. Where the page goes, or null: nothing left that way, so it turns. It counts from where an unfinished glide is
     *  GOING, so the second of two quick presses on a page with one screen more turns, and does not scroll again. That glide goes on
     *  until the page has turned (`stop`): on the last page there is nowhere to turn, and the foot must still come. */
    press(by: 1 | -1, w: Where, ms = GLIDE_MS): number | null {
      const room = this.left(by, w);
      if (room <= 1) return null;
      const go = Math.max(LEAST, Math.round(w.seen * SHARE)), all = room <= go || (room - go < LEAST && room <= w.seen);
      const to = base(w) + by * (all ? room : go);
      g = { from: w.top, to, t: -1, ms };
      return to;
    },
    /** Where the page is at this moment of the glide, which begins as this is first asked, or null: there is none. At its end it says the end, once. */
    at(now: number): number | null {
      if (!g) return null;
      if (g.t < 0) g.t = now;
      const k = Math.min(1, Math.max(0, (now - g.t) / g.ms)), { from, to } = g;
      if (k === 1) g = null;
      return from + (to - from) * (1 - (1 - k) ** 3);
    },
    /** A hand on the page, a turn, a zoom: it stays where it is. Says whether it was on its way. */
    stop(): boolean { const was = !!g; g = null; return was; },
  };
}

/** Where the red mark goes: how far down the page, as a share of its height, what was in sight ended (going up: began).
 *  `view` is what was in sight and `page` the page, both as they stood before the press. Null: the page's own edge, no mark. */
export function markAt(by: 1 | -1, view: { top: number; bottom: number }, page: { top: number; bottom: number }): number | null {
  const y = ((by > 0 ? view.bottom : view.top) - page.top) / (page.bottom - page.top);
  return y > 0.01 && y < 0.99 ? y : null;
}
