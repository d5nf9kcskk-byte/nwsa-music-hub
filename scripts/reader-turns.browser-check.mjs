#!/usr/bin/env node
/**
 * The reader's page turns (#reader-half-split, #reader-scroll-first) in a real Chrome, by touch and by keys, on the
 * small page in scripts/reader-turns-page (the reader's own files on drawn pages). By hand, about a minute.
 *
 *   node scripts/reader-turns.browser-check.mjs [--size 834x1194] [--shots <folder>]
 *   node scripts/reader-turns.browser-check.mjs --serve [port]     the small page alone, for the iPad Simulator
 *
 * The reader itself has its own: reader-turns-reader.browser-check.mjs.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const root = new URL('..', import.meta.url).pathname, shots = arg('--shots'), serve = process.argv.includes('--serve');
const port = Number(serve && arg('--serve')) || 6300 + Math.floor(Math.random() * 500), sleep = ms => new Promise(r => setTimeout(r, ms));
const cache = mkdtempSync(join(tmpdir(), 'turns-vite-'));
const server = await createServer({ configFile: false, root, cacheDir: cache, logLevel: 'error', optimizeDeps: { entries: ['scripts/reader-turns-page/index.html'], include: ['react', 'react-dom/client', 'react/jsx-dev-runtime'] }, server: { port, strictPort: true } });
await server.listen();
const base = `http://localhost:${port}/scripts/reader-turns-page/index.html`;
if (serve) { console.log(base); await new Promise(() => {}); }

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const dir = mkdtempSync(join(tmpdir(), 'turns-'));
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function open(w, h, query = '', less = false) {
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: less ? 'reduce' : 'no-preference' }] });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await send('Page.navigate', { url: `${base}?${query}` });
  for (let t = 0; t < 15_000 && !await ev('!!window.turns').catch(() => false); t += 100) await sleep(100);
  await sleep(150);
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  const key = async k => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k }); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${w}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  return { ev, touch, mouse, key, shot, state: () => ev('({ ...window.turns.now, splits: window.turns.splits, mark: window.turns.mark })'), done: () => raw('Target.closeTarget', { targetId }) };
}
/** What is on the page's own canvas: the same as page `n` drawn whole? Asked with the dot left out, since it is not on it. */
/** A hash of a band of the page's canvas, in shares of its height. */
const BAND = (a, b) => `(() => { const c = document.querySelector('.dir-part-reader-page canvas'), y = Math.round(c.height * ${a}), h = Math.round(c.height * ${b}) - y, d = c.getContext('2d').getImageData(0, y, c.width, h).data; let s = 0; for (let i = 0; i < d.length; i += 4) s = (s * 31 + d[i]) | 0; return s; })()`;

async function run(w, h) {
  const name = `${w} by ${h}`;
  // ── The half-page turn's line. ──
  {
    const g = await open(w, h, 'half=1'), DOT = `document.querySelector('.dir-part-reader-split-dot')`, LINE = `document.querySelector('.dir-part-reader-split')`;
    if (await g.ev(`document.querySelector('.area').scrollHeight > innerHeight + 1`)) check(true, `${name}: a page taller than the screen has no half turns`);
    else {
      const one = await g.ev(BAND(0.55, 1));
      const box = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), d = ${DOT}?.getBoundingClientRect(); return { top: r.top, h: r.height, x: d ? d.left + d.width / 2 : 0, y: d ? d.top + d.height / 2 : 0 }; })()`);
      await g.key('ArrowRight'); await g.ev('new Promise(requestAnimationFrame)');
      let b = await box();
      check((await g.state()).half && (b = await box()).y > 0, `${name}: a half turn has its line`);
      check(await g.ev(BAND(0.55, 1)) === one, `${name}: the rest of the page stays as it was`);
      await sleep(600); b = await box();
      check(Math.abs(b.y - b.top - b.h / 2) < 2, `${name}: the line starts in the middle`);
      const drag = async (to, steps = 8, ms = 16) => { const a = await box(); await g.touch('touchStart', [[a.x, a.y]]); for (let i = 1; i <= steps; i++) { await g.touch('touchMove', [[a.x, a.y + ((to - a.y) * i) / steps]]); if (ms) await sleep(ms); } if (ms) await sleep(60); };
      await drag(b.top + b.h * 0.3);
      check(await g.ev(`/Half turn here/.test(${LINE}.textContent)`), `${name}: it says what it does as it moves`);
      await g.shot('split-drag'); await g.touch('touchEnd', []); await sleep(100);
      let s = await g.state();
      check(s.half && s.page === 1 && s.splits.length === 1 && s.splits[0].p === 1 && Math.abs(s.splits[0].y - 0.3) < 0.01, `${name}: dragged up, it is kept for this page (${JSON.stringify(s.splits)})`);
      await g.shot('split-ask');
      // Every page.
      const btn = await g.ev(`(() => { const r = ${LINE}.querySelector('button').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height, r.left, r.right]; })()`);
      check(btn[2] >= 44 && btn[3] >= 0 && btn[4] <= w, `${name}: "On every page" is a finger tall and on the screen`);
      await g.touch('touchStart', [[btn[0], btn[1]]]); await g.touch('touchEnd', []); await sleep(100);
      s = await g.state(); check(s.splits.length === 1 && s.splits[0].p === 0, `${name}: then for every page (${JSON.stringify(s.splits)})`);
      await g.key('ArrowRight'); await g.ev('new Promise(requestAnimationFrame)'); b = await box();
      check((await g.state()).page === 2, `${name}: the next turn is the whole page`);
      await sleep(600); await g.key('ArrowRight'); await sleep(600); b = await box();
      check((await g.state()).half && Math.abs(b.y - b.top - b.h * 0.3) < 2, `${name}: page 2 is cut there too`);
      // A touch that does not drag changes nothing; a drag that the device takes away puts the line back.
      await g.touch('touchStart', [[b.x, b.y]]); await g.touch('touchEnd', []); await drag(b.top + b.h * 0.6); await g.touch('touchCancel', []); await sleep(100);
      s = await g.state(); const c = await box();
      check(s.splits.length === 1 && s.half && s.page === 2 && Math.abs(c.y - b.y) < 2, `${name}: a tap on the dot, or a drag taken away, changes nothing`);
      // Flicked faster than the page can hear it: it is where the finger lifted.
      await drag(b.top + b.h * 0.5, 8, 0); await g.touch('touchEnd', []); await sleep(100); s = await g.state();
      check(Math.abs(s.splits.find(x => x.p === 2)?.y - 0.5) < 0.01, `${name}: flicked, the line is where the finger lifted`);
      // And where the lift is the only word of it: a mouse let go 20% lower, with no move before.
      { const a = await box(), m = (type, y) => g.mouse(type, a.x, y); await m('mousePressed', a.y); await m('mouseMoved', a.y + 30); await m('mouseReleased', a.y + b.h * 0.2); await sleep(100); s = await g.state(); check(Math.abs(s.splits.find(x => x.p === 2)?.y - 0.7) < 0.01, `${name}: the lift is a move first`); }
      await drag(b.top + b.h * 0.3); await g.touch('touchEnd', []); await sleep(100);
      // Keys, then off at the bottom.
      await g.ev(`${DOT}.focus()`); await g.key('ArrowDown'); await g.key('ArrowDown'); await sleep(100); s = await g.state();
      check(s.page === 2 && s.half && Math.abs(s.splits.find(x => x.p === 2)?.y - 0.34) < 0.01, `${name}: the keys move it, and turn nothing`);
      await g.key('PageDown'); await sleep(600); check((await g.state()).page === 3, `${name}: with the dot in hand a pedal still turns`);
      await g.key('ArrowRight'); await sleep(600); b = await box(); await drag(b.top + b.h * 0.99); await g.shot('split-off');
      check(await g.ev(`/No half turn on this page/.test(${LINE}.textContent)`), `${name}: at the bottom it says it is off`);
      await g.touch('touchEnd', []); await sleep(200); s = await g.state();
      check(!s.half && s.page === 3 && s.splits.some(x => x.p === 3 && x.y === 1), `${name}: and page 3 has no half turn`);
      await g.key('ArrowRight'); await sleep(600); s = await g.state(); check(s.page === 4 && !s.half, `${name}: it turns whole`);
    }
    await g.done();
  }
  // ── Scroll first, then turn: half a screen more, and a screen and a half. ──
  for (const tall of [1.5, 2.5]) {
    const g = await open(w, h, `tall=${tall}`), A = `document.querySelector('.area')`, room = await g.ev(`${A}.scrollHeight - ${A}.clientHeight`);
    check(room > 1, `${name}, ${tall} screens: it scrolls`);
    {
      const r = await g.ev(`(async () => { const was = innerHeight, t0 = performance.now(); turns.step(1); const seen = []; let y = -1; for (;;) { await new Promise(requestAnimationFrame); seen.push(${A}.scrollTop); if (${A}.scrollTop === y && performance.now() - t0 > 250) break; y = ${A}.scrollTop; } const m = document.querySelector('.dir-part-reader-scrollmark')?.getBoundingClientRect(); return { ms: performance.now() - t0, n: new Set(seen).size, top: y, mark: m ? m.top + m.height / 2 + y : null, was, page: turns.now.page }; })()`);
      check(r.page === 1 && r.top === Math.min(room, Math.round(h * 0.85)) && r.n > 5 && r.ms < 420, `${name}, ${tall} screens: the first press scrolls, in ${Math.round(r.ms)} ms`);
      check(r.mark !== null && Math.abs(r.mark - r.was) < 2, `${name}, ${tall} screens: the red mark is where the screen ended`);
      await g.shot(`scrolled-${tall}`);
      const need = Math.ceil(Math.max(0, room - r.top) / Math.round(h * 0.85)) + 1;
      for (let i = 0; i < need; i++) { await g.key('PageDown'); await sleep(50); }
      check((await g.state()).page === 2 && await g.ev(`${A}.scrollTop`) === 0 && (await g.state()).mark === null, `${name}, ${tall} screens: ${need} quick presses more, and it has turned, to the top, with no mark`);
      await sleep(500); check((await g.state()).page === 2 && await g.ev(`${A}.scrollTop`) === 0, `${name}, ${tall} screens: and nothing glides on the new page`);
      await g.key('ArrowLeft'); await sleep(500); check((await g.state()).page === 1 && Math.abs(await g.ev(`${A}.scrollTop`) - room) < 1, `${name}, ${tall} screens: back lands at the bottom`);
      // Both quick ways over the page's whole height: one turn each, no more.
      for (let i = 0; i < need; i++) { await g.key('PageUp'); await sleep(30); } await sleep(500);
      check((await g.state()).page === 1 && await g.ev(`${A}.scrollTop`) === 0, `${name}, ${tall} screens: and up again to the top`);
    }
    await g.done();
  }
}
for (const [w, h] of (arg('--size') ? [arg('--size').split('x').map(Number)] : [[834, 1194], [1194, 834], [744, 1133], [375, 812]])) await run(w, h).catch(e => check(false, `${w} by ${h}: ${e.stack}`));
check(!errors.length, `no error in the page${errors.length ? `: ${errors[0]}` : ''}`);
p.kill(); await server.close(); await sleep(300); for (const d of [dir, cache]) rmSync(d, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-turns: all passed');
process.exit(failed ? 1 : 0);
