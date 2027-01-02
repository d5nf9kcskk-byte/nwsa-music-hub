#!/usr/bin/env node
/**
 * A player's own takes (#reader-takes) in a real Chrome, with a made-up microphone that hums 440 Hz:
 * the card, the recorder, the database and the player themselves, on scripts/reader-takes-harness.html.
 * By hand, on a Mac with Chrome; about a minute; nothing is sent anywhere.
 *
 *   node scripts/reader-takes.browser-check.mjs            # starts its own dev server
 *
 * It kills the browser in the middle of a take and opens it again; hides the app; takes the microphone
 * away; fills the disk; signs in as somebody else; redoes a take after listening to one; and measures
 * the pitch that really comes out. It is not an iPad: see docs/reader-takes.md for what only one can say.
 */
import { PAST_FRONT } from './reader-past-front.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const dir = mkdtempSync(join(tmpdir(), 'takes-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

// Ten seconds of a hummed A, mono 48 kHz: what the made-up microphone hears, over and over.
const RATE = 48_000, wav = Buffer.alloc(44 + RATE * 20);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + RATE * 20, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(RATE * 20, 40);
for (let i = 0; i < RATE * 10; i++) wav.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * 440 * i / RATE)), 44 + i * 2);
writeFileSync(join(dir, 'a.wav'), wav);

async function chrome(profile, ...more) {
  const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--disable-features=AudioServiceSandbox', '--remote-debugging-pipe', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${join(dir, 'a.wav')}`, `--user-data-dir=${join(dir, profile)}`, ...more, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let id = 0, buf = '';
  const wait = new Map(), subs = [];
  p.stdio[3].on('error', () => {});
  p.stdio[4].setEncoding('utf8').on('data', d => {
    buf += d;
    for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else subs.forEach(f => f(m)); }
  });
  const send = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });
  const open = async (url, ready = 'window.t && document.getElementById("open")') => {
    const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
    const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
    const errors = [], api = { yes: true }; // yes: false says no to the question about recordings alone
    subs.push(m => { if (m.sessionId === sessionId && m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
    await send('Runtime.enable', {}, sessionId);
    const ev = async expression => {
      const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Page.enable', {}, sessionId);
    await send('Page.navigate', { url }, sessionId);
    const until = async (what, ms = 15_000) => { for (let t = 0; t < ms; t += 100) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(100); } console.log(`     waited in vain for ${what}: ${await ev('document.body.innerText').catch(() => '')}`); return false; };
    await until(ready, 40_000);
    return Object.assign(api, { ev, until, errors, targetId, cdp: (m, x) => send(m, x, sessionId), click: name => ev(`[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim() === ${JSON.stringify(name)}).click()`) });
  };
  return { open, send, gone: () => new Promise(r => { p.once('exit', r); p.kill('SIGKILL'); }) };
}
const here = `t.listTakes(t.uid).then(l => l.length)`;
/** Open the card, press Record, wait out the count and `s` more seconds. */
const play = async (page, s) => { await page.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); await page.click('Record'); await page.until(`document.querySelector('[role=status]')?.textContent === 'Recording.'`); await sleep(s * 1000); };
const finished = page => page.until(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Save') && document.querySelector('[aria-label="Play"]:not(:disabled)')`);
/** The newest take, decoded: how long it sounds, and how loud. */
const newest = `(async () => { const [k] = await t.listTakes(t.uid); if (!k) return 'null'; const b = await t.takeBlob(k), d = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await b.arrayBuffer()); let m = 0; for (const v of d.getChannelData(0)) m = Math.max(m, Math.abs(v)); return JSON.stringify({ ...k, s: d.duration, m, on: document.getElementById('list').textContent }); })()`;
/** The loudest tone coming out of the pitch worklet, in hertz. */
const LISTEN = `(() => { window.els = []; const A = window.Audio; window.Audio = function (...a) { const e = new A(...a); els.push(e); return e; }; const real = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { if (to === this.context.destination) { const a = this.context.createAnalyser(); a.fftSize = 32768; a.smoothingTimeConstant = 0; real.call(this, a); window.ear = a; } return real.call(this, to, ...r); }; })()`;
const TONE = `(() => { const f = new Float32Array(ear.frequencyBinCount); ear.getFloatFrequencyData(f); let k = 0; f.forEach((v, i) => { if (v > f[k]) k = i; }); return f[k] > -60 ? k * ear.context.sampleRate / ear.fftSize : 0; })()`;

const EAR = `(() => { const f = new Float32Array(ear.fftSize); ear.getFloatTimeDomainData(f); let m = 0, bad = 0; for (const x of f) { m = Math.max(m, Math.abs(x)); bad += isNaN(x); } return [ear.context.state, ear.context.currentTime, m, bad].join(); })()`;

const port = 5300 + Math.floor(Math.random() * 500), url = `http://localhost:${port}/scripts/reader-takes-harness.html?`;
const server = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });

const crash = async () => {
  let c = await chrome('crash'), p = await c.open(`${url}&open`);
  await play(p, 4.5);
  const before = 3000 + 4500; // the count, and what was played after it
  await c.gone();
  c = await chrome('crash'); p = await c.open(url);
  const got = JSON.parse(await p.ev(newest));
  check(got && got.ms > before - 2400 && got.s * 1000 > before - 2400 && got.m > 0.05, `the browser killed in the middle of a take: ${got?.s?.toFixed(1)} s of it is still here, as loud as ${got?.m?.toFixed(2)} (${got?.type}, of ${before / 1000} s)`);
  check(got && Math.abs(got.offsetMs - 2900) < 150, `where the music starts is known: ${got?.offsetMs} ms`);
  const other = await c.open(`${url}&uid=uidB`);
  check(await other.ev(here) === 0 && !(await other.ev('document.getElementById("list").textContent')), 'another account on this device sees no take');
  await p.ev(`import('/src/director/member/partStore.ts').then(m => m.clearParts())`);
  check(await p.ev(here) === 1, 'the parts\' clear-out (a lost sign-in) leaves the takes alone');
  check(!p.errors.length && !other.errors.length, `no errors ${p.errors} ${other.errors}`);
  await c.gone();
};
const cut = async () => {
  const c = await chrome('cut'), p = await c.open(`${url}&open`);
  await play(p, 1);
  const { result: { targetId } } = await c.send('Target.createTarget', { url: 'about:blank' });
  await c.send('Target.activateTarget', { targetId });
  let hidden = await p.ev('document.hidden');
  if (!hidden) { await p.ev(`Object.defineProperty(document, 'hidden', { get: () => window.hid ?? true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); 1`); hidden = 'said so'; }
  await finished(p);
  check(await p.ev(here) === 1 && /left the app/.test(await p.ev('document.body.innerText')), `the app hidden (${hidden === true ? 'really' : 'told so'}): stopped, kept, and said`);
  await c.send('Target.closeTarget', { targetId });
  await c.send('Target.activateTarget', { targetId: p.targetId });
  await p.ev(`window.hid = false; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async o => (window.mic = await g(o)); 1`);
  // A call, in the middle of a Redo: both the old take and the piece of the new one stay.
  await p.click('Redo');
  await play(p, 1);
  await p.ev(`mic.getTracks()[0].dispatchEvent(new Event('mute')); 1`);
  await finished(p);
  check(await p.ev(here) === 2 && /a call, the tuner or another app/.test(await p.ev('document.body.innerText')), 'a call during Redo: the old take and the new piece are both kept');
  check(await p.ev(`mic.getTracks().every(x => x.readyState === 'ended')`), 'and the microphone is let go');
  // "Keep the one I have" while the microphone is still opening.
  await p.ev(`window.slow = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async o => { await new Promise(r => setTimeout(r, 1200)); return slow(o); }; 1`);
  await p.click('Redo');
  await p.click('Keep the one I have');
  await sleep(1800);
  check(await finished(p) && await p.ev(`mic.getTracks().every(x => x.readyState === 'ended')`), 'the old take kept while the microphone was opening: it stays on screen, and the microphone is let go');
  await p.ev('navigator.mediaDevices.getUserMedia = slow; 1');
  // A microphone that sends nothing: said while it can still be put right.
  await p.ev(`const gum = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), d = c.createMediaStreamDestination(); g.gain.value = 0; o.connect(g).connect(d); o.start(); await c.resume(); return d.stream; }; window.back = () => { navigator.mediaDevices.getUserMedia = gum; }; 1`);
  await p.click('Redo');
  await play(p, 1.8);
  check(/No sound is coming/.test(await p.ev('document.body.innerText')), 'a silent microphone is said a moment after the count, while it can still be put right');
  await p.click('Stop recording');
  await finished(p);
  check(await p.ev(here) === 3 && /No sound came/.test(await p.ev('document.body.innerText')), 'and said again on the finished take; the good ones are still there');
  // Where the beginning of a take cannot be read (Safari may be one), the whole take is; where neither can, that is said.
  await p.ev(`window.dec = OfflineAudioContext.prototype.decodeAudioData; window.reads = 0; OfflineAudioContext.prototype.decodeAudioData = function (b) { return ++reads === 1 ? Promise.reject(new Error('part')) : dec.call(this, b); }; 1`);
  await p.click('Redo'); await play(p, 1.8); await p.click('Stop recording'); await finished(p);
  check(await p.ev('reads') === 2 && /No sound came/.test(await p.ev('document.body.innerText')), 'a beginning that cannot be read: the whole take is, and its silence is said');
  await p.ev(`OfflineAudioContext.prototype.decodeAudioData = () => Promise.reject(new Error('none')); 1`);
  await p.click('Redo'); await play(p, 1.8); await p.click('Stop recording'); await finished(p);
  check(/could not check that there is sound/.test(await p.ev('document.body.innerText')), 'a device that can read neither says so, and to listen first');
  await p.ev('OfflineAudioContext.prototype.decodeAudioData = dec; back()');
  // A full disk.
  await p.click('Redo');
  await play(p, 2.5);
  await p.ev(`const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (window.full) throw new DOMException('no room', 'QuotaExceededError'); return put.apply(this, a); }; window.full = true; 1`);
  await finished(p);
  const [n, s] = JSON.parse(await p.ev(`t.listTakes(t.uid).then(async l => JSON.stringify([l.length, (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await t.takeBlob(l[0])).arrayBuffer())).duration]))`));
  check(n === 6 && s > 3 && /would not keep any more/.test(await p.ev('document.body.innerText')), `a full device: it stops and says so, and ${s.toFixed(1)} s is a whole take`);
  check(!p.errors.length, `no errors ${p.errors}`);
  await c.gone();
};
const listen = async webm => {
  const c = await chrome(webm ? 'webm' : 'mp4'), p = await c.open(`${url}&open`), as = webm ? 'WebM' : 'MP4';
  if (webm) await p.ev(`const can = MediaRecorder.isTypeSupported.bind(MediaRecorder); MediaRecorder.isTypeSupported = x => !x.includes('mp4') && can(x); 1`);
  await p.ev(LISTEN);
  await play(p, 4);
  await p.click('Stop recording');
  await finished(p);
  check(await p.ev(`document.activeElement.className.includes('dir-reader-rec')`), `${as}: the keyboard stays in the card when it has ended`);
  await p.click('Speed and pitch');
  const [k] = JSON.parse(await p.ev(`t.listTakes(t.uid).then(l => JSON.stringify(l))`));
  check(k.type.includes(webm ? 'webm' : 'mp4a'), `${as}: recorded as ${k.type}`);
  const at = () => p.ev(`(els.filter(e => e.getAttribute('src')).find(e => !e.paused) ?? els.filter(e => e.getAttribute('src'))[0]).currentTime`);
  check(Math.abs(await at() - k.offsetMs / 1000) < 0.11, `${as}: it opens where the music starts, not at the count`);
  /** How fast the place moves, at a speed. */
  const speed = async rate => { await p.ev(`t.press('Pause'); t.set('Place in the recording', 0); t.tune(${rate}, 0, 0)`); await sleep(150); await p.ev(`t.press('Play')`); await sleep(500); const a = await at(), t0 = Date.now(); await sleep(900); return (await at() - a) / ((Date.now() - t0) / 1000); };
  for (const r of [0.25, 0.5, 1, 2]) { const v = await speed(r); check(Math.abs(v - r) < r * 0.35 + 0.05, `${as}: at ${r}x it moves at ${v.toFixed(2)}x`); }
  check(!(await p.ev('!!window.ear')), `${as}: speed alone never brought in the pitch library`);
  for (const [rate, semis] of [[1, 3], [1, -3], [0.5, 3], [0.25, 0], [2, 3]]) {
    await p.ev(`t.press('Pause'); t.set('Place in the recording', 0); t.tune(${rate}, ${semis}, ${semis ? 0 : 100})`); await sleep(150); await p.ev(`t.press('Play')`);
    await p.until('window.ear');
    await sleep(rate < 0.5 ? 2600 : 1600);
    const hz = await p.ev(TONE), want = 440 * 2 ** ((semis || 1) / 12);
    check(Math.abs(12 * Math.log2(hz / want)) < 0.15, `${as}: ${rate}x, ${semis || '+1'} half steps: ${hz.toFixed(0)} Hz comes out, ${want.toFixed(0)} wanted${hz ? '' : ` (${await p.ev(EAR)})`}`);
  }
  // Back to the plain sound, to its end, then Redo: the second recording must not be empty.
  await p.ev(`t.tune(2, 0, 0)`); await sleep(150); await p.ev(`t.press('Play')`);
  check(await p.until(`document.querySelector('[aria-label="Play"]')`), `${as}: it stops at the end`);
  const redo = async () => { await p.click('Redo'); await play(p, 1.5); await p.click('Stop recording'); await finished(p); };
  await redo();
  check(await p.ev(here) === 2, `${as}: Redo deletes nothing by itself`);
  await p.click('Delete'); await p.click('Cancel');
  check(await p.ev(here) === 2, `${as}: Delete asks first, in the card, and Cancel keeps the take`);
  await p.click('Delete'); await p.click('Delete'); await sleep(300);
  check(await p.ev(here) === 2 && await p.ev(`!!document.querySelector('.dir-reader-rec-ask')`), `${as}: a second tap straight after the first deletes nothing`);
  await sleep(300); await p.click('Delete');
  await sleep(500);
  check(await p.ev(`t.listTakes(t.uid).then(l => l.map(x => x.at).join())`) === String(k.at) && await finished(p), `${as}: the new one deleted: the old one is back on screen`);
  await redo();
  await p.click('Save');
  await sleep(500);
  check(await p.ev(here) === 2, `${as}: Save keeps both takes`);
  const loud = JSON.parse(await p.ev(newest))?.m;
  const [m, ...more] = JSON.parse(await p.ev(`t.listTakes(t.uid).then(l => JSON.stringify(l))`));
  check(m.at !== k.at && more.length === 1 && m.ms - m.offsetMs > 1000 && loud > 0.05, `${as}: Redo after listening: the new take has sound (${loud?.toFixed(2)})`);
  check(!p.errors.length, `no errors ${p.errors}`);
  await c.gone();
};
/** As it stands in the reader: Record in the player bar, the recorder in the tools box, the takes in the list of recordings. Then signing out. */
const screen = async () => {
  const c = await chrome('screen'), p = await c.open(`${url}&tools`), words = () => p.ev('document.body.innerText');
  const all = `t.listTakes('fixture')`, count = () => p.ev(`${all}.then(l => l.length)`), card = `document.querySelector('.dir-part-reader-changes-at:not([data-tool=sounds])')`, title = 'Title of this recording';
  await p.ev(`window.said = []; window.yes = true; window.confirm = w => { said.push(w); return yes; }; window.mics = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async o => { const s = await g(o); mics.push(s); return s; }; Object.defineProperty(navigator, 'audioSession', { value: Object.assign(new EventTarget(), { type: 'auto', state: 'active' }), configurable: true }); 1`);
  check(await p.until(`document.querySelector('.dir-reader-bar [aria-label="Record"]')`) && await p.ev('mics.length') === 0, 'opened: Record in the player bar, and no microphone asked for');
  /** The bar's Record, then the recorder's own. */
  const open = () => p.ev(`document.querySelector('.dir-reader-bar [aria-label="Record"]').click()`), go = secs => play({ ...p, click: () => p.ev(`document.querySelector('.dir-reader-rec-go').click()`) }, secs);
  const record = async secs => { await open(); await go(secs); };
  await record(1.5);
  // Marking starts: the reader shuts its box. The metronome opens over it. The page turns to another piece.
  await p.ev('t.tool(null); 1'); await sleep(400);
  check(await p.ev(`!${card}.hidden && !!document.querySelector('[aria-label="Stop recording"]')`), 'the reader shuts its box while recording: the clock and Stop stay');
  await p.ev('t.tool("metro"); t.turn("part/piece2"); 1'); await sleep(300);
  check(await p.ev(`document.querySelector('.dir-reader-rec').offsetParent === null && !!document.querySelector('.dir-reader-metro')`), 'the metronome opens over it');
  await p.ev('t.tool(null); t.turn(""); 1'); await sleep(900);
  check(await p.ev(`!!document.querySelector('[aria-label="Stop recording"]') && mics.at(-1).getTracks()[0].readyState`) === 'live' && await count() === 1, 'a page with no music: the recording goes on');
  await p.click('Stop recording');
  await finished(p);
  check(/Save/.test(await words()), 'and it ends there with its take on the card');
  await p.ev('t.turn("part/piece2"); 1');
  // Redo with the box shut: the card stays, and says what came of it.
  await p.click('Redo'); await sleep(500);
  check(await p.ev(`!${card}.hidden && !!document.querySelector('.dir-reader-rec-go')`), 'Redo after marking began: the recorder is still there');
  await p.ev('t.tool("tuner"); 1'); await sleep(900);
  check(await p.ev(`mics.at(-2).getTracks()[0].readyState === 'ended' && mics.at(-1).getTracks()[0].readyState === 'live' && navigator.audioSession.type`) === 'play-and-record', 'the tuner opened over a waiting recorder: it lets go');
  await p.ev('t.tool("takes"); 1'); await sleep(400);
  check(/The tuner took the microphone/.test(await words()), 'and says why it is not ready');
  await p.click('Keep the one I have'); await finished(p);
  await p.ev(`t.set('${title}', 'typed by mistake'); document.querySelector('[aria-label="${title}"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`);
  check(await p.ev(`document.querySelector('[aria-label="${title}"]').value`) === '', 'Escape in the name takes back what was typed');
  await p.ev(`document.querySelector('[aria-label="${title}"]').focus(); t.set('${title}', '  Slow: 1/2 '); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 1`); await sleep(200);
  check(await p.ev(`document.activeElement.className.includes('dir-reader-rec')`), 'Enter leaves the keys in the card, not on the page');
  // By a real press, as a finger's: the card takes the keys back after one, but not from a box to type in, nor from Cancel.
  const press = async what => {
    await sleep(300);
    const [x, y] = await p.ev(`(() => { const r = (${what}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    await sleep(200);
  };
  await press(`document.querySelector('[aria-label="${title}"]')`); await p.cdp('Input.insertText', { text: 'z' }); await sleep(200);
  check(await p.ev(`document.activeElement.getAttribute('aria-label')`) === title, 'a press on the take\'s title box leaves the keys in it');
  await p.ev(`t.set('${title}', 'Slow: 1/2'); 1`);
  await press(`document.querySelector('.dir-reader-rec-drop')`);
  const asks = await p.ev(`!!document.querySelector('.dir-reader-rec-ask')`);
  for (const type of ['rawKeyDown', 'keyUp']) await p.cdp('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(300);
  check(asks && await p.ev(`!document.querySelector('.dir-reader-rec-ask') && !!document.querySelector('.dir-reader-rec-drop') && !${card}.hidden`), 'Escape after a press on Delete shuts the question, and the card stays');
  await p.click('Save');
  await sleep(500);
  const [k] = JSON.parse(await p.ev(`${all}.then(l => JSON.stringify(l))`));
  check(k.name === 'Slow: 1/2' && k.piece === 'part/piece1' && k.ms > 3000 && await count() === 1, `one take, named, of the piece it was begun on: ${k.name}, ${k.piece}`);
  check(await p.until(`document.querySelector('[aria-label="Recordings"]') && document.body.innerText.includes('On your other pieces (1)')`), 'Save opens the list of recordings; on this other piece it is under the other pieces');
  await p.ev('t.turn("part/piece1"); 1');
  const row = `[aria-label^="Play Slow: 1/2,"]`;
  await p.until(`document.querySelector('${row}')`);
  await p.ev(`document.querySelector('${row}').click(); dispatchEvent(new Event('hub:mic-taken')); 1`); await sleep(1200);
  check(await p.ev(`!!document.querySelector('${row}') && !document.querySelector('.dir-reader-bar [aria-label="Pause"]')`), 'the microphone opens while a sound is still being read: it never starts');
  await p.ev(`document.querySelector('${row}').click()`);
  check(await p.until(`document.querySelector('[aria-label^="Pause Slow: 1/2,"]') && Number(document.querySelector('[aria-label="Place in Slow: 1/2"]').value) > 0`), 'one tap in the list plays it, in the one player bar');
  // The recorder opens while it plays: it stops, and the name typed for a failed write is said.
  await open(); await sleep(500);
  check(await p.ev(`!document.querySelector('.dir-reader-bar [aria-label="Pause"]')`), 'opening the recorder stops what was playing');
  await go(0.6);
  await p.ev('t.tool("tuner"); 1');
  await sleep(1500);
  check(await count() === 2 && await p.ev(`mics.at(-2).getTracks()[0].readyState === 'ended' && navigator.audioSession.type`) === 'play-and-record', 'the tuner opened in the middle of a take: the take ends and is kept, and the tuner hears');
  await p.ev('t.tool("takes"); 1'); await finished(p);
  await p.ev(`window.put0 = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { const r = put0.apply(this, a); this.transaction.abort(); return r; }; document.querySelector('[aria-label="${title}"]').focus(); t.set('${title}', 'lost'); 1`); await sleep(100);
  await p.ev(`document.activeElement.blur(); 1`); await sleep(500);
  check(/did not keep the name/.test(await words()), 'a name the device refuses is said');
  await p.ev('IDBObjectStore.prototype.put = put0; 1');
  await p.click('Save'); await sleep(400);
  check(await p.ev(`${all}.then(l => l.some(x => x.name === 'lost'))`), 'and tried again on the way out');
  await p.ev('t.sounds(""); 1'); await sleep(300);
  // Concert mode in the middle of a take.
  await record(0.6);
  await p.ev('t.concert(true); 1'); await sleep(900);
  check(await count() === 3 && await p.ev(`${card}.hidden && mics.at(-1).getTracks()[0].readyState === 'ended'`), 'concert mode ends it, keeps it, and shows nothing');
  await p.ev('t.concert(false); 1');
  // Signing out.
  await p.ev(`t.putSound({ uid: 'other', piece: 'part/piece1', at: 5, type: 'audio/mp4', offsetMs: 0, ms: 9 }, 0, new ArrayBuffer(9))`);
  check(await p.ev(`t.askTakes({ email: 'fixture' }, w => { said.push(w); return false; }).then(r => r === null)`) && await count() === 3 && /deletes the 3 recordings/.test(await p.ev('said.at(-1)')), 'sign-out says how many go; Cancel stays signed in and deletes nothing');
  check(await p.ev(`t.askTakes({ email: 'fixture' }, () => true).then(async r => { const before = (await t.listTakes('fixture')).length; return before === 3 && await r() && !(await t.listTakes('fixture')).length && (await t.listTakes('other')).length === 1; })`), 'Yes deletes nothing until told it is signed out; then all of theirs, and nobody else\'s');
  check(await p.ev(`(async () => { const n = said.length; const r = await t.askTakes({ email: 'fixture' }, w => { said.push(w); return true; }); return said.length === n && await r(); })()`), 'with none, no question');
  check(!p.errors.length, `no errors ${p.errors}`);
  await c.gone();
};
/** The reader itself, at one size: its Record button, where the recorder's card stands, and marking in the middle of a take. SHOTS=<folder> keeps pictures. */
const inReader = async (w, h) => {
  const name = `reader ${w} by ${h}:`, c = await chrome(`reader-${w}`), p = await c.open(`http://localhost:${port}/director?role=member`, 'document.body');
  try {
  await p.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const btn = n => `[...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`, tap = async n => { if (!await p.until(btn(n), 30_000)) throw new Error(`${name} no button ${n}`); await p.ev(`${btn(n)}.click()`); };
  const shot = async n => { if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, `${w}-${n}.png`), Buffer.from((await p.cdp('Page.captureScreenshot')).result.data, 'base64')); };
  const over = (a, b) => p.ev(`(() => { const [x, y] = [${JSON.stringify(a)}, ${JSON.stringify(b)}].map(q => document.querySelector(q)?.getBoundingClientRect()); return !x || !y ? 'missing' : x.top < 0 || x.left < 0 || x.right > innerWidth || x.bottom > innerHeight ? 'off the screen' : x.bottom > y.top && x.top < y.bottom && x.right > y.left && x.left < y.right ? 'over it' : ''; })()`);
  const CARD = '[data-tool=takes] > *', FOOT = '.dir-part-reader-foot';
  await tap('Open all my music'); await p.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await p.ev(PAST_FRONT); await tap('Recordings of this piece'); await p.until(btn('Add recordings')); await sleep(400);
  check(await p.ev(`!!document.querySelector('[data-tool=sounds] [aria-label=Record]') && !!document.querySelector('.dir-reader-bar [aria-label=Record]').offsetWidth`), `${name} Record is in the list and in the bar`);
  await shot('list');
  await p.ev(`document.querySelector('[data-tool=sounds] [aria-label=Record]').click()`);
  await p.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); await sleep(500); await shot('ready');
  const tip = await p.ev(`(() => { const m = document.querySelector('.dir-part-reader-recs').getBoundingClientRect(), k = document.querySelector('${CARD}'), r = k.getBoundingClientRect(); return Math.round(Math.abs(r.left + parseFloat(getComputedStyle(k, '::after').left) + 8 - (m.left + m.right) / 2)); })()`);
  // On a phone it is as wide as the screen, so it stands over the tools too (#reader-pills), too far from its button for a tip.
  if (w <= 640 && h > 500) check(await over(CARD, '.dir-part-reader-footright') === '' && await p.ev(`getComputedStyle(document.querySelector('${CARD}'), '::after').display === 'none'`), `${name} the recorder stands above the tools ${await over(CARD, '.dir-part-reader-footright')}`);
  else check(await over(CARD, FOOT) === '' && tip < 14, `${name} the recorder stands above the foot, its tip at the button ${await over(CARD, FOOT)} (${tip} px off)`);
  const screen = () => p.ev(`(() => { const at = q => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && [r.left, r.top, r.right, r.bottom].map(Math.round); }, see = q => { const e = document.querySelector(q); return !!e && getComputedStyle(e).visibility === 'visible'; }; return { card: at('${CARD}'), foot: at('${FOOT}'), count: at('.dir-reader-tool-big[data-count]'), head: see('.dir-part-reader-head'), float: see('.dir-part-reader-float'), strip: see('.dir-part-reader-scrub'), w: innerWidth, h: innerHeight, rec: document.querySelector('.dir-reader-rec-word')?.offsetWidth > 0 }; })()`);
  await p.click('Record'); await p.until(`document.querySelector('.dir-reader-tool-big[data-count]')`); const counts = await screen(); await shot('counts');
  check(counts.count && counts.count[0] === 0 && counts.count[1] === 0 && counts.count[2] === counts.w && counts.count[3] === counts.h, `${name} 3, 2, 1 stands large over the whole page (${counts.count})`);
  await p.until(`document.querySelector('.dir-reader-rec-go[data-on]') && document.body.innerText.includes('Recording.')`);
  const now = await screen(); await shot('recording');
  check(!now.head && !now.float && now.rec && now.card[0] === 0 && now.card[2] === now.w && now.card[3] === now.h && Math.abs(now.card[1] - now.foot[1]) <= 1, `${name} recording: the bars are away and the foot is the clock, REC and Stop (${now.card} on ${now.foot})`);
  const esc = `(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 1`;
  await tap('Recordings of this piece'); await sleep(300); await p.ev(esc); await sleep(200); await p.ev(esc); await sleep(500);
  check(await p.ev(`!document.querySelector('[data-tool=sounds]') && !!document.querySelector('[aria-label="Stop recording"]')?.offsetWidth`), `${name} the note button and Escape twice in the middle of a take: Stop is still there, with nothing over it`);
  await tap('Mark this part'); await p.until(`document.querySelector('.dir-part-reader-tools')`); await sleep(500); await shot('marking');
  const mark = await over(CARD, '.dir-part-reader-tools');
  check(await p.ev(`!!document.querySelector('[aria-label="Stop recording"]')?.offsetWidth`) && mark === '', `${name} marking in the middle of a take: it goes on, Stop is there, and the marking bar is free ${mark}`);
  await p.click('Stop recording'); await finished(p); await sleep(300); await shot('took-marking');
  const top = await over(CARD, '.dir-part-reader-tools'); check(top === '', `${name} the finished take fits while they mark ${top}`);
  await tap('Done'); await sleep(300); await shot('took');
  const took = await screen(), [l, t, r, b] = took.card;
  check(Math.abs(l + r - took.w) < 4 && Math.abs(t + b - took.h) < 4 && t >= 0 && b <= took.h && took.head && await p.ev(`document.elementFromPoint(${Math.max(2, l - 6)}, 4).dataset.tool === 'takes'`), `${name} the finished take is in the middle of a dimmed page (${took.card})`);
  await p.click('Save'); await tap('Play Take'); await p.until(btn('Pause')); await sleep(500); await shot('plays');
  const bar = JSON.parse(await p.ev(`JSON.stringify({ rec: !!document.querySelector('.dir-reader-bar [aria-label=Record]').offsetWidth, room: Math.round(document.querySelector('.dir-reader-bar .dir-reader-slider').getBoundingClientRect().width), over: document.querySelector('${FOOT}').scrollWidth - document.querySelector('${FOOT}').clientWidth, off: [...document.querySelectorAll('${FOOT} button')].some(b => b.offsetWidth && b.getBoundingClientRect().right > innerWidth) })`));
  check(bar.rec && bar.room >= (w < 375 ? 210 : w <= 520 ? 270 : 160) && !bar.over && !bar.off, `${name} it plays: a timeline ${bar.room} px wide, Record ${bar.rec ? 'there' : 'missing'}, all of the foot on the screen`);
  await tap('Metronome, '); await sleep(500); await shot('metro');
  check(await over('[data-tool=metro] > *', FOOT) === '', `${name} the metronome stands above the taller foot too ${await over('[data-tool=metro] > *', FOOT)}`);
  check(!p.errors.length, `${name} no errors ${p.errors}`);
  } finally { await c.gone(); }
};
/** What may not lie over a take or take its card away, and where Save and Escape lead, in a book. */
const around = async () => {
  const c = await chrome('around'), p = await c.open(`http://localhost:${port}/director?role=member`, 'document.body');
  try {
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 834, height: 1194, deviceScaleFactor: 1, mobile: false });
    const btn = n => `[...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`, tap = async n => { if (!await p.until(btn(n), 30_000)) throw new Error(`no button ${n}`); await p.ev(`${btn(n)}.click()`); };
    const key = k => p.ev(`(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', code: '${k}', bubbles: true, cancelable: true })); 1`), says = t => `document.body.innerText.includes(${JSON.stringify(t)})`, SWITCH = `document.querySelector('.dir-part-reader-footright [role=switch]')`, CARD = `document.querySelector('[data-tool=takes]:not([hidden]) .dir-reader-rec')`;
    const shown = `!!${SWITCH} && getComputedStyle(${SWITCH}).visibility === 'visible' && (r => ${SWITCH}.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))(${SWITCH}.getBoundingClientRect())`;
    const begin = async () => { await tap('Recordings of this piece'); await p.until(`document.querySelector('[data-tool=sounds] [aria-label=Record]')`); await p.ev(`document.querySelector('[data-tool=sounds] [aria-label=Record]').click()`); await p.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); await p.click('Record'); await p.until(says('Recording.')); await sleep(500); };
    const stop = async () => { await p.click('Stop recording'); await finished(p); await sleep(300); };
    await tap('Open all my music'); await p.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await p.ev(PAST_FRONT); await p.until(btn('Metronome click')); await tap('Metronome click'); await begin();
    const OFF = `document.querySelector('.dir-part-reader').dataset.bars === 'off'`, middle = async () => { for (const type of ['mousePressed', 'mouseReleased']) await p.cdp('Input.dispatchMouseEvent', { type, x: 417, y: 500, button: 'left', clickCount: 1 }); };
    await p.until(OFF, 15_000); await middle();
    check(await p.until(shown, 3000), 'the metronome clicks during a take: a tap on the middle brings its switch, with nothing over it');
    await p.ev(`document.querySelector('.dir-part-reader-metro').click()`); await sleep(300);
    check(await p.ev(`${says('You are recording. Tap Stop first.')} && !!document.querySelector('[aria-label="Stop recording"]')?.offsetWidth`), 'and its tempo opens no card over Stop, and it is said');
    await p.ev(`${SWITCH}.click()`); await sleep(300); if (await p.ev(OFF)) { await middle(); await sleep(300); }
    check(await p.ev(`!(${OFF}) && ${SWITCH}.getAttribute('aria-checked') === 'false' && !(${shown}) && !!document.querySelector('[aria-label="Stop recording"]')?.offsetWidth`), 'one tap stops the click and not the take, and the pill goes with the others');
    const three = type => p.cdp('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [0, 1, 2].map(i => ({ x: 300 + i * 90, y: 500, id: i })) });
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await three('touchStart'); await sleep(60); await three('touchEnd'); await sleep(900);
    check(await p.ev(`!document.querySelector('.crop-mode') && ${says('You are recording. Tap Stop first.')}`), 'three fingers in the middle of a take: Crop does not open over Stop, and it is said');
    const now = `document.querySelector('.dir-part-reader-now').textContent.split(':')[0]`, was = await p.ev(now); for (let n = 0; n < 30 && await p.ev(now) === was; n++) { await key('PageDown'); await sleep(250); }
    await stop(); await p.click('Save'); await sleep(600);
    check(await p.ev(`${now} !== ${JSON.stringify(was)} && ${says('Saved. It is with the recordings of the piece you began it on.')} && !document.querySelector('[data-tool=sounds]')`), 'turned to the next piece: Save says where the recording is, and opens no list without it');
    await begin(); await stop(); await p.click('Play'); await p.ev(`document.querySelector('.dir-part-reader').focus(); 1`); await key('Escape'); await sleep(500);
    check(await p.ev(`!${CARD} && !!document.querySelector('.dir-part-reader')`), 'Escape shuts a finished take, also with the keys outside its card');
    // A note still up on the page about the concert, which takes no marks: the Pencil's try there is answered, and not by the old note again.
    const pen = () => p.ev(`(() => { const c = document.querySelector('.dir-part-reader-page canvas'), r = c.getBoundingClientRect(); for (const [t, d] of [['pointerdown', 0], ['pointermove', 30], ['pointerup', 30]]) c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 77, isPrimary: true, pointerType: 'pen', pressure: 0.5, buttons: t === 'pointerup' ? 0 : 1, clientX: r.x + r.width / 2 + d, clientY: r.y + r.height / 2 }));})()`);
    await begin(); await pen(); await sleep(300); if (!await p.ev(`!!${btn('Done marking')}`)) await tap('Mark'); await p.until(btn('Done marking')); const label = `document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') ?? ''`; for (let n = 0; n < 12 && !await p.ev(`/ page 1 of 1$/.test(${label})`); n++) { await key('PageUp'); await sleep(700); }
    await stop(); await p.click('Save'); await sleep(600); const OLD = 'Saved. It is with', before = await p.ev(says(OLD));
    await pen(); await sleep(300);
    const after = await p.ev(`[...document.querySelectorAll('.dir-part-reader-note')].map(n => n.textContent.trim()).join(' | ')`);
    check(before && await p.ev(`document.querySelector('.dir-part-reader').hasAttribute('data-draw')`) && /Marks go on the music/.test(after) && !after.includes(OLD), `a try to write on the concert's page says why not, in place of the note that was up (${before}, ${after})`);
    check(!p.errors.length, `no errors ${p.errors}`);
  } finally { await c.gone(); }
};
/** A single part, not a book: another part mounts the reader afresh, so it waits for Stop. */
const onePart = async () => {
  const c = await chrome('one-part'), p = await c.open(`http://localhost:${port}/director?role=member`, 'document.body');
  try {
    // The reader's own button first: the page under it has buttons of the same names (Metronome, Tuner).
    const btn = n => `[...document.querySelectorAll('.dir-part-reader button'), ...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`, tap = async n => { if (!await p.until(btn(n), 30_000)) throw new Error(`no button ${n}`); await p.ev(`${btn(n)}.click()`); };
    await p.until(btn('Open all my music'), 30_000);
    await p.ev(`document.querySelectorAll('details').forEach(d => { d.open = true; }); document.querySelector('details .dir-line-item').click(); 1`);
    await tap('Recordings of this piece'); await p.until(`document.querySelector('[data-tool=sounds] [aria-label=Record]')`); await p.ev(`document.querySelector('[data-tool=sounds] [aria-label=Record]').click()`); await p.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`);
    await p.click('Record'); await sleep(3500); await tap('Tuner'); await sleep(500);
    check(await p.ev(`/You are recording. Tap Stop first/.test(document.body.innerText) && !document.querySelector('[data-tool=tuner]')`), 'the tuner does not take the microphone from a take, and it is said');
    await tap('Next piece: '); await sleep(1500);
    check(await p.ev(`/You are recording. Tap Stop first/.test(document.body.innerText) && !!document.querySelector('[aria-label="Stop recording"]')`), 'the next piece waits while a take goes on, and says why');
    await p.click('Stop recording'); await finished(p); check(await p.ev(`!/You are recording/.test(document.body.innerText)`), 'the word on it goes when the take ends'); const was = await p.ev(`document.querySelector('.dir-part-reader').getAttribute('aria-label')`);
    await tap('Next piece: '); await sleep(1500);
    check(await p.ev(`/Save or delete your recording first/.test(document.body.innerText) && !!document.querySelector('.dir-reader-rec[data-phase="took"]')`), 'a finished take keeps its card, and how it ended, from a pedal that asks for the next piece');
    await p.click('Save'); await p.until(`document.querySelector('[data-tool=sounds]')`);
    await tap('Next piece: '); check(await p.until(`document.querySelector('.dir-part-reader') && document.querySelector('.dir-part-reader').getAttribute('aria-label') !== ${JSON.stringify(was)}`), 'and opens once it is saved'); await p.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1500);
    await p.ev(`const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (a[0]?.byteLength || a[0] instanceof Blob || a[0]?.offsetMs !== undefined) throw new DOMException('no room', 'QuotaExceededError'); return put.apply(this, a); }; 1`);
    await tap('Recordings of this piece'); await p.until(`document.querySelector('[data-tool=sounds] [aria-label=Record]')`); await p.ev(`document.querySelector('[data-tool=sounds] [aria-label=Record]').click()`); await p.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`);
    await p.click('Record'); check(await p.until(`/Nothing was kept/.test(document.body.innerText)`, 15_000), 'a full device: nothing of it is kept, and the card says so'); const now = await p.ev(`document.querySelector('.dir-part-reader').getAttribute('aria-label')`);
    await tap('Previous piece: '); await sleep(1500);
    check(await p.ev(`/Close the recording card first/.test(document.body.innerText) && document.querySelector('.dir-part-reader').getAttribute('aria-label') === ${JSON.stringify(now)}`), 'and another piece waits until that was read');
    await tap('Try again'); check(await p.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)') && !/Nothing was kept/.test(document.body.innerText)`), 'Try again: what was said of the last one goes');
    check(!p.errors.length, `no errors ${p.errors}`);
  } finally { await c.gone(); }
};
/** The Hub itself, its own Sign out button and the real sign-in library: signed in from what the device kept, with every address but this Mac's shut off. */
const signOut = async () => {
  const at = port + 1, home = `http://localhost:${at}/director`, KEY = 'made-up-key', b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), hour = Math.floor(Date.now() / 1000) + 3600;
  const hub = spawn('npx', ['vite', '--port', String(at), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '', VITE_FIREBASE_API_KEY: KEY, VITE_FIREBASE_PROJECT_ID: 'demo-takes', VITE_FIREBASE_AUTH_DOMAIN: 'localhost', VITE_FIREBASE_STORAGE_BUCKET: 'demo-takes', VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_MESSAGING_SENDER_ID: '1' }, stdio: 'ignore', detached: true });
  const c = await chrome('signout', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost');
  try {
    for (let i = 0; i < 100 && !(await fetch(home).then(r => r.ok, () => false)); i++) await sleep(200);
    const user = { uid: 'u1', email: 'Player@example.com', emailVerified: true, isAnonymous: false, providerData: [], createdAt: '1', lastLoginAt: '1', apiKey: KEY, appName: '[DEFAULT]', stsTokenManager: { refreshToken: 'r', expirationTime: hour * 1000, accessToken: `${b64({ alg: 'none' })}.${b64({ sub: 'u1', user_id: 'u1', email: 'player@example.com', email_verified: true, exp: hour, iat: hour - 3600, auth_time: hour - 3600, firebase: { sign_in_provider: 'google.com', identities: {} } })}.x` } };
    const p = await c.open(`http://localhost:${at}/scripts/reader-takes-harness.html?`), store = `import('/src/director/member/takeStore.ts')`, left = who => p.ev(`${store}.then(s => s.listTakes('${who}')).then(l => l.length)`);
    const kept = `new Promise(r => { const q = indexedDB.open('firebaseLocalStorageDb', 1); q.onupgradeneeded = () => q.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' }); q.onsuccess = () => r(q.result); })`;
    const signedIn = () => p.ev(`${kept}.then(d => new Promise(r => { const q = d.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); q.onsuccess = () => { d.close(); r(q.result.some(x => x.fbase_key.startsWith('firebase:authUser') && x.value)); }; }))`);
    await p.ev(`(async () => { const s = await ${store}; for (const [uid, at] of [['player@example.com', 1], ['player@example.com', 2], ['other@example.com', 3]]) await s.putSound({ uid, piece: 'part/a', at, type: 'audio/mp4', offsetMs: 0, ms: 9 }, 0, new ArrayBuffer(9));
      const d = await ${kept}; await new Promise(r => { const x = d.transaction('firebaseLocalStorage', 'readwrite'); x.objectStore('firebaseLocalStorage').put({ fbase_key: 'firebase:authUser:${KEY}:[DEFAULT]', value: ${JSON.stringify(user)} }); x.oncomplete = r; }); d.close(); localStorage.setItem('hub.memberUid', 'u1'); })()`);
    const button = `[...document.querySelectorAll('button')].find(b => /^Sign out/.test((b.getAttribute('aria-label') ?? b.textContent).trim()))`;
    /** Open the Hub, press Sign out, answer every question of the Hub's own (#own-question), and wait for the page to load again (or not, on Cancel). */
    let asked = [];
    const press = async (yes, before = '1') => {
      await p.ev(`location.href = ${JSON.stringify(home)}; 1`); await sleep(500);
      await p.until(button, 40_000);
      await p.ev(`${before}; window.old = 1; sessionStorage.asked = '[]'; { let was; setInterval(() => { const b = document.querySelector('.hub-ask'); if (!b || b === was) return; was = b; const w = b.getAttribute('aria-label');
        sessionStorage.asked = JSON.stringify([...JSON.parse(sessionStorage.asked), w]); setTimeout(() => [...b.querySelectorAll('button')].at(${yes} || !/deletes/.test(w) ? -1 : 0).click(), 450); }, 50); }`);
      await p.ev(`${button}.click()`);
      if (yes) await p.until('!window.old && document.body', 20_000); else await sleep(3000);
      await sleep(1500);
      asked = JSON.parse(await p.ev('sessionStorage.asked'));
    };
    await press(false);
    check(/deletes the 2 recordings/.test(asked.at(-1)) && await signedIn() && await left('player@example.com') === 2, `the Hub's own Sign out, Cancel at the question about recordings: still signed in, both here`);
    await press(true, `{ const real = IDBObjectStore.prototype.delete; IDBObjectStore.prototype.delete = function (...a) { if (this.name === 'firebaseLocalStorage') throw new DOMException('no', 'UnknownError'); return real.apply(this, a); }; }`);
    check(asked.some(w => /deletes the 2 recordings/.test(w)) && asked.some(w => /could not sign you out/.test(w)) && await signedIn() && await left('player@example.com') === 2, 'a sign-out the device refuses: says so, still signed in, both recordings here');
    await press(true);
    check(asked.some(w => /deletes the 2 recordings/.test(w)) && !await signedIn() && await left('player@example.com') === 0 && await left('other@example.com') === 1, `Yes: signed out, both gone, somebody else's kept`);
    check(!asked.some(w => /did not delete|may still be on it/.test(w)), 'and nothing is said to be left');
  } finally { await c.gone(); try { process.kill(-hub.pid); } catch { /* gone */ } }
};
try {
  for (let i = 0; i < 100 && !(await fetch(url).then(r => r.ok, () => false)); i++) await sleep(200);
  // A dev server that has not served these files yet reloads the page once it knows what they need: not in the middle of a take.
  { const c = await chrome('warm'); await c.open(`${url}&tools`); await sleep(6000); await c.gone(); }
  if (process.argv.includes('--signout')) { await signOut(); throw 0; }
  if (process.argv.includes('--part')) { await onePart(); throw 0; }
  if (process.argv.includes('--around')) { await around(); throw 0; }
  const groups = async list => { for (const some of list) for (const r of await Promise.allSettled(some.map(f => f()))) if (r.status === 'rejected') check(false, r.reason?.stack ?? r.reason); };
  if (process.argv.includes('--reader')) { await groups([[() => inReader(320, 568), () => inReader(375, 812), () => inReader(667, 375)], [() => inReader(834, 1194), () => inReader(1194, 834), onePart], [around]]); throw 0; }
  // Two browsers at a time, no more: this may not be the only thing the Mac is doing.
  await groups([[screen, crash], [cut, () => listen(false)], [() => listen(true)], [signOut, () => inReader(320, 568)], [() => inReader(375, 812), () => inReader(667, 375)], [() => inReader(834, 1194), () => inReader(1194, 834)], [onePart, around]]);
} catch (e) { if (e !== 0) throw e; } finally {
  try { process.kill(-server.pid); } catch { /* gone */ }
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the system clears it */ }
}
console.log(failed ? `${failed} FAILED` : 'takes in Chrome: all OK');
process.exit(failed ? 1 : 0);
