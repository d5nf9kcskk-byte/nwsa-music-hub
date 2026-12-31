#!/usr/bin/env node
/**
 * The reader's layers (#reader-own-layers) in a real Chrome, on the AISO fixtures: the card, what goes gray while marking,
 * and that nothing is gray anywhere else. By hand, under a minute.
 *
 *   node scripts/reader-layers.browser-check.mjs [--url http://localhost:5175] [--shots <folder>]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GRAY_INK, LAYER_INK } from '../src/director/member/layers.ts';
import { decodePts, encodePts } from '../src/director/member/markings.ts';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 6300 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'layers-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

/** The reader, marking, on a whole concert as a player. */
async function open(w, h) {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1');` });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } check(false, `waited in vain for ${what}`); return false; };
  const FIND = name => `[...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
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
  const marks = async () => Object.values(JSON.parse(await ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`))).flatMap(d => Object.values(d)).flatMap(d => (typeof d.strokes === 'object' ? Object.entries(d.strokes) : [])) /* the player's own: what was sent is text */.filter(([, s]) => s && !s.x).map(([k, s]) => ({ id: k, ...s })).sort((a, b) => a.t - b.t);
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await until(FIND('Open all my music'), 40_000);
  await ev(`${FIND('Open all my music')}.click()`);
  await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1500);
  await tap('Mark'); await until(FIND('Done marking')); await sleep(300);
  const page = await ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), t = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(); return { l: Math.max(r.left, 0), t: Math.max(r.top, 0), r: Math.min(r.right, innerWidth), b: Math.min(r.bottom, t.top > innerHeight / 2 ? t.top : innerHeight) }; })()`);
  const on = (x, y) => [page.l + (page.r - page.l) * x, page.t + (page.b - page.t) * y];
  return { ev, until, tap, finger, pen, touch, marks, shot, send, on, FIND, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
/** How many pixels of the marks' canvas are the Orchestra's green, the gray, or neither (the player's own black). */
const INKS = `(() => { const c = document.querySelector('.dir-part-reader-ink'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = { green: 0, gray: 0, own: 0, faint: 0 };
  const near = (i, [r, g, b]) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 40;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) { if (near(i, ${JSON.stringify(rgb(LAYER_INK.o))})) n.green++; else if (near(i, ${JSON.stringify(rgb(GRAY_INK))})) { n.gray++; if (d[i + 3] < 160) n.faint++; } else n.own++; }
  return n; })()`;
const PAGE = `(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join(); })()`;
const CARD = `(() => { const c = document.querySelector('.dir-layers'); return !!c && c.dataset.open === 'on' && getComputedStyle(c).display !== 'none'; })()`;

const layers = async (w, h, shot) => {
  const g = await open(w, h), name = `${w} by ${h}`;
  await g.finger(g.on(0.2, 0.3), g.on(0.6, 0.3));
  // The office sends the same line, lower down: a doc on the part's shared layer, as another device would leave it.
  const sent = Object.fromEntries((await g.marks()).map(({ id: _, ...m }, i) => [`zz${i}`, { ...m, pts: encodePts(decodePts(m.pts).map((v, j) => (j % 2 ? v + 60 : v))) }]));
  await g.ev(`(() => { const K = 'hub.fixture.marks', all = JSON.parse(localStorage.getItem(K)); const [path, docs] = Object.entries(all).find(([p]) => p.endsWith('/pages')), [page, d] = Object.entries(docs)[0];
    const strokes = ${JSON.stringify(sent)};
    const by = 'staff:x', n = parseInt(page, 10), to = 'partLayers/' + path.split('/').at(-2) + '/pages';
    all[to] = { ['o' + n + '_' + by]: { kind: 'o', by, page: n, sha256: d.sha256, at: Date.now(), strokes: JSON.stringify(strokes) } };
    localStorage.setItem(K, JSON.stringify(all)); window.dispatchEvent(new StorageEvent('storage', { key: K })); })()`);
  await sleep(200);
  const marking = await g.ev(INKS), at = await g.ev(PAGE);
  check(marking.own > 50 && marking.gray > 20 && marking.faint > marking.gray / 2 && !marking.green, `${name}: marking, the other layer is gray and see-through, the pen's own is not (${JSON.stringify(marking)})`);

  // The card, from the name on the bar.
  await g.ev(`document.querySelector('.dir-part-reader-layerbtn').scrollIntoView({ block: 'nearest', inline: 'nearest' })`);
  const grow = await g.ev(`(async () => { const b = document.querySelector('.dir-part-reader-layerbtn'), m = b.getBoundingClientRect(), x = m.left + m.width / 2, c = document.querySelector('.dir-layers');
    const run = async () => { b.click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return document.getAnimations().filter(a => a.effect.target === c && a.transitionProperty === 'scale'); };
    const a = await run(); for (const t of a) { t.pause(); t.currentTime = 0; } const s = c.getBoundingClientRect(); for (const t of a) t.finish(); const r = c.getBoundingClientRect(), small = [...c.querySelectorAll('.dir-layers-list button')].filter(q => q.offsetHeight < 44 || q.offsetWidth < 44).map(q => [q.className, q.innerText, q.offsetWidth, q.offsetHeight].join(' ')), off = await run(), out = off.map(t => t.effect.getTiming().duration).join();
    await new Promise(q => setTimeout(q, 250)); const shut = getComputedStyle(c).display;
    return { ms: a.map(t => t.effect.getTiming().duration).join(), out, shut, from: [s.left, s.right], x, box: [r.left, r.top, r.right, r.bottom].map(Math.round), small }; })()`);
  check(grow.ms === '250' && grow.out === '150' && grow.shut === 'none' && Math.abs(grow.from[0] - grow.x - .15 * (grow.box[0] - grow.x)) < 2, `${name}: the card grows out of the name in 250 ms and is gone in 150 (${JSON.stringify(grow)})`);
  check(grow.box[0] >= 0 && grow.box[1] >= 0 && grow.box[2] <= w && grow.box[3] <= h && !grow.small.length, `${name}: it is on the screen, and every button takes a finger (${grow.box}, ${grow.small})`);
  await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await g.until(CARD); await sleep(300);
  if (shot) await g.shot(`layers-${w}x${h}`);
  const rows = await g.ev(`[...document.querySelectorAll('.dir-layers-list li')].map(l => [l.innerText.trim(), !!l.querySelector('button.dir-layers-name'), 'on' in l.dataset].join())`);
  check(rows.join(' | ') === 'My marks,true,true | Orchestra layer,false,false | Section layer,true,false', `${name}: a layer they may not write on is a row that takes no pen (${rows.join(' | ')})`);
  await g.tap('Hide Orchestra layer');
  let n = await g.ev(INKS); check(!n.gray && !n.green && n.own > 50 && await g.ev(CARD), `${name}: its eye takes it off at once and the card stays (${JSON.stringify(n)})`);
  await g.tap('Show Orchestra layer'); await g.tap('About Orchestra layer'); await sleep(400);
  if (shot) await g.shot(`layers-page-${w}x${h}`);
  check(await g.ev(`document.querySelector('.dir-layers').dataset.page === 'on' && document.querySelector('.dir-layers-page').innerText.includes('The office writes on this layer')`), `${name}: its page says who writes there`);
  const again = async () => { await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await g.until(CARD); await sleep(300); };
  // Escape from there, after a tap on the gear, shuts the card and not the part.
  await g.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`); await sleep(250);
  check(!await g.ev(CARD) && await g.ev(`!!document.querySelector('.dir-part-reader')`), `${name}: Escape on a layer's page shuts the card, not the part`);
  await again();

  // Any tap outside shuts it, as the metronome's and the tuner's cards do: on the bar it does its own work too, on the page nothing else.
  const free = sel => g.ev(`(() => { const e = ${sel}, r = e.getBoundingClientRect(); for (let y = r.top + 8; y < Math.min(r.bottom, innerHeight); y += 12) for (let x = r.left + r.width / 2; x < r.right - 8; x += 12) if (e.contains(document.elementFromPoint(x, y)) || e === document.elementFromPoint(x, y)) return [x, y]; return null; })()`);
  const undo = await free(g.FIND('Undo')), page = await free(`document.querySelector('.dir-part-reader-page')`);
  if (undo) {
    await g.finger(undo, undo); await sleep(250); check(!await g.ev(CARD) && !(await g.marks()).length, `${name}: Undo on the bar undoes and shuts the card`);
    await g.tap('Redo'); await sleep(200); check((await g.marks()).length === 1, `${name}: and Redo brings the line back`); await again();
  } else console.log(`     ${name}: the card lies over Undo here`);
  if (page) { await g.finger(page, page); await sleep(250); check(!await g.ev(CARD) && (await g.marks()).length === 1 && await g.ev(PAGE) === at, `${name}: a finger on the page shuts it and does nothing else`); await again(); }
  else check(false, `${name}: some of the page shows beside the card`);

  // This player leads the section: the pen goes to its layer from the card, and their own marks go gray.
  await g.tap('Section layer: write on it'); n = await g.ev(INKS);
  check(!n.own && !n.green && n.gray > 100 && await g.ev(`document.querySelector('.dir-part-reader-layerbtn').getAttribute('aria-label').startsWith('Section layer: writing here')`), `${name}: with the pen on the Section layer, their own marks are gray too (${JSON.stringify(n)})`);
  await g.tap('My marks: write on it'); n = await g.ev(INKS); check(n.own > 50, `${name}: and come back with it (${JSON.stringify(n)})`);

  // A stroke with the card open: a finger only shuts it, the Pencil shuts it and writes.
  const kept = (await g.marks()).length;
  await g.pen(g.on(0.1, 0.9), g.on(0.3, 0.92)); await sleep(200);
  check((await g.marks()).length === kept + 1 && !await g.ev(CARD), `${name}: the Pencil writes past the open card, which shuts`);
  check(await g.ev(PAGE) === at, `${name}: the page has not moved`);

  // Gray nowhere else.
  await g.ev(`window.dispatchEvent(new Event('beforeprint'))`); n = await g.ev(INKS); check(n.green > 20 && !n.gray, `${name}: the browser's Print gets full colour (${JSON.stringify(n)})`);
  await g.ev(`window.dispatchEvent(new Event('afterprint'))`); n = await g.ev(INKS); check(n.gray > 20 && !n.green, `${name}: and the screen goes gray again (${JSON.stringify(n)})`);
  await g.tap('Done marking'); await sleep(300); n = await g.ev(INKS); check(n.green > 20 && !n.gray, `${name}: reading, every layer is in its own colour (${JSON.stringify(n)})`);
  await g.pen(g.on(0.1, 0.8), g.on(0.3, 0.82)); await g.until(g.FIND('Done marking')); await sleep(200);
  n = await g.ev(INKS); check((await g.marks()).length === kept + 2 && n.gray > 20 && !n.green, `${name}: the Pencil's first line is kept, then the other layer goes gray (${JSON.stringify(n)})`);

  // The same with an answer from the Hub that comes later than the lift, as it always does: the line never leaves the screen.
  await sleep(1200); // a tap this soon after the Pencil is a palm, and is dropped
  await g.tap('Done marking'); await sleep(300); await g.ev(`localStorage.setItem('hub.fixture.late', '4000')`);
  check(await g.ev(`!document.querySelector('.dir-part-reader').dataset.draw`), `${name}: marking is done`);
  await g.pen(g.on(0.5, 0.85), g.on(0.8, 0.85)); const lifted = (await g.ev(INKS)).own; await sleep(120); const between = (await g.ev(INKS)).own; await sleep(4200); const settled = (await g.ev(INKS)).own;
  check(between > n.own + 100 && settled > between - 60 /* more once it is still: it is drawn sharper (#reader-ink-sharp) */, `${name}: before the Hub has answered, the line is on the page (${[n.own, lifted, between, settled]})`);
  await g.ev(`localStorage.removeItem('hub.fixture.late')`);

  // Out of marking by Escape: no gray is left behind.
  await g.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`); await sleep(400);
  n = await g.ev(INKS); check(await g.ev(`!document.querySelector('.dir-part-reader').dataset.draw`) && n.green > 20 && !n.gray, `${name}: Escape ends marking and the colours are back (${JSON.stringify(n)})`);
  await g.done();
};

try {
  for (let i = 0; i < 200 && !(await fetch(`${base}/director`).then(r => r.ok, () => false)); i++) await sleep(200);
  for (const [w, h] of [[834, 1194], [390, 844], [320, 568], [844, 390]]) await layers(w, h, true);
} catch (e) { check(false, String(e?.stack ?? e)); }
check(!errors.length, `no errors ${errors.slice(0, 2).join(' ')}`);
await new Promise(r => { p.once('exit', r); p.kill(); });
if (server) process.kill(-server.pid);
rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-layers browser check: ok');
process.exit(failed ? 1 : 0);
