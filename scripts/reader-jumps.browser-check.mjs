#!/usr/bin/env node
/**
 * The Jump screen (#reader-jumps) in a real Chrome with touches, on its harness. By hand, under a minute.
 *
 *   node scripts/reader-jumps.browser-check.mjs [--url http://localhost:5175] [--shots <folder>]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5800 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'jumps-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function open(w, h, query = '') {
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  // A phone on its side has its camera at one end, and iOS keeps clear of both.
  if (h < 500) await send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return; await sleep(50); } check(false, `waited in vain for ${what}`); };
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const mid = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const tap = async at => { const xy = typeof at === 'string' ? await mid(at) : at; if (!xy) { check(false, `there is ${at}`); return; } await touch('touchStart', [xy]); await touch('touchEnd', []); await sleep(80); };
  const drag = async (a, b) => { await touch('touchStart', [a]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[a[0] + ((b[0] - a[0]) * i) / 10, a[1] + ((b[1] - a[1]) * i) / 10]]); await sleep(8); } await touch('touchEnd', []); await sleep(80); };
  /** A place on one of the two pictures, 0 to 1 each way. */
  const on = async (side, x, y) => { const r = await ev(`(() => { const r = document.querySelectorAll('.place-page')[${side}].getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`); return [r[0] + r[2] * x, r[1] + r[3] * y]; };
  const ready = () => until(`document.querySelectorAll('.place-page[aria-busy="false"]').length === 2`, 30_000);
  const key = async k => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: { ArrowRight: 39, Escape: 27, Delete: 46, Tab: 9 }[k] }); await sleep(60); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  await send('Page.navigate', { url: `${base}/scripts/reader-jumps-harness.html${query}` });
  await until(`document.querySelector('.place-mode')`, 40_000); await ready(); await sleep(450);
  return { ev, until, touch, tap, drag, mid, on, ready, key, shot, done: () => raw('Target.closeTarget', { targetId }) };
}
const TICK = '.place-tick', saved = g => g.ev('window.t.saved'), says = g => g.ev(`document.querySelector('.place-said').textContent`);
const near = (a, b, d = 4) => Math.abs(a - b) <= d;

/** At one size: place both spots, drag one, save. */
async function place(w, h) {
  const g = await open(w, h, '?none'), name = `${w} by ${h}`, BOX = `JSON.stringify([...document.querySelectorAll('.place-page')].map(b => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.width]; }))`, still = await g.ev(BOX);
  const fits = await g.ev(`(() => { const out = [...document.querySelectorAll('.place-mode button:not(.place-middle), .place-slide input, .place-page')].filter(b => { const r = b.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }); const [a, b] = [...document.querySelectorAll('.place-page')].map(x => x.getBoundingClientRect()); return { out: out.length, w: Math.round(a.width), h: Math.round(a.height), shape: a.width / a.height, over: b.top >= a.bottom, beside: b.left >= a.right }; })()`);
  check(!fits.out && near(fits.shape, 612 / 792, 0.01) && (w < 560 && h > w ? fits.over : fits.beside), `${name}: everything is on the screen, the pages whole and ${fits.over ? 'one over the other' : 'side by side'} (${JSON.stringify(fits)})`);
  await g.tap('.place-round[aria-label="Help"]');
  check(await g.ev(`!!document.querySelector('.place-help')`) && await g.ev(BOX) === still, `${name}: Help opens over the pages and moves nothing`);
  await g.tap('.place-round[aria-label="Help"]');
  await g.tap(await g.on(0, 0.8, 0.4));
  check((await says(g)).startsWith('Now tap the To page'), `${name}: after the From spot it asks for the To`);
  await g.tap(TICK);
  check(await saved(g) === null && /Jump 1 has no To spot/.test(await says(g)) && await g.ev(`(() => { const s = document.querySelector('.place-said'); return s.scrollHeight <= s.clientHeight + 1; })()`), `${name}: the tick keeps no half jump, and says which spot is missing`);
  await g.tap('.place-side:nth-child(2) .place-slide button:last-child'); await g.ready();
  await g.tap(await g.on(1, 0.2, 0.3));
  check(await g.ev(BOX) === still && await g.ev(`(() => { const s = document.querySelector('.place-said'); return s.scrollHeight <= s.clientHeight + 1; })()`), `${name}: nothing said or placed moves the music, and the words fit`);
  const s = await g.mid('.place-side:nth-child(2) .place-at[data-on] .place-spot'), t = await g.on(1, 0.5, 0.6);
  // Taken hold of off its middle: it must not jump to the finger.
  await g.drag([s[0] + 6, s[1] + 6], [t[0] + 6, t[1] + 6]);
  await g.shot(`${w}x${h}`);
  await g.tap(TICK);
  const [j] = await saved(g) ?? [];
  const px = 612 / fits.w;
  check(j && j.p === 2 && near(j.x, 490, 2 * px) && near(j.y, 317, 2 * px) && j.to.p === 3 && near(j.to.x, 306, 2 * px) && near(j.to.y, 475, 2 * px), `${name}: the spots are kept where they were put and dragged (${JSON.stringify(j)})`);
  check(await g.ev('window.t.lost') === 0, `${name}: no touch was cancelled`);
  await g.done();
}

async function pairs() {
  const g = await open(834, 1194);
  check(await g.ev(`document.querySelectorAll('.place-list button').length`) === 3 && await g.ev(`document.querySelectorAll('.place-side:first-child .place-spot').length`) === 2, 'two jumps: two buttons and New jump, both From spots on their page');
  // A stray tap: another jump begins, and no finished one moves.
  await g.tap(await g.on(0, 0.3, 0.2));
  check(await g.ev(`document.querySelectorAll('.place-list button').length`) === 4 && await g.ev(`document.querySelectorAll('.place-side:first-child .place-spot').length`) === 3, 'a tap beside a finished jump begins another');
  await g.tap('.place-side:first-child .place-x');
  await g.tap('.place-side:first-child .place-spot[data-i="1"]'); await g.ready();
  check(await g.ev(`document.querySelector('.place-side:nth-child(2) h3').textContent`) === 'To page 1', 'a tap on the other spot takes that jump in hand, and its To page comes up');
  const s = await g.mid('.place-side:first-child .place-at[data-on] .place-spot');
  await g.drag(s, [-300, s[1]]);
  await g.shot('edge');
  check(await g.ev(`(() => { const r = document.querySelector('.place-side:first-child .place-at[data-on] .place-x').getBoundingClientRect(); return r.left >= 0; })()`), 'at the left edge the red x is still on the screen');
  // The slider: the bubble while it moves, the page as it lifts.
  const r = await g.ev(`(() => { const r = document.querySelector('.place-slide input').getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; })()`), at = n => [r[0] + 13 + ((r[2] - 26) * (n - 1)) / 11, r[1]];
  await g.touch('touchStart', [at(2)]); await g.touch('touchMove', [at(4)]); await g.touch('touchMove', [at(7)]); await sleep(60);
  check(await g.ev(`document.querySelector('.place-slide output')?.textContent`) === 'Page 7' && await g.ev(`document.querySelector('.place-side h3').textContent`) === 'From page 2', 'the bubble says the page under the finger, and the picture waits');
  await g.shot('slider');
  await g.touch('touchMove', [at(2)]); await g.touch('touchEnd', []); await sleep(60);
  check(!await g.ev(`!!document.querySelector('.place-slide output')`), 'slid there and back: the bubble goes');
  await g.touch('touchStart', [at(2)]); await g.touch('touchMove', [at(4)]); await g.touch('touchMove', [at(7)]);
  await g.touch('touchEnd', []); await g.ready();
  check(await g.ev(`document.querySelector('.place-side h3').textContent`) === 'From page 7' && !await g.ev(`!!document.querySelector('.place-slide output')`), 'the page changes as the finger lifts');
  await g.tap('.place-side:nth-child(2) .place-x');
  check(await g.ev(`document.querySelectorAll('.place-list button').length`) === 2, 'the red x takes the whole jump off');
  await g.tap(TICK);
  const l = await saved(g);
  check(l?.length === 1 && l[0].p === 2 && l[0].x === 500 && l[0].to.p === 9, `the other jump is as it was (${JSON.stringify(l)})`);
  await g.done();
}

async function ways() {
  let g = await open(1194, 834);
  await g.tap('.place-pill'); await g.tap('.place-round');
  check(await saved(g) === null && await g.ev('window.t.closed') === 1, 'Delete all, then X: nothing is saved');
  await g.ev(`document.querySelector('button').click()`); await g.ready(); await sleep(400);
  await g.tap('.place-pill'); await g.tap(TICK);
  check((await saved(g))?.length === 0, 'Delete all, then the tick: no jumps');
  await g.done();
  g = await open(1194, 834);
  await g.ev(`document.querySelector('.place-at[data-on] .place-spot').focus()`); await g.key('ArrowRight'); await g.key('ArrowRight'); await g.tap(TICK);
  check((await saved(g))?.[0].x === 508, 'the arrow keys move a spot');
  await g.done();
  // A jump taken off while a finger holds a spot: the finger lets go of it.
  g = await open(834, 1194);
  for (const press of ['.place-at[data-on] .place-x', '.place-pill']) {
    const s = await g.mid('.place-side:first-child .place-at[data-on] .place-spot') ?? await g.mid('.place-side:first-child .place-spot');
    await g.touch('touchStart', [s]); await g.touch('touchMove', [[s[0] + 20, s[1]]]); await g.ev(`document.querySelector('${press}').click()`); await g.touch('touchMove', [[s[0] + 60, s[1] + 60]]); await g.touch('touchEnd', []); await sleep(60);
    if (press.endsWith('x')) { const n = await g.ev(`JSON.stringify([...document.querySelectorAll('.place-side:first-child .place-at')].map(a => a.style.left))`); check(n === '["49.0196%"]', `the other jump did not move (${n})`); }
  }
  await g.tap(TICK); check((await saved(g))?.length === 0, 'Delete all under a held finger'); await g.done();
  g = await open(1194, 834, '?none');
  await g.ev(`document.querySelector('.place-middle').focus()`); await g.ev(`document.querySelector('.place-middle').click()`); await sleep(80);
  check(await g.ev(`document.activeElement.className`) === 'place-spot', 'the spot put in the middle has the focus'); await g.done();
  g = await open(1194, 834); await g.key('Escape');
  check(await g.ev('window.t.closed') === 1, 'Escape closes it, and saves nothing'); await g.done();
  g = await open(1194, 834, '?short'); await g.tap(TICK);
  check(await saved(g) === null && /Jump 1 has no To spot/.test(await says(g)), 'a To page that is gone is asked for again'); await g.done();
  g = await open(1194, 834, '?one&none'); await g.tap(await g.on(0, 0.5, 0.9)); await g.tap(await g.on(1, 0.5, 0.1)); await g.tap(TICK);
  check((await saved(g))?.[0]?.to.p === 1, 'a jump within one page'); await g.done();
  // Two fingers: the second does not take the spot from the first.
  g = await open(834, 1194, '?none&first=5'); const a = await g.on(0, 0.3, 0.3), b = await g.on(0, 0.4, 0.4), c = await g.on(1, 0.8, 0.8);
  await g.touch('touchStart', [a]); await g.touch('touchStart', [a, c]); await g.touch('touchMove', [b, c]); await g.touch('touchEnd', []); await sleep(80);
  check(await g.ev(`document.querySelectorAll('.place-spot').length`) === 1, 'a second finger places nothing while the first drags');
  await g.tap(await g.on(1, 0.5, 0.5)); await g.shot('book'); await g.tap(TICK);
  const j = (await saved(g))?.[0]; check(j?.p === 2 && near(j.x, 245, 4) && near(j.y, 317, 4), `in a concert book the page kept is the part's own (${JSON.stringify(j)})`); await g.done();
}

try {
  if (server) for (let i = 0; i < 300; i++) { if (await fetch(`${base}/scripts/reader-jumps-harness.html`).then(r => r.ok, () => false)) break; await sleep(100); }
  await place(834, 1194); // alone first: the server makes the page's parts ready once
  await Promise.all([[1194, 834], [744, 1133], [375, 812]].map(s => place(...s)));
  await Promise.all([place(812, 375), place(320, 568), pairs(), ways()]);
  check(!errors.length, `no error on the page ${errors.join('\n')}`);
} finally {
  await Promise.race([raw('Browser.close'), sleep(2000)]); p.kill(); if (server) try { process.kill(-server.pid); } catch { /* gone */ }
  await sleep(200); try { rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome still letting go */ }
}
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
