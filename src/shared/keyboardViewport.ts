/**
 * iPhone keyboard vs. fixed drawers (#ios-keyboard, Dec 2026).
 *
 * iOS Safari ignores `interactive-widget=resizes-content`: the keyboard does
 * not shrink the layout viewport or `dvh`, it PANS the visual viewport. A
 * `position: fixed; inset: 0` drawer therefore keeps its full height behind
 * the keyboard, its Save/Cancel footer lands mid-screen over the fields, and
 * a drag pans the page instead of scrolling the form (Grant, 2026-12-11,
 * Edit Event → Venue address).
 *
 * This writes the VISIBLE box to two custom properties on <html> —
 * `--vv-top` and `--vv-h` — and `.dir-drawer-overlay` sits in that box. They
 * are set ONLY while the visual viewport is smaller than the layout viewport
 * at scale 1 (the keyboard is up), and removed otherwise, so desktop, Android
 * (whose keyboard does resize the layout viewport) and a pinch-zoom see the
 * CSS fallbacks, which are exactly the old values.
 *
 * Stuck keyboard (#keyboard-stuck, Grant 2026-12-20): iOS can put the
 * keyboard away while a Home Screen app is in the background and send no
 * visualViewport event when it comes back, so the keyboard-sized values
 * stayed and every drawer ended mid-screen over a blank band. So the keyboard
 * counts as up only while a field that takes typing has focus (`keyboardUp`),
 * and the box is measured again on focus changes, on return to the app
 * (`visibilitychange`, `pageshow`) and on a window resize, not only on
 * visualViewport events.
 */
const FOCUSABLE = 'input, textarea, select, [contenteditable="true"]';
// Inputs that raise nothing from the bottom of the screen. A <select> stays
// in: an iPhone picker wheel shortens the visible box as a keyboard does.
const NO_KEYBOARD = /^(checkbox|radio|button|submit|reset|range|color|file|hidden|image)$/;

/** Is the on-screen keyboard up? Pure, for keyboardViewport.selfcheck.ts. */
export function keyboardUp(
  vv: { height: number; scale: number },
  layoutHeight: number,
  active: { tagName: string; type?: string; isContentEditable?: boolean; readOnly?: boolean } | null,
  hidden = false,
): boolean {
  if (hidden || !active) return false;
  const tag = active.tagName.toUpperCase();
  const typing = tag === 'TEXTAREA' || tag === 'SELECT'
    || (tag === 'INPUT' && !NO_KEYBOARD.test((active.type ?? '').toLowerCase()))
    || !!active.isContentEditable;
  if (!typing || active.readOnly) return false;
  return Math.abs(vv.scale - 1) < 0.01 && vv.height < layoutHeight - 1;
}

export function initKeyboardViewport() {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (!vv) return;
  // iOS also ZOOMS IN on any field under 16px (the staff inputs are 15px),
  // which pans the page sideways and is the other half of "the background
  // scrolls". maximum-scale=1 stops that auto-zoom; since iOS 10 it no longer
  // stops a person's own pinch zoom. iOS only (-webkit-touch-callout exists
  // nowhere else): on Android the same words WOULD block pinch zoom.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta && CSS.supports('-webkit-touch-callout', 'none') && !/maximum-scale/.test(meta.content)) {
    meta.content += ', maximum-scale=1';
  }
  const root = document.documentElement.style;
  let frame = 0;
  let on = false;

  const apply = () => {
    frame = 0;
    // Against clientHeight (the layout viewport), never innerHeight: iOS
    // reports innerHeight as the VISIBLE height, so it shrinks with the
    // keyboard and the two never differ (measured, iOS 27 Simulator).
    const shrunk = keyboardUp(vv, document.documentElement.clientHeight,
      document.activeElement as HTMLInputElement | null, document.visibilityState === 'hidden');
    if (shrunk) {
      root.setProperty('--vv-top', `${vv.offsetTop}px`);
      root.setProperty('--vv-h', `${vv.height}px`);
      // Safari (iOS 26+) draws page content below the visible box, behind
      // its floating address bar; overlays run this far past it to cover it.
      root.setProperty('--vv-pad', '200px');
      document.documentElement.dataset.keyboard = 'up';
    } else if (on) {
      root.removeProperty('--vv-top');
      root.removeProperty('--vv-h');
      root.removeProperty('--vv-pad');
      delete document.documentElement.dataset.keyboard;
    }
    // Whole-page height (#keyboard-stuck, Grant 2026-12-21): iOS can also
    // leave 100dvh keyboard-sized after a Home Screen app comes back, so the
    // page ended over a blank band. With no keyboard up, the visible height
    // IS the page height; .dir-app reads it and falls back to 100dvh.
    if (!shrunk && document.visibilityState !== 'hidden') {
      root.setProperty('--app-h', `${Math.round(vv.height * vv.scale)}px`);
    }
    const opened = shrunk && !on;
    on = shrunk;
    // The sheet just got shorter: bring the field being typed in back into
    // view inside its own scroller, not the page's.
    if (opened) {
      const el = document.activeElement as HTMLElement | null;
      if (el?.matches(FOCUSABLE) && el.closest('.dir-drawer, .pub-confirm-card')) {
        requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }));
      }
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };
  vv.addEventListener('resize', schedule);
  vv.addEventListener('scroll', schedule);
  // Events that may come with no visualViewport event at all (#keyboard-stuck).
  window.addEventListener('resize', schedule);
  // iOS settles the viewport a beat after it says the app is back: measure
  // again then.
  const resume = () => { schedule(); setTimeout(schedule, 400); setTimeout(schedule, 1200); };
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', resume);
  schedule();
  // After focus moves the frame runs with the new field focused, so going
  // from one field to the next does not drop the keyboard values between.
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
}
