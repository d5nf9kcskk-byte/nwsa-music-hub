#!/usr/bin/env node
/**
 * Page turns in the reader itself (#reader-curl, #reader-half-split, #reader-scroll-first), in a real Chrome with touches: a concert's whole
 * book open as a player has it. By hand, about two minutes. The small page's own check is reader-turns.browser-check.mjs.
 *
 *   node scripts/reader-turns-reader.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--only curl|half|hands|tall|glides|pairs|pinch|time]
 *
 * `--only time` says how long a press takes to show its page, and can be asked of another build with --url.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodePts } from '../src/director/member/markings.ts';
import { PAST_FRONT } from './reader-past-front.mjs';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 6900 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'turns-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Fetch.requestPaused') void seated(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

/** The sample player has no part on the program's last piece, so their book ends on its TACET page (#concert-front), which has
 *  no Fit width and no Crop. Here that piece has a flute part, by the sample data as the page asks for it: the book ends on music. */
async function seated({ params, sessionId }) {
  const was = await (await fetch(params.request.url)).text(), body = was.replace(/(\[\s*["']Score["'],\s*)(?=["']Violins I["'])/, '$1"Flute 1-2", ');
  if (body === was) check(false, 'the sample data still has the piece this check gives a flute part');
  await raw('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from(body).toString('base64') }, sessionId);
}

const CANVAS = `document.querySelector('.dir-part-reader-page canvas[role="img"]')`, AREA = `document.querySelector('.dir-part-reader-area')`, DOT = '.dir-part-reader-split-dot', MARK = `document.querySelector('.dir-part-reader-scrollmark')`;
const BUTTON = n => `[...document.querySelectorAll('.dir-part-reader button, .dir-app button')].filter(b => b.offsetWidth && !b.closest('[inert]')).find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`;
const ROW = n => `[...document.querySelectorAll('.dir-part-reader-row')].find(b => b.textContent.trim() === ${JSON.stringify(n)})`;

/** The reader, open on a concert's book at its first music page. `half`: half turns are on. `less`: reduced motion. */
async function open(w, h, { half = false, less = false, hide = false } = {}) {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: less ? 'reduce' : 'no-preference' }] });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } check(false, `waited in vain for ${what}`); return false; };
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const go = async n => { await until(BUTTON(n)); await ev(`${BUTTON(n)}.click()`); await sleep(350); };
  const row = async n => { await until(ROW(n)); await ev(`${ROW(n)}.click()`); await sleep(350); };
  const key = async (k, code, more = {}) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...more }); };
  const sheet = () => ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const spot = async (x, y) => { const r = await sheet(); return [r[0] + r[2] * x, r[1] + r[3] * y]; };
  const slide = async (a, b, hold) => { await touch('touchStart', [a]); for (let i = 1; i <= 12; i++) { await touch('touchMove', [[a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12]]); await sleep(16); } await hold?.(); await touch('touchEnd', []); await sleep(500); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${w}x${h}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  const marks = async () => Object.entries(JSON.parse(await ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`))).filter(([k]) => k.startsWith('markings/') && k.endsWith('/pages')).flatMap(([k, d]) => Object.entries(d).flatMap(([n, v]) => Object.values(v.strokes ?? {}).filter(q => q && !q.x).map(q => ({ key: k.slice(0, -6), path: v.path, p: parseInt(n, 10), t: q.t, pts: decodePts(q.pts) })))).sort((a, b) => a.t - b.t);
  /** What is on the page, as 60 rows of gray: two of these are compared row by row. */
  const look = () => ev(`(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 60; const x = c.getContext('2d'); x.drawImage(${CANVAS}, 0, 0, 40, 60); const d = x.getImageData(0, 0, 40, 60).data; return Array.from({ length: 2400 }, (_, i) => d[i * 4]); })()`);
  const says = () => ev(`${CANVAS}?.getAttribute('aria-label')`), live = () => ev(`[...document.querySelectorAll('[aria-live]')].map(e => e.textContent).join(' ')`);
  const BOOK = `[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Open all my music'))`;
  const enter = async () => { await until(BOOK, 40_000); await ev(`${BOOK}.click()`); await sleep(350); await until(`${CANVAS}?.offsetWidth > 100 && !!document.querySelector('.dir-part-reader-arrow')`, 30_000); await sleep(700); await ev(PAST_FRONT); await sleep(900); };
  const turn = async (to, ms = 900) => { await ev(`document.querySelector('.dir-part-reader-arrow[data-to="${to}"]').click()`); await sleep(ms); };
  const write = async (a, b) => {
    await go('Mark'); await sleep(700); await slide(await spot(...a), await spot(...b)); const m = (await marks()).at(-1); await go('Done'); await sleep(300); return m;
  };
  const g = { send, ev, until, touch, go, row, key, sheet, spot, slide, shot, marks, look, says, live, turn, write, enter, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
  const has = { 'hub.partReader.hinted': '1', 'hub.partReader.markTip': '1', 'hub.fixture.apart': '1', 'hub.partReader.settings': `{"autoHide":${hide}}`, ...(half ? { 'hub.partReader.half': '1' } : {}) };
  // Every canvas there is, in the page or not, and the most they ever came to.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const all = new Set(), make = document.createElement; window.peak = 0; window.sheets = () => [...all].map(r => r.deref()).filter(Boolean);
    const count = () => { window.peak = Math.max(window.peak, window.sheets().reduce((n, c) => n + c.width * c.height, 0)); };
    document.createElement = function (n, ...a) { const e = make.call(this, n, ...a); if (n === 'canvas') all.add(new WeakRef(e)); return e; };
    for (const k of ['width', 'height']) { const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k); Object.defineProperty(HTMLCanvasElement.prototype, k, { ...d, set(v) { d.set.call(this, v); count(); } }); } })()` });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify(has)})) localStorage.getItem(k) ?? localStorage.setItem(k, v);` });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/fixturesAdult.ts*' }] });
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await enter();
  return g;
}
/** Rows a to b of two looks: how far apart, 0 to 255. */
const apart = (x, y, a, b) => { let s = 0, n = 0; for (let i = Math.ceil(a * 60) * 40; i < Math.floor(b * 60) * 40; i++) { s += Math.abs(x[i] - y[i]); n++; } return s / n; };
const settings = async g => { await g.go('More'); if (!await g.ev(`!!${ROW('Page turn')}`)) await g.row('Settings'); await g.row('Page turn'); };
const shut = async g => { for (let i = 0; i < 4 && await g.ev(`!!document.querySelector('.dir-part-reader-row')`); i++) { await g.key('Escape', 27); await sleep(300); } };

async function half(w, h) {
  const name = `half turn, ${w} by ${h}`, g = await open(w, h, { half: true });
  const one = await g.look(), first = await g.says(), seed = await g.write([0.3, 0.2], [0.5, 0.22]), [, owner, , part] = seed.key.split('/');
  const hs = async () => JSON.parse(await g.ev(`localStorage.getItem('hub.fixture.marks')`))[`markings/${owner}/parts`]?.[part]?.prefs?.hs ?? [];
  const dotAt = () => g.ev(`(() => { const r = document.querySelector('${DOT}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const isHalf = async () => /top of the next page/.test(await g.live()), top = () => g.ev(`parseFloat(document.querySelector('.dir-part-reader-split')?.style.top ?? 'NaN') / 100`);
  const drag = async (to, hold) => { const a = await dotAt(), b = await g.spot(0.5, to); await g.slide(a, [a[0], b[1]], hold); };
  await g.turn('on'); check(await isHalf() && Math.abs(await top() - 0.5) < 0.001, `${name}: half a turn on, the line is in the middle with its dot`);
  const mid = await g.look(); await g.shot('half-middle');
  await g.turn('on'); const two = await g.look(); await g.turn('back'); await g.turn('on');
  const ONE = await (async () => { await g.turn('back'); return g.look(); })();
  check(apart(one, two, 0, 1) > 2 && apart(mid, two, 0, 0.47) < 2 && apart(mid, ONE, 0.53, 1) < 2, `${name}: the next page over it, this one under it (${apart(mid, two, 0, 0.47).toFixed(1)}, ${apart(mid, ONE, 0.53, 1).toFixed(1)})`);

  // Dragged: while the finger is down the page follows, and so it stays.
  await g.turn('on'); let held = null;
  await drag(0.7, async () => { held = await g.look(); await g.shot('half-held'); });
  check(apart(held, two, 0, 0.66) < 3 && apart(held, ONE, 0.74, 1) < 3, `${name}: both pages follow the finger (${apart(held, two, 0, 0.66).toFixed(1)}, ${apart(held, ONE, 0.74, 1).toFixed(1)})`);
  await sleep(700); const after = await g.look(), kept = await hs();
  check(await isHalf() && Math.abs(await top() - 0.7) < 0.01 && apart(after, two, 0, 0.67) < 2 && apart(after, ONE, 0.73, 1) < 2, `${name}: and stay there when it lets go (${await top()})`);
  check(kept.length === 1 && kept[0].p === 1 && Math.abs(kept[0].y - 0.7) < 0.01, `${name}: kept for this page alone (${JSON.stringify(kept)})`);
  await g.shot('half-dragged');
  // A pedal still turns straight after a touch of the dot, and a mark goes to the page it lies on.
  const over = await g.write([0.3, 0.6], [0.5, 0.62]), under = await g.write([0.3, 0.8], [0.5, 0.82]);
  check(over.p === 2 && Math.abs(over.pts[1] / 792 - 0.6) < 0.03 && under.p === 1 && Math.abs(under.pts[1] / 792 - 0.8) < 0.03, `${name}: a mark over the line is the next page's, under it this one's (pages ${over.p} and ${under.p}; ${(over.pts[1] / 792).toFixed(2)}, ${(under.pts[1] / 792).toFixed(2)})`);
  await drag(0.6); await g.key('PageDown', 34); await sleep(900); check(!await isHalf() && / page 2 of /.test(await g.says()), `${name}: a pedal turns straight after the dot was touched (${await g.says()})`);
  await g.turn('on'); check(Math.abs(await top() - 0.5) < 0.001, `${name}: the next page still has its own, the middle`); await g.turn('back'); await g.turn('back');

  // All else on the dot is the page's: a Pencil writes from it, a tap shows or hides the bars, a swipe turns, two fingers open Mark.
  await g.turn('on'); const mid2 = await dotAt(), line0 = await top();
  const bars = () => g.ev(`document.querySelector('.dir-part-reader').dataset.bars ?? 'on'`), b0 = await bars();
  await g.touch('touchStart', [mid2]); await g.touch('touchEnd', []); await sleep(700); check(await bars() !== b0 && await top() === line0, `${name}: a tap on it is a tap on the page (the bars ${b0}, then ${await bars()})`);
  await sleep(300); const at2 = await dotAt(); await g.touch('touchStart', [at2]); await g.touch('touchEnd', []); await sleep(700);
  await g.slide(mid2, [mid2[0] - 150, mid2[1] + 8]); await sleep(900); check(!await isHalf() && / page 2 of /.test(await g.says()) && (await hs()).every(s => Math.abs(s.y - 0.5) > 0.02), `${name}: a swipe that begins on it turns (${await g.says()})`); await g.turn('back');
  // However often it is moved, the page follows, and the page that comes next stays ready.
  await g.turn('on'); await drag(0.35); let stuck = 0; for (let i = 0; i < 12; i++) { const was = await g.look(); await drag(i % 2 ? 0.35 + i / 500 : 0.65 - i / 500, async () => { if (apart(await g.look(), was, 0.4, 0.6) < 1) stuck++; }); await sleep(250); }
  check(!stuck, `${name}: moved twelve times, the page follows every time (${stuck} did not)`);
  const was3 = await top(); { const r = await dotAt(), pic = await g.look(); await g.touch('touchStart', [r]); for (let i = 1; i < 6; i++) await g.touch('touchMove', [[r[0], r[1] + i * 20]]); await g.touch('touchCancel', []); await sleep(700); check(await top() === was3 && apart(await g.look(), pic, 0, 1) < 0.5, `${name}: a finger the system takes away leaves it as it was`); }
  const pen = async (type, [x, y]) => { await g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force: 0.5 }); await sleep(16); };
  await drag(0.6); const pen0 = await dotAt(), n0 = (await g.marks()).length;
  await pen('mousePressed', pen0); for (let i = 1; i <= 8; i++) await pen('mouseMoved', [pen0[0] + i * 8, pen0[1] + i * 8]); await pen('mouseReleased', [pen0[0] + 64, pen0[1] + 64]); await sleep(700); await g.go('Done'); await sleep(900);
  check((await g.marks()).length === n0 + 1 && Math.abs(await top() - 0.6) < 0.01, `${name}: a Pencil's line that begins on the dot is a line, and the half turn stays (${(await g.marks()).length - n0} more, ${await top()})`);
  await g.turn('back');

  // On every page; then off for this one, and on again from Settings.
  await g.turn('on'); await drag(0.3); await g.go('On every page'); let now = await hs();
  check(now.length === 1 && now[0].p === 0 && Math.abs(now[0].y - 0.3) < 0.01 && await g.ev(`!!document.activeElement?.closest('.dir-part-reader')`), `${name}: "On every page" keeps it for the part, and the keys stay the reader's (${JSON.stringify(now)})`);
  await g.turn('on'); await g.turn('on'); check(Math.abs(await top() - 0.3) < 0.01, `${name}: the next page is cut there too`); await g.shot('half-every'); await g.turn('back'); await g.turn('back');
  await g.turn('on'); await drag(0.99, () => g.shot('half-off')); await sleep(700); now = await hs();
  check(!await isHalf() && / page 1 of /.test(await g.says()) && now.some(s => s.p === 1 && s.y === 1) && apart(await g.look(), ONE, 0, 1) < 2, `${name}: dragged to the bottom, this page is whole (${JSON.stringify(now)})`);
  await g.turn('on'); check(!await isHalf() && / page 2 of /.test(await g.says()), `${name}: and turns whole`); await g.turn('back');
  await settings(g); await g.shot('settings'); check(await g.ev(`${ROW('Half turn on this page')}?.getAttribute('aria-checked')`) === 'false', `${name}: Settings says it is off here`);
  await g.row('Half turn on this page'); await shut(g); await g.turn('on'); check(await isHalf() && Math.abs(await top() - 0.3) < 0.01, `${name}: on again from Settings, at the part's own line`);

  // The keys: Down and Up move it, a pedal turns with the dot in hand. Opened again: as it was.
  await g.ev(`document.querySelector('${DOT}').focus()`); await g.key('ArrowDown', 40); await sleep(900); check(Math.abs(await top() - 0.32) < 0.01, `${name}: the Down key moves it (${await top()})`);
  const before = JSON.stringify(await g.marks()); await g.key('ArrowRight', 39); await sleep(900); check(/ page 2 of /.test(await g.says()) && !await isHalf() && await g.ev(`document.activeElement?.classList.contains('dir-part-reader')`), `${name}: with the dot in hand a pedal turns, and the reader has the keys again`);
  await g.send('Page.reload'); await sleep(1500); await g.enter(); for (let i = 0; i < 6 && await g.says() !== first; i++) await g.turn('back');
  await g.turn('on'); check(Math.abs(await top() - 0.32) < 0.01 && JSON.stringify(await g.marks()) === before, `${name}: opened again, the line and every mark are where they were (${await top()})`);

  // Marking and concert mode have the line with no dot.
  await g.go('Mark'); check(!await g.ev(`!!document.querySelector('${DOT}')`) && await isHalf(), `${name}: no dot while marking`); await g.go('Done');
  await g.go('More'); await g.row('Performance mode'); await sleep(700); check(!await g.ev(`!!document.querySelector('${DOT}')`), `${name}: no dot in concert mode`); await g.shot('half-concert');
  await g.key('PageDown', 34); await sleep(700); const c2 = await g.says(); await g.key('PageDown', 34); await sleep(700); check(/ page 2 of /.test(c2) && await isHalf() && Math.abs(apart(await g.look(), two, 0.36, 1)) < 3, `${name}: in concert mode a turn goes by halves at the same line (${c2})`);
  await g.done();
}

/** A hand on the dot, and what else is going on: each on a page of its own. */
async function hands(w, h) {
  const name = `a hand on the dot, ${w} by ${h}`, top = () => g.ev(`parseFloat(document.querySelector('.dir-part-reader-split')?.style.top ?? 'NaN') / 100`);
  const dotAt = () => g.ev(`(() => { const r = document.querySelector('${DOT}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`), marking = () => g.ev(`!!${BUTTON('Done')}`);
  const pen = async (type, [x, y]) => { await g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force: 0.5 }); await sleep(16); };
  let g = await open(w, h, { half: true }); await g.turn('on'); let d = await dotAt(); const pic = await g.look();
  await g.touch('touchStart', [d]); await g.touch('touchStart', [d, [d[0] + 90, d[1] + 20]]); await g.touch('touchEnd', []); await sleep(900);
  check(await marking(), `${name}: two fingers tapped, one of them on it, open Mark`); await g.go('Done'); await sleep(600);
  // Marking begins while the line is in hand: the page and the line are as they were.
  await g.slide(d, [d[0], d[1] + 120], () => g.go('Mark')); await sleep(600); const inMark = await g.look(); await g.go('Done'); await sleep(900);
  check(Math.abs(await top() - 0.5) < 0.001 && apart(inMark, pic, 0, 1) < 2 && apart(await g.look(), pic, 0, 1) < 2, `${name}: taken away as marking begins, the page is cut where it was (${await top()}, ${apart(inMark, pic, 0, 1).toFixed(1)})`);
  await g.done();
  // A Pencil between where the line was and where the finger has it: the page is this one again as the line goes back.
  g = await open(w, h, { half: true }); await g.turn('on'); d = await dotAt(); const low = await g.spot(0.3, 0.6), kept = (await g.marks()).length; await g.touch('touchStart', [d]);
  for (let i = 1; i <= 8; i++) { await g.touch('touchMove', [[d[0], d[1] + i * (await g.sheet())[3] * 0.025]]); await sleep(16); } const pulled = await top();
  await pen('mousePressed', low); for (let i = 1; i < 6; i++) await pen('mouseMoved', [low[0] + i * 12, low[1] + 2]); await pen('mouseReleased', [low[0] + 60, low[1] + 2]); await g.touch('touchEnd', []); await sleep(700);
  const wrote = (await g.marks()).slice(kept); check(pulled > 0.65 && wrote.length === 1 && wrote[0].p === 1, `${name}: a Pencil under the line it had writes on the page that shows there (line at ${pulled}, page ${wrote.map(m => m.p)})`); await g.done();
  // A finger that rests there, and has not moved yet, while a pedal turns twice.
  g = await open(w, h, { half: true }); await g.turn('on'); d = await dotAt(); await g.touch('touchStart', [d]); for (let i = 0; i < 2; i++) { await g.key('PageDown', 34); await sleep(900); }
  const rest = await top(); for (let i = 1; i < 6; i++) { await g.touch('touchMove', [[d[0], d[1] + i * 20]]); await sleep(16); } await g.touch('touchEnd', []); await sleep(600);
  check(Math.abs(rest - 0.5) < 0.001 && Math.abs(await top() - 0.5) < 0.001, `${name}: nor does one that rested there (${rest}, ${await top()})`); await g.done();
  // Nor one that moved once the line was gone from under it.
  g = await open(w, h, { half: true }); await g.turn('on'); d = await dotAt(); await g.touch('touchStart', [d]); await g.key('PageUp', 33); await sleep(900); const none = await top();
  for (let i = 1; i < 4; i++) { await g.touch('touchMove', [[d[0], d[1] + i * 20]]); await sleep(16); } for (let i = 0; i < 3; i++) { await g.key('PageDown', 34); await sleep(900); } const there = await top();
  for (let i = 4; i < 8; i++) { await g.touch('touchMove', [[d[0], d[1] + i * 20]]); await sleep(16); } await g.touch('touchEnd', []); await sleep(600);
  check(!(none >= 0) && / page 2 of /.test(await g.says()) && Math.abs(there - 0.5) < 0.001 && Math.abs(await top() - 0.5) < 0.001, `${name}: nor one that moved after the line had gone (${there}, ${await top()})`); await g.done();
  // A pedal turns while a finger has the line: what that finger does next is nothing to the next page's line.
  g = await open(w, h, { half: true }); await g.turn('on'); d = await dotAt(); await g.touch('touchStart', [d]); for (let i = 1; i < 5; i++) { await g.touch('touchMove', [[d[0], d[1] + i * 20]]); await sleep(16); }
  for (let i = 0; i < 2; i++) { await g.key('PageDown', 34); await sleep(900); } const next = await top();
  for (let i = 5; i < 9; i++) { await g.touch('touchMove', [[d[0], d[1] + i * 20]]); await sleep(16); } await g.touch('touchEnd', []); await sleep(600);
  check(Math.abs(next - 0.5) < 0.001 && Math.abs(await top() - 0.5) < 0.001, `${name}: a finger that had the line as the page turned does not move the next one (${next}, ${await top()})`); await g.done();
  // The palm of the hand that writes.
  g = await open(w, h, { half: true }); await g.turn('on'); d = await dotAt(); const from = await g.spot(0.25, 0.2), n = (await g.marks()).length;
  await pen('mousePressed', from); await pen('mouseMoved', [from[0] + 20, from[1] + 10]); await g.touch('touchStart', [d]); for (let i = 1; i < 6; i++) await g.touch('touchMove', [[d[0], d[1] + i * 20]]);
  await pen('mouseMoved', [from[0] + 60, from[1] + 20]); await g.touch('touchEnd', []); await pen('mouseReleased', [from[0] + 60, from[1] + 20]); await sleep(700); await g.go('Done'); await sleep(900);
  check((await g.marks()).length === n + 1 && Math.abs(await top() - 0.5) < 0.001, `${name}: a palm there while a Pencil writes moves nothing, and the line is kept (${await top()})`); await g.done();
}

/** At the foot of the page the words over the line are not under the bars. */
async function words(w, h) {
  for (const by of [0.42, 0.5]) {
  const g = await open(w, h, { half: true, hide: true }); await g.turn('on'); await sleep(500);
  if (await g.ev(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`)) { const m = await g.spot(0.5, 0.3); await g.touch('touchStart', [m]); await g.touch('touchEnd', []); await sleep(900); }
  const box = s => g.ev(`(() => { const r = document.querySelector('${s}')?.getBoundingClientRect(); return r && r.width ? [r.left, r.top, r.right, r.bottom] : null; })()`);
  const bars = () => g.ev(`(() => { const tops = ['.dir-part-reader-foot', '.dir-part-reader-scrub', '.dir-part-reader-footright'].map(s => document.querySelector(s)?.getBoundingClientRect()).filter(r => r?.width && r.top < innerHeight).map(r => r.top); return tops.length ? Math.min(...tops) : innerHeight; })()`);
  const d = await box(DOT), from = [(d[0] + d[2]) / 2, (d[1] + d[3]) / 2], tall = await g.ev(`${CANVAS}.getBoundingClientRect().height`), to = by => [from[0], Math.min(h - 3, from[1] + by * tall)];
  const clear = async when => { const said = await box('.dir-part-reader-split-said'), foot = await bars(), text = await g.ev(`document.querySelector('.dir-part-reader-split-said')?.textContent`); check(said && said[3] <= foot && said[0] >= 0 && said[2] <= w, `the words, ${w} by ${h}, ${when}: ${text}, clear of the bars (${said?.map(Math.round)} over ${Math.round(foot)})`); return text; };
  if (by < 0.5) { await g.slide(from, to(by), () => sleep(150)); await sleep(300); await clear('let go low down'); }
  else await g.slide(from, to(by), async () => { await sleep(150); check(/^No half turn/.test(await clear('at the foot')), 'and it is off there'); await g.shot('words-at-the-foot'); });
  await g.done();
  }
}

/** What a hand, a key and a new size do to a page on its way. */
async function glides(w, h) {
  const name = `on its way, ${w} by ${h}`, at = () => g.ev(`(() => { const a = ${AREA}, m = ${MARK}?.getBoundingClientRect(), r = a.getBoundingClientRect(); return { top: Math.round(a.scrollTop), room: Math.round(a.scrollHeight - a.clientHeight), says: ${CANVAS}.getAttribute('aria-label'), mark: m ? [m.left - r.left, r.width] : null }; })()`);
  const press = k => g.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true, cancelable: true }))`), wide = async () => { await g.go('More'); await g.row('Settings'); await g.row('Display'); await g.row('Fit width'); await shut(g); await sleep(900); };
  let g = await open(w, h); if (h >= 450) await wide(); const home = (await at()).says;
  // On the last page there is nowhere to turn: however quick the presses, its foot comes.
  await press('End'); await sleep(1200); if (h >= 450) await wide(); for (let i = 0; i < 5; i++) { await press('PageDown'); await sleep(60); } await sleep(700); let now = await at(); check(now.room > 20 && now.top === now.room, `${name}: quick presses on the last page end at its foot (${now.top} of ${now.room})`);
  for (let i = 0; i < 40 && (await at()).says !== home; i++) { await press('PageUp'); await sleep(450); } await g.ev(`${AREA}.scrollTop = 0`); await sleep(200);
  // A finger that lands on the way and moves only once it has landed.
  await press('PageDown'); await sleep(90); const a = await g.spot(0.5, 0.25); a[1] = h * 0.5; await g.touch('touchStart', [a]); await sleep(500); const put = (await at()).top; for (let i = 1; i <= 5; i++) { await g.touch('touchMove', [[a[0], a[1] + i * 6]]); await sleep(16); } const held = (await at()).top; await g.touch('touchEnd', []); await sleep(400);
  check(put > 60 && put - held >= 0 && put - held <= 32, `${name}: a finger that waits takes the page from where it landed (${put}, then ${held})`);
  // A pedal under a finger that has dragged already: the finger goes on from there.
  await g.ev(`${AREA}.scrollTop = 0`); await sleep(200); await g.touch('touchStart', [a]); for (let i = 1; i <= 5; i++) { await g.touch('touchMove', [[a[0], a[1] - i * 6]]); await sleep(16); } await sleep(150); await press('PageDown'); await sleep(600); const on = (await at()).top; await g.touch('touchMove', [[a[0], a[1] - 32]]); await sleep(50); const then = (await at()).top; await g.touch('touchEnd', []); await sleep(400);
  check(on > 60 && Math.abs(then - on) < 10, `${name}: a finger that dragged before a pedal press goes on from where the pedal left it (${on}, then ${then})`);
  // Cut another way, or back to a size it had, the page has no mark of before.
  await g.ev(`${AREA}.scrollTop = 0`); await press('PageDown'); await sleep(600); const marked = (await at()).mark; await g.go('More'); await g.row('Edition'); await g.row('Trim margins'); await shut(g); await sleep(900); check(marked && (await at()).mark === null, `${name}: the mark goes when the margins are trimmed`); await g.go('More'); await g.row('Edition'); await g.row('Trim margins'); await shut(g); await sleep(900);
  // Fitted again, the page has no mark.
  if (h >= 450) { await g.ev(`${AREA}.scrollTop = 0`); await press('PageDown'); await sleep(600); const had = (await at()).mark; await wide(); check(had && (await at()).mark === null, `${name}: the mark goes when the page fits again`); await wide(); check((await at()).mark === null, `${name}: and does not come back`); }
  // Two pages side by side: no mark of the one.
  if (w > h && h >= 450) { const pair = async () => { await g.go('More'); await g.row('Settings'); await g.row('Display'); await g.row('Landscape double page'); await shut(g); await sleep(900); }; await g.ev(`${AREA}.scrollTop = 0`); await press('PageDown'); await sleep(600); const had = (await at()).mark; await pair(); check(had && (await at()).mark === null, `${name}: the mark goes with two pages side by side`); await pair(); }
  // A press between a turn and its page: measured on the page before, it moves and marks nothing of the new one.
  await g.send('Emulation.setCPUThrottlingRate', { rate: 6 }); await g.ev(`${AREA}.scrollTop = 0`); const wasWide = await g.ev(`${CANVAS}.width`); await g.send('Emulation.setDeviceMetricsOverride', { width: w - 12, height: h - 12, deviceScaleFactor: 2, mobile: true });
  const early = await g.ev(`(async () => { const r = document.querySelector('.dir-part-reader'), c = ${CANVAS}, k = key => r.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); for (let i = 0; i < 900 && c.width === ${wasWide}; i++) await new Promise(f => setTimeout(f, 5)); k('End'); await new Promise(f => setTimeout(f, 0)); k('PageDown'); await new Promise(f => setTimeout(f, 0)); return !!${MARK}; })()`);
  await sleep(2500); const late = await g.ev(`${CANVAS}.dataset.waitMs`); now = await at(); check(early && +late > 0 && now.says !== home && now.top === 0 && now.mark === null, `${name}: a press before the new page is drawn leaves it at its top, unmarked (marked by then: ${early}; drawn in ${late} ms; at ${now.top}, mark ${now.mark})`);
  await g.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await g.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await sleep(1500); await press('Home'); await sleep(1200);
  // Zoomed and moved to the right, the mark is at the left of what is in sight.
  await g.ev(`${AREA}.scrollTop = 0`); const c = await g.ev(`(() => { const r = ${AREA}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.5]; })()`); for (let i = 0; i < 2; i++) { await g.touch('touchStart', [c]); await g.touch('touchEnd', []); await sleep(60); } await sleep(900);
  await g.ev(`${AREA}.scrollLeft = 200`); await sleep(200); await press('PageDown'); await sleep(700); now = await at(); check(now.mark && now.mark[0] > -2 && now.mark[0] < now.mark[1] / 2, `${name}: zoomed, the mark is in sight (${now.mark})`); await g.shot('zoomed-mark'); await g.done();
  // While marking, a pedal goes on by what the tools leave in sight: nothing is passed over unread.
  const KIT = `document.querySelector('.dir-part-reader-tools')?.getBoundingClientRect()`;
  g = await open(w, h); if (h >= 450) await wide(); await g.go('Mark'); await sleep(700); const from = (await at()).top, seen = await g.ev(`${KIT}.top - document.querySelector('.dir-part-reader-room').getBoundingClientRect().top`); await press('PageDown'); await sleep(900); const by = (await at()).top - from;
  check(await g.ev(`!!${KIT}`) && by <= seen && by > seen / 2, `${name}: a pedal while marking goes on by less than the tools leave in sight (${by} of ${Math.round(seen)})`); await g.done();
}

async function tall(w, h) {
  const name = `tall page, ${w} by ${h}`, at = () => g.ev(`(() => { const a = ${AREA}; return { top: Math.round(a.scrollTop), room: Math.round(a.scrollHeight - a.clientHeight), says: ${CANVAS}.getAttribute('aria-label'), mark: ${MARK}?.getBoundingClientRect().top ?? null }; })()`);
  let g = await open(w, h);
  if (h >= 450) { await g.go('More'); await g.row('Settings'); await g.row('Display'); await g.row('Fit width'); await shut(g); await sleep(900); }
  const first = await at(); check(first.room > 20 && !first.top, `${name}: it is taller than the screen (${first.room} more)`);
  // A finger's tap at the side, and where it shows they were.
  const side = async to => { const r = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-stage').getBoundingClientRect(); return [r.left + r.width * ${to === 'on' ? 0.85 : 0.15}, r.top + r.height * 0.4]; })()`); await g.touch('touchStart', [r]); await g.touch('touchEnd', []); };
  const seen = await g.ev(`new Promise(done => { const a = ${AREA}, from = a.scrollTop, out = []; let t0 = 0; const f = t => { const y = a.scrollTop; if (y !== from && !t0) t0 = t; out.push([t, y]); if (t0 && out.length > 4 && out.at(-1)[1] === out.at(-4)[1]) done({ ms: out.at(-4)[0] - t0, steps: new Set(out.map(o => o[1])).size }); else if (out.length > 300) done({ ms: -1, steps: 0 }); else requestAnimationFrame(f); }; requestAnimationFrame(f); document.querySelector('.dir-part-reader-arrow[data-to="on"]').click(); })`);
  let now = await at(); check(now.says === first.says && now.top > 20 && seen.ms > 200 && seen.ms < 420 && seen.steps > 6, `${name}: a press scrolls first (${now.top} of ${first.room}, ${Math.round(seen.ms)} ms in ${seen.steps} steps)`);
  check(now.mark !== null && now.mark > 0 && now.mark < h, `${name}: with the red mark where they were (${now.mark})`); await g.shot('scrolled');
  for (let i = 0; i < 6 && (await at()).says === first.says; i++) { await side('on'); await sleep(450); }
  now = await at(); check(now.says !== first.says && now.top === 0 && now.mark === null, `${name}: taps at the side reach the end, then turn, to the top, with no mark (${now.says})`);
  await g.key('PageUp', 33); await sleep(900); now = await at(); check(now.says === first.says && Math.abs(now.top - now.room) < 2, `${name}: back lands at the bottom (${now.top} of ${now.room})`);
  for (let i = 0; i < 6 && (await at()).top > 0; i++) { await g.key('PageUp', 33); await sleep(450); }
  now = await at(); check(now.says === first.says && now.top === 0, `${name}: and up again to the top`);
  // As quick as a foot can: no press is lost, and none turns two.
  const need = await g.ev(`(async () => { let n = 0; const s = ${CANVAS}.getAttribute('aria-label'); while (${CANVAS}.getAttribute('aria-label') === s && n < 9) { n++; document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true })); await new Promise(r => setTimeout(r, 90)); } return n; })()`);
  await sleep(700); now = await at(); check(need >= 2 && need <= 6 && now.top === 0 && / page 2 of /.test(now.says), `${name}: pressed quickly it scrolls and turns once (${need} presses, ${now.says}, at ${now.top})`);
  // A finger that drags takes the page from the glide.
  await g.ev(`document.querySelector('.dir-part-reader-arrow[data-to="on"]').click()`); await sleep(90); const a = await g.spot(0.5, 0.25); a[1] = h * 0.5; await g.slide(a, [a[0], a[1] + 60]); const y = (await at()).top; await sleep(500);
  check((await at()).top === y && (await at()).says === now.says, `${name}: a finger that drags stops the glide (${y})`);
  // Settings: the mark off.
  await settings(g); await g.row('Red mark after scrolling'); await shut(g); await g.ev(`${AREA}.scrollTop = 0`); await g.turn('on', 700); now = await at(); check(now.top > 20 && now.mark === null, `${name}: with the mark switched off it still scrolls first`);
  // Concert mode shows the whole page; a phone on its side still scrolls, at once.
  await g.go('More'); await g.row('Performance mode'); await sleep(900); const c = await at(); await g.key('PageDown', 34); await sleep(60); const c2 = await at(); await sleep(500); const c3 = await at();
  check(c2.top === c3.top && (c3.top > c.top || c3.says !== c.says), `${name}: in concert mode it is there at once (${c.top} to ${c2.top} of ${c.room})`); await g.done();

  g = await open(w, h, { less: true }); if (h >= 450) { await g.go('More'); await g.row('Settings'); await g.row('Display'); await g.row('Fit width'); await shut(g); await sleep(900); }
  await g.ev(`document.querySelector('.dir-part-reader-arrow[data-to="on"]').click()`); await sleep(40); const r1 = await at(); await sleep(500); check(r1.top > 20 && r1.top === (await at()).top && r1.mark !== null, `${name}: with reduced motion it is there at once, and marked (${r1.top})`); await g.done();
}

/** The curl (#reader-curl): over a page that is there already, over its own side of the line, gone by itself, and absent where a turn is to be instant. */
async function curl(w, h) {
  const name = `curl, ${w} by ${h}`; let g = await open(w, h, { half: true });
  const CURL = `document.querySelector('.dir-part-reader-curl')`;
  /** Turns, and holds the curl half way: where it lies as shares of the page, its pictures, and what the page under it says by then. Null: none came. */
  const press = async (to, shot) => {
    const got = await g.ev(`(async () => { document.querySelector('.dir-part-reader-arrow[data-to="${to}"]').click(); for (let i = 0; i < 12 && !${CURL}; i++) await new Promise(requestAnimationFrame); const e = ${CURL}; if (!e) return null;
      const all = e.getAnimations({ subtree: true }); for (const a of all) { a.pause(); a.currentTime = 70; }
      const c = e.getBoundingClientRect(), r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * 0.7);
      return { from: (c.top - r.top) / r.height, to: (c.bottom - r.top) / r.height, moving: all.length, says: ${CANVAS}.getAttribute('aria-label'), takes: !!at?.closest('.dir-part-reader-curl') }; })()`);
    if (got && shot) await g.shot(shot);
    await sleep(800); return { ...got, came: !!got, left: await g.ev(`document.querySelectorAll('.dir-part-reader-curl').length`) };
  };
  const is = (c, a, b) => c.came && !c.left && !c.takes && c.moving === 1 && Math.abs(c.from - a) < 0.02 && Math.abs(c.to - b) < 0.02, R = c => `${c.from?.toFixed(2)} to ${c.to?.toFixed(2)}`;
  const one = await g.look();
  let c = await press('on', 'curl-half-on'); check(is(c, 0, 0.5), `${name}: the half coming curls over the line alone (${R(c)})`); const mid = await g.look();
  c = await press('on', 'curl-half-rest'); check(is(c, 0.5, 1) && / page 2 of /.test(c.says), `${name}: the rest curls under it, over the page that is there already (${R(c)}; ${c.says})`); const two = await g.look();
  c = await press('back', 'curl-back'); check(is(c, 0, 1) && / page 1 of /.test(c.says), `${name}: a turn back goes over the whole page (${R(c)})`);
  c = await press('on'); c = await press('back', 'curl-half-off'); check(is(c, 0, 0.5), `${name}: and the half goes as it came (${R(c)})`);
  check(apart(await g.look(), one, 0, 1) < 0.5, `${name}: the page is the same after`); await g.turn('on'); check(apart(await g.look(), mid, 0, 1) < 0.5, `${name}: and the half`); await g.turn('on'); check(apart(await g.look(), two, 0, 1) < 0.5, `${name}: and the next`);
  await g.write([0.3, 0.7], [0.6, 0.72]); await g.turn('on'); c = await press('on', 'curl-marks'); check(c.came && !c.left, `${name}: a page with marks curls too (${R(c)})`);
  // A Pencil that comes down during the curl writes on the page under it, from its first point.
  const ink = async (type, [x, y]) => g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force: 0.5 });
  const p0 = await g.spot(0.35, 0.4), many = (await g.marks()).length; await g.ev(`(async () => { addEventListener('pointerdown', () => { window.__under = !!${CURL}; }, { capture: true, once: true }); document.querySelector('.dir-part-reader-arrow[data-to="back"]').click(); for (let i = 0; i < 12 && !${CURL}; i++) await new Promise(requestAnimationFrame); for (const a of ${CURL}.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 70; } })()`);
  await ink('mousePressed', p0); for (let i = 1; i < 8; i++) { await ink('mouseMoved', [p0[0] + i * 12, p0[1] + i]); await sleep(16); } await ink('mouseReleased', [p0[0] + 84, p0[1] + 7]); await sleep(900);
  const line = (await g.marks()).slice(many), paper = await g.sheet(); check(await g.ev('window.__under') && line.length === 1 && line[0].p === +(await g.says()).match(/ page (\d+) of /)[1] && (line[0].pts.at(-2) - line[0].pts[0]) * paper[2] / 612 > 78, `${name}: a Pencil during the curl writes on the page under it, all of its line (page ${line.map(m => m.p)}, ${line.map(m => ((m.pts.at(-2) - m.pts[0]) * paper[2] / 612).toFixed(0))} of 84 px)`);
  await g.go('Done'); await sleep(600); await g.turn('on');
  // Crop opens on a still page: the row is pressed while the curl is on it.
  await sleep(700); await g.go('More'); await g.row('Edition'); await sleep(300);
  const still = await g.ev(`(async () => { document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true })); for (let i = 0; i < 12 && !${CURL}; i++) await new Promise(requestAnimationFrame); const on = !!${CURL}; ${ROW('Crop')}.click(); return [on, !!${CURL}]; })()`);
  check(still[0] && !still[1], `${name}: Crop takes the curl off as it opens (${still})`); await sleep(900); await g.go('Cancel'); await sleep(900);
  // Instant, each in its own way.
  const none = what => g.ev(`(async () => { let n = 0; const o = new MutationObserver(l => { for (const m of l) for (const a of m.addedNodes) if (a.className === 'dir-part-reader-curl') n++; }); o.observe(document.querySelector('.dir-part-reader'), { subtree: true, childList: true }); for (const d of ${JSON.stringify(what)}) { document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: d, bubbles: true })); await new Promise(r => setTimeout(r, 170)); } await new Promise(r => setTimeout(r, 500)); o.disconnect(); return n; })()`);
  await sleep(500); let n = await none(['PageUp', 'PageUp', 'PageUp', 'PageUp']); check(n === 1, `${name}: of four quick presses the first curls (${n})`);
  await g.go('Metronome click'); await sleep(500); n = await none(['PageDown']); check(n === 0, `${name}: none while the metronome runs (${n})`); await g.go('Metronome click'); await sleep(400);
  n = await none(['PageUp']); check(n === 1, `${name}: and again once it stops (${n})`);
  await settings(g); await g.row('Animation'); await shut(g); await sleep(400); n = await none(['PageDown']); check(n === 0, `${name}: none with Animation off (${n})`); await settings(g); await g.row('Animation'); await shut(g); await sleep(400);
  await g.go('More'); await g.row('Performance mode'); await sleep(900); n = await none(['PageDown']); check(n === 0, `${name}: none in concert mode (${n})`); await g.done();
  g = await open(w, h, { less: true }); n = await none(['PageDown']); check(n === 0 && / page 2 of /.test(await g.says()), `${name}: none with reduced motion (${n})`); await g.done();
}

/** Every curl that comes while something else is done: where it lies, as shares of what is in sight of the page. */
const watch = async (g, what) => {
  await g.ev(`(() => { window.__curls = []; window.__watch?.disconnect(); window.__watch = new MutationObserver(l => { for (const m of l) for (const a of m.addedNodes) if (a.className === 'dir-part-reader-curl') { const c = a.getBoundingClientRect(), p = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), s = ${AREA}.getBoundingClientRect(), top = Math.max(p.top, s.top), all = Math.min(p.bottom, s.bottom) - top; window.__curls.push([(c.top - top) / all, (c.bottom - top) / all].map(n => +n.toFixed(2))); } }); window.__watch.observe(document.querySelector('.dir-part-reader'), { subtree: true, childList: true }); })()`);
  await what(); await sleep(900); return g.ev('JSON.stringify(window.__curls)');
};
/** It curls for a turn and for nothing else, over what the turn changed, and under what floats over the page. */
async function turnsOnly() {
  const n = 'curl, only for a turn', dot = async g => g.ev(`(() => { const r = document.querySelector('${DOT}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  // The layout changes and the page does not.
  let g = await open(1194, 834, {}); const two = async () => { await g.go('More'); await g.row('Settings'); await g.row('Display'); await g.row('Landscape double page'); await shut(g); };
  let c = await watch(g, two); check(c === '[]', `${n}: none as two pages come side by side (${c})`);
  const size = (width, height) => g.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
  c = await watch(g, async () => { await size(834, 1194); await sleep(900); await size(1194, 834); await sleep(900); }); check(c === '[]', `${n}: none as the iPad is turned (${c})`);
  c = await watch(g, () => g.turn('on')); check(c === '[[0,1]]', `${n}: and one as the two are turned (${c})`); await two(); await sleep(600);
  // Beside the score the page number lies over the page, and over the curl.
  await g.go('More'); await g.row('Score beside the part'); await sleep(2500);
  const over = await g.ev(`(async () => { document.querySelector('.dir-part-reader-arrow[data-to="on"]').click(); for (let i = 0; i < 20 && !document.querySelector('.dir-part-reader-curl'); i++) await new Promise(requestAnimationFrame); const e = document.querySelector('.dir-part-reader-curl'); if (!e) return 'no curl'; e.style.pointerEvents = 'auto'; const c = e.getBoundingClientRect(), b = [...document.querySelectorAll('.dir-part-reader-float *')].map(x => [x, x.getBoundingClientRect()]).find(([, r]) => r.width > 20 && r.width < 200 && r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top); if (!b) return 'nothing floats there'; const x = (Math.max(b[1].left, c.left) + Math.min(b[1].right, c.right)) / 2, y = (Math.max(b[1].top, c.top) + Math.min(b[1].bottom, c.bottom)) / 2; return document.elementFromPoint(x, y)?.closest('.dir-part-reader-curl') ? 'under the curl' : 'over'; })()`);
  check(over === 'over', `${n}: beside the score, what floats over the page stays over it (${over})`); await g.done();
  // The half goes, and nobody turned.
  g = await open(834, 1194, { half: true }); await g.turn('on'); const d = await dot(g), low = await g.spot(0.5, 0.995);
  c = await watch(g, () => g.slide(d, [d[0], low[1]])); check(c === '[]' && !await g.ev(`!!document.querySelector('${DOT}')`), `${n}: none as the line is dropped at the foot (${c})`);
  await settings(g); await g.row('Half turn on this page'); await shut(g); await sleep(500); await g.turn('on');
  c = await watch(g, async () => { await settings(g); await g.row('Half turn on this page'); await shut(g); }); check(c === '[]', `${n}: none as this page's half turn is switched off (${c})`);
  await settings(g); await g.row('Half turn on this page'); await shut(g); await sleep(500); await g.turn('on');
  c = await watch(g, async () => { await settings(g); await g.row('Half-page turn'); await shut(g); }); check(c === '[]', `${n}: nor as all are (${c})`);
  await settings(g); await g.row('Half-page turn'); await shut(g); await sleep(500); await g.turn('on'); c = await watch(g, () => g.turn('back')); check(c === '[[0,0.5]]', `${n}: and a half turned back does, on its own side (${c})`);
  await g.key('Home', 36); await sleep(900); await g.turn('on'); c = await watch(g, () => g.key('Home', 36)); check(c === '[[0,0.5]]', `${n}: so does one that Home takes off (${c})`); await g.done();
  // A half shows, zoomed: the next page comes at its top, and all that is in sight is new.
  g = await open(834, 1194, { half: true }); await g.turn('on'); const mid = await g.spot(0.5, 0.3); for (let i = 0; i < 2; i++) { await g.touch('touchStart', [mid]); await g.touch('touchEnd', []); await sleep(60); } await sleep(900);
  const was = await g.says(), big = await g.ev(`${AREA}.scrollHeight - ${AREA}.clientHeight`); c = await watch(g, async () => { for (let i = 0; i < 9 && await g.says() === was; i++) { await g.key('PageDown', 34); await sleep(600); } });
  check(big > 50 && await g.says() !== was && c === '[[0,1]]', `${n}: from a half, zoomed, the whole of what is in sight curls (${c})`); await g.done();
  // A turn whose page is not drawn yet when Crop opens: no curl comes over the Crop screen, and none later.
  g = await open(834, 1194, {}); await g.go('More'); await g.row('Edition'); await g.send('Emulation.setCPUThrottlingRate', { rate: 6 }); const w0 = await g.ev(`${CANVAS}.width`); await g.send('Emulation.setDeviceMetricsOverride', { width: 822, height: 1182, deviceScaleFactor: 2, mobile: true });
  c = await watch(g, () => g.ev(`(async () => { const r = document.querySelector('.dir-part-reader'), c = ${CANVAS}; for (let i = 0; i < 900 && c.width === ${w0}; i++) await new Promise(f => setTimeout(f, 5)); r.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })); await new Promise(f => setTimeout(f, 0)); ${ROW('Crop')}.click(); await new Promise(f => setTimeout(f, 2500)); })()`));
  const inCrop = await g.ev(`!!document.querySelector('.crop-mode')`), lateBy = await g.ev(`${CANVAS}.dataset.waitMs`); await g.send('Emulation.setCPUThrottlingRate', { rate: 1 }); check(inCrop && +lateBy > 0 && c === '[]', `${n}: none over Crop, opened before the page was drawn (${lateBy} ms; ${c})`); await g.done();
  // Two presses before the page after the half was drawn: all of it is new.
  g = await open(834, 1194, { half: true }); await g.turn('on'); await g.send('Emulation.setCPUThrottlingRate', { rate: 6 }); const wide = await g.ev(`${CANVAS}.width`); await g.send('Emulation.setDeviceMetricsOverride', { width: 822, height: 1182, deviceScaleFactor: 2, mobile: true });
  c = await watch(g, () => g.ev(`(async () => { const r = document.querySelector('.dir-part-reader'), c = ${CANVAS}, k = () => r.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true })); for (let i = 0; i < 900 && c.width === ${wide}; i++) await new Promise(f => setTimeout(f, 5)); k(); await new Promise(f => setTimeout(f, 0)); k(); await new Promise(f => setTimeout(f, 2500)); })()`));
  check(c === '[[0,1]]' && / page 2 of /.test(await g.says()) && /top of the next page/.test(await g.live()), `${n}: two presses in one go curl the whole page (${c})`); await g.done();
}

/** Two fingers: in as far as MAX_ZOOM, for no more canvas than at 2 (#reader-zoom-far); under full size the page gives and springs back (#reader-pinch-small). */
async function pinch(w, h, less = false) {
  const name = `pinch, ${w} by ${h}${less ? ', less motion' : ''}`, g = await open(w, h, { less }), full = await g.sheet(), mid = [w / 2, h / 2];
  const two = d => [[mid[0], mid[1] - d / 2], [mid[0], mid[1] + d / 2]];
  const fingers = async (from, to, hold) => { await g.touch('touchStart', [two(from)[0]]); await g.touch('touchStart', two(from)); for (let i = 1; i <= 10; i++) { await g.touch('touchMove', two(from + ((to - from) * i) / 10)); await sleep(16); } await hold?.(); await g.touch('touchEnd', []); };
  const small = () => g.ev(`(() => { const e = document.querySelector('.dir-part-reader-page'); return [e.style.transform, e.hasAttribute('data-glide'), e.getAnimations().map(a => a.transitionProperty).join()]; })()`);
  // Smaller than it fits.
  await g.ev(`(() => { const e = document.querySelector('.dir-part-reader-page'); window.shrunk = 0; new MutationObserver(() => { if (/scale/.test(e.style.transform)) window.shrunk++; }).observe(e, { attributes: true, attributeFilter: ['style'] }); })()`);
  let down = null; await fingers(300, 90, async () => { down = await g.sheet(); await g.shot(`pinched-small${less ? '-less' : ''}`); });
  const going = await small(); await sleep(600); const rest = await g.sheet(), after = await small();
  if (less) check(Math.abs(down[2] - full[2]) < 1 && !await g.ev('window.shrunk'), `${name}: the page stays as it is, at every moment`);
  else {
    check(down[2] < full[2] * 0.9 && down[2] >= full[2] * 0.74 && Math.abs(down[1] + down[3] / 2 - full[1] - full[3] / 2) < full[3] * 0.08, `${name}: it gives a little, where the fingers are (${Math.round(down[2])} of ${Math.round(full[2])})`);
    check(going[1] && going[2] === 'transform', `${name}: and springs back (${going})`);
  }
  check(rest.every((x, i) => Math.abs(x - full[i]) < 1) && !after[0] && !after[1], `${name}: to where it was, with nothing left on it (${rest.map(Math.round)}; ${after})`);
  // A line begun while it springs lies under the pen.
  if (!less) {
    await g.go('Mark'); await sleep(500); const was = await g.sheet(), to = [0.3, 0.3];
    await fingers(300, 90); const a = [was[0] + was[2] * to[0], was[1] + was[3] * to[1]];
    await g.slide(a, [a[0] + 60, a[1]]); const m = (await g.marks()).at(-1);
    check(m && Math.abs(m.pts[0] / 612 - to[0]) < 0.02 && Math.abs(m.pts[1] / 792 - to[1]) < 0.02, `${name}: a line begun as it springs back is where it was drawn (${m && [(m.pts[0] / 612).toFixed(2), (m.pts[1] / 792).toFixed(2)]})`);
    await g.go('Done'); await sleep(900);
  }
  // Bigger: how far, and what it costs.
  const cost = () => g.ev(`window.sheets().reduce((n, c) => n + c.width * c.height, 0) / 1e6`), at = [], fit = (await g.sheet())[2]; // a mark made has given the top bar one button more
  for (const [from, to] of [[100, 200], [100, 400]]) {
    await g.ev('window.peak = 0'); await fingers(from, to); await sleep(2500);
    const s = await g.sheet(); at.push({ z: s[2] / fit, page: await g.ev(`${CANVAS}.width * ${CANVAS}.height / 1e6`), all: await cost(), peak: await g.ev('window.peak / 1e6') });
  }
  await g.shot('zoomed-most');
  const [b, c] = at, say = o => `${o.z.toFixed(2)} times: the page ${o.page.toFixed(1)}, all ${o.all.toFixed(1)}, at most ${o.peak.toFixed(1)} million pixels`;
  check(Math.abs(c.z - 4.5) < 0.03, `${name}: two fingers go to four and a half times (${c.z.toFixed(2)})`);
  check(c.page <= 4096 * 4096 / 1e6 && c.all < 75, `${name}: ${say(b)}; ${say(c)}`);
  await g.done();
}

/** Two pages side by side, one page a turn (#reader-single), and Slow scroll (#reader-scroll-first): each by its row in Settings. */
async function pairs(w, h) {
  const name = `two pages, ${w} by ${h}`, g = await open(w, h);
  const set = async (page, row) => { await g.go('More'); await g.row('Settings'); await g.row(page); const off = await g.ev(`!!${ROW(row)}?.disabled`); if (!off) await g.row(row); await shut(g); await sleep(900); return !off; };
  check(!await set('Page turn', 'One page at a time'), `${name}: with one page showing, One page at a time cannot be tapped`);
  await set('Display', 'Landscape double page');
  const nos = async () => (await g.says()).match(/pages? (\d+)(?: and (\d+))? of/).slice(1).filter(Boolean).join(), walk = async (to, n) => { const out = [await nos()]; for (let i = 0; i < n; i++) { await g.turn(to, 700); out.push(await nos()); } return out.join(' '); };
  const two = await walk('on', 1); check(two === '1,2 3,4' || two === '1,2 3', `${name}: two at a time (${two})`); await g.turn('back');
  const right = await g.look();
  check(await set('Page turn', 'One page at a time'), `${name}: now it can`);
  const on = await walk('on', 1); check(on === '1,2 2,3', `${name}: one at a time (${on})`);
  const left = await g.look(), half = (l, from) => Array.from({ length: 60 }, (_, y) => l.slice(y * 40 + from, y * 40 + from + 20)).flat(), far = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;
  check(far(half(right, 20), half(left, 0)) < 4 && far(half(right, 0), half(left, 0)) > 2, `${name}: the page at the right is now at the left (${far(half(right, 20), half(left, 0)).toFixed(1)}, against ${far(half(right, 0), half(left, 0)).toFixed(1)})`);
  await g.shot('one-at-a-time');
  const back = await walk('back', 1); check(back === '2,3 1,2', `${name}: and back the same way (${back})`);
  await set('Display', 'Landscape double page'); await set('Display', 'Fit width');
  const took = () => g.ev(`new Promise(done => { const a = ${AREA}, from = a.scrollTop; let t0 = 0, last = from, still = 0; const f = t => { const y = a.scrollTop; if (y !== from && !t0) t0 = t; still = t0 && y === last ? still + 1 : 0; last = y; if (still > 4) done(t - t0); else requestAnimationFrame(f); }; requestAnimationFrame(f); document.querySelector('.dir-part-reader-arrow[data-to="on"]').click(); setTimeout(() => done(0), 4000); })`);
  const quick = await took(); await g.key('PageUp', 33); await sleep(900);
  await set('Page turn', 'Slow scroll'); const slow = await took();
  check(quick > 200 && quick < 500 && slow > 1000 && slow < 1600, `${name}: Slow scroll takes its time (${Math.round(quick)} ms, then ${Math.round(slow)} ms)`);
  const a = await g.says(); for (let i = 0; i < 6 && await g.says() === a; i++) { await g.key('PageDown', 34); await sleep(60); }
  await sleep(700); check(await g.says() !== a, `${name}: quick presses still get to the next page at once`);
  await g.done();
}

/** How long from a press to the page on the screen, with the pages ahead ready. The processor is slowed four times. */
async function time() {
  for (const half of [false, true]) {
    const g = await open(834, 1194, { half }); await sleep(3000); await g.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const ms = await g.ev(`(async () => { const out = []; for (let i = 0; i < 24; i++) {
      const c = ${CANVAS}, k = Math.floor(i / 3) % 2 ? 'ArrowLeft' : 'ArrowRight';
      out.push(await new Promise(r => { const t0 = performance.now(), o = new MutationObserver(() => { o.disconnect(); requestAnimationFrame(() => { const m = new MessageChannel(); m.port1.onmessage = () => r(performance.now() - t0); m.port2.postMessage(0); }); }); o.observe(document.querySelector('.dir-part-reader'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label'] }); document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); setTimeout(() => r(NaN), 2500); }));
      await new Promise(r => setTimeout(r, 1500)); } return out; })()`);
    const ok = ms.filter(Number.isFinite).sort((a, b) => a - b); console.log(`time ${half ? 'half turns' : 'whole turns'}: middle ${ok[ok.length >> 1].toFixed(0)} ms, slowest tenth ${ok[Math.floor(ok.length * 0.9)].toFixed(0)} ms, of ${ok.length}`); await g.done();
  }
}

const jobs = { pinch: () => pinch(834, 1194).then(() => pinch(375, 812)).then(() => pinch(834, 1194, true)), pairs: () => pairs(1194, 834), curl: () => curl(834, 1194).then(() => curl(375, 812)).then(turnsOnly), half: () => half(834, 1194).then(() => half(375, 812)), hands: () => hands(834, 1194).then(() => words(834, 1194)).then(() => words(375, 812)).then(() => words(744, 1133)).then(() => words(1194, 834)), tall: () => tall(1194, 834).then(() => tall(812, 375)), glides: () => glides(1194, 834).then(() => glides(812, 375)), time };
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
