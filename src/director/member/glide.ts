/**
 * A thing thrown across the screen (#reader-throw): how fast the finger or Pencil was going when it let go, and one slide
 * home. It knows nothing about what is thrown or where it lands; the caller decides, puts the thing there, and calls
 * `glide`. The slide's time and curve are in readerMotion.css. Zero imports, and nothing runs at import.
 */

/** The speed is read over this much of the drag before the lift, in ms. Held still for this long, it is zero. */
export const TRAIL_MS = 100;

/** The last of a drag, and its speed in points a second. A pause before the lift counts: nothing moved in it. */
export function trail() {
  let pts: { x: number; y: number; t: number }[] = [];
  return {
    add(e: { clientX: number; clientY: number; timeStamp: number }) {
      pts = [...pts.filter(p => e.timeStamp - p.t <= TRAIL_MS), { x: e.clientX, y: e.clientY, t: e.timeStamp }];
    },
    speed(now: number): { x: number; y: number } {
      const from = pts.find(p => now - p.t <= TRAIL_MS), to = pts[pts.length - 1];
      if (!from) return { x: 0, y: 0 };
      // Two samples can share a time: never less than a frame, or a twitch would read as a throw.
      const s = Math.max(now - from.t, 16) / 1000;
      return { x: (to.x - from.x) / s, y: (to.y - from.y) / s };
    },
  };
}

/** Slides `el`, already put where it rests, there from `x`,`y` points away. True while it slides: the caller calls
 *  `stopGlide` on its transitionend. False when nothing moves: already there, or reduced motion (the sheet has no slide). */
export function glide(el: HTMLElement, x: number, y: number): boolean {
  if (Math.hypot(x, y) < 1) return false;
  el.style.transform = `translate(${x}px, ${y}px)`;
  el.getBoundingClientRect(); // the browser takes this as where the slide starts
  el.setAttribute('data-glide', '');
  el.style.transform = '';
  if (el.getAnimations().length) return true;
  el.removeAttribute('data-glide');
  return false;
}

/** At rest at once, wherever it was: at the end of a slide, or to catch one (read its box first). */
export function stopGlide(el: HTMLElement | null): void {
  if (!el) return;
  el.style.transform = '';
  if (!el.hasAttribute('data-glide')) return;
  el.removeAttribute('data-glide');
  // Taking the rule away does not end a slide already running: it is going where it would be anyway.
  for (const a of el.getAnimations()) a.cancel();
}
