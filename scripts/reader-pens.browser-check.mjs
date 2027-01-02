#!/usr/bin/env node
/**
 * The pens' order on the marking bar (#reader-pen-order) in a real Chrome, by touch and by keyboard, on the AISO fixtures.
 * By hand, about a minute:
 *
 *   node scripts/reader-pens.browser-check.mjs [--url http://localhost:3000] [--shots <folder>] [--only 320|390|440|834|everywhere|change|phone|bar|barphone|barside]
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

const NAMED = name => `[...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;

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
  const press = async name => { await until(NAMED(name), 40_000); await ev(`${NAMED(name)}?.click()`); await sleep(100); };
  const book = async () => { await press('Open all my music'); await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await ev(PAST_FRONT); };
  const mark = async () => { await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await press('Mark'); await until(`${BTN}.length`); await sleep(500); };
  const order = () => ev(`${BTN}.map(b => b.getAttribute('aria-label').replace(/, .*?(, not saved)?$/, '$1'))`);
  const kit = () => ev(`(() => { const r = document.querySelector('.dir-part-reader-bar').getBoundingClientRect(); return JSON.stringify({ bar: [r.left, r.top, r.width, r.height].map(Math.round), page: document.querySelector('.dir-part-reader-page canvas').getBoundingClientRect().top, marks: Object.keys(JSON.parse(localStorage.getItem('${MARKS}') ?? '{}')).filter(k => k !== 'readerSetup'), hand: document.querySelector('${ROW} > [aria-pressed="true"]')?.getAttribute('aria-label'), panel: !!document.querySelector('.dir-part-reader-kit > .dir-part-reader-sheet:not([data-open="off"])') }); })()`);
  const at = i => ev(`(() => { const b = ${BTN}[${i}]; b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; })()`);
  const touch = (type, x, y, at) => send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }], ...(at && { timestamp: at / 1000 }) });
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
  const key = async k => { const code = { Tab: 9, Enter: 13, Escape: 27, ' ': 32 }[k]; for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...(type === 'keyDown' && { Enter: { text: '\r' }, ' ': { text: ' ' } }[k]) }); await sleep(100); };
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
/** A pen changes where it stands, Duplicate, Plus, the eraser's colour, and the shapes' own look (#reader-pen-copy, #reader-shape-look). */
const change = async (w, h) => {
  const g = await open(w, h), name = `${w} by ${h}`, all = () => g.ev(`${BTN}.map(b => b.getAttribute('aria-label'))`), hand = () => g.ev(`${BTN}.flatMap((b, i) => b.getAttribute('aria-pressed') === 'true' ? [i] : []).join()`);
  const tap = async i => { const [x, y] = await g.at(i); await g.touch('touchStart', x, y); await sleep(40); await g.touch('touchEnd'); await sleep(300); };
  const mouse = (type, x, y) => g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' });
  const line = async y => { await mouse('mousePressed', w * 0.35, h * y); for (let i = 1; i < 9; i++) await mouse('mouseMoved', w * 0.35 + i * 9, h * y); await mouse('mouseReleased', w * 0.35 + 72, h * y); await sleep(700); /* a finger sooner than this after the Pencil is a palm */ return (await marks()).at(-1); };
  const marks = async () => Object.values(JSON.parse(await g.ev(`localStorage.getItem('${MARKS}') ?? '{}'`))).flatMap(d => Object.values(d)).flatMap(d => Object.values(d?.strokes ?? {})).filter(s => s?.tool && !s.x).sort((a, b) => a.t - b.t);
  const SHEET = `document.querySelector('.dir-part-reader-kit > .dir-part-reader-sheet:not([data-open="off"])')`;
  const slide = async (label, v) => { await g.until(`${SHEET}?.querySelector('input[type=range][aria-label^="${label}"]')`); await g.ev(`(() => { const i = ${SHEET}.querySelector('input[type=range][aria-label^="${label}"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${v}'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(150); };
  const inSheet = async word => { await g.ev(`[...${SHEET}.querySelectorAll('button')].find(b => b.textContent.trim() === '${word}').click()`); await sleep(200); };
  const shut = async () => { if (await g.ev(`!!${SHEET}`)) { await g.key('Escape'); await sleep(250); } };
  const was = await all(); await tap(1); await tap(1); await slide('Thickness', 3.1);
  let now = await all(); check(now.length === was.length && /^Red pen, 3\.1 pt/.test(now[1]) && same(now.filter((_, i) => i !== 1), was.filter((_, i) => i !== 1)) && await hand() === '1', `${name}: a pen changed is the same pen, in its place (${now[1]}, ${now.length} pens, ${await hand()} in hand)`);
  await shut(); const red = await line(0.4); check(red?.w === 3.1, `${name}: and it writes as it now is (${red?.w} pt)`);
  await tap(1); await slide('Thickness', 2.2); now = await all(); check(now.length === was.length && /^Red pen, 2\.2 pt/.test(now[1]), `${name}: changed again after it has written, it is still one pen (${now.length})`);
  check((await marks()).find(m => m.t === red.t)?.w === 3.1, `${name}: and the line it drew before stays as it was`);
  await g.shot(`${w}x${h}-duplicate`); await inSheet('Duplicate'); now = await all();
  check(now.length === was.length + 1 && now[1] === now[2] && await hand() === '2', `${name}: Duplicate puts a second one beside it, and only that one is in hand (${await hand()})`);
  const aim = i => g.ev(`(() => { const r = ${BTN}[${i}].getBoundingClientRect(); return Math.round(innerWidth - r.left - r.width / 2) - parseFloat(document.documentElement.style.getPropertyValue('--rd-sheet-aim')); })()`);
  check(Math.abs(await aim(2)) < 1.5, `${name}: and the panel stands by the second one (${await aim(2)})`);
  await inSheet('Move right'); check(await hand() === '3' && Math.abs(await aim(3)) < 1.5, `${name}: moved along the bar, the panel goes with it (${await hand()}, ${await aim(3)})`); await inSheet('Move left');
  await slide('Opacity', 0.5); now = await all(); check(/50%/.test(now[2]) && /100%/.test(now[1]), `${name}: what is changed then is the copy (${now[1]}; ${now[2]})`);
  await slide('Opacity', 1); await shut(); await tap(1); check(await hand() === '1', `${name}: two alike: the one tapped is the one in hand (${await hand()})`);
  await tap(1); await inSheet('Delete pen'); now = await all(); check(now.length === was.length, `${name}: Delete takes one of the two (${now.length})`);
  const n = now.length; await g.press('New pen'); await sleep(200); now = await all();
  check(now.length === n + 1 && /^Black pen, 1\.4 pt, 100%$/.test(now.at(-1)) && await hand() === `${n}`, `${name}: plus puts a black pen at the end, in hand (${now.at(-1)}, ${await hand()})`);
  check(await g.ev(`(() => { const b = ${BTN}.at(-1).getBoundingClientRect(), row = document.querySelector('.dir-part-reader-bar').getBoundingClientRect(); return b.left >= row.left - 1 && b.right <= row.right + 1; })()`), `${name}: and it is in sight`);
  await g.press('Eraser'); await g.press('Color, size'); await g.until(SHEET); await inSheet('Teal'); await sleep(200); const teal = await all();
  check(same(teal.slice(0, now.length), now) && /^Teal pen/.test(teal.at(-1)) && teal.length === now.length + 1 && await hand() === `${now.length}`, `${name}: a colour taken with the eraser in hand repaints no pen (${teal.at(-1)}, ${teal.length})`);
  await g.press('Eraser'); await g.press('Color, size'); await g.until(SHEET); await inSheet('Teal'); await sleep(200); check(same(await all(), teal), `${name}: nor adds a second one like it`);
  // The colour picker says every colour it passes: one that a pen has is not that pen taken up, or the next would repaint it.
  await shut(); await g.press('Eraser'); await g.press('Color, size'); await g.until(SHEET);
  check(!(await g.ev(`!!${SHEET}.querySelector('input[type=range]')`)), `${name}: with the eraser in hand there is no thickness to change a pen with unseen`);
  for (const c of ['#0f766e', '#123456']) { await g.ev(`(() => { const i = ${SHEET}.querySelector('input[type=color]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${c}'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(150); }
  const own = await all(); check(own.length === teal.length + 1 && same(own.slice(0, -1), teal), `${name}: nor does a colour of one's own, whatever it passes on the way (${own.at(-1)}, ${own.length})`);
  await inSheet('Delete pen'); await sleep(200);
  await shut(); await g.press('Shapes'); await g.until(SHEET); await slide('Size', 4.4); await g.ev(`${SHEET}.querySelector('button[aria-label="Purple"]').click()`); await sleep(200);
  check(same(await all(), teal), `${name}: a shape's colour and size change no pen`);
  await shut(); const shape = await line(0.55); check(shape?.w === 4.4 && shape.color === '#9333ea', `${name}: the shape has them (${shape?.w} pt, ${shape?.color})`);
  await tap(0); const plain = await line(0.3); check(plain?.w === 1.4 && plain.color === 'k', `${name}: and the pen writes as before (${plain?.w} pt, ${plain?.color})`);
  await sleep(1200); await g.send('Page.reload'); await sleep(500); await g.book(); await g.mark(); check(same(await all(), teal), `${name}: all of it is there after a reload`);
  await g.press('Shapes'); check(await g.until(`${SHEET}?.querySelector('input[type=range]')?.value === '4.4'`, 4000), `${name}: the shapes' size too`);
  // Plus on a bar that is full to its end, then a pedal that sends Space.
  await shut(); for (let i = (await all()).length; i < 13; i++) { await g.press('New pen'); await sleep(80); }
  check(await g.ev(`(() => { const b = ${BTN}.at(-1).getBoundingClientRect(), row = document.querySelector('.dir-part-reader-bar').getBoundingClientRect(); return b.left >= row.left - 1 && b.right <= row.right + 1; })()`), `${name}: the newest of 13 pens is in sight`);
  const pageNo = () => g.ev(`document.querySelector('.dir-part-reader-page canvas[role=img]').getAttribute('aria-label').match(/pages? (\\d+)/)[1]`);
  // A mouse, which leaves the keyboard on what it pressed.
  const [px, py] = await g.ev(`(() => { const b = document.querySelector('.dir-part-reader-plus'); b.scrollIntoView({ inline: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x: px, y: py, button: 'left', clickCount: 1 });
  await sleep(300); const many = (await all()).length, at = await pageNo(); await g.key(' '); await sleep(500);
  check((await all()).length <= many && many === 14 && await pageNo() !== at, `${name}: a pedal's Space after plus turns the page and adds no pen (${many}, page ${at} to ${await pageNo()})`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`); await g.done();
};

/** The bar takes hold of an edge (#reader-bar-edge); its panels point at their button and go back into it (#reader-bar-points). */
const bar = async (w, h, motion) => {
  const g = await open(w, h), name = `${w} by ${h}${motion ? '' : ', less motion'}`, short = h <= 500;
  const moving = on => g.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'no-preference' : 'reduce' }] });
  await moving(motion);
  const spot = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-bar').getBoundingClientRect(), b = document.querySelector('.dir-part-reader-grip').getBoundingClientRect(); return { top: r.top, x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  /** The grip under a finger going `by` points in steps, `ms` apart; what the bar does after each. With `ms` 0 it is a throw:
   *  the moves say they are 12 ms apart, or a busy computer would make it a slow finger. */
  const carry = async (by, ms, n = 20) => { const a = await spot(), seen = [], t0 = Date.now(), at = i => (ms ? undefined : t0 + 12 * i); await g.touch('touchStart', a.x, a.y, at(0)); for (let i = 1; i <= n; i++) { await g.touch('touchMove', a.x, a.y + by * i / n, at(i)); await sleep(ms); seen.push([Math.round(by * i / n), Math.round((await spot()).top - a.top)]); } return { a, seen, up: async () => { await g.touch('touchEnd', undefined, undefined, at(n + 1)); await sleep(500); return (await spot()).top; } }; };
  const put = async word => { await g.press('Move the marking tools'); await g.ev(`[...document.querySelectorAll('[aria-label="Move the marking tools"] button')].find(b => b.textContent.trim().startsWith('${word}')).click()`); await sleep(300); };
  await put('Top');
  const top = (await spot()).top, free = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-room').getBoundingClientRect(); return r.height - document.querySelector('.dir-part-reader-bar').offsetHeight; })()`), near = Math.min(90, free / 4);
  // Slowly away from the edge: it holds, then it is under the finger in one step.
  const off = await carry(Math.round(near * 1.5), 60), stuck = off.seen.filter(([, at]) => at === 0).at(-1), free1 = off.seen.find(([, at]) => at !== 0);
  check(stuck && free1 && stuck[0] > near * 0.7 && stuck[0] <= near + 20 && Math.abs(free1[1] - free1[0]) <= 3 + near * 0.075, `${name}: pulled away slowly the bar holds the edge, then is under the finger (${stuck} then ${free1}, near is ${Math.round(near)})`);
  const left = await off.up(); await put('Top');
  // A hand that trembles on the line where the edge lets go: off it once, and no more.
  { const a = await spot(), on = []; await g.touch('touchStart', a.x, a.y);
    const off = Math.min(102, free / 3), slow = Array.from({ length: 20 }, (_, i) => near * (i + 1) / 20), shake = at => Array.from({ length: 10 }, (_, i) => at + (i % 2 ? 2 : -2));
    for (const d of [...slow, ...shake(near), (near + off) / 2, ...shake(off)]) { await g.touch('touchMove', a.x, a.y + d); await sleep(50); on.push(Math.abs((await spot()).top - a.top) < 1); }
    await g.touch('touchEnd'); await sleep(300); const turns = on.filter((v, i) => i && v !== on[i - 1]).length;
    check(on.slice(0, 30).every(Boolean) && turns === 1, `${name}: a finger that trembles where the edge takes hold and where it lets go moves the bar off once (${turns})`); }
  await put('Top'); await (await carry(Math.round(near * 1.5), 60)).up();
  check(Math.abs(left - top - near * 1.5) < 4, `${name}: and stays where it is let go (${Math.round(left - top)})`);
  // Slowly back: it takes the edge before the finger is there.
  const back = await carry(-Math.round(near * 0.9), 60); check(back.seen.at(-1)[1] === Math.round(top - left), `${name}: brought near the edge slowly it is on it, the finger still down (${back.seen.at(-1)})`);
  check(Math.abs(await back.up() - top) < 1, `${name}: and rests there`);
  // Fast: under the finger all the way, and the throw as it was.
  const flick = await carry(Math.round(Math.min(free * 0.6, 270)), 0, 16), loose = flick.seen.every(([f, at], i) => at <= f + 3 && (i < 5 || at >= flick.seen[i - 3][0] - 3)) && flick.seen[4][1] > 0; // a move may show a frame or two late
  check(loose, `${name}: as fast as a throw it never holds (${JSON.stringify(flick.seen)})`);
  const thrown = await flick.up(); check(thrown - top > free * 0.8, `${name}: and is thrown across (${Math.round(thrown - top)} of ${Math.round(free)})`);
  await moving(true);
  const PANEL = `document.querySelector('.dir-part-reader-kit > :is(.dir-part-reader-tray, .dir-part-reader-sheet):not([data-open="off"])')`, GONE = `document.querySelector('.dir-part-reader-kit > [data-open="off"]:not(.dir-layers)')`;
  for (const place of ['Bottom', 'Top']) {
    await put(place);
    for (const word of ['Stamps', 'Shapes', 'Color, size']) {
      if (word !== 'Color, size') await g.press('Select');
      else await g.press('Eraser');
      await g.ev(`${NAMED(word)}.scrollIntoView({ block: 'nearest', inline: 'nearest' })`); await sleep(120);
      const got = await g.ev(`(async () => { const b = ${NAMED(word)}, m = b.getBoundingClientRect(), x = m.left + m.width / 2; b.click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const c = ${PANEL}, all = document.getAnimations().filter(a => a.effect.target === c && a.transitionProperty === 'scale'); for (const a of all) { a.pause(); a.currentTime = 0; } const s = c.getBoundingClientRect(); for (const a of document.getAnimations()) if (a.transitionProperty) a.finish();
        const r = c.getBoundingClientRect(), t = getComputedStyle(c.parentElement, '::before'), bar = document.querySelector('.dir-part-reader-bar').getBoundingClientRect(); return { x, grows: [s.left, s.right], tip: t.content === 'none' ? null : [parseFloat(t.left) + 7, parseFloat(t.top) + 7], box: [r.left, r.top, r.right, r.bottom], bar: [bar.top, bar.bottom] }; })()`);
      const what = `${name}, bar at the ${place.toLowerCase()}: ${word}`, up = got.box[3] <= got.bar[0];
      check(got.box[0] >= 0 && got.box[2] <= w && got.box[1] >= 0 && got.box[3] <= h, `${what}: the panel is on the screen (${got.box.map(Math.round)})`);
      const slack = short ? 20 : 2; // there the panel stands in the middle, and the button may be beside it
      check(got.grows[0] - slack <= got.x && got.x <= got.grows[1] + slack, `${what}: it grows out of its button (${got.grows.map(Math.round)}, ${Math.round(got.x)})`);
      if (short) check(!got.tip, `${what}: no point on a short screen, where the panel stands at the foot`);
      else check(got.tip && Math.abs(got.tip[0] - got.x) < 12 && Math.abs(got.tip[1] - got.box[up ? 3 : 1]) < 1.5 && got.box[0] <= got.x && got.x <= got.box[2], `${what}: its point is on its edge, at the button (${got.tip?.map(Math.round)}, ${Math.round(got.x)})`);
      await g.shot(`${w}x${h}-${place}-${word.slice(0, 5)}`);
      const shut = await g.ev(`(async () => { ${NAMED(word)}.click(); for (let i = 0; i < 50 && !${GONE}; i++) await null; const c = ${GONE}; if (!c) return null; // caught at once: a busy computer's next frame can be after it has gone
        const a = document.getAnimations().find(a => a.effect.target === c && a.transitionProperty === 'scale'); if (!a) return 'still'; a.pause(); a.currentTime = 0; const big = c.getBoundingClientRect().width / c.offsetWidth; a.currentTime = 179; const small = c.getBoundingClientRect().width / c.offsetWidth; a.play(); return { ms: a.effect.getTiming().duration, big, small, inert: c.inert, press: getComputedStyle(c).pointerEvents }; })()`);
      check(shut?.ms === 180 && shut.big > 0.95 && shut.small < 0.2 && shut.inert && shut.press === 'none', `${what}: shut, it goes back into the button in 180 ms and cannot be pressed (${JSON.stringify(shut)})`);
      await sleep(400); check(await g.ev(`!${GONE} && !${PANEL}`), `${what}: and is gone`);
    }
  }
  // Scrolled, it goes back into its button as it was seen.
  await g.press('Stamps'); await sleep(400);
  const rolled = await g.ev(`(async () => { const e = [...${PANEL}.querySelectorAll('*'), ${PANEL}].find(e => { e.scrollLeft = 30; e.scrollTop = 30; return e.scrollLeft || e.scrollTop; }); if (!e) return 'nothing scrolls'; const was = e.scrollLeft + e.scrollTop; ${NAMED('Stamps')}.click(); for (let i = 0; i < 50 && !${GONE}; i++) await null; return [was, e.isConnected && e.scrollLeft + e.scrollTop]; })()`);
  if (motion) check(rolled === 'nothing scrolls' || rolled[0] === rolled[1], `${name}: shut, it stays scrolled where it was (${rolled})`);
  await sleep(400);
  await moving(false);
  await g.press('Stamps'); check(await g.ev(`(async () => { ${NAMED('Stamps')}.click(); await new Promise(r => requestAnimationFrame(r)); return !${GONE} && !${PANEL}; })()`) || await g.ev(`!${GONE}`), `${name}: with reduced motion it is gone at once`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`); await g.done();
};

try {
  for (let i = 0; i < 240 && !await fetch(base).then(r => r.ok, () => false); i++) await sleep(250);
  const all = { 320: () => size(320, 568), 390: () => size(390, 844), 440: () => size(440, 956), 834: () => size(834, 1194), everywhere, change: () => change(834, 1194), phone: () => change(390, 844), bar: () => bar(834, 1194, true), barphone: () => bar(390, 844, false), barside: () => bar(844, 390, true) };
  const jobs = arg('--only') ? [all[arg('--only')]] : Object.values(all);
  await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await j().catch(e => check(false, e.stack)); }));
} finally {
  p.kill(); if (server) process.kill(-server.pid);
  await sleep(300); rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : 'all pass');
process.exit(failed ? 1 : 0);
