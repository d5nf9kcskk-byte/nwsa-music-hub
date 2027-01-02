#!/usr/bin/env node
/**
 * Marking as fast as a hand can (#reader-fast-pen) in a real Chrome, on the AISO fixtures: pen lines sent are counted
 * against lines kept, and what must write nothing writes nothing. By hand, under a minute.
 *
 *   node scripts/reader-fast-pen.browser-check.mjs [--url http://localhost:5175]
 *
 * Without --url it starts its own dev server. Scripted pen events, not an Apple Pencil: what an iPad holds back before the
 * page hears of it only an iPad shows. The store that answers late is markStore.selfcheck.ts's.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const at = process.argv.indexOf('--url'), url = at > 0 ? process.argv[at + 1] : null;
const port = 6300 + Math.floor(Math.random() * 500), dir = mkdtempSync(join(tmpdir(), 'fast-pen-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = url ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map();
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

/** What runs in the page: pen and finger events, and the marks kept so far. */
const KIT = `
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const btn = t => [...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(t));
  const until = async f => { for (let i = 0; i < 1200; i++) { const v = f(); if (v) return v; await sleep(50); } throw new Error('waited in vain for ' + f); };
  const paper = () => document.querySelector('.dir-part-reader-page > canvas');
  const fire = (el, type, x, y, id, o = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, isPrimary: true, pointerType: 'pen', pressure: 0.5, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, ...o }));
  const pen = (type, x, y, id) => fire(paper(), type, x, y, id), touch = (type, x, y, id, first = true) => fire(paper(), type, x, y, id, { pointerType: 'touch', isPrimary: first });
  // A concert's book opens on a page about the concert, which takes no marks (#concert-front): the music is the next one.
  const music = async () => { document.querySelector('.dir-part-reader-arrow[data-to="on"]').click(); await until(() => !/page 1 of 1$/.test(paper()?.getAttribute('aria-label'))); await sleep(600); };
  const marks = () => Object.values(JSON.parse(localStorage.getItem('hub.fixture.marks') ?? '{}')).flatMap(d => Object.values(d)).flatMap(d => Object.values(d.strokes ?? {})).filter(s => s && s.tool && !s.x).sort((a, b) => a.t - b.t);
  const points = s => s.pts.length / 6;
  const box = () => { const r = paper().getBoundingClientRect(), foot = document.querySelector('.dir-part-reader-tools')?.getBoundingClientRect().top ?? innerHeight - 200; return { l: r.left + 60, w: r.width - 120, t: Math.max(r.top, 0) + 90, h: foot - Math.max(r.top, 0) - 120 }; };
  const spot = i => { const b = box(); return [b.l + ((i % 8) + 0.5) * b.w / 8, b.t + ((i >> 3) + 0.5) * b.h / 8]; };
  const dash = (i, id) => { const [x, y] = spot(i); pen('pointerdown', x - 10, y, id); for (let k = 1; k <= 8; k++) pen('pointermove', x - 10 + k * 2, y, id); pen('pointerup', x + 6, y, id); };`;

try {
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 834, height: 1194, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.removeItem('hub.partReader.open'); localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1');` });
  const ev = async body => { const { result: r } = await send('Runtime.evaluate', { expression: `(async () => { ${KIT}\n${body} })()`, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const base = url ?? `http://localhost:${port}`;
  for (let i = 0; i < 400; i++) { if (await fetch(base).then(() => true, () => false)) break; await sleep(100); }
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await sleep(500);
  await ev(`(await until(() => btn('Open all my music'))).click(); await until(() => paper()?.offsetWidth > 100); await sleep(1500); await music(); btn('Mark').click(); await until(() => btn('Done marking')); await sleep(400);`);

  // Fingers first: once a Pencil has been on the page, a finger never writes.
  const fingers = await ev(`touch('pointerdown', ...spot(20), 5); for (let k = 1; k < 9; k++) touch('pointermove', spot(20)[0] + k * 6, spot(20)[1], 5); const alone = marks().length;
    touch('pointerdown', ...spot(30), 6, false); touch('pointerup', ...spot(30), 6, false); touch('pointerup', spot(20)[0] + 50, spot(20)[1], 5); await sleep(700);
    const two = marks().length; touch('pointerdown', ...spot(20), 7); for (let k = 1; k < 9; k++) touch('pointermove', spot(20)[0] + k * 6, spot(20)[1], 7); dash(0, 100); touch('pointerup', spot(20)[0] + 50, spot(20)[1], 7); await sleep(50);
    return { alone, two, pen: marks().length };`);
  check(fingers.alone === 0 && fingers.two === 0, 'a finger\'s line is dropped when a second finger lands');
  check(fingers.pen === 1, 'and when the Pencil lands, whose own line is kept');

  const fast = await ev(`const n = marks().length; for (let i = 0; i < 60; i++) { dash(i, 200 + i); if (i % 3 === 0) await sleep(i % 30); } await sleep(100); return marks().length - n;`);
  check(fast === 60, `60 quick lines, 0 to 30 ms apart: ${fast} kept`);
  const undone = await ev(`const n = marks().length, left = []; for (let i = 0; i < 3; i++) { btn('Undo').click(); await sleep(60); left.push(n - marks().length); } return left;`);
  check(undone.join() === '1,2,3', `Undo takes back one line at a time: ${undone}`);
  const overlap = await ev(`const n = marks().length; for (let i = 0; i < 30; i++) { const [x, y] = spot(i); pen('pointerdown', x - 10, y, 300 + i); if (i) pen('pointerup', ...spot(i - 1), 299 + i); for (let k = 1; k <= 8; k++) pen('pointermove', x - 10 + k * 2, y, 300 + i); await sleep(3); } pen('pointerup', spot(29)[0] + 6, spot(29)[1], 329); await sleep(100); const now = marks(); return { kept: now.length - n, short: now.slice(n).filter(s => points(s) < 2).length };`);
  check(overlap.kept === 30 && !overlap.short, `30 lines, each begun before the last one's lift is heard: ${overlap.kept} kept, ${overlap.short} cut to a dot`);
  const flick = await ev(`const n = marks().length; for (let i = 0; i < 20; i++) { const [x, y] = spot(i); pen('pointerdown', x - 10, y, 400 + i); pen('pointerup', x + 10, y, 400 + i); await sleep(3); } await sleep(100); return marks().slice(n).filter(s => points(s) > 1).length;`);
  check(flick === 20, `20 flicks heard only where they begin and end: ${flick} kept as lines`);
  const busy = await ev(`const n = marks().length; for (let j = 0; j < 3; j++) { const b = box(), y = b.t + b.h * (0.2 + j * 0.2), q = i => [b.l + i * 4, y + 14 * Math.sin(i / 3)]; pen('pointerdown', ...q(0), 500 + j); for (let i = 1; i <= 15; i++) { pen('pointermove', ...q(i), 500 + j); await sleep(8); }
    // Busy once; the last wave, busy again just as the hold clock's second wait begins.
    const block = ms => { for (const t = performance.now(); performance.now() - t < ms;); }; block(700); if (j === 2) { await sleep(0); setTimeout(block, 5, 200); await sleep(70); } else await sleep(0); for (let i = 16; i <= 100; i++) pen('pointermove', ...q(i), 500 + j); pen('pointerup', ...q(100), 500 + j); await sleep(60); } return marks().slice(n).map(points);`);
  check(busy.length === 3 && busy.every(k => k > 60), `a wave drawn while the page is busy for 700 ms, or twice over, stays a wave: ${busy} points`);
  const held = await ev(`const b = box(), n = marks().length; pen('pointerdown', b.l, b.t, 520); for (let i = 1; i <= 30; i++) { pen('pointermove', b.l + i * 6, b.t + 8 * Math.sin(i / 3), 520); await sleep(4); } await sleep(800); pen('pointerup', b.l + 180, b.t + 8 * Math.sin(10), 520); await sleep(60); return marks().slice(n).map(points);`);
  check(held.join() === '2', `a line held still is still made straight: ${held} points`);
  const arrow = await ev(`const n = marks().length, a = [...document.querySelectorAll('.dir-part-reader-arrow')].find(b => b.dataset.to === 'on'), r = a.getBoundingClientRect(), x = r.left + 20, y = r.top + 30, label = () => paper().getAttribute('aria-label'), was = label();
    await sleep(700); fire(a, 'pointerdown', x, y, 600); for (let k = 1; k < 10; k++) pen('pointermove', x - k * 6, y + k * 4, 600); pen('pointerup', x - 60, y + 40, 600); await sleep(300); const line = marks().length - n, stayed = label() === was;
    await sleep(700); fire(a, 'pointerdown', x, y, 601); pen('pointerup', x, y, 601); await sleep(900); return { line, stayed, dot: marks().length - n - line, was, now: label() };`);
  check(arrow.line === 1 && arrow.stayed, 'a line that begins on a page arrow is a line, and turns nothing');
  check(arrow.dot === 0 && arrow.now !== arrow.was, `a Pencil's tap on the arrow turns one page and leaves no dot: ${arrow.was} to ${arrow.now}`);
  // The last note of the page, then the arrow at once: a line ends near it, its lift unheard or heard.
  const turned = await ev(`const r = document.querySelector('.dir-part-reader-arrow[data-to="on"]').getBoundingClientRect(), x = r.left + 20, y = r.top + 30, a = document.querySelector('.dir-part-reader-arrow[data-to="on"]'), out = [];
    for (const lift of [true, false]) { await sleep(700); const n = marks().length, was = paper().getAttribute('aria-label'); pen('pointerdown', x - 190, y, 610); pen('pointermove', x - 150, y, 610); if (lift) pen('pointerup', x - 150, y, 610); await sleep(150);
      fire(a, 'pointerdown', x, y, 611); pen('pointerup', x, y, 611); await sleep(900); out.push(marks().length - n + (paper().getAttribute('aria-label') === was ? ' still' : ' turned')); } return out;`);
  check(turned.join() === '1 turned,1 turned', `a tap on the arrow right after a line near it turns the page and leaves no dot: ${turned}`);
  // A real finger for the palm on the bar: only a real one ends in a click the browser means (#reader-bar-grab).
  const finger = (type, ...at) => send('Input.dispatchTouchEvent', { type, touchPoints: at.length ? [{ x: at[0], y: at[1] }] : [] });
  for (const [where, at] of [['grip', `mid('.dir-part-reader-grip')`], ['empty part', `(() => { const o = document.querySelector('.dir-part-reader-out').getBoundingClientRect(), b = document.querySelector('.dir-part-reader-out button').getBoundingClientRect(); return [(o.left + b.left) / 2, o.top + o.height / 2]; })()`], ['bin, a button', `mid('.dir-part-reader-bin')`]]) {
    const BAR = `const mid = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, state = () => JSON.stringify([document.querySelector('.dir-part-reader-tools').getBoundingClientRect().top, [...document.querySelectorAll('.dir-part-reader-tools [aria-expanded="true"]')].length, !!btn('Done marking'), window.asked ?? 0, !!document.querySelector('dialog.rd-ask[open]')]);`;
    const from = await ev(`${BAR} await sleep(700); window.confirm = () => { window.asked = (window.asked ?? 0) + 1; return false; }; window.barWas = state(); window.linesWere = marks().length; return ${at};`);
    await finger('touchStart', ...from);
    await ev(`for (let i = 0; i < 10; i++) { dash(i, 700 + i); await sleep(4); } touch('pointerdown', ...spot(40), 51, false); touch('pointermove', spot(40)[0] + 60, spot(40)[1], 51, false); touch('pointerup', spot(40)[0] + 60, spot(40)[1], 51, false);`);
    await finger('touchMove', from[0], from[1] - 4); await finger('touchEnd');
    const palm = await ev(`${BAR} await sleep(200); return { kept: marks().length - window.linesWere, was: window.barWas, now: state() };`);
    check(palm.kept === 10 && palm.now === palm.was, `10 lines while a palm lies on the bar's ${where} and another on the page: ${palm.kept} kept, the palms write nothing, and the one on the bar moves and presses nothing (${palm.was}, ${palm.now})`);
  }
  const byPen = await ev(`btn('Done marking').click(); await sleep(600); dash(0, 800); await until(() => btn('Done marking')); await sleep(700);
    const a = document.querySelector('.dir-part-reader-arrow[data-to="on"]'), r = a.getBoundingClientRect(), x = r.left + 20, y = r.top + 30, n = marks().length, was = paper().getAttribute('aria-label');
    pen('pointerdown', x - 190, y, 801); pen('pointermove', x - 150, y, 801); pen('pointerup', x - 150, y, 801); await sleep(150); fire(a, 'pointerdown', x, y, 802); pen('pointerup', x, y, 802); await sleep(900);
    return { lines: marks().length - n, turned: paper().getAttribute('aria-label') !== was };`);
  check(byPen.lines === 1 && byPen.turned, `the same where the Pencil opened marking: ${JSON.stringify(byPen)}`);

  // The tool last in hand is in hand again when Mark is tapped; a Pencil that lands with the tools shut writes all the same (#reader-last-tool).
  const tools = await ev(`const hand = () => [...document.querySelectorAll('.dir-part-reader-tools [aria-pressed="true"]')].map(b => b.getAttribute('aria-label').split(/[:,]/)[0]).join(' and '), out = [];
    const shut = async () => { btn('Done marking').click(); await sleep(600); }, open = async () => { btn('Mark').click(); await until(() => btn('Done marking')); await sleep(300); };
    for (const t of ['Eraser', 'Select', 'Snippet']) { btn(t).click(); await sleep(60); await shut(); await open(); const back = hand(), n = marks().length; await shut(); dash(20, 900); await until(() => btn('Done marking')); await sleep(300); out.push([t, back, marks().length - n, hand()]); }
    return out;`);
  for (const [t, back, lines, after] of tools) { check(back === (t === 'Snippet' ? 'Select' : t), `${t} in hand, Done, then Mark: ${back} is in hand`); check(lines === 1 && /pen$/.test(after), `and a Pencil that lands with the tools shut wrote ${lines} line, erased and took hold of nothing, and has the pen: ${after}`); }

  // The Hub answers each write a moment later, as the next line begins (#reader-pen-lag): nothing is painted under it, and what
  // is on the page is what painting it all again would show. `same`: the pixels that differ from that (Undo and Redo paint it all).
  const INK = `
    const canvas = n => document.querySelectorAll('canvas.dir-part-reader-ink')[n], ink = () => canvas(0), live = () => canvas(1);
    const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const count = (c, f = () => true) => { const d = pixels(c); let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && f((i / 4) % c.width, Math.floor(i / 4 / c.width))) n++; return n; };
    window.wipes ??= 0; if (!window.spied) { window.spied = true; const was = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas === ink()) window.wipes++; return was.apply(this, a); }; }
    const same = async () => { const a = pixels(ink()).slice(); btn('Undo').click(); await sleep(120); btn('Redo').click(); await sleep(120); const b = pixels(ink()); let n = 0; for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 8 || (a[i] > 40 && Math.abs(a[i - 3] - b[i - 3]) + Math.abs(a[i - 2] - b[i - 2]) + Math.abs(a[i - 1] - b[i - 1]) > 24)) n++; return n; };
    const cross = async id => { const b = box(), out = []; for (let j = 0; j < 6; j++) { const x = b.l + 30 + j * 24, y = b.t + 40; pen('pointerdown', x, y, id + j); for (let k = 1; k <= 12; k++) { pen('pointermove', x + k * 9 * (j % 2 ? -1 : 1), y + k * 9, id + j); await sleep(4); } pen('pointerup', x + 108 * (j % 2 ? -1 : 1), y + 108, id + j); await sleep(45); } };`;
  await ev(`localStorage.removeItem('hub.fixture.marks'); localStorage.setItem('hub.fixture.late', '30'); localStorage.setItem('hub.partReader.hinted', '1');`);
  const reopen = async () => {
    await send('Page.navigate', { url: `${base}/director?role=member&late` }); await sleep(500);
    await ev(`(await until(() => btn('Open all my music'))).click(); await until(() => paper()?.offsetWidth > 100); await sleep(1500); await music(); btn('Mark').click(); await until(() => btn('Done marking')); await sleep(500);`);
  };
  await reopen();
  const top = await ev(`${INK} const n = marks().length, was = window.wipes; await cross(900); const wipes = window.wipes - was; return { lines: marks().length - n, wipes, same: await same(), ink: count(ink()) };`);
  check(top.lines === 6 && top.wipes === 0 && top.ink > 500 && top.same === 0, `6 lines answered 30 ms later: the page is not painted again, and is as it would be (${JSON.stringify(top)})`);
  const undo = await ev(`${INK} const n = count(ink()), was = window.wipes; btn('Undo').click(); await sleep(150); return { less: n - count(ink()), wipes: window.wipes - was };`);
  check(undo.less > 50 && undo.wipes === 1, `Undo takes the line off the page, painted once (${JSON.stringify(undo)})`);
  const back = await ev(`${INK} const n = count(ink()); ink().getContext('2d').clearRect(0, 0, ink().width, ink().height); document.dispatchEvent(new Event('visibilitychange')); await sleep(900); return { n, now: count(ink()) };`);
  check(back.n > 500 && back.now === back.n, `marks the device let go of while the Hub was away are back when it is in sight (${JSON.stringify(back)})`);
  // A palm's samples on the Pencil's event, as Safari can send them; and the browser's guess ahead of the tip.
  const palm = await ev(`${INK} const b = box(), y = b.t + b.h * 0.6, at = (x, yy) => new PointerEvent('pointermove', { pointerId: 920, pointerType: 'pen', clientX: x, clientY: yy }); pen('pointerdown', b.l, y, 920);
    for (let k = 1; k <= 20; k++) fire(paper(), 'pointermove', b.l + k * 6, y, 920, { coalescedEvents: k % 3 ? [at(b.l + k * 6 - 3, y), at(b.l + k * 6, y)] : [at(b.l + 300, y + 200), at(b.l + 301, y + 201)], predictedEvents: [at(b.l + 400, y + 260)] });
    await sleep(40); const r = ink().getBoundingClientRect(), low = (y + 20 - r.top) * ink().height / r.height, stray = count(live(), (_, py) => py > low); pen('pointerup', b.l + 120, y, 920); await sleep(80); return { points: points(marks().at(-1)), stray, strayKept: count(ink(), (_, py) => py > low) };`);
  check(palm.points >= 2 && !palm.stray && !palm.strayKept, `a palm's samples on the Pencil's event are not in its line (${JSON.stringify(palm)})`);
  const ahead = await ev(`${INK} const b = box(), y = b.t + b.h * 0.8, at = x => new PointerEvent('pointermove', { pointerId: 930, pointerType: 'pen', clientX: x, clientY: y }), r = live().getBoundingClientRect(), k = live().width / r.width, past = (c, x) => count(c, (px, py) => px > (x + 3 - r.left) * k && Math.abs(py / k - (y - r.top)) < 6);
    pen('pointerdown', b.l, y, 930); for (let j = 1; j <= 20; j++) { fire(paper(), 'pointermove', b.l + j * 8, y, 930, { predictedEvents: [at(b.l + j * 8 + 8), at(b.l + j * 8 + 16)] }); await new Promise(requestAnimationFrame); }
    const tip = b.l + 160, on = past(live(), tip); await sleep(150); const rested = past(live(), tip), still = count(live()); pen('pointerup', tip, y, 930); await sleep(80); return { on, rested, still: still > 100, left: count(live()), kept: past(ink(), tip) };`);
  check(ahead.on > 10 && ahead.rested === 0 && ahead.still && ahead.left === 0 && ahead.kept === 0, `the line runs a little ahead of the pen, comes back to it when it rests, and is kept without it (${JSON.stringify(ahead)})`);
  // The page turned by a pedal with the line not lifted yet: it is on its own page, and not on the one that came.
  const under = await ev(`${INK} const b = box(), y = b.t + b.h * 0.5, n = marks().length, was = paper().getAttribute('aria-label'); pen('pointerdown', b.l, y, 940); for (let j = 1; j <= 10; j++) pen('pointermove', b.l + j * 12, y, 940); await sleep(40); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await sleep(500);
    const now = paper().getAttribute('aria-label'); pen('pointerup', b.l + 120, y, 940); await sleep(150); return { was, now, kept: marks().length - n, here: count(ink()) };`);
  check(under.kept === 1 && under.now !== under.was && under.here === 0, `a line whose page was turned under it is not left on the next page (${JSON.stringify(under)})`);

  // A layer above the pen's: the line lies over it while the hand writes, and where it belongs once it rests. A shared layer: with its sign.
  for (const [name, take] of [['a layer under another', `const open = async () => { document.querySelector('.dir-part-reader-layerbtn').click(); await sleep(400); }; await open(); btn('New layer').click(); await sleep(500); btn('Add this layer').click(); await sleep(500); await cross(1000); await sleep(200); await open(); [...document.querySelectorAll('.dir-layers-name')].find(b => /My marks/.test(b.textContent)).click(); await sleep(400); if (document.querySelector('.dir-layers')?.dataset.open === 'on') document.querySelector('.dir-part-reader-layerbtn').click(); await sleep(400);`],
    ['a shared layer', `document.querySelector('.dir-part-reader-layerbtn').click(); await sleep(400); [...document.querySelectorAll('.dir-layers-name')].find(b => /Section layer/.test(b.textContent)).click(); await sleep(400); if (document.querySelector('.dir-layers')?.dataset.open === 'on') document.querySelector('.dir-part-reader-layerbtn').click(); await sleep(400);`]]) {
    await ev(`localStorage.removeItem('hub.fixture.marks');`); await reopen();
    const r = await ev(`${INK} ${take} const n = marks().length, was = window.wipes; await cross(1100); const wipes = window.wipes - was; await sleep(900); const rest = window.wipes - was - wipes; return { lines: marks().length - n, wipes, rest, same: await same(), ink: count(ink()), pen: document.querySelector('.dir-part-reader-layerbtn').textContent.trim() };`);
    check(r.lines === 6 && r.wipes === 0 && r.rest === 1 && r.same === 0 && r.ink > 500, `${name}: painted once, when the hand rests, and then as it would be (${JSON.stringify(r)})`);
  }
} catch (e) { check(false, e.message); }
p.kill(); if (server) try { process.kill(-server.pid); } catch { /* gone */ }
await sleep(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
