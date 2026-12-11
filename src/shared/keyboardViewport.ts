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
 */
const FOCUSABLE = 'input, textarea, select, [contenteditable="true"]';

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
    const shrunk = Math.abs(vv.scale - 1) < 0.01 && vv.height < document.documentElement.clientHeight - 1;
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
}
