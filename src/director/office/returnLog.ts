/**
 * The screen test (#screen-test, Jan 2027, personnel orgs, an admin's own touch
 * device): what the screen measured each time the Hub came back from another
 * app. Two faults on a real iPad never show in the Simulator (no keyboard, only
 * iPadOS's small bar, after a return; a gap at the foot), so they need numbers
 * from that iPad before anything is changed for them.
 *
 * It keeps the last few returns on THIS device and sends nothing. A box is
 * named by its kind only, never its label, and never what is typed in it.
 * Delete this file, ScreenTest.tsx and its line in OfficeAlerts.tsx once the
 * cause is known.
 */
const KEY = 'hub.screenTest';
const RETURNS = 6;
const LINES = 60;
const BOX = 'input, textarea, select, [contenteditable="true"]';
/** What CSS makes of the same screen: 100lvh, 100dvh, a box pinned top and bottom, and the home bar's inset. */
const RULERS = { lvh: 'height:100lvh', dvh: 'height:100dvh', pinned: 'bottom:0', inset: 'height:env(safe-area-inset-bottom)' };

/** The kept returns, newest first. */
export function readReturns(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter(r => typeof r === 'string') : [];
  } catch { return []; }
}

const kind = (el: Element | null) => (el?.matches(BOX) ? [el.tagName, el.getAttribute('type')].filter(Boolean).join(' ').toLowerCase() : 'none');

/** What the screen measures now, all in the page's own pixels. */
export function measure(): string[] {
  const vv = window.visualViewport;
  const html = document.documentElement;
  const ruler = (name: string) => Math.round(document.getElementById(`screen-test-${name}`)?.getBoundingClientRect().height ?? -1);
  return [
    `visible ${Math.round(vv?.height ?? -1)} from ${Math.round(vv?.offsetTop ?? -1)} x${Math.round((vv?.scale ?? 1) * 100) / 100}`,
    `page ${html.clientHeight}`,
    `inner ${window.innerHeight}`,
    `outer ${window.outerHeight}`,
    `screen ${window.screen.width}x${window.screen.height}`,
    `set ${html.style.getPropertyValue('--app-h') || 'none'}`,
    `app ends ${Math.round(document.querySelector('.dir-app')?.getBoundingClientRect().bottom ?? -1)}`,
    ...Object.keys(RULERS).map(name => `${name} ${ruler(name)}`),
    `scrolled ${Math.round(window.scrollY)}`,
    `box ${kind(document.activeElement)}`,
    document.hasFocus() ? 'in front' : 'not in front',
    html.dataset.keyboard ? 'keyboard counted' : 'no keyboard counted',
  ];
}

/** Start keeping returns. Gives back the way to stop. */
export function keepReturns(build: string): () => void {
  for (const [name, css] of Object.entries(RULERS)) {
    const el = document.createElement('div');
    el.id = `screen-test-${name}`;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;${css}`;
    document.body.appendChild(el);
  }
  let lines: string[] = [];
  let since = 0;
  let last: string[] = [];
  let left: { at: number; line: string } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const older = readReturns().slice(0, RETURNS - 1);

  const add = (what: string) => {
    if (document.visibilityState === 'hidden' || lines.length >= LINES) return;
    // The first line in full, then only what is different: short enough to read in a photo.
    const now = measure();
    lines.push(`+${Date.now() - since} ms ${what}: ${now.filter((part, i) => part !== last[i]).join(', ') || 'the same'}`);
    last = now;
    try { localStorage.setItem(KEY, JSON.stringify([lines.join('\n'), ...older])); } catch { /* a private window keeps nothing */ }
  };
  const begin = (how: string) => {
    if (lines.length) { older.unshift(lines.join('\n')); older.length = Math.min(older.length, RETURNS - 1); }
    since = Date.now();
    last = [];
    const installed = window.matchMedia('(display-mode: standalone)').matches ? 'Home Screen app' : 'in the browser';
    lines = [`${new Date().toLocaleString('en-US')}, ${how}, version ${build}, ${installed}`, ...(left ? [`on leaving: ${left.line}`] : [])];
    add('back');
    timers.forEach(clearTimeout);
    timers = [50, 400, 1500, 3000, 10000].map(ms => setTimeout(() => add('later'), ms));
  };

  const stop = new AbortController();
  const on = (target: EventTarget, type: string, run: (e: Event) => void) =>
    target.addEventListener(type, run, { signal: stop.signal, capture: true, passive: true });
  on(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') left = { at: Date.now(), line: measure().join(', ') };
    else begin(left ? `away ${Math.round((Date.now() - left.at) / 1000)} s` : 'back');
  });
  if (window.visualViewport) on(window.visualViewport, 'resize', () => add('visible size changed'));
  on(window, 'resize', () => add('window size changed'));
  on(document, 'focusin', () => add('focus came'));
  on(document, 'focusout', () => add('focus left'));
  // The window's own, not the ones a box sends up through it.
  on(window, 'focus', e => { if (e.target === window) add('came in front'); });
  on(window, 'blur', e => { if (e.target === window) add('went behind'); });
  on(document, 'touchstart', e => { if ((e.target as Element | null)?.closest?.(BOX)) add('tap on a box'); });
  begin('opened');

  return () => {
    stop.abort();
    timers.forEach(clearTimeout);
    for (const name of Object.keys(RULERS)) document.getElementById(`screen-test-${name}`)?.remove();
  };
}
