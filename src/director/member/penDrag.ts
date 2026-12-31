/**
 * The pens' order, by hand (#reader-pen-order): hold a pen on the marking bar, then drag it along the row. A tap and a swipe
 * stay what they were: nothing starts until a press has been still for HOLD_MS. The pens are moved by their transforms
 * alone (no render under the hand), and `drop` is told once, at the lift; a pointer the system takes puts the pen back.
 */
export const HOLD_MS = 300;
/** A press that moves this far first is a swipe. A Pencil held still shakes less than this. */
const SLOP = 8;
/** This near an end of a row that scrolls, a pen held there scrolls it, so many points a frame. */
const EDGE = 32, STEP = 5;

/** Where a pen dragged `dx` from place `from` would land: past half of a neighbour, it takes its place. The pens are all `w` wide. */
export const landsAt = (from: number, last: number, dx: number, w: number) => Math.max(0, Math.min(last, from + Math.round(dx / w)));
/** What scrolls the pens: their own row on a wide bar, the strip they share with the tools on a narrow one. */
export const scrollerOf = (row: Element): Element => (row.scrollWidth > row.clientWidth ? row : row.closest('.dir-part-reader-strip') ?? row);

/** `last`: the last place this pen may take (-1: it cannot be moved); `ignore`: a palm, asked again as a Pencil may land after it; `lifted`: a pen is in the hand. */
export function dragPens(row: HTMLElement, o: { last: (from: number) => number; ignore: (e: PointerEvent) => boolean; lifted: () => void; drop: (from: number, to: number) => void }): () => void {
  let press: { id: number; el: HTMLElement; from: number; x0: number; y0: number; x: number; e: PointerEvent } | null = null;
  let held: { last: number; w: number; scroller: Element; s0: number; to: number; gone: boolean } | null = null;
  let timer = 0, frame = 0, dropped = false;
  const pens = () => [...row.children] as HTMLElement[];
  const letGo = () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    row.removeAttribute('data-moving');
    for (const b of pens()) { b.style.transform = ''; b.removeAttribute('data-held'); }
    press = held = null;
  };
  const follow = () => {
    if (!press || !held) return;
    const { from, el, x, x0 } = press, { last, w, scroller, s0, gone } = held, r = scroller.getBoundingClientRect();
    const want = x - x0 + scroller.scrollLeft - s0, dx = Math.max(-from * w, Math.min((last - from) * w, want));
    if (gone && scroller.scrollWidth > scroller.clientWidth && dx === want) scroller.scrollLeft += x > r.right - EDGE ? STEP : x < r.left + EDGE ? -STEP : 0;
    const to = held.to = landsAt(from, last, dx, w);
    pens().forEach((b, i) => { b.style.transform = b === el ? `translateX(${dx}px)` : i > from && i <= to ? `translateX(${-w}px)` : i < from && i >= to ? `translateX(${w}px)` : ''; });
    frame = requestAnimationFrame(follow);
  };
  const lift = () => {
    if (!press) return;
    const last = o.last(press.from), scroller = scrollerOf(row);
    if (last < 1 || o.ignore(press.e)) { press = null; return; }
    try { press.el.setPointerCapture(press.id); } catch { press = null; return; }
    // A mouse let go outside the row, which never heard of it: there is nothing to hold.
    if (!press.el.hasPointerCapture(press.id)) { press = null; return; }
    held = { last, w: press.el.getBoundingClientRect().width, scroller, s0: scroller.scrollLeft, to: press.from, gone: false };
    row.setAttribute('data-moving', '');
    press.el.setAttribute('data-held', '');
    o.lifted();
    follow();
  };
  const down = (e: PointerEvent) => {
    dropped = false;
    const el = (e.target as Element).closest<HTMLElement>('button'), from = el ? pens().indexOf(el) : -1;
    // One hand at a time; a pen that comes after a finger not yet holding one takes over.
    if (held || o.ignore(e) || e.button !== 0 || !el || o.last(from) < 1) return;
    window.clearTimeout(timer);
    press = { id: e.pointerId, el, from, x0: e.clientX, y0: e.clientY, x: e.clientX, e };
    timer = window.setTimeout(lift, HOLD_MS);
  };
  const move = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    if (o.ignore(e) || !e.buttons) { dropped = !!held; letGo(); return; }
    press.x = e.clientX;
    press.e = e;
    if (Math.hypot(e.clientX - press.x0, e.clientY - press.y0) <= SLOP) return;
    if (held) held.gone = true; else letGo();
  };
  const up = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    // Safari says the pointer is lost as the button takes it over from the picture inside it, where the finger landed.
    if (e.type === 'lostpointercapture' && press.el.hasPointerCapture(e.pointerId)) return;
    const palm = o.ignore(e), { from } = press, h = held;
    letGo();
    if (!h) return;
    dropped = h.gone || palm; // held and let go without a move: still a tap. Moved and brought back: neither a tap nor a move
    if (!h.gone || palm || e.type !== 'pointerup' || h.to === from) return;
    // The row stays where it is under the hand, wherever the pen in use went.
    const at = h.scroller.scrollLeft;
    o.drop(from, h.to);
    h.scroller.scrollLeft = at;
  };
  // The click a drag ends in takes up no pen and opens no panel. A key's click (detail 0) is never one.
  const click = (e: MouseEvent) => { if (dropped && e.detail) { e.preventDefault(); e.stopPropagation(); } dropped = false; };
  // Once a pen is held the finger moves it, and does not scroll the row: an iPad asks this of touchmove, not of touch-action.
  const touch = (e: TouchEvent) => { if (held && e.cancelable) e.preventDefault(); };
  const menu = (e: Event) => { if (press) e.preventDefault(); };
  const on = new AbortController(), { signal } = on;
  row.addEventListener('pointerdown', down, { signal });
  row.addEventListener('pointermove', move, { signal });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) row.addEventListener(t, up, { signal });
  row.addEventListener('click', click, { capture: true, signal });
  row.addEventListener('touchmove', touch, { passive: false, signal });
  row.addEventListener('contextmenu', menu, { signal });
  return () => { on.abort(); letGo(); };
}
