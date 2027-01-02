/**
 * iPhone keyboard vs. fixed drawers (#ios-keyboard, Dec 2026).
 *
 * On iOS the keyboard does not shrink the layout viewport or `dvh`, it PANS
 * the visual viewport. (Up to 27.2 iOS ignored index.html's
 * `interactive-widget=resizes-content`; from 27.3 it obeys it, so
 * `initKeyboardViewport` takes it back there. Android needs it.) A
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
 *
 * The page fills the screen (#page-fills, Grant 2026-12-31, iPad): "nothing
 * has focus" does not mean "no keyboard on screen". It may still be sliding
 * away, leave its small bar, or belong to Safari itself. So the page height
 * (`--app-h`) never asks about the keyboard: see `apply`.
 */
const FOCUSABLE = 'input, textarea, select, [contenteditable="true"]';
// Inputs that raise nothing from the bottom of the screen. A <select> stays
// in: an iPhone picker wheel shortens the visible box as a keyboard does.
const NO_KEYBOARD = /^(checkbox|radio|button|submit|reset|range|color|file|hidden|image)$/;

type Active = { tagName: string; type?: string; isContentEditable?: boolean; readOnly?: boolean } | null;

/** Does this element take typing, so iOS may have a keyboard up for it? */
function takesTyping(active: Active): boolean {
  if (!active || active.readOnly) return false;
  const tag = active.tagName.toUpperCase();
  return tag === 'TEXTAREA' || tag === 'SELECT'
    || (tag === 'INPUT' && !NO_KEYBOARD.test((active.type ?? '').toLowerCase()))
    || !!active.isContentEditable;
}

/** Is the on-screen keyboard up? Pure, for keyboardViewport.selfcheck.ts. */
export function keyboardUp(
  vv: { height: number; scale: number },
  layoutHeight: number,
  active: Active,
  hidden = false,
): boolean {
  if (hidden || !takesTyping(active)) return false;
  return Math.abs(vv.scale - 1) < 0.01 && vv.height < layoutHeight - 1;
}

/**
 * Is so much covered that it is a keyboard, not the small bar an iPad leaves
 * after the keyboard's own hide key? In pixels, since a bar need not shrink with
 * the page: it was reported as up to 218 on a 13-inch iPad (not measured on a
 * smaller one), the smallest upright keyboard as 328 (iOS 27 Simulators). A
 * phone held sideways has a shorter one, hence the share of the page.
 */
export const coversPage = (vv: { height: number }, layoutHeight: number) =>
  layoutHeight - vv.height > Math.min(layoutHeight * 0.4, 260);

/**
 * How tall the box a drawer sits in is while a field is being typed in. Over a
 * keyboard it is what iOS says is visible. Over the small bar iOS says up to 218
 * is covered, but the bar itself takes the last 69 (iPadOS 27 Simulator, upright
 * and sideways), so the drawer stops there. A <select> keeps what iOS says: a
 * picker wheel is solid and may be no taller than the bar's 218.
 */
const BAR = 69;
export const drawerHeight = (vv: { height: number }, layoutHeight: number, active: Active) =>
  coversPage(vv, layoutHeight) || active?.tagName.toUpperCase() === 'SELECT'
    ? vv.height : Math.max(vv.height, layoutHeight - BAR);

export function initKeyboardViewport() {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (!vv) return;
  // iOS also ZOOMS IN on any field under 16px (the staff inputs are 15px),
  // which pans the page sideways and is the other half of "the background
  // scrolls". maximum-scale=1 stops that auto-zoom; since iOS 10 it no longer
  // stops a person's own pinch zoom. iOS only (-webkit-touch-callout exists
  // nowhere else): on Android the same words WOULD block pinch zoom.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  // And iOS 27.3+ would end the page above the keyboard, or above an iPad's
  // small bar, leaving a band at the foot (#page-fills): everything here
  // counts on the page keeping its height.
  if (meta && CSS.supports('-webkit-touch-callout', 'none') && !/maximum-scale/.test(meta.content)) {
    meta.content = `${meta.content.replace('resizes-content', 'resizes-visual')}, maximum-scale=1`;
  }
  const root = document.documentElement.style;
  let frame = 0;
  let on = false;
  let seen = vv.height;

  const apply = () => {
    frame = 0;
    // Against clientHeight (the layout viewport), never innerHeight: iOS
    // reports innerHeight as the VISIBLE height, so it shrinks with the
    // keyboard and the two never differ (measured, iOS 27 Simulator).
    const active = document.activeElement as HTMLInputElement | null;
    const shrunk = keyboardUp(vv, document.documentElement.clientHeight,
      active, document.visibilityState === 'hidden');
    if (shrunk) {
      root.setProperty('--vv-top', `${vv.offsetTop}px`);
      root.setProperty('--vv-h', `${drawerHeight(vv, document.documentElement.clientHeight, active)}px`);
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
    // Whole-page height: .dir-app and .pub-app read it, 100dvh before it is
    // set. iOS can leave 100dvh keyboard-sized after a Home Screen app comes
    // back (#keyboard-stuck, 2026-12-21), and the visible height is short
    // while any keyboard is up. clientHeight is neither (measured, iOS 27
    // Simulators), so the larger of the two is the page, typing or not.
    if (document.visibilityState !== 'hidden') {
      root.setProperty('--app-h', `${Math.max(Math.round(vv.height * vv.scale), document.documentElement.clientHeight)}px`);
    }
    // More of the page is in view: the keyboard went, or shrank to its bar.
    if (vv.height > seen + 1) settleSoon('grew');
    seen = vv.height;
    const opened = shrunk && !on;
    on = shrunk;
    // The sheet just got shorter: bring the field being typed in back into
    // view inside its own scroller, not the page's.
    if (opened) {
      const el = document.activeElement as HTMLElement | null;
      if (el?.matches(FOCUSABLE) && el.closest('.dir-drawer, .pub-confirm-card, .hub-ask')) {
        requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }));
      }
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };
  vv.addEventListener('resize', schedule);
  vv.addEventListener('scroll', schedule);
  // Events that may come with no visualViewport event at all (#keyboard-stuck).
  window.addEventListener('resize', schedule);
  // iOS settles the viewport a beat after it says the app is back, or after
  // focus leaves: measure again then.
  const settle = (why: string, at: Element | null) => {
    schedule();
    // iOS scrolls the window to lift a low field over the keyboard, and can
    // leave it there. A page with nothing to scroll belongs at the top. Not
    // on scroll events: that would fight a finger's own bounce.
    const html = document.documentElement;
    if (Math.abs(vv.scale - 1) >= 0.01 || html.scrollHeight > html.clientHeight + 1) return;
    // A Home Screen app loaded again while its keyboard was up reports 0 but
    // leaves the sticky header undrawn until something scrolls (measured,
    // iPhone, iOS 27 Simulator). Asking for 1 is enough: nothing moves.
    if (why === 'pageshow' && window.scrollY === 0 && !takesTyping(document.activeElement as HTMLInputElement | null)) {
      window.scrollTo(0, 1);
      window.scrollTo(0, 0);
    }
    if (window.scrollY <= 0) return;
    // With a field still focused (the keyboard's own hide key leaves it so,
    // with a small bar on screen) the page comes down once no keyboard covers
    // it, or on return to the app if the field is in view without the lift:
    // the height may be left over. A field tapped since (`at` had focus then)
    // is left alone: iOS is placing the page for it.
    const el = document.activeElement as HTMLInputElement | null;
    if (takesTyping(el) && (el !== at || (coversPage(vv, html.clientHeight)
      && (why === 'grew' || el!.getBoundingClientRect().bottom + window.scrollY > vv.height)))) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  let timers: ReturnType<typeof setTimeout>[] = [];
  const settleSoon = (why: string) => {
    const at = document.activeElement;
    timers.forEach(clearTimeout);
    timers = [400, 1200].map(ms => setTimeout(() => settle(why, at), ms));
  };
  const resume = (e: Event) => { schedule(); settleSoon(e.type); };
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', resume);
  schedule();
  // After focus moves the frame runs with the new field focused, so going
  // from one field to the next does not drop the keyboard values between.
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', resume);
}
