#!/usr/bin/env node
/**
 * Page turns that follow a recording (#reader-follow) in a real Chrome with touches, on the harness and in the reader itself,
 * with a made-up recording and the pages in another order. By hand, about a minute.
 *
 *   node scripts/reader-follow.browser-check.mjs [--url http://localhost:5175] [--shots <folder>]
 *
 * Without --url it starts its own dev server. Not an iPad.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PAST_FRONT } from './reader-past-front.mjs';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5800 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'follow-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--autoplay-policy=user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function open(url, ready, w = 834, h = 1194, first = '') {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (first) await send('Page.addScriptToEvaluateOnNewDocument', { source: first });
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
/** The player's word. While it remembers the music really gets there, and has not jumped (that is `window.t.say` by itself). */
const say = async (g, ...v) => { await g.ev(`window.t[window.t.on ? 'play' : 'say'](${v.join()})`); await sleep(40); };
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
  // The same on the bar itself, whose player says its new place at once, as the real one does.
  const bar = async s => { await g.ev(`(() => { const i = document.querySelector('.dir-reader-slider > input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${s}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(60); };
  const all = l; await say(g, 20); await press(g, 'Remember again'); await say(g, 21); await bar(100); await sleep(750); await say(g, 101);
  check(await lines(g) === all && await g.ev('window.t.on'), `the bar moved on while remembering: no line between is lost (${await lines(g)})`); await bar(10); await sleep(750); await say(g, 11); check(await lines(g) === all && await g.ev('window.t.on'), 'and moved back, it goes on');
  await g.ev('window.t.say(70)'); await sleep(750); await say(g, 71); check(await lines(g) === all && await g.ev('window.t.on'), 'moved by something else, as the lock screen: the same'); await press(g, 'Stop');
  // At half speed the place is still the recording's own.
  await say(g, 100, true, 0.5); await press(g, 'Remember again'); await sleep(800); await g.ev('window.t.turn(5)'); await sleep(40); await press(g, 'Stop');
  l = await lines(g); const at = Number(l.split(' ').at(-1).split(':')[0]); check(at > 100.2 && at < 100.9, `at half speed a turn 0.8 s later is about 0.4 s on in the recording (${at})`);
  // Another recording has lines of its own; another part ends the remembering.
  await g.ev(`window.t.key('r:two')`); await sleep(60); check(await lines(g) === '', 'another recording has none of them'); await g.ev(`window.t.key('r:one')`); await sleep(60); check(await lines(g) === l, 'and the first still has its own');
  await say(g, 5); await press(g, 'Remember again'); await g.ev(`window.t.other('b')`); await sleep(80); check(!await g.ev('window.t.on') && await lines(g) === '' && await g.ev(`window.t.lists.a[0].l.length`) === l.split(' ').length, 'another part on the page ends it, and takes no line of the first'); await g.done();
}
async function waits() {
  const g = await taught();
  // A copy of a page is a page of its own.
  await say(g, 80); await press(g, 'Remember again from here'); await turn(g, 90, 2); await say(g, 100); await g.ev('window.t.turn(2, 2)'); await sleep(40); await say(g, 104); await press(g, 'Stop remembering');
  check(await g.ev(`window.t.lines.map(l => l.p + (l.c ? 'b' : '')).join()`) === '1,2,3,2,2b', 'from a page to its own copy is a turn, kept with which copy');
  await g.ev('window.t.follow.seek(95)'); await sleep(750); await say(g, 99); await say(g, 102); check(await page(g) === 2 && await g.ev('window.t.copy') === 2, 'and it goes to that copy');
  // Not while the reader is busy: the turn waits. One made by hand meanwhile stands.
  await g.ev('window.t.follow.seek(20)'); await sleep(750); await g.ev('window.t.busy = true; 0'); await say(g, 31); await say(g, 32); check(await page(g) === 1, 'while they write no page turns');
  await g.ev('window.t.busy = false; 0'); await say(g, 33); check(await page(g) === 2, 'and it turns when they are done');
  await g.ev('window.t.busy = true; 0'); await say(g, 62); await g.ev('window.t.turn(7); window.t.busy = false; 0'); await sleep(40); await say(g, 63); check(await page(g) === 7, 'a turn made by hand meanwhile stands');
  // The office posts another copy of the part: its pages may be other music.
  const had = await lines(g); await g.ev('window.t.follow.seek(20)'); await sleep(750); await g.ev(`window.t.posted('B')`); await sleep(60); await say(g, 31); await say(g, 62);
  check(await page(g) === 1 && await lines(g) === '' && await g.ev('window.t.other_'), 'on another copy of the part nothing turns, and it is told of');
  await press(g, 'Use them here'); check(await lines(g) === had && !await g.ev('window.t.other_'), 'they are used there once the player says so'); await press(g, 'Undo'); check(await lines(g) === '' && await g.ev(`window.t.lists.a[0].of`) === 'A', 'and Undo leaves them as they were');
  await g.ev(`window.t.posted('A')`); await sleep(60); check(await lines(g) === had, 'the first copy still has them');
  // Remembered again on the new copy, the old one loses nothing.
  await g.ev(`window.t.posted('B')`); await sleep(60); await press(g, 'Remember'); await say(g, 64); await press(g, 'Stop'); check(await lines(g) !== '' && await lines(g) !== had, 'the new copy has turns of its own'); await g.ev(`window.t.posted('A')`); await sleep(60); check(await lines(g) === had, 'and the old one all it had');
  // Deleted on the new one, nothing is offered again; Undo has both.
  await g.ev(`window.t.posted('B')`); await sleep(60); await press(g, 'Delete all turns'); check(await g.ev('window.t.lists.a.length') === 0 && !await g.ev('window.t.other_'), 'deleted, they are gone with every copy'); await press(g, 'Undo'); check(await g.ev('window.t.lists.a.length') === 2, 'and Undo brings all of them back'); await g.ev(`window.t.posted('A')`); await sleep(60);
  // Begun in the middle, then moved back before the first line: that line's page is the one there, not the one on screen.
  await g.ev(`window.t.turn(1); window.t.key('r:early')`); await sleep(60); await say(g, 15); await press(g, 'Remember'); await turn(g, 30, 2); await turn(g, 60, 3); await g.ev('window.t.follow.seek(3)'); await sleep(750); await say(g, 4); await press(g, 'Stop');
  check(like(await lines(g), '0:1 30:2 60:3') && await page(g) === 1, `moved back before the first line, the first page is there (${await lines(g)})`); await g.ev(`window.t.key('r:one'); window.t.turn(1)`); await sleep(60);
  // A page of no part: coming back is a turn by hand too.
  await g.ev('window.t.follow.seek(20)'); await sleep(750); await g.ev(`window.t.other('')`); await sleep(60); await say(g, 25); await say(g, 35); await g.ev(`window.t.other('a')`); await sleep(60); await say(g, 36); check(await page(g) === 1, 'back from a page of no part, their own page stands');
  await g.ev('window.t.follow.seek(20)'); await sleep(750); await say(g, 40, true, 1, true); check(await page(g) === 1, 'a video asked to play and not heard yet turns nothing');
  // The bar goes away under a finger (they write): the recording is heard again.
  await g.ev('window.t.follow.seek(20)'); await sleep(750); await g.ev('window.t.follow.drag(21)'); await g.ev('window.t.follow.letGo()'); await say(g, 31); check(await page(g) === 2, 'the timeline gone under the finger, pages turn again');
  // A passage begins again: the remembering is over, and the first time through is kept.
  await say(g, 50); await press(g, 'Remember again'); await turn(g, 55, 5); await say(g, 56); const l = await g.ev('window.t.lines.length'); await g.ev('window.t.follow.seek(45, false)'); await sleep(60);
  check(!await g.ev('window.t.on') && await g.ev(`window.t.lines.some(l => l.p === 5)`) && await g.ev('window.t.lines.length') === l, 'a passage that begins again ends the remembering'); await g.done();
}
/** In the reader: a sound added by hand, turns remembered with the keys a pedal sends, and the pages put in another order. */
async function inReader(w, h) {
  const at = `reader ${w} by ${h}`, ID = '0123456789abcdef0123';
  const g = await open('/director?role=member', `[...document.querySelectorAll('button')].some(b => b.textContent.trim().startsWith('Open all my music'))`, w, h, `try { for (const k of ['hinted', 'markTip']) localStorage.setItem('hub.partReader.' + k, '1'); if (!localStorage.getItem('hub.partReader.metro')) localStorage.setItem('hub.partReader.metro', '{"lead":false,"bars":1,"bpm":120}'); } catch { /* no storage here */ }
    { const any = crypto.randomUUID.bind(crypto); crypto.randomUUID = () => (window.fixed ? '${ID}-0000-0000-000000000000' : any()); }`);
  const label = () => g.ev(`document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') ?? ''`), no = async () => Number((await label()).match(/page (\d+) of/)?.[1]);
  const key = async k => { await g.ev(`document.querySelector('.dir-part-reader').focus()`); for (const type of ['keyDown', 'keyUp']) await g.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: k === 'ArrowRight' ? 39 : 37 }); await sleep(700); };
  const has = name => `[...document.querySelectorAll('.dir-part-reader button')].some(b => !b.closest('[inert]') && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
  /** A finger on it: a sound starts in a real tap only. */
  const tap = async name => { if (!await g.until(has(name))) { check(false, `${at}: there is a button ${name}`); return; } await g.ev(`document.querySelectorAll('[data-hit]').forEach(b => b.removeAttribute('data-hit')); { const b = [...document.querySelectorAll('.dir-part-reader button')].find(b => !b.closest('[inert]') && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)})); b.setAttribute('data-hit', ''); b.scrollIntoView({ block: 'nearest' }); } 0`); await g.tap('[data-hit]'); await sleep(250); };
  /** The card, with the bars brought back first if they went away. */
  const card = async () => { if (await g.ev(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`)) { await g.tap([w / 2, h / 2]); await sleep(500); } await tap('Speed, pitch'); };
  /** The timeline put at `s` by the keyboard's way, and the player heard again after it. */
  const seek = async s => { await g.ev(`(() => { const i = document.querySelector('.dir-reader-bar .dir-reader-slider > input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${s}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(900); };
  const opens = async () => {
    await g.until(`[...document.querySelectorAll('button')].some(b => b.textContent.trim().startsWith('Open all my music'))`, 40_000);
    await g.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Open all my music')).click()`); await g.until(has('Recordings of this piece'), 30_000); await g.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await g.ev(PAST_FRONT); await sleep(800);
    await tap('Recordings of this piece'); await g.until(`document.querySelector('[data-tool=sounds] input[type=file]')`);
    await g.ev(`window.fixed = true; (() => { const n = 8000 * 75, b = new DataView(new ArrayBuffer(44 + n)), t = (p, s) => [...s].forEach((c, i) => b.setUint8(p + i, c.charCodeAt(0))); t(0, 'RIFF'); b.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); t(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); const d = new DataTransfer(); d.items.add(new File([b], 'Slow.wav', { type: 'audio/wav' })); const i = document.querySelector('[data-tool=sounds] input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await g.until(has('Play Slow')); await g.ev('window.fixed = false'); await sleep(400); await tap('Play Slow'); check(await g.until(has('Pause Slow')), `${at}: the recording plays`); await tap('Close Recordings'); await sleep(300);
  };
  const fol = () => g.ev(`Object.values(JSON.parse(localStorage.getItem('hub.fixture.marks') ?? '{}')).flatMap(d => Object.values(d)).map(v => v.prefs?.fol).find(f => f?.length) ?? null`);
  /** The pages in another order, and lines to go with it, as if this device had just opened. The first part of the book has three pages. */
  const laid = async (ord, l, of = '') => {
    await g.ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks')); for (const d of Object.values(a)) for (const v of Object.values(d)) if (v.prefs?.fol?.length) { v.prefs.ord = ${JSON.stringify(ord)}; if (v.prefs.ord[0]) v.prefs.ord[0].of = v.prefs.fol[0].of; v.prefs.fol[0].l = ${JSON.stringify(l)}; if (${JSON.stringify(of)}) v.prefs.fol[0].of = ${JSON.stringify(of)}; } localStorage.setItem('hub.fixture.marks', JSON.stringify(a)); localStorage.removeItem('hub.partReader.open'); })()`);
    await g.send('Page.navigate', { url: `${base}/director?role=member` }); await sleep(500); await opens();
  };
  await opens();
  const first = await no(), many = Number((await label()).match(/of (\d+)/)?.[1]); check(first === 1 && many >= 2, `${at}: on the first page of a part of two or more (${await label()})`);
  await card(); check(await g.until(has('Remember my page turns')), `${at}: the card has the page turns`); await g.shot(`reader-card-${w}x${h}`); await tap('Remember my page turns');
  check(await g.until(`document.querySelector('.dir-reader-bar [aria-label="Stop remembering page turns"]')`) && await g.until(`!document.querySelector('[data-tool=sounds]')`), `${at}: the card is gone, and the bar has the button that ends it`);
  await sleep(1200); await key('ArrowRight'); check(await no() === 2, `${at}: a pedal turns the page`); await g.shot(`reader-remembering-${w}x${h}`); await sleep(1500); check(await g.ev(`document.querySelector('.dir-part-reader').dataset.bars !== 'off'`), `${at}: the bars stay while it remembers`); await tap('Stop remembering page turns'); check(await g.until(`!document.querySelector('.dir-reader-turns-stop')`), `${at}: one tap ends it`);
  const got = await fol(); check(got?.length === 1 && got[0].r.endsWith(ID) && got[0].l.map(l => l.p).join() === '1,2' && got[0].l[0].s === 0, `${at}: both turns are kept, with this recording (${JSON.stringify(got)})`);
  check(await g.ev(`document.querySelectorAll('.dir-reader-bar .dir-reader-turn-lines > i').length`) === 2, `${at}: and are lines on the timeline`);
  const s = got?.[0].l[1].s ?? 2; await seek(0); check(await no() === 1, `${at}: back at the start, the first page`); check(await g.until(`/page 2 of/.test(document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') ?? '')`, (s + 3) * 1000), `${at}: and the page turns by itself as it plays`);
  await key('ArrowLeft'); await sleep(1500); check(await no() === 1, `${at}: turned back by hand, it stays`);
  await card(); await g.shot(`reader-lines-${w}x${h}`);
  // A knob stands out of the bar, over the page strip: a finger at its top takes the line, and not the strip.
  const k = await g.ev(`(() => { const r = document.querySelectorAll('.dir-reader-turn-knobs > b')[1].getBoundingClientRect(); return [r.left + 22, r.top + 3]; })()`); await g.drag(k, [k[0] + 60, k[1]]);
  const far = (await fol())[0].l; check(far.length === 2 && far[1].s > got[0].l[1].s + 3 && await no() === 1, `${at}: a line is dragged by the top of its knob (${far[1]?.s})`); await tap('Undo'); check((await fol())[0].l[1].s === got[0].l[1].s, `${at}: and Undo puts it back`); await tap('Speed, pitch');
  // At other speeds the page turns at the same place in the music.
  const turned = async () => { const t0 = Date.now(); await seek(0); const ok = await g.until(`/page 2 of/.test(document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') ?? '')`, 20_000); return ok ? (Date.now() - t0) / 1000 : 0; };
  await card();
  for (const rate of [0.5, 1.5]) {
    await g.ev(`(() => { const i = document.querySelector('[aria-label="Rate, slider"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${rate}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(600);
    const took = await turned(); check(took > s / rate - 0.3 && took < s / rate + 1.2, `${at}: at ${rate} times the speed the page turns after ${took} s (${(s / rate).toFixed(1)})`);
  }
  await tap('Reset the speed'); await card(); await key('ArrowLeft');
  // The pages in another order: 2, 1, 2 again. A line goes to the page that was meant, wherever it is now.
  await laid([{ n: 3 }, { p: 2 }, { p: 1 }, { p: 2 }], [{ s: 0, p: 1 }, { s: 20, p: 2, c: 2 }, { s: 40, p: 2 }]);
  const seen = []; for (const t of [5, 25, 45]) { await seek(t); seen.push(await no()); } check(seen.join() === '2,3,1', `${at}: in another order each turn finds its page, and its own copy of it (${seen})`);
  // Page 2 taken out, a blank page in its place.
  await laid([{ n: 3 }, { p: 1 }, { p: 0 }], [{ s: 0, p: 1 }, { s: 20, p: 2 }]); await seek(25); check(await no() === 1, `${at}: a page that was taken out turns nothing`);
  // The turns are of another copy of the part: a note says so, and nothing turns.
  await laid([{ n: 3 }, { p: 2 }, { p: 1 }], [{ s: 0, p: 2 }, { s: 20, p: 1 }], 'another'); check(await g.until(`/page turns of this recording on another copy/.test(document.querySelector('.dir-part-reader').textContent)`), `${at}: turns of another copy are told of`); const stays = await no(); await seek(25); check(await no() === stays, `${at}: and turn nothing`);
  if (w > 800) await take();
  // With the card open the count before a recording still covers it, and without the page strip the metronome's switch is still there.
  const over = (what, top) => g.ev(`(() => { const r = document.querySelector('${what}').getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e?.closest('${top}'); })()`);
  for (const minis of [true, false]) {
    await g.ev(`localStorage.setItem('hub.partReader.settings', '${JSON.stringify({ autoHide: false })}'.replace('}', ',"minis":${minis}}')); localStorage.setItem('hub.partReader.metro', '{"lead":true,"bars":1,"bpm":60}'); 0`);
    await laid([], got[0].l, got[0].of); await card(); const how = minis ? 'with the page strip' : 'without it';
    check(await g.ev(`!!document.querySelector('.dir-part-reader-scrub')`) === minis && await g.ev(`!!document.querySelector('.dir-reader-turn-knobs')`), `${at}: the card and its knobs, ${how}`);
    check(await over('.dir-part-reader-footright [role=switch]', '[role=switch]'), `${at}: the metronome's switch is not covered, ${how}`);
    await tap('Play'); check(await g.until(`document.querySelector('.dir-reader-count')`, 2000) && await over('.dir-part-reader-changes-at[data-tool=sounds]', '.dir-reader-count'), `${at}: a count lies over the card, ${how}`); await g.shot(`reader-count-${w}-${minis}`);
  }
  await g.done();
  /** One's own recording: its turns are kept with it on this device, and not with the part's settings. */
  async function take() {
    const two = `/page 2 of/.test(document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') ?? '')`;
    await laid([], got[0].l, got[0].of); await tap('Recordings of this piece'); await g.until(`document.querySelector('[data-tool=sounds] [aria-label=Record]')`); await g.ev(`document.querySelector('[data-tool=sounds] [aria-label=Record]').click()`);
    await g.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); await g.tap('.dir-reader-rec-go'); await g.until(`document.querySelector('.dir-reader-rec-go[data-on]') && document.body.innerText.includes('Recording.')`, 15_000); await sleep(9000);
    await tap('Stop recording'); await g.ev(`[...document.querySelectorAll('[data-tool=takes] button')].find(b => b.textContent.trim() === 'Save').click()`); await g.until(has('Play Take')); await sleep(900); await tap('Play Take'); check(await g.until(has('Pause')), `${at}: a take plays`); if (await g.ev(has('Close Recordings'))) await tap('Close Recordings');
    while (await no() > 1) await key('ArrowLeft');
    const before = JSON.stringify(await fol()); await seek(0); await card(); await tap('Remember my page turns'); await sleep(1500); await key('ArrowRight'); await tap('Stop remembering page turns');
    check(JSON.stringify(await fol()) === before, `${at}: a take's turns are not kept with the part's settings`);
    await seek(0); check(await no() === 1, `${at}: a take from its start, the first page`); check(await g.until(two, 9000), `${at}: and it turns by itself`);
    await g.ev(`localStorage.removeItem('hub.partReader.open')`); await g.send('Page.navigate', { url: `${base}/director?role=member` }); await sleep(500); await g.until(`[...document.querySelectorAll('button')].some(b => b.textContent.trim().startsWith('Open all my music'))`, 40_000);
    await g.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Open all my music')).click()`); await g.until(has('Recordings of this piece'), 30_000); await g.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await g.ev(PAST_FRONT); await sleep(800);
    await tap('Recordings of this piece'); await g.until(has('Play Take')); await sleep(600); await tap('Play Take'); await tap('Close Recordings'); await seek(0); check(await no() === 1 && await g.until(two, 9000), `${at}: opened again, the take still turns the page`);
  }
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
  await Promise.all([remembers(), moves(), byHand(), waits()]);
  for (const [w, h] of [[834, 1194], [375, 812]]) await inReader(w, h);
  check(!errors.length, `no error on the page ${errors.join('\n')}`);
} finally {
  await Promise.race([raw('Browser.close'), sleep(2000)]); p.kill(); if (server) try { process.kill(-server.pid); } catch { /* gone */ }
  await sleep(200); try { rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome still letting go */ }
}
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
