/**
 * The keyboard values never outlive the keyboard (#keyboard-stuck).
 *
 *   node --experimental-strip-types src/shared/keyboardViewport.selfcheck.ts
 *
 * Grant, 2026-12-20, AISO office on an iPhone Home Screen app: every time he
 * came back to the app a player card ended mid-screen over a blank cream
 * band, and nothing closed it. iOS had put the keyboard away while the app
 * was in the background and sent no visualViewport event on return, so
 * `--vv-h` / `--vv-pad` / `data-keyboard` kept their keyboard-up values.
 * This pins:
 *   1. `keyboardUp` is false with no field focused, a field that takes no
 *      typing focused, or the page hidden, whatever the visual viewport says;
 *   2. it is true only for a typing field with a shorter visible box at
 *      scale 1 (a pinch zoom is not a keyboard);
 *   3. the box is measured again on the events that come without a
 *      visualViewport event: focus changes, return to the app, window resize;
 *   4. the page fills the screen whatever the keyboard does (#page-fills,
 *      Grant 2026-12-31, two iPad pictures of pages that ended too high): the
 *      module runs here on a stand-in page, through the numbers logged in the
 *      iPad and iPhone Simulators.
 */
import { globSync, readFileSync } from 'node:fs';
import { coversPage, drawerHeight, initKeyboardViewport, keyboardUp } from './keyboardViewport.ts';

let failed = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) { failed++; console.error(`FAIL: ${what}`); }
};

const short = { height: 520, scale: 1 };
const full = { height: 956, scale: 1 };
const H = 956;
const email = { tagName: 'INPUT', type: 'email' };

// 1. Never up without a typing field, or while hidden.
check(!keyboardUp(short, H, null), 'nothing focused: no keyboard (the stuck case)');
check(!keyboardUp(short, H, { tagName: 'BODY' }), 'body focused: no keyboard');
check(!keyboardUp(short, H, { tagName: 'BUTTON' }), 'a button: no keyboard');
check(!keyboardUp(short, H, { tagName: 'INPUT', type: 'checkbox' }), 'a checkbox: no keyboard');
check(!keyboardUp(short, H, { tagName: 'INPUT', type: 'text', readOnly: true }), 'read-only field: no keyboard');
check(!keyboardUp(short, H, email, true), 'page hidden: no keyboard');

// 2. Up only for a typing field with a shorter box at scale 1.
check(keyboardUp(short, H, email), 'email field and a short box: keyboard up');
check(keyboardUp(short, H, { tagName: 'TEXTAREA' }), 'textarea: keyboard up');
check(keyboardUp(short, H, { tagName: 'INPUT' }), 'input with no type: keyboard up');
check(keyboardUp(short, H, { tagName: 'SELECT' }), 'select (picker wheel): up');
check(keyboardUp(short, H, { tagName: 'DIV', isContentEditable: true }), 'contenteditable: up');
check(!keyboardUp(full, H, email), 'full box: no keyboard');
check(!keyboardUp({ height: 520, scale: 1.8 }, H, email), 'pinch zoom: no keyboard');

// 3. Measured again where no visualViewport event comes.
const src = readFileSync(new URL('./keyboardViewport.ts', import.meta.url), 'utf8');
for (const ev of ['visibilitychange', 'pageshow', 'focusin', 'focusout']) {
  check(new RegExp(`addEventListener\\('${ev}', (schedule|resume)\\)`).test(src), `listens for ${ev}`);
}
check(/\[400, 1200\]\.map\(ms => setTimeout\(\(\) => settle\([\s\S]+const resume = \(e: Event\) => \{ schedule\(\); settleSoon\(/.test(src), 'resume measures again after iOS settles');
check(/setProperty\('--app-h'/.test(src), 'writes --app-h');
check(readFileSync(new URL('../director/director.css', import.meta.url), 'utf8').includes('height: var(--app-h, 100dvh)'),
  '.dir-app height follows --app-h (#keyboard-stuck, 2026-12-21)');
check(readFileSync(new URL('../public/public.css', import.meta.url), 'utf8').includes('height: calc(var(--app-h, 100dvh) / var(--pub-zoom, 1))'),
  '.pub-app height follows --app-h (#page-fills)');
const both = readFileSync(new URL('./bothSites.css', import.meta.url), 'utf8');
check(/html\[data-keyboard="up"\] \.hub-ask \{[^}]*var\(--vv-top\)[^}]*var\(--vv-h\)/.test(both), 'a question that takes words stands above the keyboard: Cancel and Decline lay behind it');
check(/@media print \{ \.hub-ask \{ display: none; \} \}/.test(both), 'a question on screen is not printed over the page');
check(/^:where\(button\) \{ color: inherit; \}$/m.test(readFileSync(new URL('../base.css', import.meta.url), 'utf8')), 'Safari on an iPhone paints a button with no colour of its own bright blue');
check(/^:where\(button, input, select, textarea\) \{ font-family: inherit; \}$/m.test(readFileSync(new URL('../base.css', import.meta.url), 'utf8')), 'a list or a button with no font of its own was in Arial, not the page\'s letters');
// Large text zooms .pub-app, and zoom enlarges dvh and --app-h too.
check(/setProperty\('--pub-zoom', String\(size\)\)/.test(readFileSync(new URL('../public/components/TextSize.tsx', import.meta.url), 'utf8')), 'the text size says how much it zooms');
for (const f of globSync(new URL('../public/**/*.css', import.meta.url).pathname)) {
  for (const line of readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n')) {
    check(!/\ddvh|--app-h|--vv-(top|h)\b/.test(line) || line.includes('--pub-zoom'), `${f.split('/src/')[1]}: a height of the screen divides by --pub-zoom: ${line.trim()}`);
  }
}
// Drawers over the small bar stop at the bar (69), over a keyboard or a picker wheel at what iOS says.
check(drawerHeight({ height: 782 }, 1000, { tagName: 'INPUT' }) === 931, 'a drawer over the small bar reaches the bar');
check(drawerHeight({ height: 950 }, 1000, { tagName: 'INPUT' }) === 950, 'and never ends above what iOS says is in view');
check(drawerHeight({ height: 502 }, 1000, { tagName: 'INPUT' }) === 502, 'a drawer over a keyboard: what iOS says');
check(drawerHeight({ height: 782 }, 1000, { tagName: 'SELECT' }) === 782, 'a picker wheel is solid: what iOS says');
check(/Math\.abs\(dy\) > 1 && \(coversPage\(vv, html\.clientHeight\) \|\|/.test(readFileSync(new URL('./autoGrow.ts', import.meta.url), 'utf8')),
  'a text box lifts the page for a keyboard only, not for the small bar');
// [covered, of a page this tall]: iPad 13-inch upright and sideways, iPhone upright and sideways; then the bar.
for (const [c, h] of [[403, 1344], [498, 1000], [328, 797], [190, 390]]) check(coversPage({ height: h - c }, h), `coversPage: a keyboard over ${c} of ${h}`);
for (const [c, h] of [[170, 1344], [218, 1000], [218, 800], [218, 720]]) check(!coversPage({ height: h - c }, h), `coversPage: the small bar over ${c} of ${h} is no keyboard`);
check(/\.dir-app, \.pub-app, \.dir-content, \.pub-content \{\s*height: auto !important;\s*overflow: visible !important;/.test(readFileSync(new URL('../base.css', import.meta.url), 'utf8')),
  'a screen prints whole, not one sheet of it');
check(/@media print \{[^}]*:root \{ --app-h: auto !important; \}/.test(readFileSync(new URL('../base.css', import.meta.url), 'utf8')),
  'a printout is not cut at the window\'s height');
check(/window\.addEventListener\('resize', schedule\)/.test(src), 'listens for window resize');
check(/active = document\.activeElement[\s\S]{0,80}keyboardUp\(vv, document\.documentElement\.clientHeight,\s*active/.test(src),
  'apply() asks keyboardUp with the focused element');

// 4. The page fills the screen, in any order of events. `vv` is the visible
// height, `ch` the page's own (clientHeight), `dvh` is never read here.
type Box = { tagName: string; type?: string; foot?: number };
const page = async (run: (p: {
  set: (v: { vv?: number; ch?: number; scrollY?: number; scale?: number; active?: Box | null; long?: number; hidden?: boolean }) => void;
  fire: (on: 'vv' | 'window' | 'document', ev: string) => void; tick: () => void; wait: (between?: () => void) => void; waiting: () => number;
  h: () => string | undefined; vvh: () => string | undefined; y: () => number; asked: () => number; kb: () => string | undefined;
}) => void, meta: { content: string } | null = null, ios = true) => {
  const props = new Map<string, string>();
  const frames: (() => void)[] = []; let asked = 0; let timers: { id: number; f: () => void }[] = []; let id = 0;
  const vv = Object.assign(new EventTarget(), { height: 1344, scale: 1, offsetTop: 0 });
  const win = Object.assign(new EventTarget(), {
    visualViewport: vv, scrollY: 0, scrollTo: (o: number | { top: number; behavior?: string }) => { if (typeof o === 'number') asked++; else if (o.behavior === 'instant') win.scrollY = o.top; },
  });
  const root = {
    clientHeight: 1344, scrollHeight: 1344, dataset: {} as Record<string, string>,
    style: { setProperty: (k: string, v: string) => props.set(k, v), removeProperty: (k: string) => props.delete(k) },
  };
  const doc = Object.assign(new EventTarget(), {
    documentElement: root, activeElement: null as unknown, visibilityState: 'visible', querySelector: () => meta,
  });
  const g = globalThis as Record<string, unknown>;
  const was = { st: g.setTimeout, ct: g.clearTimeout };
  Object.assign(g, {
    window: win, document: doc, CSS: { supports: () => ios },
    requestAnimationFrame: (f: () => void) => frames.push(f), setTimeout: (f: () => void) => { timers.push({ id: ++id, f }); return id; },
    clearTimeout: (n: number) => { timers = timers.filter(t => t.id !== n); },
  });
  const tick = () => { for (const f of frames.splice(0)) f(); };
  try {
    initKeyboardViewport(); tick();
    run({
      set: v => {
        if (v.vv !== undefined) vv.height = v.vv;
        if (v.hidden !== undefined) doc.visibilityState = v.hidden ? 'hidden' : 'visible';
        if (v.scale !== undefined) vv.scale = v.scale;
        if (v.ch !== undefined) root.clientHeight = root.scrollHeight = v.ch;
        if (v.long !== undefined) root.scrollHeight = v.long;
        if (v.scrollY !== undefined) win.scrollY = v.scrollY;
        if (v.active !== undefined) doc.activeElement = v.active && { ...v.active, matches: () => false, getBoundingClientRect: () => ({ bottom: (v.active?.foot ?? 400) - win.scrollY }) };
      },
      fire: (on, ev) => { (on === 'vv' ? vv : on === 'window' ? win : doc).dispatchEvent(new Event(ev)); },
      tick, wait: between => { tick(); for (const t of timers.splice(0)) { t.f(); tick(); between?.(); } }, waiting: () => timers.length,
      h: () => props.get('--app-h'), vvh: () => props.get('--vv-h'), asked: () => asked, y: () => win.scrollY, kb: () => root.dataset.keyboard,
    });
  } finally { g.setTimeout = was.st; g.clearTimeout = was.ct; }
};
const area = { tagName: 'TEXTAREA' };

await page(p => { // iPad upright: the box loses focus first, the keyboard is still on screen
  p.set({ active: area }); p.fire('document', 'focusin'); p.set({ vv: 941 }); p.fire('vv', 'resize'); p.tick();
  check(p.h() === '1344px' && p.kb() === 'up', 'typing: the page keeps its height, the drawers get the visible one');
  p.set({ active: null }); p.fire('document', 'focusout'); p.tick();
  check(p.h() === '1344px', 'focus gone, keyboard still up: the page stays full');
  p.wait(); check(p.h() === '1344px', 'and no last resize ever comes: still full');
});
await page(p => { // picture 2: the small keyboard bar stays, nothing in the page has focus
  p.set({ vv: 1275.5 }); p.fire('vv', 'resize'); p.wait();
  check(p.h() === '1344px', 'the small keyboard bar: no band at the foot');
});
await page(p => { // picture 1: sideways with the keyboard up, focus gone, then upright with the short height left over
  p.set({ active: area }); p.fire('document', 'focusin'); p.set({ vv: 439.75, ch: 1000 }); p.fire('window', 'resize'); p.tick();
  check(p.h() === '1000px', 'turned while typing: the page takes the new height');
  p.set({ active: null, scrollY: 30 }); p.fire('document', 'focusout'); p.tick();
  check(p.h() === '1000px', 'sideways, focus gone, keyboard up: full');
  p.set({ ch: 1344 }); p.fire('window', 'resize'); p.wait();
  check(p.h() === '1344px', 'turned upright with a left-over short height: full');
  check(p.y() === 0, 'the page iOS pushed up under the strip comes back down');
});
await page(p => { // back in the app with a stale short box, with and without the field still focused
  for (const active of [area, null]) {
    p.set({ active, vv: 626.5 }); p.fire('document', 'visibilitychange'); p.wait();
    check(p.h() === '1344px', `back in the app, ${active ? 'field focused' : 'no focus'}: full`);
  }
});
await page(p => { // the keyboard's own hide key: the box keeps focus, a small bar stays, and so did iOS's lift
  for (const [foot, bar, y, say] of [
    [560, 782.5, 0, 'the page comes back down'], [960, 782.5, 0, 'a low box too: the bar is not a keyboard'],
    [560, 600, 69, 'only a shorter keyboard (iOS opens one in two steps, 401 then 469): the lift stays'],
  ] as const) {
    p.set({ ch: 1000, vv: 502, scrollY: 260, active: { ...area, foot } }); p.fire('vv', 'resize'); p.wait();
    check(p.y() === 260, 'the keyboard opens: the lift is iOS\'s own');
    p.set({ vv: bar, scrollY: 69 }); p.fire('vv', 'resize'); p.wait();
    check(p.y() === y && p.h() === '1000px', say);
  }
});
await page(p => { // back in the app with the page still lifted, whichever event iOS sends
  for (const [on, ev] of [['window', 'pageshow'], ['document', 'visibilitychange']] as const) {
    p.set({ scrollY: 137 }); p.fire(on, ev); p.wait(); check(p.y() === 0, `${ev}: the lifted page comes back down`);
  }
  let late = 69; // iOS lifts it again between the two looks
  p.fire('document', 'focusout'); p.wait(() => { p.set({ scrollY: late }); late = 0; });
  check(p.y() === 0, 'a late lift is caught by the second look');
  p.fire('document', 'visibilitychange'); p.tick(); p.set({ ch: 1000, vv: 1000 }); p.wait();
  check(p.h() === '1000px', 'a height that changed with no event is measured again');
  p.set({ vv: 400, active: { ...area, foot: 900 }, scrollY: 260 }); p.fire('document', 'visibilitychange'); p.wait();
  check(p.y() === 260, 'back while typing low: the lift stays');
  p.set({ vv: 700 }); p.fire('vv', 'resize'); p.wait();
  p.set({ active: { ...area, foot: 800 }, scrollY: 260 }); p.fire('document', 'visibilitychange'); p.wait();
  check(p.y() === 260, 'the box would be covered without the lift: it stays');
  p.set({ active: { ...area, foot: 650 } }); p.fire('document', 'visibilitychange'); p.wait();
  check(p.y() === 0, 'back with the box in view and a height left over: the page comes down');
  p.set({ vv: 400, active: { ...area, foot: 900 }, scrollY: 260 }); p.fire('vv', 'resize'); p.wait();
  p.set({ vv: 1000 }); p.fire('vv', 'resize'); p.wait();
  check(p.y() === 0, 'and comes down when the keyboard goes');
  p.set({ vv: 400, scrollY: 260 }); p.fire('document', 'focusin'); p.wait(); // no resize event said so
  p.set({ vv: 1000 }); p.fire('vv', 'resize'); p.wait();
  check(p.y() === 0, 'and when its opening sent no event');
});
await page(p => { // from one field to a low one: iOS has lifted the page, and its visible height is not short yet
  p.fire('document', 'focusout'); p.set({ active: { ...area, foot: 900 }, scrollY: 323 }); p.fire('document', 'focusin'); p.wait();
  check(p.y() === 323, 'a field just tapped keeps its lift');
  for (const [on, ev] of [['vv', 'resize'], ['document', 'visibilitychange']] as const) { // timers left from before the tap
    p.set({ vv: 941, active: null, scrollY: 0 }); p.fire('vv', 'resize'); p.wait();
    p.set({ vv: 1344 }); p.fire(on, ev); p.tick();
    p.set({ active: { ...area, foot: 900 }, scrollY: 323 }); p.fire('document', 'focusin'); p.wait();
    check(p.y() === 323, `a field tapped just after ${ev} keeps its lift`);
  }
});
await page(p => { // the height itself, and the timers
  p.set({ vv: 1000, ch: 941 }); p.fire('vv', 'resize'); p.tick();
  check(p.h() === '1000px', 'a layout height left short: the visible one is the page');
  p.set({ vv: 300, ch: 300, hidden: true }); p.fire('vv', 'resize'); p.tick();
  check(p.h() === '1000px', 'in the background: nothing is measured');
  for (let i = 0; i < 60; i++) { p.set({ vv: 300 + i * 10 }); p.fire('vv', 'resize'); p.tick(); }
  check(p.waiting() === 2, 'a keyboard sliding away leaves two timers, not two a frame');
  p.set({ vv: 400 }); p.wait(); p.fire('vv', 'resize'); p.tick(); check(p.waiting() === 0, 'a keyboard coming up starts none');
});
await page(p => { // a drawer with the small bar, then the keyboard
  p.set({ ch: 1000, vv: 782.5, active: area }); p.fire('vv', 'resize'); p.tick();
  check(p.vvh() === '931px', 'a drawer over the small bar reaches down to it');
  p.set({ vv: 502 }); p.fire('vv', 'resize'); p.tick();
  check(p.vvh() === '502px', 'and over the keyboard stops above it');
});
await page(p => { // loaded again with the keyboard up: the header is drawn once something asks for a scroll
  p.fire('window', 'pageshow'); p.wait(); check(p.asked() === 4, 'a page just shown asks for a scroll, both looks');
  p.fire('document', 'visibilitychange'); p.wait(); p.fire('document', 'focusout'); p.wait(); check(p.asked() === 4, 'nothing else does');
  p.set({ active: area }); p.fire('window', 'pageshow'); p.wait(); check(p.asked() === 4, 'not while someone is typing');
  p.set({ active: null, long: 4000 }); p.fire('window', 'pageshow'); p.wait(); check(p.asked() === 4, 'nor on a page that really scrolls');
});
await page(p => { // left alone: a page that really scrolls, a pinch zoom, someone typing
  p.set({ scrollY: 500, long: 4000 }); p.fire('document', 'focusout'); p.wait();
  check(p.y() === 500, 'a long page keeps its place');
  p.set({ scrollY: 80, long: 1344, scale: 2, vv: 672 }); p.fire('document', 'focusout'); p.wait();
  check(p.y() === 80 && p.h() === '1344px', 'a pinch zoom is not moved');
  p.set({ scale: 1, vv: 941, active: area }); p.fire('vv', 'resize'); p.wait();
  p.set({ scrollY: 200, active: null }); p.fire('document', 'focusout'); p.set({ active: area }); p.wait();
  check(p.y() === 200, 'from one field to the next: the page stays where the field is');
});

// iPadOS 27.3 began to obey `resizes-content` (#page-fills, his iPad's own log,
// 2027-01-01): the page itself ends above the keyboard or the small bar, and a
// left-over keyboard height would leave a taller gap. Before, it ignored it.
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').match(/<meta name="viewport" content="([^"]*)"/)![1];
for (const ios of [true, false]) {
  const meta = { content: html };
  await page(p => {
    const above = (top: number) => (/interactive-widget=resizes-content/.test(meta.content) ? top : 1000);
    p.set({ vv: 1000, ch: 1000 }); p.fire('window', 'resize'); p.tick();
    p.set({ active: { tagName: 'INPUT', type: 'tel' }, vv: 932, ch: above(932) }); p.fire('vv', 'resize'); p.wait();
    check(p.h() === (ios ? '1000px' : '932px'), ios ? 'iPadOS 27.3, the small bar: the page still fills the screen' : 'Android: the page ends above the keyboard, as before');
    p.set({ vv: 502, ch: above(502) }); p.fire('document', 'visibilitychange'); p.wait();
    check(!ios || (p.h() === '1000px' && p.kb() === 'up'), 'iPadOS 27.3, a keyboard: the page keeps its height and the drawers know');
  }, meta, ios);
  check(meta.content === (ios ? `${html.replace('resizes-content', 'resizes-visual')}, maximum-scale=1` : html),
    'iOS gets resizes-visual (overlays-content would hide the keyboard from the drawers), Android its own line');
}

if (failed) { console.error(`${failed} keyboard viewport check(s) failed`); process.exit(1); }
console.log('keyboardViewport.selfcheck: all checks pass');
