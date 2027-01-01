#!/usr/bin/env node
/**
 * Page turns that follow a recording (#reader-follow) in a real Chrome with touches, on the harness. By hand, under a minute.
 *
 *   node scripts/reader-follow.browser-check.mjs [--url http://localhost:5175] [--shots <folder>]
 *
 * Without --url it starts its own dev server. Not an iPad.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5800 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'follow-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--autoplay-policy=user-gesture-required', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function open(url, ready, w = 834, h = 1194) {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } return false; };
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const mid = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const tap = async at => { const xy = typeof at === 'string' ? await mid(at) : at; if (!xy) { check(false, `there is ${at}`); return; } await touch('touchStart', [xy]); await touch('touchEnd', []); await sleep(80); };
  const drag = async (a, b) => { await touch('touchStart', [a]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[a[0] + ((b[0] - a[0]) * i) / 10, a[1] + ((b[1] - a[1]) * i) / 10]]); await sleep(8); } await touch('touchEnd', []); await sleep(80); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  await send('Page.navigate', { url: `${base}${url}` });
  if (!await until(ready, 40_000)) check(false, `waited in vain for ${ready}`);
  return { send, ev, until, touch, mid, tap, drag, shot, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}
const lines = g => g.ev(`window.t.lines.map(l => Math.round(l.s * 10) / 10 + ':' + l.p).join(' ')`), page = g => g.ev('window.t.page');
const say = async (g, ...v) => { await g.ev(`window.t.say(${v.join()})`); await sleep(40); };
/** The player at `s`, and a page turned there by hand. */
const turn = async (g, s, n) => { await say(g, s); await g.ev(`window.t.turn(${n})`); await sleep(40); };
const press = async (g, words) => { const ok = await g.ev(`(() => { const b = [...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).startsWith(${JSON.stringify(words)})); b?.click(); return !!b; })()`); if (!ok) check(false, `there is a button ${words}`); await sleep(60); };
/** Near enough: the place of a turn is worked out from when it was last told, so it runs a moment past. */
const like = (got, want) => { const a = got.split(' ').map(x => x.split(':').map(Number)), b = want.split(' ').map(x => x.split(':').map(Number)); return a.length === b.length && a.every(([s, n], i) => n === b[i][1] && s >= b[i][0] - 0.01 && s <= b[i][0] + 1); };
const HARNESS = '/scripts/reader-follow-harness.html', READY = 'window.t?.say';
/** Three turns remembered: page 1 at once, 2 at 30, 3 at 60. */
const taught = async (query = '') => { const g = await open(HARNESS + query, READY); await say(g, 0); await press(g, 'Remember my page turns'); await turn(g, 30, 2); await turn(g, 60, 3); await say(g, 70); await press(g, 'Stop remembering'); return g; };

async function remembers() {
  const g = await taught(); let l = await lines(g);
  check(like(l, '0:1 30:2 60:3'), `the turns made while it played are kept (${l})`); await g.shot('card');
  await g.ev('window.t.turns.length = 0; 0'); await say(g, 120, false); await say(g, 0, false);
  check(await page(g) === 3, 'the recording ends and goes back to its start: the page stays');
  await say(g, 0.1); check(await page(g) === 1, 'played again: its first page comes back');
  await say(g, 29); check(await page(g) === 1, 'nothing turns before its line'); await say(g, 31.2); check(await page(g) === 2, 'the page turns by itself at the line');
  await g.ev('window.t.turn(5)'); await sleep(40); await say(g, 31.5); await say(g, 45); check(await page(g) === 5, 'a turn by hand stands until the next line');
  await say(g, 61.5); check(await page(g) === 3, 'and the next line turns as ever');
  await say(g, 3, true); check(await page(g) === 1, 'back at the start by a repeat'); check(await g.ev('window.t.turns.join()') === '1,2,3,1', `no turn that was not asked for (${await g.ev('window.t.turns.join()')})`);
  check(await lines(g) === l, 'and following changes none of the lines');
  // A stretch again, from 50: the turn at 60 is made at 66 instead.
  await g.ev('window.t.turn(2)'); await say(g, 50); await press(g, 'Remember again from here'); await turn(g, 66, 3); await say(g, 68); await press(g, 'Stop remembering');
  l = await lines(g); check(like(l, '0:1 30:2 66:3'), `a stretch remembered again replaces only that stretch (${l})`);
  await press(g, 'Undo'); check(like(await lines(g), '0:1 30:2 60:3'), 'and Undo brings back what was there'); await g.done();
}
async function moves() {
  const g = await taught();
  await g.ev('window.t.follow.seek(40)'); await sleep(40); check(await page(g) === 2, 'the timeline let go past a line: its page'); await say(g, 75); check(await page(g) === 2, 'the player still saying the old place turns nothing');
  await sleep(750); await say(g, 41); check(await page(g) === 2, 'then it is heard again');
  await g.ev('window.t.follow.drag(65)'); await sleep(40); check(await page(g) === 3, 'dragged past a line, the page turns under the finger'); await say(g, 42); check(await page(g) === 3, 'and the player does not turn it back meanwhile');
  await g.ev('window.t.follow.seek(10)'); await sleep(40); check(await page(g) === 1, 'let go before the first turn: the first page');
  // Moved while remembering.
  await sleep(750); await say(g, 10); await press(g, 'Remember again'); await g.ev('window.t.follow.seek(80)'); await sleep(40);
  check(await page(g) === 3 && await g.ev('window.t.on'), 'moved while remembering: that place\'s page, and it goes on'); await sleep(750); await turn(g, 90, 4); await say(g, 92); await press(g, 'Stop');
  let l = await lines(g); check(like(l, '0:1 30:2 60:3 90:4'), `and the lines between are untouched (${l})`);
  // At half speed the place is still the recording's own.
  await say(g, 100, true, 0.5); await press(g, 'Remember again'); await sleep(800); await g.ev('window.t.turn(5)'); await sleep(40); await press(g, 'Stop');
  l = await lines(g); const at = Number(l.split(' ').at(-1).split(':')[0]); check(at > 100.2 && at < 100.9, `at half speed a turn 0.8 s later is about 0.4 s on in the recording (${at})`);
  // Another recording has lines of its own; another part ends the remembering.
  await g.ev(`window.t.key('r:two')`); await sleep(60); check(await lines(g) === '', 'another recording has none of them'); await g.ev(`window.t.key('r:one')`); await sleep(60); check(await lines(g) === l, 'and the first still has its own');
  await say(g, 5); await press(g, 'Remember again'); await g.ev(`window.t.other('b')`); await sleep(80); check(!await g.ev('window.t.on') && await lines(g) === '' && await g.ev(`window.t.lists.a[0].l.length`) === l.split(' ').length, 'another part on the page ends it, and takes no line of the first'); await g.done();
}
async function byHand() {
  const g = await taught(), was = await lines(g), at = i => g.ev(`(() => { const r = document.querySelectorAll('.dir-reader-turn-lines > i')[${i}].getBoundingClientRect(); return [r.left + r.width / 2, r.top]; })()`);
  check(await g.ev(`document.querySelectorAll('.dir-reader-turn-lines > i').length`) === 3, 'each turn is a line on the timeline');
  const a = await at(1), box = await g.ev(`document.querySelector('.dir-reader-turn-lines').getBoundingClientRect().width`);
  await g.drag(a, [a[0] + box / 12, a[1]]);
  let l = await lines(g); check(Math.abs(Number(l.split(' ')[1].split(':')[0]) - Number(was.split(' ')[1].split(':')[0]) - 10) < 0.6, `a line dragged a twelfth of the way is ten seconds later (${was} to ${l})`);
  await g.drag(await at(1), [a[0] + box, a[1]]); l = await lines(g); check(l.split(' ').length === 3 && Number(l.split(' ')[1].split(':')[0]) < Number(l.split(' ')[2].split(':')[0]), `never past the next (${l})`);
  await press(g, 'Delete: page 2'); check((await lines(g)).split(' ').map(x => x.split(':')[1]).join() === '1,3', 'a turn is deleted'); await press(g, 'Undo'); check(await lines(g) === l, 'and brought back');
  const second = await g.ev('window.t.lines[1].s'); await press(g, 'Earlier: page 2'); check(await g.ev('window.t.lines[1].s') === Math.round((second - 0.5) * 100) / 100, 'Earlier moves it half a second');
  await press(g, 'Delete all turns'); check(await lines(g) === '' && await g.ev(`document.querySelectorAll('.dir-reader-turn-lines').length`) === 0, 'Delete all takes every line away'); await press(g, 'Undo'); check((await lines(g)).split(' ').length === 3, 'and Undo brings them back'); await g.done();
  const s = await taught('?shut'), w = await lines(s), b = await s.ev(`(() => { const r = document.querySelectorAll('.dir-reader-turn-lines > i')[1].getBoundingClientRect(); return [r.left, r.top + 2]; })()`);
  await s.drag(b, [b[0] + 80, b[1]]); check(await lines(s) === w, 'with the card shut a finger on the timeline moves no line'); await s.done();
  const u = await open(`${HARNESS}?unread`, READY); check(/have not loaded yet/.test(await u.ev(`document.querySelector('.dir-reader-turns').textContent`)) && !await u.ev(`[...document.querySelectorAll('button')].some(b => b.textContent.startsWith('Remember'))`), 'settings not read yet: it says so, and remembers nothing'); await u.done();
}

try {
  if (server) for (let i = 0; i < 300; i++) { if (await fetch(`${base}${HARNESS}`).then(r => r.ok, () => false)) break; await sleep(100); }
  await (await open(HARNESS, READY)).done(); // alone first: the server makes the page's parts ready once
  await Promise.all([remembers(), moves(), byHand()]);
  check(!errors.length, `no error on the page ${errors.join('\n')}`);
} finally {
  await Promise.race([raw('Browser.close'), sleep(2000)]); p.kill(); if (server) try { process.kill(-server.pid); } catch { /* gone */ }
  await sleep(200); try { rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome still letting go */ }
}
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
