/**
 * The screen test (#screen-test, Jan 2027, personnel orgs, an admin's own touch
 * device): what the screen measured each time the Hub came back from another
 * app. Two faults on a real iPad never show in the Simulator (no keyboard, only
 * iPadOS's small bar, after a return; a gap at the foot), so they need numbers
 * from that iPad before anything is changed for them.
 *
 * It keeps the last few returns on THIS device and sends nothing. A box is
 * named by its kind only, never its label, and never what is typed in it.
 * Once the cause is known it all goes: what to delete is in #screen-test.
 */
const KEY = 'hub.screenTest';
/** What was there on leaving. Stored, as iPadOS may throw the page away meanwhile. */
const LEFT = 'hub.screenTest.left';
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
  let lately = { what: '', at: 0 };
  let settled: ReturnType<typeof setTimeout> | undefined;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const older = readReturns().slice(0, RETURNS - 1);

  const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* a private window keeps nothing */ } };
  const add = (what: string) => {
    if (document.visibilityState === 'hidden') return;
    // Full: the middle goes, so the return itself and the newest lines both stay.
    if (lines.length >= LINES) lines.splice(LINES / 2, 2, '(some left out here)');
    // The first line in full, then only what is different: short enough to read in a photo.
    const now = measure();
    lines.push(`+${Date.now() - since} ms ${what}: ${now.filter((part, i) => part !== last[i]).join(', ') || 'the same'}`);
    last = now;
    write(KEY, [lines.join('\n'), ...older]);
  };
  // keyboardViewport.ts answers an event a frame later, so what it set is read
  // again once things are still. A stream of one kind (a pinch) is one line.
  const saw = (what: string) => {
    clearTimeout(settled);
    settled = setTimeout(() => add('settled'), 500);
    const at = Date.now();
    if (what !== lately.what || at - lately.at > 100) add(what);
    lately = { what, at };
  };
  const begin = (how: string) => {
    if (lines.length) { older.unshift(lines.join('\n')); older.length = Math.min(older.length, RETURNS - 1); }
    since = Date.now();
    last = [];
    lately = { what: '', at: 0 };
    const installed = window.matchMedia('(display-mode: standalone)').matches ? 'Home Screen app' : 'in the browser';
    let left: { at: number; line: string } | null = null;
    try { left = JSON.parse(localStorage.getItem(LEFT) ?? 'null'); } catch { /* as if none */ }
    write(LEFT, null);
    lines = [
      `${new Date().toLocaleString('en-US')}, ${how}${left ? ` after ${Math.round((since - left.at) / 1000)} s` : ''}, version ${build}, ${installed}`,
      ...(left ? [`on leaving: ${left.line}`] : []),
    ];
    add('back');
    timers.forEach(clearTimeout);
    timers = [50, 400, 1500, 3000, 10000].map(ms => setTimeout(() => add('later'), ms));
  };

  const stop = new AbortController();
  const on = (target: EventTarget, type: string, run: (e: Event) => void) =>
    target.addEventListener(type, run, { signal: stop.signal, capture: true, passive: true });
  on(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') write(LEFT, { at: Date.now(), line: measure().join(', ') });
    else begin('back');
  });
  if (window.visualViewport) on(window.visualViewport, 'resize', () => saw('visible size changed'));
  on(window, 'resize', () => saw('window size changed'));
  on(document, 'focusin', () => saw('focus came'));
  on(document, 'focusout', () => saw('focus left'));
  // The window's own, not the ones a box sends up through it.
  on(window, 'focus', e => { if (e.target === window) { last = []; saw('came in front'); } });
  on(window, 'blur', e => { if (e.target === window) saw('went behind'); });
  on(document, 'touchstart', e => { if ((e.target as Element | null)?.closest?.(BOX)) saw('tap on a box'); });
  begin('opened');

  return () => {
    stop.abort();
    timers.forEach(clearTimeout);
    clearTimeout(settled);
    for (const name of Object.keys(RULERS)) document.getElementById(`screen-test-${name}`)?.remove();
  };
}
