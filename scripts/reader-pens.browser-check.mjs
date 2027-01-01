#!/usr/bin/env node
/**
 * The pens' order on the marking bar (#reader-pen-order) in a real Chrome, by touch and by keyboard, on the AISO fixtures.
 * By hand, about a minute:
 *
 *   node scripts/reader-pens.browser-check.mjs [--url http://localhost:3000] [--shots <folder>] [--only 320|390|440|834|everywhere]
 *
 * Without --url it starts its own dev server. Not an iPad: Safari tells a held finger differently, so try the drag in the Simulator too.
 */
import { PAST_FRONT } from './reader-past-front.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5300 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'pens-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), subs = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else subs.forEach(f => f(m)); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

const PENS = 'hub.partReader.pens', MARKS = 'hub.fixture.marks', KEY = JSON.stringify(PENS);
const FIRST = [['pen', 'k'], ['pen', 'r'], ['pen', 'b'], ['pen', '#16a34a'], ['hi', 'k']].map(([t, c]) => ({ t, c, w: t === 'hi' ? 11 : 1.4, a: t === 'hi' ? 0.45 : 1 }));
const MANY = [...FIRST, ...['#111827', '#7c3aed', '#ea580c', '#0891b2', '#be185d', '#4d7c0f', '#92400e'].map(c => ({ t: 'pen', c, w: 3, a: 1 }))];
const ROW = '.dir-part-reader-pens', BTN = `[...document.querySelectorAll('${ROW} > button:not(.dir-part-reader-plus)')]`;

/** The marking bar, open, in a browser of its own: `kept` is what this device has already. */
async function open(w, h, kept = {}, library = false) {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId), errors = [];
  subs.push(m => { if (m.sessionId === sessionId && m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  // Every save of the pens that changes them is counted.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify({ 'hub.partReader.hinted': '1', 'hub.partReader.markTip': '1', ...kept })})) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    window.saves = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === ${KEY} && this.getItem(k) !== v) window.saves++; return set.call(this, k, v); };` });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 15_000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } check(false, `${w} by ${h}: waited in vain for ${what}`); return false; };
  const NAMED = name => `[...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
  const press = async name => { await until(NAMED(name), 40_000); await ev(`${NAMED(name)}?.click()`); await sleep(100); };
  const book = async () => { await press('Open all my music'); await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await ev(PAST_FRONT); };
  const mark = async () => { await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await press('Mark'); await until(`${BTN}.length`); await sleep(500); };
  const order = () => ev(`${BTN}.map(b => b.getAttribute('aria-label').replace(/, .*?(, not saved)?$/, '$1'))`);
  const kit = () => ev(`(() => { const r = document.querySelector('.dir-part-reader-bar').getBoundingClientRect(); return JSON.stringify({ bar: [r.left, r.top, r.width, r.height].map(Math.round), page: document.querySelector('.dir-part-reader-page canvas').getBoundingClientRect().top, marks: Object.keys(JSON.parse(localStorage.getItem('${MARKS}') ?? '{}')).filter(k => k !== 'readerSetup'), hand: document.querySelector('${ROW} > [aria-pressed="true"]')?.getAttribute('aria-label'), panel: !!document.querySelector('.dir-part-reader-kit > .dir-part-reader-sheet:not([data-open="off"])') }); })()`);
  const at = i => ev(`(() => { const b = ${BTN}[${i}]; b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; })()`);
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  /** Hold pen `from`, carry it to `x` by way of the page, and let go there: or have the system take the finger. */
  const drag = async (from, to, { end = 'touchEnd', hold = 450, stay = 0 } = {}) => {
    const [x0, y0, pw] = await at(from), x1 = typeof to === 'function' ? await to(x0, pw) : x0 + (to - from) * pw;
    await touch('touchStart', x0, y0); await sleep(hold);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', x0 + (x1 - x0) * i / 6, y0 - (i < 6 ? 60 : 0)); await sleep(20); }
    await sleep(80 + stay);
    const mid = await ev(`({ moving: document.querySelector('${ROW}').hasAttribute('data-moving'), shift: ${BTN}.map(b => b.style.transform).filter(Boolean).length })`);
    await touch(end); await sleep(200);
    return mid;
  };
  const key = async k => { const code = { Tab: 9, Enter: 13, Escape: 27 }[k]; for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); await sleep(100); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  await send('Page.navigate', { url: `${base}/director${library ? '' : '?role=member'}` });
  if (library) await library({ ev, until, press, send }); else await book();
  await mark();
  return { ev, until, press, book, mark, order, kit, at, touch, drag, key, shot, send, errors, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const size = async (w, h) => {
  const g = await open(w, h, { [PENS]: JSON.stringify(MANY) }), name = `${w} by ${h}`;
  const was = await g.order(), kit = await g.kit(), saves = () => g.ev('saves'), n = await saves();
  check(was.length === MANY.length, `${name}: the bar shows its ${MANY.length} pens (${was.length})`);
  // The highlighter to first place: past the edge of a row that scrolls, if this one does.
  const mid = await g.drag(4, async () => await g.ev(`document.querySelector('${ROW}').getBoundingClientRect().left`) > 0 ? Math.max(4, await g.ev(`Math.max(document.querySelector('${ROW}').getBoundingClientRect().left, (document.querySelector('.dir-part-reader-strip').getBoundingClientRect().left || 0)) + 6`)) : 6, { stay: 900 });
  const now = await g.order();
  check(mid.moving && mid.shift > 1, `${name}: held, it moves and the others make room (${mid.shift})`);
  check(/highlighter/.test(now[0]) && same(now.slice(1), was.filter((_, i) => i !== 4)), `${name}: the highlighter is first, the rest as they were (${now.slice(0, 5).join(', ')})`);
  check(await saves() === n + 1, `${name}: saved once (${await saves() - n})`);
  check(await g.kit() === kit, `${name}: nothing drawn, the page and the bar have not moved, no panel, the same pen in hand${await g.kit() === kit ? '' : ` (${kit} then ${await g.kit()})`}`);
  // Blue before red.
  await g.drag(3, 2);
  const blue = await g.order(); check(/blue/i.test(blue[2]) && /red/i.test(blue[3]), `${name}: blue before red (${blue.slice(0, 5).join(', ')})`);
  // To the last place: the row has to scroll under the finger.
  const far = await g.drag(0, async () => Math.min(await g.ev(`Math.min(document.querySelector('${ROW}').getBoundingClientRect().right, document.querySelector('.dir-part-reader-strip').getBoundingClientRect().right || innerWidth)`), w) - 6, { stay: 2600 });
  const end = await g.order(); check(far.moving && /highlighter/.test(end.at(-1)), `${name}: carried to the far end, it is last (place ${end.findIndex(x => /highlighter/.test(x)) + 1} of ${end.length})`);
  // Taken by the system, and a swipe: nothing changes.
  const m = await saves(); await g.drag(1, 0, { end: 'touchCancel' });
  check(same(await g.order(), end) && await saves() === m && !await g.ev(`${BTN}.some(b => b.style.transform) || document.querySelector('${ROW}').hasAttribute('data-moving')`), `${name}: a finger the system takes puts the pen back`);
  const swiped = await g.drag(3, 1, { hold: 0 }); check(!swiped.moving && same(await g.order(), end) && await saves() === m, `${name}: a swipe moves no pen`);
  // Held still where the row could scroll, let go by a mouse outside the bar, brought back, or a palm before the Pencil: no pen moves.
  const quiet = async what => { const now = await g.order(), moving = await g.ev(`document.querySelector('${ROW}').hasAttribute('data-moving')`); check(!moving && same(now, end) && await saves() === m, `${name}: ${what} moves no pen${moving ? ' (one is still held)' : same(now, end) ? '' : ` (${now.join(', ')})`}`); };
  const shut = async () => { if (JSON.parse(await g.kit()).panel) { await g.key('Escape'); await sleep(200); } };
  const mouse = (type, x, y, more = {}) => g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
  await g.ev(`(() => { document.querySelector('${ROW}').scrollLeft = 0; document.querySelector('.dir-part-reader-strip').scrollLeft = 0; })()`);
  const [ex, ey] = await g.ev(`(() => { const row = document.querySelector('${ROW}'), sc = row.scrollWidth > row.clientWidth ? row : row.closest('.dir-part-reader-strip'), r = sc.getBoundingClientRect(), b = row.children[0].getBoundingClientRect(); return [r.right - 8, b.top + b.height / 2]; })()`);
  await g.touch('touchStart', ex, ey); await sleep(900); await g.touch('touchEnd'); await sleep(200); await quiet('a slow press at the edge of the row');
  await shut();
  const hand = JSON.parse(await g.kit()).hand, [mx, my] = await g.at(2);
  await mouse('mousePressed', mx, my); await mouse('mouseMoved', mx, my - 200); await mouse('mouseReleased', mx, my - 200); await sleep(500); await mouse('mouseMoved', mx + 60, my, { button: 'none', buttons: 0 }); await quiet('a mouse flicked off the bar');
  await mouse('mousePressed', mx, my); await sleep(450); for (const dx of [40, 80, 40, 0]) { await mouse('mouseMoved', mx + dx, my); await sleep(40); } await mouse('mouseReleased', mx, my); await sleep(200); await quiet('a drag brought back');
  check(JSON.parse(await g.kit()).hand === hand && !JSON.parse(await g.kit()).panel, `${name}: and it takes up no pen and opens no panel`);
  check(await g.ev(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('.dir-part-reader').scrollWidth <= innerWidth`), `${name}: nothing hangs over the side`);
  // A tap takes a pen up, a second opens its options, and the two buttons work from the keyboard.
  const tap = async i => { const [x, y] = await g.at(i); await g.touch('touchStart', x, y); await sleep(40); await g.touch('touchEnd'); await sleep(350); };
  await tap(1); check(await g.ev(`${BTN}[1].getAttribute('aria-pressed') === 'true'`), `${name}: a tap takes a pen up`);
  await tap(1); check(await g.until(`document.querySelector('.dir-part-reader-kit > .dir-part-reader-sheet:not([data-open="off"])')`), `${name}: a second opens its options`);
  const B = word => `[...document.querySelectorAll('.dir-part-reader-kit > .dir-part-reader-sheet:not([data-open="off"]) button')].find(b => b.textContent.trim() === '${word}')`;
  const box = await g.ev(`['Move left', 'Move right', 'Delete pen'].map(t => [...document.querySelectorAll('.dir-part-reader-kit > .dir-part-reader-sheet:not([data-open="off"]) button')].find(b => b.textContent.trim() === t)).map(b => { if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return !!b.querySelector('svg') && r.left >= 0 && r.right <= innerWidth && r.height >= 44 && b.scrollWidth <= b.clientWidth + 1; })`);
  check(same(box, [true, true, true]), `${name}: Move left, Move right and Delete pen, each with a picture, all on the screen (${box})`);
  await g.shot(`${w}x${h}-options`);
  const mine = (await g.order())[1]; await g.ev(`${B('Move left')}.focus()`); await g.key('Enter');
  check((await g.order())[0] === mine && await g.ev(`${B('Move left')}.disabled && document.activeElement === ${B('Move right')}`), `${name}: Move left puts it first; the button goes out and the keys go to Move right`);
  await g.key('Enter'); check((await g.order())[1] === mine && await g.ev(`${BTN}[1].getAttribute('aria-pressed') === 'true' && document.activeElement === ${B('Move right')}`), `${name}: Move right puts it back, still in hand`);
  check(/place 2 of 12/.test(await g.ev(`[...document.querySelectorAll('.dir-part-reader [role=status]')].map(e => e.textContent).join(' ')`)), `${name}: and its place is read out`);
  // Last, as the Pencil writes: a palm on the pens, and the Pencil on the page a moment later.
  await shut(); const before = await g.order(), [px, py] = await g.at(1); await g.touch('touchStart', px, py); await sleep(100);
  await mouse('mousePressed', w / 2, h / 2, { pointerType: 'pen' }); await sleep(500); await g.touch('touchMove', px + 40, py); await sleep(100);
  const lifted = await g.ev(`document.querySelector('${ROW}').hasAttribute('data-moving')`); await g.touch('touchEnd'); await mouse('mouseReleased', w / 2, h / 2, { pointerType: 'pen' }); await sleep(200);
  check(!lifted && same(await g.order(), before), `${name}: a palm there before the Pencil lifts no pen`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`);
  await g.done();
};
/** The same order everywhere: after a pen not saved yet, on another piece, over a reload, in one's own library, and on a second device. */
const everywhere = async () => {
  // No highlighter is saved, so the bar shows the one it starts with, after the saved pens.
  const g = await open(834, 1194, { [PENS]: JSON.stringify([...FIRST.slice(0, 4), { t: 'pen', c: '#7c3aed', w: 5, a: 1 }]) }), hand = async () => JSON.parse(await g.kit()).hand;
  const was = await g.order(), held = await hand(); check(was.length === 6 && was[5] === 'Yellow highlighter, not saved', `a highlighter not saved yet is on the bar (${was.join(', ')})`);
  await g.drag(4, 0); const purple = await g.order(); check(same(purple, [was[4], ...was.slice(0, 4), was[5]]), `another pen moves, and it stays last and unsaved (${purple.join(', ')})`);
  await g.drag(5, 0); const all = await g.order(); check(same(all, ['Yellow highlighter', ...purple.slice(0, 5)]) && await hand() === held, `dropped in first place, it is saved there, and the pen in hand is still in hand (${all.join(', ')})`);
  await g.drag(4, 3); const last = await g.order();
  await g.press('Done'); await g.press('Next piece'); await g.mark(); check(same(await g.order(), last), 'the next piece shows the same order');
  await g.send('Page.reload'); await sleep(500); await g.book(); await g.mark(); check(same(await g.order(), last), 'and so does a reload');
  await sleep(2500); // the account's copy goes out a moment after a change
  const store = JSON.parse(await g.ev(`localStorage.getItem('${MARKS}')`)); check(!!store.readerSetup, 'the account has a copy');
  const only = { [MARKS]: JSON.stringify({ readerSetup: store.readerSetup }) };
  const two = await open(1024, 768, only); await two.until(`JSON.stringify(${BTN}.map(b => b.getAttribute('aria-label').split(',')[0])) === ${JSON.stringify(JSON.stringify(last.map(x => x.split(',')[0])))}`, 6000);
  check(same(await two.order(), last), `a second, clean browser on the same account shows the same order (${(await two.order()).join(', ')})`); await two.done();
  const lib = await open(834, 1194, only, async v => { await v.until(`document.querySelector('[title="Your own PDFs and setlists"]')`, 40_000); await v.ev(`document.querySelector('[title="Your own PDFs and setlists"]').click()`); await v.press('Accept Syrinx'); await v.press('Open Syrinx'); }).catch(e => { check(false, `the Music Library opens: ${e.message}`); return null; });
  if (lib) { await sleep(800); check(same(await lib.order(), last), `a Music Library file shows the same order (${(await lib.order()).join(', ')})`); await lib.done(); }
  check(!g.errors.length, `no errors ${g.errors.slice(0, 2).join(' ')}`); await g.done();
};

try {
  for (let i = 0; i < 240 && !await fetch(base).then(r => r.ok, () => false); i++) await sleep(250);
  const all = { 320: () => size(320, 568), 390: () => size(390, 844), 440: () => size(440, 956), 834: () => size(834, 1194), everywhere };
  const jobs = arg('--only') ? [all[arg('--only')]] : Object.values(all);
  await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await j().catch(e => check(false, e.stack)); }));
} finally {
  p.kill(); if (server) process.kill(-server.pid);
  await sleep(300); rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : 'all pass');
process.exit(failed ? 1 : 0);
