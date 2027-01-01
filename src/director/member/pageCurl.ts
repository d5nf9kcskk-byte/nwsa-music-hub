/**
 * The page curl (#reader-curl, AISO): a turn passes the white back of a page over the music, the way the page goes.
 *
 * The turn never waits for it. The new page is drawn as it always was, and `curlPage` lays one box over it that CSS alone moves
 * (pageCurl.css): at rest it is out of sight, so a browser that runs no transition shows the new page at once. The caller loads the
 * style sheet, so this file runs in plain Node too.
 *
 * It carries nothing of the old page. A fold that did, as Newzik's, made the longest frame of a turn 3 ms longer than the slide it
 * replaced, in Safari on an iPad Simulator; this one is shorter than that slide. So never add a picture of a page to it.
 */
export type Rect = { x: number; y: number; w: number; h: number };
/** The part of the page that changes, as shares of its height: a half turn turns one side of its line only. */
export type Band = readonly [top: number, bottom: number];

/** How far the fold leans, in degrees, how wide the back of the page is, as a share of the page, and the room its shadow takes. */
const LEAN = 7, WIDE = 0.34, SHADOW = 40;
/** A turn this soon after the one before has no curl (a pedal pressed twice, pages leafed through): it just shows its page. */
export const QUICK_MS = 300;
/** It is taken off when its transition ends, and after this long whatever the browser did with it. */
const GONE_MS = 600;

/** What is in sight of the page: the band of its box, cut to the area it scrolls in. Null: nothing. */
export function inSight(p: Rect, a: Rect, [top, bottom]: Band = [0, 1]): Rect | null {
  const x = Math.max(p.x, a.x), y = Math.max(p.y + p.h * top, a.y);
  const w = Math.min(p.x + p.w, a.x + a.w) - x, h = Math.min(p.y + p.h * bottom, a.y + a.h) - y;
  return w > 1 && h > 1 ? { x, y, w, h } : null;
}
/** The leaning back of a page for a sheet w by h: its size, and how far left and right it must be to be out of sight. */
export function foldOf(w: number, h: number) {
  const t = (LEAN * Math.PI) / 180, wide = w * WIDE, tall = h / Math.cos(t) + 2 * wide * Math.tan(t);
  const reach = (wide * Math.cos(t) + tall * Math.sin(t)) / 2 + SHADOW; // half of what it takes across, once it leans
  return { wide, tall, left: -reach - wide / 2, right: w + reach - wide / 2 };
}

const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

/** Takes off the curl that is on, if any. */
let clear: (() => void) | null = null;
export const endCurl = () => clear?.();
let turned = -Infinity;
/** Asked at every turn, curl or not, before the new page is drawn: does this one curl? Ends the one before in any case, so a turn never
 *  waits for a curl and never shows through one. `still`: this turn is to be instant. */
export function curls(now: number, still: boolean): boolean {
  const quick = now - turned < QUICK_MS;
  turned = now;
  clear?.();
  return !still && !quick;
}

/** Passes the fold over `band` of the page now drawn: to the left going on, to the right going back. */
export function curlPage(area: Element, page: Element, band: Band, back: boolean): void {
  clear?.();
  const at = inSight(rectOf(page), rectOf(area), band);
  if (!at) return;
  const o = rectOf(area.parentElement!), f = foldOf(at.w, at.h), el = document.createElement('i'), fold = document.createElement('i');
  el.className = 'dir-part-reader-curl';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `left:${at.x - o.x}px;top:${at.y - o.y}px;width:${at.w}px;height:${at.h}px`;
  fold.style.cssText = `width:${f.wide}px;height:${f.tall}px;top:${(at.h - f.tall) / 2}px;rotate:${LEAN}deg;--from:${back ? f.left : f.right}px;--to:${back ? f.right : f.left}px`;
  el.append(fold);
  const end = () => { clearTimeout(late); el.remove(); if (clear === end) clear = null; };
  const late = setTimeout(end, GONE_MS);
  clear = end;
  fold.addEventListener('transitionend', end);
  fold.addEventListener('transitioncancel', end);
  area.after(el); // over the page and under the arrows, which come after it
}
