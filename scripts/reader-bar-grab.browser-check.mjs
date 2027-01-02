#!/usr/bin/env node
/**
 * The marking bar dragged by any part of it (#reader-bar-grab) in a real Chrome, with real touches, a pen and a mouse, on the AISO
 * fixtures. By hand, under a minute:
 *
 *   node scripts/reader-bar-grab.browser-check.mjs [--url http://localhost:5175] [--only 834|1194|375|812]
 *
 * Without --url it starts its own dev server. Not an iPad: whether Safari gives the bar a finger that began on the row that scrolls
 * only the Simulator shows.
 */
import { PAST_FRONT } from './reader-past-front.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const port = 6900 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'bar-grab-')), sleep = ms => new Promise(r => setTimeout(r, ms));
/** A panel that is open: the layers' card is there while shut. */
const SHEET = '.dir-part-reader-sheet:not([data-open="off"])';
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), subs = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else subs.forEach(f => f(m)); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

const size = async (w, h) => {
  const say = (ok, what) => check(ok, `${w} by ${h}: ${what}`);
  /** Something to drag by that is not there: a narrow bar may have no room for it, a wide one fails. */
  const gone = what => { if (w > 830) say(false, `there is ${what}`); return false; }, roomy = e => e[2] > 12 || gone('an empty part before Done');
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId), errors = [];
  subs.push(m => { if (m.sessionId === sessionId && m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const k of ['hinted', 'markTip']) localStorage.setItem('hub.partReader.' + k, '1');
    // A question, the reader's own box (#reader-ask) or the browser's, is answered no, or it would stand in front of what comes next.
    window.confirm = () => false; new MutationObserver(() => document.querySelector('dialog.rd-ask[open] button[type=button]')?.click()).observe(document, { subtree: true, childList: true, attributes: true }); window.pressed = []; for (const t of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(t, e => { if (t === 'pointerdown') window.took = [e.timeStamp]; else window.took.push(e.timeStamp - window.took[0], t); }, true); addEventListener('click', e => { const b = e.target.closest('.dir-part-reader-tools button'); if (b) pressed.push(b.getAttribute('aria-label')); });` });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async what => { for (let t = 0; t < 30_000; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return; await sleep(50); } throw new Error(`${w} by ${h}: waited in vain for ${what}`); };
  const named = name => `[...document.querySelectorAll('.dir-part-reader-tools button'), ...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
  const press = async name => { await until(named(name)); await ev(`${named(name)}.click()`); };
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await press('Open all my music'); await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`); await ev(PAST_FRONT);
  await press('Mark'); await until(named('Done marking')); await sleep(900);

  const top = () => ev(`document.querySelector('.dir-part-reader-tools').getBoundingClientRect().top`);
  const mid = name => ev(`(() => { const r = (${named(name)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  /** The middle of what is empty in the top row: left of Done, or of the button before it. */
  const empty = () => ev(`(() => { const o = document.querySelector('.dir-part-reader-out'), b = o.querySelector('button').getBoundingClientRect(), r = o.getBoundingClientRect(); return [(r.left + b.left) / 2, r.top + r.height / 2, b.left - r.left]; })()`);
  const pressed = async () => (await ev(`pressed.splice(0)`)).join('|');
  const touch = (type, ...pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, n = 0]) => ({ x, y, id: n })) });
  const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o });
  /** A drag by `dx`, `dy` in eight steps, held still before the lift so it is no throw; `kind` is the pointer. */
  const drag = async ([x, y], dx, dy, { kind = 'touch', still = 160, gap = 16 } = {}) => {
    const go = (t, a, b) => (kind === 'touch' ? touch({ down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[t], ...(t === 'up' ? [] : [[a, b]])) : mouse({ down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[t], a, b, { pointerType: kind }));
    await go('down', x, y); for (let i = 1; i <= 8; i++) { await go('move', x + dx * i / 8, y + dy * i / 8); await sleep(gap); }
    const at = still ? await top() : 0; if (still) await sleep(still); await go('up', x + dx, y + dy); await sleep(60); return at;
  };
  /** A slow drag goes past the edge's own pull (BAR_PULL, 90 points), or the edge holds the bar and a palm that moved it would not show. */
  const PAST = 120;
  const home = async () => { await ev(`(() => { const g = ${named('Move the marking tools')}; for (let i = 0; i < 40; i++) g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true })); })()`); await sleep(520); await pressed(); return top(); };
  /** A throw: 12 ms between its moves as the page is told them, however busy this Mac is. */
  const fling = async (at, dy) => {
    const [x, y] = await at(), t = Date.now() / 1000 - 0.1, go = (type, i) => send('Input.dispatchTouchEvent', { type, timestamp: t + i * 0.012, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy * i / 5, id: 0 }] });
    await go('touchStart', 0); for (let i = 1; i <= 5; i++) await go('touchMove', i); await go('touchEnd', 6); await sleep(560);
  };
  const near = (a, b, by = 1.5) => Math.abs(a - b) <= by, up = -Math.round(h * 0.3);

  // Nothing moves for the dots, whatever else is on the bar.
  const boxes = `JSON.stringify([...document.querySelectorAll('.dir-part-reader-tools, .dir-part-reader-tools button')].map(b => { const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }).concat([...document.querySelectorAll('[data-more]')].length))`;
  const dots = await ev(`(async () => { const out = [], s = document.head.appendChild(document.createElement('style')), o = document.querySelector('.dir-part-reader-out'), more = [], sleep = () => new Promise(r => setTimeout(r, 80));
    for (let n = 0; n < 4; n++) { s.textContent = ''; await sleep(); const on = ${boxes}; s.textContent = '.dir-part-reader-nav::after, .dir-part-reader-out::before { display: none; }'; await sleep(); out.push(on === ${boxes}); const b = o.querySelector('.dir-part-reader-done').cloneNode(true); more.push(b); o.prepend(b); }
    more.forEach(b => b.remove()); s.remove(); await sleep(); return out; })()`);
  const fill = await ev(`[['nav', '::after'], ['out', '::before']].map(([c, side]) => { const row = document.querySelector('.dir-part-reader-' + c), r = row.getBoundingClientRect(), kids = [...row.children].filter(b => b.offsetWidth).map(b => b.getBoundingClientRect()); return [Math.round(c === 'nav' ? r.right - Math.max(...kids.map(k => k.right)) : Math.min(...kids.map(k => k.left)) - r.left), Math.round(parseFloat(getComputedStyle(row, side).width)) || 0]; })`);
  say(fill.every(([room, filled]) => (room < 20 ? w <= 830 : filled > room - 12)), `dots fill the empty room on both sides of the grip: ${JSON.stringify(fill)}`);
  say(dots.every(Boolean), `no button is anywhere else for the dots, with one to four buttons at the bar's right: ${dots}`);

  let start = await home();
  for (const kind of ['touch', 'pen', 'mouse']) {
    const e = await empty();
    if (roomy(e)) {
      const at = await drag(e, 0, up, { kind });
      say(near(at, start + up) && near(await top(), start + up) && !(await pressed()), `${kind}: the empty part between the page number and Done drags the bar`);
      start = await home();
    }
    for (const name of ['Done marking', 'Undo', 'Clear page', 'Black pen', 'Next page', 'My marks']) {
      if (!await ev(`!!(${named(name)})`)) { gone(name); continue; }
      const at = await drag(await mid(name), 0, up, { kind });
      say(near(at, start + up) && !(await pressed()) && await ev(`!!(${named('Done marking')}) && !document.querySelector('${SHEET}')`), `${kind}: a press on ${name} that moves drags the bar, and presses nothing`);
      start = await home();
    }
    // The layer's name, pressed and let go (#reader-layer-name): its card opens, and the next press shuts it.
    for (const open of [true, false]) { await drag(await mid('My marks'), 0, 0, { kind, still: 0, gap: 4 }); await sleep(300); const hit = await pressed(); say(/^My marks[^|]*$/.test(hit) && await ev(`!!document.querySelector('${SHEET}')`) === open && near(await top(), start, 0.1), `${kind}: a still press on the layer's name ${open ? 'opens' : 'shuts'} its card (${hit})`); }
    // A press that slips is a press; nothing else on the bar is pressed by it.
    for (const slip of [0, 9]) {
      // A busy Mac can make the press so long that the pen is held to be moved along its row (300 ms, as the page saw it): then it is pressed again.
      let hit = '', took = [];
      for (let n = 0; n < 6 && !hit && (!n || took[1] > 280); n++) { await drag(await mid('Red pen'), 0, -slip, { kind, still: 0, gap: 4 }); for (let t = 0; t < 12 && !await ev('pressed.length'); t++) await sleep(50); hit = await pressed(); took = await ev('took'); }
      say(/^Red pen[^|]*$/.test(hit) && await ev(`(${named('Red pen')}).getAttribute('aria-pressed') === 'true'`) && near(await top(), start, 0.1), `${kind}: a press that slips ${slip} points is the button's (${hit}${hit ? '' : took.slice(1)})`);
      await press('Black pen'); await sleep(60); await pressed();
    }
  }
  const far = Math.round(h * 0.28);
  const e = await empty(), bare = await ev(`JSON.stringify([document.querySelector('${SHEET}, .dir-part-reader-tray')?.className, localStorage.getItem('hub.fixture.marks')])`);
  if (roomy(e)) {
    await touch('touchStart', e); await sleep(40); await touch('touchEnd'); await sleep(150);
    say(near(await top(), start, 0.1) && bare === await ev(`JSON.stringify([document.querySelector('${SHEET}, .dir-part-reader-tray')?.className, localStorage.getItem('hub.fixture.marks')])`), 'a tap on an empty part does nothing');
    await fling(empty, -far);
    say(await top() < 120, 'thrown by an empty part, it goes all the way to the top');
    start = await home();
  }
  await fling(() => mid('Undo'), -far);
  const edge = await top(); say(edge < 120 && !(await pressed()), `thrown by a button too (${Math.round(edge)})`);
  await fling(() => mid('Done marking'), far);
  const low = await top(), hit = await pressed(); say(near(low, start) && !hit, `and thrown down by Done, to the bottom, still marking (${Math.round(low)} of ${Math.round(start)}${hit})`);
  // Caught in the middle of its slide by a button (the slide is held there, so the finger finds it): it stops, and the button is not pressed.
  await ev(`document.querySelector('.dir-part-reader-tools').addEventListener('transitionrun', e => { const a = e.target.getAnimations()[0]; a.pause(); a.currentTime = 60; }, { once: true })`);
  await fling(() => mid('Undo'), -far);
  const mids = await top(), bin = await mid('Clear page'); await touch('touchStart', bin); await sleep(40); await touch('touchEnd'); await sleep(150);
  say(mids > edge + 4 && mids < start - 20 && near(await top(), mids, 2.5) && !(await pressed()), `caught in the middle of its slide by a button, it stops there and the button is not pressed (${Math.round(mids)}, ${Math.round(await top())})`);
  start = await home();
  // Caught close to the edge it was thrown at: it stays there too, and no edge takes it from under the finger.
  await ev(`document.querySelector('.dir-part-reader-tools').addEventListener('transitionrun', e => { const a = e.target.getAnimations()[0]; a.pause(); a.currentTime = 190; }, { once: true })`);
  await fling(() => mid('Undo'), -far);
  { const was = await top(), g = await mid('Move the marking tools'); await touch('touchStart', g); await sleep(30); for (let i = 1; i <= 5; i++) { await touch('touchMove', [g[0], g[1] + i]); await sleep(30); } const on = await top(); await sleep(120); await touch('touchEnd'); await sleep(200); const at = await top();
    say(was > edge + 3 && was < edge + 80 && near(on, was + 5, 2.5) && near(at, was + 5, 2.5), `caught ${Math.round(was - edge)} points from the edge it slides to, it is under the finger and stays where it is let go (${Math.round(on - was)}, ${Math.round(at - was)})`); start = await home(); }
  // Thrown by the Pencil, and a finger lands on a button as it slides by: not pressed, for all that a tap just after the Pencil is the button's. Home but for a hair, it is.
  for (const ms of [60, 345]) {
    await sleep(600); await ev(`(${named('Red pen')}).scrollIntoView({ inline: 'center', block: 'nearest' })`); await ev(`document.querySelector('.dir-part-reader-tools').addEventListener('transitionrun', e => { const a = e.target.getAnimations()[0]; a.pause(); a.currentTime = ${ms}; }, { once: true })`);
    const [x, y] = await mid('Undo'), t = Date.now() / 1000 - 0.1, go = (type, i) => mouse(type, x, y - far * Math.min(i, 5) / 5, { pointerType: 'pen', timestamp: t + i * 0.012 });
    await go('mousePressed', 0); for (let i = 1; i <= 5; i++) await go('mouseMoved', i); await go('mouseReleased', 6);
    await ev(`new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)))`);
    const by = await ev(`document.querySelector('.dir-part-reader-tools').hasAttribute('data-glide')`), b = await mid('Red pen'); await touch('touchStart', b); await sleep(40); await touch('touchEnd'); await sleep(150); const got = await pressed();
    say(by && (ms === 60 ? !got : /^Red pen[^|]*$/.test(got)), ms === 60 ? `a finger on a button of the bar the Pencil has just thrown, while it slides, presses nothing (${by}, ${got})` : `and once it looks at rest, the button is pressed (${by}, ${got})`);
    start = await home(); if (got) await press('Black pen'); await pressed(); }
  const [gx, gy] = await mid('Move the marking tools'); await touch('touchStart', [gx, gy]); await sleep(40); await touch('touchEnd'); await sleep(200);
  say(await ev(`(${named('Move the marking tools')}).getAttribute('aria-expanded') === 'true' && document.querySelectorAll('[aria-label="Move the marking tools"]').length === 2`), 'a tap on the grip opens its menu');
  await press('Move the marking tools'); await sleep(100); await pressed();

  // The row that scrolls: sideways is the row's, up is the bar's.
  const strip = await ev(`(() => { const s = [...document.querySelectorAll('.dir-part-reader-strip, .dir-part-reader-pens')].find(r => r.hasAttribute('data-more')); if (!s) return null; const r = s.getBoundingClientRect(); return [r.left + r.width * 0.7, r.top + r.height / 2]; })()`);
  if (strip) {
    const left = `Math.max(...[...document.querySelectorAll('.dir-part-reader-strip, .dir-part-reader-pens')].map(r => r.scrollLeft))`;
    await drag(strip, -90, -14); await sleep(200);
    say(await ev(left) > 20 && near(await top(), start, 0.1) && !(await pressed()), 'on the row that scrolls, sideways scrolls it and the bar stays');
    // A mouse or a Pencil scrolls nothing there, and sideways is still no drag of the bar.
    for (const kind of ['mouse', 'pen']) { const at = await drag(strip, -60, -20, { kind }); const hit = await pressed(); say(near(at, start, 0.1) && near(await top(), start, 0.1) && !hit, `${kind}: sideways on that row does not move the bar, and the button it slid off is not pressed (${hit})`); await home(); }
    const was = await ev(left); await drag(strip, 30, up);
    say(near(await top(), start + up) && await ev(left) === was && !(await pressed()), 'and up drags the bar and does not scroll it');
    start = await home();
  } else if (w < 700) say(false, 'a narrow bar has a row that scrolls');
  // A pen held, then moved: it is the pen that is carried, not the bar.
  if (w > 700) {
    await ev(`(${named('Red pen')}).scrollIntoView({ inline: 'center', block: 'nearest' })`);
    const [x, y] = await mid('Red pen'); await touch('touchStart', [x, y]); await sleep(420); for (let i = 1; i < 8; i++) { await touch('touchMove', [x + i * 8, y - i * 8]); await sleep(16); }
    say(near(await top(), start, 0.1) && await ev(`document.querySelector('.dir-part-reader-pens').hasAttribute('data-moving')`), 'a pen held and carried does not take the bar with it');
    await touch('touchMove', [x, y]); await sleep(30); await touch('touchEnd'); await sleep(150); await pressed();
  }

  // Palms (scripted Pencil lines over real fingers), on an empty part and on a button while a line is under way or just was; lying there before the Pencil lands: reader-fast-pen.
  const KIT = `const c = document.querySelector('.dir-part-reader-page > canvas'), r = c.getBoundingClientRect(), fire = (t, x, y, i) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: i, isPrimary: true, pointerType: 'pen', pressure: 0.5, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
    const marks = () => Object.values(JSON.parse(localStorage.getItem('hub.fixture.marks') ?? '{}')).flatMap(d => Object.values(d)).flatMap(d => Object.values(d.strokes ?? {})).filter(s => s && s.tool && !s.x).length, x0 = r.left + 70, y0 = Math.max(r.top, 0) + 60, sleep = ms => new Promise(f => setTimeout(f, ms));`;
  const stroke = (type, x, y) => mouse(type, x, y, { pointerType: 'pen', force: 0.5 }), at0 = await ev(`(() => { ${KIT} return [x0, y0 + 100]; })()`), kept = () => ev(`(() => { ${KIT} return marks(); })()`);
  for (const [where, at] of [...(roomy(e) ? [['an empty part', () => empty()]] : []), ['a button', () => mid('Clear page')]]) {
    const pt = (await at()).slice(0, 2), [x, y] = at0, n0 = await kept();
    await sleep(600);
    await stroke('mousePressed', x, y); for (let k = 1; k <= 8; k++) await stroke('mouseMoved', x + k * 4, y);
    await sleep(700); await touch('touchStart', pt); for (let i = 1; i <= 4; i++) await touch('touchMove', [pt[0], pt[1] - i * PAST / 4]); await touch('touchEnd'); await touch('touchStart', pt); await touch('touchEnd'); await sleep(60);
    for (let k = 9; k <= 16; k++) await stroke('mouseMoved', x + k * 4, y); await stroke('mouseReleased', x + 64, y);
    await touch('touchStart', pt); await touch('touchMove', [pt[0], pt[1] - PAST]); await touch('touchEnd'); await sleep(200);
    const got = [await kept() - n0, Math.round(await top() - start), await pressed()];
    say(got.join() === '1,0,', `a palm that lands on ${where} in the middle of a line whose Pencil rests, or slides over it just after: the line is whole, and the palm moves and presses nothing (${got})`);
  }
  // A wrong line, and at once the other hand on Undo: pressed. A palm that lands as soon after a line and lies there as the next is written: not.
  for (const rests of [false, true]) {
    await sleep(600); const [x, y] = at0, u = await mid('Undo'), n0 = await kept(), line = async dy => { await stroke('mousePressed', x, y + dy); for (let k = 1; k <= 8; k++) await stroke('mouseMoved', x + k * 4, y + dy); await stroke('mouseReleased', x + 32, y + dy); };
    await line(30); await sleep(100); await touch('touchStart', u); if (rests) await line(60); await touch('touchEnd'); await sleep(300);
    const got = [await kept() - n0, await pressed()]; say(rests ? got.join() === '2,' : got[0] === 0 && /^Undo[^|]*$/.test(got[1]), rests ? `a palm that lands on Undo just after a line, and lies there while the next is written, presses nothing (${got})` : `a finger's tap on Undo 100 ms after a Pencil's line takes the line back (${got})`);
  }
  // A hand moves the bar and stays on it, and the Pencil taps a pen: pressed, and the bar stays where the hand had it.
  { await sleep(600); await ev(`(${named('Red pen')}).scrollIntoView({ inline: 'center', block: 'nearest' })`); await sleep(100); const g = await mid('Move the marking tools'); await touch('touchStart', g); for (let i = 1; i <= 6; i++) { await touch('touchMove', [g[0], g[1] - i * PAST / 6]); await sleep(16); } await sleep(160);
    const q = await mid('Red pen'); await stroke('mousePressed', ...q); await sleep(40); await stroke('mouseReleased', ...q); await sleep(150); const hit = await pressed(); await touch('touchEnd'); await sleep(150); const at = await top();
    say(/^Red pen[^|]*$/.test(hit) && near(at, start - PAST) && !(await pressed()), `the Pencil taps a pen while a hand that moved the bar stays on it: the pen is pressed, and the bar stays (${hit}, ${Math.round(at - start)})`); await sleep(600); await press('Black pen'); await pressed(); await home(); }
  // A line whose end never came: the bar still answers a finger.
  await ev(`(() => { ${KIT} fire('pointerdown', x0, y0 + 100, 801); for (let k = 1; k <= 8; k++) fire('pointermove', x0 + k * 4, y0 + 100, 801); })()`); await sleep(700);
  await ev(`(${named('Red pen')}).scrollIntoView({ inline: 'center', block: 'nearest' })`);
  { const pt = await mid('Red pen'); await touch('touchStart', pt); await touch('touchEnd'); for (let t = 0; t < 20 && !await ev('pressed.length'); t++) await sleep(50); const hit = await pressed(); say(/^Red pen/.test(hit), `a line whose lift never came does not shut the bar to a finger (${hit}${hit ? '' : [pt, await ev('took')]})`); await ev(`(() => { ${KIT} fire('pointerup', x0 + 32, y0 + 100, 801); })()`); }
  await sleep(600);
  // A second finger while the first moves the bar, and a device turned in the middle of it.
  { const d = (await mid('Clear page')).slice(0, 2), g = await mid('Move the marking tools'); await touch('touchStart', d); await sleep(30); await touch('touchStart', [...d, 0], [...g, 1]);
    for (let i = 1; i <= 5; i++) { await touch('touchMove', [...d, 0], [g[0], g[1] - i * PAST / 5, 1]); await sleep(16); } await sleep(160); await touch('touchEnd'); await sleep(150);
    say(near(await top(), start - PAST) && !(await pressed()), 'a finger that rests on a button does not hold the bar: another moves it, and the button under the first is not pressed'); await home(); }
  // The finger that rests came second: at once, a while after on a pen (held, and trembling), or it came and went.
  for (const how of ['at once', 'later, on a pen']) {
    const d = (await mid(how.includes('pen') ? 'Red pen' : 'Clear page')).slice(0, 2), g = await mid('Move the marking tools'); await touch('touchStart', [...g, 1]); if (how !== 'at once') await sleep(60); await touch('touchStart', [...g, 1], [...d, 0]);
    if (how.includes('pen')) { await sleep(450); await touch('touchMove', [...g, 1], [d[0] + 1, d[1], 0]); }
    for (let i = 1; i <= 5; i++) { await touch('touchMove', [g[0], g[1] - i * PAST / 5, 1], [...d, 0]); await sleep(16); } await sleep(160); await touch('touchEnd'); await sleep(150);
    const at = await top() - start, hit = await pressed(); say(near(at, -PAST) && !hit, `a finger that came second and rests (${how}) does not take the bar from the one that moves (${Math.round(at)}, ${hit})`); await pressed(); if (await ev(`!!${named('Cancel')}`)) await press('Cancel'); await home(); }
  // The same with a finger that rests on a pen, which by then is held to be moved along its row; and a finger that holds the grip while another touches the page.
  for (const [what, name, ms] of [['a finger that rests on a pen does not hold the bar either', 'Red pen', 450], ['the grip held a while, and the page touched: it still drags the bar', '', 650]]) {
    const g = await mid('Move the marking tools'), d = name ? (await mid(name)).slice(0, 2) : at0, first = name ? [...d, 0] : [...g, 1];
    await touch('touchStart', first); await sleep(ms); await touch('touchStart', [...d, 0], [...g, 1]);
    for (let i = 1; i <= 5; i++) { await touch('touchMove', [...d, 0], [g[0], g[1] - i * PAST / 5, 1]); await sleep(16); } const at = await top(); await sleep(160); await touch('touchEnd'); await sleep(150);
    say(near(at, start - PAST) && !(await pressed()), `${what} (${Math.round(at - start)})`); await home(); }
  // The Pencil rests on a button, and a palm slides over the bar.
  { const d = await mid('Clear page'), g = await mid('Move the marking tools'); await stroke('mousePressed', ...d); await sleep(650); await touch('touchStart', g); for (let i = 1; i <= 5; i++) await touch('touchMove', [g[0], g[1] - i * PAST / 5]);
    const at = await top(); await touch('touchEnd'); await stroke('mouseReleased', ...d); await sleep(150); say(near(at, start, 0.1) && await pressed() === await ev(`(${named('Clear page')}).getAttribute('aria-label')`), 'a palm beside a Pencil that rests on a button moves nothing, and the Pencil presses its button'); await sleep(500); }
  // The Pencil carries a pen along its row and rests, and a palm slides over the bar: the pen stays in its hand.
  if (w > 700) { const [x, y] = await mid('Red pen'), g = await mid('Move the marking tools'); await stroke('mousePressed', x, y); await sleep(450); for (let i = 1; i <= 6; i++) await stroke('mouseMoved', x + i * 3, y); await sleep(650);
    await touch('touchStart', g); for (let i = 1; i <= 5; i++) await touch('touchMove', [g[0], g[1] - i * PAST / 5]); const at = await top(); await touch('touchEnd'); await stroke('mouseMoved', x + 17, y); await sleep(40);
    say(near(at, start, 0.1) && await ev(`document.querySelector('.dir-part-reader-pens').hasAttribute('data-moving')`), 'a palm beside a Pencil that carries a pen moves nothing, and the pen stays in its hand'); await stroke('mouseMoved', x, y); await sleep(40); await stroke('mouseReleased', x, y); await sleep(600); await pressed(); await home(); }
  // One pointer drags the bar (a mouse, so that the other's tap is a tap to the browser), and a finger taps a button or lifts from one.
  for (const rests of [false, true]) {
    await ev(`(() => { const g = ${named('Move the marking tools')}; for (let i = 0; i < 3; i++) g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true })); })()`); await sleep(520); await pressed(); // clear of the edge
    const d = await mid('Clear page'), g = await mid('Move the marking tools'); const up = rests && d[1] - g[1] > 20 ? d[1] - g[1] : 40; // the bin comes up under the finger that rests on the row above it
    if (rests) await touch('touchStart', [d[0], d[1] - up]); await mouse('mousePressed', ...g); await mouse('mouseMoved', g[0], g[1] - 20); await mouse('mouseMoved', g[0], g[1] - up);
    if (!rests) await touch('touchStart', [d[0], d[1] - 40]); await touch('touchEnd'); await sleep(120); await mouse('mouseReleased', g[0], g[1] - up); await sleep(120);
    const hit = await pressed(); say(!hit, `a finger that ${rests ? 'rested there, or on the page above, lifts from' : 'taps'} a button while the bar moves, and presses nothing (${hit})`); await home(); }
  // A finger at rest on the bar, and a mouse: the finger trembles and the mouse drags; the mouse taps the grip; the page is touched in between.
  for (const how of ['trembles', 'grip', 'page']) { const d = (await mid('Clear page')).slice(0, 2), g = await mid('Move the marking tools'); await touch('touchStart', [...d, 0]); await sleep(how === 'page' ? 650 : 60);
    if (how === 'page') { await touch('touchStart', [...d, 0], [w / 2, 300, 1]); await touch('touchMove', [...d, 0]); await touch('touchMove', [d[0], d[1] - PAST, 0]); await touch('touchStart', [d[0], d[1] - PAST, 0], [...await mid('Undo'), 1]); await touch('touchMove', [d[0], d[1] - PAST - 1, 0]); const at = await top(); await touch('touchEnd'); say(near(at, start, 0.1), `a hand the page let go of does not get the bar back (${Math.round(at - start)})`); }
    else { await mouse('mousePressed', ...g); await touch('touchMove', [d[0] + 1, d[1], 0]); if (how === 'trembles') { for (let i = 1; i <= 3; i++) await mouse('mouseMoved', g[0], g[1] - i * PAST / 3); await sleep(200); } await mouse('mouseReleased', g[0], how === 'trembles' ? g[1] - PAST : g[1]); await sleep(150); const open = await ev(`(${named('Move the marking tools')}).getAttribute('aria-expanded') === 'true'`), at = await top(); await touch('touchEnd');
      say(how === 'trembles' ? near(at, start - PAST) : open, how === 'trembles' ? `a finger that trembles on the bar does not take it from the mouse (${Math.round(at - start)})` : 'and the mouse still opens the grip\'s menu'); }
    await sleep(600); if (await ev(`(${named('Move the marking tools')}).getAttribute('aria-expanded') === 'true'`)) await press('Move the marking tools'); if (await ev(`!!${named('Cancel')}`)) await press('Cancel'); await pressed(); await home(); }
  // A finger at rest, and the mouse taps a pen and goes: the finger may move the bar yet. The mouse sends the bar to the top: it may not.
  for (const sent of [false, true]) { const g = await mid('Move the marking tools'), at0 = g[0] + 40; await touch('touchStart', [at0, g[1]]); await sleep(60); for (const name of sent ? ['Move the marking tools', 'Along the top'] : ['Red pen']) { const q = await mid(name); await mouse('mousePressed', ...q); await mouse('mouseReleased', ...q); await sleep(500); }
    const from = await top(); for (let i = 1; i <= 5; i++) await touch('touchMove', [at0, g[1] - i * PAST / 5]); await sleep(160); await touch('touchEnd'); await sleep(450); const at = await top();
    say(sent ? from < 120 && near(at, from, 0.1) : near(at, start - PAST), sent ? `a bar sent to the top stays there, whatever a finger pressed before (${Math.round(from)}, ${Math.round(at)})` : `a finger at rest drags the bar after the mouse has tapped a pen (${Math.round(at - start)})`); await pressed(); await home(); }
  // Caught in the middle of its slide by a pen, and dragged for longer than it takes to hold a pen.
  if (w > 700) { const order = () => ev(`[...document.querySelectorAll('.dir-part-reader-pens button')].map(b => b.getAttribute('aria-label')).join()`), was = await order();
    await ev(`document.querySelector('.dir-part-reader-tools').addEventListener('transitionrun', e => { const a = e.target.getAnimations()[0]; a.pause(); a.currentTime = 60; }, { once: true })`); await fling(() => mid('Undo'), -far); const [x, y] = await mid('Red pen'), from = await top();
    await touch('touchStart', [x, y]); const held = await top(); for (let i = 1; i <= 12; i++) { await touch('touchMove', [x, y - i * 8]); await sleep(40); } const at = await top(); await sleep(160); await touch('touchEnd'); await sleep(150);
    say(from > 20 && near(at, held - 96 - edge > 90 ? held - 96 : edge, 3) && await order() === was && !(await pressed()), `caught by a pen in the middle of its slide, it follows as long as it is held, and the pens keep their order (${Math.round(from)}, ${Math.round(at - held)})`); start = await home(); }
  { const g = await mid('Move the marking tools'), d = await mid('Clear page');
    await touch('touchStart', g); for (let i = 1; i <= 5; i++) { await touch('touchMove', [g[0], g[1] - i * PAST / 5]); await sleep(16); }
    await touch('touchStart', [g[0], g[1] - PAST], [d[0], d[1] - PAST, 1]); await sleep(30); await touch('touchMove', [g[0], g[1] - PAST - 1]); await sleep(120); await touch('touchMove', [g[0], g[1] - PAST - 40]); await sleep(150);
    say(near(await top(), start - PAST - 40) && !(await pressed()), 'a second finger on a button while the first moves the bar presses nothing, and the drag goes on');
    await send('Emulation.setDeviceMetricsOverride', { width: h, height: w, deviceScaleFactor: 1, mobile: true }); await sleep(500);
    await touch('touchMove', [g[0], 200]); await sleep(60);
    const b = await ev(`(() => { const r = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })()`);
    await touch('touchEnd'); await sleep(450);
    say(b && await ev(`!document.querySelector('.dir-part-reader-kit').hasAttribute('data-bar-moving') && (() => { const r = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`), 'turned in the middle of a drag, the bar stays on the screen and is let go');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true }); await sleep(500); await home(); }
  say(!errors.length, `no error on the page ${errors[0] ?? ''}`);
  await raw('Target.disposeBrowserContext', { browserContextId });
};

try {
  for (let i = 0; i < 400; i++) { if (await fetch(base).then(() => true, () => false)) break; await sleep(100); }
  const all = [[834, 1194], [1194, 834], [375, 812], [812, 375]].filter(([w]) => !arg('--only') || w === Number(arg('--only')));
  await Promise.all(all.map(([w, h]) => size(w, h).catch(e => check(false, `${w} by ${h}: ${e.stack ?? e}`))));
} finally {
  p.kill(); if (server) process.kill(-server.pid);
  await sleep(300); rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : 'All good.');
process.exit(failed ? 1 : 0);
