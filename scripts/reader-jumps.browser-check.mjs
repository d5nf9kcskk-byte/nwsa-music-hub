#!/usr/bin/env node
/**
 * The Jump and Smart buttons screens (#reader-jumps) in a real Chrome with touches, on its harness, then both in the reader itself on the
 * AISO fixtures. By hand, about three minutes.
 *
 *   node scripts/reader-jumps.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--only screen|labels|named|smart|reader|gestures]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { PAST_FRONT } from './reader-past-front.mjs';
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
  const tap = async at => { const xy = typeof at === 'string' ? await mid(at) : at; if (!xy) { check(false, `there is ${at}`); return; } await touch('touchStart', [xy]); await touch('touchEnd', []); await sleep(80); };
  const drag = async (a, b) => { await touch('touchStart', [a]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[a[0] + ((b[0] - a[0]) * i) / 10, a[1] + ((b[1] - a[1]) * i) / 10]]); await sleep(8); } await touch('touchEnd', []); await sleep(80); };
  const on2 = () => mid('.dir-part-reader-page');
  /** A place on one of the two pictures, 0 to 1 each way. */
  const on = async (side, x, y) => { const r = await ev(`(() => { const r = document.querySelectorAll('.place-page')[${side}].getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`); return [r[0] + r[2] * x, r[1] + r[3] * y]; };
  const ready = () => until(`document.querySelector('.place-page') && !document.querySelector('.place-page:not([aria-busy="false"])')`, 30_000);
  const type = async text => { await send('Input.insertText', { text }); await sleep(60); };
  /** A word half made, as a Chinese or Japanese keyboard holds it. `type` makes it whole. */
  const half = async text => { await send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await sleep(60); };
  const key = async k => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: { ArrowRight: 39, PageDown: 34, PageUp: 33, Escape: 27, Delete: 46, Tab: 9, Enter: 13 }[k], ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); await sleep(60); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  const all = { type, half, on2, send, ev, until, touch, tap, drag, mid, on, ready, key, shot, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
  if (first) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: first });
    await send('Page.navigate', { url: `${base}/director?role=member` });
    return all;
  }
  await send('Page.navigate', { url: `${base}/scripts/reader-jumps-harness.html${query}` });
  await until(`document.querySelector('.place-mode')`, 40_000); if (!query.endsWith('&bad')) await ready(); await sleep(450);
  return all;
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

/** The Smart buttons screen at one size: make one, set what it is, drag it, save. */
async function smart(w, h) {
  const g = await open(w, h, '?smart&none'), name = `smart, ${w} by ${h}`, card = () => g.ev(`!!document.querySelector('.smart-card')`);
  const clear = () => g.ev(`(() => { const c = document.querySelector('.smart-card').getBoundingClientRect(), s = document.querySelector('.place-at[data-on]').getBoundingClientRect(); return c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight && (c.bottom <= s.top || c.top >= s.bottom || c.left >= s.right || c.right <= s.left); })()`);
  check(await g.ev(`[...document.querySelectorAll('.place-mode button:not(.place-middle), .place-page')].every(b => { const r = b.getBoundingClientRect(); return r.left > -1 && r.top > -1 && r.right < innerWidth + 1 && r.bottom < innerHeight + 1; })`), `${name}: everything is on the screen`);
  await g.tap(await g.on(0, 0.3, 0.25)); await sleep(320);
  check(await card() && await clear(), `${name}: a tap makes a button, and its card is on the screen and not over it`);
  await g.shot(`smart-${w}x${h}`);
  await g.tap('.smart-card fieldset label:nth-of-type(2)');
  await g.tap('.smart-name input'); await g.type('Coda   slower than this'); await g.ev(`document.querySelector('.smart-tempo input').focus()`); await g.type('144');
  check(await g.ev(`document.querySelector('.smart-label').textContent`) === 'Coda slower th', `${name}: the label shows as it is typed, and no longer than it may be`);
  await g.tap(await g.on(0, 0.9, 0.1));
  check(!await card() && await g.ev(`document.querySelectorAll('.place-spot').length`) === 1, `${name}: a tap beside the card shuts it, and makes no button`);
  for (const y of [0.4, 0.49, 0.55]) { const a = await g.mid('.place-spot'); await g.drag(a, await g.on(0, 0.5, y)); await g.tap('.place-spot'); await sleep(320); check(await clear(), `${name}: at ${y} of the page, the card is not over it`); await g.key('Escape'); await sleep(60); check(!await card() && await g.ev(`!!document.activeElement.closest('.place-spot')`), `${name}: Escape shuts the card alone, and goes back to the button`); }
  const s = await g.mid('.place-spot'), t = await g.on(0, 0.5, 0.8);
  await g.drag([s[0] + 5, s[1] + 5], [t[0] + 5, t[1] + 5]);
  check(!await card(), `${name}: a drag opens no card`);
  await g.tap('.place-spot'); await sleep(320); check(await clear(), `${name}: low on the page, the card is at the top`); await g.shot(`smart-low-${w}x${h}`);
  await g.tap(TICK);
  const [b] = await saved(g) ?? [];
  check(b?.k === 'tempo' && b.bpm === 144 && b.n === 'Coda slower th' && b.p === 2 && near(b.x, 306, 6) && near(b.y, 634, 6), `${name}: kept as it was set and where it was put (${JSON.stringify(b)})`);
  check(await g.ev('window.t.lost') === 0, `${name}: no touch was cancelled`); await g.done();
}
async function smarts() {
  let g = await open(834, 1194, '?smart');
  await g.tap('.place-spot'); await sleep(320); await g.tap('.smart-tempo button'); await g.ev(`document.querySelector('.smart-tempo input').focus()`); for (const d of '400') await g.type(d); await g.tap('.smart-card > header button:last-child'); await g.tap(TICK);
  let l = await saved(g); check(l?.length === 2 && l[0].bpm === 95 && l[0].x === 500 && l[1].p === 9 && l[1].bpm === 60, `one is changed, a tempo out of reach is not kept, and the one on another page is as it was (${JSON.stringify(l)})`); await g.done();
  g = await open(834, 1194, '?smart'); await g.tap('.place-spot'); await sleep(320); await g.tap('.smart-card > header button:first-child'); check(!await g.ev(`!!document.querySelector('.smart-card, .place-spot')`), 'the bin takes it off'); await g.tap('.place-round'); check(await saved(g) === null, 'and X keeps nothing'); await g.done();
  g = await open(834, 1194, '?smart'); const m = await g.mid('.place-spot');
  await g.touch('touchStart', [m]); await g.touch('touchMove', [[m[0] - 40, m[1] + 40]]); await sleep(60); await g.key('Escape'); await sleep(60);
  check(await g.ev(`!!document.querySelector('.place-mode')`), 'Escape in the middle of a drag drops nothing'); await g.touch('touchEnd', []); await g.done();
  g = await open(834, 1194, '?smart&short'); check(/A button was on pages/.test(await says(g)), 'a button on a page that is gone is said'); 
  await g.ev(`document.querySelector('.place-middle').focus()`); await g.ev(`document.querySelector('.place-middle').click()`); await sleep(150);
  check(await g.ev(`!!document.activeElement.closest('.smart-card')`), 'made by a key, its card has the focus'); await g.key('Escape');
  check(await g.ev(`!document.querySelector('.smart-card') && !!document.querySelector('.place-mode')`), 'Escape shuts the card first'); await g.key('Escape'); check(await g.ev('window.t.closed') === 1, 'then the screen'); await g.done();
}

/** A page that does not draw, in a part of one page, where no slider can be moved: Try again draws it, on both screens. */
async function undrawn() {
  for (const query of ['?one&none&bad', '?one&smart&none&bad']) {
    const g = await open(375, 812, query), bad = () => g.ev(`document.querySelectorAll('.place-bad').length`);
    await g.until(`document.querySelector('.place-bad button')`); const n = await bad(); await g.shot(`undrawn${query.replace(/\W/g, '-')}`);
    await g.tap('.place-bad button'); await sleep(900); check(await bad() === n, `${query}: it says so again when it fails again`);
    await g.ev(`CanvasRenderingContext2D.prototype.drawImage = window.was; 0`); for (let i = 0; i < n; i++) { await g.tap('.place-bad button'); await sleep(500); }
    await g.ready(); check(await bad() === 0 && await g.ev(`document.querySelectorAll('.place-spot').length`) === 0, `${query}: Try again draws it, and puts nothing on it`);
    await g.tap(await g.on(0, 0.4, 0.3)); check(await g.ev(`document.querySelectorAll('.place-spot').length`) === 1, `${query}: and then a tap puts a spot there`); await g.done();
  }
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

/** Every label that shows: is it all there, and is any of it wider than its button? */
const LABELS = `[...document.querySelectorAll('.spot-name')].map(n => { const b = n.parentElement.getBoundingClientRect(), all = [...n.children].map(l => { const r = document.createRange(); r.selectNodeContents(l); return r.getBoundingClientRect(); }); return { text: [...n.children].map(l => l.textContent).join('/'), ok: all.every(r => r.left >= b.left - 0.5 && r.right <= b.right + 0.5), px: parseFloat(getComputedStyle(n).fontSize), disc: b.width }; })`;
const LONG = ['Coda', 'Second/ending', 'Dal/segno/al fine'];
/** Labels on the Jump screen at one size: what shows, typing one, and what a tap does then. */
async function labels(w, h) {
  let g = await open(w, h, '?labels'); const name = `labels, ${w} by ${h}`, BOX = `JSON.stringify([...document.querySelectorAll('.place-page')].map(b => b.getBoundingClientRect().toJSON()))`, still = await g.ev(BOX);
  const l = await g.ev(LABELS);
  check(l.length === 8 && l.every(x => x.ok) && LONG.every(t => l.some(x => x.text === t)) && l.some(x => /^[^/]+-\//.test(x.text)), `${name}: each label breaks by itself, and none is wider than its button (${JSON.stringify(l.slice(0, 4))})`);
  await g.shot(`labels-${w}x${h}`); await g.done();
  g = await open(w, h, '?none');
  check(await g.ev(`document.querySelector('.place-name')?.disabled`) === true, `${name}: no jump, no label to type`);
  await g.tap(await g.on(0, 0.5, 0.4)); await g.tap(await g.on(1, 0.5, 0.5)); await g.tap('.place-name');
  check(await g.ev(`document.activeElement.className === 'place-name' && document.activeElement.getBoundingClientRect().bottom < innerHeight * 0.45`), `${name}: a tap opens the label, clear of a keyboard`);
  await g.type('Second   ending'); await g.key('Enter'); await g.type('now');
  check((await g.ev(LABELS)).map(x => x.text).join() === 'Second/ending/now,Second/ending/now', `${name}: it shows as it is typed, at both spots, and Return breaks the line`);
  check(await g.ev(`(() => { const t = document.querySelector('.place-name'); return !!t && t.scrollHeight <= t.clientHeight + 1 && t.clientHeight > 50; })()`) && await g.ev(BOX) === still, `${name}: the box grows to show every line, and the music stays`);
  await g.shot(`labels-type-${w}x${h}`);
  await g.tap(await g.on(0, 0.95, 0.1));
  check(await g.ev(`document.querySelectorAll('.place-side:first-child button.place-spot').length === 1 && document.activeElement.className === 'place-mode'`), `${name}: a tap beside it ends the typing, and begins no jump`);
  check(await g.ev(`document.querySelector('.place-name')?.offsetHeight`) === 44, `${name}: and the box is one line again`); await g.shot(`labels-rest-${w}x${h}`);
  const n = await g.ev(`(() => { const r = document.querySelector('.spot-name')?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.bottom - 3]; })()`) ?? [0, 0], to = await g.on(0, 0.3, 0.2), from = await g.mid('.place-side:first-child .place-spot');
  await g.drag(n, [n[0] + to[0] - from[0], n[1] + to[1] - from[1]]);
  const now = await g.mid('.place-side:first-child .place-spot');
  check(near(now[0], to[0]) && near(now[1], to[1]), `${name}: a drag by the label moves the button`);
  await g.tap('.place-name'); await g.key('Escape');
  check(await g.ev(`!!document.querySelector('.place-mode') && document.activeElement.className === 'place-mode'`), `${name}: Escape leaves the label, and not the screen`);
  check(await g.ev(BOX) === still, `${name}: nothing moved (${still} ${await g.ev(BOX)})`);
  await g.tap(TICK); const [j] = await saved(g) ?? [];
  check(j?.n === 'Second ending\nnow', `${name}: the label is kept (${JSON.stringify(j)})`); await g.done();
  // The box is theirs while they type: a break put in the middle leaves the caret there, and a word half made in Chinese is whole.
  g = await open(w, h, '?none'); await g.tap(await g.on(0, 0.5, 0.4)); await g.tap(await g.on(1, 0.5, 0.5)); await g.tap('.place-name');
  const v = `document.querySelector('.place-name')?.value`;
  await g.type('To the coda'); await g.ev(`document.querySelector('.place-name')?.setSelectionRange(6, 6)`); await g.key('Enter'); await g.type('X');
  check(await g.ev(v) === 'To the\nX coda', `${name}: a break in the middle leaves the caret there (${JSON.stringify(await g.ev(v))})`);
  await g.ev(`document.querySelector('.place-name')?.select()`); await g.half('zhong hua ren min gong he guo'); await g.type('中华人民共和国');
  check(await g.ev(v) === '中华人民共和国', `${name}: Chinese typed by its sound is whole (${await g.ev(v)})`);
  await g.ev(`document.querySelector('.place-name')?.select()`); await g.type('Dal segno al fine'); await g.tap(await g.on(0, 0.95, 0.1));
  // Another right under its label, and then the one with the label in hand again: a finger on the other has the other.
  await g.tap(await g.on(0, 0.15, 0.8)); await g.tap(await g.on(1, 0.15, 0.8)); const a = await g.mid('.place-side:first-child .place-at button.place-spot');
  const under = [a[0], a[1] + await g.ev(`document.querySelector('.place-spot').getBoundingClientRect().height`) + 2];
  await g.drag(await g.mid('.place-side:first-child .place-at[data-on] .place-spot'), under); await g.tap('.place-list > button:first-child');
  check(await g.ev(`document.elementFromPoint(${under[0]}, ${under[1]})?.closest('button')?.dataset.i`) === '1', `${name}: a label never covers the spot under it`);
  await g.done();
}
/** In the reader: shown, pressed by its label, said, shown where it lands, and as it was when the screen is opened again. */
async function named1(w, h) {
  const g = await reader(w, h), name = `a label in the reader, ${w} by ${h}`;
  await menu(g, 'Interactivity', 'Jump'); await g.until(`document.querySelector('.place-mode')`); await g.ready(); await sleep(450);
  const jump = async (x, y, n) => { await g.tap(await g.on(0, x, y)); await g.tap(await g.on(1, x, y)); if (n) { await g.tap('.place-name'); await g.type(n); await g.tap(await g.on(0, 0.02, 0.02)); } };
  await g.tap('.place-side:nth-child(2) .place-slide button:last-child'); await g.ready();
  // Well apart: on a phone the page is small, and a tap near a spot is the spot's.
  await jump(0.2, 0.12, ''); await jump(0.8, 0.12, 'Coda'); await jump(0.4, 0.34, 'Second ending'); await jump(0.85, 0.5, 'Dal segno al fine'); await jump(0.5, 0.92, 'Rindfleischetikettierung');
  await jump(0.3, 0.6, 'To the coda');
  check(await g.ev(`(() => { const r = document.querySelector('.place-list > [aria-pressed="true"]').getBoundingClientRect(); return r.left >= 0 && r.right <= document.querySelector('.place-name')?.getBoundingClientRect().left; })()`), `${name}: the jump the label is for shows in the row`);
  // As near under another as it may be: dragged there.
  await g.drag(await g.mid('.place-side:first-child .place-at[data-on] .place-spot'), await g.on(0, 0.4, 0.43));
  await g.tap('.place-name'); await g.key('Escape');
  // And one right over the low one, whose label goes up.
  await jump(0.15, 0.7, ''); await g.drag(await g.mid('.place-side:first-child .place-at[data-on] .place-spot'), await g.on(0, 0.5, 0.865));
  await g.tap('.place-name'); await g.tap(TICK); await g.until(`!document.querySelector('.place-mode')`); await sleep(400);
  const was = await g.ev(PAGE); await g.key('PageDown'); await sleep(300); const turned = await g.ev(PAGE); await g.key('PageUp'); await sleep(300);
  check(turned !== was && await g.ev(PAGE) === was, `${name}: saved while typing, a pedal turns the page at once`);
  const l = await g.ev(LABELS);
  check(l.length === 5 && l.every(x => x.ok) && LONG.every(t => l.some(x => x.text === t)), `${name}: no label is wider than its button (${JSON.stringify(l)})`);
  await g.shot(`named-${w}x${h}`);
  const page = await g.ev(PAGE), hit = s => `[...document.querySelectorAll('.spot-on')].find(b => b.getAttribute('aria-label')?.startsWith('${s}'))`, tag = s => `[...document.querySelectorAll('.spot-name')].find(b => b.textContent.startsWith('${s}'))`;
  check(/^Second ending, jump to page \d+$/.test(await g.ev(`${hit('Second')}?.getAttribute('aria-label') ?? ''`)), `${name}: a screen reader says it`);
  const own = await g.ev(`[...document.querySelectorAll('.spot-on[aria-label]')].map(b => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.spot-on') === b; }).join()`);
  check(own === Array(7).fill(true).join(), `${name}: a label never covers a button, under it or over it (${own})`);
  await g.ev(`${hit('Dal')}?.scrollIntoView({ block: 'center' })`);
  const on = await g.ev(`(() => { const r = ${tag('Dal')}?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })()`) ?? [0, 0];
  await g.tap(on); await sleep(250);
  check(await g.ev(PAGE) !== page && await g.ev(`document.querySelector('.spot-landed .spot-name')?.textContent`) === 'Dalsegnoal fine', `${name}: a tap on the label jumps, and the landing shows it`);
  await g.shot(`named-land-${w}x${h}`);
  // Performance mode: the same labels, as big, and a tap on one jumps.
  for (let i = 0; i < 12 && await g.ev(PAGE) !== page; i++) { await press(g, 'Previous page'); await sleep(150); }
  await menu(g, 'Performance mode'); await sleep(400);
  const c = await g.ev(LABELS); check(c.length === 5 && c.every(x => x.ok) && LONG.every(t => c.some(x => x.text === t)), `${name}: performance mode shows every label whole (${JSON.stringify(c)})`);
  await g.shot(`named-performance-${w}x${h}`);
  const o = await g.ev(`(() => { const b = ${tag('Dal')}; if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`) ?? [0, 0];
  await g.tap(o); await sleep(300);
  check(await g.ev(PAGE) !== page && await g.ev(`document.querySelector('.spot-landed .spot-name')?.textContent`) === 'Dalsegnoal fine' && await g.ev(`!!document.querySelector('button[title="Locked"]')`), `${name}: performance mode: a tap on the label jumps, and it stays locked`);
  await g.done();
}

// ── In the reader itself ──
const SPOT = '.spot-on:not(.spot-landed)', LAND = '.spot-landed', PAGENO = `document.querySelector('.dir-part-reader-pageno')?.textContent.trim()`;
/** The page in view, said while marking too. */
const PAGE = `document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label')`;
const named = (g, name) => g.ev(`(() => { const e = [...document.querySelectorAll('button')].filter(b => b.offsetWidth && !b.closest('[inert]')).find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)})); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const press = async (g, name) => { for (let i = 0; i < 60; i++) { const a = await named(g, name); if (a) { await sleep(320); await g.tap(await named(g, name)); return; } await sleep(50); } check(false, `there is a button ${name}`); };
const menu = async (g, ...rows) => { await press(g, 'More'); await sleep(350); for (const [i, r] of rows.entries()) if (!rows[i + 1] || !await named(g, rows[i + 1])) await press(g, r); }; // the menu keeps the group that was open
/** A concert opened as a player. `settings`: the reader's own; `keep`: other things kept on the device. */
async function reader(w, h, { settings = { autoHide: false }, keep = {} } = {}) {
  const g = await open(w, h, '', `for (const [k, v] of Object.entries(${JSON.stringify({ 'hub.partReader.hinted': '1', 'hub.partReader.markTip': '1', 'hub.partReader.settings': JSON.stringify(settings), ...keep })})) localStorage.setItem(k, v);`);
  await g.until(`[...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Open all my music'))`, 40_000);
  await g.ev(`[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Open all my music')).click()`);
  await g.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100 && !!document.querySelector('.dir-part-reader-arrow')`, 30_000); await sleep(700);
  await g.ev(PAST_FRONT);
  return g;
}
/** A jump made by hand: From here on the page in view, To there `ahead` pages on. */
async function make(g, from, to, ahead = 1) {
  await menu(g, 'Interactivity', 'Jump'); await g.until(`document.querySelector('.place-mode')`); await g.ready(); await sleep(450);
  await g.tap(await g.on(0, ...from));
  for (let i = 0; i < ahead; i++) { await g.tap('.place-side:nth-child(2) .place-slide button:last-child'); await g.ready(); }
  await g.tap(await g.on(1, ...to)); await g.tap(TICK); await g.until(`!document.querySelector('.place-mode')`); await sleep(120);
}
/** Where a spot's middle is on the whole page it belongs to, 0 to 1. */
const where = (g, sel) => g.ev(`(() => { const s = document.querySelector('${sel}'), b = s?.closest('.dir-part-reader-page')?.getBoundingClientRect(), r = s?.getBoundingClientRect(); return s ? [(r.left + r.width / 2 - b.left) / b.width, (r.top + r.height / 2 - b.top) / b.height] : null; })()`);
const at = (a, x, y, d = 0.02) => !!a && Math.abs(a[0] - x) < d && Math.abs(a[1] - y) < d;
const top = (g, sel) => g.ev(`(() => { const s = document.querySelector('${sel}'), r = s.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.spot-on') === s; })()`);

const see = async g => { await g.ev(`document.querySelector('${SPOT}')?.scrollIntoView({ block: 'center' })`); await sleep(120); }; // sideways a page is read down
async function reads(w, h) {
  const g = await reader(w, h), name = `reading, ${w} by ${h}`, p1 = await g.ev(PAGENO);
  await make(g, [0.3, 0.3], [0.6, 0.7]);
  check(at(await where(g, SPOT), 0.3, 0.3), `${name}: the spot is where it was put (${JSON.stringify(await where(g, SPOT))})`);
  await see(g); check(await top(g, SPOT), `${name}: nothing lies over the spot`);
  await g.shot(`read-${w}x${h}`);
  await g.tap(SPOT); await sleep(200);
  const p2 = await g.ev(PAGENO);
  check(p2 !== p1 && at(await where(g, LAND), 0.6, 0.7), `${name}: a tap goes there, and the landing shows (${p1} to ${p2}, ${JSON.stringify(await where(g, LAND))})`);
  check(await g.ev(`(() => { const r = document.querySelector('${LAND}').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; })()`), `${name}: the landing is on the screen`);
  check(await g.ev(`document.activeElement.className`) === 'dir-part-reader', `${name}: the keys are the reader's, so a pedal turns`);
  await g.shot(`land-${w}x${h}`);
  await g.until(`!document.querySelector('${LAND}')`, 4000);
  for (let i = 0; i < 12 && await g.ev(PAGENO) !== p1; i++) { await press(g, 'Previous page'); await sleep(150); }
  check(await g.ev(PAGENO) === p1, `${name}: a page arrow turns as before`);
  await see(g); await g.tap(SPOT); await sleep(80);
  const fade = await g.ev(`(() => { const s = document.querySelector('${LAND}'), a = s.getAnimations()[0]; a.pause(); return [100, 1700, 2250, 2690].map(t => { a.currentTime = t; return +(+getComputedStyle(s).opacity).toFixed(1); }); })()`);
  check(fade.join() === '1,1,0.5,0', `${name}: the landing is whole for 1.8 s and gone 0.9 s later (${fade})`);
  for (let i = 0; i < 12 && await g.ev(PAGENO) !== p1; i++) { await press(g, 'Previous page'); await sleep(150); }
  check(!await g.ev(`!!document.querySelector('${LAND}')`), `${name}: a turn away takes the landing with it`);
  await g.done();
}
/** Everything that changes how the page lies: trimmed, half turned, zoomed, two at once, marking, concert mode, another piece. */
async function lies() {
  let g = await reader(834, 1194, { keep: { 'hub.partReader.half': '1' } }); const p1 = await g.ev(PAGENO);
  await make(g, [0.3, 0.2], [0.5, 0.2]);
  const whole = await g.mid(SPOT);
  await menu(g, 'Edition', 'Trim margins'); await g.key('Escape'); await sleep(700);
  const cut = await g.mid(SPOT);
  check(cut && (Math.abs(cut[0] - whole[0]) > 4 || Math.abs(cut[1] - whole[1]) > 4) && await top(g, SPOT), `trimmed: the spot moves with its music (${whole} to ${cut})`);
  await g.shot('trimmed');
  await press(g, 'Next page'); await sleep(300);
  check(!await g.ev(`!!document.querySelector('${SPOT}')`), 'half turned: the covered half takes its spot with it');
  await press(g, 'Previous page'); await sleep(300);
  check(await g.ev(`!!document.querySelector('${SPOT}')`), 'and turned back it is there again');
  await press(g, 'Mark'); await sleep(300);
  check(!await g.ev(`!!document.querySelector('${SPOT}')`), 'marking: no spot under the pen'); await press(g, 'Done'); await sleep(300);
  await menu(g, 'Performance mode'); await sleep(300);
  const c1 = await g.ev(PAGE), c = await g.mid(SPOT);
  check(c && await top(g, SPOT), 'performance mode: the jump is there, and nothing lies over it'); await g.shot('performance');
  await g.drag(c, [c[0] + 200, c[1]]); await sleep(900); // back to the concert's own page, and no jump
  check(/ page 1 of /.test(await g.ev(PAGE)) && !await g.ev(`!!document.querySelector('${LAND}')`), 'performance mode: a swipe from it is a swipe');
  for (let n = 0; n < 4 && !await g.ev(`!!document.querySelector('${SPOT}')`); n++) { await g.key('ArrowRight'); await sleep(900); }
  await g.tap(SPOT); await sleep(300); const c2 = await g.ev(PAGE);
  check(c2 !== c1 && await g.ev(`!!document.querySelector('${LAND}') && !!document.querySelector('button[title="Locked"]')`), `performance mode: a tap goes there, and it stays locked (${c1} to ${c2})`);
  await g.key('ArrowRight'); await sleep(900); check(await g.ev(PAGE) === c2, 'performance mode: a pedal turns half a page on from there (half turns are on here)');
  await g.key('ArrowRight'); await sleep(900); const c3 = await g.ev(PAGE);
  check(![c1, c2].includes(c3), `performance mode: and the next press the rest (${c3})`);
  await g.done();
  // Zoomed by two fingers: the spot stays on its music, and the landing is brought to the middle.
  g = await reader(834, 1194); await make(g, [0.5, 0.5], [0.9, 0.9]);
  for (const k of [0]) { const c = await g.on2(); await g.touch('touchStart', [[c[0] - 60, c[1] + 120], [c[0] + 60, c[1] + 120]]); for (let i = 1; i <= 10; i++) { await g.touch('touchMove', [[c[0] - 60 - i * 12, c[1] + 120], [c[0] + 60 + i * 12, c[1] + 120]]); await sleep(16); } await g.touch('touchEnd', []); await sleep(700 + k); }
  const z = await g.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().width`);
  check(z > 1000 && at(await where(g, SPOT), 0.5, 0.5), `zoomed: the spot is on its music (${Math.round(z)} wide, ${JSON.stringify(await where(g, SPOT))})`);
  await g.tap(SPOT); await sleep(300);
  check(await g.ev(`(() => { const r = document.querySelector('${LAND}')?.getBoundingClientRect(); return !!r && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()`), 'zoomed: the landing is brought onto the screen');
  await g.shot('zoomed'); await g.done();
  // A spot at the page's edge half way down, where the page arrow is: both can be pressed.
  g = await reader(375, 812); const b = await g.ev(`(() => { const p = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), a = document.querySelector('.dir-part-reader-arrow[data-to="on"]').getBoundingClientRect(); return [(a.left + a.width / 2 - p.left) / p.width, (a.top + a.height / 2 - p.top) / p.height]; })()`);
  await make(g, [Math.min(b[0], 0.97), b[1]], [0.5, 0.5]); await sleep(400);
  check(await top(g, SPOT) && await g.ev(`(() => { const a = document.querySelector('.dir-part-reader-arrow[data-to="on"]'), r = a.getBoundingClientRect(), s = document.querySelector('${SPOT}').getBoundingClientRect(); return a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && (r.bottom <= s.top || r.top >= s.bottom); })()`), 'a spot where the page arrow is: the arrow makes room');
  await g.shot('arrow'); await g.done();
  return p1;
}

/** What begins on a spot is the page's as much as a tap is the spot's: a pinch, a two-finger tap, a swipe, a Pencil's line. */
async function gestures() {
  const g = await reader(834, 1194), p1 = await g.ev(PAGE), wide = () => g.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().width`);
  await make(g, [0.5, 0.5], [0.5, 0.3]);
  const s = await g.mid(SPOT), was = await wide();
  await g.touch('touchStart', [s]); await g.touch('touchStart', [s, [s[0] + 90, s[1]]]);
  for (let i = 1; i <= 10; i++) { await g.touch('touchMove', [s, [s[0] + 90 + i * 15, s[1]]]); await sleep(16); } await g.touch('touchEnd', []); await sleep(700);
  check(await wide() > was * 1.5 && await g.ev(PAGE) === p1, `a pinch with a finger on a spot zooms, and turns nothing (${Math.round(was)} to ${Math.round(await wide())})`);
  const c = await g.on2(); for (let i = 0; i < 4 && await wide() > was * 1.5; i++) { await g.tap([c[0] + 200, 600]); await g.tap([c[0] + 200, 600]); await sleep(700); } // a slow machine's two taps may be too far apart
  const t = await g.mid(SPOT);
  await g.drag(t, [t[0] - 200, t[1]]); await sleep(300);
  check(await g.ev(PAGE) !== p1 && !await g.ev(`!!document.querySelector('${LAND}')`), 'a swipe from a spot turns the page, and is no jump');
  await press(g, 'Previous page'); await sleep(500);
  await g.touch('touchStart', [t]); await g.touch('touchStart', [t, [t[0] + 120, t[1]]]); await sleep(40); await g.touch('touchEnd', []);
  await g.until(`document.querySelector('[aria-label="Done"], [aria-label^="Done"]')`, 3000);
  check(await g.ev(PAGE) === p1, 'a two-finger tap with one on a spot opens the tools'); await sleep(900); await press(g, 'Done'); await sleep(500);
  // Marking just after a jump: the landing does not come back when it is done.
  await g.tap(SPOT); await sleep(150); await press(g, 'Mark'); await sleep(200); await press(g, 'Done'); await sleep(300);
  check(!await g.ev(`!!document.querySelector('${LAND}')`), 'a landing cut short by marking does not show again');
  await press(g, 'Previous page'); await sleep(500);
  const pen = (type, x, y, buttons = 1) => g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen' });
  const q = await g.mid(SPOT);
  await pen('mousePressed', ...q); await pen('mouseReleased', ...q, 0); await sleep(300);
  check(await g.ev(PAGE) !== p1 && await g.ev(`!!document.querySelector('${LAND}')`), 'a Pencil tap on a spot jumps'); await press(g, 'Previous page'); await sleep(500);
  await pen('mousePressed', ...q); for (let i = 1; i <= 10; i++) { await pen('mouseMoved', q[0] + i * 9, q[1] + i * 3); await sleep(10); } await pen('mouseReleased', q[0] + 90, q[1] + 30, 0); await sleep(500);
  check(await g.ev(PAGE) === p1 && !await g.ev(`!!document.querySelector('${SPOT}')`), 'a Pencil line from a spot is a line, and marking begins');
  await g.shot('pencil'); await g.done();
  // A spot that hangs over the paper's edge: the Pencil presses it there too, and its line from there is nothing, never a turn.
  const w = await reader(1194, 834), first = await w.ev(PAGE), nib = (type, x, y, buttons = 1) => w.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen' });
  await make(w, [0.999, 0.5], [0.5, 0.3]);
  const [ex, ey] = await w.ev(`(() => { const s = document.querySelector('${SPOT}').getBoundingClientRect(); return [s.right - 6, s.top + s.height / 2]; })()`), edge = await w.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().right`);
  check(ex > edge, `the spot hangs over the paper (${Math.round(ex)} past ${Math.round(edge)})`);
  await nib('mousePressed', ex, ey); for (let i = 1; i <= 10; i++) { await nib('mouseMoved', ex - i * 14, ey + i); await sleep(10); } await nib('mouseReleased', ex - 140, ey + 10, 0); await sleep(500);
  check(await w.ev(PAGE) === first && !await w.ev(`!!document.querySelector('${LAND}')`), 'a Pencil line from beside the paper turns nothing, and is no jump');
  await nib('mousePressed', ex, ey); await nib('mouseReleased', ex, ey, 0); await sleep(300);
  check(await w.ev(PAGE) !== first, 'its tap there jumps'); await w.done();
  // The Pencil's touch on a spot is the page's own (Scribble holds back the others), and a line whose lift was never heard presses no spot.
  const f = await reader(834, 1194), was1 = await f.ev(PAGE); await make(f, [0.5, 0.5], [0.5, 0.3]);
  check(await f.ev(`(() => { const s = document.querySelector('${SPOT}'), e = new Event('touchstart', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'changedTouches', { value: [{ touchType: 'stylus' }] }); s.dispatchEvent(e); return e.defaultPrevented; })()`), 'the Pencil on a spot is taken by the page');
  await f.ev(`(() => { const s = document.querySelector('${SPOT}'), r = s.getBoundingClientRect(), c = document.querySelector('.dir-part-reader-page'), nib = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'pen', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y })); nib(s, 'pointerdown', r.left + r.width / 2, r.top + r.height / 2); nib(c, 'pointerdown', r.left - 150, r.top + 150); })()`); await sleep(400);
  check(await f.ev(PAGE) === was1 && !await f.ev(`!!document.querySelector('${LAND}')`), 'a lift that was never heard presses no spot'); await f.done();
}

/** Smart buttons while they read: one starts and stops the click, one only changes its tempo, and the jumps stay. */
async function clicks() {
  const g = await reader(834, 1194), p1 = await g.ev(PAGE), beat = () => g.ev(`(() => { const s = document.querySelector('.dir-part-reader-switch[aria-label="Metronome click"]'); return s.getAttribute('aria-checked') + ' ' + document.querySelector('.dir-part-reader-metro b').textContent; })()`);
  await make(g, [0.8, 0.2], [0.5, 0.2]);
  await menu(g, 'Interactivity', 'Smart buttons'); await g.until(`document.querySelector('.place-mode')`); await g.ready(); await sleep(450);
  const put = async (x, y, kind, n, bpm) => { await g.tap(await g.on(0, x, y)); await sleep(320); if (kind) await g.tap('.smart-card fieldset label:nth-of-type(2)'); await g.tap('.smart-name input'); await g.type(n); await g.ev(`document.querySelector('.smart-tempo input').focus()`); await g.type(bpm); await g.tap('.smart-card > header button:last-child'); await sleep(80); };
  await put(0.3, 0.3, 0, 'Allegro', '132'); await put(0.6, 0.3, 1, 'Meno', '88'); await put(0.3, 0.6, 0, '', '100');
  await g.tap(TICK); await g.until(`!document.querySelector('.place-mode')`); await sleep(300);
  check(await g.ev(`[...document.querySelectorAll('.spot-on')].map(s => s.dataset.k).sort().join()`) === 'jump,metro,metro,tempo', 'the smart buttons are on the music, and the jump is still there'); await g.shot('smart-read');
  const one = n => `.spot-on[aria-label*="${n}"]`, was = await beat();
  await g.tap(one('Tempo 88')); await sleep(400); check(await beat() === 'false 88', `the tempo button changes the tempo and starts nothing (${was} to ${await beat()})`);
  await g.tap(one('132')); await g.until(`document.querySelector('.dir-part-reader-switch[aria-label="Metronome click"]').getAttribute('aria-checked') === 'true'`, 8000); await sleep(300);
  check(await beat() === 'true 132' && await g.ev(`document.querySelector('${one('132')}').getAttribute('aria-pressed')`) === 'true' && await g.ev(PAGE) === p1, `the metronome button starts it at its tempo, and turns nothing (${await beat()})`); await g.shot('smart-on');
  await g.tap(one('Metronome at 100')); await sleep(400); check(await beat() === 'true 100', `another tempo while it runs (${await beat()})`);
  await g.tap(one('Tempo 88')); await sleep(400); check(await beat() === 'true 88', 'the tempo button while it runs');
  await g.tap(one('Metronome at 100')); await sleep(300); await g.tap(one('Metronome at 100')); await sleep(400); check(await beat() === 'false 100', 'pressed again at its own tempo, it stops');
  await menu(g, 'Performance mode'); await sleep(300);
  check(await g.ev(`[...document.querySelectorAll('.spot-on')].map(s => s.dataset.k).join()`) === 'jump', 'performance mode: the jump alone, and no metronome button'); await g.done();
}

/** Two pages at once, a single part, and a jump in a later piece of the book. */
async function more() {
  let g = await reader(1194, 834); await menu(g, 'Settings', 'Display');
  await g.shot('display'); await press(g, 'Landscape double page'); await g.key('Escape'); await sleep(700);
  await make(g, [0.4, 0.4], [0.5, 0.5]);
  check(await g.ev(`document.querySelectorAll('${SPOT}').length`) === 1 && await top(g, SPOT), 'two pages at once: the spot is there once');
  const wide = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return r.width > r.height; })()`);
  check(wide && at(await where(g, SPOT), 0.2, 0.4, 0.03), `two pages at once: on the left page (${JSON.stringify(await where(g, SPOT))})`);
  await g.tap(SPOT); await sleep(250); check(await g.ev(`!!document.querySelector('${LAND}')`), 'two pages at once: the landing shows'); await g.shot('two'); await g.done();
  g = await reader(834, 1194); await press(g, 'Next piece'); await sleep(400);
  const p1 = await g.ev(PAGENO); await make(g, [0.5, 0.4], [0.5, 0.6], 0);
  await g.tap(SPOT); await sleep(250);
  check(await g.ev(PAGENO) === p1 && at(await where(g, LAND), 0.5, 0.6), 'the second piece of a book: a jump within its page');
  await press(g, 'Previous piece'); await g.until(`!document.querySelector('.spot-on')`, 3000); check(true, 'and the first piece has none of it'); await g.done();
}

try {
  if (server) for (let i = 0; i < 300; i++) { if (await fetch(`${base}/scripts/reader-jumps-harness.html`).then(r => r.ok, () => false)) break; await sleep(100); }
  const only = arg('--only');
  if (!only || only === 'screen') {
    await place(834, 1194); // alone first: the server makes the page's parts ready once
    await Promise.all([[1194, 834], [744, 1133], [375, 812]].map(s => place(...s)));
    await Promise.all([place(812, 375), place(320, 568), pairs(), ways(), undrawn()]);
  }
  if (!only || only === 'labels') {
    await labels(834, 1194);
    await Promise.all([labels(1194, 834), labels(744, 1133), labels(375, 812), labels(812, 375), labels(320, 568)]);
  }
  if (!only || only === 'named') {
    await named1(834, 1194);
    await Promise.all([named1(1194, 834), named1(744, 1133), named1(375, 812)]);
  }
  if (!only || only === 'smart') {
    await smart(834, 1194);
    await Promise.all([smart(375, 812).then(() => smart(1194, 834)), smart(812, 375).then(smarts), smart(320, 568).then(() => smart(375, 667))]);
    await Promise.all([smart(590, 834).then(() => smart(390, 664)), smart(744, 910)]);
  }
  if (!only || only === 'reader') {
    await (await reader(834, 1194)).done(); // alone first, again
    await Promise.all([reads(834, 1194).then(() => reads(812, 375)), reads(375, 812).then(more), lies()]);
  }
  if (!only || only === 'gestures') await Promise.all([gestures(), clicks()]);
  check(!errors.length, `no error on the page ${errors.join('\n')}`);
} finally {
  await Promise.race([raw('Browser.close'), sleep(2000)]); p.kill(); if (server) try { process.kill(-server.pid); } catch { /* gone */ }
  await sleep(200); try { rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome still letting go */ }
}
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
