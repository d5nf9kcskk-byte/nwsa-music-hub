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
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1');` });
  const ev = async body => { const { result: r } = await send('Runtime.evaluate', { expression: `(async () => { ${KIT}\n${body} })()`, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const base = url ?? `http://localhost:${port}`;
  for (let i = 0; i < 400; i++) { if (await fetch(base).then(() => true, () => false)) break; await sleep(100); }
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await sleep(500);
  await ev(`(await until(() => btn('Open all my music'))).click(); await until(() => paper()?.offsetWidth > 100); await sleep(1500); btn('Mark').click(); await until(() => btn('Done marking')); await sleep(400);`);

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
  check(arrow.dot === 0 && /page 1 of/.test(arrow.was) && /page 2 of/.test(arrow.now), `a Pencil's tap on the arrow turns one page and leaves no dot: ${arrow.was} to ${arrow.now}`);
  // The last note of the page, then the arrow at once: a line ends near it, its lift unheard or heard.
  const turned = await ev(`const r = document.querySelector('.dir-part-reader-arrow[data-to="on"]').getBoundingClientRect(), x = r.left + 20, y = r.top + 30, a = document.querySelector('.dir-part-reader-arrow[data-to="on"]'), out = [];
    for (const lift of [true, false]) { await sleep(700); const n = marks().length, was = paper().getAttribute('aria-label'); pen('pointerdown', x - 190, y, 610); pen('pointermove', x - 150, y, 610); if (lift) pen('pointerup', x - 150, y, 610); await sleep(150);
      fire(a, 'pointerdown', x, y, 611); pen('pointerup', x, y, 611); await sleep(900); out.push(marks().length - n + (paper().getAttribute('aria-label') === was ? ' still' : ' turned')); } return out;`);
  check(turned.join() === '1 turned,1 turned', `a tap on the arrow right after a line near it turns the page and leaves no dot: ${turned}`);
  const grip = await ev(`const g = document.querySelector('.dir-part-reader-grip'), r = g.getBoundingClientRect(), n = marks().length, t = document.querySelector('.dir-part-reader-tools'), top = t.getBoundingClientRect().top; g.setPointerCapture = () => {}; await sleep(700);
    fire(g, 'pointerdown', r.left + 9, r.top + 9, 50, { pointerType: 'touch' }); for (let i = 0; i < 10; i++) { dash(i, 700 + i); await sleep(4); } touch('pointerdown', ...spot(40), 51, false); touch('pointermove', spot(40)[0] + 60, spot(40)[1], 51, false); touch('pointerup', spot(40)[0] + 60, spot(40)[1], 51, false);
    fire(g, 'pointerup', r.left + 9, r.top + 9, 50, { pointerType: 'touch' }); g.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await sleep(200); return { kept: marks().length - n, moved: Math.abs(t.getBoundingClientRect().top - top) > 1, menu: g.getAttribute('aria-expanded') === 'true' };`);
  check(grip.kept === 10, `10 lines while a palm lies on the bar's grip and another on the page: ${grip.kept} kept, and the palms wrote nothing`);
  check(!grip.moved && !grip.menu, 'the bar stays where it is, and the palm\'s lift opens no menu');
  const byPen = await ev(`btn('Done marking').click(); await sleep(600); dash(0, 800); await until(() => btn('Done marking')); await sleep(700);
    const a = document.querySelector('.dir-part-reader-arrow[data-to="on"]'), r = a.getBoundingClientRect(), x = r.left + 20, y = r.top + 30, n = marks().length, was = paper().getAttribute('aria-label');
    pen('pointerdown', x - 190, y, 801); pen('pointermove', x - 150, y, 801); pen('pointerup', x - 150, y, 801); await sleep(150); fire(a, 'pointerdown', x, y, 802); pen('pointerup', x, y, 802); await sleep(900);
    return { lines: marks().length - n, turned: paper().getAttribute('aria-label') !== was };`);
  check(byPen.lines === 1 && byPen.turned, `the same where the Pencil opened marking: ${JSON.stringify(byPen)}`);
} catch (e) { check(false, e.message); }
p.kill(); if (server) try { process.kill(-server.pid); } catch { /* gone */ }
await sleep(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
