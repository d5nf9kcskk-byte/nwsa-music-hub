#!/usr/bin/env node
/**
 * The reader's layers (#reader-own-layers) in a real Chrome, on the AISO fixtures: the card, what goes gray while marking,
 * and that nothing is gray anywhere else. By hand, under a minute.
 *
 *   node scripts/reader-layers.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--size 834x1194] [--only copies]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { PAST_FRONT } from './reader-past-front.mjs';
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
  const start = async () => {
    await send('Page.navigate', { url: `${base}/director?role=member` });
    await until(FIND('Open all my music'), 120_000);
    await ev(`${FIND('Open all my music')}.click()`);
    await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 60_000); await sleep(1500); await ev(PAST_FRONT);
    await tap('Mark'); await until(FIND('Done marking')); await sleep(300);
  };
  await start();
  const page = await ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), t = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(); return { l: Math.max(r.left, 0), t: Math.max(r.top, 0), r: Math.min(r.right, innerWidth), b: Math.min(r.bottom, t.top > innerHeight / 2 ? t.top : innerHeight) }; })()`);
  const on = (x, y) => [page.l + (page.r - page.l) * x, page.t + (page.b - page.t) * y];
  /** A finger on the first element `css` names. */
  const dab = async css => { const at = await ev(`(() => { const e = document.querySelector(${JSON.stringify(css)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); if (!at) return check(false, `there is ${css}`); await touch('touchStart', [at]); await touch('touchEnd', []); await sleep(150); };
  /** Words typed over all of a box, as a keyboard types them. */
  const type = async (css, text) => { await ev(`(() => { const t = document.querySelector(${JSON.stringify(css)}); t.focus(); t.select(); })()`); if (text) await send('Input.insertText', { text }); else for (const t of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type: t, key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 }); await sleep(150); };
  return { start, ev, until, tap, dab, type, finger, pen, touch, marks, shot, send, on, FIND, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
/** How many pixels of the marks' canvas are the Orchestra's green, the gray, or neither (the player's own black). */
const INKS = `(() => { const c = document.querySelector('.dir-part-reader-ink'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = { green: 0, gray: 0, own: 0, faint: 0 };
  const near = (i, [r, g, b]) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 40;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) { if (near(i, ${JSON.stringify(rgb(LAYER_INK.o))})) n.green++; else if (near(i, ${JSON.stringify(rgb(GRAY_INK))})) { n.gray++; if (d[i + 3] < 160) n.faint++; } else n.own++; }
  return n; })()`;
const PAGE = `(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join(); })()`;
/** The pen's layer on the bar: its name, whether all of it is in sight with nothing over it, and its fill. And how far the page's room is from the top of the reader. */
/** What stands beside the name on the bar: how many, whether each is whole and uncovered, and where they are. */
const BESIDE = `(() => { const n = document.querySelector('.dir-part-reader-nav').getBoundingClientRect(), l = document.querySelector('.dir-part-reader-layerbtn').getBoundingClientRect(), all = [...document.querySelectorAll('.dir-part-reader-nav > :not(.dir-part-reader-layerbtn)')].filter(e => e.offsetWidth), r = all.map(e => e.getBoundingClientRect()); return [all.length, r.every(b => b.left >= n.left - 1 && b.right <= n.right + 1 && (b.right <= l.left + 1 || b.left >= l.right - 1)), ...[l, ...r].map(b => Math.round(b.left) + '-' + Math.round(b.right)), Math.round(n.right)]; })()`;
const NAME = `(() => { const b = document.querySelector('.dir-part-reader-layerbtn'), n = b.querySelector('b'), r = n.getBoundingClientRect(), t = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(), m = document.createRange(); m.selectNodeContents(n);
  const q = m.getBoundingClientRect(), seen = [[r.left + 2, r.top + 2], [r.right - 2, r.bottom - 2]].every(([x, y]) => b.contains(document.elementFromPoint(x, y)));
  return { name: n.textContent, whole: seen && q.width > 10 && q.left >= t.left - 1 && q.right <= t.right + 1 && q.top >= t.top - 1 && q.bottom <= t.bottom + 1 && q.width <= b.clientWidth + 1, fill: getComputedStyle(b).backgroundColor, top: document.querySelector('.dir-part-reader-room').getBoundingClientRect().top - document.querySelector('.dir-part-reader').getBoundingClientRect().top }; })()`;
const CARD = `(() => { const c = document.querySelector('.dir-layers'); return !!c && c.dataset.open === 'on' && getComputedStyle(c).display !== 'none'; })()`;

const layers = async (w, h, shot) => {
  const g = await open(w, h), name = `${w} by ${h}`;
  // The bar alone says which layer the pen is on (#reader-layer-name), and nothing about it stands over the page.
  let says = await g.ev(NAME);
  check(says.name === 'My marks' && says.whole && says.top === 0, `${name}: the bar says My marks in whole, and the page has the top of the screen (${JSON.stringify(says)})`);
  if (shot) await g.shot(`bar-mine-${w}x${h}`);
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
  check(rows.join(' | ') === 'My marks\nOnly you see it,true,true | Orchestra layer\nEveryone with this part,false,false | Section layer\nEveryone with this part, once you tap “Send this part”,true,false', `${name}: each row says who sees it, and a layer they may not write on takes no pen (${rows.join(' | ')})`);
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
  says = await g.ev(NAME);
  check(says.name === 'Section layer' && says.whole && says.top === 0 && says.fill === `rgb(${rgb(LAYER_INK.s).join(', ')})`, `${name}: a layer others see is named on the bar in whole and fills its button with its colour (${JSON.stringify(says)})`);
  if (shot) { await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await sleep(300); await g.shot(`bar-section-${w}x${h}`); }
  // A draft brings Send onto the bar: the name still stands whole beside it.
  await g.pen(g.on(0.3, 0.6), g.on(0.6, 0.6)); await g.until(`document.querySelector('.dir-part-reader-out button')?.offsetWidth`); await sleep(1200); says = await g.ev(NAME); if (shot) await g.shot(`bar-draft-${w}x${h}`);
  check(says.name === 'Section layer' && says.whole && says.top === 0, `${name}: and with Send beside it (${JSON.stringify(says)})`);
  // Beside it the page arrows or the page count, each whole or not there, never a piece of one (Grant: no cut-off words), at the largest text too.
  // And with the button that hides an open score, and the longest shared name: no part here has both a score and a seat, so these stand in.
  for (const size of ['', 'largest']) for (const more of [false, true]) {
    await g.ev(`void (document.documentElement.dataset.mSize = '${size}')`);
    if (more) await g.ev(`(() => { const b = document.createElement('button'); b.className = 'dir-part-reader-scorebtn'; b.dataset.stand = ''; b.innerHTML = '<svg width="20" height="20"></svg>'; document.querySelector('.dir-part-reader-out').prepend(b); document.querySelector('.dir-part-reader-layerbtn > b').firstChild.data = 'Orchestra layer'; })()`);
    await sleep(400);
    const beside = await g.ev(BESIDE), bare = w < 346 || (w < 430 && (more || !!size)), as = `${size && ', at the largest text'}${more ? ', with a score open' : ''}`;
    says = await g.ev(NAME); check(beside[1] && says.whole && beside[0] === (bare ? 0 : w < 500 ? 2 : 3), `${name}: what stands beside the name is whole, and so is the name${as} (${says.name}: ${beside})`); if (shot && size && !more) await g.shot(`bar-largest-${w}x${h}`);
    if (more) await g.ev(`(() => { document.querySelector('[data-stand]').remove(); document.querySelector('.dir-part-reader-layerbtn > b').firstChild.data = 'Section layer'; })()`);
  }
  await g.ev(`void (document.documentElement.dataset.mSize = '')`); await sleep(300); await g.tap('Undo'); await sleep(300);
  await g.tap('Done marking'); await sleep(300); await g.tap('Mark'); await g.until(g.FIND('Done marking')); await sleep(300);
  says = await g.ev(NAME); check(says.name === 'My marks' && says.fill !== `rgb(${rgb(LAYER_INK.s).join(', ')})`, `${name}: marking opens on their own marks again (${JSON.stringify(says)})`);
  await again(); await g.tap('My marks: write on it'); n = await g.ev(INKS); check(n.own > 50, `${name}: and come back with it (${JSON.stringify(n)})`);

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

/** Two parts on the screen at once (half of the next page): the bar names one, and a mark on the other is said each time it is on another layer. */
const join2 = async () => {
  const g = await open(834, 1194), said = () => g.ev(`document.querySelector('.dir-part-reader-over')?.innerText ?? ''`), name = 'two parts on the screen';
  await g.ev(`localStorage.setItem('hub.partReader.half', '1')`); await g.start();
  const label = () => g.ev(`document.querySelector('.dir-part-reader-layerbtn').getAttribute('aria-label')`);
  const seat = async () => { await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await g.until(CARD); await sleep(300); const ok = await g.ev(`!!(${g.FIND('Section layer: write on it')})`); if (ok) { await g.tap('Section layer: write on it'); await sleep(200); } if (await g.ev(CARD)) await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await sleep(300); return ok; };
  // On until a half turn shows, over a part of theirs to write on, a part that is not.
  let found = false;
  for (let i = 0; i < 30 && !found; i++) {
    await g.tap('Next page'); await sleep(600);
    if (!(await label()).startsWith('Section') && !await seat()) continue;
    await g.pen(g.on(0.2, 0.15), g.on(0.5, 0.15)); await sleep(200); found = (await said()).startsWith('That page is another part');
    if (!found) await g.tap('Undo');
  }
  check(found && (await label()).startsWith('Section layer'), `${name}: a line on the other part says it is on their own marks there (${await said()})`);
  await g.pen(g.on(0.2, 0.2), g.on(0.5, 0.2)); await sleep(200); check((await said()).includes('on “My marks”. Only you see it.'), `${name}: and says so for the next line too (${await said()})`);
  await g.tap('Done marking'); await sleep(300); await g.tap('Mark'); await g.until(g.FIND('Done marking')); await sleep(300); await seat();
  await g.pen(g.on(0.2, 0.25), g.on(0.5, 0.25)); await sleep(200); check((await said()).startsWith('That page is another part'), `${name}: and after Done and Mark again (${await said()})`); if (shots) await g.shot('two-parts');
  await g.tap('Eraser'); await g.pen(g.on(0.3, 0.17), g.on(0.3, 0.23)); await sleep(200); check((await said()).startsWith('That page is another part'), `${name}: and for what the eraser takes there (${await said()})`);
  // A mark there that is taken with Select and moved.
  await g.tap('Select'); await g.pen(g.on(0.4, 0.25), g.on(0.4, 0.25)); await sleep(300); check(!(await said()), `${name}: a mark there only picked says nothing (${await said()})`);
  await g.pen(g.on(0.4, 0.25), g.on(0.45, 0.3)); await sleep(300); check((await said()).startsWith('That page is another part'), `${name}: and for a mark moved there (${await said()})`);
  // Words still being typed as they turn back are kept on the part they left: nothing is said of a page no longer up.
  await g.ev(`localStorage.removeItem('hub.partReader.half')`); await g.ev('location.reload()'); await sleep(1500); await g.start();
  // The first page of a part of theirs, right after a part that is not (the book's own first page has no layers at all).
  let not = false, at = false;
  for (let i = 0; i < 12 && !at; i++) {
    const has = await g.ev(`(b => !!b && !b.disabled && b.offsetWidth > 0)(document.querySelector('.dir-part-reader-layerbtn'))`) && !(await g.ev(`document.querySelector('.dir-part-reader').innerText`)).includes('1 / 6'), mine = has && await seat();
    at = mine && not; not = has && !mine;
    if (!at) { await g.tap('Next page'); await sleep(600); }
  }
  check(at && (await label()).startsWith('Section layer'), `${name}: the first page of a part of theirs, on its Section layer`);
  await g.ev(`${g.FIND('Text: tap')}.click()`); await sleep(200); await g.pen(g.on(0.3, 0.4), g.on(0.3, 0.4)); await sleep(300); await g.send('Input.insertText', { text: 'solo' });
  const typed = await g.ev(`[...document.querySelectorAll('.dir-part-reader input, .dir-part-reader textarea')].some(b => b.value === 'solo')`);
  await g.ev(`${g.FIND('Back, previous page')}.click()`); await sleep(900);
  check(typed && (await said()).startsWith('The pen is back on your own copy'), `${name}: typed words kept after a turn back say nothing of the page they left (${await said()})`);
  // A warning that marks are not saving outlives both the note that the pen is back and the touch that takes that note away.
  const warned = () => g.ev(`document.querySelector('.dir-part-reader > .dir-part-reader-note, .dir-part-reader-room .dir-part-reader-note, .dir-part-reader-note[role="alert"]:not(.dir-part-reader-over *)')?.innerText ?? ''`);
  await g.ev(`{ const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.full && k === 'hub.fixture.marks') throw new Error('full'); return put.call(this, k, v); }; }`);
  await g.tap('Next page'); await sleep(900); const on = await seat(); await g.ev(`${g.FIND('Pen')}.click()`); await sleep(200); await g.ev('window.full = true'); await g.pen(g.on(0.2, 0.6), g.on(0.5, 0.6)); await sleep(300); await g.ev('window.full = false');
  const first = await warned(); await g.ev(`${g.FIND('Back, previous page')}.click()`); await sleep(900); const back = await said(), stays = await warned();
  await g.pen(g.on(0.2, 0.7), g.on(0.5, 0.7)); await sleep(300);
  check(on && first.startsWith('Your marks are not saving') && back.startsWith('The pen is back on your own copy') && stays === first && !(await said()) && await warned() === first, `${name}: a warning stays through the note that the pen is back, and the touch after it (${JSON.stringify([on, first, back, stays, await said(), await warned()])})`);
  // The front page takes no marks: said at the touch, still there after it, gone when they have been elsewhere.
  await g.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }))`); await sleep(900);
  await g.pen(g.on(0.3, 0.5), g.on(0.5, 0.5)); await sleep(300); const told = await said(); await g.pen(g.on(0.3, 0.5), g.on(0.5, 0.5)); await sleep(300); const again = await said();
  await g.tap('Next page'); await sleep(900); const next = await said(); await g.ev(`${g.FIND('Back, previous page')}.click()`); await sleep(900);
  check(told.startsWith('This is the concert’s information page') && again === told && !next && !(await said()), `${name}: a page that takes no marks says so at each try, and not once they have moved on (${JSON.stringify([told, again, next, await said()])})`);
  await g.done();
};

try {
  for (let i = 0; i < 200 && !(await fetch(`${base}/director`).then(r => r.ok, () => false)); i++) await sleep(200);
  /** A player's own layers: made, written on, hidden, named, deleted, put back. */
const own = async (w, h, shot) => {
  const g = await open(w, h), name = `${w} by ${h}, own layers`;
  /** Marks kept and not erased: on the first layer, and on each other one by its id. */
  const spaces = async () => { const n = {}; for (const [k, d] of Object.entries(JSON.parse(await g.ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`)))) if (k.startsWith('markings/') && k.endsWith('/pages')) for (const p of Object.values(d)) { const id = p.path?.split('#m')[1] ?? 'my'; n[id] = (n[id] ?? 0) + Object.values(p.strokes ?? {}).filter(q => q && !q.x).length; } return n; };
  /** No browser box names or deletes a layer (#reader-swipe): `asked` holds whatever one was shown for. */
  const stub = () => g.ev(`window.asked = ''; window.prompt = t => { window.asked = t; return null; }; window.confirm = t => { window.asked = t; return true; };
    new MutationObserver(() => { const d = document.querySelector('dialog.rd-ask'); if (d) window.asked = d.textContent; }).observe(document, { subtree: true, childList: true }); 0`);
  /** "+", the name typed on the new layer's page, Add. Full, the card says so and no page opens. */
  const make = async name => { await g.tap('New layer'); await sleep(350); if (!await g.ev(`!!document.querySelector('.dir-layers[data-page] [aria-label="Name of the new layer"]')`)) return; await g.type('[aria-label="Name of the new layer"]', name); await g.tap('Add this layer'); await sleep(350); };
  const undoLine = () => g.ev(`document.querySelector('.dir-layers .rd-undo > span')?.innerText ?? ''`);
  const note = () => g.ev(`document.querySelector('.dir-part-reader').innerText`);
  const bar = () => g.ev(`document.querySelector('.dir-part-reader-layerbtn').getAttribute('aria-label')`);
  const card = async () => { if (!await g.ev(CARD)) await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await g.until(CARD); await sleep(300); };
  const shut = async () => { if (await g.ev(CARD)) await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await sleep(250); };
  const rows = () => g.ev(`[...document.querySelectorAll('.dir-layers-list li')].map(l => (e => (e.tagName === 'TEXTAREA' ? e.value : e.querySelector('span').firstChild.textContent).trim())(l.querySelector('.dir-layers-name, textarea')) + ('on' in l.dataset ? '*' : '')).join(' | ')`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  await g.finger(g.on(0.2, 0.3), g.on(0.6, 0.3)); const one = await g.ev(INKS);
  // Made with the Hub slow to answer, and written on at once.
  await g.ev(`localStorage.setItem('hub.fixture.late', '1500')`); await stub(); await card(); await make('Bowings');
  check((await rows()).startsWith('Bowings* | My marks') && (await bar()).startsWith('Bowings'), `${name}: a new layer goes on top and takes the pen (${await rows()})`);
  let n = await g.ev(INKS); check(!n.own && n.gray > 20, `${name}: their first marks go gray (${JSON.stringify(n)})`);
  await shut(); await g.finger(g.on(0.2, 0.5), g.on(0.6, 0.5)); const wrote = await g.ev(INKS); await sleep(1700); n = await g.ev(INKS);
  check(wrote.own > 50 && n.own > wrote.own - 60 && n.gray > 20, `${name}: the line is there before the Hub answers and after (${wrote.own}, ${n.own})`);
  let at = await spaces(); const id = Object.keys(at).find(k => k !== 'my'); check(at.my === 1 && at[id] === 1 && Object.keys(at).length === 2, `${name}: it is kept on the new layer, and the first is as it was (${JSON.stringify(at)})`);
  await g.ev(`localStorage.removeItem('hub.fixture.late')`);
  await g.tap('Undo'); at = await spaces(); check(at.my === 1 && !at[id], `${name}: Undo takes it off its own layer (${JSON.stringify(at)})`); await g.tap('Redo');

  // Hidden while the pen is on it: nothing unseen is rubbed out or cleared, and a line shows it again.
  await card(); if (shot) await g.shot(`own-${w}x${h}`); await g.tap('Hide Bowings'); n = await g.ev(INKS); const still = `document.querySelector('.dir-part-reader-page').getBoundingClientRect().top`, top = await g.ev(still); check(!n.own && n.gray > 20 && (await note()).includes('“Bowings” is hidden'), `${name}: its eye takes it off, and the reader says what a line does (${JSON.stringify(n)})`); if (shot) await g.shot(`own-hidden-${w}x${h}`);
  await g.tap('Clear page'); check(!await g.ev('window.asked') && same(await spaces(), { my: 1, [id]: 1 }), `${name}: Clear page does not touch what is hidden`);
  await shut(); await g.tap('Eraser'); await g.finger(g.on(0.4, 0.25), g.on(0.4, 0.6)); check(same(await spaces(), { my: 1, [id]: 1 }), `${name}: the eraser takes nothing unseen, nor from another layer (${JSON.stringify(await spaces())})`);
  await g.ev(`document.querySelector('.dir-part-reader-pens button').click()`); await g.finger(g.on(0.2, 0.7), g.on(0.6, 0.7)); await sleep(150); n = await g.ev(INKS); at = await spaces();
  check(at[id] === 2 && n.own > wrote.own * 1.5 && (await note()).includes('“Bowings” is showing again') && await g.ev(still) === top, `${name}: a line on it shows it again, all of it, and the page stays where it was (${JSON.stringify([at, n, top, await g.ev(still)])})`);
  const both = at;

  // Reading: every layer in its colour. Marking opens on the layer they were on.
  await g.tap('Done marking'); await sleep(300); n = await g.ev(INKS); check(!n.gray && n.own > one.own + wrote.own, `${name}: reading, every layer is in its own colour (${JSON.stringify(n)})`);
  // The saved copy (Print makes the same file): the lines down its first page, and whether any is gray.
  await g.ev(`{ const was = HTMLCanvasElement.prototype.toBlob; window.kept = []; HTMLCanvasElement.prototype.toBlob = function (...a) {
    const d = this.getContext('2d').getImageData(Math.round(this.width * 0.4), 0, 1, this.height).data; let lines = 0, gray = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60 && !(i && d[i - 1] > 60)) { lines++; if (d[i] > 100) gray++; }
    window.kept.push([lines, gray].join()); return was.apply(this, a); }; }`);
  const saved = async () => { await g.ev('window.kept.length = 0'); await g.tap('Save this part'); await g.until('window.kept.length'); await sleep(300); return g.ev('window.kept[0]'); };
  const whole = await saved(); await g.tap('Mark'); await card(); await g.tap('Hide Bowings'); await shut(); await g.tap('Done marking'); await sleep(300); const less = await saved();
  check(whole === '3,0' && less === '1,0', `${name}: the saved copy has every layer that shows, in its own colour, and nothing of a hidden one (lines, gray: ${whole}; ${less})`);
  await g.tap('Mark'); await card(); check((await bar()).startsWith('My marks'), `${name}: marking opens on a layer that shows`); await g.tap('Show Bowings'); await g.tap('Bowings: write on it'); await shut(); await g.tap('Done marking'); await sleep(300);
  await g.tap('Mark'); await sleep(300); check((await bar()).startsWith('Bowings'), `${name}: marking opens on the layer they were on`);
  await card(); await g.tap('My marks: write on it'); n = await g.ev(INKS); check(n.own > 50 && n.gray > 20 && (await bar()).startsWith('My marks') && !await g.ev(`${g.FIND('Undo')} && !${g.FIND('Undo')}.disabled && !${g.FIND('Undo')}.ariaDisabled`), `${name}: back on the first, the other is gray and Undo starts afresh (${JSON.stringify(n)})`);
  await g.tap('Bowings: write on it');

  // Marks held by Select are let go with their layer: by its eye, and by a change of layer.
  const held = () => g.ev(`!!document.querySelector('.dir-part-reader-held')`), take = async () => { await shut(); await g.tap('Select'); await g.finger(g.on(0.4, 0.5), g.on(0.4, 0.5)); await sleep(150); return held(); };
  // Moved, what is held goes with the mark at once, long before the Hub has answered (its next drag begins there).
  const HELD = `(() => { const r = document.querySelector('.dir-part-reader-held')?.getBoundingClientRect(); return r ? Math.round(r.top) : null; })()`;
  await take(); const heldAt = await g.ev(HELD), far = g.on(0.4, 0.62)[1] - g.on(0.4, 0.5)[1];
  await g.ev(`localStorage.setItem('hub.fixture.late', '3000')`); await g.finger(g.on(0.4, 0.5), g.on(0.4, 0.62)); await sleep(300); const heldTo = await g.ev(HELD);
  check(heldAt !== null && heldTo !== null && Math.abs(heldTo - heldAt - far) < 12, `${name}: a held mark moved on a layer of their own keeps its box (${heldAt} to ${heldTo}, by ${Math.round(far)})`);
  const letGo = () => g.ev(`document.querySelector('.dir-part-reader-pens button').click()`); // or, on a phone held sideways, the bar of what is held lies over the tools
  await letGo(); await g.tap('Undo');
  // A shape there keeps its own handles too: its end pulled twice goes on from where it was left, and the other end stays.
  await g.tap('Shapes'); await g.until(g.FIND('Line')); await sleep(300); await g.tap('Line'); await g.ev(`${g.FIND('Shapes')}.click()`); await g.until(`!document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])')`);
  const ENDS = `[...document.querySelectorAll('.dir-part-reader-pulls > span')].map(b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })`;
  await g.finger(g.on(0.25, 0.3), g.on(0.6, 0.35)); await sleep(150); const e0 = await g.ev(ENDS);
  for (let i = 0; i < 2 && e0.length === 2; i++) { const [, q] = await g.ev(ENDS); await g.finger(q, [q[0] - 25, q[1] + 20]); await sleep(150); }
  const e1 = await g.ev(ENDS), slip = e0.length === 2 && e1.length === 2 ? [e1[0][0] - e0[0][0], e1[0][1] - e0[0][1], e1[1][0] - e0[1][0] + 50, e1[1][1] - e0[1][1] - 40] : [99];
  check(slip.every(v => Math.abs(v) < 6), `${name}: a line's end pulled twice on a layer of their own (${JSON.stringify([e0, e1])})`);
  await letGo(); for (let i = 0; i < 3; i++) await g.tap('Undo');
  await sleep(3300); await g.ev(`localStorage.removeItem('hub.fixture.late')`); check(same(await spaces(), both), `${name}: and Undo leaves every layer as it was (${JSON.stringify([await spaces(), both])})`);
  // Pasted on a hidden layer, a mark shows it again and stays in hand, however late the store is.
  await take(); await g.tap('Copy'); await card(); await g.tap('Hide Bowings'); await shut(); await g.ev(`localStorage.setItem('hub.fixture.late', '3000')`);
  // Paste is offered where the music is touched (#reader-paste-here).
  await g.touch('touchStart', [g.on(0.5, 0.6)]); await g.touch('touchEnd', []); await sleep(300); await g.tap('Paste'); await sleep(300); n = await g.ev(INKS); check(await held() && n.own > 20 && (await note()).includes('“Bowings” is showing again'), `${name}: pasted on a hidden layer, a mark shows it again and stays in hand (${JSON.stringify(n)})`);
  await letGo(); await g.tap('Undo'); await sleep(3300); await g.ev(`localStorage.removeItem('hub.fixture.late')`); check(same(await spaces(), both), `${name}: and Undo takes only that away (${JSON.stringify(await spaces())})`);
  let took = await take(); await card(); await g.tap('Hide Bowings'); check(took && !await held(), `${name}: its eye lets go of what is held on it (${took})`);
  await g.tap('Show Bowings'); check(!(await note()).includes('is hidden'), `${name}: shown again, it is not said to be hidden`); took = await take(); await card(); await g.tap('My marks: write on it'); check(took && !await held(), `${name}: and so does a change of layer (${took})`);
  check(same(await spaces(), both), `${name}: neither changed a mark (${JSON.stringify(await spaces())})`);
  await g.tap('Bowings: write on it'); await shut(); await g.ev(`document.querySelector('.dir-part-reader-pens button').click()`); await card();

  // A snippet is of the printed page, whichever layer the pen is on.
  await shut(); await g.tap('Snippet'); await g.finger(g.on(0.2, 0.2), g.on(0.7, 0.4)); check(await g.until(`document.querySelector('.dir-part-reader').innerText.includes('Snippet copied')`), `${name}: a snippet is copied with the pen on a layer of their own`);
  await g.ev(`document.querySelector('.dir-part-reader-pens button').click()`); await card();

  // Its name, on its page.
  await g.tap('About Bowings'); await sleep(400); if (shot) await g.shot(`own-page-${w}x${h}`);
  // A finger's height, no smaller than 16px (an iPhone zooms in on less), its words in the middle and inside the card's edges.
  const nameBox = await g.ev(`(() => { const i = document.querySelector('.dir-layers-page [aria-label="Layer name"]'), r = i.getBoundingClientRect(), c = i.closest('.dir-layers').getBoundingClientRect(), s = getComputedStyle(i), n = parseFloat; return { h: r.height, size: n(s.fontSize), off: Math.abs(n(s.paddingTop) - n(s.paddingBottom)), spare: i.clientHeight - n(s.paddingTop) - n(s.paddingBottom) - n(s.lineHeight), in: r.left >= c.left + 8 && r.right <= c.right - 8, bg: s.backgroundColor }; })()`);
  check(nameBox.h >= 44 && nameBox.size >= 16 && nameBox.off < 1 && nameBox.spare < 6 && nameBox.in && nameBox.bg === 'rgba(0, 0, 0, 0)', `${name}: the name's box is one of ours (${JSON.stringify(nameBox)})`);
  await g.ev(`(() => { const i = document.querySelector('.dir-layers-page [aria-label="Layer name"]'); i.focus(); i.value = '  Up   bows '; i.blur(); })()`); await sleep(150);
  check((await bar()).startsWith('Up bows'), `${name}: renamed (${await bar()})`);
  await g.tap('Back to the layers'); await sleep(400);

  // Deleted and put back.
  await g.tap('Edit'); if (shot) await g.shot(`own-edit-${w}x${h}`); await g.tap('Delete Up bows'); await sleep(150); n = await g.ev(INKS);
  check((await undoLine()).includes('2 marks') && !await g.ev('window.asked') && same(await spaces(), both) && (await bar()).startsWith('My marks') && !n.gray && n.own > 50, `${name}: Delete asks no box, says how many marks go, moves the pen, and keeps them stored (${await undoLine()}, ${JSON.stringify(n)})`);
  await g.tap('Put back Up bows'); await sleep(200); n = await g.ev(INKS); check(n.gray > 20 && same(await spaces(), both) && !await undoLine(), `${name}: Put back brings its marks, and the Undo line goes (${JSON.stringify(n)})`);
  await g.tap('Move Up bows down'); check((await rows()).startsWith('My marks | Up bows'), `${name}: moved down (${await rows()})`);
  // Renamed where it stands, kept as it is typed; a box left empty keeps the name.
  await g.type('[aria-label="Rename Up bows"]', 'Slurs'); await g.tap('Done'); const typed = await rows(); await g.tap('Edit'); await g.type('[aria-label="Rename Slurs"]', ''); await g.tap('Done');
  check(typed.includes('Slurs') && (await rows()).includes('Slurs') && !await g.ev('window.asked'), `${name}: renamed in the list, and an empty box keeps the name (${typed}; ${await rows()})`);
  await g.tap('Edit'); await g.type('[aria-label="Rename Slurs"]', 'Up bows'); await g.tap('Done'); await g.tap('Up bows: write on it');

  // A row swiped shows Delete; Undo brings the layer, its marks and the pen back (#reader-swipe). Marking, when every other
  // thing on the tools takes no finger's scroll.
  await card(); const LI = `[...document.querySelectorAll('.dir-layers-list li.rd-swipe')].find(l => l.innerText.includes('Up bows'))`;
  const [l, r, y] = await g.ev(`(() => { const b = ${LI}.getBoundingClientRect(); return [b.left, b.right, b.top + b.height / 2]; })()`);
  // Not a sliver of Delete at rest: a row that snaps a few pixels along shows its red edge.
  const peek = await g.ev(`(() => { const row = ${LI}; return [row.scrollLeft, row.getBoundingClientRect().right - row.querySelector('.rd-swipe-del').getBoundingClientRect().left]; })()`);
  check(peek[0] === 0 && peek[1] < 1, `${name}: no Delete shows on a row not swiped (${peek})`);
  await g.finger([r - 110, y], [l + 8, y]); await sleep(700); const slid = await g.ev(`${LI}.scrollLeft`); if (shot) await g.shot(`own-swiped-${w}x${h}`);
  check(slid > 60 && (await bar()).startsWith('Up bows') && same(await spaces(), both), `${name}: a row swiped shows Delete, and nothing is done yet (${slid})`);
  await g.tap('Swiped: delete Up bows'); await sleep(200); const gone = await undoLine(), off2 = await bar();
  await g.dab('.dir-layers .rd-undo button'); await sleep(300);
  check(gone.includes('Deleted Up bows and its 2 marks') && off2.startsWith('My marks') && (await bar()).startsWith('Up bows') && (await rows()).includes('Up bows*') && !await undoLine() && same(await spaces(), both) && !await g.ev('window.asked'), `${name}: swiped and deleted, then Undo: the layer, its marks and the pen are back (${gone}; ${off2}; ${await bar()})`);

  // Cmd+Z in a name box is the box's own: no mark comes off the page.
  await shut(); await g.finger(g.on(0.2, 0.7), g.on(0.6, 0.7)); await card(); // a line of this sitting, which Undo could take
  const marked = (await g.marks()).length; await g.tap('New layer'); await sleep(350);
  await g.ev(`document.querySelector('[aria-label="Name of the new layer"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }))`); await sleep(300);
  check(marked > 0 && (await g.marks()).length === marked, `${name}: Cmd+Z in a name box takes no mark off (${marked})`);
  await g.tap('Back to the layers'); await sleep(400); await shut(); await g.tap('Undo'); await card();
  // A hidden layer comes back hidden.
  const hidden = () => g.ev(`${LI}.hasAttribute('data-hidden')`);
  await g.tap('Hide Up bows'); await g.tap('Swiped: delete Up bows'); await sleep(200); await g.dab('.dir-layers .rd-undo button'); await sleep(300);
  check(await hidden(), `${name}: Undo brings a hidden layer back hidden`);
  await g.tap('Show Up bows'); await g.tap('Up bows: write on it');

  // Deleted on another device. With the pen on the Section's: not a word, and its Undo stays. With the pen on it: said.
  const elsewhere = async x => { await g.ev(`(() => { const K = 'hub.fixture.marks', all = JSON.parse(localStorage.getItem(K)); for (const [p, docs] of Object.entries(all)) if (p.endsWith('/parts')) for (const d of Object.values(docs)) if (d.prefs?.own?.['${id}']) d.prefs.own['${id}'].x = ${x}; localStorage.setItem(K, JSON.stringify(all)); window.dispatchEvent(new StorageEvent('storage', { key: K })); })()`); await sleep(200); };
  await g.tap('Section layer: write on it'); await shut(); await g.finger(g.on(0.2, 0.75), g.on(0.6, 0.75)); await elsewhere(Date.now()); const off = await note(), kept = (await g.marks()).length;
  await g.tap('Undo'); check(!off.includes('was deleted') && (await bar()).startsWith('Section layer') && (await g.marks()).length === kept - 1, `${name}: deleted elsewhere while they write on the Section layer: no word of it, and Undo still works there`);
  await elsewhere(0); await card(); await g.tap('Up bows: write on it');
  await elsewhere(Date.now());
  check((await bar()).startsWith('My marks') && (await note()).includes('was deleted on another device'), `${name}: deleted on another device, the pen goes to the first layer and the reader says so (${await bar()})`);
  await shut(); await g.finger(g.on(0.2, 0.8), g.on(0.6, 0.8)); at = await spaces(); check(at.my === 2 && at[id] === both[id], `${name}: and the next line is on it (${JSON.stringify(at)})`);

  // Eight at most.
  await card(); for (let i = 0; i < 8; i++) await make(`L${i}`);
  check(await g.ev(`document.querySelectorAll('.dir-layers-list li').length`) === 9 /* and the Section's */ && (await g.ev(`document.querySelector('.dir-layers-note').innerText`)).includes('8 layers'), `${name}: eight of their own at most, and the card says so (${await rows()})`);
  if (shot) await g.shot(`own-full-${w}x${h}`);
  // Deleted high up in a long list: the Undo is at the foot of what shows.
  await g.tap('Edit'); await g.tap('Delete L0'); await sleep(200); await g.ev(`document.querySelector('.dir-layers-list').scrollTop = 0`); await sleep(200);
  check(await g.ev(`(() => { const b = document.querySelector('.dir-layers .rd-undo button'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`), `${name}: the Undo is in sight however long the list`);
  await g.dab('.dir-layers .rd-undo button'); await sleep(300); await g.tap('Done');
  const box = await g.ev(`(() => { const r = document.querySelector('.dir-layers').getBoundingClientRect(), l = document.querySelector('.dir-layers-list'); return [r.left, r.top, r.right, r.bottom, l.scrollHeight > l.clientHeight ? getComputedStyle(l).overflowY : 'fits'].join(); })()`), b = box.split(',');
  check(+b[0] >= 0 && +b[1] >= 0 && +b[2] <= w && +b[3] <= h && b[4] !== 'visible', `${name}: with eight, the card is still on the screen (${box})`);

  // The longest name there can be, on the bar, on its page and among the switches outside marking.
  await g.tap('About L6'); await sleep(400);
  await g.ev(`(() => { const i = document.querySelector('.dir-layers-page [aria-label="Layer name"]'); i.focus(); i.value = 'Bowings from the concertmaster, Dec 2026'; i.blur(); })()`); await sleep(200); if (shot) await g.shot(`own-long-page-${w}x${h}`);
  const wide = () => g.ev(`[...document.querySelectorAll('.dir-layers-page header, .dir-layers-list li:not(.rd-swipe), .dir-layers-list li.rd-swipe > .dir-layers-name, .dir-part-reader-layerbtn, .dir-part-reader-sheet .dir-part-reader-opts > *')].filter(e => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden' && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth)).map(e => e.innerText).join(' | ')`);
  check(!await wide() && await g.ev(`(() => { const [b, t, d] = [...document.querySelector('.dir-layers-page header').children].map(e => e.getBoundingClientRect()); return b.right <= t.left && t.right <= d.left; })()`), `${name}: a long name stays inside its page (${await wide()})`);
  await g.tap('Back to the layers'); await sleep(400); check(!await wide(), `${name}: and its row, and the bar (${await wide()})`);
  // At the largest text a long word of their own takes room from beside Done, and covers no arrow.
  await g.ev(`void (document.documentElement.dataset.mSize = 'largest')`); await sleep(400); { const b = await g.ev(BESIDE), on = await g.ev(NAME); check(b[1] && on.whole, `${name}: nor does it cover an arrow at the largest text (${on.name}: ${b})`); if (shot) await g.shot(`own-largest-${w}x${h}`); }
  await g.ev(`void (document.documentElement.dataset.mSize = '')`); await sleep(300); if (shot) await g.shot(`own-long-${w}x${h}`);

  // The page moved none of it, and a turn there and back keeps every layer.
  await shut(); await sleep(900); n = await g.ev(INKS); await g.tap('Next page'); await sleep(500); await g.tap('Previous page'); await sleep(1200); const back = await g.ev(INKS);
  check(Math.abs(back.own - n.own) < 60 && Math.abs(back.gray - n.gray) < 60, `${name}: a turn there and back keeps every layer (${JSON.stringify([n, back])})`);

  // In a book, a part whose first layer is hidden: turned to while marking, the pen is on one that shows.
  const own = async () => { await card(); const k = await g.ev(`[...document.querySelectorAll('.dir-layers-list button[aria-label*=": write on it. "]')].map(b => b.ariaLabel.split('. ')[0]).filter(t => !t.startsWith('Section')).join()`); await shut(); return k; };
  let turns = 0; while (turns < 30 && await own() !== 'My marks: write on it') { await g.tap('Next page'); await sleep(500); turns++; }
  await card(); await make('Second'); await g.tap('Hide My marks'); await shut(); await sleep(300);
  for (let i = 0; i < turns; i++) { await g.tap('Previous page'); await sleep(500); } // it opens where it was left
  await sleep(600); await g.start();
  for (let i = 0; i < turns; i++) { await g.tap('Next page'); await sleep(500); }
  const was = await spaces(), there = await bar(); await g.finger(g.on(0.2, 0.5), g.on(0.6, 0.5)); at = await spaces();
  check(turns < 30 && there.startsWith('Second') && at.my === was.my && !(await note()).includes('is showing again'), `${name}: turned to a part whose first layer is hidden, the pen is on one that shows (${turns} turns, ${there}, ${JSON.stringify([was, at])})`);
  await card(); await g.tap('Show My marks'); check((await bar()).startsWith('Second'), `${name}: and showing the other layer does not move the pen (${await bar()})`); await shut();
  for (let i = 0; i < turns; i++) { await g.tap('Previous page'); await sleep(500); }
  await sleep(600); await g.tap('Done marking'); await sleep(300); for (const b of ['More', 'Settings', 'Display']) { await g.ev(`[...document.querySelectorAll('.dir-part-reader button')].find(b => (b.ariaLabel ?? b.textContent).startsWith('${b}')).click()`); await sleep(300); } if (shot) await g.shot(`own-more-${w}x${h}`);
  check(await g.ev(`[...document.querySelectorAll('.dir-part-reader-sheet .dir-part-reader-opts button')].some(b => b.innerText.includes('Bowings from'))`) && !await wide(), `${name}: More, Settings, Display shows and hides them too, outside marking (${await wide()})`);
  await g.done();
};

/** A layer duplicated, and copied into another piece (#reader-layer-copy). */
const copies = async (w, h, shot) => {
  const g = await open(w, h), name = `${w} by ${h}, copied layers`;
  /** Every marks space with marks: its path, and by page what is on it, in order of the marks' ids. */
  const kept = async () => { const out = {}; for (const [k, d] of Object.entries(JSON.parse(await g.ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`)))) if (k.startsWith('markings/') && k.endsWith('/pages')) for (const [page, p] of Object.entries(d)) { const s = Object.entries(p.strokes ?? {}).filter(([, q]) => q && !q.x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, q]) => q.pts); if (p.path && s.length) (out[p.path] ??= {})[page] = s; } return out; };
  const bar = () => g.ev(`document.querySelector('.dir-part-reader-layerbtn').getAttribute('aria-label')`), said = () => g.ev(`[...document.querySelectorAll('.dir-layers-note')].map(x => x.innerText).join('')`);
  const card = async () => { if (!await g.ev(CARD)) await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await g.until(CARD); await sleep(300); };
  const shut = async () => { if (await g.ev(CARD)) await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await sleep(250); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), AT = `document.querySelector('.dir-part-reader-at').textContent`;
  /** To the next page: on a short screen a press first goes down the page. */
  const page = async way => { const was = await g.ev(AT); for (let i = 0; i < 6 && await g.ev(AT) === was; i++) { await g.tap(way); await sleep(600); } await g.ev(`document.querySelector('.dir-part-reader-area').scrollTo(0, 0)`); await sleep(200); };
  const copy = async (layer, how) => { await card(); await g.tap(`About ${layer}`); await sleep(350); await g.tap(how); await sleep(300); };

  await g.finger(g.on(0.2, 0.3), g.on(0.6, 0.3)); await g.finger(g.on(0.2, 0.4), g.on(0.5, 0.45)); await g.tap('Eraser'); await g.finger(g.on(0.4, 0.38), g.on(0.4, 0.5)); // one of two erased
  await g.ev(`document.querySelector('.dir-part-reader-pens button').click()`); await page('Next page'); await g.finger(g.on(0.2, 0.3), g.on(0.5, 0.3)); await page('Previous page');
  const first = await kept(), [home] = Object.keys(first), ink = await g.ev(INKS);
  check(Object.keys(first).length === 1 && Object.keys(first[home]).length === 2 && Object.values(first[home]).every(l => l.length === 1), `${name}: a mark on each of two pages to begin with (${JSON.stringify(first)})`);

  // Duplicated while the Hub is slow: there at once, the pen on it, both pages, and not what was erased.
  await g.ev(`localStorage.setItem('hub.fixture.late', '1500')`); await card(); await g.tap('About My marks'); await sleep(350);
  // Pressed twice, the second as the page slides away: one copy (the count below).
  await g.until(`[...document.querySelectorAll('.dir-part-reader button')].some(b => b.textContent.trim() === 'Duplicate')`);
  await g.ev(`(async () => { const b = [...document.querySelectorAll('.dir-part-reader button')].find(b => b.textContent.trim() === 'Duplicate'); b.click(); await new Promise(r => setTimeout(r, 80)); b.click(); })()`); await sleep(300);
  check((await bar()).startsWith('My marks copy'), `${name}: the copy is on top with the pen on it (${await bar()})`);
  const at1 = await g.ev(INKS); check(at1.own > ink.own - 40, `${name}: its marks are on the page before the Hub has answered (${at1.own}, ${ink.own})`);
  await sleep(1800); await g.ev(`localStorage.removeItem('hub.fixture.late')`);
  const two = await kept(), twin = Object.keys(two).find(p => p !== home);
  check(Object.keys(two).length === 2 && twin?.startsWith(`${home}#m`) && same(two[twin], first[home]) && same(two[home], first[home]), `${name}: the same marks, page for page, and the first layer as it was`);
  if (shot) await g.shot(`copy-${w}x${h}`);
  await shut(); await g.tap('Eraser'); await g.finger(g.on(0.4, 0.25), g.on(0.4, 0.35)); const less = await kept();
  check(same(less[home], first[home]) && Object.keys(less[twin]).length === 1, `${name}: rubbed out on the copy, it stays on the first`); await g.tap('Undo'); check(same(await kept(), two), `${name}: and Undo brings it back`);

  // Nothing to copy, then copied, and pasted in the next piece: page for page again, and none past its end.
  await card(); await g.tap('New layer'); await sleep(350); await g.type('[aria-label="Name of the new layer"]', 'Empty'); await g.tap('Add this layer'); await sleep(350); await copy('Empty', 'Copy for another piece'); check((await said()).includes('nothing on this layer'), `${name}: an empty layer is not copied, and it says so (${await said()})`);
  await g.tap('Back to the layers'); await sleep(350); check(!await g.ev(`!!${g.FIND('Paste')}`), `${name}: with nothing copied there is no Paste`);
  await copy('My marks copy', 'Copy for another piece'); check((await said()).includes('2 marks') && !(await bar()).startsWith('My marks:'), `${name}: copied, it says how many marks and what to do next, and the pen stays (${await said()})`); if (shot) await g.shot(`copied-${w}x${h}`);
  await g.tap('Back to the layers'); await sleep(350); check(await g.ev(`!!${g.FIND('Paste')}`), `${name}: Paste is under the layers`); await shut();
  let turns = 0; while (turns < 30 && !(await bar()).startsWith('My marks')) { await page('Next page'); turns++; }
  // Tapped twice in one place: the rows have moved by the second tap, and whatever is under it then is left alone.
  await card(); await g.ev(`(async () => { const b = ${g.FIND('Paste')}, r = b.getBoundingClientRect(); b.click(); await new Promise(r => setTimeout(r, 120)); document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.click(); })()`); await sleep(400); let all, there; for (let i = 0; i < 25 && !there; i++) { if (i) await sleep(200); all = await kept(); there = Object.keys(all).find(p => !p.startsWith(home)); } // it asks for the page's size first
  check(turns < 30 && there?.includes('#m') && (await bar()).startsWith('My marks'), `${name}: in the next piece it makes a layer, with the pen on it (${turns} turns, ${there})`);
  check(Object.keys(all).length === 3, `${name}: Paste tapped twice makes one layer (${Object.keys(all).length - 2})`);
  const want = Object.fromEntries(Object.entries(first[home]).filter(([p]) => p in (all[there] ?? {}))), gone = 2 - Object.keys(want).length;
  check(same(all[there], want) && Object.keys(want).length > 0 && same(all[home], first[home]) && same(all[twin], two[twin]), `${name}: the same marks on the same pages, and the first piece as it was`);
  check((gone > 0) === await g.ev(`document.querySelector('.dir-part-reader').innerText.includes('past its end')`), `${name}: nothing is said to be left out unless it was (${gone})`);
  if (shot) await g.shot(`pasted-${w}x${h}`);
  await g.done();
};

// One size alone with --size 834x1194, so two can run side by side.
if (!arg('--size') || arg('--size') === 'join') await join2();
if (arg('--size') !== 'join') for (const [w, h] of [[834, 1194], [440, 956], [390, 844], [375, 812], [360, 780], [320, 568], [844, 390]]) if (!arg('--size') || arg('--size') === `${w}x${h}`) await Promise.all([arg('--only') === 'copies' || layers(w, h, true).then(() => own(w, h, true)), copies(w, h, true)]);
} catch (e) { check(false, String(e?.stack ?? e)); }
check(!errors.length, `no errors ${errors.slice(0, 2).join(' ')}`);
await new Promise(r => { p.once('exit', r); p.kill(); });
if (server) process.kill(-server.pid);
rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-layers browser check: ok');
process.exit(failed ? 1 : 0);
