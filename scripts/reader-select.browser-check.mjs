#!/usr/bin/env node
/**
 * Select, two fingers, Paste at the touch and words typed on the page (#reader-select-menu, #reader-twist, #reader-paste-here,
 * #reader-page-text) in a real Chrome, on the AISO fixtures, with a finger, a Pencil and a palm. By hand, a minute or two.
 *
 *   node scripts/reader-select.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--size 834x1194] [--only turns|far|run|picture]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boxOf, decodePts } from '../src/director/member/markings.ts';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5800 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'select-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Fetch.requestPaused') void noSeat(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

/** The sample player leads the flutes; `noSeat` is the same one who leads nobody, by the sample data as the page asks for it. */
async function noSeat({ params, sessionId }) {
  const was = await (await fetch(params.request.url)).text(), body = was.replace(/principals: \[\s*\{\s*section: ['"]Flute['"],\s*personnelId: ['"]fx-p02['"]\s*\}\s*\]/, 'principals: []');
  if (body === was) check(false, 'the sample data still has the seat this check takes away');
  await raw('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from(body).toString('base64') }, sessionId);
}

/** The reader, marking, on a whole concert as a player. `hide`: with the bars hiding by themselves, as a player has them. */
async function open(w, h, hide = false, seat = true) {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1'); localStorage.setItem('hub.partReader.settings', '{"autoHide":${hide}}'); } catch { /* Chrome's own error page, before the server answers, has no storage */ }` });
  if (!seat) await send('Fetch.enable', { patterns: [{ urlPattern: '*/fixturesAdult.ts*' }] });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } check(false, `waited in vain for ${what}`); return false; };
  const FIND = name => `[...(document.querySelector('.dir-part-reader') ?? document).querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  /** A button pressed with a finger, brought into sight first (the tools scroll on a phone). */
  const tap = async name => {
    const at = await ev(`(() => { const b = ${FIND(name)}; if (!b) return null; b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!at) { check(false, `there is a button ${name}`); return; }
    await touch('touchStart', [at]); await touch('touchEnd', []); await sleep(120);
  };
  const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  const finger = async (a, b, mid) => { const l = line(a, b); await touch('touchStart', [l[0]]); for (const q of l.slice(1)) { await touch('touchMove', [q]); await sleep(8); } await mid?.(); await touch('touchEnd', []); await sleep(120); };
  const pen = async (a, b, seen = 'null') => { await ev(`(async () => { const c = document.querySelector('.dir-part-reader-page canvas'), l = ${JSON.stringify(line(a, b))}, f = (t, [x, y]) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 77, isPrimary: true, pointerType: 'pen', pressure: 0.5, buttons: 1, clientX: x, clientY: y }));
    f('pointerdown', l[0]); for (const q of l.slice(1)) { f('pointermove', q); await new Promise(r => setTimeout(r, 8)); } await new Promise(r => setTimeout(r, 60)); window.seen = ${seen}; f('pointerup', l.at(-1)); })()`); await sleep(120); return ev('window.seen'); };
  /** Every mark kept and not erased, oldest first. */
  const marks = async () => Object.values(JSON.parse(await ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`))).flatMap(d => Object.values(d)).flatMap(d => Object.entries(d.strokes ?? {})).filter(([, s]) => s && !s.x).map(([k, s]) => ({ id: k, ...s })).sort((a, b) => a.t - b.t);
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  const start = async () => {
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await until(FIND('Open all my music'), 40_000);
  await ev(`${FIND('Open all my music')}.click()`);
  await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1500);
  if (await ev(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`)) { await touch('touchStart', [[w / 2, h / 2]]); await touch('touchEnd', []); await sleep(600); }
  // The concert's own sheet is first, and takes no marks (#concert-front).
  for (let n = 0; n < 20 && !await ev(`!!document.querySelector('[aria-label^="Page 2"][aria-current]')`); n++) { await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`); await sleep(500); }
  await tap('Mark'); await until(FIND('Done marking')); await sleep(300);
  };
  await start();
  const page = await ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), t = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(); return { l: Math.max(r.left, 0), t: Math.max(r.top, 0), r: Math.min(r.right, innerWidth), b: Math.min(r.bottom, t.top > innerHeight / 2 ? t.top : innerHeight) }; })()`);
  const on = (x, y) => [page.l + (page.r - page.l) * x, page.t + (page.b - page.t) * y];
  return { start, ev, until, tap, finger, pen, touch, marks, line, shot, send, on, FIND, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}

const MENU = `document.querySelector('.dir-part-reader-selmenu')`, HELD = `document.querySelector('.dir-part-reader-held')`;
const mid = s => { const b = boxOf([s]); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }, wide = s => { const b = boxOf([s]); return b.x1 - b.x0; };
/** Is every corner of the menu on the page's free space, clear of the tools and of what it is for? */
const CLEAR = `(() => { const r = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, m = r(${MENU}), t = r(document.querySelector('.dir-part-reader-bar')), h = r(${HELD}), hit = (a, b) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;
  return { on: m[0] >= 0 && m[1] >= 0 && m[2] <= innerWidth && m[3] <= innerHeight, tools: !hit(m, t), marks: !hit(m, h), m: m.map(Math.round), h: h.map(Math.round), t: t.map(Math.round) }; })()`;
const LOOK = `(() => { const e = document.querySelector('.dir-part-reader-page canvas').getBoundingClientRect(); return [e.left, e.top, e.width].map(Math.round).join(); })()`;

async function run(w, h) {
  const g = await open(w, h), at = `${w} by ${h}`, last = async () => (await g.marks()).at(-1), n = async () => (await g.marks()).length;
  /** The box of what is held, on the screen. */
  const box = () => g.ev(`(() => { const r = ${HELD}?.getBoundingClientRect(); return r ? [r.left, r.top, r.right, r.bottom] : null; })()`);
  const two = async (a0, b0, a1, b1, seen) => { const A = g.line(a0, a1), B = g.line(b0, b1); await g.touch('touchStart', [A[0]]); await g.touch('touchStart', [A[0], B[0]]); for (let i = 1; i < A.length; i++) { await g.touch('touchMove', [A[i], B[i]]); await sleep(12); } const r = seen && await g.ev(seen); await g.touch('touchEnd', [B.at(-1)]); await g.touch('touchEnd', []); await sleep(250); return r; };
  const dab = async p => { await g.touch('touchStart', [p]); await g.touch('touchEnd', []); await sleep(200); };
  /** A button of the blue menu, by its name there. */
  const menu = async name => { const q = await g.ev(`(() => { const b = [...(${MENU}?.querySelectorAll('button') ?? [])].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim() === ${JSON.stringify(name)}), r = b?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`); if (q) await dab(q); else check(false, `${at}: the menu has ${name}`); };
  const start = await n();

  // ── Held: the menu, out of the way while it is dragged ──
  await g.finger(g.on(0.4, 0.4), g.on(0.55, 0.45));
  await g.tap('Select');
  // ── The lasso (#reader-lasso): its dashes run, it stays round the marks, they turn darker, and it goes with them ──
  {
    const ink = `(() => { const c = document.querySelector('.dir-part-reader-ink'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i] * (765 - d[i - 1] - d[i - 2] - d[i - 3]) / 765; return s; })()`;
    const live = `(() => { const c = document.querySelectorAll('.dir-part-reader-ink')[1], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) s = (s * 31 + i) % 1e9; return s; })()`;
    const poly = `${HELD}?.querySelector('polygon')?.getBoundingClientRect()`, inkWas = await g.ev(ink), was = (await last()).pts;
    const ring = Array.from({ length: 25 }, (_, i) => g.on(0.475 + 0.13 * Math.cos((i * Math.PI) / 12), 0.425 + 0.07 * Math.sin((i * Math.PI) / 12)));
    await g.touch('touchStart', [ring[0]]); for (const q of ring.slice(1)) { await g.touch('touchMove', [q]); await sleep(8); }
    const l0 = await g.ev(live); await sleep(90); const l1 = await g.ev(live); await g.shot(`${at}-lasso`); await g.touch('touchEnd', []); await sleep(200);
    check(l0 !== l1, `${at}: the lasso's dashes run while the finger is still`);
    const p0 = await g.ev(`(r => r && [r.left, r.top, r.width, r.height])(${poly})`), want = [g.on(0.345, 0)[0], g.on(0, 0.355)[1], g.on(0.605, 0)[0] - g.on(0.345, 0)[0], g.on(0, 0.495)[1] - g.on(0, 0.355)[1]];
    check(!!p0 && p0.every((v, i) => Math.abs(v - want[i]) < 6), `${at}: the line drawn stays round the marks (${p0?.map(Math.round)}, drawn ${want.map(Math.round)})`);
    const dark = await g.ev(ink); check(dark > inkWas * 1.01 && (await last()).pts === was, `${at}: the marks taken are darker, and nothing is written (${Math.round(inkWas)}, ${Math.round(dark)})`);
    await g.shot(`${at}-lassoed`);
    // Taken hold of inside the line, but off the marks' own box.
    await g.finger(g.on(0.475, 0.365), [g.on(0.475, 0.365)[0] + 20, g.on(0.475, 0.365)[1] + 40]);
    const p1 = await g.ev(`(r => r && [r.left, r.top])(${poly})`); check((await last()).pts !== was && !!p1 && Math.abs(p1[0] - p0[0] - 20) < 4 && Math.abs(p1[1] - p0[1] - 40) < 4, `${at}: a drag anywhere inside it moves the marks and the line (${p1?.map(Math.round)})`);
    await g.tap('Undo'); check((await last()).pts === was, `${at}: and one Undo puts them back`);
    // A new colour shows at once on a mark that is held: nothing of the old one lies over it.
    await menu('Color'); await menu('Red'); await sleep(300);
    const red = await g.ev(`(() => { const c = document.querySelector('.dir-part-reader-ink'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let black = 0, red = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) d[i - 3] > 120 ? red++ : black++; return { black, red }; })()`);
    check(red.red > 50 && !red.black, `${at}: held and given another colour, it has that colour (${JSON.stringify(red)})`);
    await g.tap('Undo'); await sleep(200);
    await dab(g.on(0.2, 0.7)); { const now = await g.ev(ink), still = await g.ev(`!!${HELD}`); check(!still && Math.abs(now - inkWas) < (dark - inkWas) / 3, `${at}: let go, they look as they did (${Math.round(inkWas)}, ${Math.round(now)}, held ${still})`); }
  }
  await dab(g.on(0.475, 0.425));
  check(await g.ev(`!!${HELD} && !!${MENU} && !${HELD}.dataset.loop`), `${at}: a tap takes the mark, and its menu comes`);
  let c = await g.ev(CLEAR);
  check(c.on && c.tools && c.marks, `${at}: the menu is on the screen, clear of the tools and of the marks ${JSON.stringify(c)}`);
  await g.shot(`${at}-menu`);
  const page = await g.ev(LOOK), a = await last(); let b = await box();
  const gone = { at: null };
  const from = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  await g.finger(from, [from[0] + 40, from[1] + 60], async () => { gone.at = await g.ev(`({ menu: !!${MENU}, x: ${HELD}.getBoundingClientRect().left })`); });
  check(!gone.at.menu && Math.abs(gone.at.x - b[0] - 40) < 4, `${at}: while it is dragged the menu is away and the outline goes along (${JSON.stringify(gone.at)}, from ${b[0]})`);
  const moved = await last(), b2 = await box();
  check(mid(moved)[1] > mid(a)[1] && Math.abs(b2[0] - b[0] - 40) < 4 && await g.ev(`!!${MENU}`), `${at}: it is kept where it was let go, and the menu is back`);
  await g.tap('Undo'); check((await last()).pts === a.pts, `${at}: one Undo puts it back`);

  // ── Two fingers on it size and turn it; the page stays ──
  await dab(g.on(0.475, 0.425)); b = await box();
  const [mx, my] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const was = await last(), live = await two([mx - 25, my], [mx + 25, my], [mx - 50, my - 50], [mx + 50, my + 50], `({ menu: !!${MENU}, w: ${HELD}.getBoundingClientRect().width })`);
  const big = await last();
  check(wide(big) !== wide(was) && big.pts !== was.pts && !live.menu, `${at}: two fingers on it size and turn it (${Math.round(wide(was))} to ${Math.round(wide(big))} wide)`);
  check(await g.ev(LOOK) === page, `${at}: and the page stays as it was`);
  check(await g.ev(`!!${HELD}`), `${at}: it is still held`);
  await g.tap('Undo'); check((await last()).pts === was.pts, `${at}: one Undo takes back the whole of it`);
  // One finger above the other, clear of the menu; and with the upper one on the menu, the lower one does nothing to the page.
  await dab(g.on(0.475, 0.425)); b = await box();
  { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, at0 = `document.querySelector('.dir-part-reader-at').textContent`;
    await two([x, y - 44], [x, y + 44], [x - 40, y - 44], [x + 40, y + 44]); check((await last()).pts !== was.pts, `${at}: one finger above the other turns it`); await g.tap('Undo'); check((await last()).pts === was.pts, `${at}: and one Undo turns it back`);
    if (!await g.ev(`!!${HELD}`)) await dab(g.on(0.475, 0.425));
    const m = (await g.ev(CLEAR)).m, top = [m[0] + 6, (m[1] + m[3]) / 2], no = await g.ev(at0), low = g.line([x + 60, y + 150], [x - 190, y + 150]);
    await g.touch('touchStart', [top]); await g.touch('touchStart', [top, low[0]]); for (const q of low) { await g.touch('touchMove', [top, q]); await sleep(8); } await g.touch('touchEnd', [top]); await g.touch('touchEnd', []); await sleep(500);
    check(await g.ev(at0) === no && await g.ev(LOOK) === page && (await last()).pts === was.pts, `${at}: a finger on the menu and one on the page: the page stays (${no}, ${await g.ev(at0)})`); }
  // One finger moves it, a second joins: the move goes on as part of the same.
  await dab(g.on(0.475, 0.425)); b = await box();
  { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, d = g.line([x - 20, y], [x - 20, y + 90]), m0 = mid(await last());
    await g.touch('touchStart', [d[0]]); for (const q of d) { await g.touch('touchMove', [q]); await sleep(8); }
    await g.touch('touchStart', [d.at(-1), [x + 20, y + 90]]); await sleep(60); await g.touch('touchEnd', [d.at(-1)]); await g.touch('touchEnd', []); await sleep(250);
    const b3 = await box(); check(mid(await last())[1] > m0[1] && Math.abs(b3[1] - b[1] - 90) < 12 && await g.ev(LOOK) === page, `${at}: a second finger that joins a move does not undo it (${Math.round(b3[1] - b[1])} of 90)`);
    await g.tap('Undo'); check((await last()).pts === was.pts, `${at}: and it is one Undo`); }
  // Off it, they zoom the page.
  await dab(g.on(0.475, 0.425));
  const p0 = g.on(0.3, 0.75), p1 = g.on(0.6, 0.75), pts = (await last()).pts;
  await two([p0[0] + 30, p0[1]], [p1[0] - 30, p1[1]], [p0[0] - 40, p0[1]], [p1[0] + 40, p1[1]]);
  check(await g.ev(LOOK) !== page && (await last()).pts === pts, `${at}: two fingers anywhere else zoom the page and change no mark`);
  await sleep(500); await g.shot(`${at}-zoomed`);
  c = await g.ev(`${HELD} && ${MENU} ? ${CLEAR} : null`); check(!!c && c.on && c.tools, `${at}: zoomed, the menu is still on the screen`);
  await two([p0[0] - 40, p0[1]], [p1[0] + 40, p1[1]], [p0[0] + 45, p0[1]], [p1[0] - 45, p1[1]]); await sleep(400);
  await g.ev(`document.querySelector('.dir-part-reader-area')?.scrollTo(0, 0)`);

  // ── Copy, and Paste where the page is touched ──
  if (!await g.ev(`!!${HELD}`)) await dab(g.on(0.475, 0.425));
  await menu('Copy'); check(await g.ev(`!!document.querySelector('.dir-part-reader-copied')`), `${at}: "Copied" is said`);
  const count = await n(), to = g.on(0.5, 0.7);
  await dab(to);
  check(await g.ev(`!!document.querySelector('.dir-part-reader-pastehere')`), `${at}: a tap on bare music offers Paste`);
  await g.ev(`document.querySelector('.dir-part-reader-pastehere button').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))`); // an iPad's own click, after that tap
  check(await n() === count && await g.ev(`!!document.querySelector('.dir-part-reader-pastehere')`), `${at}: and pastes nothing until Paste is pressed`);
  await g.shot(`${at}-paste`);
  await g.tap('Paste');
  const put = await box();
  check(await n() === count + 1 && !!put && Math.hypot((put[0] + put[2]) / 2 - to[0], (put[1] + put[3]) / 2 - to[1]) < 8, `${at}: it is pasted round the touch and held (${put?.map(Math.round)}, touched ${to.map(Math.round)})`);
  await dab(g.on(0.2, 0.75)); await g.tap('Close');
  check(await n() === count + 1 && await g.ev(`!document.querySelector('.dir-part-reader-pastehere')`), `${at}: its X shuts it and pastes nothing`);
  // At the page's corner: whole, not squashed.
  await dab(g.on(0.02, 0.3)); if (await g.ev(`!!document.querySelector('.dir-part-reader-pastehere')`)) { await g.tap('Paste'); check(Math.abs(wide(await last()) - wide(was)) < 0.5 && Math.min(...decodePts((await last()).pts)) >= 0, `${at}: at the edge it is pasted whole, on the page`); await g.shot(`${at}-edge`); await menu('Delete'); } else check(false, `${at}: Paste is offered at the edge`);
  // The menu's other acts.
  await dab(to); await g.shot(`${at}-again`); if (await g.ev(`!!${MENU}`)) {
    await menu('More'); await g.shot(`${at}-more`); await menu('Duplicate'); check(await n() === count + 2, `${at}: Duplicate adds one`);
    await menu('Color'); await g.shot(`${at}-colors`); await menu('Red'); check((await last()).color !== a.color, `${at}: a color for it`);
    await menu('Delete'); check(await n() === count + 1 && await g.ev(`!${HELD}`), `${at}: Delete takes it`);
    await dab(to); await menu('Cut'); check(await n() === count, `${at}: Cut takes it`);
  } else check(false, `${at}: a tap takes what was pasted`);

  // ── Words typed on the page ──
  await g.tap('Text'); const tx = g.on(0.25, 0.62), BOX = `document.querySelector('.dir-part-reader-typing textarea')`;
  await dab(tx);
  check(await g.ev(`!!${BOX} && document.activeElement === ${BOX}`), `${at}: Text, and a tap puts a box on the page with the keyboard in it`);
  check(await g.ev(`parseFloat(getComputedStyle(${BOX}).fontSize) >= 16`), `${at}: in letters an iPhone does not zoom at`);
  await g.send('Input.insertText', { text: 'watch me p' }); await g.shot(`${at}-typing`); const tall = await g.ev(`${BOX}.closest('label').getBoundingClientRect().height`);
  check(await g.ev(`${BOX}.value`) === 'watch me p' && await n() === count, `${at}: what is typed is in it, no key is the reader's, and nothing is kept yet`);
  const keepIt = async () => { await g.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 4 }); await sleep(250); };
  const onBar = async sel => { const q = await g.ev(`(() => { const b = document.querySelector('.dir-part-reader-textbar ${sel}'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); await dab(q); };
  await onBar('button[title="Done"]');
  let words = await last();
  check(await n() === count + 1 && words.s === 'watch me p' && await g.ev(`!!${HELD} && !!${MENU} && !${BOX}`), `${at}: Done beside them keeps them, held, with the menu`);
  b = await box(); await g.shot(`${at}-words`);
  await g.finger([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], [(b[0] + b[2]) / 2 + 30, (b[1] + b[3]) / 2 + 30]);
  check((await last()).pts !== words.pts && await n() === count + 1, `${at}: held words are moved with the Text tool still in hand`);
  words = await last(); b = await box();
  // A whole tap, with the mouse press a browser sends after it, 7px above them (the outline may be taller than they are): it opens them, and that press does not shut them.
  await g.send('Input.synthesizeTapGesture', { x: Math.round((b[0] + b[2]) / 2), y: Math.round((b[1] + b[3] - tall) / 2 - 7), gestureSourceType: 'touch' }); await sleep(500);
  check(await g.ev(`${BOX}?.value === 'watch me p' && document.activeElement === ${BOX}`), `${at}: a tap just above them opens them, and its own mouse press leaves the keyboard up`);
  await keepIt();
  await dab([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  check(await g.ev(`${BOX}?.value`) === 'watch me p', `${at}: a tap on them opens them to be changed`);
  await g.ev(`${BOX}.setSelectionRange(99, 99)`); await g.send('Input.insertText', { text: '!' }); // the caret is where the tap was
  await dab(g.on(0.8, 0.3));
  check((await last()).s === 'watch me p!' && await n() === count + 1, `${at}: a touch beside them keeps the change and starts nothing else`);
  await g.tap('Undo'); check((await last()).s === 'watch me p', `${at}: one Undo`);
  // A turn keeps what was typed.
  await dab(g.on(0.7, 0.2)); await g.send('Input.insertText', { text: 'dim.' });
  await g.ev(`${g.FIND('Next page')}.click()`); await sleep(500);
  check((await g.marks()).some(m => m.s === 'dim.'), `${at}: a turn keeps what was being typed`);
  await g.ev(`${g.FIND('Previous page')}.click()`); await sleep(600);
  await dab(g.on(0.7, 0.15)); await g.send('Input.insertText', { text: 'no' }); await g.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(200);
  check(!(await g.marks()).some(m => m.s === 'no') && await g.ev(`!!document.querySelector('.dir-part-reader')`), `${at}: Escape drops it, and the part stays open`);
  // ── More than one line, and their size and colour while typing ──
  {
    const c0 = await n(), setSize = async v => { await g.ev(`(() => { const i = document.querySelector('.dir-part-reader-textbar input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${v}'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(120); };
    const inHand = () => g.ev(`document.activeElement === ${BOX}`), view = await g.ev(LOOK);
    await dab(g.on(0.2, 0.56)); await g.send('Input.insertText', { text: 'first line' });
    await g.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await sleep(80); await g.send('Input.insertText', { text: 'and two' });
    check(await g.ev(`${BOX}.value`) === 'first line\nand two' && await n() === c0, `${at}: Return begins a line (${JSON.stringify(await g.ev(`${BOX}?.value`))})`);
    const fit = await g.ev(`(() => { const s = document.querySelector('.dir-part-reader-textbar'), r = s.getBoundingClientRect(), w = ${BOX}.getBoundingClientRect(), b = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(); return { on: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, clear: r.bottom <= w.top || r.top >= w.bottom, small: [...s.querySelectorAll('button, input')].filter(x => x.getBoundingClientRect().height < 43.5).length, seen: [...s.querySelectorAll('input, button[title="Done"], button[aria-pressed]')].every(x => { const q = x.getBoundingClientRect(), x0 = q.left + q.width / 2; return x0 < r.left || x0 > r.right || s.contains(document.elementFromPoint(x0, q.top + q.height / 2)); }), whole: ${BOX}.scrollHeight <= ${BOX}.clientHeight + 1 }; })()`);
    check(fit.on && fit.clear && !fit.small && fit.seen && fit.whole, `${at}: their size and colours are on the screen, beside them, big enough to tap, and every line shows (${JSON.stringify(fit)})`);
    await onBar('[aria-label="Blue"]'); check(await inHand() && await g.ev(`${BOX}.value`) === 'first line\nand two', `${at}: a colour tapped leaves the keyboard up`);
    await setSize(20); await g.shot(`${at}-two-lines`); check(await g.ev(LOOK) === view, `${at}: and the page has not moved`);
    await keepIt(); let m = await last(); check(await n() === c0 + 1 && m.s === 'first line\nand two' && m.w === 20 && m.color === 'b', `${at}: both lines are kept, at that size and colour (${m.w}, ${m.color})`);
    b = await box(); await g.shot(`${at}-two-lines-kept`); await dab([(b[0] + b[2]) / 2, b[3] - 12]);
    check(await g.ev(`${BOX}?.value`) === 'first line\nand two', `${at}: a tap on the second line opens them`);
    await keepIt(); check(JSON.stringify(await last()) === JSON.stringify(m), `${at}: opened and kept with nothing changed, nothing is written`);
    b = await box(); await dab([(b[0] + b[2]) / 2, b[3] - 12]); await onBar('[aria-label="Red"]'); await setSize(15); const up = await inHand(); await g.ev(`${BOX}.setSelectionRange(99, 99)`); await g.send('Input.insertText', { text: '!' }); await keepIt();
    check(up, `${at}: the keyboard is still up after the colour and the size`); const now = await last(); check(now.s === 'first line\nand two!' && now.w === 15 && now.color === 'r' && now.pts === m.pts, `${at}: words, size and colour of words that were there (${JSON.stringify(now.s)}, ${now.w}, ${now.color})`);
    await g.tap('Undo'); m = await last(); check(m.s === 'first line\nand two' && m.w === 20 && m.color === 'b', `${at}: in one Undo`);
    // Near the right edge: on to the next line, where the box broke it, and all of it on the page.
    await dab(g.on(0.8, 0.5)); await g.send('Input.insertText', { text: 'watch the podium at the change of time' }); await sleep(100); const rows = await g.ev(`Math.round(${BOX}.clientHeight / parseFloat(getComputedStyle(${BOX}).fontSize) / 1.2)`);
    await g.shot(`${at}-wrapped`); await keepIt(); m = await last(); b = await box(); const sheet = [g.on(0, 0), g.on(1, 1)];
    check(m.s.split('\n').length === rows && rows > 1 && m.s.replace(/\n/g, ' ') === 'watch the podium at the change of time', `${at}: a long line goes on below as it did in the box (${JSON.stringify(m.s)}, ${rows})`);
    // As wide as its longest line is drawn: the outline is a guess, and may hang over a little.
    const r = boxOf([m]), px = (b[2] - b[0] - b[3] + b[1]) / (r.x1 - r.x0 - r.y1 + r.y0), long = px * await g.ev(`(() => { const c = document.createElement('canvas').getContext('2d'); c.font = '${m.w}px Helvetica, Arial, sans-serif'; return Math.max(...${JSON.stringify(m.s.split('\n'))}.map(l => c.measureText(l).width)); })()`);
    check(b[0] + long <= sheet[1][0] + 8 && b[3] <= sheet[1][1] + 8, `${at}: and is whole on the page (${b.map(Math.round)}, the page to ${sheet[1].map(Math.round)})`); await g.shot(`${at}-wrapped-kept`);
    // Narrow letters: the guess a mark's box is made of runs off the page, the words do not, and they stay where they were typed.
    const thin = 'still '.repeat(14).trim(), spot = g.on(0.1, 0.66); await dab(spot); await g.send('Input.insertText', { text: thin }); await sleep(100); await keepIt(); m = await last(); b = await box();
    check(m.s === thin && Math.abs(b[0] - spot[0]) < 12, `${at}: words that fit stay where they were typed (${Math.round(b[0])}, typed at ${Math.round(spot[0])})`); await g.tap('Undo');
  }

  // ── The Pencil, and the hand that holds it ──
  await g.tap('Select');
  b = (await dab(g.on(0.475, 0.425)), await box());
  if (!b) check(false, `${at}: the line is taken again`); else {
    const line = (await g.marks()).find(m => m.pts === a.pts), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    await g.pen([cx, cy], [cx + 30, cy + 30]);
    check((await g.marks()).find(m => m.id === line.id).pts !== line.pts, `${at}: the Pencil drags what is held`);
    const pen = (await g.marks()).map(m => m.pts).join();
    await two([cx - 10, cy], [cx + 40, cy + 30], [cx - 12, cy + 2], [cx + 42, cy + 32]);
    check((await g.marks()).map(m => m.pts).join() === pen, `${at}: a hand that rests on it just after changes nothing`);
    await sleep(1500);
    b = await box();
    if (b) { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; await two([x - 25, y], [x + 25, y], [x - 45, y], [x + 45, y]); check((await g.marks()).map(m => m.pts).join() !== pen, `${at}: two fingers still size it where a Pencil is used`); } else check(false, `${at}: it is still held after the Pencil`);
  }
  // A hand laid down right after a Pencil line, and kept there: the other hand's finger still turns the page.
  { const no = () => g.ev(`document.querySelector('.dir-part-reader-at').textContent`), was = await no(), rest = g.on(0.8, 0.75), l = g.line(g.on(0.75, 0.5), g.on(0.25, 0.5));
    await g.pen(g.on(0.3, 0.2), g.on(0.5, 0.2)); await g.touch('touchStart', [rest]); await sleep(700);
    await g.touch('touchStart', [rest, l[0]]); for (const q of l) { await g.touch('touchMove', [rest, q]); await sleep(8); } await g.touch('touchEnd', [rest]); await g.touch('touchEnd', []); await sleep(600);
    check(await no() !== was, `${at}: a finger turns the page while the hand of a Pencil rests on it (${was}, ${await no()})`); }
  await g.shot(`${at}-end`);
  check(start >= 0 && !errors.length, `${at}: no error on the page ${errors.join(' ').slice(0, 300)}`);
  await g.done();
}

/** A picture: turned by two fingers, one Undo, copied to another page, in the saved file as on the screen; and hidden layers. */
/** The tools stay open over a turn (#reader-turn-marking). */
async function turns(w, h) {
  const g = await open(w, h, false, false), at = `${w} by ${h}`, no = () => g.ev(`document.querySelector('.dir-part-reader-at').textContent`);
  await g.tap('Select'); const p0 = await no();
  const held = `${g.FIND('Select')}?.getAttribute('aria-pressed') === 'true' && !!${g.FIND('Done marking')}`;
  await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`); await sleep(900);
  const p1 = await no(); check(p1 !== p0 && await g.ev(held), `${at}: a pedal turns the page, and the tools stay with the same one in hand (${p0}, ${p1})`);
  await g.ev(`${g.FIND('Next page')}.click()`); await sleep(900);
  check(await no() !== p1 && await g.ev(held), `${at}: so does the page arrow (${await no()})`);
  await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`); await sleep(900); check(await no() === p1, `${at}: and a pedal goes back`);
  // A panel that is open shuts with the turn, by pedal and by End and Home.
  const TRAY = `!!document.querySelector('.dir-part-reader-tray:not([data-open="off"])')`;
  for (const key of ['ArrowRight', 'Home', 'End']) {
    await g.tap('Stamps'); await sleep(300); const was = await no(), up = await g.ev(TRAY); await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }))`); await sleep(900);
    check(up && !await g.ev(TRAY) && await no() !== was && await g.ev(`!!${g.FIND('Done marking')}`), `${at}: ${key} with the stamps open turns the page and shuts them (${was}, ${await no()})`);
    if (key === 'Home') { await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`); await sleep(900); }
  }
  // One shape with a lasso round it shows its handles and no line: a touch out there is not for it.
  await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))`); await sleep(900); await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`); await sleep(900);
  await g.tap('Shapes'); await sleep(400); await g.ev(`[...document.querySelectorAll('.dir-part-reader-shapecard button')].find(b => b.getAttribute('aria-label') === 'Line').click()`); await sleep(200); await g.tap('Shapes'); await sleep(400);
  await g.finger(g.on(0.35, 0.45), g.on(0.65, 0.45)); const shape = JSON.stringify((await g.marks()).at(-1)); await g.tap('Select'); await g.touch('touchStart', [g.on(0.02, 0.03)]); await g.touch('touchEnd', []); await sleep(200);
  const ring = Array.from({ length: 25 }, (_, i) => g.on(0.5 + 0.3 * Math.cos((i * Math.PI) / 12), 0.45 + 0.2 * Math.sin((i * Math.PI) / 12)));
  await g.touch('touchStart', [ring[0]]); for (const q of ring.slice(1)) { await g.touch('touchMove', [q]); await sleep(8); } await g.touch('touchEnd', []); await sleep(200);
  const took = await g.ev(`!!${HELD} && !${HELD}.querySelector('polygon')`); await g.finger(g.on(0.5, 0.3), g.on(0.55, 0.34));
  check(took && !!shape && JSON.stringify((await g.marks()).at(-1)) === shape, `${at}: a shape taken by the lasso is not moved by a drag far from it (${took}, ${shape})`);
  await g.done();
}
/** A file for the reader's own picker: red, its top fifth blue, so a turn can be seen. `big`: slow to make small. */
const giveTo = (g, big) => g.ev(`(async () => { const c = document.createElement('canvas'); c.width = ${big ? 6000 : 400}; c.height = ${big ? 4000 : 300}; const x = c.getContext('2d'); x.fillStyle = '#dc0000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#0000dc'; x.fillRect(0, 0, c.width, c.height / 5); const b = await new Promise(r => c.toBlob(r, 'image/jpeg')), d = new DataTransfer(), i = document.querySelector('.dir-part-reader input[type=file][accept="image/*"]'); d.items.add(new File([b], 'a.jpg', { type: 'image/jpeg' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);

async function picture() {
  const g = await open(834, 1194), pics = async () => (await g.marks()).filter(m => m.tool === 'im');
  const give = big => giveTo(g, big);
  const box = () => g.ev(`(() => { const r = ${HELD}?.getBoundingClientRect(); return r ? [r.left, r.top, r.right, r.bottom] : null; })()`);
  const two = async (a0, b0, a1, b1) => { const A = g.line(a0, a1), B = g.line(b0, b1); await g.touch('touchStart', [A[0]]); await g.touch('touchStart', [A[0], B[0]]); for (let i = 1; i < A.length; i++) { await g.touch('touchMove', [A[i], B[i]]); await sleep(12); } await g.touch('touchEnd', [B.at(-1)]); await g.touch('touchEnd', []); await sleep(300); };
  /** What colour a screen point has on the reader's canvas of pictures. */
  const at = ([x, y]) => g.ev(`(() => { const c = document.querySelector('.dir-part-reader-wo'), r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData((${x} - r.left) * c.width / r.width, (${y} - r.top) * c.height / r.height, 1, 1).data; return d[3] < 50 ? 'none' : d[0] > d[2] ? 'red' : 'blue'; })()`);
  // It waits, and lands where the page is tapped (#reader-photo-place).
  const ready = `[...document.querySelectorAll('.dir-part-reader-note')].some(e => /Your photo is ready/.test(e.textContent))`, spot = g.on(0.35, 0.3);
  const still = await g.ev(LOOK); await give(); await g.until(ready); check((await pics()).length === 0 && await g.ev(`!${HELD}`) && await g.ev(LOOK) === still, 'a photo chosen waits: nothing is on the page yet, and the page has not moved'); await g.shot('photo-ready');
  await g.touch('touchStart', [spot]); await g.touch('touchEnd', []); await sleep(200); await g.tap('Paste'); await g.until(HELD); await sleep(400);
  { const q = await g.ev(`(r => [(r.left + r.right) / 2, (r.top + r.bottom) / 2])(${HELD}.getBoundingClientRect())`); check(Math.hypot(q[0] - spot[0], q[1] - spot[1]) < 8, `and it lands where the page is tapped (${q.map(Math.round)}, touched ${spot.map(Math.round)})`); }
  let b = await box(); const [cx, cy] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], [hw, hh] = [(b[2] - b[0]) / 2, (b[3] - b[1]) / 2], was = (await pics())[0];
  check(!!was && await at([cx, cy - hh * 0.9]) === 'blue' && await at([cx, cy + hh * 0.5]) === 'red' && await g.ev(`!${MENU}.querySelector('[aria-label="Color"]')`), 'a picture is put in, held, and its menu has no color');
  // A quarter turn clockwise, and 4 degrees more that only start it.
  const a = (94 * Math.PI) / 180, steps = Array.from({ length: 16 }, (_, i) => { const t = (a * i) / 15; return [[cx - 60 * Math.cos(t), cy - 60 * Math.sin(t)], [cx + 60 * Math.cos(t), cy + 60 * Math.sin(t)]]; });
  await g.touch('touchStart', [steps[0][0]]); await g.touch('touchStart', steps[0]); for (const s of steps) { await g.touch('touchMove', s); await sleep(16); } await g.shot('picture-in-hand'); await g.touch('touchEnd', [steps.at(-1)[1]]); await g.touch('touchEnd', []); await sleep(400);
  let got = (await pics())[0];
  check(Math.abs(got.r - 90) < 1.5, `two fingers turn it (${got.r} degrees)`);
  check(await at([cx + hh * 0.9, cy]) === 'blue' && await at([cx - hh * 0.5, cy]) === 'red' && await at([cx - hw * 0.95, cy]) === 'none', 'and it is drawn turned, where its outline is');
  await g.shot('picture-turned');
  await g.tap('Undo'); got = (await pics())[0]; check(!got.r && got.pts === was.pts, 'one Undo makes it upright again');
  await g.tap('Redo'); got = (await pics())[0]; check(Math.abs(got.r - 90) < 1.5, 'and Redo turns it');
  // Taken by a tap where it is drawn now, copied, and pasted on the next page, turned as it is.
  const dab = async p => { await g.touch('touchStart', [p]); await g.touch('touchEnd', []); await sleep(200); };
  if (await g.ev(`!!${HELD}`)) await dab(g.on(0.9, 0.05)); await dab([cx, cy + hw * 0.9]); check(await g.ev(`!!${HELD}`), 'a tap on its turned end takes it');
  await g.ev(`${MENU}.querySelector('[aria-label="Copy"]').click()`); await g.ev(`${g.FIND('Next page')}.click()`); await sleep(900); const to = g.on(0.6, 0.4);
  await dab(to); await g.tap('Paste'); const all = await pics(); b = await box();
  check(all.length === 2 && all.every(p => p.r === all[0].r) && !!b && Math.hypot((b[0] + b[2]) / 2 - to[0], (b[1] + b[3]) / 2 - to[1]) < 8, 'it is pasted on the next page where that is touched, turned the same');
  // To the left edge: a picture on its side goes all the way, and its outline with it.
  { const q = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; await g.finger(q, [q[0] - 700, q[1]]); const e = await box(), left = g.on(0, 0)[0], p = (await pics()).at(-1); check(Math.abs(e[0] - left) < 10 && Math.abs(boxOf([p]).x0) < 0.2 && await at([e[0] + 12, (e[1] + e[3]) / 2]) !== 'none', `turned, it goes to the very edge (${Math.round(e[0] - left)})`); await g.tap('Undo'); if (!await g.ev(`!!${HELD}`)) await dab(q); b = await box(); }
  // Turned by the round handle's sizing: it stays turned.
  const h = [b[2] + 19, b[3] + 19]; await g.finger(h, [h[0] - 50, h[1] - 50]); check((await pics()).at(-1).w === all.at(-1).w && (await pics()).at(-1).r === all[0].r && (await pics()).at(-1).pts !== all.at(-1).pts, 'its handle sizes it and leaves the turn');
  await g.ev(`${g.FIND('Previous page')}.click()`); await sleep(900);
  // Save: the file made, caught before the device has it.
  await g.tap('Done marking'); await sleep(500);
  await g.ev(`window.kept = null; Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: async d => { window.kept = d.files[0]; }, configurable: true });`);
  return { g, kept: async out => { const s = await g.ev(`(async () => { if (!window.kept) return null; const a = new Uint8Array(await window.kept.arrayBuffer()); let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s); })()`); if (s) writeFileSync(out, Buffer.from(s, 'base64')); return !!s; }, give, pics };
}

/** At four and a half times (#reader-zoom-far) a line and typed words are kept where they were put, at the size they had on the screen. */
async function far(w, h) {
  const at = `${w}x${h}, zoomed right in`, g = await open(w, h), sheet = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const fit = await sheet(), mid = g.on(0.5, 0.5), two = d => [[mid[0], mid[1] - d / 2], [mid[0], mid[1] + d / 2]];
  for (const to of [320, 320]) { await g.touch('touchStart', [two(60)[0]]); await g.touch('touchStart', two(60)); for (let i = 1; i <= 10; i++) { await g.touch('touchMove', two(60 + ((to - 60) * i) / 10)); await sleep(16); } await g.touch('touchEnd', []); await sleep(900); }
  let now = await sheet(); const z = now[2] / fit[2], pt = ([x, y]) => [((x - now[0]) / now[2]) * 612, ((y - now[1]) / now[3]) * 792], near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), short = p => p.map(x => x.toFixed(1)).join();
  check(Math.abs(z - 4.5) < 0.05 && (await g.marks()).length === 0, `${at}: ${z.toFixed(2)} times, and the two fingers drew nothing`);
  await g.tap('Text'); const spot = g.on(0.25, 0.62); await g.touch('touchStart', [spot]); await g.touch('touchEnd', []); await sleep(200);
  const BOX = `document.querySelector('.dir-part-reader-typing textarea')`; await g.send('Input.insertText', { text: 'dolce' }); await sleep(100); await g.shot(`${at}-typing`);
  const typed = await g.ev(`(() => { const b = ${BOX}, r = b.getBoundingClientRect(); return [r.left, r.top, r.height]; })()`), still = (await sheet()).every((x, i) => Math.abs(x - now[i]) < 1);
  await g.ev(`document.querySelector('.dir-part-reader-textbar button[title="Done"]').click()`); await sleep(300); let m = (await g.marks()).at(-1), q = decodePts(m?.pts ?? '');
  const scale = now[2] / 612; await g.shot(`${at}-kept`);
  check(m?.s === 'dolce' && near(q, pt(spot)) < 1 && Math.abs(typed[0] - spot[0]) < 3 && still, `${at}: words are kept where the page was tapped, and it has not moved (${short(q.slice(0, 2))} for ${short(pt(spot))})`);
  check(m && Math.abs(typed[2] - m.w * 1.2 * scale) < 2, `${at}: as big as they were while they were typed (${typed[2].toFixed(0)}, kept ${(m.w * 1.2 * scale).toFixed(0)} pixels tall)`);
  const a = g.on(0.25, 0.35), b = g.on(0.7, 0.45); await g.tap('Done marking'); await sleep(900); now = await sheet(); await g.pen(a, b); await g.shot(`${at}-line`); m = (await g.marks()).at(-1); q = decodePts(m?.pts ?? '');
  check(q.length > 3 && near(q.slice(0, 2), pt(a)) < 0.5 && near(q.slice(-2), pt(b)) < 0.5, `${at}: a Pencil's line is kept where it was drawn (${short(q.slice(0, 2))} for ${short(pt(a))}, ${short(q.slice(-2))} for ${short(pt(b))})`);
  await g.done();
}

/** What comes while something else is under way: a photo ready in the middle of a line, and a page that springs back with a mark held. */
async function between() {
  const g = await open(834, 1194), a = g.on(0.3, 0.45), b = g.on(0.5, 0.5), l = g.line(a, b), n = (await g.marks()).length;
  await g.touch('touchStart', [l[0]]); for (const q of l.slice(1, 6)) { await g.touch('touchMove', [q]); await sleep(12); }
  await giveTo(g); await g.until(`[...document.querySelectorAll('.dir-part-reader-note')].some(e => /Your photo is ready/.test(e.textContent))`, 15_000);
  for (const q of l.slice(6)) { await g.touch('touchMove', [q]); await sleep(12); } await g.touch('touchEnd', []); await sleep(300);
  const m = (await g.marks()).at(-1); check((await g.marks()).length === n + 1 && m.tool === 'pen' && wide(m) > 90, `a line under way when a photo is ready is kept, whole (${(await g.marks()).length - n} more, ${m ? wide(m).toFixed(0) : 0} points wide)`);
  // Held, zoomed in, then pinched smaller than the whole page: the page springs back, and the menu is beside the mark again.
  const mid = g.on(0.4, 0.475); await g.touch('touchStart', [mid]); await g.touch('touchEnd', []); await sleep(300); check(await g.ev(`!!${HELD}`), 'the line is taken by a tap');
  const pinch = async (from, to) => { const [x, y] = g.on(0.7, 0.75), at = d => [[x - d / 2, y], [x + d / 2, y]]; await g.touch('touchStart', [at(from)[0]]); await g.touch('touchStart', at(from)); for (let i = 1; i <= 12; i++) { await g.touch('touchMove', at(from + ((to - from) * i) / 12)); await sleep(16); } await g.touch('touchEnd', []); await sleep(1200); };
  await pinch(80, 200); await pinch(300, 60); const c = await g.ev(CLEAR); await g.shot('sprung-back');
  check(c.marks && c.on, `a page that sprang back has the menu beside the mark, not on it (menu ${c.m}, mark ${c.h})`); await g.done();
}

/** Back while words are being typed, and while a photo is made small: both are on the page, as they would be after Done. And the lasso round a small mark. */
async function back() {
  let g = await open(834, 1194); const spot = g.on(0.5, 0.3), words = 'slower here and watch for the cutoff then straight on with no breath before the second ending';
  await g.tap('Text'); await g.touch('touchStart', [spot]); await g.touch('touchEnd', []); await g.until(`document.querySelector('.dir-part-reader-typing textarea')`); await g.send('Input.insertText', { text: words }); await sleep(100);
  await g.ev('history.back()'); await g.until(`!document.querySelector('.dir-part-reader')`); await sleep(300);
  const m = (await g.marks()).find(x => x.s), q = decodePts(m?.pts ?? ''), lines = m?.s.split('\n') ?? [];
  check(m?.s.replace(/\s+/g, ' ') === words && lines.length > 1 && q[0] > 612 * 0.4, `Back while words are typed keeps them, broken where the box broke them and where they were typed (${lines.length} lines, from ${q[0]?.toFixed(0)})`); await g.done();
  g = await open(834, 1194); const pics = async () => (await g.marks()).filter(x => x.tool === 'im').length, n = await pics();
  await giveTo(g, true); await g.ev('history.back()'); await g.until(`!document.querySelector('.dir-part-reader')`); for (let i = 0; i < 100 && await pics() === n; i++) await sleep(100);
  check(await pics() === n + 1, 'Back while a photo is made small puts it on the page: it is not lost'); await g.done();
  // More lines than the page is tall: smaller, and whole on the page.
  g = await open(834, 1194); await g.tap('Text'); await g.touch('touchStart', [spot]); await g.touch('touchEnd', []); await g.until(`document.querySelector('.dir-part-reader-typing textarea')`);
  await g.send('Input.insertText', { text: Array.from({ length: 70 }, (_, i) => `bar ${i}`).join('\n') }); await sleep(100); await g.ev(`document.querySelector('.dir-part-reader-textbar button[title="Done"]').click()`); await sleep(300);
  { const m = (await g.marks()).find(x => x.s), y = decodePts(m?.pts ?? '')[1] - m?.w * 0.6, tall = m?.s.split('\n').length * m?.w * 1.2; check(m?.s.split('\n').length === 70 && y > -1 && y + tall < 793, `a note taller than the page is kept smaller, all of it on the page (${m?.w} points, ${tall?.toFixed(0)} tall from ${y?.toFixed(0)})`); } await g.done();
  // Once a Pencil has been there, a finger is not asked where to paste: the note says so, and the Pencil's tap is.
  g = await open(834, 1194); { const said = () => g.ev(`[...document.querySelectorAll('.dir-part-reader-note')].map(e => e.textContent).join()`), paste = () => g.ev(`!!${g.FIND('Paste')}`), at = g.on(0.6, 0.6);
    await giveTo(g); await g.until(`/Your photo is ready/.test([...document.querySelectorAll('.dir-part-reader-note')].map(e => e.textContent).join())`); const first = await said(); await g.pen(at, at); await sleep(300); const asked = await paste();
    check(/Tap the music where/.test(first) && asked, `a Pencil's tap is asked where to paste (${first}, ${asked})`); await giveTo(g); await sleep(1500); const now = await said(); check(/Tap the music with the Pencil where you want it/.test(now), `and from then on the note asks for the Pencil (${now})`); await g.done(); }
  // Round a mark smaller than a fingertip the line stays as it was drawn.
  g = await open(834, 1194); { const [x, y] = g.on(0.7, 0.3); await g.finger([x, y], [x + 7, y + 3]); await g.tap('Select'); const ring = Array.from({ length: 25 }, (_, i) => [x + 4 + 13 * Math.cos((i * Math.PI) / 12), y + 2 + 13 * Math.sin((i * Math.PI) / 12)]);
    await g.touch('touchStart', [ring[0]]); for (const q of ring.slice(1)) { await g.touch('touchMove', [q]); await sleep(8); } await g.touch('touchEnd', []); await sleep(250);
    const r = await g.ev(`(r => r && [r.left, r.top, r.width, r.height])(${HELD}?.querySelector('polygon')?.getBoundingClientRect())`), want = [x - 9, y - 11, 26, 26];
    check(!!r && r.every((v, i) => Math.abs(v - want[i]) < 3), `the line round a small mark stays where it was drawn (${r?.map(Math.round)}, drawn ${want.map(Math.round)})`); 
    const h = await g.ev(`(() => { const a = ${HELD}.getBoundingClientRect(), b = ${HELD}.querySelector('.dir-part-reader-handle').getBoundingClientRect(); return [b.left - (a.left + a.right) / 2, b.top - (a.top + a.bottom) / 2]; })()`);
    check(h.every(v => v > 20), `and its size handle stands clear of it (${h.map(Math.round)} points from its middle)`); await g.done(); }
}

// With --size, the picture goes with the first size alone, so sizes side by side do not each do it again.
if (arg('--only') ? arg('--only') === 'picture' : !arg('--size') || arg('--size') === '834x1194') {
  const { g, kept, give, pics } = await picture().catch(e => { check(false, `picture: ${e.stack}`); return {}; });
  if (g) {
    mkdirSync(shots ?? dir, { recursive: true });
    // Both hand over the one marked copy, here to a share sheet that keeps it. Look at the files: the picture is a quarter turn round.
    for (const word of ['Save', 'Print']) {
      await g.ev(`window.kept = null; (${g.FIND(`${word} this part`)} ?? ${g.FIND('Share this part')}).click()`); await g.until('window.kept', 15_000);
      const out = join(shots ?? dir, `${word}.pdf`);
      check(await kept(out), `${word} hands over the part with its marks (${out})`);
    }
    // The layer hidden while a photo is made small: it shows again, and says so (an old fault: kept there unseen).
    await g.tap('Mark'); await sleep(500); const before = (await pics()).length;
    const layers = `[...document.querySelectorAll('.dir-part-reader button')].find(b => /^(Layer|My marks)/.test((b.getAttribute('aria-label') ?? b.textContent).trim()))`;
    await g.ev(`${layers}.click()`); await sleep(500);
    await give(true); await g.ev(`document.querySelector('.dir-part-reader button[aria-label^="Hide "]').click()`);
    await g.until(`[...document.querySelectorAll('.dir-part-reader-note')].some(e => /Your photo is ready/.test(e.textContent))`, 15_000);
    await g.ev(`${layers}?.getAttribute('aria-expanded') === 'true' && ${layers}.click()`); await sleep(300);
    const spot = g.on(0.7, 0.8); await g.touch('touchStart', [spot]); await g.touch('touchEnd', []); await sleep(200); await g.tap('Paste');
    await g.until(`[...document.querySelectorAll('.dir-part-reader *')].some(e => e.children.length === 0 && /is showing again/.test(e.textContent))`, 15_000);
    check((await pics()).length === before + 1 && await g.ev(`!document.querySelector('.dir-part-reader button[aria-label^="Show "]')`), 'a photo that lands on a layer just hidden brings it back, and says so');
    await g.shot('hidden-layer'); await g.done();
  }
}
if (arg('--only') ? arg('--only') === 'back' : !arg('--size') || arg('--size') === '834x1194') await back().catch(e => check(false, `back: ${e.stack}`));
if (arg('--only') ? arg('--only') === 'between' : !arg('--size') || arg('--size') === '834x1194') await between().catch(e => check(false, `between: ${e.stack}`));
for (const [w, h] of (arg('--size') ? [arg('--size').split('x').map(Number)] : [[834, 1194], [1194, 834], [744, 1133], [375, 812]])) for (const scene of arg('--only') ? [{ turns, far, run }[arg('--only')]].filter(Boolean) : [turns, far, run]) await scene(w, h).catch(e => check(false, `${w} by ${h}: ${e.stack}`));
if (server) process.kill(-server.pid);
p.kill(); await sleep(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-select: all passed');
process.exit(failed ? 1 : 0);
