#!/usr/bin/env node
/**
 * Page turns in the reader itself (#reader-half-split, #reader-scroll-first), in a real Chrome with touches: a concert's whole
 * book open as a player has it. By hand, about two minutes. The small page's own check is reader-turns.browser-check.mjs.
 *
 *   node scripts/reader-turns-reader.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--only half|tall|time]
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
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

const CANVAS = `document.querySelector('.dir-part-reader-page canvas[role="img"]')`, AREA = `document.querySelector('.dir-part-reader-area')`, DOT = '.dir-part-reader-split-dot', MARK = `document.querySelector('.dir-part-reader-scrollmark')`;
const BUTTON = n => `[...document.querySelectorAll('.dir-part-reader button, .dir-app button')].filter(b => b.offsetWidth && !b.closest('[inert]')).find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`;
const ROW = n => `[...document.querySelectorAll('.dir-part-reader-row')].find(b => b.textContent.trim() === ${JSON.stringify(n)})`;

/** The reader, open on a concert's book at its first music page. `half`: half turns are on. `less`: reduced motion. */
async function open(w, h, { half = false, less = false } = {}) {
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
  const has = { 'hub.partReader.hinted': '1', 'hub.partReader.markTip': '1', 'hub.fixture.apart': '1', 'hub.partReader.settings': '{"autoHide":false}', ...(half ? { 'hub.partReader.half': '1' } : {}) };
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify(has)})) localStorage.getItem(k) ?? localStorage.setItem(k, v);` });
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

const jobs = { half: () => half(834, 1194).then(() => half(375, 812)), tall: () => tall(1194, 834).then(() => tall(812, 375)), time };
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
