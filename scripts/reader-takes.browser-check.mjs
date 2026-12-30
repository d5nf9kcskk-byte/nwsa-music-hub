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

async function chrome(profile) {
  const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--disable-features=AudioServiceSandbox', '--remote-debugging-pipe', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${join(dir, 'a.wav')}`, `--user-data-dir=${join(dir, profile)}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let id = 0, buf = '';
  const wait = new Map(), subs = [];
  p.stdio[3].on('error', () => {});
  p.stdio[4].setEncoding('utf8').on('data', d => {
    buf += d;
    for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else subs.forEach(f => f(m)); }
  });
  const send = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });
  const open = async url => {
    const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
    const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
    const errors = [];
    subs.push(m => { if (m.sessionId === sessionId && m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
    await send('Runtime.enable', {}, sessionId);
    const ev = async expression => {
      const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Page.navigate', { url }, sessionId);
    const until = async (what, ms = 15_000) => { for (let t = 0; t < ms; t += 100) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(100); } console.log(`     waited in vain for ${what}: ${await ev('document.body.innerText').catch(() => '')}`); return false; };
    await until('window.t && document.getElementById("open")', 40_000);
    return { ev, until, errors, targetId, click: name => ev(`[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim() === ${JSON.stringify(name)}).click()`) };
  };
  return { open, send, gone: () => new Promise(r => { p.once('exit', r); p.kill('SIGKILL'); }) };
}
const here = `t.listTakes(t.uid).then(l => l.length)`;
/** Open the card, press Record, wait out the count and `s` more seconds. */
const play = async (page, s) => { await page.until(`document.querySelector('[aria-label="Record"]:not(:disabled)')`); await page.click('Record'); await page.until(`document.querySelector('[role=status]')?.textContent === 'Recording.'`); await sleep(s * 1000); };
const finished = page => page.until(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Save') && document.querySelector('[aria-label="Play"]:not(:disabled)')`);
/** The newest take, decoded: how long it sounds, and how loud. */
const newest = `(async () => { const [k] = await t.listTakes(t.uid); if (!k) return 'null'; const b = await t.takeBlob(k), d = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await b.arrayBuffer()); let m = 0; for (const v of d.getChannelData(0)) m = Math.max(m, Math.abs(v)); return JSON.stringify({ ...k, s: d.duration, m, on: document.getElementById('list').textContent }); })()`;
/** The loudest tone coming out of the pitch worklet, in hertz. */
const LISTEN = `(() => { const real = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { if (to === this.context.destination) { const a = this.context.createAnalyser(); a.fftSize = 32768; a.smoothingTimeConstant = 0; real.call(this, a); window.ear = a; } return real.call(this, to, ...r); }; })()`;
const TONE = `(() => { const f = new Float32Array(ear.frequencyBinCount); ear.getFloatFrequencyData(f); let k = 0; f.forEach((v, i) => { if (v > f[k]) k = i; }); return f[k] > -60 ? k * ear.context.sampleRate / ear.fftSize : 0; })()`;

const EAR = `(() => { const f = new Float32Array(ear.fftSize); ear.getFloatTimeDomainData(f); let m = 0, bad = 0; for (const x of f) { m = Math.max(m, Math.abs(x)); bad += isNaN(x); } return [ear.context.state, ear.context.currentTime, m, bad].join(); })()`;

const port = 5300 + Math.floor(Math.random() * 500), url = `http://localhost:${port}/scripts/reader-takes-harness.html?bare`;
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
  check(await p.ev(here) === 2 && /a call or another app/.test(await p.ev('document.body.innerText')), 'a call during Redo: the old take and the new piece are both kept');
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
  await p.ev('back()');
  // A full disk.
  await p.click('Redo');
  await play(p, 2.5);
  await p.ev(`const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (window.full) throw new DOMException('no room', 'QuotaExceededError'); return put.apply(this, a); }; window.full = true; 1`);
  await finished(p);
  const [n, s] = JSON.parse(await p.ev(`t.listTakes(t.uid).then(async l => JSON.stringify([l.length, (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await t.takeBlob(l[0])).arrayBuffer())).duration]))`));
  check(n === 4 && s > 3 && /would not keep any more/.test(await p.ev('document.body.innerText')), `a full device: it stops and says so, and ${s.toFixed(1)} s is a whole take`);
  check(!p.errors.length, `no errors ${p.errors}`);
  await c.gone();
};
const listen = async webm => {
  const c = await chrome(webm ? 'webm' : 'mp4'), p = await c.open(`${url.replace('?bare', '?')}&open`), as = webm ? 'WebM' : 'MP4';
  if (webm) await p.ev(`const can = MediaRecorder.isTypeSupported.bind(MediaRecorder); MediaRecorder.isTypeSupported = x => !x.includes('mp4') && can(x); 1`);
  await p.ev(LISTEN);
  await play(p, 4);
  await p.click('Stop recording');
  await finished(p);
  check(await p.ev(`document.activeElement.getAttribute('aria-label')`) === 'Play', `${as}: the keyboard is on Play when it has ended`);
  const [k] = JSON.parse(await p.ev(`t.listTakes(t.uid).then(l => JSON.stringify(l))`));
  check(k.type.includes(webm ? 'webm' : 'mp4a'), `${as}: recorded as ${k.type}`);
  const at = () => p.ev(`Number(document.querySelector('[aria-label="Place in the take"]').value)`);
  check(Math.abs(await at() - k.offsetMs / 1000) < 0.11, `${as}: it opens where the music starts, not at the count`);
  /** How fast the place moves, at a speed. */
  const speed = async rate => { await p.ev(`t.player.pause(); t.player.seek(${k.offsetMs / 1000}); t.player.tune({ rate: ${rate}, semis: 0, cents: 0 }); t.player.play()`); await sleep(500); const a = await at(), t0 = Date.now(); await sleep(900); return (await at() - a) / ((Date.now() - t0) / 1000); };
  for (const r of [0.25, 0.5, 1, 2]) { const v = await speed(r); check(Math.abs(v - r) < r * 0.35 + 0.05, `${as}: at ${r}x it moves at ${v.toFixed(2)}x`); }
  check(!(await p.ev('!!window.ear')), `${as}: speed alone never brought in the pitch library`);
  for (const [rate, semis] of [[1, 3], [1, -3], [0.5, 3], [0.25, 0], [2, 3]]) {
    await p.ev(`t.player.pause(); t.player.seek(${k.offsetMs / 1000}); t.player.repeat(true); t.player.tune({ rate: ${rate}, semis: ${semis}, cents: ${semis ? 0 : 100} }); t.player.play()`);
    await p.until('window.ear');
    await sleep(rate < 0.5 ? 2600 : 1600);
    const hz = await p.ev(TONE), want = 440 * 2 ** ((semis || 1) / 12);
    check(Math.abs(12 * Math.log2(hz / want)) < 0.15, `${as}: ${rate}x, ${semis || '+1'} half steps: ${hz.toFixed(0)} Hz comes out, ${want.toFixed(0)} wanted${hz ? '' : ` (${await p.ev(EAR)})`}`);
  }
  // Back to the plain sound, to its end, then Redo: the second recording must not be empty.
  await p.ev(`t.player.repeat(false); t.player.tune({ rate: 2, semis: 0, cents: 0 }); t.player.play()`);
  check(await p.until(`document.querySelector('[aria-label="Play"]')`), `${as}: it stops at the end`);
  const redo = async () => { await p.click('Redo'); await play(p, 1.5); await p.click('Stop recording'); await finished(p); };
  await p.ev('window.confirm = () => true');
  await redo();
  check(await p.ev(here) === 2, `${as}: Redo deletes nothing by itself`);
  await p.click('Delete');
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
try {
  for (let i = 0; i < 100 && !(await fetch(url).then(r => r.ok, () => false)); i++) await sleep(200);
  for (const r of await Promise.allSettled([crash(), cut(), listen(false), listen(true)])) if (r.status === 'rejected') check(false, r.reason?.stack ?? r.reason);
} finally {
  try { process.kill(-server.pid); } catch { /* gone */ }
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the system clears it */ }
}
console.log(failed ? `${failed} FAILED` : 'takes in Chrome: all OK');
process.exit(failed ? 1 : 0);
