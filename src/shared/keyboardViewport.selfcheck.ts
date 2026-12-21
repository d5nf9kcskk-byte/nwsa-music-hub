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
 *      visualViewport event: focus changes, return to the app, window resize.
 */
import { readFileSync } from 'node:fs';
import { keyboardUp } from './keyboardViewport.ts';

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
check(/const resume = \(\) => \{ schedule\(\); setTimeout\(schedule/.test(src), 'resume measures again after iOS settles');
check(/setProperty\('--app-h'/.test(src), 'writes --app-h with no keyboard up');
check(readFileSync(new URL('../director/director.css', import.meta.url), 'utf8').includes('height: var(--app-h, 100dvh)'),
  '.dir-app height follows --app-h (#keyboard-stuck, 2026-12-21)');
check(/window\.addEventListener\('resize', schedule\)/.test(src), 'listens for window resize');
check(/keyboardUp\(vv, document\.documentElement\.clientHeight,\s*document\.activeElement/.test(src),
  'apply() asks keyboardUp with the focused element');

if (failed) { console.error(`${failed} keyboard viewport check(s) failed`); process.exit(1); }
console.log('keyboardViewport.selfcheck: all checks pass');
