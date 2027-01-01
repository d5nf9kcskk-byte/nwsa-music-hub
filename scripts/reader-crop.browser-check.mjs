#!/usr/bin/env node
/**
 * The crop screen (#reader-crop) in a real Chrome with touches, on its harness. By hand, about a minute.
 *
 *   node scripts/reader-crop.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--only sizes|pages|menu|keys]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

async function open(w, h, query = '') {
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
  await send('Page.navigate', { url: `${base}/scripts/reader-crop-harness.html${query}` });
  await until(`document.querySelector('.crop-mode')`, 40_000); await ready(); await sleep(450);
  return { send, ev, until, touch, tap, slide, press, pick, mid, key, shot, ready, frame, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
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
  // The first few pixels only say that it is a move, so a little is lost.
  check(near([now.l, now.t, now.w, now.h], [f.l, f.t, f.w, f.h], 0.5) && near(under(now, m(b)), under(f, m(a)), 0.025) && Math.abs(f.cut[2] / now.cut[2] / (far(b) / far(a)) - 1) < 0.12,
    `${name}: two fingers size the music and move it, what was between them is still between them, and the frame stays still (${R(now.cut)})`);
  await g.slide([at(f, 0.5, 0.5)], [at(f, 0.55, 0.62)]);
  const one = await g.frame();
  check(near([one.cut[2], one.cut[3]], [now.cut[2], now.cut[3]]) && near(under(one, at(f, 0.55, 0.62)), under(now, at(f, 0.5, 0.5)), 0.02), `${name}: one finger moves it`);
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
  await g.slide([at(f, 0.3, 0.3), at(f, 0.7, 0.7)], [at(f, 0.2, 0.2), at(f, 0.8, 0.8)]);
  const seven = (await g.frame()).cut;
  await g.tap('.crop-next'); await g.ready();
  check(near((await g.frame()).cut, EVERY) && (await says(g)).startsWith('Page 7'), 'the next page has the crop it had');
  await g.ev(`document.querySelector('.dir-part-reader-scrub-row [data-n="3"]').scrollIntoView()`); await g.tap('.dir-part-reader-scrub-row [data-n="3"]'); await g.ready();
  check((await says(g)).startsWith('Page 2 ') && near((await g.frame()).cut, [0.08, 0.03, 0.84, 0.9]), 'the page strip goes to a page; one with its margins trimmed begins as the reader shows it');
  await g.shot('trimmed');
  await g.tap('.crop-arrow'); await g.ready(); await g.tap('.crop-arrow'); await g.ready();
  check(await says(g) === 'Page 1 of 1 | This page cannot be cropped.' && await g.ev(`document.querySelector('.crop-more').disabled && [...document.querySelectorAll('.crop-foot button')].every(b => b.disabled)`), 'a page that can have no crop says so');
  f = await g.frame(); await g.slide([at(f, 0.3, 0.3), at(f, 0.7, 0.7)], [at(f, 0.1, 0.1), at(f, 0.9, 0.9)]);
  check(near((await g.frame()).cut, [0, 0, 1, 1]), '...and two fingers do nothing to it');
  for (let i = 0; i < 6; i++) { await g.tap('.crop-next'); await g.ready(); }
  check(near((await g.frame()).cut, seven), 'a page left and come back to has what was done to it');
  for (let i = 0; i < 5; i++) { await g.tap('.crop-next'); await g.ready(); }
  f = await g.frame(); check(near([f.w / f.h], [792 / 612], 0.01) && await g.ev(`document.querySelector('.crop-next').disabled`), 'a page of another shape has a frame of its own; the last page is the last');
  await g.press('Done');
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
  const held = (await g.frame()).cut; await g.touch('touchStart', [at(f, 0.52, 0.52), at(f, 0.8, 0.8)]); await sleep(40);
  const two = (await g.frame()).cut; await g.touch('touchEnd', [at(f, 0.52, 0.52)]); await sleep(40);
  check(near(held, two) && near(two, (await g.frame()).cut), 'a finger that joins or leaves moves nothing');
  await g.touch('touchEnd', []); await g.done();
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
  check(await g.ev(`!document.querySelector('.crop-menu') && !!document.querySelector('.crop-mode') && document.activeElement.className === 'crop-more'`), 'Escape shuts the menu alone, and goes back to its button');
  await g.press('More'); await sleep(200); const beside = at(f, 0.2, 0.9); await g.touch('touchStart', [beside]); await g.touch('touchEnd', []); await sleep(80);
  check(await g.ev(`!document.querySelector('.crop-menu')`), 'so does a touch beside it');
  await g.press('Done');
  let [c] = await g.ev('window.t.saved');
  check(c.path === 'B' && c.pages.map(x => x[0]).join() === '1,3,5' && near(box(c.pages[0][1]), mine) && c.pages[1][1] === null && near(box(c.pages[2][1]), mine), 'only the even pages are handed over, and the one that was reset');
  await g.ev(`document.querySelector('button').click()`); await g.ready();
  await g.pick('Apply to all pages'); await g.press('Done'); [c] = await g.ev('window.t.saved');
  check(c.pages.length === 6 && c.pages.every(([, b]) => near(box(b), EVERY)), 'all pages are this part\'s six, and no other part\'s');
  await g.ev(`document.querySelector('button').click()`); await g.ready();
  await g.pick('Reset all pages'); check(near((await g.frame()).cut, [0, 0, 1, 1]), 'Reset all pages shows all of this one'); await g.press('Done'); [c] = await g.ev('window.t.saved');
  check(c.pages.length === 6 && c.pages.every(([, b]) => b === null), '...and takes the crop off every page of the part');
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

const jobs = { sizes: () => Promise.all([[834, 1194], [1194, 834], [744, 1133], [375, 812], [320, 568], [812, 375]].map(([w, h]) => sizes(w, h))), pages, menu, keys };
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
