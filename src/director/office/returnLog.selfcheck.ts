/**
 * The screen test (#screen-test): it keeps the last few returns on the device,
 * never a typed word or a label, and has no way to send anything.
 *   node --experimental-strip-types src/director/office/returnLog.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { keepReturns, readReturns } from './returnLog.ts';

let failed = 0;
const check = (ok: boolean, what: string) => { if (!ok) { failed++; console.error(`FAIL: ${what}`); } };

const store = new Map<string, string>();
const timers = new Set<() => void>();
const vv = Object.assign(new EventTarget(), { height: 1178, offsetTop: 0, scale: 1 });
const box = {
  tagName: 'TEXTAREA', value: 'SECRET WORDS', ariaLabel: 'SECRET LABEL', placeholder: 'SECRET HINT',
  matches: () => true, closest: () => box, getAttribute: (n: string) => (n === 'type' ? null : `SECRET ${n}`),
};
const made = new Map<string, { id: string }>();
const doc = Object.assign(new EventTarget(), {
  visibilityState: 'visible', activeElement: box, hasFocus: () => true,
  documentElement: { clientHeight: 1178, dataset: {}, style: { getPropertyValue: () => '1178px' } },
  querySelector: () => ({ getBoundingClientRect: () => ({ bottom: 1109 }) }),
  getElementById: (id: string) => (made.has(id) ? { getBoundingClientRect: () => ({ height: 1210 }), remove: () => made.delete(id) } : null),
  createElement: () => ({ id: '', style: {}, setAttribute: () => {} }),
  body: { appendChild: (el: { id: string }) => made.set(el.id, el) },
});
const win = Object.assign(new EventTarget(), {
  visualViewport: vv, innerHeight: 1178, outerHeight: 1210, scrollY: 0, screen: { width: 834, height: 1210 },
  matchMedia: () => ({ matches: true }),
});
Object.assign(globalThis, {
  window: win, document: doc,
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
  setTimeout: (f: () => void) => { timers.add(f); return f; }, clearTimeout: (f: () => void) => timers.delete(f),
});
const go = (state: 'hidden' | 'visible') => { doc.visibilityState = state; doc.dispatchEvent(new Event('visibilitychange')); };

const stop = keepReturns('abc1234');
check(readReturns().length === 1 && /opened, version abc1234, Home Screen app/.test(readReturns()[0]), 'an opening is kept, with the version');

go('hidden');
vv.dispatchEvent(new Event('resize'));
check(readReturns()[0].split('\n').length === 2, 'nothing is added while the Hub is away');
go('visible');
vv.height = 1110;
vv.dispatchEvent(new Event('resize'));
for (const f of [...timers]) f();
const back = readReturns()[0];
check(/^[^\n]*back after \d+ s, version/.test(back) && back.includes('\non leaving: '), 'a return says how long it was away, and what was there on leaving');
check(/\+\d+ ms visible size changed: visible 1110 from 0 x1\n/.test(back) && / later: the same\n/.test(back), 'after the first line only a change is written');
check(/\+\d+ ms back: visible 1178 from 0 x1, page 1178, inner 1178, outer 1210, screen 834x1210, set 1178px, app ends 1109, lvh 1210, dvh 1210, pinned 1210, inset 1210, scrolled 0, box textarea, in front/.test(back), 'the first line has every number the fault needs');
check(back.split('\n').filter(l => / later: /.test(l)).length === 5, 'and is measured again five times after');
check(readReturns().length === 2, 'the opening is still there under it');

check(timers.size > 5 && / settled: /.test(back), 'an event is read again once things are still');
const size = () => readReturns()[0].split('\n').length;
vv.dispatchEvent(new Event('resize'));
const was = size();
for (let i = 0; i < 50; i++) vv.dispatchEvent(new Event('resize'));
check(size() === was, 'a pinch is one line, not one a frame');
for (let i = 0; i < 200; i++) doc.dispatchEvent(new Event(i % 2 ? 'focusin' : 'focusout'));
vv.height = 1055;
win.dispatchEvent(new Event('resize'));
check(size() === 60 && readReturns()[0].startsWith(back.split('\n').slice(0, 5).join('\n')), 'one return stays short and keeps its start');
check(/window size changed: visible 1055 [^\n]*$/.test(readReturns()[0]), 'and its newest line');
for (let i = 0; i < 20; i++) { go('hidden'); go('visible'); }
check(readReturns().length === 6, 'only the last six are kept');
for (const e of ['focusin', 'focusout', 'touchstart']) doc.dispatchEvent(new Event(e));
check(!/SECRET/.test([...store.values()].join()), 'no typed word, label or hint is kept');

stop();
// iPadOS throws the page away while the Hub is behind: the next opening still says so.
const again = keepReturns('abc1234');
go('hidden'); again(); doc.visibilityState = 'visible';
const reload = keepReturns('abc1234');
check(/^[^\n]*opened after \d+ s, version[^\n]*\non leaving: [^\n]*box textarea/.test(readReturns()[0]), 'a page thrown away while behind keeps what was there on leaving');
reload();
const before = store.get('hub.screenTest');
go('hidden'); go('visible');
check(store.get('hub.screenTest') === before && made.size === 0 && timers.size === 0, 'stopping stops it and takes its rulers out');
store.set('hub.screenTest', '{broken');
check(readReturns().length === 0, 'a broken record reads as none');

const src = ['./returnLog.ts', './ScreenTest.tsx'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
check(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|firebase|firestore|\.value\b|innerText|textContent/i.test(src), 'nothing in it can send, or reads what is typed');
const alerts = readFileSync(new URL('./OfficeAlerts.tsx', import.meta.url), 'utf8');
check(alerts.indexOf('if (!mine) return null;') > 0 && alerts.indexOf('if (!mine) return null;') < alerts.indexOf('<ScreenTestRow'), 'only an owner or admin has it');

if (failed) { console.error(`${failed} screen test check(s) failed`); process.exit(1); }
console.log('screen test OK');
