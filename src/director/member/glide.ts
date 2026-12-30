/**
 * A thing thrown across the screen (#reader-throw): how fast the finger or Pencil was going when it let go, how far that
 * would carry, and one slide home. It knows nothing about what is thrown or where it should land; the caller decides.
 * Zero imports, and nothing runs at import.
 *
 * The tuning, all of it. Measured frame by frame from Newzik's own toolbar on an iPad (three throws of about 1,215
 * points, each within 2.5 to 5.2 points of this one spring all the way): no bounce, and the same quick settle however
 * hard the throw. `settle` is the spring's natural period in seconds; larger is slower.
 */
export const GLIDE = {
  settle: 0.235,
  /** The speed is read over this much of the drag before the lift, in ms. Held still for this long, it is zero. */
  windowMs: 100,
  /** What a scrolling page keeps of its speed each ms (Apple's own rate): 1,000 points a second carries about 500 points. */
  keep: 0.998,
} as const;
/** One keyframe every 8 ms: a step for each frame of a 120 Hz screen. */
const STEP_MS = 8;
type Pt = { x: number; y: number };

/** The last of a drag, and its speed in points a second. A pause before the lift counts: nothing moved in it. */
export function trail() {
  let pts: (Pt & { t: number })[] = [];
  return {
    add(e: { clientX: number; clientY: number; timeStamp: number }) {
      pts = [...pts.filter(p => e.timeStamp - p.t <= GLIDE.windowMs), { x: e.clientX, y: e.clientY, t: e.timeStamp }];
    },
    speed(now: number): Pt {
      const from = pts.find(p => now - p.t <= GLIDE.windowMs), to = pts[pts.length - 1];
      if (!from) return { x: 0, y: 0 };
      // Two samples can share a time: never less than a frame, or a twitch would read as a throw.
      const s = Math.max(now - from.t, 16) / 1000;
      return { x: (to.x - from.x) / s, y: (to.y - from.y) / s };
    },
  };
}

/** How far that speed would carry a scrolling page. */
export const project = (v: Pt): Pt => { const k = GLIDE.keep / (1 - GLIDE.keep) / 1000; return { x: v.x * k, y: v.y * k }; };

/** The slide, a value every STEP_MS: the share of `dist` still to go, from 1 to 0, starting at `speed` toward home. It
 *  never passes home: a spring with no bounce can only do that when it starts faster than `w * dist`, so it is held to it. */
export function glideSteps(dist: number, speed: number): number[] {
  const w = (2 * Math.PI) / GLIDE.settle, v = Math.min(Math.max(speed, 0), w * dist), out: number[] = [];
  for (let t = 0; ; t += STEP_MS / 1000) {
    const left = (dist + (w * dist - v) * t) * Math.exp(-w * t);
    if (left < 0.5) return [...out, 0];
    out.push(left / dist);
  }
}

/** Slides `el`, already put where it rests, there from `from` points away, carrying the throw's speed. One animation of
 *  its transform, which the browser runs by itself while pages draw. To catch it: read its box, then cancel. Null when
 *  there is nothing to show: already there, or reduced motion (it is simply at rest). */
export function glide(el: HTMLElement, from: Pt, v: Pt): Animation | null {
  const dist = Math.hypot(from.x, from.y);
  if (dist < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const steps = glideSteps(dist, -(v.x * from.x + v.y * from.y) / dist);
  return el.animate(steps.map(k => ({ transform: `translate(${from.x * k}px, ${from.y * k}px)` })), { duration: (steps.length - 1) * STEP_MS, easing: 'linear' });
}
