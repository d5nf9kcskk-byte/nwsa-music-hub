#!/usr/bin/env node
/**
 * The crop screen (#reader-crop) in a real Chrome with touches, on its harness and in the reader. By hand, about five minutes.
 *
 *   node scripts/reader-crop.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--only sizes|pages|menu|one|keys|turn|reader|views|straight]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodePts } from '../src/director/member/markings.ts';
import { heldPt, pointAt, spun, viewAt } from '../src/director/member/pagePoints.ts';
import { PAST_FRONT } from './reader-past-front.mjs';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 6400 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'crop-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

/** The harness, or with `first` (run before the page's own code) a player's page. */
async function open(w, h, query = '', first = '') {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  // A phone on its side has its camera at one end, and iOS keeps clear of both.
  if (h < 500) await send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return; await sleep(50); } check(false, `waited in vain for ${what}`); };
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const mid = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const tap = async sel => { const xy = await mid(sel); if (!xy) { check(false, `there is ${sel}`); return; } await touch('touchStart', [xy]); await touch('touchEnd', []); await sleep(80); };
  /** Fingers from one set of places to another. */
  const slide = async (a, b) => { await touch('touchStart', a); for (let i = 1; i <= 10; i++) { await touch('touchMove', a.map(([x, y], k) => [x + ((b[k][0] - x) * i) / 10, y + ((b[k][1] - y) * i) / 10])); await sleep(8); } await touch('touchEnd', []); await sleep(80); };
  /** A row of the menu, or a button by its words. */
  const press = async word => { const got = await ev(`(() => { const b = [...document.querySelectorAll('.crop-mode button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === ${JSON.stringify(word)}); if (!b || b.disabled) return false; b.click(); return true; })()`); check(got, `there is ${word}`); await sleep(60); };
  const pick = async word => { await press('More'); await press(word); };
  const key = async (k, more = {}) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: { ArrowRight: 39, ArrowLeft: 37, ArrowDown: 40, Escape: 27, Tab: 9 }[k], ...more }); await sleep(60); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  const ready = async () => { await until(`document.querySelector('.crop-frame[aria-busy="false"]')`, 30_000); };
  /** The frame on the screen, and the cut it shows, from where the page lies in it. */
  const frame = () => ev(`(() => { const f = document.querySelector('.crop-frame'), r = f.getBoundingClientRect(), c = f.querySelector('canvas').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, cut: [(r.left - c.left) / c.width, (r.top - c.top) / c.height, r.width / c.width, r.height / c.height] }; })()`);
  const all = { send, ev, until, touch, tap, slide, press, pick, mid, key, shot, ready, frame, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
  if (first) { await send('Page.addScriptToEvaluateOnNewDocument', { source: first }); await send('Page.navigate', { url: `${base}/director?role=member` }); return all; }
  await send('Page.navigate', { url: `${base}/scripts/reader-crop-harness.html${query}` });
  await until(`document.querySelector('.crop-mode')`, 40_000); await ready(); await sleep(450);
  return all;
}
const near = (a, b, d = 0.004) => a.every((v, i) => Math.abs(v - b[i]) <= d), R = l => l.map(v => Math.round(v * 1000) / 1000).join(' ');
const EVERY = [0.05, 0.05, 0.9, 0.9], says = g => g.ev(`document.querySelector('.crop-foot p').innerText.replace(/\\n+/g, ' | ')`);
/** The share of the page under a place on the screen. */
const under = (f, [x, y]) => [f.cut[0] + ((x - f.l) / f.w) * f.cut[2], f.cut[1] + ((y - f.t) / f.h) * f.cut[3]];
const at = (f, x, y) => [f.l + f.w * x, f.t + f.h * y];
const box = c => (c ? [c.x, c.y, c.w, c.h] : null);

/** At one size: all of it is on the screen, and two fingers keep hold of the music while the frame stays still. */
async function sizes(w, h) {
  const g = await open(w, h), name = `${w} by ${h}`, f = await g.frame();
  const out = await g.ev(`[...document.querySelectorAll('.crop-mode > :not(.dir-part-reader-scrub) button, .crop-frame')].filter(b => { const r = b.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }).length`);
  const fits = () => g.ev(`(() => { const p = document.querySelector('.crop-foot p'); return p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1; })()`);
  check(!out && near([f.w / f.h], [612 / 792], 0.01) && near(f.cut, EVERY), `${name}: all of it is on the screen, and the page shows with the crop it has (${Math.round(f.w)} by ${Math.round(f.h)}; ${R(f.cut)})`);
  await g.shot(`${w}x${h}`);
  const a = [at(f, 0.35, 0.4), at(f, 0.65, 0.5)], b = [at(f, 0.25, 0.35), at(f, 0.85, 0.6)];
  const m = k => [(k[0][0] + k[1][0]) / 2, (k[0][1] + k[1][1]) / 2], far = k => Math.hypot(k[1][0] - k[0][0], k[1][1] - k[0][1]);
  await g.slide(a, b);
  const now = await g.frame();
  check(near([now.l, now.t, now.w, now.h], [f.l, f.t, f.w, f.h], 0.5) && near(under(now, m(b)), under(f, m(a)), 0.004) && Math.abs(f.cut[2] / now.cut[2] / (far(b) / far(a)) - 1) < 0.02,
    `${name}: two fingers size the music and move it, what was between them is still between them, and the frame stays still (${R(now.cut)})`);
  await g.slide([at(f, 0.5, 0.5)], [at(f, 0.55, 0.62)]);
  const one = await g.frame();
  check(near([one.cut[2], one.cut[3]], [now.cut[2], now.cut[3]]) && near(under(one, at(f, 0.55, 0.62)), under(now, at(f, 0.5, 0.5)), 0.004), `${name}: one finger moves it`);
  await g.slide([at(f, 0.5, 0.5)], [[w - 2, h - 2]]); await g.slide([at(f, 0.5, 0.5)], [[w - 2, h - 2]]);
  check(near((await g.frame()).cut.slice(0, 2), [0, 0]), `${name}: never past the edge of the page`);
  await g.slide([at(f, 0.1, 0.1), at(f, 0.9, 0.9)], [at(f, 0.48, 0.48), at(f, 0.52, 0.52)]);
  check(near((await g.frame()).cut, [0, 0, 1, 1]), `${name}: never smaller than the page`);
  await g.slide([at(f, 0.48, 0.48), at(f, 0.52, 0.52)], [at(f, 0.05, 0.05), at(f, 0.95, 0.95)]);
  check(near((await g.frame()).cut.slice(2), [0.2, 0.2]), `${name}: and no larger than five times`);
  await g.shot(`${w}x${h}-large`);
  await g.press('More'); await sleep(250);
  check(!await g.ev(`[...document.querySelectorAll('.crop-menu, .crop-menu button')].filter(b => { const r = b.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight && !(b.parentElement.scrollHeight > b.parentElement.clientHeight); }).length`), `${name}: the menu is on the screen`);
  await g.shot(`${w}x${h}-menu`);
  await g.press('Apply to even pages');
  const again = await g.frame();
  check(await fits() && near([again.l, again.t], [f.l, f.t], 0.5), `${name}: what is said fits, and moves nothing (${await says(g)})`);
  check(await g.ev('window.t.lost') === 0, `${name}: no touch was cancelled`);
  await g.done();
}

/** Page to page: each keeps its own; Done hands over what was touched, Cancel nothing. */
async function pages() {
  let g = await open(834, 1194), f = await g.frame();
  check(await says(g) === 'Page 6 of 11 | Two fingers size and move the music.', 'the page is said as the reader says it');
  await g.ev(`new MutationObserver(r => r.forEach(m => m.addedNodes.forEach(n => { if (n.className === 'dir-part-reader-curl') window.curled = true; }))).observe(document.querySelector('.crop-stage'), { childList: true })`);
  await g.press('Next page'); await g.ready(); await sleep(100);
  check(await g.ev('!!window.curled'), 'another page comes up under the page curl');
  await g.press('Previous page'); await g.ready(); await sleep(400);
  await g.slide([at(f, 0.3, 0.3), at(f, 0.7, 0.7)], [at(f, 0.2, 0.2), at(f, 0.8, 0.8)]);
  const seven = (await g.frame()).cut;
  await g.tap('.crop-next'); await g.ready();
  check(near((await g.frame()).cut, EVERY) && (await says(g)).startsWith('Page 7'), 'the next page has the crop it had');
  await g.ev(`document.querySelector('.dir-part-reader-scrub-row [data-n="3"]').scrollIntoView()`); await g.tap('.dir-part-reader-scrub-row [data-n="3"]'); await g.ready();
  check((await says(g)).startsWith('Page 2 ') && near((await g.frame()).cut, [0.08, 0.03, 0.84, 0.9]), 'the page strip goes to a page; one with its margins trimmed begins as the reader shows it');
  await g.shot('trimmed');
  await g.tap('.crop-arrow'); await g.ready(); await g.tap('.crop-arrow'); await g.ready();
  check(await says(g) === 'Page 1 of 1 | This page cannot be cropped now.' && await g.ev(`document.querySelector('.crop-more').disabled && [...document.querySelectorAll('.crop-foot button')].every(b => b.disabled)`), 'a page that can have no crop says so');
  f = await g.frame(); await g.slide([at(f, 0.3, 0.3), at(f, 0.7, 0.7)], [at(f, 0.1, 0.1), at(f, 0.9, 0.9)]);
  check(near((await g.frame()).cut, [0, 0, 1, 1]), '...and two fingers do nothing to it');
  for (let i = 0; i < 6; i++) { await g.tap('.crop-next'); await g.ready(); }
  check(near((await g.frame()).cut, seven), 'a page left and come back to has what was done to it');
  for (let i = 0; i < 5; i++) { await g.tap('.crop-next'); await g.ready(); }
  f = await g.frame(); check(near([f.w / f.h], [792 / 612], 0.01) && await g.ev(`document.querySelector('.crop-next').disabled`), 'a page of another shape has a frame of its own; the last page is the last');
  await g.press('Done');
  check(await g.ev(`(() => { const m = document.querySelector('.crop-mode'); return !!m && m.dataset.open === 'off' && m.inert && getComputedStyle(m).opacity < 1 && getComputedStyle(m.querySelector('.crop-frame')).scale === 'none'; })()`), 'Done fades the screen away with the music as it was, and nothing on it can be pressed');
  await g.until(`!document.querySelector('.crop-mode')`, 2000);
  const [c, ...more] = await g.ev('window.t.saved');
  check(!more.length && c.path === 'B' && c.count === 6 && c.pages.length === 1 && c.pages[0][0] === 1 && near(box(c.pages[0][1]), seven) && await g.ev('window.t.page') === 12, 'Done hands over the one page that was touched, and reads on where they are');
  await g.done();
  g = await open(834, 1194); f = await g.frame();
  await g.slide([at(f, 0.3, 0.3), at(f, 0.7, 0.7)], [at(f, 0.1, 0.1), at(f, 0.9, 0.9)]); await g.tap('.crop-next'); await g.ready(); await g.press('Cancel');
  check(await g.ev('window.t.saved') === null && await g.ev('window.t.closed') === 1, 'Cancel hands over nothing, and not the page they went to');
  await g.done();
  // A second finger on and off, in the middle of a move; and a page turned under a finger.
  g = await open(834, 1194); f = await g.frame();
  await g.touch('touchStart', [at(f, 0.5, 0.5)]); await g.touch('touchMove', [at(f, 0.51, 0.51)]); await g.touch('touchMove', [at(f, 0.52, 0.52)]);
  const grid = () => g.ev(`document.querySelector('.crop-frame').hasAttribute('data-grid')`), lone = await grid();
  const held = (await g.frame()).cut; await g.touch('touchStart', [at(f, 0.52, 0.52), at(f, 0.8, 0.8)]); await sleep(40);
  const pair = await grid(), two = (await g.frame()).cut; await g.touch('touchEnd', [at(f, 0.52, 0.52)]); await sleep(40);
  check(!lone && pair && !await grid(), 'the grid shows while two fingers are on the music, and only then');
  check(near(held, two) && near(two, (await g.frame()).cut), 'a finger that joins or leaves moves nothing');
  await g.touch('touchEnd', []);
  await g.ev(`document.querySelector('.crop-turn input').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await g.touch('touchStart', [at(f, 0.5, 0.5)]); await g.touch('touchEnd', []); await sleep(80);
  check(await grid(), 'a finger that rests and lifts leaves the grid while the slider is held');
  await g.done();
  g = await open(834, 1194, '?page=3'); f = await g.frame();
  await g.slide([at(f, 0.5, 0.5)], [at(f, 0.502, 0.502)]); await g.press('Done');
  check((await g.ev('window.t.saved')).length === 0, 'a finger laid on the page and lifted crops nothing');
  await g.done();
}

/** The "..." menu: this part's pages, all, odd or even, by the numbers on the screen. */
async function menu() {
  const g = await open(834, 1194), f = await g.frame();
  await g.slide([at(f, 0.3, 0.3), at(f, 0.7, 0.7)], [at(f, 0.1, 0.1), at(f, 0.9, 0.9)]);
  const mine = (await g.frame()).cut, next = async n => { for (let i = 0; i < n; i++) { await g.tap('.crop-next'); await g.ready(); } };
  await g.pick('Apply to even pages'); // the page says 6, and is the part's own page 1
  check(await says(g) === 'Page 6 of 11 | This crop is now on the even pages of this part.', 'it says which pages have it');
  await next(1); const odd = (await g.frame()).cut; await next(1); const even = (await g.frame()).cut;
  check(near(odd, EVERY) && near(even, mine), 'even pages by the numbers on the screen, not by the part file\'s own');
  await g.pick('Reset this page');
  check(near((await g.frame()).cut, [0, 0, 1, 1]), 'Reset this page shows all of it');
  await g.ev(`document.querySelector('.crop-more').focus()`); await g.press('More'); await g.key('Escape');
  check(await g.ev(`!document.querySelector('.crop-menu:not([data-off])') && !!document.querySelector('.crop-mode') && document.activeElement.className === 'crop-more'`), 'Escape shuts the menu alone, and goes back to its button');
  await g.press('More'); await sleep(300); await g.key('Escape');
  check(await g.ev(`getComputedStyle(document.querySelector('.crop-menu')).display !== 'none'`), 'shut, the menu shrinks back'); await sleep(300);
  check(await g.ev(`getComputedStyle(document.querySelector('.crop-menu')).display === 'none'`), 'and then it is gone');
  await g.press('More'); await sleep(200); const beside = at(f, 0.2, 0.9); await g.touch('touchStart', [beside]); await g.touch('touchEnd', []); await sleep(80);
  check(await g.ev(`!document.querySelector('.crop-menu:not([data-off])')`), 'so does a touch beside it');
  // The click of a touch comes after its lift (an iPad; Chrome's touches send none): what shut the menu must still be there to take it.
  const cancel = await g.mid('.crop-text');
  for (const type of ['mousePressed', 'mouseReleased']) { if (type === 'mousePressed') { await g.press('More'); await sleep(200); } await g.send('Input.dispatchMouseEvent', { type, x: cancel[0], y: cancel[1], button: 'left', clickCount: 1 }); await sleep(60); if (type === 'mousePressed') check(await g.ev(`!!document.querySelector('.crop-menu:not([data-off])')`), 'a touch beside the menu does not shut it before its click'); }
  check(await g.ev(`!document.querySelector('.crop-menu:not([data-off])') && window.t.closed === 0`), 'over Cancel it shuts the menu and no more');
  await g.press('Done');
  let [c] = await g.ev('window.t.saved');
  check(c.path === 'B' && c.pages.map(x => x[0]).join() === '1,3,5' && near(box(c.pages[0][1]), mine) && c.pages[1][1] === null && near(box(c.pages[2][1]), mine), 'only the even pages are handed over, and the one that was reset');
  await g.until(`!document.querySelector('.crop-mode')`, 2000); await g.ev(`document.querySelector('button').click()`); await g.ready();
  await g.pick('Apply to all pages'); await g.press('Done'); [c] = await g.ev('window.t.saved');
  check(c.pages.length === 6 && c.pages.every(([, b]) => near(box(b), EVERY)), 'all pages are this part\'s six, and no other part\'s');
  await g.until(`!document.querySelector('.crop-mode')`, 2000); await g.ev(`document.querySelector('button').click()`); await g.ready();
  await g.pick('Reset all pages'); check(near((await g.frame()).cut, [0, 0, 1, 1]), 'Reset all pages shows all of this one'); await g.press('Done'); [c] = await g.ev('window.t.saved');
  check(c.pages.length === 6 && c.pages.every(([, b]) => b === null), '...and takes the crop off every page of the part');
  await g.done();
}

/** A part of one page: no row for pages it has not got; and a page that did not draw can be tried again where it is. */
async function one() {
  const g = await open(834, 1194, '?one'); await g.press('More'); const rows = await g.ev(`[...document.querySelectorAll('.crop-menu button')].map(b => b.textContent).join()`);
  check(rows === 'Apply to all pages,Apply to even pages,Reset this page,Reset all pages', `a part of one page, numbered 6, has no odd pages to crop (${rows})`); await g.key('Escape');
  await g.ev(`window.was = CanvasRenderingContext2D.prototype.stroke; CanvasRenderingContext2D.prototype.stroke = () => { throw new Error('made to fail'); }; 0`);
  await g.tap('.crop-next'); await g.until(`document.querySelector('.crop-bad')`); await g.shot('bad');
  await g.press('Try again'); await sleep(900); check(await g.ev(`!!document.querySelector('.crop-bad')`), 'a page that did not draw says so, and again when it fails again');
  await g.ev(`CanvasRenderingContext2D.prototype.stroke = window.was; 0`); await g.tap('.crop-bad button'); await g.ready();
  check(await g.ev(`!document.querySelector('.crop-bad')`) && (await says(g)).startsWith('Page 7'), 'Try again draws it, on the page they are on');
  await g.done();
}

/** A keyboard, a mouse wheel and a trackpad. */
async function keys() {
  const g = await open(1194, 834); await g.ev(`document.querySelector('.crop-frame').focus()`);
  const a = (await g.frame()).cut; await g.key('+', { text: '+' }); const b = (await g.frame()).cut; await g.key('ArrowRight'); const c = (await g.frame()).cut;
  check(b[2] < a[2] && near([b[0] + b[2] / 2], [a[0] + a[2] / 2]) && c[0] < b[0] && near([c[1]], [b[1]]), 'plus sizes it about its middle, an arrow key moves it');
  await g.press('Larger'); const d = (await g.frame()).cut; check(d[2] < c[2], 'so do the buttons, for a mouse and a screen reader');
  const f = await g.frame(), [x, y] = at(f, 0.25, 0.25), wheel = (deltaX, deltaY, modifiers) => g.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY, modifiers });
  await wheel(0, -30, 2); await sleep(80); const e = await g.frame();
  check(e.cut[2] < d[2] && near(under(e, [x, y]), under(f, [x, y]), 0.01) && await g.ev('visualViewport.scale') === 1, 'a pinch on a trackpad sizes it about the pointer, and not the whole screen');
  await wheel(0, 40, 0); await sleep(80); check((await g.frame()).cut[1] > e.cut[1], 'two fingers on a trackpad move it');
  await g.key('Escape'); check(await g.ev('window.t.closed') === 1, 'Escape is Cancel');
  await g.done();
}

/** Straighten: the page turns about the middle of the frame, and the fingers still hold the music. */
async function turn(w, h) {
  const g = await open(w, h), name = `${w} by ${h}, straighten`, f = await g.frame();
  // Where the page's corners are on the screen, from a copy of it laid in the same place; then any place on the screen, on the page.
  const lies = () => g.ev(`(() => { const c = document.querySelector('.crop-frame > canvas'), d = document.createElement('div'); d.style.cssText = c.style.cssText + ';position:absolute'; for (const [x, y] of [[0, 0], [100, 0], [0, 100]]) { const i = document.createElement('i'); i.style.cssText = 'position:absolute;width:0;height:0;left:' + x + '%;top:' + y + '%'; d.append(i); } c.after(d); const at = [...d.children].map(i => { const r = i.getBoundingClientRect(); return [r.left, r.top]; }); d.remove(); return at; })()`);
  const on = ([o, a, b], [x, y]) => { const ux = a[0] - o[0], uy = a[1] - o[1], vx = b[0] - o[0], vy = b[1] - o[1], d = ux * vy - vx * uy, px = x - o[0], py = y - o[1]; return [(px * vy - vx * py) / d, (ux * py - px * uy) / d]; };
  const slope = ([o, a]) => (Math.atan2(a[1] - o[1], a[0] - o[0]) * 180) / Math.PI, mid = at(f, 0.5, 0.5), was = on(await lies(), mid);
  const set = async i => { await g.ev(`(() => { const e = document.querySelector('.crop-turn input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${i}); e.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(60); };
  const r = await g.ev(`(() => { const r = document.querySelector('.crop-turn input').getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width, innerWidth]; })()`);
  check(r[0] >= 0 && r[0] + r[2] <= r[3] && r[2] > (h < 500 ? 180 : 120), `${name}: the slider is on the screen (${Math.round(r[2])} wide)`);
  // On a phone on its side: beside the page, or over a shallow one, and never on it.
  const clear = () => g.ev(`(() => { const s = document.querySelector('.crop-turn').getBoundingClientRect(), p = document.querySelector('.crop-frame').getBoundingClientRect(); return p.height > 90 && (s.right <= p.left || s.bottom <= p.top); })()`);
  check(await clear(), `${name}: the slider is clear of the page`);
  if (h < 500) {
    await g.ev(`(() => { const m = document.querySelector('.crop-mode'); m.dataset.shallow = ''; m.style.setProperty('--ratio', 3); })()`); await sleep(300); check(await clear(), `${name}: and of a shallow page`); await g.shot(`turn-${w}x${h}-shallow`);
    await g.ev(`(() => { const m = document.querySelector('.crop-mode'); delete m.dataset.shallow; m.style.setProperty('--ratio', ${f.w / f.h}); })()`); await sleep(300);
  }
  for (const [i, deg] of [[5, 1.25], [-4, -1], [1, 0.25], [99, 45], [-99, -45]]) {
    await set(i); const q = await lies();
    check(Math.abs(slope(q) - deg) < 0.01 && near(on(q, mid), was, 0.001) && await g.ev(`document.querySelector('.crop-turn button').textContent`) === `${deg}°`, `${name}: turned ${deg} degrees about the middle of the frame`);
  }
  await g.shot(`turn-${w}x${h}-45`);
  await set(32); const q = await lies(), a = [at(f, 0.4, 0.45), at(f, 0.6, 0.55)], b = [at(f, 0.3, 0.4), at(f, 0.74, 0.62)], m = k => [(k[0][0] + k[1][0]) / 2, (k[0][1] + k[1][1]) / 2];
  await g.slide(a, b); const z = await lies();
  check(near(on(z, m(b)), on(q, m(a)), 0.025) && Math.abs(slope(z) - slope(q)) < 0.01, `${name}: two fingers keep hold of a page that is turned, and do not turn it (${R(on(q, m(a)))} then ${R(on(z, m(b)))})`);
  const knob = [r[0] + r[2] * 0.82, r[1]], grid = () => g.ev(`document.querySelector('.crop-frame').hasAttribute('data-grid')`);
  await g.touch('touchStart', [knob]); for (let i = 1; i < 8; i++) { await g.touch('touchMove', [[knob[0] - i * 4, knob[1]]]); await sleep(10); } await sleep(200);
  const during = await grid(), now = await g.ev(`document.querySelector('.crop-turn button').textContent`); await g.shot(`turn-${w}x${h}-grid`);
  await g.touch('touchEnd', []); await sleep(80);
  check(during && !await grid() && now !== '12°', `${name}: a finger on the slider turns it, and the grid shows only then (${now})`);
  check(await g.ev('window.t.lost') === 0, `${name}: no touch was cancelled`);
  await g.tap('.crop-turn button'); check(Math.abs(slope(await lies())) < 0.001, `${name}: a tap on the number makes it straight again`);
  // A finger resting on the music while another hand turns the page: it goes on from there, and does not put the old turn back.
  const rest = at(f, 0.5, 0.5); await g.touch('touchStart', [rest]); await sleep(30); await g.touch('touchMove', [[rest[0] + 8, rest[1]]]); await sleep(40);
  await set(5); await g.touch('touchMove', [[rest[0] + 14, rest[1]]]); await sleep(60); const kept = slope(await lies()); await g.touch('touchEnd', []); await sleep(60);
  check(Math.abs(kept - 1.25) < 0.01, `${name}: a finger at rest on the music keeps the turn (${R([kept])})`);
  await g.press('Done'); const [c] = await g.ev('window.t.saved');
  check(c.pages.length === 1 && c.pages[0][1].r === 1.25, `${name}: Done hands over the turn with the crop`);
  await g.done();
}

/** In the reader, with a concert's whole book open: in by three fingers, each page cut its own part's way, and a mark on a cut page lands on its music. */
async function reader(w, h) {
  const name = `reading, ${w} by ${h}`, IN = `document.querySelector('.crop-mode')`, PAGE = `document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label')`;
  const g = await open(w, h, '', `for (const [k, v] of Object.entries(${JSON.stringify({ 'hub.partReader.hinted': '1', 'hub.partReader.markTip': '1', 'hub.partReader.settings': '{"autoHide":false}' })})) localStorage.getItem(k) ?? localStorage.setItem(k, v);`);
  const BOOK = `[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Open all my music'))`;
  const enter = async () => { await g.until(BOOK, 40_000); await g.ev(`${BOOK}.click()`); await g.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100 && !!document.querySelector('.dir-part-reader-arrow')`, 30_000); await sleep(700); await g.ev(PAST_FRONT); await sleep(300); };
  await enter();
  const kept = async end => Object.entries(JSON.parse(await g.ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`))).filter(([k]) => k.startsWith('markings/') && k.endsWith(end));
  const crops = async () => (await kept('/parts')).flatMap(([, d]) => Object.values(d)).filter(d => d.prefs?.pc !== undefined).map(d => ({ path: d.path, crop: d.prefs.crop, pc: d.prefs.pc }));
  const lines = async () => (await kept('/pages')).flatMap(([, d]) => Object.entries(d)).flatMap(([p, d]) => Object.values(d.strokes ?? {}).filter(s => s && !s.x).map(s => ({ p: parseInt(p, 10), path: d.path, t: s.t, pts: decodePts(s.pts) }))).sort((a, b) => a.t - b.t);
  const sheet = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const spot = async (x, y) => { const r = await sheet(); return [r[0] + r[2] * x, r[1] + r[3] * y]; };
  const fingers = async n => { const [x, y] = [w / 2, h / 2], all = [[x - 60, y], [x + 60, y], [x, y - 70]].slice(0, n); for (let i = 1; i <= n; i++) await g.touch('touchStart', all.slice(0, i)); await sleep(40); await g.touch('touchEnd', []); await sleep(500); };
  const turn = async to => { await g.ev(`document.querySelector('.dir-part-reader-arrow[data-to="${to}"]').click()`); await sleep(500); };
  /** One line written with a finger from a place in the view to another, and where it was kept. */
  const write = async (a, b) => {
    const n = (await lines()).length; await fingers(2); await g.until(`[...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Done'))`);
    await sleep(700); await g.slide([await spot(...a)], [await spot(...b)]); await sleep(400);
    await g.ev(`[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Done')).click()`); await sleep(600);
    const got = await lines(); check(got.length === n + 1, `${name}: one line was written (${n} to ${got.length})`); return got.at(-1);
  };
  const A = [0.35, 0.4], B = [0.6, 0.55], first = await g.ev(PAGE), line = await write(A, B), W = line.pts[0] / A[0], H = line.pts[1] / A[1];
  check(near([line.pts.at(-2) / W, line.pts.at(-1) / H], B, 0.02), `${name}: uncut, a line is kept where it was drawn`);

  await fingers(3); check(await g.ev(`!!${IN}`) && await g.ev(PAGE) === first, `${name}: a tap of three fingers opens Crop, and turns nothing`);
  await g.ready(); let f = await g.frame(); check(near(f.cut, [0, 0, 1, 1], 0.01), `${name}: the whole page to begin with (${R(f.cut)})`);
  await g.slide([at(f, 0.35, 0.35), at(f, 0.65, 0.65)], [at(f, 0.25, 0.28), at(f, 0.85, 0.8)]); const cut = (await g.frame()).cut;
  await g.shot(`reader-${w}x${h}-crop`);
  await g.key('ArrowRight'); await g.press('More'); await g.key('Escape'); check(await g.ev(`!!${IN} && !document.querySelector('.crop-menu:not([data-off])')`), `${name}: Escape shuts the menu alone`);
  await g.key('ArrowRight'); await g.press('Cancel'); await sleep(300);
  check(!await g.ev(`!!${IN}`) && !(await crops()).length && await g.ev(PAGE) === first, `${name}: Cancel keeps nothing and stays on the page (${first} to ${await g.ev(PAGE)}, ${JSON.stringify(await crops())})`);
  check(await g.ev(`!!document.activeElement?.closest('.dir-part-reader')`), `${name}: the keys are the reader's again`);

  await fingers(3); await g.ready(); f = await g.frame();
  await g.slide([at(f, 0.35, 0.35), at(f, 0.65, 0.65)], [at(f, 0.25, 0.28), at(f, 0.85, 0.8)]); const mine = (await g.frame()).cut;
  await g.press('Done'); await sleep(900); await g.shot(`reader-${w}x${h}-cut`);
  let now = await crops(); const own = now[0]?.pc.filter(c => c.p > 0) ?? [];
  check(near(mine, cut, 0.01) && now.length === 1 && now[0].path === line.path && now[0].crop === (own.length ? null : now[0].crop) && near(own.length ? box(own[0]) : box(now[0].crop), mine, 0.001), `${name}: Done keeps it under this page's own part (${JSON.stringify(now)})`);
  const cutLine = await write(A, B), want = (x, y) => [mine[0] + x * mine[2], mine[1] + y * mine[3]];
  check(cutLine.p === line.p && cutLine.path === line.path && near([cutLine.pts[0] / W, cutLine.pts[1] / H], want(...A), 0.006) && near([cutLine.pts.at(-2) / W, cutLine.pts.at(-1) / H], want(...B), 0.015),
    `${name}: on the cut page a line lands on the music under the finger (${R([cutLine.pts[0] / W, cutLine.pts[1] / H])}, meant ${R(want(...A))}; ends ${R([cutLine.pts.at(-2) / W, cutLine.pts.at(-1) / H])}, meant ${R(want(...B))}; page ${cutLine.p}, ${line.p})`);

  // The other parts of the book: on to a page of another part, its own crop, in one go with this part's pages.
  await fingers(3); await g.ready(); await g.pick('Apply to all pages');
  const many = await g.ev(`document.querySelectorAll('.crop-mode .dir-part-reader-scrub button').length`), at0 = now[0].path; let other = null;
  for (let i = 0; i < many && !other; i++) {
    if (await g.ev(`document.querySelector('.crop-next').disabled`)) break;
    await g.press('Next page'); await g.ready();
    if (/Page 1 of/.test(await says(g)) && await g.ev(`!document.querySelector('[aria-label="More"].crop-more').disabled`)) { f = await g.frame(); if (near(f.cut, [0, 0, 1, 1], 0.01)) { await g.slide([at(f, 0.4, 0.4), at(f, 0.6, 0.6)], [at(f, 0.3, 0.3), at(f, 0.75, 0.75)]); other = (await g.frame()).cut; } }
  }
  check(!!other, `${name}: the book has a page of another part, not cut by this one's crop`);
  const there = await says(g); await g.press('Done'); await sleep(900); now = await crops(); const a = now.find(c => c.path === at0), b = now.find(c => c.path !== at0);
  check(near(box(a?.crop), mine, 0.001) && a.pc.length === 0 && !!b && near(box(b.crop ?? b.pc.find(c => c.p > 0)), other, 0.001), `${name}: each part keeps its own, both from one Done (${now.length} parts)`);
  check(new RegExp(` page 1 of ${/of (\d+)/.exec(there)?.[1]}$`).test(await g.ev(PAGE)), `${name}: Done reads on at the page that was on screen (${await g.ev(PAGE)})`);
  const far = await write(A, B); check(far.path === b.path && near([far.pts[0] / W, far.pts[1] / H], [other[0] + A[0] * other[2], other[1] + A[1] * other[3]], 0.03), `${name}: and a line there lands on its own music (${R([far.pts[0] / W, far.pts[1] / H])})`);

  // Opened again: everything is as it was left, and Reset gives the whole page back with the marks where they were written.
  const before = JSON.stringify(await lines()); await g.send('Page.reload'); await sleep(1500); await enter();
  for (let i = 0; i < many && await g.ev(PAGE) !== first; i++) await turn('back'); // it opens where it was
  await fingers(3); await g.ready(); const again = (await g.frame()).cut; check(near(again, mine, 0.002), `${name}: opened again, the page is cut as it was (${R(again)}, ${await g.ev(PAGE)}, ${await says(g)})`);
  await g.pick('Reset all pages'); await g.press('Done'); await sleep(900); now = await crops();
  check(now.find(c => c.path === at0).crop === null && !now.find(c => c.path === at0).pc.length && JSON.stringify(await lines()) === before, `${name}: Reset all takes this part's crops off; no mark was changed by any of it`);
  await g.shot(`reader-${w}x${h}-reset`); await turn('on'); await g.done();
}

/** Pages of one part cut to different shapes, in the other ways of reading: a mark pasted, a half turn, two pages side by side. And what Back and Apply do in Crop. */
async function views() {
  const B = n => `[...document.querySelectorAll('.dir-part-reader button, .dir-app button')].filter(b => b.offsetWidth && !b.closest('[inert]')).find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`;
  const PAGE = `document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label')`, IN = `document.querySelector('.crop-mode')`;
  const read = async (w, h, half) => {
    const g = await open(w, h, '', `for (const [k, v] of Object.entries(${JSON.stringify({ 'hub.partReader.hinted': '1', 'hub.partReader.markTip': '1', 'hub.partReader.settings': '{"autoHide":false}', ...(half ? { 'hub.partReader.half': '1' } : {}) })})) localStorage.getItem(k) ?? localStorage.setItem(k, v);`);
    const go = async n => { await g.until(B(n)); await g.ev(`${B(n)}.click()`); await sleep(350); };
    const BOOK = `[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Open all my music'))`; // the reader that opens by itself after a reload lies over it
    const enter = async () => { await g.until(BOOK, 40_000); await g.ev(`${BOOK}.click()`); await sleep(350); await g.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100 && !!document.querySelector('.dir-part-reader-arrow')`, 30_000); await sleep(700); await g.ev(PAST_FRONT); await sleep(500); };
    const marks = async () => Object.entries(JSON.parse(await g.ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`))).filter(([k]) => k.startsWith('markings/') && k.endsWith('/pages')).flatMap(([k, d]) => Object.entries(d).flatMap(([n, v]) => Object.values(v.strokes ?? {}).filter(q => q && !q.x).map(q => ({ key: k.slice(0, -6), path: v.path, p: parseInt(n, 10), t: q.t, pts: decodePts(q.pts) })))).sort((a, b) => a.t - b.t);
    const sheet = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
    const spot = async (x, y) => { const r = await sheet(); return [r[0] + r[2] * x, r[1] + r[3] * y]; };
    const fingers = async n => { const all = [[w * 0.3, h / 2], [w * 0.3 + 100, h / 2], [w * 0.3 + 50, h / 2 - 70]].slice(0, n); for (let i = 1; i <= n; i++) await g.touch('touchStart', all.slice(0, i)); await sleep(40); await g.touch('touchEnd', []); await sleep(600); };
    const turn = async to => { await g.ev(`document.querySelector('.dir-part-reader-arrow[data-to="${to}"]').click()`); await sleep(700); };
    const write = async (a, b) => { await fingers(2); await g.until(B('Done')); await sleep(700); await g.slide([await spot(...a)], [await spot(...b)]); await sleep(300); const m = (await marks()).at(-1); await go('Done'); await sleep(300); return m; };
    await enter();
    const first = await write([0.3, 0.08], [0.5, 0.1]), [, owner, , key] = first.key.split('/');
    /** This part's settings as another device left them, and the book opened again on its first page. */
    const set = async prefs => { await g.ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks')), k = 'markings/${owner}/parts'; a[k] = { ...a[k], ['${key}']: ${JSON.stringify({ path: first.path, prefs })} }; localStorage.setItem('hub.fixture.marks', JSON.stringify(a)); })()`); await g.send('Page.reload'); await sleep(1500); await enter(); for (let i = 0; i < 6 && !prefs.two && !/ page 1 of /.test(await g.ev(PAGE)); i++) await turn('back'); };
    const prefs = async () => JSON.parse(await g.ev(`localStorage.getItem('hub.fixture.marks')`))[`markings/${owner}/parts`][key].prefs;
    return { ...g, go, marks, sheet, spot, fingers, turn, write, set, prefs, first };
  };
  const pages = (m, base = { x: 0, y: 0, w: 1, h: 1 }) => [{ p: 0, ...base }, ...Object.entries(m).map(([p, [x, y, w, h]]) => ({ p: +p, x, y, w, h }))];
  // The turns are a list of their own, beside the cuts.
  const cuts = m => ({ crop: null, pc: pages(m), turn: Object.entries(m).flatMap(([p, b]) => (b[4] ? [{ p: +p, r: b[4] }] : [])) });
  let g = await read(834, 1194);

  // Copied on a page that shows all of it, pasted by the keys on one that does not: in sight.
  await g.set({ crop: null, pc: pages({ 2: [0.1, 0.4, 0.55, 0.55] }) });
  await g.fingers(2); await g.go('Select'); const [q0, q1] = await g.spot(0.4, 0.09); await g.touch('touchStart', [[q0, q1]]); await g.touch('touchEnd', []); await sleep(300);
  const keys = async (k, code) => { for (const type of ['rawKeyDown', 'keyUp']) await g.send('Input.dispatchKeyEvent', { type, key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: 4 }); await sleep(300); };
  const many = (await g.marks()).length; await keys('c', 67); await g.turn('on'); await keys('v', 86); let m = (await g.marks()).at(-1);
  check((await g.marks()).length === many + 1 && m.p === 2 && m.pts[1] >= 0.4 * 792 - 0.2 && m.pts.at(-1) <= 0.95 * 792 && m.pts[0] >= 61 && m.pts.at(-2) <= 0.65 * 612 + 0.2, `a mark pasted by the keys lands where the page shows (page ${m.p}, ${R(m.pts.slice(0, 2))} to ${R(m.pts.slice(-2))})`);
  await g.go('Done');
  // Two marks together, one of them a little out of what shows there: each keeps its own place.
  await g.set({ crop: null, pc: pages({ 2: [0.2, 0, 0.8, 1] }) }); const edge = await g.write([0.06, 0.16], [0.3, 0.17]);
  await g.fingers(2); await g.go('Select'); const ring = []; for (const c of [[0.03, 0.05], [0.6, 0.05], [0.6, 0.2], [0.03, 0.2], [0.03, 0.05]]) ring.push(await g.spot(...c));
  await g.touch('touchStart', [ring[0]]); for (let i = 1; i < ring.length; i++) for (let k = 1; k <= 8; k++) await g.touch('touchMove', [ring[i - 1].map((v, n) => v + ((ring[i][n] - v) * k) / 8)]); await g.touch('touchEnd', []); await sleep(400);
  const had = (await g.marks()).length; await keys('c', 67); await g.turn('on'); await keys('v', 86); const put = (await g.marks()).slice(had), two = [g.first, edge];
  check(put.length === 2 && put.every(q => q.p === 2 && two.some(o => near(q.pts, o.pts, 0.15))), `marks pasted together by the keys keep their places, one of them being in sight (${put.map(q => R(q.pts.slice(0, 2))).join(', ')}, meant ${two.map(q => R(q.pts.slice(0, 2))).join(', ')})`);
  await g.go('Done');

  // Back with the menu open shuts the menu; Apply on a page whose margins are trimmed is for what the frame shows.
  await g.set({ crop: null, trim: true, pc: pages({ 1: [0.2, 0.2, 0.6, 0.6] }) });
  await g.fingers(3); await g.ready(); await g.press('Next page'); await g.ready(); const auto = (await g.frame()).cut;
  await g.press('More'); await g.ev('history.back()'); await sleep(400);
  check(await g.ev(`!!${IN} && !document.querySelector('.crop-menu:not([data-off])')`), 'Back with the menu open shuts the menu, and Crop stays');
  await g.pick('Apply to all pages'); await g.press('Done'); await sleep(900); let now = await g.prefs();
  check(!near(auto, [0, 0, 1, 1], 0.01) && near(box(now.crop) ?? [], auto, 0.001) && box(now.crop)?.length === 4 && !now.pc.length, `Apply on a trimmed page puts what it shows on every page (${R(auto)}; ${JSON.stringify(now.crop)})`);
  // Before those margins are read there is nothing to apply yet, and no crop is taken off.
  await g.set({ crop: null, trim: true, pc: pages({ 1: [0.2, 0.2, 0.6, 0.6] }) }); await g.fingers(3); await g.ready();
  const early = await g.ev(`(async () => { const b = n => [...document.querySelectorAll('.crop-mode button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === n); b('Next page').click(); await null; b('More').click(); await null; return [document.querySelector('.crop-frame').getAttribute('aria-busy'), b('Apply to all pages').disabled, b('Reset all pages').disabled]; })()`);
  await g.ready(); check(early.join() === 'true,true,false' && !await g.ev(`[...document.querySelectorAll('.crop-menu button')].some(b => b.disabled)`), `Apply waits for the page's margins (${early})`); await g.press('Cancel'); await sleep(300);
  await g.fingers(3); await g.ready(); await g.ev('history.back()'); await sleep(500); check(!await g.ev(`!!${IN}`) && await g.ev(`!!document.querySelector('.dir-part-reader')`), 'Back with no menu open leaves Crop, and the reader stays'); await g.done();

  // Half a turn on, the next page's top lies over this one's: each at its own shape, and the pen with it.
  g = await read(834, 1194, true);
  for (const [say, set, two] of [['this page shallow', cuts({ 1: [0.05, 0.05, 0.9, 0.3] }), [0, 0, 1, 1]], ['the next page shallow', cuts({ 2: [0.05, 0.3, 0.9, 0.2] }), [0.05, 0.3, 0.9, 0.2]], ['the next page shallow and turned', cuts({ 2: [0.05, 0.3, 0.9, 0.2, 12] }), [0.05, 0.3, 0.9, 0.2, 12]], ['this page shallow, the next one turned', cuts({ 1: [0.05, 0.05, 0.9, 0.3], 2: [0.1, 0.1, 0.8, 0.8, -20] }), [0.1, 0.1, 0.8, 0.8, -20]]]) {
    await g.set(set); await g.turn('on'); const r = await g.sheet(), a = [0.3, 0.05], b = [0.3 + 60 / r[2], 0.05 + 60 / r[3]]; m = await g.write(a, b); await g.shot(`half-${say.replace(/ /g, '-')}`);
    const k = (two[2] * 612) / r[2], s = await g.sheet(), deg = two[4] ?? 0, c = [two[2] * 306, two[3] * 396];
    // Worked out here on its own: turned about the middle of the next page's cut, not of the half it lies in.
    const want = (x, y) => { const [dx, dy] = spun(x * two[2] * 612 - c[0], y * s[3] * ((two[2] * 612) / s[2]) - c[1], -deg); return [two[0] * 612 + c[0] + dx, two[1] * 792 + c[1] + dy]; }, along = spun(60 * k, 60 * k, -deg);
    check(m.p === 2 && near([m.pts.at(-2) - m.pts[0], m.pts.at(-1) - m.pts[1]], along, 3.5), `half a turn on, ${say}: a line keeps its shape (${R([m.pts.at(-2) - m.pts[0], m.pts.at(-1) - m.pts[1]])}, meant ${R(along)}; page ${m.p})`);
    check(near(m.pts.slice(0, 2), want(...a), 2.5), `half a turn on, ${say}: and its place (${R(m.pts.slice(0, 2))}, meant ${R(want(...a))})`);
  }
  // Under a next page that is too shallow for its half there is nothing: no mark begins there.
  await g.set(cuts({ 2: [0.05, 0.3, 0.9, 0.2] })); await g.turn('on');
  const HALF = `[...document.querySelectorAll('[aria-live]')].some(e => /with the top of the next page/.test(e.textContent))`, before = (await g.marks()).length; await g.fingers(2); await sleep(700); await g.slide([await g.spot(0.3, 0.38)], [await g.spot(0.6, 0.42)]); await sleep(300);
  const extra = (await g.marks()).slice(before); check(extra.every(q => q.pts.every((v, i) => (i % 2 ? v >= 0.3 * 792 - 0.2 && v <= 0.5 * 792 + 0.2 : v > 30 && v < 582))), `half a turn on: a line on the empty room is never kept out of sight (${extra.length} kept)`);
  const right = await g.ev(HALF); await g.slide([await g.spot(0.7, 0.4)], [await g.spot(0.3, 0.41)]); await sleep(600); check(right && await g.ev(HALF), `half a turn on: a line on that empty room, to the right or to the left, turns no page (${right}, ${await g.ev(HALF)})`); await g.go('Done');
  // A mark made larger on a next page cut to its last rows stays on the paper.
  await g.set(cuts({ 2: [0.05, 0.7, 0.9, 0.25] })); await g.turn('on'); await g.write([0.45, 0.06], [0.5, 0.2]); await g.fingers(2); await g.go('Select');
  const c = await g.spot(0.475, 0.13); await g.touch('touchStart', [c]); await g.touch('touchEnd', []); await sleep(400); await g.slide([[c[0] - 15, c[1] - 15], [c[0] + 15, c[1] + 15]], [[c[0] - 150, c[1] - 150], [c[0] + 150, c[1] + 150]]); await sleep(500);
  const grown = (await g.marks()).filter(q => q.p === 2).sort((a, b) => b.pts.at(-1) - a.pts.at(-1))[0]; check(grown.pts.at(-1) - grown.pts[1] > 150 && grown.pts.at(-1) <= 0.95 * 792 + 0.2, `half a turn on: two fingers make a mark larger, and never past what the page shows (${R(grown.pts.slice(0, 2))} to ${R(grown.pts.slice(-2))})`);
  await g.go('Done'); await g.set(cuts({ 1: [0, 0, 1, 1, 30] })); const kept = (await g.marks()).length; await g.fingers(2); await sleep(700); await g.slide([await g.spot(0.97, 0.03)], [await g.spot(0.6, 0.04)]); await sleep(600);
  check((await g.marks()).length === kept && !await g.ev(HALF) && / page 1 of /.test(await g.ev(PAGE)), 'a line from a corner that a turned page leaves empty writes nothing and turns no page'); await g.go('Done');
  await g.done();

  // Side by side: Crop on the page at the right, then Done, leaves the two that were there.
  g = await read(1194, 834); await g.set({ crop: null, two: true, pc: [] }); const pair = await g.ev(PAGE);
  await g.fingers(3); await g.ready(); await g.press('Next page'); await g.ready(); await g.press('Done'); await sleep(900);
  check(await g.ev(PAGE) === pair, `side by side, Done on the right-hand page keeps the two on screen (${pair}; ${await g.ev(PAGE)})`); await g.done();
}

/** In the reader, on a page that is cut and turned: the print, the ink and every touch agree on where the music is. `two`: two pages side by side. `half`: a half turn, or where its line is dragged to. */
async function straight(w, h, place, { two = false, half = false } = {}) {
  const g = await open(w, h, '', `for (const [k, v] of Object.entries(${JSON.stringify({ 'hub.partReader.hinted': '1', 'hub.partReader.markTip': '1', 'hub.partReader.settings': '{"autoHide":false}', ...(half ? { 'hub.partReader.half': '1' } : {}) })})) localStorage.setItem(k, v);`);
  const B = n => `[...document.querySelectorAll('.dir-part-reader button, .dir-app button')].filter(b => b.offsetWidth && !b.closest('[inert]')).find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`;
  const go = async n => { await g.until(B(n)); await g.ev(`${B(n)}.click()`); await sleep(350); };
  await g.until(B('Open all my music'), 40_000); await go('Open all my music');
  await g.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100 && !!document.querySelector('.dir-part-reader-arrow')`, 30_000); await sleep(700); await g.ev(PAST_FRONT); await sleep(300);
  const docs = async end => Object.entries(JSON.parse(await g.ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`))).filter(([k]) => k.startsWith('markings/') && k.endsWith(end)).flatMap(([, d]) => Object.entries(d));
  const marks = async () => (await docs('/pages')).flatMap(([p, d]) => Object.entries(d.strokes ?? {}).filter(([, s]) => s && !s.x).map(([id, s]) => ({ id, p: parseInt(p, 10), ...s, pts: decodePts(s.pts) }))).sort((a, b) => a.t - b.t);
  const fingers = async n => { const x = w * (two ? 0.3 : 0.5), y = h * 0.45, all = [[x - 50, y], [x + 50, y], [x, y - 70]].slice(0, n); for (let i = 1; i <= n; i++) await g.touch('touchStart', all.slice(0, i)); await sleep(40); await g.touch('touchEnd', []); await sleep(600); };
  const W = 612, H = 792;
  await fingers(3); await g.until(`document.querySelector('.crop-mode')`); await g.ready(); let f = await g.frame();
  await g.slide([at(f, 0.35, 0.4), at(f, 0.65, 0.5)], [at(f, 0.32, 0.38), at(f, 0.68, 0.5)]);
  await g.ev(`(() => { const e = document.querySelector('.crop-turn input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${place}); e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await g.pick('Apply to all pages');
  if (!two && !half && w > 400) { // the next page lies another way, and shows its upper left alone, for what is pasted there
    await g.tap('.crop-next'); await g.ready(); for (let i = 0; i < 5; i++) await g.press('Larger'); f = await g.frame(); await g.slide([at(f, 0.1, 0.1)], [at(f, 0.9, 0.9)]); await g.ev(`(() => { const e = document.querySelector('.crop-turn input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${place + 16}); e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await g.tap('.crop-arrow'); await g.ready();
  }
  await g.press('Done'); await sleep(1000);
  if (two) { await go('More'); await go('Settings'); await go('Display'); await go('Landscape double page'); await g.key('Escape'); await sleep(1200); }
  if (half) { await g.ev(`document.querySelector('.dir-part-reader-arrow[data-to="on"]').click()`); await sleep(900); }
  const line = half === true ? 0.5 : half;
  if (half && line !== 0.5) { // its dot, dragged
    const [x, y, top, tall] = await g.ev(`(() => { const d = document.querySelector('.dir-part-reader-split-dot').getBoundingClientRect(), r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [d.left + d.width / 2, d.top + d.height / 2, r.top, r.height]; })()`);
    await g.slide([[x, y]], [[x, top + tall * line]]); await sleep(900);
  }
  const c = (await docs('/parts')).map(([, d]) => d.prefs?.turn?.length && { ...(d.prefs.pc.find(q => q.p) ?? d.prefs.crop ?? { x: 0, y: 0, w: 1, h: 1 }), r: d.prefs.turn[0].r }).find(Boolean), name = `turned ${c?.r} degrees, ${w} by ${h}${two ? ', two pages' : half ? `, half a turn on${line === 0.5 ? '' : `, its line at ${line}`}` : ''}`;
  check(!!c, `${name}: the turn is kept`);
  const size = { width: c.w * W, height: c.h * H }, laid = { size, ox: c.x * W, oy: c.y * H, r: c.r, paper: { width: W, height: H } };
  // The parts of the view: this page, and the next beside it or over its top half.
  const parts = two ? [{ ...laid, x0: 0, x1: 0.5, y0: 0, y1: 1 }, { ...laid, x0: 0.5, x1: 1, y0: 0, y1: 1 }] : half ? [{ ...laid, y0: 0, y1: line }, { ...laid, y0: line, y1: 1 }] : [{ ...laid, y0: 0, y1: 1 }];
  const sheet = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  let S = await sheet(), px = 1; const on = q => [S[0] + q[0] * S[2], S[1] + q[1] * S[3]], back = ([x, y]) => [(x - S[0]) / S[2], (y - S[1]) / S[3]], look = async () => { S = await sheet(); px = (S[2] * ((parts[0].x1 ?? 1) - (parts[0].x0 ?? 0))) / size.width; };
  /** Is there something dark within `d` pixels of a place on the screen, on the page's own picture or (`ink`) on what is written? */
  const dark = (q, d, ink) => g.ev(`[...document.querySelectorAll('.dir-part-reader-page canvas')].filter(c => c.width && c.classList.contains('dir-part-reader-ink') === ${!!ink}).some(c => { const r = c.getBoundingClientRect(), k = c.width / r.width, x = (${q[0]} - r.left) * k, y = (${q[1]} - r.top) * k, e = ${d} * k; if (x < e || y < e || x > c.width - e || y > c.height - e) return false; const a = c.getContext('2d').getImageData(x - e, y - e, 2 * e + 1, 2 * e + 1).data; for (let i = 0; i < a.length; i += 4) if (${ink ? 'a[i + 3] > 90' : 'a[i] < 130 && a[i + 3] > 200'}) return true; return false; })`);
  // The staff lines of the sample part (drawn by fixturePartPdf.ts): found on the page, then looked for where the sums say they are.
  for (const [n, part] of parts.entries()) {
    const lines = []; for (let y = 20; y < H - 20; y += 1) for (const x of [150, 306, 460]) { const v = viewAt(part, x, y); if (v[1] > part.y0 + 0.03 && v[1] < part.y1 - 0.03 && v[0] > (part.x0 ?? 0) + 0.03 && v[0] < (part.x1 ?? 1) - 0.03) lines.push([x, y, v]); }
    const hit = new Map(); for (const [x, y, v] of lines) if (await dark(on(v), 0.6)) hit.set(x, [...(hit.get(x) ?? []), y]);
    // A turned page shows other rows at each side: only the rows that the middle shows too are compared with it.
    const mid = lines.filter(l => l[0] === 306).map(l => l[1]), [a, m, z] = [150, 306, 460].map(x => (hit.get(x) ?? []).filter(y => y >= mid[0] && y <= mid.at(-1))), same = l => l.filter(y => m.some(q => Math.abs(q - y) <= 1.5)).length;
    check(m.length > 4 && same(a) >= a.length * 0.9 && same(z) >= z.length * 0.9 && a.length + z.length > 8, `${name}: the print of page ${n + 1} in view lies where the sums say, level from end to end (${a.length}, ${m.length}, ${z.length} places; ${same(a)} and ${same(z)} level)`);
  }
  await g.shot(`straight-${w}x${h}-${c.r}${two ? '-two' : half ? '-half' : ''}`);
  // ── Written with a finger ──
  await fingers(2); await g.until(B('Done')); await sleep(800); await look();
  const spots = two ? [[[0.1, 0.3], [0.3, 0.45]], [[0.62, 0.3], [0.85, 0.45]]] : half ? [[[0.3, line * 0.3], [0.6, line * 0.6]], [[0.3, line + 0.1], [0.6, line + 0.22]]] : [[[0.3, 0.3], [0.6, 0.45]]];
  for (const [i, [a, b]] of spots.entries()) {
    const n = (await marks()).length; await g.slide([on(a)], [on(b)]); await sleep(300); const all = await marks(), m = all.at(-1), to = [pointAt(parts[i], ...a), pointAt(parts[i], ...b)];
    check(all.length === n + 1 && near(m.pts.slice(0, 2), to[0], 1) && near(m.pts.slice(-2), to[1], 2.5), `${name}: a line is kept where the finger was on page ${m?.p} (${R(m?.pts.slice(0, 2) ?? [])}, meant ${R(to[0])}; ${R(m?.pts.slice(-2) ?? [])}, meant ${R(to[1])})`);
    check(await dark(on([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), 2, true) && await dark(on([a[0] * 0.8 + b[0] * 0.2, a[1] * 0.8 + b[1] * 0.2]), 2, true), `${name}: and drawn under it`);
  }
  // Past a corner of the paper, and past the edge of what shows: held, never squashed and never lost.
  if (!two && !half) {
    await g.slide([on([0.5, 0.5])], [on([1.2, -0.2])]); await sleep(300); const m = (await marks()).at(-1), end = m.pts.slice(-2), v = viewAt(parts[0], ...end);
    check(near(end, heldPt(parts[0], ...pointAt(parts[0], 1.2, -0.2)), 14) && v[0] < 1.01 && v[1] > -0.01 && end[0] <= W + 0.2 && end[1] >= 0, `${name}: a line drawn off the page stops at its edge (${R(end)})`);
    await go('Undo');
  }
  // ── Held and moved, with one finger and with two ──
  const HELD = `document.querySelector('.dir-part-reader-held')`, heldAt = () => g.ev(`(() => { const r = ${HELD}?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const centre = m => { const xs = m.pts.filter((_, i) => !(i % 2)), ys = m.pts.filter((_, i) => i % 2); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
  const dab = async q => { await g.touch('touchStart', [q]); await g.touch('touchEnd', []); await sleep(300); };
  const last = spots.length - 1, [a, b] = spots[last], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], part = parts[last];
  await go('Select'); await dab(on(mid));
  let m = (await marks()).at(-1); check(!!await heldAt() && near(await heldAt(), on(viewAt(part, ...centre(m))), 2), `${name}: a tap takes the line, and its frame is round it`);
  check(await g.ev(`getComputedStyle(${HELD}).transform`).then(t => near(t.match(/[-\d.e]+/g).map(Number).slice(0, 2), spun(1, 0, c.r), 0.001)), `${name}: the frame is turned with the page`);
  const q = await heldAt(); await g.slide([q], [[q[0] + 30, q[1] + 24]]); await sleep(300); let now = (await marks()).find(x => x.id === m.id), by = spun(30 / px, 24 / px, -c.r);
  check(near([now.pts[0] - m.pts[0], now.pts[1] - m.pts[1]], by, 1) && near(await heldAt(), [q[0] + 30, q[1] + 24], 2.5), `${name}: dragged, it goes the way the finger goes (${R([now.pts[0] - m.pts[0], now.pts[1] - m.pts[1]])}, meant ${R(by)})`);
  const e = await heldAt(), A = [[e[0] - 25, e[1]], [e[0] + 25, e[1]]], Z = [[e[0] - 15, e[1] + 20], [e[0] + 35, e[1] + 20]]; await g.slide(A, Z); await sleep(400);
  const twice = (await marks()).find(x => x.id === m.id); by = spun(10 / px, 20 / px, -c.r);
  check(near([twice.pts[0] - now.pts[0], twice.pts[1] - now.pts[1]], by, 1.5), `${name}: and with two fingers (${R([twice.pts[0] - now.pts[0], twice.pts[1] - now.pts[1]])}, meant ${R(by)})`);
  await g.shot(`straight-${w}x${h}-${c.r}${two ? '-two' : half ? '-half' : ''}-held`);
  const hq = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-handle')?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  if (hq) { const o = await heldAt(), out = [o[0] + (hq[0] - o[0]) * 1.3, o[1] + (hq[1] - o[1]) * 1.3]; await g.slide([hq], [out]); await sleep(300); const big = (await marks()).find(x => x.id === m.id), len = s => Math.hypot(s.pts.at(-2) - s.pts[0], s.pts.at(-1) - s.pts[1]);
    check(Math.abs(len(big) / len(twice) - 1.3) < 0.04 && near(centre(big), centre(twice), 1), `${name}: its handle sizes it about its middle (${R([len(big) / len(twice)])})`); }
  // ── Words, a stamp and Paste ──
  await go('Text'); const tq = spots[last][0].map((v, i) => v + [0, 0.12][i]), BOX = `document.querySelector('.dir-part-reader-typing textarea')`; await dab(on(tq)); await g.until(BOX); await g.send('Input.insertText', { text: 'solo' }); await sleep(100);
  await g.shot(`straight-${w}x${h}-${c.r}${two ? '-two' : half ? '-half' : ''}-words`);
  const typed = await g.ev(`(() => { const r = ${BOX}.parentElement.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await g.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 4 }); await sleep(500);
  const words = (await marks()).at(-1); check(words.tool === 'tx' && near(words.pts, pointAt(part, ...tq), 1), `${name}: words are kept where the page was touched (${R(words.pts)}, meant ${R(pointAt(part, ...tq))})`);
  check(await dark(typed, 7, true), `${name}: and are drawn where they were typed`);
  // ── A box and a snippet dragged level along the music hold what was dragged round, whichever way the hand goes ──
  if (!half && w > 400) {
    const keys = async (k, code) => { for (const type of ['rawKeyDown', 'keyUp']) await g.send('Input.dispatchKeyEvent', { type, key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: 4 }); await sleep(400); };
    await look(); const top = viewAt(part, 306, 110)[1], L = (part.x0 ?? 0) + 0.25 * (two ? 0.5 : 1), Rr = (part.x0 ?? 0) + 0.75 * (two ? 0.5 : 1), box = [[L, top], [Rr, top + 0.06]], wide = [(Rr - L) * S[2] / px, 0.06 * S[3] / px], mid2 = pointAt(part, (L + Rr) / 2, top + 0.03);
    const along = m => { const u = []; for (let i = 0; i < m.pts.length; i += 2) u.push(spun(m.pts[i], m.pts[i + 1], c.r)); const xs = u.map(q => q[0]), ys = u.map(q => q[1]); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
    await go('Shapes'); await sleep(400); await go('Box'); await go('Shapes'); await sleep(300);
    for (const [say, p, q] of [['left to right', box[0], box[1]], ['right to left', [Rr, top], [L, top + 0.06]]]) {
      await g.slide([on(p)], [on(q)]); await sleep(300); const m = (await marks()).at(-1);
      check(m.k === 1 && near(along(m), wide, 1.5) && near(centre(m), mid2, 1.5), `${name}: a box dragged ${say} holds what was dragged round (${R(along(m))}, meant ${R(wide)})`);
      check(await dark(on([(L + Rr) / 2, top]), 2, true) && await dark(on([L, top + 0.03]), 2, true), `${name}: and is drawn level`); await go('Undo');
    }
    await go('Shapes'); await sleep(300); await go('Crescendo'); await go('Shapes'); await sleep(300); await g.slide([on([L, top])], [on([Rr, top + 0.3])]); await sleep(300);
    const pin = (await marks()).at(-1), [u, v, t] = [0, 2, 4].map(i => spun(pin.pts[i], pin.pts[i + 1], c.r)); await go('Undo');
    check(near([v[1] - u[1]], [t[1] - v[1]], 0.3) && near([u[0]], [t[0]], 0.3) && v[1] - u[1] > 20, `${name}: a hairpin opens both ways alike (${R([v[1] - u[1], t[1] - v[1]])})`);
    await go('Snippet'); await g.slide([on([Rr, top])], [on([L, top + 0.06])]); await g.until(`document.querySelector('.dir-part-reader').innerText.includes('Snippet copied')`, 8000); await keys('v', 86); await sleep(900);
    const im = (await marks()).at(-1), flat = along(im);
    check(im.tool === 'im' && Math.abs(im.r + c.r) < 0.11 && near(flat, wide, 1.5), `${name}: a snippet is level and as large as the box round it (${R(flat)}, meant ${R(wide)}; turned ${im.r})`);
    await g.shot(`straight-${w}x${h}-${c.r}${two ? '-two' : ''}-snippet`);
    if (!two) { // Onto a page that lies another way, by the keys: turned where it is, and no smaller.
      await keys('c', 67); await g.ev(`document.querySelector('.dir-part-reader-arrow[data-to="on"]').click()`); await sleep(1200); await keys('v', 86); await sleep(900);
      const to = (await docs('/parts')).flatMap(([, d]) => d.prefs?.turn ?? []).find(q => q.p === im.p + 1)?.r, got = (await marks()).at(-1);
      check(to && to !== c.r && got.id !== im.id && got.p === im.p + 1 && near(centre(got), centre(im), 0.3) && Math.abs(got.r + to) < 0.11 && await g.ev(`(() => { const q = ${HELD}.getBoundingClientRect(), r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return q.right > r.right + 5 || q.top < r.top - 5; })()`) && near([Math.hypot(got.pts[2] - got.pts[0], got.pts[3] - got.pts[1])], [Math.hypot(im.pts[2] - im.pts[0], im.pts[3] - im.pts[1])], 0.3),
        `${name}: pasted by the keys on a page turned ${to}, it is turned where it is, partly out of view, as large as it was (${R(centre(got))}, from ${R(centre(im))}; turned ${got.r})`);
    }
  }
  await g.done();
}

const jobs = { views, sizes: () => Promise.all([[834, 1194], [1194, 834], [744, 1133], [375, 812], [320, 568], [812, 375]].map(([w, h]) => sizes(w, h))), pages, menu, one, keys, turn: async () => { for (const s of [[834, 1194], [375, 812], [812, 375]]) await turn(...s); }, reader: async () => { for (const s of [[834, 1194], [375, 812]]) await reader(...s); },
  straight: async () => { for (const s of [[834, 1194, 14], [834, 1194, -32], [1194, 834, 14, { two: true }], [834, 1194, 14, { half: true }], [834, 1194, -32, { half: 0.35 }], [375, 812, 41]]) await straight(...s).catch(e => check(false, `straight ${s.slice(0, 3)}: ${e.stack}`)); } };
try {
  if (server) for (let i = 0; i < 300 && !(await fetch(base).then(r => r.ok, () => false)); i++) await sleep(200);
  for (const [name, job] of Object.entries(jobs)) if (!arg('--only') || arg('--only') === name) await job().catch(e => check(false, `${name}: ${e.stack}`));
  check(!errors.length, `nothing went wrong on the page ${errors.join('\n')}`);
} finally {
  p.kill('SIGKILL'); if (server) process.kill(-server.pid); await sleep(200);
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} failed` : '\nall pass');
process.exit(failed ? 1 : 0);
