#!/usr/bin/env node
/**
 * The reader's shapes (#reader-shapes) in a real Chrome, on the AISO fixtures: each is picked and drawn with a finger and
 * with a Pencil, and what is kept is read back. By hand, a few minutes in all.
 *
 *   node scripts/reader-shapes.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--part 1|2|handles|quick]
 *
 * Without --url it starts its own dev server. Not an iPad: whether a real touch is cancelled is the Simulator's to say.
 */
import { PAST_FRONT } from './reader-past-front.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodePts, shapePts } from '../src/director/member/markings.ts';
import { SHAPE_LIST, findShape } from '../src/director/member/shapes.ts';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5800 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'shapes-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

/** The reader, marking, on a whole concert as a player. `hide`: with the bars hiding by themselves, as a player has them. */
async function open(w, h, hide = false) {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1'); localStorage.setItem('hub.partReader.settings', '{"autoHide":${hide}}');` });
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
    f('pointerdown', l[0]); for (const q of l.slice(1)) { f('pointermove', q); await new Promise(r => setTimeout(r, 8)); } for (let i = 0; i < 16; i++) { await new Promise(r => setTimeout(r, 60)); window.seen = ${seen}; if (!(window.seen?.side >= 3)) break; } f('pointerup', l.at(-1)); })()`); await sleep(120); return ev('window.seen'); };
  /** A shape picked in its card, and the card shut again: on a phone it lies over most of the page. */
  const pick = async word => { await tap('Shapes'); await until(FIND(word)); await sleep(300); await tap(word); await tap('Shapes'); await until(`!document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])')`); }; // once it has grown, or the button moves from under the finger
  /** Every mark kept and not erased, oldest first. */
  const marks = async () => Object.values(JSON.parse(await ev(`localStorage.getItem('hub.fixture.marks') ?? '{}'`))).flatMap(d => Object.values(d)).flatMap(d => Object.entries(d.strokes ?? {})).filter(([, s]) => s && !s.x).map(([k, s]) => ({ id: k, ...s })).sort((a, b) => a.t - b.t);
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  const start = async () => {
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await until(FIND('Open all my music'), 40_000);
  await ev(`${FIND('Open all my music')}.click()`);
  await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1500); await ev(PAST_FRONT);
  if (await ev(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`)) { await touch('touchStart', [[w / 2, h / 2]]); await touch('touchEnd', []); await sleep(600); }
  await tap('Mark'); await until(FIND('Done marking')); await sleep(300);
  };
  await start();
  const page = await ev(`(() => { const r = document.querySelector('.dir-part-reader-page').getBoundingClientRect(), t = document.querySelector('.dir-part-reader-tools').getBoundingClientRect(); return { l: Math.max(r.left, 0), t: Math.max(r.top, 0), r: Math.min(r.right, innerWidth), b: Math.min(r.bottom, t.top > innerHeight / 2 ? t.top : innerHeight) }; })()`);
  const on = (x, y) => [page.l + (page.r - page.l) * x, page.t + (page.b - page.t) * y];
  return { start, ev, until, tap, pick, finger, pen, touch, marks, shot, send, on, FIND, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}

/** The magnifier: null while it is away, else how far its middle is from (x, y) sideways, whether it is clear of that point,
 *  and whether ink shows within its ring. */
const GLASS = ([x, y]) => `(() => { const l = document.querySelector('.dir-part-reader-loupe'); if (!l || l.hidden) return null; const r = l.getBoundingClientRect(), n = Math.round(l.width / 16), d = l.getContext('2d').getImageData(l.width / 2 - n, l.height / 2 - n, 2 * n, 2 * n).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 2] < 90) dark++; return { side: Math.abs(r.left + r.width / 2 - ${x}), clear: r.bottom < ${y} || r.top > ${y}, whole: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, ink: dark > 0 }; })()`;
const shows = (s, edge, bare) => !!s && s.clear && s.whole && (s.ink || bare) && (edge || s.side < 3);

/** Every shape, picked in the card and drawn. */
const draws = async (w, h, by) => {
  const g = await open(w, h), name = `${w} by ${h}, ${by}`;
  for (const [i, d] of SHAPE_LIST.entries()) {
    const was = (await g.marks()).length, x = 0.1 + 0.3 * (i % 3), y = 0.1 + 0.16 * Math.floor(i / 3), a = g.on(x, y), b = g.on(x + 0.2, y + 0.05);
    // The second way too: right to left, which used to turn a slur and a bracket over.
    const [from, to] = i % 2 ? [b, a] : [a, b];
    await g.pick(d.word);
    check(await g.ev(`!!${g.FIND(`Shapes: ${d.word}`)}`), `${name}: the button says ${d.word}`);
    let seen = null;
    if (by === 'pen') seen = await g.pen(from, to, GLASS(to)); else await g.finger(from, to, async () => { for (let i = 0; i < 16 && !(seen?.side < 3); i++) { await sleep(60); seen = await g.ev(GLASS(to)); if (to[0] < 110 || to[0] > w - 110) break; } }); // a busy computer draws the last step late
    check(shows(seen, to[0] < 110 || to[0] > w - 110, d.id.startsWith('oval')) && // a circle's line never reaches the corner dragged
      await g.ev(GLASS(to)) === null, `${name}: ${d.word}: the magnifier shows the end being placed, clear of it, and goes on the lift (${JSON.stringify(seen)})`);
    const now = await g.marks(), got = now.length === was + 1 ? findShape(now.at(-1)) : null;
    check(got?.id === d.id, `${name}: ${d.word} is drawn and kept, one mark (${now.length - was}, ${got?.id})`);
  }
  await g.shot(`${w}x${h}-${by}`);
  const n = (await g.marks()).length;
  await g.tap('Undo'); check((await g.marks()).length === n - 1, `${name}: one Undo takes one shape`);
  if (by === 'pen') {
    // A palm: a hand lying on the page while the Pencil draws, and one that moves after it, leave nothing of their own.
    const was = (await g.marks()).length;
    await g.finger(g.on(0.5, 0.7), g.on(0.5, 0.72), () => g.pen(g.on(0.2, 0.3), g.on(0.5, 0.4)));
    check((await g.marks()).length === was + 1, `${name}: with a hand on the page the Pencil's shape is the only mark (${(await g.marks()).length - was})`);
    await sleep(1500); // past PALM_MS, so it is the Pencil having been used that stops it
    await g.finger(g.on(0.5, 0.5), g.on(0.52, 0.6));
    check((await g.marks()).length === was + 1, `${name}: a hand that moves after the Pencil draws no shape`);
  }
  await g.done();
};

/** A hand that lands before the Pencil's first touch of the reading: it had begun a shape, which goes for the Pencil's. */
/** A shape stays held after it is drawn (#reader-shapes): the card changes it live, one drag of a slider is one Undo. */
const keeps = async (w, h) => {
  const g = await open(w, h), name = `held at ${w} by ${h}`, HELD = `!!document.querySelector('.dir-part-reader-held')`, CARD = `!!document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])')`;
  const one = async () => (await g.marks())[0], tapPage = async (x, y) => { await g.touch('touchStart', [g.on(x, y)]); await g.touch('touchEnd', []); await sleep(200); };
  const key = async (k, mod) => { await g.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, metaKey: ${!!mod}, bubbles: true, cancelable: true }))`); await sleep(200); };
  /** How much is painted on the kept ink and on the live canvas. */
  const inked = () => g.ev(`[...document.querySelectorAll('.dir-part-reader-page canvas.dir-part-reader-ink')].map(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })`);
  const slide = async (word, part, mid) => {
    const [x0, y, x1] = await g.ev(`(() => { const i = document.querySelector('.dir-part-reader-shapecard:not([data-open="off"]) input[aria-label="${word}"]'); i.scrollIntoView({ block: 'nearest' }); const r = i.getBoundingClientRect(), k = (i.value - i.min) / (i.max - i.min); return [r.left + 14 + (r.width - 28) * k, r.top + r.height / 2, r.left + 14 + (r.width - 28) * ${part}]; })()`);
    await g.finger([x0, y], [x1, y], mid); await sleep(150);
  };
  await g.pick('Arrow');
  await g.finger(g.on(0.2, 0.12), g.on(0.6, 0.16)); await sleep(200);
  check(await g.ev(HELD), `${name}: the arrow just drawn is held`);
  const first = await one();
  await g.tap('Shapes'); await g.until(CARD); await sleep(300);
  check(await g.ev(HELD), `${name}: opening the card keeps it held`);
  let seen = null, stored = null;
  await slide('Size', 0.8, async () => { seen = await inked(); stored = await one(); });
  const big = await one(), f = findShape(big);
  check(seen[0] === 0 && seen[1] > 0 && stored.w === first.w, `${name}: Size is seen on it as the finger moves, and not kept yet (${JSON.stringify(seen)})`);
  check(big.w > first.w * 1.5 && f?.id === 'arrow' && big.id === first.id, `${name}: let go, it is kept: thicker, still an arrow with a solid head (${first.w} to ${big.w}, ${f?.id})`);
  await slide('Opacity', 0.4);
  await g.tap('Red'); await sleep(200);
  const red = await one();
  check(red.color === 'r' && red.a < 0.6 && red.w === big.w, `${name}: Opacity and a colour change it too (${JSON.stringify([red.color, red.a, red.w])})`);
  await key('z', true); check((await one()).color === first.color && (await one()).a === red.a, `${name}: one Undo takes back the colour alone`);
  await key('z', true); check((await one()).a === first.a && (await one()).w === big.w, `${name}: one Undo takes back the whole drag of Opacity`);
  await key('z', true); check(JSON.stringify(await one()) === JSON.stringify(first), `${name}: one Undo takes back the whole drag of Size, points and all`);
  check(await g.ev(HELD), `${name}: and it is still held`);
  await key('z', true); check((await g.marks()).length === 0 && !(await g.ev(HELD)), `${name}: the Undo that takes the shape away lets it go`);
  await g.tap('Shapes'); await g.until('!' + CARD).catch(() => {});
  if (await g.ev(CARD)) await tapPage(0.05, 0.03);
  // The next one keeps the look. A tap that shuts the card keeps it held; the next tap lets it go and draws nothing.
  await g.finger(g.on(0.2, 0.12), g.on(0.6, 0.16)); await sleep(200);
  const next = await one();
  check(next.color === 'r' && next.w === big.w && next.a === red.a, `${name}: the next shape keeps the look (${JSON.stringify([next.color, next.w, next.a])})`);
  await g.tap('Shapes'); await g.until(CARD); await sleep(300); await tapPage(0.05, 0.03);
  check(!(await g.ev(CARD)) && await g.ev(HELD), `${name}: a tap that shuts the card keeps the shape held`);
  await tapPage(0.05, 0.03);
  check(!(await g.ev(HELD)) && (await g.marks()).length === 1, `${name}: the next tap lets it go, and draws nothing`);
  await g.finger(g.on(0.2, 0.2), g.on(0.6, 0.24)); await sleep(200);
  await g.finger(g.on(0.2, 0.28), g.on(0.6, 0.32)); await sleep(200);
  check((await g.marks()).length === 3 && await g.ev(`document.querySelectorAll('.dir-part-reader-held').length === 1`), `${name}: a drag beside a held shape draws a new one, and that one is held`);
  await key('d', true); check((await g.marks()).length === 4 && await g.ev(HELD), `${name}: Duplicate copies it`);
  await key('Delete'); check((await g.marks()).length === 3 && !(await g.ev(HELD)), `${name}: Delete takes it away`);
  await g.finger(g.on(0.2, 0.36), g.on(0.6, 0.4)); await sleep(200);
  await key('Escape'); check(!(await g.ev(HELD)) && (await g.marks()).length === 4 && await g.ev(`!!${g.FIND('Done marking')}`), `${name}: Escape lets it go and marking goes on`);
  // Two dots, one straight after the other, are two Undos (a colour picker's many colours are one).
  await g.finger(g.on(0.2, 0.44), g.on(0.6, 0.48)); await sleep(200);
  const col = async () => (await g.marks()).at(-1).color, before = await col();
  await g.tap('Shapes'); await g.until(CARD); await sleep(300);
  await g.ev(`${g.FIND('Green')}.click(); setTimeout(() => ${g.FIND('Blue')}.click(), 300)`); await sleep(600);
  const blue = await col(); await key('z', true); const green = await col(); await key('z', true);
  check(new Set([before, blue, green]).size === 3 && await col() === before, `${name}: two colours tapped quickly are two Undos (${JSON.stringify([before, green, blue])})`);
  // Another layer: what was held on this one is let go, or the card would change it from there.
  await tapPage(0.05, 0.03); check(await g.ev(HELD), `${name}: still held before the layer changes`);
  await g.ev(`document.querySelector('.dir-part-reader-layerbtn').click()`); await sleep(300); await g.ev(`${g.FIND('Section layer: write on it')}.click()`); await sleep(300);
  check(!(await g.ev(HELD)), `${name}: another layer lets it go`);
  await g.done();
};
/** With a Pencil in use, the hand shuts the card and the Pencil taps while it rests there: the shape stays held. */
const rest = async () => {
  const g = await open(834, 1194), HELD = `!!document.querySelector('.dir-part-reader-held')`, at = g.on(0.05, 0.03);
  await g.pick('Box'); await g.pen(g.on(0.2, 0.12), g.on(0.6, 0.16)); await sleep(200);
  await g.tap('Shapes'); await g.until(`!!document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])')`); await sleep(700);
  await g.touch('touchStart', [g.on(0.5, 0.03)]); await g.pen(at, at); await g.touch('touchEnd', []); await sleep(200);
  check(await g.ev(HELD) && (await g.marks()).length === 1, 'a hand shuts the card as the Pencil taps: the shape stays held');
  await sleep(700); await g.pen(at, at); await sleep(200);
  check(!(await g.ev(HELD)) && (await g.marks()).length === 1, 'the Pencil\'s next tap lets it go');
  await g.done();
};
const palm = async () => {
  const g = await open(834, 1194), a = g.on(0.2, 0.3), b = g.on(0.6, 0.35);
  await g.pick('Box');
  await g.finger(g.on(0.5, 0.7), g.on(0.7, 0.8), () => g.pen(a, b));
  const now = await g.marks(), f = now[0] && findShape(now[0]), at = f && 'box' in f ? f.box : null;
  const wide = at && (at.x1 - at.x0) / (at.y1 - at.y0), want = (b[0] - a[0]) / (b[1] - a[1]);
  check(now.length === 1 && f?.id === 'rect' && Math.abs(wide / want - 1) < 0.1, `a hand down before the Pencil: the one mark is the Pencil's box (${now.length}, ${f?.id}, ${wide?.toFixed(2)} for ${want.toFixed(2)})`);
  await g.done();
};

/** A hairpin dragged by its closed tip, which stays level while the finger goes up or down: the magnifier shows the tip, clear of the finger. */
const tips = async () => {
  const g = await open(834, 1194);
  for (const [word, from, to] of [['Diminuendo', 0.3, 0.6], ['Crescendo', 0.6, 0.3]]) for (const down of [-0.06, 0.06]) {
    const a = g.on(from, 0.5), b = g.on(to, 0.5 + down);
    await g.pick(word);
    let seen = null; await g.finger(a, b, async () => { await sleep(60); seen = await g.ev(GLASS(b)); });
    check(shows(seen), `${word} by its tip, ${down < 0 ? 'up' : 'down'}: the magnifier shows the tip, clear of the finger (${JSON.stringify(seen)})`);
    await g.tap('Undo');
  }
  await g.done();
};

/** The card: open while things change, whole on the screen, one Size for the next shape, shut by the first touch on the page. */
const card = async (w, h) => {
  const g = await open(w, h, true), name = `the card at ${w} by ${h}`, OPEN = `!!document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])')`;
  const old = await g.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().toJSON()`);
  await g.tap('Shapes'); await g.until(OPEN); await sleep(400);
  // Over the page's own top: a small phone, where only the button is left to shut it.
  const box = await g.ev(`(() => { const Y = ${g.on(0.1, 0.05)[1]}, c = document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])'), r = c.getBoundingClientRect(); return { in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, all: c.scrollHeight <= c.clientHeight + 1, r: [r.left, r.top, r.right, r.bottom].map(Math.round), over: r.top <= Y + 8, small: [...c.querySelectorAll('button, input')].filter(b => b.getBoundingClientRect().height < 28).length }; })()`);
  check(box.in && box.small === 0 && (box.all || h === 568), `${name}: is whole on the screen (${JSON.stringify(box)})`);
  await g.shot(`card-${w}x${h}`);
  await g.tap('Arrow'); await g.tap('Red'); 
  const slide = async (word, part) => { const [x0, y, x1] = await g.ev(`(() => { const i = document.querySelector('.dir-part-reader-shapecard:not([data-open="off"]) input[aria-label="${word}"]'); i.scrollIntoView({ block: 'nearest' }); const r = i.getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.right]; })()`); await g.finger([x0 + (x1 - x0) * 0.3, y], [x0 + (x1 - x0) * part, y]); };
  await slide('Size', 0.8); await slide('Opacity', 0.5);
  check(await g.ev(OPEN), `${name}: a shape, a colour and both sliders leave it open`);
  check(await g.ev(`document.activeElement === document.querySelector('.dir-part-reader')`), `${name}: the reader has the keyboard again, for a pedal`);
  check(JSON.stringify(await g.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().toJSON()`)) === JSON.stringify(old), `${name}: the page stays still under it`);
  if (box.over) { await g.tap('Shapes'); check(!(await g.ev(OPEN)), `${name}: its button shuts it`); }
  // The page's own corner, clear of the card.
  await g.finger(g.on(0.1, 0.05), g.on(0.3, 0.1));
  const m = (await g.marks()).at(-1);
  check(!(await g.ev(OPEN)) && m && findShape(m)?.id === 'arrow' && m.w > 4 && m.a < 0.8 && m.a > 0.2 && m.color === 'r', `${name}: ${box.over ? 'the next' : 'the first'} drag draws the arrow, red, thick and faint, with the card away (${m && JSON.stringify([m.color, m.w, m.a])})`);
  // A pedal after a custom colour: the colour box still has the keyboard, and the page turns all the same. Focus by script counts
  // as the keyboard's own, so `matches` is made to answer as after a touch: whether a touch does is not tested here. A page wider than the screen is tall is read down before it turns.
  const at = () => g.ev(`(() => { const c = document.querySelector('.dir-part-reader-page canvas[role=img]'); return c.getAttribute('aria-label').match(/pages? (\\d+)/)?.[1] + ' at ' + Math.round(c.getBoundingClientRect().top); })()`);
  for (const key of [' ', 'ArrowRight']) {
    await g.tap('Shapes'); await g.until(OPEN); await sleep(300);
    if (h < 500 && key === ' ') check(await g.ev(`getComputedStyle(document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])')).maxHeight === ${h * 0.8} + 'px'`), `${name}: it is as tall as it can be, wherever the tools are`);
    const was = await at();
    await g.ev(`(() => { const i = document.querySelector('.dir-part-reader-shapecard:not([data-open="off"]) input[type=color]'); i.focus(); i.matches = () => true; i.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true })); })()`);
    await sleep(600);
    const now = await at();
    check(now !== was, `${name}: ${key === ' ' ? 'Space' : 'an arrow'} moves on while the colour box has the keyboard (${was} to ${now})`);
    if (!await g.ev(`!!${g.FIND('Done marking')}`)) { await g.until(g.FIND('Mark')); await g.ev(`${g.FIND('Mark')}.click()`); }
    await g.until(g.FIND('Done marking')); await sleep(300);
  }
  // Beside the paper, in the quarter that turns the page.
  const edge = await g.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().left / 2`);
  if (w > h && h > 500) check(edge > 8, `${name}: there is room beside the paper (${edge})`);
  if (edge > 8) {
    await g.tap('Shapes'); await g.until(OPEN); await sleep(300);
    const was = await at();
    await g.touch('touchStart', [[edge, h * 0.3]]); await g.touch('touchEnd', []); await sleep(500);
    check(!(await g.ev(OPEN)) && (await at()) === was, `${name}: a tap beside the paper only shuts it`);
  }
  // On an iPad the page's arrows are in sight beside the card.
  if (w > 800 && h > 500) {
    await g.tap('Shapes'); await g.until(OPEN); await sleep(300);
    const was = await at();
    await g.tap('Next page'); await sleep(500);
    check(!(await g.ev(OPEN)) && (await at()) === was, `${name}: a tap on a page arrow only shuts it`);
    await g.tap('Next page'); await sleep(500);
    check((await at()) !== was, `${name}: and the next one turns`);
  }
  // Left open, it goes with marking: the bars hide by themselves again and nothing unseen takes an Escape.
  const leave = async () => {
    await g.tap('Shapes'); await g.until(OPEN); await sleep(300);
    await g.ev(`${g.FIND('Done marking')}.click()`); await g.until(`!document.querySelector('.dir-part-reader').hasAttribute('data-draw')`);
    check(!(await g.ev(OPEN)), `${name}: Done takes it away`);
    check(await g.until(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`, 9000), `${name}: and the bars hide by themselves after`);
  };
  // Pressed and let go where it was, a slider keeps no keyboard.
  if (!box.over) {
    await g.tap('Shapes'); await g.until(OPEN); await sleep(300);
    const [sx, sy] = await g.ev(`(() => { const i = document.querySelector('.dir-part-reader-shapecard:not([data-open="off"]) input[aria-label="Size"]'), r = i.getBoundingClientRect(); i.focus(); return [r.left + r.width * (i.value - i.min) / (i.max - i.min), r.top + r.height / 2]; })()`);
    await g.touch('touchStart', [[sx, sy]]); await g.touch('touchEnd', []); await sleep(100);
    check(await g.ev(`document.activeElement?.type !== 'range'`), `${name}: a slider touched and not moved keeps no keyboard`);
    await g.touch('touchStart', [g.on(0.1, 0.02)]); await g.touch('touchEnd', []); await sleep(100);
    check(!(await g.ev(OPEN)) && (await g.marks()).length === 1, `${name}: a tap on the page only shuts it`);
  }
  await leave();
  await g.done();
};

/** A held shape's own handles (#reader-shapes): an end moves alone, a side changes one direction, and old marks have them too. */
const pulls = async (w, h) => {
  const g = await open(w, h), name = `handles at ${w} by ${h}`, SPANS = `[...document.querySelectorAll('.dir-part-reader-pulls > span')]`;
  const at = () => g.ev(`${SPANS}.map(b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, Number(b.dataset.i)]; })`);
  const undo = async () => { await g.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }))`); await sleep(150); };
  const near = (a, b, by = 0.3) => a.every((v, i) => Math.abs(v - b[i]) <= by);
  const a = g.on(0.3, 0.2), b = g.on(0.7, 0.36);
  for (const d of SHAPE_LIST) {
    await g.pick(d.word); await g.finger(a, b); await sleep(120);
    const was = (await g.marks()).at(-1), f = findShape(was), hs = await at();
    let during = null, glass = null;
    if ('ends' in f) {
      check(hs.length === 2 && await g.ev(`!document.querySelector('.dir-part-reader-handle')`), `${name}, ${d.word}: a handle on each end, and no round one (${hs.length})`);
      const to = [hs[1][0] - 40, hs[1][1] + 70];
      await g.finger(hs[1], to, async () => { await sleep(40); during = await g.ev(`${SPANS}.map(b => getComputedStyle(b).opacity).join()`); glass = await g.ev(GLASS(to)); });
      const now = (await g.marks()).at(-1), n = findShape(now);
      check(n?.id === f.id && near(n.ends.slice(0, 2), f.ends.slice(0, 2)) && n.ends[2] < f.ends[2] - 5 && n.ends[3] > f.ends[3] + 10 && now.w === was.w && now.id === was.id, `${name}, ${d.word}: one end moves, the other stays, still that shape (${n?.id})`);
      check(during === '0,0' && !!glass, `${name}, ${d.word}: the handles hide under the glass while an end is dragged (${during})`);
    } else {
      const side = hs.find(p => p[2] === 3), box = f.box;
      check(!!side && hs.length >= 2 && (w < 500 || hs.length === 8), `${name}, ${d.word}: handles round the box (${hs.length})`);
      await g.finger(side, [side[0] - 50, side[1] + 30], async () => { await sleep(40); glass = await g.ev(GLASS(side)); });
      const now = (await g.marks()).at(-1), n = findShape(now);
      check(n?.id === f.id && near([n.box.x0, n.box.y0, n.box.y1], [box.x0, box.y0, box.y1]) && n.box.x1 < box.x1 - 10 && now.w === was.w && glass === null, `${name}, ${d.word}: a side changes the width alone, the line as thick, no glass (${n?.id})`);
      const corner = (await at()).find(p => p[2] === 4);
      if (corner) {
        await g.finger(corner, [corner[0] + 30, corner[1] + 40]);
        const c = findShape((await g.marks()).at(-1));
        check(c?.id === f.id && near([c.box.x0, c.box.y0], [box.x0, box.y0]) && c.box.x1 > n.box.x1 + 5 && c.box.y1 > n.box.y1 + 5, `${name}, ${d.word}: a corner changes both, the opposite one stays`);
        await undo();
      }
    }
    await undo();
    check(JSON.stringify((await g.marks()).at(-1)) === JSON.stringify(was), `${name}, ${d.word}: one Undo a pull`);
    await undo();
    check((await g.marks()).length === 0, `${name}, ${d.word}: and then the shape itself`);
  }
  // Marks from before, and one nobody can name: an open arrow, a slanted hairpin.
  await g.pick('Arrow'); await g.finger(a, b); await sleep(120);
  const swap = async s => {
    await g.ev(`(() => { const k = 'hub.fixture.marks', all = JSON.parse(localStorage.getItem(k)); for (const d of Object.values(all)) for (const p of Object.values(d)) for (const m of Object.values(p.strokes ?? {})) if (m && !m.x) m.pts = ${JSON.stringify(s)}; localStorage.setItem(k, JSON.stringify(all)); })()`);
    await g.start(); await g.tap('Select');
  };
  const e = findShape((await g.marks())[0]).ends, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  await swap(encodePts(shapePts('arrow', ...e, 1.4)));
  await g.touch('touchStart', [mid]); await g.touch('touchEnd', []); await sleep(200);
  const hs = await at(); check(hs.length === 2, `${name}: an arrow from before has its two handles (${hs.length})`);
  if (hs.length === 2) { await g.finger(hs[1], [hs[1][0], hs[1][1] + 60]); const n = findShape((await g.marks())[0]); check(n?.id === 'arrow' && n.open && n.ends[3] > e[3] + 10, `${name}: pulled, it keeps its open head`); }
  await swap(encodePts([e[2], e[3] - 10, e[0], e[1], e[2], e[3] + 10]));
  await g.touch('touchStart', [mid]); await g.touch('touchEnd', []); await sleep(200);
  const arm = [a[0] + 0.5 * (b[0] - a[0]), a[1] + 0.5 * (b[1] - a[1])];
  if (!await g.ev(`!!document.querySelector('.dir-part-reader-held')`)) for (const dy of [-8, 8, -14, 14]) { await g.touch('touchStart', [[arm[0], arm[1] + dy]]); await g.touch('touchEnd', []); await sleep(200); if (await g.ev(`!!document.querySelector('.dir-part-reader-held')`)) break; }
  check((await at()).length === 0 && await g.ev(`!!document.querySelector('.dir-part-reader-held > .dir-part-reader-handle')`), `${name}: a slanted hairpin from before keeps the round handle`);
  await g.done();
};

/** What a review found: a second finger on a handle, an Undo mid-pull, a small shape's body, the hold from Select to Shapes. */
const hands = async () => {
  const g = await open(834, 1194), a = g.on(0.3, 0.3), b = g.on(0.6, 0.45), all = async () => JSON.stringify(await g.marks());
  const key = k => g.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', metaKey: true, bubbles: true, cancelable: true }))`);
  const at = () => g.ev(`[...document.querySelectorAll('.dir-part-reader-pulls > span')].map(b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })`);
  await g.pick('Line'); await g.finger(a, b); await sleep(120);
  // Taken hold of off its middle, the end keeps that distance.
  let was = findShape((await g.marks())[0]).ends, [, h] = await at();
  await g.finger([h[0] + 9, h[1] + 9], [h[0] + 9, h[1] + 69]); await sleep(120);
  let now = findShape((await g.marks())[0]).ends;
  check(Math.abs(now[2] - was[2]) < 1.5, `an end taken hold of off its middle does not jump to the finger (${was[2]} then ${now[2]})`);
  // An Undo while the other end is pulled: the pull is over, and the lift writes nothing.
  [h] = await at();
  let glass = null;
  await g.finger(h, [h[0], h[1] - 80], async () => { await sleep(60); glass = await g.ev(GLASS([h[0], h[1] - 80])); await key('z'); await sleep(150); });
  await sleep(120); now = findShape((await g.marks())[0]).ends;
  check(glass !== null && JSON.stringify(now) === JSON.stringify(was), `an Undo during a pull ends it, the line as the Undo left it (${now})`);
  // One finger on the page, a second on a handle: a pinch, and nothing drawn or changed.
  const before = await all(), wide = () => g.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().width`), page = () => g.ev(`(document.querySelector('.dir-part-reader').textContent.match(/[\\d–½]+ ?\\/ ?\\d+/) ?? [''])[0]`);
  // The first finger on a handle, the second on the page, then spread wide: the pull is over and no page turns.
  [, h] = await at();
  const from = await page(), w0 = await wide(), d = [h[0] - 60, h[1] + 160];
  await g.touch('touchStart', [h]); await g.touch('touchMove', [[h[0] + 20, h[1]]]); await g.touch('touchStart', [[h[0] + 20, h[1]], d]);
  for (let i = 1; i < 6; i++) await g.touch('touchMove', [[h[0] + 20 + 8 * i, h[1]], [d[0] - 30 * i, d[1]]]);
  await g.touch('touchEnd', []); await sleep(400);
  check(!!from && await page() === from && await all() === before && (await at()).length === 2, `a second finger on the page ends a pull: no page turned, nothing changed, the line still held (${from} then ${await page()})`);
  [, h] = await at();
  const c = [h[0] - 60, h[1] + 160];
  await g.touch('touchStart', [c]); await g.touch('touchMove', [[c[0] - 4, c[1] + 4]]); await g.touch('touchStart', [[c[0] - 4, c[1] + 4], h]);
  for (let i = 1; i < 6; i++) await g.touch('touchMove', [[c[0] - 4 - 8 * i, c[1] + 4 + 8 * i], [h[0] + 8 * i, h[1] - 8 * i]]);
  await g.touch('touchEnd', []); await sleep(300);
  check(await all() === before && await wide() > w0 * 1.1, `a second finger on a handle zooms: nothing drawn, nothing changed (${w0} then ${await wide()})`);
  await g.done();
  const s = await open(834, 1194), p = s.on(0.4, 0.5), q = [p[0] + 40, p[1]];
  await s.pick('Line'); await s.finger(p, q); await sleep(120); await s.tap('Select');
  await s.touch('touchStart', [[p[0] + 20, p[1]]]); await s.touch('touchEnd', []); await sleep(200);
  const old = findShape((await s.marks())[0]).ends;
  await s.finger([p[0] + 20, p[1]], [p[0] + 20, p[1] + 80]); await sleep(120);
  const moved = findShape((await s.marks())[0]).ends;
  check(Math.abs((moved[2] - moved[0]) - (old[2] - old[0])) < 0.3 && moved[1] > old[1] + 10 && Math.abs(moved[1] - moved[3]) < 0.3, `a short line is dragged whole from its middle in Select (${old} then ${moved})`);
  await s.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, cancelable: true }))`); await sleep(200);
  check(await s.ev(`document.querySelectorAll('.dir-part-reader-pulls > span').length === 2`), 'a shape held in Select stays held in Shapes, where its size is');
  // The card shows the held shape's own size, not the pen's; a second finger beside a round handle turns no page.
  const size = async n => { await s.ev(`(() => { const e = document.querySelector('.dir-part-reader-shape-slider input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${n}); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200); };
  const said = () => s.ev(`document.querySelector('.dir-part-reader-shape-slider input')?.value`), card = `document.querySelector('.dir-part-reader-shapecard:not([data-open="off"])')`;
  const y2 = p[1] + 160, thin = (await s.marks())[0].w;
  await s.finger([p[0], y2], [q[0], y2]); await sleep(150); if (!(await s.ev(`!!${card}`))) await s.tap('Shapes'); await s.until(card); await sleep(300); await size(4);
  check((await s.marks())[1].w === 4 && await said() === '4', `the size let go of is the size the card shows (${JSON.stringify((await s.marks()).map(m => m.w))}, says ${await said()})`);
  await s.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }))`); await sleep(200);
  check((await s.marks())[1].w === thin && Number(await said()) === thin, `an Undo takes the card's size back too (says ${await said()})`);
  await size(4);
  // Let go first: the menu of what is held stands over it, just where the other line is (#reader-select-menu).
  const letGo = async () => { await s.touch('touchStart', [s.on(0.8, 0.2)]); await s.touch('touchEnd', []); await sleep(200); };
  await s.tap('Select'); await letGo(); await s.touch('touchStart', [[p[0] + 20, p[1] + 80]]); await s.touch('touchEnd', []); await sleep(200);
  await s.ev(`document.querySelector('.dir-part-reader').dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, cancelable: true }))`); await sleep(200);
  if (!(await s.ev(`!!${card}`))) await s.tap('Shapes'); await s.until(card); await sleep(300);
  check(thin !== 4 && Number(await said()) === thin, `the card shows the held shape's own size (${thin}, says ${await said()})`);
  await s.tap('Select'); await letGo();
  const [l, r, o, u] = [p[0] - 40, q[0] + 40, p[1] + 40, y2 + 40], loop = [[l, o], [r, o], [r, u], [l, u], [l, o + 4]];
  await s.touch('touchStart', [loop[0]]); for (const at of loop.slice(1)) for (let i = 1; i < 6; i++) await s.touch('touchMove', [at.map((v, k) => { const b = loop[loop.indexOf(at) - 1][k]; return b + ((v - b) * i) / 5; })]); await s.touch('touchEnd', []); await sleep(300);
  const round = await s.ev(`(() => { const e = document.querySelector('.dir-part-reader-handle'); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`), nth = () => s.ev(`document.querySelector('.dir-part-reader-at').textContent`), was2 = await nth();
  check(!!round, 'two shapes held keep the one round handle');
  if (round) {
    const f2 = [round[0] - 40, round[1] - 250];
    await s.touch('touchStart', [round]); await s.touch('touchStart', [round, f2]); for (let i = 1; i < 6; i++) await s.touch('touchMove', [round, [f2[0] - 30 * i, f2[1]]]);
    await s.touch('touchEnd', []); await sleep(400);
    check(await nth() === was2, `a second finger beside the round handle turns no page (${was2} then ${await nth()})`);
  }
  await s.done();
};

/** Two hands on a held line's two ends. */
const otherEnd = async () => {
  const g = await open(834, 1194), a = g.on(0.2, 0.5), b = g.on(0.6, 0.55), to = g.on(0.7, 0.4), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  await g.pick('Line');
  await g.finger(a, b);
  await g.tap('Select'); await g.touch('touchStart', [mid]); await g.touch('touchEnd', []);
  await g.until(`document.querySelectorAll('.dir-part-reader-pulls > span').length === 2`);
  let seen = null;
  // The Pencil lands on the other end while a finger drags this one: the finger's drag is let go.
  const old = JSON.stringify(await g.marks()), ENDS = '[...document.querySelectorAll(".dir-part-reader-pulls > span")]';
  let first = null;
  await g.finger(b, to, async () => {
    await sleep(60); first = await g.ev(GLASS(to));
    await g.ev(`(() => { const e = ${ENDS}[0], r = e.getBoundingClientRect(), f = t => e.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 78, isPrimary: true, pointerType: 'pen', buttons: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); f('pointerdown'); window.seen = ${GLASS(to)}; f('pointerup'); })()`);
    seen = await g.ev('window.seen');
  });
  check(first !== null && seen === null && JSON.stringify(await g.marks()) === old, `a Pencil on the other end ends a finger's drag: no magnifier, the line as it was`);
  await g.done();
};

/** A phone on its side, the finger half way down: no room for the glass above it, and little below. */
const lowGlass = async () => {
  const g = await open(844, 390), to = [460, 204]; let seen = null;
  // The card covers the tools on a screen this short: a touch beside it shuts it.
  await g.tap('Shapes'); await g.until(g.FIND('Line')); await sleep(300); await g.tap('Line'); await g.touch('touchStart', [[90, 90]]); await g.touch('touchEnd', []); await sleep(600);
  await g.finger([330, 230], to, async () => { for (let i = 0; i < 16 && !(seen?.side < 3); i++) { await sleep(60); seen = await g.ev(GLASS(to)); } });
  check(shows(seen), `844 by 390: the magnifier is whole on the screen, clear of the finger (${JSON.stringify(seen)})`);
  await g.done();
};
/** The end of a held line, dragged: the same magnifier. And none for a mouse. */
const lineEnds = async () => {
  const g = await open(834, 1194), a = g.on(0.2, 0.5), b = g.on(0.6, 0.55), to = g.on(0.7, 0.4), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  await g.pick('Line');
  await g.finger(a, b);
  await g.tap('Select'); await g.touch('touchStart', [mid]); await g.touch('touchEnd', []);
  await g.until(`document.querySelectorAll('.dir-part-reader-pulls > span').length === 2`);
  let seen = null;
  await g.finger(b, to, async () => { for (let i = 0; i < 16 && !(seen?.side < 3); i++) { await sleep(60); seen = await g.ev(GLASS(to)); } await g.shot('line-end'); });
  check(shows(seen) && await g.ev(GLASS(to)) === null && (await g.marks()).length === 1, `a held line's end is dragged under the magnifier, which goes on the lift (${JSON.stringify(seen)})`);
  await g.pick('Line');
  const m = (type, [x, y]) => g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 });
  await m('mousePressed', g.on(0.2, 0.7)); await m('mouseMoved', g.on(0.4, 0.72)); await m('mouseMoved', g.on(0.5, 0.75)); await sleep(60);
  seen = await g.ev(GLASS(to)); await m('mouseReleased', g.on(0.5, 0.75)); await sleep(120);
  check(seen === null && (await g.marks()).length === 2, 'a mouse draws a shape with no magnifier');
  // The Pencil comes down while a finger drags the end: the drag is let go, the magnifier with it, and the line is as it was.
  await g.tap('Select'); await g.touch('touchStart', [[(a[0] + to[0]) / 2, (a[1] + to[1]) / 2]]); await g.touch('touchEnd', []);
  await g.until(`document.querySelectorAll('.dir-part-reader-pulls > span').length === 2`);
  const was = JSON.stringify(await g.marks()), away = g.on(0.5, 0.85);
  let first = null;
  await g.finger(to, b, async () => { await sleep(60); first = await g.ev(GLASS(b)); await g.pen(away, [away[0] + 3, away[1] + 3]); seen = await g.ev(GLASS(b)); });
  check(first !== null && seen === null && JSON.stringify(await g.marks()) === was, `a Pencil coming down ends a finger's drag of a line's end: no magnifier, the line as it was`);
  await g.done();
};

/** The Pencil quicker than the page (#reader-fast-pen): a store that answers late, lifts never heard, and flicks. */
const quick = async () => {
  const g = await open(834, 1194), a = g.on(0.2, 0.3), b = g.on(0.5, 0.33), c = g.on(0.6, 0.25), d = g.on(0.7, 0.36), low = [g.on(0.2, 0.6), g.on(0.5, 0.65)];
  // `fire(what, id, ...[type, [x, y]])`: one pen's events, all on the element it landed on: the page, or a handle by its number.
  await g.ev(`window.fire = async (what, id, ...list) => { const el = what === 'page' ? document.querySelector('.dir-part-reader-page canvas') : document.querySelectorAll('.dir-part-reader-pulls > span, .dir-part-reader-handle')[what], r = el.getBoundingClientRect(), mid = [r.left + r.width / 2, r.top + r.height / 2];
    for (const [type, at] of list) { const [clientX, clientY] = at ?? mid; el.dispatchEvent(new PointerEvent('pointer' + type, { bubbles: true, cancelable: true, pointerId: id, isPrimary: true, pointerType: 'pen', buttons: type === 'up' ? 0 : 1, clientX, clientY })); await new Promise(r => setTimeout(r, 8)); } }`); // each its own event, as a hand's are
  const fire = (what, id, ...list) => g.ev(`fire(${JSON.stringify(what)}, ${id}, ...${JSON.stringify(list)})`), px = await g.ev(`document.querySelector('.dir-part-reader-page').getBoundingClientRect().width`);
  const ends = m => findShape(m)?.ends ?? [], two = () => g.until(`document.querySelectorAll('.dir-part-reader-pulls > span').length === 2`);
  /** How far one end moved from one reading to the next, in points: far enough to be a drag and not a rounding. */
  const went = (m, n, i) => Math.hypot(ends(n)[2 * i] - ends(m)[2 * i], ends(n)[2 * i + 1] - ends(m)[2 * i + 1]) > 20;
  const last = async () => (await g.marks()).at(-1), way = (p, q) => Array.from({ length: 6 }, (_, i) => ['move', [p[0] + ((q[0] - p[0]) * (i + 1)) / 6, p[1] + ((q[1] - p[1]) * (i + 1)) / 6]]);
  await g.pick('Line'); await g.pen(a, b); await two();
  /** How much ink the page has. */
  const INK = `(() => { const c = document.querySelectorAll('.dir-part-reader-ink')[0], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; })()`;
  // The second pull begins before the store has answered the first.
  await g.ev(`localStorage.setItem('hub.fixture.late', '1500')`);
  await fire(1, 101, ['down'], ...way(b, c), ['up', c]); await sleep(150); const pulled = await g.ev(INK);
  check(pulled > 1000, `late store: a line just pulled is on the page at once (ink ${pulled})`);
  const none = await last(); await fire(1, 102, ['down'], ...way(c, d), ['up', d]);
  await sleep(1900); await g.ev(`localStorage.removeItem('hub.fixture.late')`);
  const far = await last(), at = await g.ev(`(() => { const r = document.querySelectorAll('.dir-part-reader-pulls > span')[1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  check(!!none && Math.hypot(at[0] - d[0], at[1] - d[1]) < 4 && went(none, far, 1), `a handle taken again before the store has answered goes where it is dragged (${at.map(Math.round)} for ${d.map(Math.round)}, the page ${Math.round(px)} wide)`);
  // A flick: nothing heard between the two ends.
  await fire(1, 103, ['down'], ['up', b]); await sleep(150);
  check(went(far, await last(), 1), 'a flick of a handle, no move heard, moves it to where it lifted');
  // The system takes the Pencil back in the middle of a pull: kept, as a line is.
  const was0 = await last(); await fire(1, 112, ['down'], ...way(b, g.on(0.55, 0.42)), ['cancel', b]); await sleep(150);
  check(went(was0, await last(), 1), 'a pull the system cancels under the Pencil is kept'); await fire(1, 113, ['down'], ['up', b]); await sleep(150);
  // A pull whose lift is never heard, then a line elsewhere: both are kept.
  let was = await g.marks(); await fire(1, 104, ['down'], ...way(b, c)); await sleep(50); await g.pen(...low); let now = await g.marks();
  check(now.length === 2 && went(was[0], now[0], 1), `a pull whose lift was never heard is kept when the next line begins (${now.length} lines)`);
  // A line whose lift is never heard, then the Pencil on a handle of the one held.
  await two(); was = now; const more = [g.on(0.2, 0.8), g.on(0.5, 0.75)];
  await fire('page', 105, ['down', more[0]], ...way(...more)); await sleep(50); await fire(0, 106, ['down'], ['move', a], ['up', a]); await sleep(150); now = await g.marks();
  check(now.length === 3 && JSON.stringify(now.slice(0, 2)) === JSON.stringify(was), `a line whose lift was never heard is kept when the Pencil lands on a handle, which that touch leaves alone (${now.length} lines)`);
  // ...and one handle's pull when the other is taken.
  await two(); was = now.at(-1); await fire(1, 107, ['down'], ...way(more[1], g.on(0.7, 0.7))); await sleep(50); await fire(0, 108, ['down'], ['up']); await sleep(150);
  check(went(was, await last(), 1), 'a pull whose lift was never heard is kept when the other handle is taken');
  // The round handle, by a mark drawn with the pen.
  await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP' }))`); await sleep(150); await g.pen(g.on(0.3, 0.45), g.on(0.5, 0.5)); await g.tap('Select'); await fire('page', 109, ['down', g.on(0.4, 0.475)], ['up', g.on(0.4, 0.475)]); await g.until(`document.querySelector('.dir-part-reader-handle')`);
  const size = async () => JSON.stringify(await last()), k0 = await size(), off = g.on(0.65, 0.6); await fire(0, 110, ['down'], ...way(g.on(0.5, 0.5), off)); await sleep(50);
  await fire('page', 111, ['down', g.on(0.9, 0.9)], ['up', g.on(0.9, 0.9)]); await sleep(150);
  check(await size() !== k0, 'a scale whose lift was never heard is kept when the Pencil lands on the page');
  // A stamp's handle: pressed, the stamp stays in sight; a tap that slips a little sizes nothing; a drag does.
  await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS' }))`); await sleep(200); const bare = await g.ev(INK), st = g.on(0.4, 0.9);
  await fire('page', 114, ['down', st], ['up', st]); await g.until(`document.querySelector('.dir-part-reader-handle')`); await sleep(300);
  const full = await g.ev(INK), w0 = (await last()).w, h = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-handle').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await fire(0, 115, ['down'], ['move', [h[0] + 3, h[1]]]); await sleep(60); const pressed = await g.ev(INK); await fire(0, 115, ['up', [h[0] + 4, h[1]]]); await sleep(150);
  check(full > bare && pressed === full && (await last()).w === w0, `a stamp stays in sight while its handle is pressed, and a tap that slips sizes nothing (ink ${bare}, ${full}, ${pressed})`);
  await fire(0, 116, ['down'], ...way(h, [h[0] + 60, h[1] - 60]), ['up', [h[0] + 60, h[1] - 60]]); await sleep(150);
  check(Math.abs((await last()).w - w0) > 2, `a drag of it sizes the stamp (${w0} to ${(await last()).w})`);
  // A store that answers late: what is done to a mark shows at once all the same, never when the store has answered.
  // `like`: once its canvas has been read, Chrome softens edges a little differently, some 100 pixels; a stamp is over 1,000.
  await g.ev(`localStorage.setItem('hub.fixture.late', '4000')`); const like = (m, n) => Math.abs(m - n) < 300, w1 = (await last()).w, sized = await g.ev(INK), h2 = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-handle').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await fire(0, 117, ['down'], ...way(h2, [h2[0] - 40, h2[1] + 40]), ['up', [h2[0] - 40, h2[1] + 40]]); await sleep(150); const resized = await g.ev(INK);
  await g.tap('Undo'); await sleep(150); const back = await g.ev(INK), still = (await last()).w === w1;
  check(still && resized > bare + 1000 && !like(resized, sized) && like(back, sized), `late store: a stamp sized, then undone, shows at once (ink ${bare}, ${sized}, ${resized}, ${back})`);
  await g.tap('Undo'); await sleep(150); const undone = await g.ev(INK); check(like(undone, full), `late store: a second Undo too (${undone} for ${full})`);
  await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE' }))`); await sleep(150); await fire('page', 118, ['down', st], ['up', st]); await sleep(150);
  const gone = await g.ev(INK); check(like(gone, bare), `late store: an erased stamp goes at once (${gone} for ${bare})`);
  // Many marks under one touch of the eraser: the page is painted once for them all.
  const dots = [0, 1, 2, 3].map(i => g.on(0.7 + i * 0.002, 0.8)); await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP' }))`); await sleep(150);
  for (const [i, q] of dots.entries()) { await fire('page', 120 + i, ['down', q], ['move', [q[0] + 20, q[1] + 20]], ['up', [q[0] + 20, q[1] + 20]]); await sleep(50); }
  await g.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE' }))`); await sleep(150);
  await g.ev(`(() => { window.wipes = 0; const clear = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas === document.querySelectorAll('.dir-part-reader-ink')[0]) window.wipes++; return clear.apply(this, a); }; })()`);
  await fire('page', 130, ['down', [dots[0][0] + 10, dots[0][1] + 10]], ['up', [dots[0][0] + 10, dots[0][1] + 10]]); await sleep(150);
  const wipes = await g.ev('window.wipes'), left = await g.ev(INK); check(wipes >= 1 && wipes <= 2 && like(left, bare), `late store: four marks under one touch of the eraser, painted once (${wipes} paints, ink ${left} for ${bare})`);
  await g.done();
};

try {
  for (let i = 0; i < 200 && !(await fetch(`${base}/director`).then(r => r.ok, () => false)); i++) await sleep(200);
  // Halves that can run side by side, `--part 1` and `--part 2`; without it, all of it. Two cases at a time, each its own visitor.
  const parts = {
    1: [() => draws(834, 1194, 'finger'), () => draws(1194, 834, 'pen'), () => draws(390, 844, 'finger'), tips, () => pulls(390, 844), rest, palm],
    2: [...[[834, 1194], [390, 844], [320, 568], [844, 390], [1194, 834]].map(([w, h]) => () => card(w, h)), () => keeps(834, 1194), () => keeps(390, 844), () => pulls(834, 1194), hands, otherEnd, lineEnds, quick],
    handles: [hands, otherEnd, lowGlass, lineEnds, quick], glass: [lowGlass], quick: [quick],
  };
  const todo = parts[arg('--part')] ?? [...parts[1], ...parts[2]];
  await Promise.all([0, 1].map(async () => { for (let run; (run = todo.shift());) await run(); }));
} catch (e) { check(false, String(e?.stack ?? e)); }
check(!errors.length, `no errors ${errors.slice(0, 2).join(' ')}`);
await new Promise(r => { p.once('exit', r); p.kill('SIGKILL'); });
if (server) process.kill(-server.pid);
rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-shapes browser check: ok');
process.exit(failed ? 1 : 0);
