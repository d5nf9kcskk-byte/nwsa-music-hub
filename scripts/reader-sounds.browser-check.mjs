#!/usr/bin/env node
/**
 * The reader's recordings list and player bar (#reader-recordings-list) in a real Chrome, on
 * scripts/reader-sounds-harness.html and in the reader itself: real presses, real keys, made-up sound. By hand, about a minute.
 *
 *   node scripts/reader-sounds.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--only shares]  (or tube, plays, sizes, ...)
 *
 * Without --url it starts its own dev server. Not an iPad: whether a tap may start a sound
 * that had to be fetched first is Safari's to say.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5300 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'sounds-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', '--autoplay-policy=user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), subs = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else subs.forEach(f => f(m)); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function open(query, w = 834, h = 1194, touch = false, path = 'scripts/reader-sounds-harness.html', ready = 'window.t && document.querySelector(".dir-reader-bar")') {
  // A browser context each, so no page shares another's takes, and each stays in front.
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId), errors = [], asked = [];
  let answer = { accept: true };
  subs.push(m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Page.javascriptDialogOpening') { asked.push(m.params.message); void send('Page.handleJavaScriptDialog', answer); }
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: touch });
  if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await send('Page.navigate', { url: `${base}/${path}?${query}` });
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } console.log(`     waited in vain for ${what}`); return false; };
  const at = name => ev(`(() => { const e = [...document.querySelectorAll('button, input, summary')].find(b => !b.closest('[inert]') && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)})); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.x, r.width]; })()`);
  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  const tap = async name => {
    const a = await at(name);
    if (!a) { check(false, `there is a button ${name}`); return; }
    if (touch) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1] }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else { await mouse('mousePressed', a[0], a[1]); await mouse('mouseReleased', a[0], a[1]); }
    await sleep(80);
  };
  const key = async k => { const text = k === ' ' ? ' ' : k === 'Enter' ? '\r' : undefined; await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: { Escape: 27, ArrowRight: 39, ' ': 32, Enter: 13, Tab: 9 }[k], text }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k }); await sleep(50); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  await until(ready, 40_000);
  return { id: sessionId, ev, until, at, tap, key, mouse, shot, send, errors, asked, say: a => { answer = a; }, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}
/** No YouTube in these parts: a page of ours stands in its frame and says hello, or after `LOAD_MS` the window says that nothing loaded, and its
 *  strip and its height are others from then on. `Network.setBlockedURLs` does not reach a frame of another site (Chrome 159): the real one came, soon or late. */
const standIn = async g => {
  const page = `<script>addEventListener('message', e => { if (/"listening"/.test(e.data)) e.source.postMessage('{"event":"initialDelivery"}', '*'); })</script>`;
  subs.push(m => {
    if (m.sessionId !== g.id || m.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = m.params;
    if (request.url.includes('/embed/')) void g.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }], body: Buffer.from(page).toString('base64') });
    else void g.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
  });
  await g.send('Network.enable'); await g.send('Fetch.enable', { patterns: ['youtube', 'youtube-nocookie', 'ytimg', 'googlevideo'].map(h => ({ urlPattern: `*://*.${h}.com/*` })) });
};
const SECONDS = `(() => { const [m, s] = document.querySelector('.dir-reader-time > span').textContent.split(':').map(Number); return m * 60 + s; })()`;
const HAS = name => `[...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
const FOCUS = `document.activeElement?.className ?? ''`;
/** What a row asks in itself, in words; and its own button, which Share's "Save a copy" is not. */
const ASKED = `document.querySelector('.dir-reader-sounds-ask')?.innerText ?? ''`;
// The wait: a Delete answered within half a second of being asked is not an answer.
const yes = async g => { await sleep(550); await g.ev(`document.querySelector('.dir-reader-sounds-ask [type=submit]').click()`); await sleep(80); };
/** Rename, the new name typed in the row's box, and Save. */
const typed = (g, name) => g.ev(`(() => { const t = document.querySelector('.dir-reader-sounds-ask textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(name)}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const renamed = async (g, name) => { await g.tap('Rename'); await typed(g, name); await yes(g); };

const plays = async () => {
  const g = await open('');
  await g.until(HAS('Play Largo'));
  check(await g.ev(`!document.querySelector('.dir-reader-time') && document.querySelector('.dir-reader-bar [aria-label=Play]').disabled`), 'nothing loaded: no timeline, and Play is pale');
  await g.tap('Play Largo');
  check(await g.until(HAS('Pause Largo')) && await g.until(`document.querySelector('.dir-reader-time > span:last-child').textContent === '01:15'`), 'a tap on a row plays it, and the bar has its whole length');
  const draws = await g.ev('t.draws'), marks = await g.ev(`new Promise(r => { let n = 0; const o = new MutationObserver(() => n++); o.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); setTimeout(() => { o.disconnect(); r(n); }, 3000); })`);
  check(await g.ev('t.draws') === draws, 'three seconds of playing draw the reader not once');
  check(marks <= 4, `and change the page at most once a second (${marks} times in 3 s)`);
  await g.tap('Close Recordings');
  await sleep(300);
  check(await g.ev(`!document.querySelector('[data-tool=sounds]') && document.querySelector('.dir-reader-bar [aria-label=Pause]') !== null`), 'the list shut, it plays on');
  const [x, y, left, wide] = await g.at('Place in');
  await g.mouse('mousePressed', x, y); await g.mouse('mouseMoved', left + wide * 0.8, y);
  const held = await g.ev(SECONDS);
  await g.mouse('mouseReleased', left + wide * 0.8, y);
  await sleep(200);
  const landed = await g.ev(SECONDS);
  check(held > 55 && landed >= held && landed < held + 3, `the timeline dragged to 0:${held}: the sound is there when it is let go (0:${landed})`);
  check(/dir-part-reader/.test(await g.ev(FOCUS)), 'and the reader has the keys again, so a pedal turns');
  await g.tap('Repeat'); await g.mouse('mousePressed', x, y); await g.mouse('mouseMoved', left + wide - 14, y); await g.mouse('mouseReleased', left + wide - 14, y);
  check(await g.until(`${SECONDS} < 5 && document.querySelector('.dir-reader-bar [aria-label=Pause]')`, 9000), 'with Repeat on, the end goes back to the start and on');
  await g.ev(`t.setPiece('part/2')`); await sleep(100);
  check(await g.ev(HAS('Pause')), 'turning to another piece stops nothing');
  await g.ev('t.setOn(false)'); await sleep(100);
  check(await g.ev(`!document.querySelector('.dir-reader-bar') && navigator.mediaSession.metadata === null`), 'taken away (concert mode): no bar and no sound');
  await g.ev('t.setOn(true)');
  check(await g.until(`document.querySelector('.dir-reader-bar [aria-label=Play]')?.disabled`), 'and nothing starts by itself when it is back');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
};
/** Concert mode while a file is being added: it goes on in silence, and the list says afterwards how it went. */
const stages = async () => {
  const g = await open(''), SAID = `document.querySelector('[data-tool=sounds]')?.innerText ?? ''`;
  // An upload that waits: the file is read only when it is let go.
  await g.ev(`(() => { const read = File.prototype.arrayBuffer, cut = File.prototype.slice; const held = new Promise(r => { t.letGo = r; }); File.prototype.slice = function (...a) { const b = cut.apply(this, a), was = b.arrayBuffer.bind(b); b.arrayBuffer = () => held.then(was); return b; }; File.prototype.arrayBuffer = function () { return held.then(() => read.call(this)); }; })()`);
  const put = (name, what = 't.tone(3)') => g.ev(`(() => { const i = document.querySelector('.dir-reader-sounds, [data-tool=sounds]').closest('[data-tool=sounds]').querySelector('input[type=file]'), d = new DataTransfer(); d.items.add(new File([${what}], ${JSON.stringify(name)}, { type: 'audio/wav' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await g.until(HAS('Play Largo')); await g.tap('Play Largo'); await g.until(HAS('Pause Largo'));
  await put('Slow one.wav'); check(await g.until(`/Adding “Slow one/.test(${SAID})`), 'a file is being added');
  await g.ev('t.setConcert(true)'); await sleep(300);
  check(await g.ev(`!document.querySelector('.dir-reader-bar') && !document.querySelector('[data-tool=sounds]') && navigator.mediaSession.metadata === null`), 'concert mode: no bar, no card and no sound');
  await g.ev('t.setConcert(false)');
  check(await g.until(`/Adding “Slow one/.test(${SAID})`), 'over before the file is in: the list opens and says it is still being added');
  await g.ev('t.setConcert(true)'); await g.ev('t.letGo()'); await sleep(400);
  check(await g.ev(`!document.querySelector('[data-tool=sounds]')`), 'it lands during concert mode: nothing is said');
  await g.ev('t.setConcert(false)');
  check(await g.until(`/Added “Slow one” during concert mode/.test(${SAID})`) && await g.until(HAS('Play Slow one')), 'afterwards the list says it is in');
  await g.tap('Close Recordings'); await sleep(400); await g.ev(`t.setShow('list')`); await g.until(HAS('Play Slow one'));
  check(await g.ev(`!/during concert mode/.test(${SAID})`), 'and says so once');
  await g.ev(`t.setShow('')`); await sleep(300); await g.ev('t.setConcert(true)'); await g.ev('t.setConcert(false)'); await sleep(200);
  check(await g.ev(`!document.querySelector('[data-tool=sounds]')`), 'with nothing being added, concert mode ends with no card');
  await g.ev(`t.setShow('list')`); await g.until(HAS('Play Slow one'));
  await put('Bad.wav', '"no sound at all, only words"'); check(await g.until(`document.querySelector('[data-tool=sounds] [role=alert]')`), 'a file it cannot take is refused in words');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
};
/** Every click put on the audio clock, and every start of a recording, by the page's own clock. */
// `t.deaf`: a clock that never runs. `t.hide(true)`: the page goes out of sight.
const SPY = `(() => { t.ctxs = 0; const A = AudioContext; window.AudioContext = class extends A { constructor() { super(); t.ctxs++; t.ctx = this; } get state() { return t.deaf ?? super.state; } };
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!t.hid }); t.hide = on => { t.hid = on; document.dispatchEvent(new Event('visibilitychange')); };
    t.clicks = []; t.starts = []; t.firsts = []; const go = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (at) { const due = performance.now() + (at - this.context.currentTime) * 1000; t.clicks.push(due); if (this.frequency.value > 1500) t.firsts.push(due); return go.call(this, at); };
    const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { const at = performance.now(); t.sound = this; queueMicrotask(() => { if (!this.paused && (this.currentSrc || this.src)) t.starts.push(at); }); return play.call(this); }; })()`;
/** Turns the metronome card's switches, and shuts it again. */
const setter = g => async o => { await g.ev(`t.setTool('metro')`); await g.until(HAS('Count in')); for (const [name, on] of Object.entries(o)) if (await g.ev(`document.querySelector('[role=switch][aria-label="${name}"]').getAttribute('aria-checked') === 'true'`) !== on) await g.tap(name); await g.ev('t.setTool(null)'); await sleep(250); };
/** The count before a recording (#reader-count-in): one bar of four at 240, so a second. */
const counts = async () => {
  const g = await open('tools&video');
  await g.ev(SPY);
  const fresh = () => g.ev('(t.clicks = [], t.starts = [], 0)'), DOTS = `document.querySelectorAll('.dir-reader-count i').length`, LIT = `document.querySelectorAll('.dir-reader-count i[data-on]').length`;
  const set = setter(g);
  await g.until(HAS('Play Largo'));
  await g.ev(`t.setTool('metro')`); await g.until(HAS('Count in'));
  check(await g.ev(`document.querySelector('[aria-label="Count in"]').getAttribute('aria-checked')`) === 'false', 'the count-in is off to start');
  await g.shot('count-card'); await g.ev('t.setTool(null)'); await sleep(250);
  await g.tap('Play Largo'); await g.until(HAS('Pause Largo'));
  check(await g.ev(`!document.querySelector('.dir-reader-count') && !t.clicks.length && t.starts.length === 1`), 'and a recording starts at once, with no click');
  await g.tap('Pause Largo');
  await g.ev(`t.setCue({ n: 1, what: 'metro', bpm: 240 })`); await set({ 'Count in': true }); await fresh();
  const draws = await g.ev('t.draws');
  await g.tap('Play Largo');
  check(await g.until(DOTS, 1000) && await g.ev(DOTS) === 4 && await g.ev(HAS('Pause Largo')) && await g.ev('!t.starts.length'), 'on, one bar of four dots stands over the music, nothing plays yet, and the button says Pause');
  check(await g.until(`${LIT} === 3`, 2000), 'the dots fill as it counts'); await g.shot('count');
  await g.until('t.starts.length', 3000);
  const [clicks, starts] = await g.ev('[t.clicks, t.starts]'), wait = starts[0] - clicks[3]; // from the last click: the audio clock has not begun to run as the first is put on it
  check(clicks.length === 4 && Math.abs(wait - 250) < 40, `four clicks, then the recording on the beat after them (${Math.round(wait)} ms after the last, 250 a beat)`);
  await sleep(400);
  check(await g.ev(`!document.querySelector('.dir-reader-count') && t.clicks.length === 4`) && await g.ev(HAS('Pause Largo')), 'the dots go, the clicks end, and it plays on');
  check(await g.ev('t.draws') === draws && await g.ev('!t.running'), 'the reader is not drawn for it, and its metronome switch stays off');
  await g.tap('Pause Largo'); await fresh();
  await g.tap('Play'); await g.until(DOTS, 1000);
  await g.mouse('mousePressed', 400, 500); await g.mouse('mouseReleased', 400, 500); await sleep(1300);
  check(await g.ev(`!document.querySelector('.dir-reader-count') && !t.starts.length`) && await g.ev(HAS('Play Largo')) && await g.ev('document.activeElement !== document.body'), 'from the bar too: a tap on the page calls it off, nothing plays, and the keys are not lost');
  await g.tap('Play Largo'); await g.until(DOTS, 1000); await g.ev(`t.setConcert(true)`); await sleep(1300);
  check(await g.ev('!t.starts.length'), 'concert mode ends a count, and nothing plays after it');
  await g.ev(`t.setConcert(false)`); await sleep(200); await g.ev(`t.setShow('list')`); await g.until(HAS('Play Largo')); await fresh();
  await g.ev(`document.querySelector('[aria-label^="Play Largo"]').focus()`); await g.key('Enter');
  check(await g.until(DOTS, 1500), 'a recording that must be fetched first counts too'); await g.key('Enter'); await sleep(1300);
  check(await g.ev('!t.starts.length'), 'and the same key calls it off');
  // What is heard, not what was asked: a sound begun in the tap can go on by itself once it has its file.
  const HEARD = `new Promise(r => { const a = t.sound, was = a.currentTime; setTimeout(() => r(!a.paused || a.currentTime > was + 0.05), 500); })`;
  await g.ev(`t.setCue({ n: 2, what: 'metro', bpm: 120 })`); await sleep(100);
  for (const row of ['Play Take', 'Play A recording with']) {
    await g.tap(row); await g.until(DOTS, 2000);
    check(!await g.ev(HEARD) && await g.ev(DOTS) === 4, `${row.slice(5)}: silent while it counts, though it had to be fetched`);
    await g.mouse('mousePressed', 400, 900); await g.mouse('mouseReleased', 400, 900);
    check(!await g.ev(HEARD) && !await g.ev(DOTS), 'called off with a tap, it stays silent');
    await g.tap('Play'); await g.until(DOTS, 1000); await g.until(`!${DOTS}`, 4000);
    check(await g.ev(HEARD), 'and after a whole count it is heard');
    await g.tap('Pause');
  }
  await g.ev(`t.setCue({ n: 3, what: 'metro', bpm: 240 })`); await sleep(100);
  // Called off in its last beat, with the metronome going by hand: the start already on its way must not come.
  await g.ev(`t.setCue({ n: 4, what: 'metro', go: true })`); await g.tap('Play Largo'); await g.ev(`(t.starts = [], new Promise(r => { const id = setInterval(() => { if (${LIT} === 4) { clearInterval(id); setTimeout(() => { document.querySelector('.dir-reader-count').click(); r(1); }, 120); } }, 5); }))`); await sleep(700);
  check(await g.ev(`!t.starts.length && !document.querySelector('.dir-reader-count')`), 'called off in its last beat with the metronome going: nothing plays');
  await g.ev(`t.setCue({ n: 5, what: 'metro', go: false })`);
  await g.tap('Play Largo'); await g.until(DOTS, 1000); await g.ev(`t.deaf = 'interrupted'; t.ctx.dispatchEvent(new Event('statechange'))`); await sleep(200);
  check(await g.ev(`!document.querySelector('.dir-reader-count') && !t.starts.length`), 'a phone call calls it off: no sheet left over the page');
  await g.ev(`delete t.deaf`); await sleep(1200); check(await g.ev('!t.starts.length'), 'and nothing plays by itself after the call');
  await g.ev(`t.hide(true)`); await g.tap('Play Largo'); await sleep(300);
  check(await g.ev(`t.starts.length === 1 && !document.querySelector('.dir-reader-count')`), 'with the page out of sight it plays without a count'); await g.ev(`t.hide(false)`); await g.tap('Pause Largo');
  await g.tap('Play Watch the bowings');
  check(await g.until(HAS('Pause Watch')) && await g.ev(`!document.querySelector('.dir-reader-count')`), 'a video starts at once');
  await g.ev('t.setRecording(true)'); await sleep(50); await fresh(); await g.tap('Play Largo');
  check(await g.until('t.starts.length', 800) && await g.ev('!t.clicks.length'), 'and so does anything during a take, or the count would be in it');
  await g.tap('Pause Largo'); await g.ev(`t.setRecording(false)`); await g.ev(`t.setCue({ n: 4, what: 'metro', go: true })`); await sleep(300); await fresh();
  await g.tap('Play Largo'); await g.until('t.starts.length', 3000); await sleep(700);
  check(await g.ev('t.clicks.length') >= 6 && await g.ev('t.running === true'), 'a metronome that was going already counts from its first beat and goes on');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
};
/** The metronome going with the recording (#reader-metro-along), at 240: a click every 250 ms. */
const alongs = async () => {
  const g = await open('tools&video'), set = setter(g), AGO = `performance.now() - Math.max(...t.clicks)`;
  await g.ev(SPY); await g.until(HAS('Play Largo'));
  await g.ev(`t.setCue({ n: 1, what: 'metro', bpm: 240 })`); await set({ 'Metronome during playback': true });
  check(await g.ev('!t.clicks.length && !t.running'), 'switched on with nothing playing: no click');
  await g.tap('Play Largo'); await g.until('t.clicks.length > 4', 3000);
  check(await g.ev('t.running === true'), 'it starts with the recording, and the reader\'s switch says so');
  await g.tap('Pause Largo'); await sleep(100); const n = await g.ev('t.clicks.length'); await sleep(600);
  check(await g.ev('t.clicks.length') === n && await g.ev('t.running === false'), 'paused, it stops');
  // To the last second, with Repeat on: the bar begins again with the music.
  await g.tap('Repeat'); const [x, y, left, wide] = await g.at('Place in');
  await g.mouse('mousePressed', x, y); await g.mouse('mouseMoved', left + wide - 14, y); await g.mouse('mouseReleased', left + wide - 14, y);
  await g.ev('(t.starts = [], t.firsts = [], 0)'); await g.tap('Play'); await g.until('t.starts.length > 1', 6000); await sleep(700);
  const [starts, firsts] = await g.ev('[t.starts, t.firsts]'), after = starts.slice(0, 2).map(s => Math.round(Math.min(...firsts.map(f => f - s).filter(d => d > 0))));
  check(after.every(d => d < 200), `the bar's first beat is where the music starts, and again where Repeat goes round (${after} ms after)`);
  await g.ev(`t.setTool('metro')`); await g.until(HAS('Tap tempo'));
  await g.tap('Metronome'); await sleep(150);
  await g.ev(`t.setTool(null)`); const quiet = await g.ev('t.clicks.length'); await sleep(500);
  check(await g.ev('t.clicks.length') === quiet && await g.ev(HAS('Pause Largo')), 'its own switch stops it, and the recording plays on');
  await g.tap('Pause Largo'); await set({ 'Count in': true }); await g.ev('(t.clicks = [], t.starts = [], 0)');
  await g.tap('Play'); await g.until('t.starts.length', 3000); await sleep(800);
  const all = await g.ev('t.clicks'), gaps = all.slice(2).map((c, i) => Math.round(c - all[i + 1]));
  check(all.length >= 6 && gaps.every(d => Math.abs(d - 250) < 25), `with the count-in, it runs on into the recording with no beat lost (${gaps})`);
  await g.tap('Pause Largo'); await set({ 'Count in': false }); await g.ev('(t.clicks = [], 0)');
  await g.tap('Play Watch the bowings'); await g.until(HAS('Pause Watch')); await sleep(600);
  check(await g.ev('t.clicks.length') > 1, 'a video has it too');
  await g.ev('t.tellVideo({ playing: false })'); await sleep(100); const v = await g.ev('t.clicks.length'); await sleep(500);
  check(await g.ev('t.clicks.length') === v, 'paused by its own button, it stops');
  const made = await g.ev('t.ctxs'); await g.ev('t.tellVideo({ playing: true, waits: true })'); await sleep(500);
  check(await g.ev('t.clicks.length') === v, 'started again by its own button, and still loading: no click before the sound');
  await g.ev('t.tellVideo({ waits: false })'); await sleep(600);
  check(await g.ev('t.clicks.length') > v && await g.ev('t.running === true') && await g.ev('t.ctxs') === made, 'and then it clicks, on the clock a tap unlocked: an iPad keeps a new one silent');
  await g.ev(`t.tellVideo({ playing: false }); t.hide(true); t.tellVideo({ playing: true })`); await sleep(100); const unseen = await g.ev('t.clicks.length'); await sleep(500);
  check(await g.ev('t.clicks.length') === unseen && await g.ev('!t.running'), 'with the page out of sight, no click begins');
  await g.ev(`t.hide(false); t.tellVideo({ playing: false }); t.deaf = 'suspended'; t.tellVideo({ playing: true })`); await sleep(1400);
  check(await g.ev('t.running === false'), 'a clock that stays silent: the switch does not say on');
  await g.ev(`delete t.deaf; t.tellVideo({ playing: false })`);
  await g.ev(`t.setCue({ n: 2, what: 'metro', go: true })`); await sleep(200); await g.tap('Play Largo'); await g.until(HAS('Pause Largo')); await sleep(300); await g.tap('Pause Largo'); await sleep(500);
  check(await g.ev(`${AGO} < 400`), 'one that was going by hand goes on after the recording');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
};
/** Repeating a passage of a recording (#reader-passage). */
const passages = async () => {
  const g = await open('video'), OUT = `[...document.querySelectorAll('.dir-reader-passage output')].map(o => o.textContent).join()`, MARK = `[...document.querySelectorAll('.dir-reader-passage > button:not([aria-label])')]`;
  const here = async n => { const r = await g.ev(`(() => { const r = ${MARK}[${n}].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); await g.mouse('mousePressed', ...r); await g.mouse('mouseReleased', ...r); };
  const to = async s => { const [, y, left, wide] = await g.at('Place in'), x = left + 8 + (wide - 16) * s / 75; await g.mouse('mousePressed', x, y); await g.mouse('mouseMoved', x, y); await g.mouse('mouseReleased', x, y); await sleep(150); };
  await g.ev(SPY); await g.until(HAS('Play Largo')); await g.tap('Play Largo'); await g.until(HAS('Pause Largo')); await g.until(`document.querySelector('.dir-reader-time > span:last-child').textContent === '01:15'`);
  await g.tap('Speed, pitch'); await g.until(`${MARK}.length === 2`);
  check(await g.ev(OUT) === '00:00,01:15', 'no passage: the whole recording');
  await to(30); await here(0); await to(33); await here(1);
  check(/^00:(29|30|31),00:3[2-4]$/.test(await g.ev(OUT)) && await g.ev(`document.querySelector('[aria-label="Repeat the passage"]').getAttribute('aria-pressed') === 'true'`), `start here, end here, and Repeat is on (${await g.ev(OUT)})`);
  await g.ev(`t.was = []; t.watch = setInterval(() => t.was.push(${SECONDS}), 50)`); await sleep(7500);
  const was = await g.ev('(clearInterval(t.watch), t.was)'), rounds = was.filter((s, i) => i && s < was[i - 1]).length;
  check(rounds >= 2 && Math.min(...was.slice(5)) >= 29 && Math.max(...was) <= 34, `it goes round, and plays nothing else (${rounds} times, ${Math.min(...was.slice(5))} to ${Math.max(...was)} s)`);
  check(await g.ev(`(() => { const r = document.querySelector('.dir-reader-time i').getBoundingClientRect(), s = document.querySelector('.dir-reader-time input').getBoundingClientRect(), x = n => s.x + 8 + (s.width - 16) * n / 75; return Math.abs(r.left - x(30)) < 9 && Math.abs(r.right - x(33)) < 9 && r.bottom <= s.bottom; })()`), 'the timeline shows where it is');
  await g.shot('passage');
  const [first] = (await g.ev(OUT)).split(','); await g.tap('Start: a second later');
  check((await g.ev(OUT)).split(',')[0] === `00:${Number(first.slice(3)) + 1}`, 'a second at a time');
  const AT = `t.sound.currentTime`, speed = n => g.ev(`(() => { const i = document.querySelector('[aria-label="Rate, slider"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${n}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  for (let i = 0; i < 4; i++) await g.tap('End: a second earlier');
  const short = (await g.ev(OUT)).split(',').map(s => Number(s.slice(3)));
  check(short[0] === Number(first.slice(3)) + 1 && short[1] - short[0] === 1 && await g.ev(`document.querySelector('[aria-label="End: a second earlier"]').getAttribute('aria-disabled') === 'true'`), `a step stops a second from the other end, and leaves it (${short})`);
  await speed(2); await sleep(1500);
  const far = await g.ev(`new Promise(r => { const was = [], id = setInterval(() => was.push(${AT}), 10); setTimeout(() => { clearInterval(id); r(Math.max(...was) - Math.min(...was)); }, 3000); })`);
  check(far > 0.8 && far < 1.2, `a second of it at double speed goes round on time (${far.toFixed(2)} s played)`);
  await g.tap('Reset the speed');
  await to(60); check(await g.until(`${SECONDS} < 35`, 1500), 'put outside it while it repeats, the music goes to its start');
  await g.tap('Repeat the passage'); await to(60); await sleep(500); check(await g.ev(SECONDS) >= 59, 'with Repeat off it plays anywhere');
  await g.tap('Clear the passage'); check(await g.ev(`${OUT} === '00:00,01:15' && ${HAS('Repeat')} && !${HAS('Repeat the')}`), 'Clear: the whole recording again');
  const on = `document.querySelector('[aria-label="Repeat"]').getAttribute('aria-pressed') === 'true'`;
  if (!await g.ev(on)) await g.tap('Repeat');
  await g.tap('Clear the passage'); check(await g.ev(on), 'with none marked the pale Clear leaves Repeat alone'); await g.tap('Repeat');
  await g.ev(`t.setShow('list')`); await g.until(HAS('Play Watch')); await g.tap('Play Watch'); await g.until(HAS('Pause Watch')); await g.tap('Repeat a passage'); await g.until(`${MARK}.length === 2`);
  check(await g.ev(`!document.body.innerText.includes('Transposition')`), 'a video has the passage and no pitch');
  await g.ev('t.tellVideo({ at: 50 })'); await here(0); await g.ev('t.tellVideo({ at: 60 })'); await here(1); await sleep(800); await g.ev('t.tellVideo({ at: 60.2 })');
  check(await g.until(`${SECONDS} === 50`, 1000), `and goes round (${await g.ev(`${OUT} + ' ' + ${SECONDS}`)})`);
  await g.ev('t.tellVideo({ closed: true })');
  check(await g.until(`!document.querySelector('.dir-reader-passage') && !document.body.innerText.includes('Transposition')`), 'the video closed by its own X: its card goes with it, and leaves no controls that do nothing');
  await g.ev(`t.setShow('list')`); await g.until(HAS('Play Largo')); await g.tap('Play Largo'); await g.until(HAS('Pause Largo'));
  check(await g.ev(`!${HAS('Repeat the')}`), 'another recording starts with none');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
  const s = await open('video', 320, 568, true); await s.until(HAS('Play Largo')); await s.tap('Play Largo'); await s.until(HAS('Pause Largo')); await s.tap('Speed, pitch'); await s.until(`document.querySelector('.dir-reader-passage')`);
  const out = await s.ev(`[...document.querySelectorAll('[data-tool=sounds] *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || e.matches('button') && Math.min(r.width, r.height) < 43.5); }).map(e => e.getAttribute('aria-label') ?? e.textContent).join()`);
  check(!out, `320 wide: all of the card on the screen, every button 44 px ${out}`); await s.ev(`document.querySelector('.dir-reader-passage').scrollIntoView()`); await s.shot('passage-320'); await s.done();
};
const edits = async () => {
  const g = await open('');
  await g.until(HAS('Edit recordings'));
  check(await g.ev(`${HAS('Save a copy: Take')} && !${HAS('Rename')} && !document.querySelector('.dir-reader-sounds-tick')`), 'a take has Share on its row, and nothing is ticked yet');
  await g.tap('Edit recordings'); const [rows, drops] = await g.ev(`[document.querySelectorAll('.dir-reader-sounds > ul > li').length, [...document.querySelectorAll('.dir-reader-sounds > ul > li button')].filter(b => b.textContent === 'Delete').length]`);
  check(rows > 1 && rows === drops && await g.ev(`!${HAS('More for')}`), `Edit opens Rename and Delete under every row (${drops} of ${rows})`); await g.shot('list-edit');
  await g.tap('Done editing'); check(await g.ev(`!${HAS('Rename')} && ${HAS('More for')}`), 'and Done puts them away');
  await g.tap('Edit recordings'); await g.ev(`t.setShow('tune')`); await sleep(400); await g.ev(`t.setShow('list')`); await g.until(HAS('Edit recordings'));
  check(await g.ev(`!${HAS('Rename')}`), 'the speed card in between ends it too, or Delete would stand open under every row');
  await g.until(HAS('Play Take'));
  await g.tap('Play Take');
  check(await g.until(`document.querySelector('.dir-reader-time > span:last-child')?.textContent === '00:05'`) && await g.ev(SECONDS) < 2, 'a take plays from where its music starts: 5 seconds of an 8 second file');
  check(await g.ev(`document.querySelectorAll('.dir-reader-sounds-tick').length === 1 && !!document.querySelector('li[data-now] .dir-reader-sounds-tick')`), 'the one that is loaded has the tick');
  await g.tap('More for Take');
  await renamed(g, 'My best one');
  check(await g.until(HAS('Pause My best one')) || await g.until(HAS('Play My best one')), 'a take is renamed');
  await g.tap('More for My best one');
  // A double tap: the real Delete comes up under the finger, and its second tap must not be an answer.
  const [dx, dy] = await g.at('Delete'), twice = async () => { await g.mouse('mousePressed', dx, dy); await g.mouse('mouseReleased', dx, dy); await sleep(80); };
  await twice(); const under = await g.ev(`document.elementFromPoint(${dx}, ${dy})?.closest('button')?.type`);
  await twice(); await sleep(200);
  check(under === 'submit' && await g.ev(`!!document.querySelector('.dir-reader-sounds-ask')`) && await g.ev(`t.listTakes('fixture').then(l => l.length)`) === 1, `a double tap on Delete deletes nothing (under the finger after one: ${under})`);
  await g.tap('Cancel'); await g.tap('Delete');
  check(/only on this device/.test(await g.ev(ASKED)), 'delete asks first, in the row, and says nothing brings a take back');
  await g.shot('list-delete');
  check(await g.ev(`document.activeElement.textContent === 'Cancel'`), 'and the keys are on Cancel, so Escape shuts the question and not the part');
  await g.tap('Cancel'); check(await g.ev(`!document.querySelector('.dir-reader-sounds-ask') && ${HAS('Rename')} && ${HAS('More for My best one')}`), 'Cancel keeps it, and the row has its buttons back');
  await g.tap('Delete'); await yes(g);
  check(await g.until(`!${HAS('More for My best one')} && !document.querySelector('.dir-reader-time')`) && await g.ev(`t.listTakes('fixture').then(l => l.length)`) === 0, 'Yes deletes it, and it stops');
  await g.tap('More for Largo');
  await renamed(g, '  Largo   again ');
  check(await g.until(HAS('Play Largo again')), 'a recording is renamed');
  await g.tap('More for Largo again'); await g.tap('Rename'); await typed(g, 'not this'); await g.key('Escape'); await sleep(200);
  check(await g.ev(HAS('Play Largo again')), 'Escape leaves the name as it was');
  await g.tap('Rename'); await typed(g, 'Largo once more'); await g.tap('Edit recordings');
  check(await g.until(HAS('Play Largo once more')), 'a name typed and left by Edit is kept');
  await g.tap('Done editing'); await g.tap('Rename'); // its row is open still
   await typed(g, 'Largo, closed on'); await g.tap('Close Recordings'); await sleep(400);
  await g.ev(`t.setShow('list')`);
  check(await g.until(HAS('Play Largo, closed on')), 'and so is one left by Close');
  await g.tap('More for Largo, closed on'); await renamed(g, 'Largo again');
  // A delete that the Hub answers late takes no box from under the typing on another row.
  await g.ev(`t.fxHub.wait = 900`); await g.tap('More for A recording'); await g.tap('Delete'); await yes(g);
  await g.tap('More for Largo again'); await g.tap('Rename'); await typed(g, 'half a na');
  check(await g.until(`!${HAS('More for A recording')}`) && await g.ev(`document.querySelector('.dir-reader-sounds-ask textarea')?.value`) === 'half a na', 'a late delete leaves the name box on another row');
  await g.key('Escape'); await g.ev(`t.fxHub.wait = 0`);
  await g.tap('On your other pieces');
  check(await g.until(`document.querySelector('details[open]')?.innerText.includes('Danzón No. 2')`), 'the other pieces\' recordings are there, each with its piece');
  await g.tap('More for Danzón'); await g.tap('Delete');
  check(/all your devices/.test(await g.ev(ASKED)), 'deleting one says it goes from all the devices');
  await yes(g); check(await g.until(`!document.querySelector('details')`), 'and can be deleted from here');
  // Two good files and one that is not sound, picked together.
  await g.ev(`(() => { const d = new DataTransfer(); d.items.add(new File([t.tone(3)], '01_Allegro.wav')); d.items.add(new File(['this is only some text'], 'notes.mp3')); d.items.add(new File([t.tone(3)], '02 Scherzo.wav')); const i = document.querySelector('input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check(await g.until(`${HAS('Play 01 Allegro')} && ${HAS('Play 02 Scherzo')}`) && /notes\.mp3: That file is not an MP3/.test(await g.ev(`document.querySelector('[role=alert]')?.textContent ?? ''`)), 'several added at once: the two good ones are in, and the bad one is said by name');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
};
const keys = async () => {
  const g = await open('video&show=', 1194, 834);
  await g.tap('Recordings');
  check(await g.until(`document.activeElement?.matches('[data-tool=sounds] > *')`), 'the card opens with the keys on itself, not on a button');
  await g.tap('More for Largo');
  check(await g.until(`document.activeElement?.matches('[data-tool=sounds] > *')`), 'a press inside gives them back to it');
  await g.key('Escape');
  check(await g.ev(`t.listTakes && !document.querySelector('[data-tool=sounds]:not([data-closing])')`) && await g.ev(`document.activeElement !== document.body`), 'Escape shuts it, and the keys are on the reader or its button');
  await g.tap('Recordings'); await g.tap('Play Watch the bowings');
  check(await g.until(`document.querySelector('.dir-reader-bar [aria-label=Pause]') && document.querySelector('.dir-reader-time > span:last-child').textContent === '03:20'`) && await g.ev(`!${HAS('Speed, pitch')} && ${HAS('Repeat a passage')}`), 'a video drives the same bar, with no pitch offered');
  await g.ev('t.tellVideo({ closed: true })');
  check(await g.until(`!document.querySelector('.dir-reader-time')`) && await g.ev('!t.closed'), 'the video\'s own close button takes the bar\'s timeline away');
  await g.tap('Play Watch the bowings'); await g.until(HAS('Pause Watch'));
  await g.tap('Play Largo');
  check(await g.until(HAS('Pause Largo')) && await g.ev('t.closed'), 'one sound at a time: a recording shuts the video');
  await g.tap('Speed, pitch');
  check(await g.until(`document.querySelector('[data-tool=sounds]')?.getAttribute('aria-label') !== '' && document.body.innerText.includes('Transposition')`), 'speed and pitch opens over the list');
  await g.tap('Rate: less'); await g.tap('Rate: less');
  check(await g.until(`document.querySelector('.dir-reader-pitch output').textContent === '0.90x'`), 'and slows it');
  await g.tap('Semitones: more'); await sleep(1500);
  const a = await g.ev(SECONDS); await sleep(2200);
  check(await g.ev(SECONDS) > a && await g.ev(`!document.querySelector('[role=alert]')`), 'a half step up, it plays on');
  await g.shot('speed-1194');
  // By keyboard alone, a button that goes with what it did leaves the keys in the card: on the page, Escape would shut the part.
  await g.ev(`document.querySelector('[data-tool=sounds] .dir-reader-pill').click()`); await sleep(100); await g.tap('Recordings');
  const press = async name => { await g.until(HAS(name)); await g.ev(`[...document.querySelectorAll('[data-tool=sounds]:not([data-closing]) button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)})).focus()`); await g.key('Enter'); await sleep(250); };
  const inCard = `!!document.activeElement.closest('[data-tool=sounds]')`;
  await press('More for Largo'); await press('Rename');
  check(await g.ev(`document.activeElement.matches('.dir-reader-sounds-ask textarea')`), 'by keyboard, Rename puts the keys in the name box');
  await g.key('Escape'); check(await g.ev(`!document.querySelector('.dir-reader-sounds-ask') && ${inCard}`), 'Escape shuts the box and leaves the card');
  await press('Rename'); await g.send('Input.insertText', { text: 'Largo, faster' }); await g.key('Enter'); await sleep(250);
  check(await g.ev(inCard) && await g.until(`document.querySelector('.dir-reader-bar').getAttribute('aria-label') === 'Player: Largo, faster' && navigator.mediaSession.metadata.title === 'Largo, faster'`), 'renamed by keyboard: the keys are in the card, and the bar and the lock screen have the new name');
  await press('Play A recording'); check(await g.ev(inCard) && await g.until(HAS('Pause A recording')), 'Play by keyboard keeps the keys in the card');
  await press('More for A recording'); await press('Delete'); await sleep(550); await g.ev(`document.querySelector('.dir-reader-sounds-ask [type=submit]').focus()`); await g.key('Enter'); await sleep(250);
  check(await g.ev(inCard) && await g.until(`!document.querySelector('.dir-reader-time')`), 'and so does Delete, which stops what it deleted');
  await g.tap('Play Largo'); await g.until(HAS('Pause Largo'));
  // By keyboard alone: arrows on the timeline move it at once.
  await g.ev(`document.querySelector('.dir-reader-time input').focus()`);
  const b = await g.ev(SECONDS); for (let i = 0; i < 10; i++) await g.key('ArrowRight');
  check(await g.ev(SECONDS) >= b + 9 && await g.ev(`document.activeElement.type === 'range'`), 'the arrow keys move the timeline, and it keeps the keys');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
};
/** Shared with the orchestra (#reader-share): the office chooses the parts, and a player finds it with their own. */
const shares = async () => {
  const LIST = `document.querySelector('[data-tool=sounds]').innerText`, GO = `document.querySelector('.dir-reader-share-go').textContent`, ALL = 'All parts, and any posted later';
  const g = await open('office&video', 834, 1194), tick = async (name, sub = false) => {
    const at = await g.ev(`(() => { const e = [...document.querySelectorAll('.dir-reader-share .tick-row')].find(l => l.textContent === ${JSON.stringify(name)} && l.classList.contains('dir-reader-share-part') === ${sub}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + 80, r.y + r.height / 2]; })()`);
    if (!at) { check(false, `there is a row ${name}`); return; }
    await g.mouse('mousePressed', ...at); await g.mouse('mouseReleased', ...at); await sleep(60);
  };
  await g.until(HAS('More for Largo')); await g.tap('More for Take');
  check(!await g.ev(HAS('Share with the orchestra')), 'a take is not offered to the orchestra');
  await g.tap('More for Largo'); await g.tap('Share with the orchestra');
  check(await g.until(`document.querySelectorAll('.dir-reader-share .tick').length > 8`), 'the card lists the parts posted for the piece');
  check(await g.ev(`[...document.querySelectorAll('.dir-reader-share .tick')].every(t => !t.checked) && ${GO} === 'Choose the parts' && document.querySelector('.dir-reader-share-go').ariaDisabled === 'true'`), 'nothing is chosen for them, and nothing goes');
  await g.tap('Choose the parts');
  check(await g.ev(`!!document.querySelector('.dir-reader-share')`), '...and pressing it anyway does nothing');
  check(await g.ev(`!${HAS('Edit recordings')} && !${HAS('Done editing')}`), 'the card has no Done of its own there: it would share nothing');
  await tick('Violins I', true); await tick('Harp', true);
  check(await g.ev(`${GO} === 'Share with 2 parts' && [...document.querySelectorAll('.dir-reader-share .tick-row')].find(l => l.textContent === 'All strings').firstChild.indeterminate`), 'two single parts: the button counts them, and their section is part ticked');
  await g.shot('share-834x1194');
  await tick('All woodwinds'); check(await g.ev(GO) === 'Share with 5 parts', 'a whole section at one tap');
  await tick(ALL); check(/^Share with all \d+ parts$/.test(await g.ev(GO)), 'all of them at one tap');
  await tick(ALL); await tick('Violins I', true); await tick('Harp', true);
  await g.ev(`t.fxHub.refuse = 'The parts of this piece have changed.'`); await g.tap('Share with 2 parts');
  check(await g.until(`(() => { const n = document.querySelector('.dir-reader-share') && document.querySelector('.dir-reader-sounds-note'), b = document.querySelector('.dir-reader-sounds')?.getBoundingClientRect(), r = n?.getBoundingClientRect(); return r && r.top >= b.top - 1 && r.bottom <= b.bottom && n.textContent.includes('have changed'); })()`) && await g.ev(`${GO} === 'Share with 2 parts'`), 'refused: the card stays as it was, and the Hub\'s words are in sight');
  // While it saves, neither Escape nor Back leaves the card: the answer would land on another.
  await g.ev(`t.fxHub.refuse = ''; t.fxHub.wait = 1200`); await g.tap('Share with 2 parts'); await g.key('Escape'); await g.tap('Back'); await sleep(100);
  check(await g.ev(`!!document.querySelector('.dir-reader-share')`), 'while it saves, Escape and Back wait for the answer');
  check(await g.until(`!document.querySelector('.dir-reader-share') && ${LIST}.includes('Shared with Harp, Violins I')`), 'the row then says who has it');
  check(!await g.ev(`/Shared with/.test([...document.querySelectorAll('.dir-reader-sounds li')].filter(l => !l.innerText.includes('Largo')).map(l => l.innerText).join())`), 'and no other row does');
  await g.tap('More for Largo'); await g.tap('Delete');
  check(/shared with the orchestra, and the players will lose it too/.test(await g.ev(ASKED)), 'deleting it says the players lose it too');
  await g.tap('Cancel');
  await g.tap('Change who has it'); await g.until(`${GO} === 'Share with 2 parts'`);
  check(await g.ev(`[...document.querySelectorAll('.dir-reader-share-part')].filter(l => l.firstChild.checked).map(l => l.textContent).join()`) === 'Harp,Violins I', 'the same card opens on what is chosen now');
  await g.key('Escape');
  check(await g.until(`!document.querySelector('.dir-reader-share') && !!document.querySelector('[data-tool=sounds]')`) && await g.ev(`${LIST}.includes('Shared with Harp, Violins I') && !!document.activeElement.closest('[data-tool=sounds]')`), 'Escape goes back to the list and changes nothing, and the keys stay in the card');
  await g.tap('Change who has it'); await g.tap('Stop sharing');
  check(await g.until(`!document.querySelector('.dir-reader-share') && !${LIST}.includes('Shared with')`), 'stopped: the row says nothing');
  await g.tap('More for Watch'); await g.tap('Share with the orchestra'); await g.until(`document.querySelector('.dir-reader-share .tick')`); 
  // Every part ticked by hand is those parts, and not the ones posted later.
  for (const name of ['Score (the conductor)', 'All woodwinds', 'All strings']) await tick(name);
  check(/^Share with \d+ parts$/.test(await g.ev(GO)) && await g.ev(`document.querySelector('.dir-reader-share .tick').indeterminate`), 'every part by hand is not All parts');
  await tick(ALL); await g.tap('Share with all');
  check(await g.until(`${LIST}.includes('YouTube. Shared with all parts')`), 'a video is shared the same way');
  check(!g.errors.length, `no errors ${g.errors}`);
  await g.done();
  const p = await open('shared&video');
  check(await p.until(`${HAS('Play The tempo we will take, From the orchestra')} && ${HAS('Play A performance to hear, From the orchestra. YouTube')}`), 'a player finds what is shared with their part, marked From the orchestra');
  check(await p.ev(`!${HAS('More for The tempo')} && !${HAS('More for A performance')} && ${HAS('More for Largo')}`), 'with nothing to rename, delete or pass on, as their own have');
  await p.tap('More for Largo'); check(!await p.ev(HAS('Share with the orchestra')), 'and nothing of their own to share');
  await p.tap('Play The tempo');
  check(await p.until(HAS('Pause The tempo')) && await p.until(`document.querySelector('.dir-reader-time > span:last-child').textContent === '00:20'`) && await p.ev(HAS('Speed, pitch')), 'it plays in the same bar, with speed and pitch');
  await p.tap('Play A performance'); check(await p.until(HAS('Pause A performance')) && await p.ev(`!${HAS('Speed, pitch')}`), 'and a video in the video\'s window');
  await p.shot('shared-834x1194');
  await p.ev(`t.fxHub.wait = 1500; t.setPiece('part/2')`); await sleep(400);
  check(!await p.ev(`${LIST}.includes('From the orchestra')`), 'on another piece it is not there, not even while the Hub is asked');
  check(await p.until(HAS('Play For the other piece')) && !await p.ev(HAS('Play The tempo')), 'and then what is shared for that one is');
  await p.ev(`t.fxHub.wait = 0; t.fxHub.dead = true; t.setPiece('part/1')`);
  check(await p.until(HAS('Look again')) && await p.ev(`${LIST}.includes('could not be checked just now')`), 'no answer from the Hub is said, never "nothing here"');
  await p.ev(`t.fxHub.dead = false; t.fxHub.wait = 500`); await p.tap('Look again');
  check(await p.until(HAS('Looking…')), 'asking again is said');
  check(await p.until(HAS('Play The tempo')) && !await p.ev(HAS('Look again')), 'and can be asked again');
  // The device's own store: a copy the Hub no longer names is gone from it, whatever page Recordings was opened on.
  const left = await p.ev(`(async () => {
    const at = id => 'members/recordings/shared/' + id, rec = (id, piece) => ({ id, piece, kind: 'file', name: id, size: 3, type: 'audio/wav', at: 1 }), out = [];
    const put = r => t.store.putPart('u', { path: at(r.id), label: JSON.stringify(r), pieceTitle: '', bytes: new Uint8Array(3) }), ids = async u => (await t.store.listParts(u, at(''))).map(k => k.path.slice(-1)).sort().join('');
    for (const r of [rec('A', 'part/1'), rec('B', 'part/2')]) await put(r);
    await t.store.putPart('v', { path: at('A'), label: JSON.stringify(rec('A', 'part/1')), pieceTitle: '', bytes: new Uint8Array(3) });
    const open = async (piece, ask) => { await t.sharedOnDevice('u', piece, true, ask); await new Promise(r => setTimeout(r, 200)); out.push(await ids('u')); };
    await open('', async () => { throw new Error('offline'); });
    await open('', async p => (p === 'part/1' ? [rec('A', p)] : []));
    await open('part/2', async () => []);
    out.push(!(await t.store.getPart('u', at('A'))) && await ids('v'));
    await t.store.clearParts();
    return out.join();
  })()`);
  check(left === 'AB,A,,A', `a kept copy stays while the Hub cannot be reached, goes with its bytes when it is not named, and only on that account (${left})`);
  check(!p.errors.length, `no errors ${p.errors}`);
  await p.done();
  for (const [w, h, more = ''] of [[320, 568], [375, 812], [812, 375], [1194, 834], [375, 812, '&theme=dark']]) {
    const s = await open(`office${more}`, w, h, true);
    await s.until(HAS('More for Largo')); await s.tap('More for Largo'); await s.tap('Share with the orchestra'); await s.until(`document.querySelector('.dir-reader-share .tick')`); await sleep(100);
    const out = await s.ev(`[...document.querySelectorAll('[data-tool=sounds] *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map(e => e.className || e.tagName).slice(0, 4).join()`);
    const small = await s.ev(`[...document.querySelectorAll('.dir-reader-share button, .dir-reader-share .tick-row')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent).join()`);
    const reach = await s.ev(`(() => { const b = document.querySelector('.dir-reader-share-go').getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.dir-reader-share-go') !== null; })()`);
    check(!out && !small && reach, `share card, ${w} by ${h}${more}: on the screen, 44 px, its button always in reach ${out} ${small} ${reach}`);
    await s.shot(`share-${w}x${h}${more ? '-dark' : ''}`);
    await s.ev(`t.fxHub.refuse = 'The parts of this piece have changed.'; document.querySelectorAll('.dir-reader-share .tick')[1].click()`); await sleep(100);
    const down = await s.ev(`(() => { const b = document.querySelector('.dir-reader-sounds'); b.scrollTop = b.scrollHeight; return b.scrollTop; })()`);
    await s.ev(`document.querySelector('.dir-reader-share-go').click()`);
    check(down > 0 && await s.until(`(() => { const n = document.querySelector('.dir-reader-sounds-note')?.getBoundingClientRect(), b = document.querySelector('.dir-reader-sounds').getBoundingClientRect(); return n && n.top >= b.top - 1 && n.bottom <= b.bottom + 1; })()`), `share card, ${w} by ${h}${more}: a refusal is in sight from the end of the list (${down})`);
    await s.done();
  }
};
const looks = async () => {
  for (const [w, h, touch, more = ''] of [[834, 1194], [1194, 834], [744, 1133], [375, 812, true], [320, 568, true], [834, 1194, false, '&theme=dark']]) {
    const g = await open(`video${more}`, w, h, touch);
    await g.until(HAS('Play Largo')); await g.tap('Play Largo'); await g.until(HAS('Pause Largo')); await g.tap('More for Take');
    const out = await g.ev(`[...document.querySelectorAll('[data-tool=sounds] *, .dir-reader-bar *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && !e.matches('input[type=file]') && (r.right > innerWidth + 1 || r.left < -1); }).map(e => e.className || e.tagName).slice(0, 4).join()`);
    const small = await g.ev(`[...document.querySelectorAll('[data-tool=sounds] button, .dir-reader-bar button')].filter(b => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map(b => b.getAttribute('aria-label') ?? b.textContent).join()`);
    const under = await g.ev(`document.querySelector('[data-tool=sounds] > *').getBoundingClientRect().bottom <= document.querySelector('.dir-part-reader-foot').getBoundingClientRect().top + 1`);
    check(!out && !small && under, `${w} by ${h}${more}: all of it on the screen, every button 44 px, the card above the foot ${out} ${small}`);
    await g.shot(`list-${w}x${h}${more ? '-dark' : ''}`);
    await g.done();
  }
  const n = await open('video&notnow');
  await n.until(HAS('Play Watch')); await n.tap('Play Watch');
  check(await n.until(`!document.querySelector('.dir-reader-time') && !document.querySelector('[role=alert]')`), 'not now to YouTube: no bar, and nothing said');
  await n.done();
  const g = await open('piece=&locked');
  await g.until(`document.querySelector('.dir-reader-sounds details')`);
  check(await g.ev(`document.body.innerText.includes('no music on it') && !${HAS('Add recordings')}`), 'a TACET page in a read-only reader: no list of its own, nothing to add, the others still reached');
  await g.tap('On your other pieces'); await g.tap('More for Largo');
  check(await g.ev(`!${HAS('Rename')} && ${HAS('Delete')}`), 'read-only: a recording can be deleted, not renamed');
  await g.done();
};

/** A video found with the reader's own Find on YouTube, shared from the office's reader, and the question a player is asked first.
 *  YouTube is blocked in both pages: the fixtures answer the search, and nothing is sent to it. */
/** A take ends with a video open on a tall phone (#reader-rec-screen): its card is in the middle, and the window is not over it. */
const took = async () => {
  for (const [w, h] of [[430, 932], [834, 1194]]) {
    const g = await open('', 1194, 834, false, 'director', HAS('Music Library')); // the office's door to a part is on the wide screen
    await standIn(g);
    await g.ev(`(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'hub.youtubeAgreed' ? 'staff:undefined' : get.call(this, k); }; })()`);
    await g.tap('Music Library'); await g.until(`document.querySelector('.dir-library-shelf')`);
    await g.ev(`document.querySelectorAll('.dir-library-shelf').forEach(d => { d.open = true; })`); await g.tap('Open The Blue Danube: Flute 1');
    await g.until(HAS('Recordings of this piece'), 30_000); await g.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(600); while (await g.ev(HAS('Got it'))) await g.tap('Got it');
    await g.tap('Recordings of this piece'); await g.until(HAS('Find on YouTube')); await g.tap('Find on YouTube'); await g.until(`document.querySelector('.dir-reader-tube-sheet input')`);
    await g.ev(`document.querySelector('.dir-reader-tube-sheet input').focus()`); await g.key('Enter'); await g.until(HAS('Play A sample video')); await g.tap('Play A sample video');
    const SEEN = `(() => { const b = document.querySelector('.dir-reader-tube-box'); return !!b && !b.hasAttribute('data-out') && b.getBoundingClientRect().height > 0; })()`;
    check(await g.until(SEEN), `${w} by ${h}: a video is on the screen`);
    await g.ev(`document.querySelector('.dir-part-reader [aria-label="Record"]').click()`); await g.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); await g.ev(`document.querySelector('.dir-reader-rec-go').click()`);
    await sleep(4500); await g.ev(`document.querySelector('[aria-label="Stop recording"]').click()`); await g.until(`document.querySelector('.dir-reader-rec[data-phase="took"]')`); await sleep(700);
    const over = await g.ev(`(() => { const t = document.querySelector('.dir-reader-tube-box'), c = document.querySelector('[data-tool=takes] > .dir-part-reader-changes').getBoundingClientRect(), b = t.getBoundingClientRect(); return ${SEEN} && getComputedStyle(t).visibility !== 'hidden' ? Math.round(Math.min(b.right, c.right) - Math.max(b.left, c.left)) > 0 && Math.round(Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top)) : 0; })()`);
    await g.shot(`took-video-${w}x${h}`);
    check(!(over > 0), `${w} by ${h}: and is not over the take that has just ended (${over} px)`);
    check(!g.errors.length, `no errors ${g.errors}`); await g.done();
  }
};
const tube = async () => {
  const asks = [], held = []; subs.push(e => { if (e.method === 'Fetch.requestPaused') held.push(() => raw('Fetch.continueRequest', { requestId: e.params.requestId }, e.sessionId)); });
  /** YouTube's window is slow to come: its file is held until it is let go. */
  const hold = g => g.send('Fetch.enable', { patterns: [{ urlPattern: '*/member/ReaderYouTube.tsx*' }] }), letGo = async g => { await g.send('Fetch.disable'); held.length = 0; };
  subs.push(e => { if (e.method === 'Network.requestWillBeSent' && /\/\/[^/]*(youtube|ytimg|googlevideo|ggpht)[^/]*\.com\//.test(e.params.request.url)) asks.push(e.params.request.url); });
  const LIST = `document.querySelector('[data-tool=sounds]')?.innerText ?? ''`, block = g => g.send('Network.enable').then(() => g.send('Network.setBlockedURLs', { urls: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*', '*://*.ytimg.com/*', '*://*.googlevideo.com/*'] }));
  const reads = async (g, book = false) => {
    if (!await g.until(HAS('Recordings of this piece'), 30_000)) check(false, 'the reader opens');
    while (await g.ev(HAS('Got it'))) await g.tap('Got it');
    if (book) await pastFront(g);
    await g.ev(`(() => { window.tall = []; window.tallId = setInterval(() => { const b = document.querySelector('.dir-reader-sounds'); if (b?.querySelector('li') && tall.at(-1) !== b.offsetHeight) tall.push(b.offsetHeight); }, 8); })()`);
    await g.tap('Recordings of this piece'); await g.until(HAS('Add recordings'));
  };
  const g = await open('', 1194, 834, false, 'director', HAS('Music Library')); await block(g);
  // The person has said yes to YouTube on this device before: no one agrees to anything here. (The fixtures' person has no id.)
  await g.ev(`(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'hub.youtubeAgreed' ? 'staff:undefined' : get.call(this, k); }; })()`);
  await g.tap('Music Library'); await g.until(`document.querySelector('.dir-library-shelf')`);
  await g.ev(`document.querySelectorAll('.dir-library-shelf').forEach(d => { d.open = true; })`); await g.tap('Open The Blue Danube: Flute 1');
  await hold(g); await reads(g);
  await g.until(HAS('Find on YouTube')); await g.tap('Find on YouTube'); await sleep(300); check(held.length > 0, 'its window is still on its way'); await g.tap('Close Recordings'); await letGo(g); await sleep(1500);
  check(!await g.ev(`!!document.querySelector('.dir-reader-tube-sheet')`), 'Find, then the list shut before it came: no search comes up over what they went on to');
  await g.tap('Recordings of this piece'); await g.until(HAS('Find on YouTube')); await g.shot('tube-list-1194x834');
  // Caught at its start, held there, then let go (#reader-search-slide).
  await g.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await sleep(400); // the card grows again at that
  await g.tap('Find on YouTube'); await g.until(`document.querySelector('.dir-reader-tube-sheet[data-kind=search]')`);
  const slide = await g.ev(`(() => { const s = document.querySelector('.dir-reader-tube-sheet'), [a] = s.getAnimations(); if (!a) return []; a.pause(); a.currentTime = 0; const low = s.getBoundingClientRect().top; a.finish(); return [low, innerHeight, s.getBoundingClientRect().top, a.effect.getTiming().duration]; })()`);
  check(slide[0] >= slide[1] && slide[2] < 40 && slide[3] === 330, `the search slides up from under the screen in a third of a second (${slide})`);
  check(await g.ev(`(() => { for (let e = document.querySelector('.dir-reader-tube-sheet').parentElement; e; e = e.parentElement) if (e.scrollTop) return false; return true; })()`), 'and nothing was scrolled to follow the keys');
  await g.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  check(await g.ev(`getComputedStyle(document.querySelector('.dir-reader-tube-sheet')).animationName`) === 'none', 'with less motion asked for it is there at once');
  await g.ev(`document.querySelector('.dir-reader-tube-sheet input').focus()`); await g.key('Enter'); await g.until(HAS('Add A sample video'));
  const hub = what => g.ev(`import('/src/director/member/audioStore.ts').then(a => { ${what} })`), strip = `document.querySelector('.dir-reader-tube-strip')?.innerText ?? ''`;
  const finds = async () => { if (!await g.ev(`!!document.querySelector('[data-tool=sounds]')`)) await g.tap('Recordings of this piece'); await g.until(HAS('Find on YouTube')); await g.tap('Find on YouTube'); await g.ev(`document.querySelector('.dir-reader-tube-sheet input').focus()`); await g.key('Enter'); await g.until(`document.querySelectorAll('.dir-reader-tube-sheet li').length === 3`); };
  await g.tap('Add A sample video');
  check(await g.until(HAS('A sample video that plays is with this piece')) && await g.ev(`!document.querySelector('iframe') && document.querySelectorAll('.dir-reader-tube-sheet input').length === 1`), 'the plus adds a video with no name asked, and plays nothing: a tick takes its place');
  await g.shot('tube-plus-1194x834');
  await g.tap('Undo: take A sample'); check(await g.until(HAS('Add A sample video')), 'and its Undo takes it off again');
  await g.tap('Play A sample video that plays and add');
  check(await g.until(`(${strip}).includes('Added to this piece')`) && await g.ev(`!document.querySelector('.dir-reader-tube-sheet') && !!document.querySelector('iframe').src`), 'a tap on a video plays it and adds it, in one tap');
  check(await g.until(`document.querySelector('.dir-reader-time input')?.getAttribute('aria-label') === 'Place in A sample video that plays' && ${HAS('Repeat a passage')}`), 'and the bar in the foot is its own: the timeline, play, repeat (#reader-found-video)');
  await g.shot('tube-added-1194x834');
  await finds(); check(await g.ev(HAS('A sample video that plays is with this piece')), 'a video the piece has shows its tick');
  await g.tap('Play A sample video that plays, already'); await sleep(400);
  check(await g.ev(`!/piece/.test(${strip})`) && await g.ev(`import('/src/director/member/audioStore.ts').then(a => a.addVideo({ piece: 'part/fx-blue-danube', title: 'x', video: 'M7lc1UVf-VE' })).then(r => r.had === true)`), 'tapped again it only plays, and is never there twice');
  await finds(); await hub('a.fxHub.dead = true;'); await g.tap('Play A video YouTube will not');
  check(await g.until(`(${strip}).includes('Not added')`) && await g.ev(`document.querySelector('iframe').src.includes('youtube-nocookie')`), 'when adding fails it plays all the same, and says it was not added');
  await g.shot('tube-failed-1194x834');
  await hub('a.fxHub.dead = false;'); await g.ev(`[...document.querySelectorAll('.dir-reader-tube-word')].find(b => b.textContent === 'Try again').focus()`); await g.key('Enter'); check(await g.until(`(${strip}).includes('Added to this piece')`) && /dir-part-reader/.test(await g.ev(FOCUS)), 'Try again, by the keys, adds it, and the reader has the keys after');
  await g.tap('Undo: take it off'); check(await g.until(`(${strip}).includes('Taken off this piece')`) && await g.ev(`!!document.querySelector('iframe')`) && /dir-part-reader/.test(await g.ev(FOCUS)), 'Undo takes it off, the video stays, and the reader has the keys');
  if (!await g.ev(`!!document.querySelector('[data-tool=sounds]')`)) await g.tap('Recordings of this piece');
  check(await g.until(HAS('More for A sample video that plays')) && !await g.ev(HAS('More for A video YouTube')), 'the list has the one that was kept, under the title YouTube gives it');
  await finds(); await g.tap('Play A sample video that plays, already'); await sleep(400); if (!await g.ev(`!!document.querySelector('[data-tool=sounds]')`)) await g.tap('Recordings of this piece');
  check(await g.until(`document.querySelector('[data-tool=sounds] li[data-now]')?.innerText.includes('A sample video that plays')`), 'its row in the list is the one that is loaded');
  // Made a line, and its row given another name: the line has it too, and the title back with that cleared (#reader-tube-line).
  await g.until(`!document.querySelector('.dir-reader-tube-word')`, 15_000); await g.tap('Minimize to a line'); await sleep(400); if (!await g.ev(`!!document.querySelector('[data-tool=sounds]')`)) await g.tap('Recordings of this piece');
  await g.tap('More for A sample'); await renamed(g, 'My own name'); const mine = await g.until(`(${strip}).includes('My own name')`);
  await g.tap('More for My own name'); await renamed(g, ''); check(mine && await g.until(`(${strip}).includes('A sample video that plays')`), 'renamed in the list, the line has its name, and the title back once that is cleared');
  // Closed while it is still being added, and the Hub does not answer: the list says so.
  await finds(); await hub('a.fxHub.wait = 1500; a.fxHub.dead = true;'); await g.tap('Play One that hides its views and'); await sleep(600); await g.tap('Close the video'); check(await g.ev(`!document.querySelector('.dir-reader-tube-box')`), 'Close shuts the window');
  if (!await g.ev(`!!document.querySelector('[data-tool=sounds]')`)) await g.tap('Recordings of this piece');
  check(await g.until(`(${LIST}).includes('“One that hides its views” was not added to “')`), 'closed before it was added, and it was not: the list says so');
  await g.shot('tube-missed-1194x834'); await hub('a.fxHub.wait = 0; a.fxHub.dead = false;');
  await g.tap('More for A sample'); await renamed(g, 'The one we follow'); check(await g.until(HAS('More for The one we follow')), 'a name of one\'s own takes the title\'s place');
  await g.tap('More for The one we follow'); await renamed(g, ''); check(await g.until(HAS('More for A sample video that plays')), 'and with it cleared YouTube\'s title is back');
  await g.tap('More for A sample'); await renamed(g, 'The one we follow'); await g.until(HAS('More for The one we follow')); await g.tap('More for The one we follow'); await g.tap('Share with the orchestra'); await g.until(`document.querySelectorAll('.dir-reader-share .tick').length > 2`);
  await g.shot('tube-share-1194x834');
  check(await g.ev(`document.querySelector('.dir-reader-share').innerText.includes('with “The Blue Danube”.')`), 'the card names the piece, not the part it was opened from');
  await g.ev(`[...document.querySelectorAll('.dir-reader-share .tick-row')].find(l => l.textContent === 'Flute 1').firstChild.click()`); await g.tap('Share with 1 part');
  check(await g.until(`(${LIST}).includes('YouTube. Shared with Flute 1')`), 'and it is shared with a part from there');
  await g.shot('tube-row-1194x834');
  check(!g.errors.length, `no errors ${g.errors.slice(0, 2).join(' ')}`);
  check(asks.length > 0, 'its requests to YouTube are seen here, so none below means none');
  await g.done(); asks.length = 0;
  const m = await open('role=member', 834, 1194, false, 'director', HAS('Open all my music')); await block(m);
  await m.ev(`import('/src/director/member/audioStore.ts').then(a => a.fxShare(['fx-fledermaus', 'fx-blue-danube'].map((id, i) => ({ piece: 'part/' + id, id: 'V' + i, kind: 'youtube', name: '', video: 'M7lc1UVf-VE', size: 0, at: 1 })), []))`);
  await hold(m); await m.tap('Open all my music'); await reads(m, true);
  check(await m.until(`(${LIST}).includes('From the orchestra. YouTube')`), 'a player finds the shared video in their own reader');
  await m.until(HAS('Play YouTube video')); await sleep(300); await m.tap('Play YouTube video'); await sleep(300); check(held.length > 0 && !await m.ev(`!!document.querySelector('.dir-reader-tube-sheet')`), 'a video is tapped before the window is there'); await letGo(m);
  check(await m.until(`document.querySelector('.dir-reader-tube-sheet')`), 'and the tap is kept: it goes on once the window comes'); await m.tap('Not now'); await sleep(600);
  check(await m.ev(`(clearInterval(tallId), tall.length)`) === 1, `once the list shows its rows it keeps its height: nothing comes late and moves them from under a finger (${await m.ev('tall')})`);
  check(await m.until(HAS('Play YouTube video')) && !await m.ev(`localStorage.getItem('hub.youtubeTitles')`) && !asks.length, 'as a YouTube video with its date: nobody asks YouTube for its title before they agree');
  // The list is there before YouTube's own part of the code is: until then its row is pale.
  await m.until(`[...document.querySelectorAll('.dir-reader-sounds-go')].some(b => !b.disabled && b.getAttribute('aria-label')?.startsWith('Play YouTube video'))`); await m.tap('Play YouTube video');
  check(await m.until(`document.querySelector('.dir-reader-tube-sheet')?.innerText.includes('Before you use YouTube here')`) && !asks.length, 'and is asked before anything reaches YouTube, as for any other');
  await m.shot('tube-asked-834x1194');
  await m.tap('Not now');
  check(await m.until(`!document.querySelector('.dir-reader-tube-sheet')`) && !asks.length && !await m.ev(`!!document.querySelector('iframe')`), 'not now: nothing is loaded');
  await m.tap('Play YouTube video'); await m.until(`document.querySelector('.dir-reader-tube-sheet')`); await m.tap('I agree');
  check(await m.until(HAS('Play What YouTube calls M7lc1UVf-VE')), 'I agree: YouTube\'s own title takes its place');
  check(!m.errors.length, `no errors ${m.errors.slice(0, 2).join(' ')}`);
  await m.done();
  // A player's own tap at each size: the list gives way on a phone, the video is in sight, and the words and Undo fit in the strip.
  const sized = async (w, h) => {
    const s = await open('role=member', w, h, w < 800, 'director', HAS('Open all my music')), name = `${w} by ${h}`; await standIn(s);
    await s.ev(`(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'hub.youtubeAgreed' ? 'fx-p02' : get.call(this, k); }; })()`);
    await s.tap('Open all my music'); await reads(s, true); await s.until(HAS('Find on YouTube')); await s.tap('Find on YouTube');
    await s.until(`document.querySelector('.dir-reader-tube-sheet input')`); await s.ev(`document.querySelector('.dir-reader-tube-sheet input').focus()`); await s.key('Enter'); await s.until(HAS('Add One that'));
    await s.tap('Add One that'); await s.until(HAS('Undo: take One that')); await s.shot(`tube-sheet-${w}x${h}`);
    await s.tap('Play A sample video that plays and add');
    check(await s.until(HAS('Undo: take it off')), `${name}: one tap plays and adds`); await s.shot(`tube-tap-${w}x${h}`);
    const fit = await s.ev(`(() => { const b = document.querySelector('.dir-reader-tube-box'), r = b.getBoundingClientRect(), t = document.querySelector('.dir-reader-tube-grip > span'), g = t.parentElement.getBoundingClientRect(), q = t.getBoundingClientRect(); return { seen: !b.hasAttribute('data-out') && r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, words: q.right <= g.right + 1 && q.height <= g.height, buttons: (on => on.length >= 3 && on.every(x => x.offsetWidth >= 44 && x.offsetHeight >= 44) && on.some(x => /^Undo/.test(x.getAttribute('aria-label'))) && on.at(-1).getAttribute('aria-label') === 'Close the video')([...document.querySelectorAll('.dir-reader-tube-strip button')].filter(x => x.offsetWidth)) }; })()`);
    check(fit.seen && fit.words && fit.buttons, `${name}: the video is in sight, and the words and Undo fit over it ${JSON.stringify(fit)}`);
    check(await s.until(`!${HAS('Undo: take it off')}`, 10_000) && await s.ev(`!document.querySelector('.dir-reader-tube-box').hasAttribute('data-out')`), `${name}: after a while the strip is as it was`);
    const go = await s.ev(`(() => { const a = document.querySelector('.dir-reader-tube-go'), r = a?.getBoundingClientRect(); return a && { link: a.matches('a[href^="https://www.youtube.com/watch?v=M7lc1UVf-VE"][target="_blank"]'), size: r.width >= 44 && r.height >= 44, top: a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)), words: (() => { const t = document.querySelector('.dir-reader-tube-grip > span'); return t.offsetHeight <= 44 && t.scrollWidth <= t.clientWidth + 1; })() }; })()`);
    check(go && Object.values(go).every(Boolean), `${name}: YouTube's mark is a link to this video, in reach, with the words beside it whole ${JSON.stringify(go)}`); await s.shot(`tube-rest-${w}x${h}`);
    if (w === 320) {
      await s.ev(`document.documentElement.dataset.mSize = 'largest'`); await sleep(600);
      const fits = `(() => { const t = document.querySelector('.dir-reader-tube-grip > span'); return t.offsetHeight <= 44 && t.scrollWidth <= t.clientWidth + 1; })()`;
      check(await s.ev(fits), `${name}, the largest words: what the strip always says fits it`);
      // The bars have gone by themselves by now: a tap on the page brings them back.
      await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 160, y: 440 }] }); await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(900);
      await s.tap('Recordings of this piece'); await s.until(HAS('Find on YouTube')); await sleep(400); await s.tap('Find on YouTube');
      await s.until(`document.querySelector('.dir-reader-tube-sheet input')`); await s.ev(`document.querySelector('.dir-reader-tube-sheet input').focus()`); await s.key('Enter'); await s.until(`document.querySelectorAll('.dir-reader-tube-video').length === 3`);
      await s.shot(`tube-sheet-largest-${w}x${h}`);
      check(await s.ev(`[...document.querySelectorAll('.dir-reader-tube-video')].every(v => v.lastElementChild.clientWidth > 130)`), `${name}, the largest words: a title has room for its words`);
      await s.ev(`import('/src/director/member/audioStore.ts').then(a => { a.fxHub.dead = true; })`); await s.tap('Play A video YouTube will not');
      check(await s.until(`document.querySelector('.dir-reader-tube-grip')?.innerText.includes('Not added')`) && await s.ev(fits), `${name}, the largest words: what went wrong fits beside Try again`);
      await s.shot(`tube-failed-largest-${w}x${h}`);
    }
    check(!s.errors.length, `${name}: no errors ${s.errors.slice(0, 2).join(' ')}`); await s.done();
  };
  for (const two of [[[320, 568], [375, 812]], [[812, 375], [744, 1133]], [[834, 1194], [1194, 834]]]) await Promise.all(two.map(([w, h]) => sized(w, h)));
};

/** The first page of All my music is the concert, with no piece on it (#concert-front): one page on. */
const pastFront = async g => {
  for (let n = 0; n < 20 && !await g.ev(`!!document.querySelector('[aria-label^="Page 2"][aria-current]')`); n++) { await g.key('ArrowRight'); await sleep(500); }
};

/** The reader itself (PartReader.tsx): its button, its foot, and what marking and concert mode do. */
const inReader = async (w, h) => {
  const g = await open('role=member', w, h, false, 'director', HAS('Open all my music')), name = `reader ${w} by ${h}`;
  await g.ev(`localStorage.setItem('hub.partReader.metro', '{"lead":true,"bars":1,"bpm":120}')`);
  await g.tap('Open all my music');
  if (!await g.until(HAS('Recordings of this piece'), 30_000)) { check(false, `${name}: the button is there`); return; }
  await pastFront(g);
  const wide = `(() => { const f = document.querySelector('.dir-part-reader-foot'), ys = [...f.querySelectorAll('button')].filter(b => b.offsetWidth && !b.closest('[data-tool]')).map(b => { const r = b.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2); }).sort((a, b) => a - b); return { rows: ys.filter((y, i) => !i || y - ys[i - 1] > 12).length, over: f.scrollWidth - f.clientWidth, off: [...f.querySelectorAll('button')].filter(b => b.offsetWidth && (b.getBoundingClientRect().right > innerWidth || b.getBoundingClientRect().left < 0)).length }; })()`;
  const before = await g.ev(wide);
  await g.tap('Recordings of this piece'); await g.until(HAS('Add recordings'));
  await g.ev(`(() => { const n = 8000 * 75, b = new DataView(new ArrayBuffer(44 + n)), t = (p, s) => [...s].forEach((c, i) => b.setUint8(p + i, c.charCodeAt(0))); t(0, 'RIFF'); b.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); t(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); const d = new DataTransfer(); d.items.add(new File([b], 'Slow practice, second half.wav', { type: 'audio/wav' })); const i = document.querySelector('[data-tool=sounds] input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await g.until(HAS('Play Slow')); await sleep(500); await g.tap('Play Slow');
  // The metronome was never opened here: what counts is there with the recordings (#reader-count-in), 0.4 s after the list; no finger is quicker.
  check(await g.until(`document.querySelectorAll('.dir-reader-count i').length === 4`, 2000), `${name}: counted in, with the metronome never opened`);
  await g.until(`!document.querySelector('.dir-reader-count')`);
  check(await g.until(HAS('Pause Slow')), `${name}: added and played`);
  const after = await g.ev(wide), room = await g.ev(`Math.round(document.querySelector('.dir-reader-bar .dir-reader-slider').getBoundingClientRect().width)`);
  const at = await g.ev(`(() => { const c = document.querySelector('[data-tool=sounds] > *').getBoundingClientRect(), f = document.querySelector('.dir-part-reader-foot').getBoundingClientRect(); return { gap: Math.round(f.top - c.bottom), top: Math.round(c.top) }; })()`);
  await g.shot(`reader-${w}x${h}`);
  if (w === 320) {
    await g.ev(`document.documentElement.dataset.mSize = 'largest'`); await sleep(400); await g.tap('Edit recordings'); await sleep(400); await g.shot(`reader-head-largest-${w}x${h}`);
    const out = await g.ev(`(() => { const c = document.querySelector('[data-tool=sounds] .dir-reader-head').parentElement.getBoundingClientRect(); const all = [...document.querySelectorAll('[data-tool=sounds] .dir-reader-head button')], at = b => b.getBoundingClientRect(); return all.filter(b => { const r = at(b); return r.left < c.left || r.right > c.right - 1 || all.some(o => o !== b && at(o).left < r.right - 1 && at(o).right > r.left + 1 && at(o).top < r.bottom - 1 && at(o).bottom > r.top + 1); }).map(b => b.getAttribute('aria-label') ?? b.textContent).join(); })()`);
    check(!out && await g.ev(HAS('Done editing')), `${name}, the largest words: every button at the top of the list is whole, none over another ${out}`);
    await g.tap('Done editing'); await g.ev(`delete document.documentElement.dataset.mSize`); await sleep(300);
  }
  check(!after.over && !after.off && after.rows === 1 && before.rows === 1, `${name}: a foot of ${before.rows} then ${after.rows} rows, all on the screen`);
  // The timeline's own row on a phone has no button on it, and only the timeline is held to make it (#reader-sound-room).
  check(room >= (w < 375 ? 210 : w <= 520 ? 270 : 160), `${name}: a timeline ${room} px wide`);
  check(await g.ev(`[...document.querySelectorAll('.dir-part-reader-foot > * [aria-label=Play], .dir-part-reader-foot [aria-label=Pause], .dir-part-reader-foot [aria-label=Repeat], .dir-part-reader-foot [aria-label=Record]')].filter(b => b.offsetWidth >= 44 && b.offsetHeight >= 44 && !b.closest('[data-tool]')).length`) === 3, `${name}: Pause, Repeat and Record are all there, 44 px`);
  // On a phone it is as wide as the screen, so it stands over the strip and the tools (#reader-pills).
  const low = w <= 640 && h > 500 ? 64 : 0;
  check(at.gap >= low && at.gap < low + (low ? 60 : 40) && at.top >= 0, `${name}: the card sits just above the foot${low ? ', the strip and the tools' : ''} (${at.gap} px)`);
  await g.tap('Close Recordings'); await g.until(`!document.querySelector('[data-tool=sounds]')`);
  const sounded = await g.ev(SECONDS);
  await g.tap('Mark this part'); await g.until(`document.querySelector('.dir-part-reader-tools')`); await sleep(400);
  await g.shot(`marking-${w}x${h}`);
  check(await g.ev(`!document.querySelector('.dir-reader-bar') && !document.querySelector('[data-tool=sounds]')`), `${name}: nothing of it over the marking bar`);
  await g.tap('Done'); check(await g.until(HAS('Pause')) && await g.ev(`!document.querySelector('[data-tool=sounds]')`), `${name}: Done: still playing, the card still shut`);
  check(await g.until(`${SECONDS} > ${sounded}`), `${name}: and it played on meanwhile`);
  // A tap on the middle of the page puts the card away with the bars.
  await g.tap('Recordings of this piece'); await g.until(HAS('Add recordings'));
  const off = `document.querySelector('.dir-part-reader').dataset.bars === 'off'`;
  await g.ev(`[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Hide the buttons').click()`);
  check(await g.until(off) && await g.until(`!document.querySelector('[data-tool=sounds]')`), `${name}: the bars take the card with them`);
  await g.ev(`[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Show the buttons').click()`); await g.until(`!(${off})`);
  // Every size of text: the cards stand on the foot, and the player's buttons stay in reach.
  // The first-open notes are put away.
  while (await g.ev(HAS('Got it'))) await g.tap('Got it');
  for (const size of ['', 'larger', 'largest']) {
    await g.ev(`${JSON.stringify(size)} ? document.documentElement.dataset.mSize = ${JSON.stringify(size)} : delete document.documentElement.dataset.mSize`); await sleep(200);
    await g.tap('Metronome, '); await g.until(`document.querySelector('[data-tool=metro]')`); await sleep(300);
    const hid = await g.ev(`[...document.querySelectorAll('.dir-reader-bar button')].filter(b => b.offsetWidth).filter(b => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); }).map(b => b.getAttribute('aria-label')).join()`);
    check(!hid, `${name}, ${size || 'normal'} text: the metronome's card leaves the player in reach ${hid}`);
    await g.tap('Recordings of this piece'); await g.until(HAS('Close Recordings'));
    const long = await g.ev(`(() => { const ul = document.querySelector('[data-tool=sounds] ul'), more = [...Array(12)].map(() => ul.appendChild(ul.firstElementChild.cloneNode(true))), c = document.querySelector('[data-tool=sounds] > *').getBoundingClientRect(), f = document.querySelector('.dir-part-reader-foot').getBoundingClientRect(); more.forEach(m => m.remove()); return { top: Math.round(c.top), gap: Math.round(f.top - c.bottom) }; })()`);
    check(long.top >= 0 && long.gap >= 0, `${name}, ${size || 'normal'} text: a long list stays on the screen (${long.top}, ${long.gap})`);
    await g.tap('Close Recordings'); await g.until(`!document.querySelector('[data-tool=sounds]')`);
  }
  await g.ev(`delete document.documentElement.dataset.mSize; document.querySelector('.dir-reader-time input').focus()`);
  await g.key('ArrowRight'); await sleep(3600);
  check(!await g.ev(off) && await g.ev(`document.activeElement.type === 'range'`), `${name}: the bars wait while the keys are on the timeline`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`);
  await g.done();
};

/** The video window's size (#reader-tube-size): two fingers, one finger on its edge, the button and the keys. `--only sizes`. Real touches, but not
 *  an iPad's: there the page under the first finger gets both (ReaderYouTube.tsx), and Chrome does the same. */
const sizeOf = async (w, h) => {
  const g = await open('role=member', w, h, true, 'director', HAS('Open all my music')), name = `video ${w} by ${h}`;
  await standIn(g);
  /** The bars hide by themselves: a tap on the middle of the page brings them back. There already, they may be about to go, a second after a page
   *  turned, and the next tap would land on the page: a key gives them their whole wait again (`BARS_IDLE_MS`), and Shift does nothing else. */
  const bars = async () => {
    if (await g.ev(`(() => { const r = document.querySelector('.dir-part-reader'); if (r.dataset.bars === 'off') return false; r.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })); return true; })()`)) return;
    const y = h * await g.ev(`[0.7, 0.3].find(k => !document.elementFromPoint(innerWidth / 2, innerHeight * k).closest('.dir-reader-tube')) ?? 0.15`); // not on a wide video
    await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: w / 2, y }] }); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(900);
  };
  const begin = async (listStays = false) => {
    // A press that would have opened YouTube is counted, and opens nothing.
    await g.ev(`window.went = 0; addEventListener('click', e => { if (e.target.closest?.('.dir-reader-tube-go')) { if (!e.defaultPrevented) went++; e.preventDefault(); } })`);
    await g.ev(`(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'hub.youtubeAgreed' ? 'fx-p02' : get.call(this, k); }; })()`);
    // Every load of its page is counted from before there is one. An empty frame has one of its own as it is put in.
    await g.ev(`window.loads = 0; document.addEventListener('load', e => { if (e.target.tagName === 'IFRAME' && e.target.src) loads++; }, true)`);
    // Opened afresh, the reader comes back to where it was by itself (#reader-resume).
    await g.until(`${HAS('Open all my music')} || ${HAS('Recordings of this piece')}`, 40_000); await sleep(1500);
    // It may be on its way back at this very moment, and then the button goes from under a tap.
    for (let n = 0; n < 12 && !await g.ev(HAS('Recordings of this piece')); n++) { await g.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Open all my music'))?.click()`); await sleep(2500); }
    while (await g.ev(HAS('Got it'))) await g.tap('Got it');
    await pastFront(g); await bars(); await g.tap('Recordings of this piece'); await g.until(HAS('Find on YouTube')); await g.tap('Find on YouTube');
    await g.until(`document.querySelector('.dir-reader-tube-sheet input')`, 10_000); await g.ev(`document.querySelector('.dir-reader-tube-sheet input').focus()`); await g.key('Enter'); await g.until(HAS('Play A sample'));
    await g.tap('Play A sample'); await g.until(`document.querySelector('.dir-reader-tube-box')`);
    await sleep(600); // a phone's list goes by itself
    if (!listStays) await g.ev(`[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Close Recordings')?.click()`); // in one step: a phone's goes by itself, and may between a look and a tap
    await sleep(300);
    // Its first page: after that, one more load is the frame moved or asked again.
    check(await g.until('loads', 20_000) && await g.ev('loads') === 1, `${name}: its page is loaded, once (${await g.ev('loads')})`);
    await g.ev(`window.theFrame = document.querySelector('.dir-reader-tube-box > iframe'); loads = 0`);
  };
  const box = () => g.ev(`(() => { const b = document.querySelector('.dir-reader-tube-box'), f = b.querySelector('iframe'), q = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, v = q(f), s = [...b.children].filter(c => c !== f && c.offsetHeight > 1).map(q); return { ...q(b), v, at: b.dataset.at, big: b.hasAttribute('data-big'), out: b.hasAttribute('data-out'), strip: q(b.querySelector('.dir-reader-tube-strip')), grip: q(b.querySelector('.dir-reader-tube-grip')), edge: b.querySelector('.dir-reader-tube-edge') && q(b.querySelector('.dir-reader-tube-edge')), over: s.some(o => o.x < v.x + v.w - 1 && v.x < o.x + o.w - 1 && o.y < v.y + v.h - 1 && v.y < o.y + o.h - 1), loads: loads + (f !== theFrame) }; })()`);
  /** The page under it: which one, how large, and where. */
  const page = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-stage canvas').getBoundingClientRect(); return [document.querySelector('[aria-label^="Page "][aria-current]')?.getAttribute('aria-label'), r.x, r.y, r.width, r.height].join(); })()`);
  const touch = (type, pts) => g.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  /** From two places to two others, the first finger down first; what the window measured on the way. */
  const two = async (from, to, steps = 8) => {
    await touch('touchStart', [from[0]]); await touch('touchStart', from);
    const seen = [];
    for (let n = 1; n <= steps; n++) { await touch('touchMove', from.map((p, i) => p.map((v, k) => v + (to[i][k] - v) * n / steps))); await sleep(16); seen.push(await box()); }
    await touch('touchEnd', [to[0]]); await touch('touchEnd', []); await sleep(150);
    return seen;
  };
  const mid = r => [r.x + r.w / 2, r.y + r.h / 2], near = (a, b, by = 2) => Math.abs(a - b) <= by;
  const whole = b => !b.out && b.v.w >= 200 && b.v.h >= 200 && !b.over && b.x >= 0 && b.y >= 0 && b.x + b.w <= b.pw + 1;
  const sane = async (what, b) => { b.pw = await g.ev('innerWidth'); check(whole(b) && !b.loads, `${name}, ${what}: ${Math.round(b.w)} by ${Math.round(b.h)}, its video ${Math.round(b.v.w)} by ${Math.round(b.v.h)}, whole, in sight, nothing over it, not loaded again${whole(b) && !b.loads ? '' : ` ${JSON.stringify(b)}`}`); };
  /** What is kept on the device: what was asked for, whatever is drawn. */
  const kept = k => g.ev(`JSON.parse(localStorage.getItem('hub.partReader.tube')).${k}`);
  if (w === 1133) { // Left large, and played from the open list on an iPad on its side: it shows, and plays.
    await g.ev(`localStorage.setItem('hub.partReader.tube', '{"wide":222,"big":true,"tall":0}')`);
    await g.send('Page.reload'); await sleep(800);
    // What the window says to YouTube's frame is heard here, in the frame's place.
    await g.ev(`(() => { window.sent = []; window.theirs = { postMessage: m => sent.push(m) }; Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get: () => theirs }); })()`);
    await begin(true); const b = await box(); await g.shot(`size-list-${w}x${h}`);
    check(b.big && !await g.ev(HAS('Close Recordings')), `${name}: left large and played from the open list, the list goes`); await sane('played from the open list, large', b);
    await g.ev(`(() => { const hello = new MessageEvent('message', { origin: 'https://www.youtube-nocookie.com', data: '{"event":"initialDelivery"}' }); Object.defineProperty(hello, 'source', { value: theirs }); dispatchEvent(hello); })()`);
    check(await g.ev(`sent.some(m => m.includes('loadVideoById'))`), `${name}: and it is told to play`);
    // Small, it has room beside the list, which stays; made large there, the list goes.
    for (let n = 0; n < 3 && (await box()).w !== 202; n++) { await sleep(450); await g.tap(await g.ev(`document.querySelector('.dir-reader-tube-size').getAttribute('aria-label')`)); }
    await bars(); await g.tap('Recordings of this piece'); await sleep(700);
    check(!(await box()).out && await g.ev(HAS('Close Recordings')), `${name}: a small one has a place beside the list, and the list stays`);
    for (let n = 0; n < 3 && !(await box()).big; n++) { await g.until(`!document.querySelector('.dir-reader-tube-word')`, 15_000); await g.tap(await g.ev(`document.querySelector('.dir-reader-tube-size').getAttribute('aria-label')`)); await sleep(450); }
    check((await box()).big && !await g.ev(HAS('Close Recordings')), `${name}: made large beside the open list, the list goes`); await sane('made large beside the list', await box());
    // Once pulled short it has room over the list, which stays; made taller, by a pinch or by its handle, it has not, and the list goes.
    const press = async () => { await g.until(`!document.querySelector('.dir-reader-tube-word')`, 15_000); await sleep(450); await g.tap(await g.ev(`document.querySelector('.dir-reader-tube-size').getAttribute('aria-label')`)); await sleep(450); };
    const listed = async () => { await bars(); await g.tap('Recordings of this piece'); await sleep(700); return g.ev(HAS('Close Recordings')); };
    await g.ev(`document.querySelector('.dir-reader-tube-pull').focus()`); for (let n = 0; n < 7; n++) await g.key('ArrowUp'); await sleep(150);
    const over = await listed(), low = await box(), by = [low.x + low.w / 2, low.y + low.h - 12]; check(over && low.big && !low.out, `${name}: a short large one and the open list have room for each other (${Math.round(low.h)})`);
    await touch('touchStart', [by]); for (let n = 1; n <= 6; n++) { await touch('touchMove', [[by[0], by[1] + n * 25]]); await sleep(30); } await touch('touchEnd', []); await sleep(300);
    const more = await box(); await sane('pulled taller over the open list', more); check(more.h > low.h + 100 && !await g.ev(HAS('Close Recordings')), `${name}: and the list goes (${Math.round(more.h)})`);
    // By its keys too, and the keys stay on the handle: on the page they would turn it.
    const PULL = `document.querySelector('.dir-reader-tube-pull')`, NO = `document.querySelector('.dir-part-reader-pageno').textContent`;
    await g.ev(`${PULL}.focus()`); for (let n = 0; n < 7; n++) await g.key('ArrowUp');
    const again = await listed(), on = await g.ev(NO), lower = await box(); await g.ev(`${PULL}.focus()`); for (let n = 0; n < 9; n++) await g.key('ArrowDown'); await sleep(300);
    const keyed = await box(); await sane('made taller by its keys over the open list', keyed);
    check(again && !lower.out && !await g.ev(HAS('Close Recordings')) && keyed.h > lower.h + 170 && await g.ev(`document.activeElement === ${PULL}`) && await g.ev(NO) === on, `${name}: the list goes, and every key was the handle's (${Math.round(lower.h)} to ${Math.round(keyed.h)}, page ${on} to ${await g.ev(NO)})`);
    await g.ev(`document.querySelector('.dir-reader-tube-pull').focus()`); for (let n = 0; n < 7; n++) await g.key('ArrowUp'); for (let n = 0; n < 4 && (await box()).w !== 202; n++) await press();
    const beside = await listed(), t = await box(), t1 = mid(t.grip), t2 = mid(t.edge), to = [t.at[1] === 'r' ? 6 : w - 6, t.at[0] === 'b' ? 90 : h - 90];
    await touch('touchStart', [t1]); await touch('touchStart', [t1, t2]); for (let n = 1; n <= 8; n++) { await touch('touchMove', [t1, t2.map((v, i) => v + (to[i] - v) * n / 8)]); await sleep(16); } await touch('touchEnd', [t1]); await touch('touchEnd', []); await sleep(300);
    const apart = await box(); await sane('pinched past the widest beside the open list', apart); check(beside && apart.big && !await g.ev(HAS('Close Recordings')), `${name}: and the list goes`);
    // Beside a score it is small, and is pushed off the side; the score gone, Play brings the large one back over the open list: the list goes.
    const score = async () => { await bars(); await g.tap('More'); await sleep(500); await g.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Score beside the part')).click()`); await sleep(1500); };
    await score(); const two = await box(), g4 = mid(two.grip), off = two.at[1] === 'r' ? w - 2 : 2;
    await touch('touchStart', [g4]); for (let n = 1; n <= 8; n++) { await touch('touchMove', [[g4[0] + (off - g4[0]) * n / 8, g4[1]]]); await sleep(30); } await touch('touchEnd', []); await sleep(500);
    const gone = await g.ev(`!!document.querySelector('.dir-reader-tube-tab')`);
    await score(); const there = await listed(); await g.ev('sent.length = 0'); await g.tap('Play'); await sleep(400);
    const back = await box(); await sane('brought back by Play over the open list', back);
    // A line: paused before it is one, and Play goes on in the same frame.
    await sleep(450); await g.ev('sent.length = 0'); await g.tap('Minimize to a line'); await sleep(450); const quiet = await g.ev('sent.at(-1)'), hidden = await g.ev(`getComputedStyle(document.querySelector('.dir-reader-tube-box[data-away="line"] > iframe')).visibility`);
    await g.ev('sent.length = 0'); await g.tap('Play, and bring the video back'); await sleep(450);
    check(/pauseVideo/.test(quiet) && hidden === 'hidden' && await g.ev(`/playVideo/.test(sent.at(-1)) && !sent.some(m => /loadVideoById|cueVideoById/.test(m))`) && (await box()).big, `${name}: made a line it is paused, and Play brings it back and goes on from there (${quiet})`);
    check(gone && there && back.big && !await g.ev(HAS('Close Recordings')) && await g.ev(`/playVideo/.test(sent.at(-1))`), `${name}: put away beside a score, and Play pressed once the score is gone: the large one is back, it plays, and the list goes`);
    check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`); return g.done();
  }
  const line = () => g.ev(`(() => { const b = document.querySelector('.dir-reader-tube-box[data-away="line"]'); if (!b) return null; const q = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, f = b.querySelector('iframe'), t = b.querySelector('.dir-reader-tube-grip > span'), r = b.getBoundingClientRect();
    const under = [...document.querySelectorAll('.dir-part-reader-head, .dir-part-reader-foot, .dir-part-reader-scrub, .dir-part-reader-arrow, .dir-part-reader-float > *, .dir-part-reader-tools, .dir-part-reader-sheet, .dir-reader-piano')].filter(e => { const o = e.getBoundingClientRect(); return o.width && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[data-closing]') && o.x < r.right - 1 && r.x < o.right - 1 && o.y < r.bottom - 1 && r.y < o.bottom - 1; }).map(e => e.className);
    return { ...q(b), at: b.dataset.at, out: b.hasAttribute('data-out'), grip: q(b.querySelector('.dir-reader-tube-grip')), says: t.textContent, whole: t.scrollWidth <= t.clientWidth + 1 && t.getBoundingClientRect().bottom <= r.bottom, seen: getComputedStyle(f).visibility, same: f === theFrame && !loads, has: [...b.querySelectorAll('button, a')].filter(e => e.offsetWidth).map(e => e.getAttribute('aria-label')), under }; })()`);
  const phone = h < 700 || w === 440;
  // What the window says to YouTube's frame is heard here, and the frame's answers are given in its place.
  const fake = frame => g.ev(`(() => { const e = new MessageEvent('message', { origin: 'https://www.youtube-nocookie.com', data: ${JSON.stringify(JSON.stringify(frame))} }); Object.defineProperty(e, 'source', { value: theirs }); dispatchEvent(e); })()`);
  if (phone) await g.ev(`(() => { window.sent = []; window.theirs = { postMessage: m => sent.push(m) }; Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get: () => theirs }); })()`);
  await begin();
  const first = await box(), under = await page(); await sane('as it opens', first); await g.shot(`size-middle-${w}x${h}`);
  if (phone) { // A phone: the line, a short name and a long one, plain and largest words, in every corner it has, over nothing of the reader's (#reader-tube-line).
    const LONG = 'A concert overture for full orchestra, recorded live with the score on the screen';
    // The name as the list tells it: only the words change, the line is laid out by itself.
    const named = t => g.ev(`document.querySelector('.dir-reader-tube-grip > span').firstChild.data = ${JSON.stringify(t)}; 0`);
    await g.until(`!document.querySelector('.dir-reader-tube-word')`, 15_000); await bars(); await g.tap('Minimize to a line'); await sleep(450);
    for (const [words, size] of [['A sample video that plays', ''], [LONG, ''], ['A sample video that plays', 'largest'], [LONG, 'largest']]) {
      await g.ev(`document.documentElement.dataset.mSize = '${size}'`); await named(words); await sleep(400); const at = [];
      for (let n = 0; n < 4; n++) { await bars(); const l = await line(); at.push(l && { at: l.at, x: Math.round(l.x), y: Math.round(l.y), out: l.out, h: Math.round(l.h), whole: l.whole, under: l.under }); await g.ev(`document.querySelector('.dir-reader-tube-grip').click()`); await sleep(300); }
      await g.shot(`line-${words === LONG ? 'long' : 'short'}-${size || 'plain'}-${w}x${h}`);
      // On a screen this low, or in the largest words, it may have to lie over a pill: never over the bars or an arrow, never gone.
      const over = l => l.under.filter(c => !(((size || h < 330) && /pageno|saved|footright/.test(c)) || (size && words === LONG && h < 330 && /scrub/.test(c))));
      check(at.every(l => l && !l.out && l.whole && !over(l).length), `${name}, a line, ${words.length} letters, ${size || 'plain'} words: whole, in sight, over nothing (${JSON.stringify(at)})`);
      if (h > 600) check(at.every((l, i) => !i || (l && at[i - 1] && Math.hypot(l.x - at[i - 1].x, l.y - at[i - 1].y) > 90)) || size, `${name}, a line, ${words.length} letters: every tap on its title moves it a good way`);
    }
    await g.ev(`delete document.documentElement.dataset.mSize`); await named('A sample video that plays'); await sleep(300);
    // The promise to YouTube: a headphone's button or a slow start may make its frame play while it is a line, and it is paused at once.
    const vid = await g.ev(`theFrame.src.match(/embed\\/([^?]+)/)[1]`);
    await fake({ event: 'initialDelivery' }); await g.ev('sent.length = 0'); await fake({ event: 'infoDelivery', info: { playerState: 1, currentTime: 3, videoData: { video_id: vid } } }); await sleep(100);
    check(await g.ev(`/pauseVideo/.test(sent.at(-1)) && !sent.some(m => m.includes('playVideo'))`) && !!await line(), `${name}: the frame says it plays while it is a line: it is told to pause (${await g.ev('sent.join()')})`);
    await fake({ event: 'infoDelivery', info: { playerState: 2, currentTime: 3 } });
    // Another video with this piece, for its Play below.
    await g.ev(`import('/src/director/member/audioStore.ts').then(async a => { const rows = await new Promise(ok => a.watchRecordings('fx-p02', r => r?.some(v => v.video) && ok(r))); await a.addVideo({ piece: rows.find(r => r.video).piece, title: '', video: 'yyyyyyyyyyy' }); })`);
    // With the piano open there may be no room for the window: each Play says so, and the line stays. Nothing starts by itself later.
    const asked = async (what, press, keys) => {
      await g.until(`!document.querySelector('.dir-reader-tube-grip > span')?.dataset.said`, 12_000); await g.ev('sent.length = 0'); await press(); await sleep(500);
      const after = await line(), b = { ...await box(), pw: w }, on = await g.ev(`document.activeElement.getAttribute('aria-label')`), told = await g.ev(`sent.filter(m => /playVideo/.test(m)).length`);
      check(after ? (!after.out || h < 330) && after.says === 'No room for it now' && !told && (!keys || on === keys) : whole(b) && told > 0, `${name}: ${what} with the piano open brings the window, or says there is no room and stays a line (${after ? `${after.says}${after.out ? ', out of sight' : ''}` : 'the window'}, ${told}, ${on})`);
      if (!after) { await g.ev(`document.querySelector('.dir-reader-tube-less').click()`); await sleep(450); }
    };
    await bars(); await g.tap('More'); await sleep(500); await g.ev(`[...document.querySelectorAll('button')].find(b => /^Piano/.test(b.textContent.trim())).click()`); await sleep(1000);
    const lp = await line(); check(lp && (!lp.out || h < 330), `${name}: the piano open, the line is in sight`); await g.shot(`line-piano-${w}x${h}`); // 320 points high, the piano leaves no place at all
    await asked('Play on it', () => g.ev(`document.querySelector('.dir-reader-tube-box [aria-label^="Play,"]').click()`));
    await asked('the foot\'s Play', async () => { if (await g.ev(`!!document.querySelector('.dir-part-reader[data-bars=off]')`)) { await g.key('Tab'); await sleep(400); } await g.ev(`(() => { const b = document.querySelector('.dir-reader-bar [aria-label=Play]'); b.focus(); b.click(); })()`); }, 'Play'); // opening the piano puts the foot away
    // The piano lies over the foot's button for the list: the keys still press it.
    const row = (which, press) => g.ev(`(() => { const b = [...document.querySelectorAll('[data-tool=sounds] li')].find(l => ${which})?.querySelector('button[aria-label^="Play"]'); ${press ? 'b.click()' : 'return !!b'}; })()`);
    const listed = async which => { if (!await g.ev(`!!document.querySelector('[data-tool=sounds]')`)) await g.ev(`document.querySelector('.dir-part-reader-recs').click()`); await g.until(`document.querySelector('[data-tool=sounds] li')`); await sleep(300); check(await row(which), `${name}: its row is in the list`); await row(which, true); };
    await asked('its row\'s Play', () => listed('l.dataset.now'));
    await asked('another video\'s Play', () => listed(`!l.dataset.now && /YouTube/.test(l.innerText)`)); await asked('the first one\'s Play again', () => listed(`/A sample video that plays/.test(l.innerText)`));
    await g.ev('sent.length = 0');
    await g.ev(`[...document.querySelectorAll('button')].find(b => /^(Close|Hide).*piano/i.test(b.getAttribute('aria-label') ?? ''))?.click()`); await sleep(700);
    check(!!await line() && !await g.ev(`sent.some(m => m.includes('playVideo'))`), `${name}: the piano shut, it is still a line, and nothing starts by itself (${await g.ev('sent.join()')})`);
    await g.ev(`document.querySelector('.dir-reader-tube-box [aria-label^="Play,"]').click()`); await sleep(450);
    check(!await line() && (await box()).w === first.w, `${name}: and with it shut, Play brings the window back (${Math.round((await box()).w)} of ${Math.round(first.w)})`);
    if (w === 844) { // What went wrong is not lost to "No room for it now": it is there again after, with its button.
      const hub = what => g.ev(`import('/src/director/member/audioStore.ts').then(a => { ${what} })`), says = `document.querySelector('.dir-reader-tube-strip').innerText`;
      await hub('a.fxHub.dead = true;'); await bars(); await g.tap('Recordings of this piece'); await g.until(HAS('Find on YouTube')); await g.tap('Find on YouTube'); await g.until(`document.querySelector('.dir-reader-tube-sheet input')`); await g.ev(`document.querySelector('.dir-reader-tube-sheet input').focus()`); await g.key('Enter');
      await g.until(HAS('Play A video YouTube will not')); await g.tap('Play A video YouTube will not'); await g.until(`${says}.includes('Not added')`); await g.ev(`document.querySelector('.dir-reader-tube-less').click()`); await sleep(450);
      await bars(); await g.tap('More'); await sleep(500); await g.ev(`[...document.querySelectorAll('button')].find(b => /^Piano/.test(b.textContent.trim())).click()`); await sleep(1000);
      await g.ev(`document.querySelector('.dir-reader-tube-box [aria-label^="Play,"]').click()`); const room = await g.until(`${says}.includes('No room for it now')`, 2000);
      check(room && await g.until(`${says}.includes('Not added') && ${says}.includes('Try again')`, 12_000), `${name}: said that there is no room, it goes back to what went wrong, with Try again (${await g.ev(says)})`);
      await hub('a.fxHub.dead = false;');
      // Pushed off a side it is the same: with no room its tab stays, and nothing starts by itself.
      const t0 = mid((await line()).grip); await touch('touchStart', [t0]); for (let n = 1; n <= 6; n++) { await touch('touchMove', [[t0[0] + n * (w - 10 - t0[0]) / 6, t0[1]]]); await sleep(16); } await touch('touchEnd', []); await sleep(600);
      const tab = `!!document.querySelector('.dir-reader-tube-tab')`, off = await g.ev(tab); await g.ev('sent.length = 0'); await g.ev(`document.querySelector('.dir-reader-bar [aria-label=Play]').click()`); await sleep(500); const stays = await g.ev(tab);
      const word = () => g.ev(`(() => { const e = document.querySelector('.dir-reader-tube-full'), r = e.getBoundingClientRect(), t = document.querySelector('.dir-reader-tube-tab')?.getBoundingClientRect(); return { says: e.textContent, beside: !!t && (r.right <= t.left || r.left >= t.right) && r.top >= t.top && r.bottom <= t.bottom, whole: r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth }; })()`);
      const w1 = await word(); check(w1.says === 'No room for it now' && w1.beside && w1.whole, `${name}: and a word beside the tab says why ${JSON.stringify(w1)}`); await g.shot(`tab-word-${w}x${h}`);
      check(await g.until(`!document.querySelector('.dir-reader-tube-full').textContent`, 8000), `${name}: which goes by itself`);
      await g.ev(`document.querySelector('.dir-reader-tube-tab').focus()`); await g.key('Enter'); await sleep(500);
      check((await word()).says === 'No room for it now' && await g.ev(`document.activeElement.className`) === 'dir-reader-tube-tab', `${name}: the tab pressed by a key with no room says it too, and keeps the keys (${await g.ev(`document.activeElement.className`)})`);
      await listed(`!l.dataset.now && /YouTube/.test(l.innerText)`); await sleep(500);
      check(await g.ev(tab) && (await word()).says === 'No room for it now' && !await g.ev(`sent.some(m => /playVideo/.test(m))`), `${name}: another video chosen with no room leaves the tab, and says why (${await g.ev(tab)}, ${await g.ev('sent.join()')})`); await g.ev('sent.length = 0');
      await g.ev(`[...document.querySelectorAll('button')].find(b => /^(Close|Hide).*piano/i.test(b.getAttribute('aria-label') ?? ''))?.click()`); await sleep(900);
      check(off && stays && !await g.ev(`sent.some(m => /playVideo|loadVideoById/.test(m))`), `${name}: pushed off a side, Play with no room leaves its tab, and nothing starts by itself (${off}, ${stays}, ${await g.ev('sent.join()')})`);
      await g.ev(`document.querySelector('.dir-reader-tube-tab').click()`); await sleep(600); check(!await g.ev(tab) && !(await box()).out, `${name}: with room again, its tab brings the window back`);
    }
    if (h > 480) { check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`); return g.done(); }
  }
  if (h < 481) { // A phone on its side: between two fingers it is whole too, though its corner holds its foot.
    const b0 = await box(), a = mid(b0.grip), e = mid(b0.edge), seen = await two([a, e], [a, [e[0] + (e[0] - a[0]) * 0.1, e[1] + 60]]);
    check(seen.every(b => b.v.h >= 200 && Math.min(h, b.y + b.h, b.v.y + b.v.h) - Math.max(b.v.y, b.y, 0) >= 199), `${name}, at the ${b0.at}: between two fingers all 200 points of the video are in sight`);
    await sane('after it', await box()); check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`); return g.done();
  }

  if (w > 1100) {
    // A menu opens while a finger has hold of the window, which is let go where it was.
    await bars(); const h0 = mid(first.grip); await touch('touchStart', [h0]); await touch('touchMove', [[h0[0] - 30, h0[1] + 20]]); await g.ev(`[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'More').click()`); await sleep(500); await touch('touchMove', [h0]); await sleep(150); await touch('touchEnd', []); await sleep(600);
    check(await g.ev(`(() => { const s = [...document.querySelectorAll('.dir-part-reader-sheet')].find(e => e.offsetHeight).getBoundingClientRect(), b = document.querySelector('.dir-reader-tube-box'), r = b.getBoundingClientRect(); return b.hasAttribute('data-out') || r.right <= s.left || r.left >= s.right || r.bottom <= s.top || r.top >= s.bottom; })()`), `${name}: a menu that opened while it was held is clear of it once it is let go`);
    await g.key('Escape'); await sleep(700);
  }
  // It goes with a finger that stops on the way, also where less motion is asked for.
  const f0 = mid(first.grip), fx = first.at[1] === 'r' ? -1 : 1, went = [];
  await touch('touchStart', [f0]); for (let n = 1; n < 4; n++) { await touch('touchMove', [[f0[0] + fx * n * 9, f0[1]]]); await sleep(80); went.push(Math.round(((await box()).x - first.x) * fx)); } await touch('touchMove', [f0]); await sleep(150); await touch('touchEnd', []); await sleep(500);
  check(near(went[1], 18) && near(went[2], 27), `${name}: it goes with the finger that moves it (${went})`);
  // Closer together: one finger on the strip, the other on the video.
  const a = mid(first.grip), v = [first.v.x + first.v.w * 0.6, first.v.y + first.v.h * 0.8], m = [(a[0] + v[0]) / 2, (a[1] + v[1]) / 2], to = (p, k) => p.map((c, i) => m[i] + (c - m[i]) * k);
  const seen = await two([a, v], [to(a, 0.3), to(v, 0.3)]), small = await box();
  check(seen.every((b, i) => b.v.w >= 200 && b.v.h >= 200 && (!i || b.w <= seen[i - 1].w)) && seen[1].w < first.w, `${name}: it follows two fingers down, never under what YouTube allows (${seen.map(b => Math.round(b.w))})`);
  check(small.w === 202 && small.h === 230 && small.v.w === 200 && small.v.h === 200, `${name}: the smallest is a video of 200 by 200, and little else (${small.w} by ${small.h})`); await sane('smallest', small); await g.shot(`size-small-${w}x${h}`);
  const words = async (what, at = 'smallest') => check(await g.ev(`(() => { const t = document.querySelector('.dir-reader-tube-grip > span'), g = t.parentElement.getBoundingClientRect(), q = t.getBoundingClientRect(); return !t.offsetWidth || q.right <= g.right + 1 && q.height <= g.height && t.scrollWidth <= t.clientWidth + 1; })()`), `${name}, ${at}: ${what}, what it says fits in the strip`);
  await words('its words as they are'); await g.ev(`document.documentElement.dataset.mSize = 'largest'`); await sleep(150); await words('the largest words'); await g.shot(`size-words-${w}x${h}`);
  // What was just said, with no button of its own (after Undo, or a video that was there already), in the strip as it stands then.
  for (const t of ['Taken off this piece', 'Already with this piece', 'No room for it now']) { await g.ev(`(() => { const s = document.querySelector('.dir-reader-tube-grip > span'); s.was ??= s.firstChild.data; s.dataset.said = ''; s.firstChild.data = '${t}'; })()`); await sleep(100); await words(`“${t}”`); }
  await g.ev(`(() => { const s = document.querySelector('.dir-reader-tube-grip > span'); delete s.dataset.said; s.firstChild.data = s.was; })()`);
  await g.ev(`delete document.documentElement.dataset.mSize`); await sleep(150);
  await g.until(`!document.querySelector('.dir-reader-tube-word')`, 12_000);
  const strip = await g.ev(`(() => { const words = [...document.querySelectorAll('.dir-reader-tube-strip > :is(button, a)')].filter(b => b.offsetWidth).map(b => [b.getAttribute('aria-label'), b.offsetWidth, b.offsetHeight]); return words; })()`);
  check(strip.length === 5 && strip.every(([l, bw, bh]) => l && bw >= 40 && bh >= 28) && /^Move/.test(strip[0][0]) && strip[1][0] === 'Open in YouTube' && /^Minimize/.test(strip[2][0]) && /^Close/.test(strip[4][0]), `${name}: on the smallest there is a grip, YouTube's mark, Minimize, Larger and Close, each with a name ${JSON.stringify(strip)}`);
  check(await page() === under, `${name}: and the page under it is as it was`);
  // A finger that lands on YouTube's mark and drags, or is one of two: YouTube is not opened.
  const link = mid(await g.ev(`(() => { const r = document.querySelector('.dir-reader-tube-go').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`)), by = mid(small.edge), far3 = [by[0] + (small.at[1] === 'r' ? -40 : 40), by[1]];
  await touch('touchStart', [link]); for (let n = 1; n < 5; n++) { await touch('touchMove', [[link[0] + n * 5, link[1] + n * 8]]); await sleep(16); } await touch('touchEnd', []); await sleep(200);
  check((await box()).w === 202 && await g.ev('went') === 0, `${name}: a finger that drags on YouTube's mark opens nothing`);
  await two([link, by], [link, far3]); check((await box()).w > 222 && await g.ev('went') === 0, `${name}: two fingers, the first on YouTube's mark, size it and open nothing (${Math.round((await box()).w)})`);
  await sleep(450); const o3 = await box(), g3s = mid(o3.grip), e3s = mid(o3.edge); await two([g3s, e3s], [g3s, e3s.map((v, i) => v + (g3s[i] - v) * 0.6)]); await sleep(450);

  // Thrown, it is the same size. Turned, and turned back, too.
  const g1 = mid((await box()).grip), up = small.at[0] === 'b'; // where it is now: what was said has gone from the strip
  await touch('touchStart', [g1]); for (let n = 1; n <= 6; n++) { await touch('touchMove', [[g1[0] + (small.at[1] === 'r' ? -1 : 1) * n * (w - 226) / 6, g1[1] + (up ? -1 : 1) * n * 14]]); await sleep(16); } await touch('touchEnd', []); await sleep(150);
  const thrown = await box(); check(thrown.at !== small.at && thrown.w === 202, `${name}: thrown to the ${thrown.at}, its size is its own (${Math.round(thrown.w)})`); await g.shot(`size-thrown-${w}x${h}`);

  // Apart: to any size, and to the most there is.
  const o = mid(thrown.grip), sx = thrown.at[1] === 'r' ? -1 : 1, e = mid(thrown.edge);
  await two([o, e], [o, [e[0] + (e[0] - o[0]) * 0.3, e[1] + (e[1] - o[1]) * 0.3]]);
  const some = await box(); check(some.w > 260 && some.w < 330, `${name}: apart, one finger on the strip and one on the edge: any size between (${some.w})`); await sane('between', some);
  for (const size of ['', 'largest']) { await g.ev(`document.documentElement.dataset.mSize = '${size}'`); for (const px of [292, 320, 352, 400]) { await g.ev(`document.querySelector('.dir-reader-tube-box').style.width = '${px}px'`); await sleep(300); await words(`${size || 'plain'} words`, `${px} wide`); } }
  await g.ev(`delete document.documentElement.dataset.mSize; document.querySelector('.dir-reader-tube-box').style.width = ''`); await sleep(150);
  const most = Number(await g.ev(`document.querySelector('.dir-reader-tube-edge').getAttribute('aria-valuemax')`));
  const g2 = mid(some.edge);
  await touch('touchStart', [g2]); for (let n = 1; n <= 6; n++) { await touch('touchMove', [[g2[0] + sx * n * w / 6, g2[1]]]); await sleep(16); } await touch('touchEnd', []); await sleep(150);
  const wide = await box(); check(near(await kept('wide'), most), `${name}: the edge, pulled, makes it as wide as it can be (${await kept('wide')} of ${most})`); await sane('at its most', wide); await g.shot(`size-most-${w}x${h}`);

  // Turned: held to what fits, and its own again after. (A computer's Chrome: the reader's own size is what counts.)
  const turnTo = async (x, y) => { await g.send('Emulation.setDeviceMetricsOverride', { width: x, height: y, deviceScaleFactor: 1, mobile: true }); await sleep(700); };
  await turnTo(h, w); await sane('turned', await box()); await turnTo(w, h);
  const again = await box(); check(near(again.w, wide.w), `${name}: turned and turned back, it has its size (${again.w})`);

  // A menu opens over the page: as wide as that it has no place, smaller it has one, and its size is back after. A phone's menu is all its width.
  if (w > 700) {
    await bars(); await g.tap('More'); await sleep(700);
    const menu = await box(); check(!menu.out && (w > h ? menu.w <= again.w : menu.w < again.w), `${name}: a menu open, it is no larger than there is room for, and still there (${Math.round(again.w)} to ${Math.round(menu.w)})`); await sane('beside a menu', menu); await g.shot(`size-menu-${w}x${h}`);
    await g.key('Escape'); await sleep(700); const after = await box(); check(near(after.w, again.w), `${name}: the menu shut, it has its size again (${Math.round(after.w)})`);
  }
  // The keys, on the edge; then the button, all the way round.
  await g.ev(`document.querySelector('.dir-reader-tube-edge').focus()`); await g.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }); await sleep(100);
  check(near((await box()).w, again.w - 24), `${name}: an arrow key makes it smaller`);
  const label = () => g.ev(`document.querySelector('.dir-reader-tube-size').getAttribute('aria-label')`);
  /** Once it has slid to its place, or the tap would land where the button was. */
  // What was said of the video goes, and its Undo with it: then there is room for Larger on the smallest.
  const stepTo = async is => { await g.until(`!document.querySelector('.dir-reader-tube-word')`, 15_000); for (let n = 0; n < 4; n++) { await sleep(450); if (is(await box())) return; await g.tap(await label()); } };
  const round = []; await stepTo(b => !b.big);
  for (let n = 0; n < 4; n++) { await g.tap(await label()); const b = await box(); round.push(b.big ? 'large' : b.w); }
  const k = round.indexOf('large'), turn = k < 0 ? [] : [...round.slice(k), ...round.slice(0, k)];
  check(k >= 0 && round.includes(202) && round.some(r => r !== 'large' && r > 202) && turn.length === 4, `${name}: the button goes small, middle, large, and round again (${round})`);
  await stepTo(b => b.big);
  const big = await box(); await g.shot(`size-large-${w}x${h}`); check(big.v.w >= 200 && big.v.h >= 200 && !big.over, `${name}: the large one is whole`);
  if (w > 800 && h > w) { // Its height is its own too: the button pressed on a smaller screen changes nothing of it.
    const tall = () => kept('tall');
    check(await tall() === 0 && near(big.h, 69 + w * 9 / 16), `${name}: nobody has given the large one a height: its picture is as wide as the page, and none is kept (${Math.round(big.h)}, ${await tall()})`);
    await g.ev(`document.querySelector('.dir-reader-tube-pull').focus()`); for (let n = 0; n < 6; n++) await g.key('ArrowDown'); await sleep(150);
    const was = await tall(), high = (await box()).h; await turnTo(h, w); const low = (await box()).h; for (let n = 0; n < 3; n++) { await g.tap(await label()); await sleep(450); }
    await g.ev(`document.querySelector('.dir-reader-tube-pull').focus()`); await g.key('ArrowDown'); await sleep(100); // asked for taller, where there is no more
    await turnTo(w, h); await stepTo(b => b.big);
    check(low < high && await tall() === was && near((await box()).h, high), `${name}: made large again on a lower screen, it has its own height when that is turned back (${Math.round(high)}, ${Math.round(low)} there, ${Math.round((await box()).h)})`);
  }
  // Off the page's own top again, by two fingers on its strip and its handle.
  const s1 = mid(big.grip), s2 = [big.x + big.w * 0.7, big.y + big.h - 12], c = [(s1[0] + s2[0]) / 2, (s1[1] + s2[1]) / 2];
  await two([s1, s2], [s1, s2].map(p => p.map((q, i) => c[i] + (q - c[i]) * 0.6)));
  const off = await box(); check(!off.big, `${name}: two fingers closing on the large one make a small one of it (${Math.round(off.w)})`); await sane('off the large one', off);
  // And apart, past all the width there is: the large one again, and the page gives way only as they lift.
  await sleep(450); const z = await box(), z1 = mid(z.grip), z2 = mid(z.edge), pz = await page(), corner = [z.at[1] === 'r' ? 6 : w - 6, z.at[0] === 'b' ? 90 : h - 90];
  await touch('touchStart', [z1]); await touch('touchStart', [z1, z2]);
  for (let n = 1; n <= 8; n++) { await touch('touchMove', [z1, z2.map((v, i) => v + (corner[i] - v) * n / 8)]); await sleep(16); }
  const during = await page(), between = (await box()).v.h; await touch('touchEnd', [z1]); await touch('touchEnd', []); await sleep(250);
  check((await box()).big && during === pz && await page() !== pz, `${name}: apart past the width of the page it is the large one, and the page moves at the lift, not before`);
  if (w > 800 && h > w) { // The same, where the large one was once pulled short: it is no smaller than it was between the fingers.
    await g.ev(`document.querySelector('.dir-reader-tube-pull').focus()`); for (let n = 0; n < 22; n++) await g.key('ArrowUp'); await sleep(150); const short = (await box()).v.h;
    await stepTo(b => b.w === 202); await sleep(450); const y = await box(), y1 = mid(y.grip), y2 = mid(y.edge), out = [y.at[1] === 'r' ? 6 : w - 6, y.at[0] === 'b' ? 90 : h - 90];
    await touch('touchStart', [y1]); await touch('touchStart', [y1, y2]); for (let n = 1; n <= 8; n++) { await touch('touchMove', [y1, y2.map((v, i) => v + (out[i] - v) * n / 8)]); await sleep(16); }
    await touch('touchEnd', [y1]); await touch('touchEnd', []); await sleep(250); const now = await box();
    check(now.big && short < between && now.v.h >= between - 2, `${name}: once pulled short, and apart past the width of the page: no smaller than between the fingers (${Math.round(short)}, ${Math.round(between)}, ${Math.round(now.v.h)})`);
  }
  await stepTo(b => b.w === 202);

  // One finger on the page just beside it, a moment before the other is on the strip: the window's all the same, and the page does nothing.
  const s = await box(), p0 = await page(), side = s.at[1] === 'r' ? [s.x - 24, s.y + s.h * 0.7] : [s.x + s.w + 24, s.y + s.h * 0.7], st = mid(s.grip), far = [side[0] + (side[0] - st[0]) * 0.35, side[1] + (side[1] - st[1]) * 0.35];
  await two([side, st], [far, st]); const beside = await box();
  check(beside.w > 260 && await page() === p0, `${name}: with one finger just beside it, it is sized, and the page is neither turned nor zoomed (${Math.round(s.w)} to ${Math.round(beside.w)}, ${await page() === p0})`);
  // And in one and the same instant, as an iPad tells of them, whichever it names first.
  for (const strip of [0, 1]) {
    await stepTo(b => b.w === 202); await sleep(450);
    const from = strip ? [side, st] : [st, side], to = strip ? [far, st] : [st, far];
    await touch('touchStart', from); for (let n = 1; n <= 6; n++) { await touch('touchMove', from.map((p, i) => p.map((v, k) => v + (to[i][k] - v) * n / 6))); await sleep(16); } await touch('touchEnd', []); await sleep(200);
    const both = await box(); check(both.w > 260 && await page() === p0, `${name}: both in one instant, the ${strip ? 'page' : 'strip'} named first: it is sized and the page is not touched (${Math.round(both.w)})`);
  }
  /** To a corner at the top or the foot, as its grip's own press does. */
  const toEnd = async end => { for (let n = 0; n < 4 && (await box()).at[0] !== end; n++) { await g.ev(`document.querySelector('.dir-reader-tube-grip').click()`); await sleep(500); } };
  // The one a moment before is on the strip of pages: sized too, and the strip's large picture goes with that finger.
  const row = await (async () => { await stepTo(b => b.w === 202); await toEnd('b'); await bars(); await sleep(450); return g.ev(`(() => { const r = document.querySelector('.dir-part-reader-scrub-row')?.getBoundingClientRect(), b = document.querySelector('.dir-reader-tube-box').getBoundingClientRect(); return r && r.y >= b.bottom && r.y - b.bottom < 60 ? [Math.min(Math.max(b.x + b.width / 2, r.x + 20), r.right - 20), r.y + r.height / 2] : null; })()`); })();
  if (w > 1100) check(!!row, `${name}: the strip of pages is just under the smallest`);
  if (row) {
    const e5 = mid((await box()).grip), p5 = await page(), peek = () => g.ev(`!!document.querySelector('.dir-part-reader-scrub-peek')`);
    await touch('touchStart', [row]); const had = await peek(); await touch('touchStart', [row, e5]);
    for (let n = 1; n <= 6; n++) { await touch('touchMove', [row, [e5[0], e5[1] - n * 12]]); await sleep(16); } await touch('touchEnd', []); await sleep(300);
    check(had && !await peek() && (await box()).w > 240 && await page() === p5, `${name}: one finger on the strip of pages and one on the window's strip: it is sized, no page is turned and the strip lets go (${Math.round((await box()).w)})`);
  }
  // A third finger, on the page, is nobody's: its lift ends with the others', and the page has every touch after it.
  const t3 = await box(), g3 = mid(t3.grip), e3 = mid(t3.edge), stray = [w / 2, t3.at[0] === 't' ? h * 0.75 : h * 0.25];
  await touch('touchStart', [g3]); await touch('touchStart', [g3, e3]); await touch('touchMove', [g3, [e3[0] + 9, e3[1]]]); await touch('touchStart', [g3, [e3[0] + 9, e3[1]], stray]); await sleep(50); await touch('touchEnd', []); await sleep(500);
  check(await g.ev(`!document.querySelector('.dir-reader-tube[data-held]')`), `${name}: a third finger on the page while two size it: lifted, none is held for down`);
  // Both on the page: the page's.
  const alone = await box(), q = { x: w / 2, y: alone.at[0] === 't' ? h * 0.72 : h * 0.3 };
  await two([[q.x - 40, q.y], [q.x + 40, q.y]], [[q.x - 120, q.y], [q.x + 120, q.y]]);
  check((await box()).w === alone.w && await page() !== p0, `${name}: two fingers on the page zoom the page and leave the window alone`);
  await two([[q.x - 120, q.y], [q.x + 120, q.y]], [[q.x - 30, q.y], [q.x + 30, q.y]]);

  // Closed, and the whole Hub opened afresh: as it was left.
  const left = (await box()).w; await g.send('Page.reload'); await sleep(800); await begin();
  check((await box()).w === left, `${name}: opened again on this device, it is as wide as it was left (${left})`);

  // A line with its name (#reader-tube-line): by two fingers from the smallest, by its button, by a key.
  const fine = async (what, l) => check(l && !l.out && l.h >= 44 && l.h < 140 && l.x >= 0 && l.x + l.w <= w && l.y >= 0 && l.y + l.h <= h && l.whole && l.says === 'A sample video that plays' && l.seen === 'hidden' && l.same && l.has.length === 3 && !l.under.length, `${name}, ${what}: one line, its whole name, Play and Close, no picture, over nothing of the reader's, its frame not loaded again (${JSON.stringify(l)})`);
  await stepTo(b => b.w === 202); await bars(); await sleep(450);
  const before = await box(), had = await kept('wide'), gl = [before.grip.x + 12, before.grip.y + 14], gr = [before.x + before.w - 12, before.grip.y + 14];
  await two([gl, gr], [[gl[0] + 15, gl[1]], [gr[0] - 15, gr[1]]]); check(!await line() && (await box()).w === 202, `${name}: fingers that close a little on the smallest leave it`); await sleep(450);
  await two([gl, gr], [[gl[0] + 60, gl[1]], [gr[0] - 60, gr[1]]]); await sleep(450); await bars();
  const l1 = await line(); await fine('pinched in from the smallest', l1); await g.shot(`line-${w}x${h}`); check(await kept('wide') === had, `${name}: and its size is kept (${had})`);
  await g.ev(`document.documentElement.dataset.mSize = 'largest'`); await sleep(700); await fine('the largest words', await line()); await g.shot(`line-words-${w}x${h}`); await g.ev(`delete document.documentElement.dataset.mSize`); await sleep(300);
  if (l1) {
    const p = mid(l1.grip), to = [p[0], l1.at[0] === 'b' ? h * 0.25 : h * 0.75];
    await touch('touchStart', [p]); for (let n = 1; n <= 6; n++) { await touch('touchMove', [[p[0], p[1] + (to[1] - p[1]) * n / 6]]); await sleep(16); } await touch('touchEnd', []); await sleep(600); await bars();
    const l2 = await line(); await fine('dragged to the other end', l2); check(l2 && l2.at[0] !== l1.at[0], `${name}: and it stays there, a line (${l1.at} to ${l2?.at})`);
    const q = mid(l2.grip), pg = await page(); await two([[q[0] - 40, q[1]], [q[0] + 40, q[1]]], [[q[0] - 90, q[1]], [q[0] + 90, q[1]]]); await sleep(450);
    const b2 = await box(); check(!await line() && b2.w === 202 && b2.at === l2.at && await page() === pg, `${name}: two fingers apart on it, and the window is back as large as it was, the page untouched (${b2.w}, ${b2.at})`); await sane('back from a line', b2);
  }
  await g.ev(`document.querySelector('.dir-reader-tube-edge').focus()`); await g.key('ArrowDown'); await sleep(450);
  check(!!await line() && await g.ev(`document.activeElement.getAttribute('aria-label')`) === 'Play, and bring the video back', `${name}: a key past the smallest makes the line, and the keys go to its Play`);
  // Held down, a key does its one thing: what takes the keys next is not pressed, and no page turns.
  const holds = async (k, n = 4) => { const c = { ArrowDown: 40, Enter: 13 }[k]; for (let i = 0; i < n; i++) { await g.send('Input.dispatchKeyEvent', { type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: c, autoRepeat: i > 0, ...(k === 'Enter' ? { text: '\r' } : {}) }); await sleep(60); } await g.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: c }); await sleep(300); };
  const no = `document.querySelector('.dir-part-reader-pageno')?.textContent`;
  await g.ev(`document.activeElement.click()`); await sleep(450); await bars(); const n0 = await g.ev(no); await g.ev(`document.querySelector('.dir-reader-tube-edge').focus()`); await holds('ArrowDown'); await bars();
  check(!!await line() && n0 && await g.ev(no) === n0, `${name}: a held arrow that made the line turns no page (${n0}, ${await g.ev(no)})`);
  await g.ev(`document.querySelector('.dir-reader-tube-box [aria-label^="Play,"]').click()`); await sleep(450); await g.ev(`document.querySelector('.dir-reader-tube-less').focus()`); await holds('Enter'); const le = await line();
  check(le && await g.ev(`document.activeElement.getAttribute('aria-label')`) === 'Play, and bring the video back', `${name}: Enter held on Minimize makes the line, and does not press its Play (${!!le})`);
  if (!le) { await g.ev(`document.querySelector('.dir-reader-tube-less').click()`); await sleep(450); }
  await g.ev(`document.activeElement.click()`); await sleep(450); check((await box()).w === 202 && !await line() && await g.ev(`document.activeElement.className`) === 'dir-reader-tube-grip', `${name}: Play by a key, and the keys go to the window`);
  await stepTo(b => b.big); await sleep(450); const pb = await page(); await g.tap('Minimize to a line'); await sleep(600); await bars(); await fine('the large one, minimized', await line()); check(await page() !== pb, `${name}: and the page has its room again`);
  if (w > 700) { await g.tap('More'); await sleep(700); const l3 = await line(); check(l3 && (l3.out || !l3.under.length), `${name}: a menu open, the line is not in its way (${JSON.stringify(l3?.under)})`); await g.key('Escape'); await sleep(700); await bars(); }
  await g.tap('Mark this part'); await g.until(`document.querySelector('.dir-part-reader-tools')`); await sleep(600); const l4 = await line(); await g.shot(`line-marking-${w}x${h}`); check(l4 && !l4.out && !l4.under.length, `${name}: marking, the line stands clear of the tools (${JSON.stringify(l4?.under)})`);
  await g.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Done' || b.getAttribute('aria-label') === 'Done').click()`); await sleep(600); await bars();
  await g.tap('Play, and bring the video back'); await sleep(450); check((await box()).big, `${name}: Play brings the large one back large`);

  // Marking: nothing it does leaves a mark, and it never lies over the tools.
  await stepTo(b => b.w === 202);
  await bars();
  await g.tap('Mark this part'); await g.until(`document.querySelector('.dir-part-reader-tools')`); await sleep(400);
  const d = await box();
  if (!d.out) {
    await g.ev(`document.querySelector('.dir-reader-tube-edge').focus()`); await g.key('ArrowUp'); await sleep(450); // one step up from the smallest, where it has an edge to take hold of
    check((await box()).w === 226 && (await box()).edge.w === 20, `${name}: an arrow key brings the smallest its edge back`);
    const d1 = await box(), t0 = mid(d1.grip), t1 = d1.at[1] === 'r' ? [d1.x - 24, d1.y + d1.h * 0.7] : [d1.x + d1.w + 24, d1.y + d1.h * 0.7];
    await two([t1, t0], [[t1[0] + (t1[0] - t0[0]) * 0.3, t1[1] + 40], t0]); await two([mid((await box()).grip), mid((await box()).edge)], [t0, t1]);
    check(await g.ev(`(() => { const u = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label')?.startsWith('Undo')); return !u || u.disabled || u.getAttribute('aria-disabled') === 'true'; })()`), `${name}: marking, two fingers on it leave no mark`);
    // A hand that rests on it while the Pencil writes: the line is kept, and no more of that hand sizes the window.
    const r = await box(), hand = mid(r.grip), y = r.at[0] === 't' ? h * 0.72 : h * 0.35;
    const pen = (type, n, buttons) => g.send('Input.dispatchMouseEvent', { type, x: w * 0.3 + n * 12, y: y + n * 2, button: 'left', buttons, clickCount: 1, pointerType: 'pen', force: 0.5 });
    await touch('touchStart', [hand]); await pen('mousePressed', 0, 1); for (let n = 1; n < 5; n++) { await pen('mouseMoved', n, 1); await sleep(16); }
    await touch('touchStart', [hand, [w * 0.6, y + 90]]); await touch('touchMove', [hand, [w * 0.3, y + 160]]);
    for (let n = 5; n < 9; n++) { await pen('mouseMoved', n, 1); await sleep(16); } await pen('mouseReleased', 9, 0); await touch('touchEnd', []); await sleep(300);
    const undo = () => g.ev(`[...document.querySelectorAll('button')].some(b => b.getAttribute('aria-label')?.startsWith('Undo') && !b.disabled && b.getAttribute('aria-disabled') !== 'true')`);
    check(await undo(), `${name}: a hand rests on it and the Pencil writes: the line is kept`);
    const slid = mid(r.edge), inward = r.at[1] === 'r' ? -1 : 1;
    await pen('mousePressed', 0, 1); await touch('touchStart', [slid]); for (let n = 1; n < 6; n++) { await touch('touchMove', [[slid[0] + inward * n * 14, slid[1]]]); await pen('mouseMoved', n, 1); await sleep(16); } await pen('mouseReleased', 6, 0); await touch('touchEnd', []); await sleep(300);
    check((await box()).w === r.w, `${name}: a palm that slides on its edge while the Pencil writes changes nothing (${(await box()).w})`);
    // The other way round: the hand has hold of the edge first, and then the Pencil comes down.
    await touch('touchStart', [slid]); await touch('touchMove', [[slid[0] + inward * 20, slid[1]]]); await pen('mousePressed', 0, 1); for (let n = 1; n < 6; n++) { await touch('touchMove', [[slid[0] + inward * (20 + n * 14), slid[1]]]); await pen('mouseMoved', n, 1); await sleep(16); } await pen('mouseReleased', 6, 0); await touch('touchEnd', []); await sleep(300);
    const still = async () => { const b = await box(); return b.at === r.at && b.w === r.w && b.big === r.big; };
    for (const on of ['grip', 'size', 'go', 'edge']) {
      const t = await g.ev(`(() => { const q = document.querySelector('.dir-reader-tube-${on}').getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; })()`);
      await pen('mousePressed', 0, 1); await touch('touchStart', [t]); await sleep(60); await touch('touchEnd', []); await pen('mouseMoved', 3, 1); await sleep(100); await pen('mouseReleased', 4, 0); await sleep(700);
      check(await still() && await g.ev('went') === 0, `${name}: a palm that taps its ${on} while the Pencil writes presses nothing`);
    }
    /** A palm's tap just after the Pencil lifts: the keys stay with the reader, or a pedal would size the window. */
    const palmed = async at => { await pen('mousePressed', 0, 1); await pen('mouseMoved', 3, 1); await pen('mouseReleased', 4, 0); await touch('touchStart', [at]); await sleep(40); await touch('touchEnd', []); await sleep(700); return g.ev(`document.activeElement?.getAttribute('role') !== 'separator'`); };
    check(await palmed(slid), `${name}: a palm that taps its edge after the Pencil does not get the keys`);
    check((await box()).w === r.w, `${name}: and a hand that had hold of it lets go as the Pencil comes down (${(await box()).w})`);
    check(await undo() && (await box()).w === r.w, `${name}: and after all of it the window is as it was`);
    // The hand is still there when the Pencil has gone, and the other one turns the page: that is the page's.
    await g.ev(`window.heard = 0; document.querySelector('.dir-part-reader-stage').addEventListener('pointerdown', e => { if (e.pointerType === 'touch') heard++; }, true)`);
    const wide6 = await kept('wide'), from6 = [w * 0.7, y]; await touch('touchStart', [hand]); await pen('mousePressed', 0, 1); await pen('mouseMoved', 3, 1); await pen('mouseReleased', 4, 0); await sleep(700);
    await touch('touchStart', [hand, from6]); for (let n = 1; n <= 5; n++) { await touch('touchMove', [hand, [from6[0] - n * 40, y]]); await sleep(16); } await touch('touchEnd', [hand]); await touch('touchEnd', []); await sleep(900);
    check(await kept('wide') === wide6 && await g.ev('heard') === 1, `${name}: a hand still on it after the Pencil, and a swipe of the other is the page's and sizes nothing (${wide6} to ${await kept('wide')})`);
    // The Pencil drags its edge, and the side of the hand comes down in two places: the Pencil keeps it.
    const d7 = await box(), e7 = mid(d7.edge), in7 = d7.at[1] === 'r' ? -1 : 1, palm = [[d7.x + d7.w / 2, d7.y + d7.h * 0.6], [w * 0.5, y]];
    const drag = (type, by, buttons) => g.send('Input.dispatchMouseEvent', { type, x: e7[0] + in7 * by, y: e7[1], button: 'left', buttons, clickCount: 1, pointerType: 'pen', force: 0.5 });
    await drag('mousePressed', 0, 1); await drag('mouseMoved', 20, 1); await touch('touchStart', [palm[0]]); await touch('touchStart', palm); await touch('touchMove', [palm[0], [palm[1][0] + 30, palm[1][1] + 30]]);
    for (const by of [30, 45, 60]) { await drag('mouseMoved', by, 1); await sleep(16); } await drag('mouseReleased', 60, 0); await touch('touchEnd', []); await sleep(300);
    check(near(await kept('wide'), Math.min(d7.w + 60, most)), `${name}: a hand that comes down while the Pencil pulls its edge does not take it (${d7.w} to ${await kept('wide')})`); await sleep(500); await stepTo(b => b.w === 202);
  }
  if (w > 800 && h > w) { // A hand has pulled the large one shorter and stays down: as the Pencil lands, the page under it does not move.
    await stepTo(b => b.big); const at = mid(await g.ev(`(() => { const r = document.querySelector('.dir-reader-tube-pull').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`)), was = await page();
    await touch('touchStart', [at]); for (let n = 1; n < 5; n++) { await touch('touchMove', [[at[0], at[1] - n * 20]]); await sleep(16); } await sleep(400);
    const pulled = await page(), pen = (type, buttons) => g.send('Input.dispatchMouseEvent', { type, x: w * 0.4, y: h * 0.75, button: 'left', buttons, clickCount: 1, pointerType: 'pen', force: 0.5 });
    await pen('mousePressed', 1); await sleep(400); const landed = await page(); await pen('mouseReleased', 0); await touch('touchEnd', []); await sleep(300);
    check(pulled !== was && landed === pulled, `${name}: a hand on the large one's handle, and the Pencil lands: the page stays where it is`);
    await sleep(600); await pen('mousePressed', 1); await pen('mouseReleased', 0); const h8 = mid(await g.ev(`(() => { const r = document.querySelector('.dir-reader-tube-pull').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`)); await touch('touchStart', [h8]); await sleep(40); await touch('touchEnd', []); await sleep(700);
    check(await g.ev(`document.activeElement?.getAttribute('role') !== 'separator'`), `${name}: a palm that taps the large one's handle after the Pencil does not get the keys`); await stepTo(b => b.w === 202);
  }
  await g.shot(`size-marking-${w}x${h}`); check(!d.out, `${name}: marking, the smallest has a place to stand`);
  if (w > 1100) { // What went wrong, said above the video, takes more lines in a narrower window: with little room it is one size and stays at it.
    await g.tap('Done'); await sleep(500); await bars();
    await g.ev(`document.querySelector('.dir-reader-tube-edge').focus()`); for (let n = 0; n < 23; n++) await g.key('ArrowUp');
    await g.ev(`window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.youtube-nocookie.com', source: document.querySelector('.dir-reader-tube-box > iframe').contentWindow, data: JSON.stringify({ event: 'onError', info: 150 }) }))`);
    await bars(); await g.tap('More'); await sleep(500); await g.ev(`[...document.querySelectorAll('button')].find(b => /^Piano/.test(b.textContent.trim())).click()`); await sleep(1000);
    const piano = () => g.ev(`(() => { const r = [...document.querySelectorAll('.dir-reader-piano-head *')].find(b => /Move/.test(b.getAttribute('aria-label') ?? '')).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, document.querySelector('.dir-reader-piano').getBoundingClientRect().y]; })()`);
    // A finger on the piano's header, taken for the pinch a moment later: the piano lets go of it, and can be dragged after.
    await toEnd('b'); const head = await g.ev(`(() => { const r = document.querySelector('.dir-reader-piano-head').getBoundingClientRect(), b = document.querySelector('.dir-reader-tube-box').getBoundingClientRect(); for (let x = b.x; x < b.right; x += 6) { const on = document.elementFromPoint(x, r.y + 24); if (on?.closest('.dir-reader-piano-head') && !on.closest('button')) return [x, r.y + 24]; } return null; })()`), e9 = mid((await box()).edge);
    check(!!head, `${name}: the piano's header is just under it`);
    if (head) { await touch('touchStart', [head]); await touch('touchStart', [head, e9]); await touch('touchMove', [head, [e9[0], e9[1] - 12]]); await touch('touchEnd', []); await sleep(500); }
    const moves = []; let at = await piano();
    for (let to = 424; to >= 376; to -= 8) {
      await touch('touchStart', [at]); for (let n = 1; n <= 5; n++) { await touch('touchMove', [[at[0], at[1] + (to - at[2]) * n / 5]]); await sleep(30); } await sleep(120); await touch('touchEnd', []); await sleep(250);
      moves.push(await g.ev(`new Promise(r => { let n = 0; const o = new MutationObserver(l => { n += l.length; }); o.observe(document.querySelector('.dir-reader-tube'), { attributes: true, attributeFilter: ['style'] }); setTimeout(() => { o.disconnect(); r(n); }, 300); })`)); at = await piano();
    }
    check(await g.ev(`document.querySelector('.dir-reader-tube-wrong').offsetHeight > 40`) && at[2] < 384 && moves.every(n => n < 3), `${name}: over the piano with an error showing, it settles wherever the piano stands (${moves}; ${Math.round(at[2])})`);
  }
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`); await g.done();
};
const sizes = async () => { for (const some of [[[834, 1194], [1194, 834], [744, 1133], [375, 812], [667, 375]], [[1133, 744], [320, 568], [568, 320], [375, 667], [844, 390], [440, 956]]]) await Promise.all(some.filter(([w, h]) => !arg('--size') || arg('--size') === `${w}x${h}`).map(([w, h]) => sizeOf(w, h))); };

const readers = async () => { for (const two of [[[320, 568], [375, 812]], [[568, 320], [667, 375]], [[834, 1194], [1194, 834]]]) await Promise.all(two.map(([w, h]) => inReader(w, h))); };

try {
  for (let i = 0; i < 200 && !(await fetch(`${base}/scripts/reader-sounds-harness.html`).then(r => r.ok, () => false)); i++) await sleep(200);
  // One page first, so the dev server has built what the others ask for.
  await (await open('empty')).done();
  const only = arg('--only');
  if (only) { await ({ plays, stages, counts, alongs, passages, edits, keys, looks, shares, tube, took, sizes, readers })[only](); throw null; }
  await Promise.all([plays(), stages(), edits(), keys()]);
  await Promise.all([counts(), alongs(), passages()]);
  await Promise.all([looks(), shares()]);
  // The reader is slow to draw: two at a time.
  await tube(); await took(); await sizes(); // one after the other: tube hears every request of this browser
  await readers();
} catch (e) { if (e) check(false, String(e?.stack ?? e)); }
await new Promise(r => { p.once('exit', r); p.kill('SIGKILL'); });
if (server) process.kill(-server.pid);
rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-sounds browser check: ok');
process.exit(failed ? 1 : 0);
