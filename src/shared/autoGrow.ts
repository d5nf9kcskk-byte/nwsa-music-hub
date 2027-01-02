/**
 * Text boxes that grow with what is typed (#grow-boxes, Dec 2026).
 *
 * Grant, 2026-12-19, after an announcement he typed for seven minutes was
 * lost: every text box, the announcement's Message first, can be made bigger
 * by dragging its bottom-right corner; it grows by itself as text is added
 * until it is 75% of the visible screen, and scrolls inside after that; and
 * while an on-screen keyboard is up, "visible" means the part ABOVE the
 * keyboard, so no text sits behind it.
 *
 * `GrowTextarea` (GrowTextarea.tsx) is the one way the app draws a textarea,
 * and this module is what it calls. The rule is `nextHeight`, pure; the rest
 * measures and scrolls. Nothing here runs at import, so plain Node can load
 * it for growBox.selfcheck.ts.
 *
 * An iPhone or iPad draws no drag corner for CSS `resize`, so on a touch
 * screen the corner is drawn and dragged here (`grip`).
 *
 * Why the visual viewport: iOS Safari, and a Home Screen app, never shrink
 * the layout viewport for the keyboard, so `innerHeight`, `dvh` and the
 * layout box all still count the part behind it. `visualViewport.height` is
 * the part a person can see. A pinch zoom shrinks it too, and the box then
 * fits what is seen.
 */
import { emailWrap } from './emailWrap.ts';
import { coversPage } from './keyboardViewport.ts';

/** The share of the visible screen a box may grow to before it scrolls. */
export const GROW_CAP = 0.75;

/** A size the person dragged the box to, and how tall its text was then. */
export interface Hand { h: number; text: number }

/**
 * The height a box should be. `text` is the height its text needs, `base`
 * the box's own starting size (its rows or CSS), `cap` the most it may take.
 * A size set by hand (`hand`) is kept until the text grows past both that
 * size and what the text needed when it was dragged; then the box follows the
 * text again. A box never goes past `cap`; its text scrolls inside it.
 */
export function nextHeight(text: number, base: number, cap: number, hand: Hand | null): { height: number; hand: Hand | null } {
  const kept = hand && text <= Math.max(hand.h, hand.text) ? hand : null;
  const want = kept ? kept.h : Math.max(base, text);
  return { height: Math.ceil(Math.min(want, cap)), hand: kept };
}

/** The most a box may take, given the visible height. */
export const capFor = (visible: number): number => Math.floor(visible * GROW_CAP);

/** The visible height: what is above an on-screen keyboard. */
const visibleHeight = (): number => window.visualViewport?.height ?? window.innerHeight;

/** Room kept between a box and the edge of what can be seen. */
const MARGIN = 8;

interface Box { base: number; set: string; hand: Hand | null }
const boxes = new WeakMap<HTMLTextAreaElement, Box>();
/** The boxes on screen now (watch adds, its clean-up removes). */
const live = new Set<HTMLTextAreaElement>();

/** What the measuring box copies, so its text wraps as the real box's does. */
const COPY = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'fontStretch', 'fontVariant',
  'fontFeatureSettings', 'letterSpacing', 'lineHeight', 'textTransform', 'textIndent', 'wordSpacing',
  'tabSize', 'whiteSpace', 'wordBreak', 'overflowWrap', 'paddingTop', 'paddingBottom', 'paddingLeft',
  'paddingRight'] as const;
let probe: HTMLTextAreaElement | null = null;

/**
 * The border-box height `text` needs in box `t`. Measured in one hidden
 * textarea of zero height, never by shrinking the real box, which would
 * shorten the page for a moment and make the drawer or page under it jump.
 */
function measure(t: HTMLTextAreaElement, cs: CSSStyleDeclaration, text: string): number {
  if (!probe) {
    probe = document.createElement('textarea');
    probe.setAttribute('aria-hidden', 'true');
    probe.tabIndex = -1;
    Object.assign(probe.style, {
      position: 'absolute', top: '0', left: '-9999px', height: '0', minHeight: '0', maxHeight: 'none',
      border: '0', overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none', boxSizing: 'border-box',
    });
    document.body.appendChild(probe);
  }
  for (const k of COPY) probe.style[k] = cs[k];
  // clientWidth leaves out the borders and a scrollbar, as the text does.
  probe.style.width = `${t.clientWidth}px`;
  probe.value = text;
  const h = probe.scrollHeight + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
  probe.value = '';
  return h;
}

/**
 * Size box `t` to its text, its drag size and the visible screen. Answers
 * whether its height changed. A box not on screen is left alone.
 */
export function fit(t: HTMLTextAreaElement): boolean {
  if (!t.isConnected || !t.offsetWidth) return false;
  let b = boxes.get(t);
  if (!b) boxes.set(t, (b = { base: t.offsetHeight, set: t.style.height, hand: null }));
  if (t.inputMode === 'email') emailWrap(t);
  const cs = getComputedStyle(t);
  // An empty box is as tall as its hint (#no-cut-words).
  const text = measure(t, cs, t.value || t.placeholder);
  // The drag corner writes the box's height itself: one we did not write.
  if (t.style.height !== b.set) b.hand = { h: t.offsetHeight, text };
  // In a drawer the box also stays inside the drawer's own scrolling body,
  // so it can be seen whole beside the drawer's title and Save.
  const body = t.closest<HTMLElement>('.dir-drawer-body');
  const cap = Math.min(capFor(visibleHeight()), body ? body.clientHeight - 2 * MARGIN : Infinity);
  const next = nextHeight(text, b.base, cap, b.hand);
  b.hand = next.hand;
  // max-height stops the drag corner at the same line the growing stops at.
  t.style.maxHeight = `${cap}px`;
  const px = `${next.height}px`;
  const moved = t.style.height !== px;
  t.style.height = b.set = px;
  return moved;
}

/**
 * Bring the box being typed in fully into the visible screen, above an
 * on-screen keyboard, by scrolling whatever holds it (a drawer, the page).
 * `scrollIntoView` cannot do this on an iPhone: it measures against the
 * layout viewport, which runs on behind the keyboard.
 */
export function reveal(t: HTMLTextAreaElement): void {
  const vv = window.visualViewport;
  if (!vv || document.activeElement !== t) return;
  const r = t.getBoundingClientRect();
  // Where the visible area starts in the box's own coordinates. By the spec
  // that is offsetTop, but iOS 27 WebKit reports offsetTop and pageTop as the
  // page's scroll (both 323 with the box on screen at 90, Simulator), so the
  // difference is the one reading both engines agree on.
  const seen = vv.pageTop - window.scrollY;
  const top = seen + MARGIN;
  const bottom = seen + vv.height - MARGIN;
  let dy = r.bottom > bottom ? r.bottom - bottom : 0;
  if (r.top - dy < top) dy = r.top - top; // never scroll its top out of sight
  for (let p = t.parentElement; p && Math.abs(dy) > 1; p = p.parentElement) {
    if (p.scrollHeight <= p.clientHeight || !/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
    const was = p.scrollTop;
    p.scrollTop += dy;
    dy -= p.scrollTop - was;
  }
  // A page that fills the screen moves only for a keyboard: lifted for the
  // small bar, it stayed up with an empty band at the foot (#page-fills).
  const html = document.documentElement;
  if (Math.abs(dy) > 1 && (coversPage(vv, html.clientHeight) || html.scrollHeight > html.clientHeight + 1)) window.scrollBy(0, dy);
}

/** After a box gets shorter, scroll its text so the caret stays in it. */
function keepCaret(t: HTMLTextAreaElement): void {
  if (t.scrollHeight <= t.clientHeight) return;
  const cs = getComputedStyle(t);
  const end = measure(t, cs, t.value.slice(0, t.selectionEnd))
    - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth);
  if (end > t.scrollTop + t.clientHeight + 1) t.scrollTop = end - t.clientHeight;
}

let settling = 0;
/**
 * Reveal box `t` once nothing is moving. When the keyboard comes up, iOS runs
 * its own animated scroll to the caret AFTER the viewport has resized; a
 * reveal made at once was added to it and carried the box off the top of the
 * screen (iOS 27 Simulator). So this waits for the box and the visible area
 * to hold still for a few frames (a second at most), then corrects once,
 * either way.
 */
function revealWhenStill(t: HTMLTextAreaElement): void {
  cancelAnimationFrame(settling);
  let last = '';
  let still = 0;
  let frames = 0;
  const step = () => {
    const vv = window.visualViewport;
    const now = `${t.getBoundingClientRect().top}|${vv?.height}|${vv?.offsetTop}`;
    still = now === last ? still + 1 : 0;
    last = now;
    if (still >= 5 || ++frames > 60) reveal(t);
    else settling = requestAnimationFrame(step);
  };
  settling = requestAnimationFrame(step);
}

let listening = false;
/**
 * The keyboard coming up or going down, and a window resize, change the
 * visible height: every box on screen is sized again (the keyboard often
 * closes AFTER the box lost focus, and that box must get its room back), and
 * the box being typed in keeps its caret in it and is brought above the
 * keyboard.
 */
function listenViewport(): void {
  if (listening) return;
  listening = true;
  let frame = 0;
  const go = () => {
    frame = 0;
    for (const b of live) fit(b);
    const t = document.activeElement;
    if (!(t instanceof HTMLTextAreaElement) || !live.has(t)) return;
    keepCaret(t);
    revealWhenStill(t);
  };
  const later = () => { if (!frame) frame = requestAnimationFrame(go); };
  window.visualViewport?.addEventListener('resize', later);
  window.addEventListener('resize', later);
}

/** How far from the bottom-right corner a finger may start a drag. */
const GRIP_HIT = 40;
/** Has the finger moved far enough to be a drag? Anything less is a tap. */
export const isDrag = (dx: number, dy: number): boolean => Math.hypot(dx, dy) >= 8;
/** Two short diagonal lines, the look of a drag corner, in a grey that reads on a light and a dark box. */
const GRIP = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" stroke="#8a8f98" stroke-width="1.6" stroke-linecap="round"><path d="M11 3 3 11M11 7.5 7.5 11"/></svg>')}")`;

/**
 * A drag corner for touch screens. An iPhone or iPad draws none for CSS
 * `resize` and ignores it, so there the corner is drawn as the box's
 * background (an inline longhand, which no stylesheet's `background`
 * shorthand can take away) and dragged here. Stopping the touch's default
 * keeps the page from scrolling and the keyboard from opening; the pointer
 * events then carry the drag. It also takes the tap away from the box, so a
 * finger that did not drag gets it back: on a two-row box the corner is most
 * of the right end, and a tap there has to open the keyboard (#keyboard-return).
 */
function grip(t: HTMLTextAreaElement): () => void {
  Object.assign(t.style, {
    resize: 'none', backgroundImage: GRIP, backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 4px bottom 4px', backgroundSize: '12px 12px',
  });
  const inCorner = (x: number, y: number) => {
    const r = t.getBoundingClientRect();
    return x > r.right - GRIP_HIT && x <= r.right && y > r.bottom - GRIP_HIT && y <= r.bottom;
  };
  const onTouch = (e: TouchEvent) => {
    const p = e.touches[0];
    if (e.touches.length === 1 && inCorner(p.clientX, p.clientY)) e.preventDefault();
  };
  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary || !inCorner(e.clientX, e.clientY)) return;
    e.preventDefault();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let dragging = false;
    const h0 = t.offsetHeight;
    t.setPointerCapture(e.pointerId);
    // max-height (the cap) and any min-height still hold the drag in.
    const move = (m: PointerEvent) => {
      dragging ||= isDrag(m.clientX - x0, m.clientY - y0);
      if (dragging) t.style.height = `${Math.max(44, Math.round(h0 + m.clientY - y0))}px`;
    };
    const up = (u: PointerEvent) => {
      t.removeEventListener('pointermove', move);
      t.removeEventListener('pointerup', up);
      t.removeEventListener('pointercancel', up);
      if (!dragging) {
        if (u.type !== 'pointerup') return;
        const typing = document.activeElement === t;
        t.focus();
        // To the end of the text, where a new line goes. Someone already typing keeps their place.
        if (!typing) t.setSelectionRange(t.value.length, t.value.length);
        return;
      }
      fit(t); // records the new size as the person's own
    };
    t.addEventListener('pointermove', move);
    t.addEventListener('pointerup', up);
    t.addEventListener('pointercancel', up);
  };
  t.addEventListener('touchstart', onTouch, { passive: false });
  t.addEventListener('pointerdown', onDown);
  return () => {
    t.removeEventListener('touchstart', onTouch);
    t.removeEventListener('pointerdown', onDown);
  };
}

/** A screen with no drag corner of its own: iOS and iPadOS (only their
 *  WebKit knows -webkit-touch-callout), or a touch-first screen. */
const drawsNoCorner = (): boolean =>
  CSS.supports('-webkit-touch-callout', 'none') || matchMedia('(pointer: coarse)').matches;

/**
 * Keep box `t` sized while it is on screen: when it is focused, when its
 * width changes or it first shows (a drawer opening), and when the visible
 * screen changes. Typing is handled by the component, which fits on every
 * new value. Answers the clean-up.
 */
export function watch(t: HTMLTextAreaElement): () => void {
  listenViewport();
  live.add(t);
  const unGrip = drawsNoCorner() ? grip(t) : null;
  const onFocus = () => { fit(t); };
  t.addEventListener('focus', onFocus);
  let frame = 0;
  // Fitting inside the observer's own callback would resize what it watches
  // and log a "loop" error, so it waits for the next frame.
  const ro = typeof ResizeObserver === 'undefined' ? null
    : new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; fit(t); }); });
  ro?.observe(t);
  return () => {
    live.delete(t);
    unGrip?.();
    t.removeEventListener('focus', onFocus);
    ro?.disconnect();
    cancelAnimationFrame(frame);
  };
}
