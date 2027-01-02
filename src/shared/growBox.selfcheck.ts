/**
 * Every text box grows to 75% of the visible screen, then scrolls, and fits
 * above an on-screen keyboard (#grow-boxes).
 *
 *   npx tsx src/shared/growBox.selfcheck.ts
 *
 * Grant, 2026-12-19: drag the corner to make a box bigger; it grows by itself
 * with the text until it is 75% of the screen, then only scrolls; with the
 * keyboard up it fits the part of the screen above the keyboard. This pins:
 *   1. the cap is 75% and the height rule (`nextHeight`): grows with the
 *      text, never past the cap, keeps its starting size, and keeps a size
 *      dragged by hand until the text grows past it;
 *   2. the keyboard rule: the visible height is the visual viewport's (iOS
 *      never shrinks the layout viewport for the keyboard), the box being
 *      typed in is sized again when it changes, and it is scrolled into the
 *      visual viewport, not the layout one;
 *   3. GrowTextarea is a real <textarea> sized on every value, and is the
 *      only textarea in src/. One is not a box at all: words typed on the
 *      music itself (PageText.tsx, #reader-page-text) stand where and as big
 *      as they will be kept, and the words themselves give it its size;
 *   4. the drag corner: `textarea { resize: vertical }` in base.css, and no
 *      stylesheet hides it, turns it sideways, or sizes a box by its content;
 *      on an iPhone or iPad, which draw none, a drawn corner a finger drags;
 *   5. Android: the viewport keeps `interactive-widget=resizes-content`
 *      (keyboardViewport.ts takes it back on iOS).
 */
import { pressSubmit } from './pressSubmit.ts';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { GROW_CAP, capFor, isDrag, nextHeight } from './autoGrow.ts';

let failed = 0;
const check = (ok: boolean, msg: string): void => { if (!ok) { failed++; console.error(`FAIL: ${msg}`); } };
const root = new URL('../../', import.meta.url).pathname;
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// 1. The cap and the rule.
check(GROW_CAP === 0.75, 'a box grows to 75% of the visible screen');
check(capFor(800) === 600 && capFor(400) === 300, 'the cap is 75% of the visible height');
const cap = capFor(800);
check(nextHeight(40, 80, cap, null).height === 80, 'a short text keeps the box at its starting size');
check(nextHeight(300, 80, cap, null).height === 300, 'the box grows with its text');
check(nextHeight(2000, 80, cap, null).height === 600, 'the box stops at 75% and its text scrolls');
check(nextHeight(2000, 80, capFor(300), null).height === 225, 'keyboard up: the box fits 75% of what is above it');
const big = nextHeight(120, 80, cap, { h: 400, text: 120 });
check(big.height === 400 && big.hand !== null, 'a box dragged bigger keeps its size');
check(nextHeight(300, 80, cap, { h: 400, text: 120 }).height === 400, '... while the text fits in it');
const past = nextHeight(420, 80, cap, { h: 400, text: 120 });
check(past.height === 420 && past.hand === null, '... and follows the text again once typed past it');
check(nextHeight(300, 80, cap, { h: 150, text: 300 }).height === 150, 'a box dragged smaller than its text keeps that size');
check(nextHeight(320, 80, cap, { h: 150, text: 300 }).hand === null, '... until the text grows past it');
check(nextHeight(100, 80, capFor(300), { h: 500, text: 100 }).height === 225, 'a dragged size gives way to the keyboard');
check(nextHeight(100, 80, cap, { h: 500, text: 100 }).height === 500, '... and comes back when the keyboard goes');

// 2. The keyboard.
const grow = noComments(read('src/shared/autoGrow.ts'));
check(/const visibleHeight = \(\): number => window\.visualViewport\?\.height \?\? window\.innerHeight;/.test(grow),
  'the visible height is the visual viewport (above the keyboard)');
check(/const cap = Math\.min\(capFor\(visibleHeight\(\)\), body \? body\.clientHeight - 2 \* MARGIN : Infinity\);/.test(grow),
  'fit() caps at 75% of the visible height, and inside a drawer at the drawer\'s own scrolling body');
check(/t\.style\.maxHeight = `\$\{cap\}px`;/.test(grow), 'the drag corner stops at the same cap');
check(/window\.visualViewport\?\.addEventListener\('resize', later\);/.test(grow), 'the keyboard coming or going sizes the box again');
const go = grow.slice(grow.indexOf('const go = () => {'), grow.indexOf('const later'));
check(/for \(const b of live\) fit\(b\);/.test(go), '... every box on screen (the keyboard often closes after the box lost focus)');
check(/keepCaret\(t\);\s*revealWhenStill\(t\);/.test(go), '... and the one typed in keeps its caret in it and comes above the keyboard');
check(/if \(still >= 5 \|\| \+\+frames > 60\) reveal\(t\);/.test(grow),
  '... once iOS has finished its own scroll to the caret (one on top of the other overshoots)');
check(/const seen = vv\.pageTop - window\.scrollY;\s*const top = seen \+ MARGIN;\s*const bottom = seen \+ vv\.height - MARGIN;/.test(grow),
  'reveal() measures against the visual viewport (pageTop - scrollY, which iOS 27 and Chrome agree on), never the layout one');
check(!/scrollIntoView/.test(grow), 'reveal() does not use scrollIntoView (it measures the layout viewport on an iPhone)');
check(/if \(r\.top - dy < top\) dy = r\.top - top;/.test(grow), 'reveal() never scrolls the box\'s top out of sight');

// 3. The component, and every textarea in src/.
const comp = noComments(read('src/shared/GrowTextarea.tsx'));
check(/return <textarea \{\.\.\.props\} ref=\{box\} \/>;/.test(comp), 'GrowTextarea is a real <textarea> (Chrome restores its text)');
check(/if \(t && fit\(t\)\) reveal\(t\);\s*\}, \[props\.value\]\);/.test(comp), 'GrowTextarea sizes itself on every new value');
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx|ts|css)$/.test(p)) out.push(p);
  }
  return out;
}
const files = walk(join(root, 'src'));
let boxes = 0;
const ON_PAGE = 'src/director/member/PageText.tsx';
check((read(ON_PAGE).match(/<textarea\b/g) ?? []).length === 1 && /<span aria-hidden>\{value \? /.test(read(ON_PAGE)), 'words typed on the music: one box, as big as its words');
for (const f of files.filter(p => p.endsWith('.tsx'))) {
  const src = read(f.slice(root.length));
  if (f.endsWith('GrowTextarea.tsx') || f.endsWith(ON_PAGE)) continue;
  check(!/<textarea\b/.test(src), `${f.slice(root.length)}: a bare <textarea>; use <GrowTextarea>`);
  boxes += (src.match(/<GrowTextarea\b/g) ?? []).length;
}
check(boxes > 0, 'the scan found the GrowTextareas (a scan that finds none proves nothing)');
check(/<GrowTextarea\b/.test(read('src/director/components/RichTextArea.tsx')), 'the announcement Message box grows');

// 4. The drag corner.
check(/^textarea \{ resize: vertical; \}$/m.test(noComments(read('src/base.css'))), 'base.css gives every text box a drag corner');
check(/const unGrip = drawsNoCorner\(\) \? grip\(t\) : null;/.test(grow)
  && /CSS\.supports\('-webkit-touch-callout', 'none'\) \|\| matchMedia\('\(pointer: coarse\)'\)\.matches/.test(grow),
  'an iPhone or iPad (which draws no CSS drag corner) gets a drawn one');
check(/t\.addEventListener\('touchstart', onTouch, \{ passive: false \}\);/.test(grow)
  && /if \(e\.touches\.length === 1 && inCorner\(p\.clientX, p\.clientY\)\) e\.preventDefault\(\);/.test(grow),
  '... whose drag does not scroll the page or open the keyboard');
check(/fit\(t\); \/\/ records the new size as the person's own/.test(read('src/shared/autoGrow.ts')),
  '... and whose size is kept like a dragged one');
check(!isDrag(0, 0) && !isDrag(3, -4) && isDrag(0, 8) && isDrag(0, -30), 'a still finger is a tap, a moving one a drag');
check(/dragging \|\|= isDrag\(m\.clientX - x0, m\.clientY - y0\);\s*if \(dragging\) t\.style\.height = /.test(grow), '... and a drag still sizes the box');
check(/if \(!dragging\) \{\s*if \(u\.type !== 'pointerup'\) return;[^}]*?t\.focus\(\);/.test(grow),
  '... and a tap in the corner opens the box for typing, as a tap anywhere else in it does');
for (const f of files.filter(p => p.endsWith('.css'))) {
  const css = noComments(read(f.slice(root.length))).replace(/^\.dir-part-reader-typing textarea \{[^}]*\}$/m, '');
  check(!/resize:\s*(none|both|horizontal)/.test(css), `${f.slice(root.length)}: a text box keeps its drag corner, downward only`);
  check(!/field-sizing/.test(css), `${f.slice(root.length)}: field-sizing would make the starting size the text's size`);
}

// 5. Android's keyboard resizes the page itself.
check(/<meta name="viewport" content="[^"]*interactive-widget=resizes-content/.test(read('index.html')),
  'the viewport keeps interactive-widget=resizes-content');

// 6. Return in a one-line box (LineBox) sends the form as an <input> does: never past a button that is off.
{
  const sent = (button: { disabled: boolean } | null) => {
    let n = 0;
    pressSubmit({ querySelector: () => button && { click: () => { if (!button.disabled) n++; } }, requestSubmit: () => { n++; } } as unknown as HTMLFormElement);
    return n;
  };
  check(sent({ disabled: false }) === 1, 'Return sends the form once');
  check(sent({ disabled: true }) === 0, 'Return does not send a form whose submit button is off');
  check(sent(null) === 1, 'Return sends a form that has no button');
  check(/pressSubmit\(e\.currentTarget\.form\)/.test(read('src/shared/LineBox.tsx')) && !/requestSubmit/.test(read('src/shared/LineBox.tsx')), 'LineBox sends through pressSubmit');
}

// #email-boxes: an address typed in a box turns after "@" or a dot, by the room it is given, never by its value.
{
  check(/if \(t\.inputMode === 'email'\) emailWrap\(t\);/.test(read('src/shared/autoGrow.ts')), 'fit() wraps an email box');
  const wrap = noComments(read('src/shared/emailWrap.ts'));
  check(/t\.style\.paddingRight =/.test(wrap) && !/t\.(value|textContent) =|setRangeText/.test(wrap), 'emailWrap changes the padding and never the value');
}

if (failed) { console.error(`growBox.selfcheck: ${failed} failed`); process.exit(1); }
console.log('growBox.selfcheck: ok');
