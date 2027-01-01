#!/usr/bin/env node
/**
 * The saved sign (#reader-saved) in a real Chrome. By hand, under a minute. Two halves, at the same time:
 *  - the real store: markStore.ts and saved.ts over the real Firestore SDK and its emulator, with the device's own store
 *    (IndexedDB): written, no signal, a second tab, the app closed and opened again, refused, refused while it was closed;
 *  - the sign itself, in the fixtures' reader, at iPad and phone sizes: where it stands, its words, when it is not there.
 *
 *   node scripts/reader-saved.browser-check.mjs [--shots <folder>]
 *
 * Needs the Firestore emulator's jar (any `firebase emulators` run fetches it) and Java (JAVA=<path> to name one).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { PAST_FRONT } from './reader-past-front.mjs';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const JAVA = process.env.JAVA ?? '/opt/homebrew/opt/openjdk/bin/java';
const i = process.argv.indexOf('--shots'), shots = i > 0 ? process.argv[i + 1] : undefined;
const port = 6300 + Math.floor(Math.random() * 500) * 3, dir = mkdtempSync(join(tmpdir(), 'saved-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const jars = join(homedir(), '.cache/firebase/emulators'), jar = readdirSync(jars).filter(f => /^cloud-firestore-emulator.*\.jar$/.test(f)).sort().pop();
// A mark named "bad" is one the Hub refuses.
writeFileSync(join(dir, 'saved.rules'), `rules_version = '2';
service cloud.firestore { match /databases/{d}/documents { match /{at=**} { allow read: if true; allow write: if !('bad' in request.resource.data.get('strokes', {})); } } }`);
const started = [];
const start = (cmd, args, env = {}) => { const s = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: 'ignore', detached: true }); started.push(s); return s; };
start(JAVA, ['-jar', join(jars, jar), '--host', '127.0.0.1', '--port', String(port + 2), '--rules', join(dir, 'saved.rules')]);
start('npx', ['vite', '--port', String(port), '--strictPort'], { VITE_ORG: 'aiso', VITE_FIXTURES: '', VITE_FIREBASE_API_KEY: 'none', VITE_FIREBASE_PROJECT_ID: 'demo-saved', VITE_FIREBASE_APP_ID: 'none', VITE_RECAPTCHA_SITE_KEY: '' });
start('npx', ['vite', '--port', String(port + 1), '--strictPort'], { VITE_ORG: 'aiso', VITE_FIXTURES: '1' });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${join(dir, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map();
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let n; (n = buf.indexOf('\0')) >= 0; buf = buf.slice(n + 1)) { const m = JSON.parse(buf.slice(0, n)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Fetch.requestPaused') void toEmulator(m); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });
/** The app's own firebase.ts, as served, with one line more: its store is the emulator's. It opens the store the moment it loads, so nothing later can. */
const toEmulator = async ({ params: { requestId }, sessionId }) => {
  const { result } = await raw('Fetch.getResponseBody', { requestId }, sessionId), src = Buffer.from(result.body, result.base64Encoded ? 'base64' : 'utf8').toString();
  const sdk = src.match(/from "([^"]*(?:firebase_firestore|historyStamp)[^"]*)"/)[1], at = src.indexOf('const webLocks');
  const body = `import * as EMU from "${sdk}";\n${src.slice(0, at)}EMU.connectFirestoreEmulator(db, '127.0.0.1', ${port + 2}); window.emulated = true;\n${src.slice(at)}`;
  await raw('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/javascript' }, { name: 'cache-control', value: 'no-store' }], body: Buffer.from(body).toString('base64') }, sessionId);
};
const up = async n => { for (let t = 0; t < 400; t++) { if (await fetch(`http://127.0.0.1:${n}/`).then(() => true, () => fetch(`http://localhost:${n}/`).then(() => true, () => false))) return; await sleep(100); } throw new Error(`nothing on ${n}`); };

/** One tab on a device (`browserContextId`). */
async function tab(browserContextId, seed = '') {
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('hub.staffDevice', '1'); localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1'); ${seed} } catch { /* Chrome's own page */ }` });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } return false; };
  const signal = on => send('Network.emulateNetworkConditions', { offline: !on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  return { send, ev, until, signal, close: () => raw('Target.closeTarget', { targetId }) };
}
const device = async () => (await raw('Target.createBrowserContext')).result.browserContextId;

// ── The real store ──
async function store() {
  await up(port); await up(port + 2);
  /** A tab with the store open; `watch`: the sign is up in it. Loaded with a signal, then `off` takes it away before anything is asked. */
  const open = async (on, { watch = true, off = false, memory = false } = {}) => {
    const t = await tab(on, memory ? `sessionStorage.setItem('hub.firestoreNoPersist', '1');` : '');
    await t.send('Fetch.enable', { patterns: [{ urlPattern: '*/src/director/firebase.ts*', requestStage: 'Response' }] });
    await t.send('Page.navigate', { url: `http://localhost:${port}/bravura-OFL.txt` }); await t.until(`location.pathname === '/bravura-OFL.txt' && document.readyState === 'complete'`);
    await t.ev(`(async () => {
      await import('/@vite/client'); // the build's own constants
      const src = await (await fetch('/src/director/firebase.ts')).text(), sdk = src.match(/from "([^"]*(?:firebase_firestore|historyStamp)[^"]*)"/)[1];
      const fs = await import(sdk), f = await import('/src/director/firebase.ts');
      Object.assign(window, { fs, f, ms: await import('/src/director/member/markStore.ts'), sv: await import('/src/director/member/saved.ts'), said: [] });
    })()`);
    if (off) await t.signal(false);
    const sign = () => t.ev(`(window.said = [], window.stop = sv.watchSaved('me', async () => 0, s => said.push(s)), 1)`);
    if (watch) await sign();
    return Object.assign(t, {
      sign,
      // Gives back how much had been said before it.
      mark: name => t.ev(`((n, _) => n)(said.length, ms.writeMarks('me', 'p', 1, '', { '${name}': { tool: 'pen', color: 'k', w: 1, t: 1, pts: 'AAAAAAAAPAAP' } }, 'sha', 'x', 'y').catch(() => {}))`),
      says: (what, ms) => t.until(`said[said.length - 1] === '${what}'`, ms), said: () => t.ev('said'),
    });
  };
  const has = async name => { const r = await fetch(`http://127.0.0.1:${port + 2}/v1/projects/demo-saved/databases/(default)/documents/markings/me/parts/p/pages/1`, { headers: { Authorization: 'Bearer owner' } }); return JSON.stringify(await r.json()).includes(`"${name}"`); };

  const one = await device(), a = await open(one);
  check(await a.ev('window.emulated') && await a.ev('f.persisting'), 'the real store, kept on the device, over the emulator');
  check(await a.says('saved'), 'nothing written: saved');
  await a.mark('m1');
  check((await a.said()).pop() === 'saving', 'written: not saved at once'); check(await a.says('saved') && await has('m1'), 'on the Hub: saved');
  await a.ev(`(ms.writePrefs('me', 'p', 'x', { bm: [{ p: 1, n: 'Letter A' }] }), ms.writePrefs('me', 'p', 'x', { crop: { l: 1, t: 2, r: 3, b: 4 } }), ms.writeOwn('me', 'p', 'x', { abcd1234: { n: 'Bowings', o: 1 } }), 1)`);
  check((await a.said()).pop() === 'saving' && await a.says('saved'), 'a bookmark, a crop and a layer: the same');

  const b = await open(one);
  check(await b.says('saved'), 'a second tab: saved');
  await a.signal(false); await b.signal(false); const n = await a.mark('m2');
  check(await a.says('waiting'), 'no signal: waiting'); check(await b.says('waiting', 6000), 'and the second tab waits with it');
  await sleep(3500); check(!(await a.said()).slice(n).includes('saved') && !await has('m2'), 'still, three seconds on');
  await a.signal(true); await b.signal(true);
  check(await a.says('saved', 20_000) && await has('m2'), 'the signal is back: saved'); check(await b.says('saved', 10_000), 'in the second tab too');
  await b.close();

  await a.signal(false); await a.mark('m3'); await sleep(1300); await a.close();
  const c = await open(one, { off: true });
  check(await c.says('waiting') && !(await c.said()).includes('saved'), 'the app closed with a mark waiting, and opened with no signal: waiting, never saved');
  await c.signal(true); check(await c.says('saved', 20_000) && await has('m3'), 'then sent: saved');
  check(await c.until(`!Object.keys(localStorage).some(k => k.startsWith('hub.unsent.'))`), 'and no note is left on the device');

  await c.mark('bad'); check(await c.says('lost'), 'refused: says so');
  await c.ev(`(sv.forgetLost('me'), 1)`); check(await c.says('saved'), 'read: saved');
  await c.signal(false); await c.mark('bad'); await sleep(1300); await c.close();
  // Sent, and refused, by a tab nobody is looking at a part in.
  const d = await open(one, { watch: false }); await d.ev(`fs.waitForPendingWrites(f.db).then(() => 1)`); await d.close();
  const e = await open(one); check(await e.says('lost', 12_000) && !(await e.said()).includes('saved'), 'refused while nobody was looking: never saved, and says so');
  await e.ev(`(sv.forgetLost('me'), 1)`); await e.says('saved');

  // The device's store holds a mark, and this tab keeps nothing of its own (firestoreCache.ts).
  await e.signal(false); await e.mark('m4'); await sleep(1300); await e.close();
  const m = await open(one, { memory: true }); check(!await m.ev('f.persisting') && await m.says('shut', 12_000) && !(await m.said()).includes('saved'), 'a tab in memory: not saved while the device\'s store still holds a mark'); await m.close();
  const z = await open(one); check(await z.says('saved', 15_000) && await has('m4'), 'the next ordinary tab sends it: saved'); await z.close();
}

// ── The sign in the reader ──
async function sign(w, h) {
  const at = `${w} by ${h}`, on = await device(), t = await tab(on, `if (!sessionStorage.getItem('was')) { sessionStorage.setItem('was', '1'); localStorage.removeItem('hub.fixture.late'); }`);
  await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  const SIGN = `document.querySelector('.dir-part-reader-saved')`, WORD = `${SIGN}?.textContent`, NAMED = n => `[...document.querySelectorAll('.dir-part-reader button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(n)}))`;
  const says = async (word, what, ms) => check(await t.until(`${WORD} === ${JSON.stringify(word)}`, ms), `${at}: ${what} (“${await t.ev(WORD)}”)`);
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${w}x${h}-${name}.png`), Buffer.from((await t.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  /** Whole on the screen, clear of the page number, the arrows and the bars, and nothing of it takes a touch but its button. */
  const clear = name => t.ev(`(() => { const box = e => e.getBoundingClientRect(), s = ${SIGN}.firstElementChild, r = box(s), hits = q => [...document.querySelectorAll(q)].filter(e => e.offsetWidth).some(e => { const o = box(e); return o.left < r.right && r.left < o.right && o.top < r.bottom && r.top < o.bottom; });
    const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return [r.left >= 0 && r.right <= innerWidth && r.width > 40, !hits('.dir-part-reader-pageno'), !hits('.dir-part-reader-arrow'), !hits('.dir-part-reader-head'), (() => { const q = document.createRange(); q.selectNodeContents(s); const o = q.getBoundingClientRect(); return o.right <= r.right && o.bottom <= r.bottom + 1; })(), s.contains(under) === (s.tagName === 'BUTTON')].join(); })()`).then(got => check(got === 'true,true,true,true,true,true', `${at}: ${name} stands clear (${got})`));
  await t.send('Page.navigate', { url: `http://localhost:${port + 1}/director?role=member` });
  const ALL = `[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Open all my music'))`;
  check(await t.until(ALL, 40_000), `${at}: the player page`); await t.ev(`${ALL}.click()`);
  await t.until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1200); await t.ev(PAST_FRONT); await sleep(600);
  const bars = async () => { if (await t.ev(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`)) { await t.ev(`document.querySelectorAll('[data-side]')[1].click()`); await sleep(500); } };
  await bars(); await says('Saved', 'nothing waits'); await clear('“Saved”'); await shot('saved');
  // A mark the store takes two seconds over: made while marking, where there is no sign, and it is there with Done.
  const line = () => t.ev(`(async () => { const s = document.querySelector('.dir-part-reader-stage'), r = s.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, p = (k, dx) => document.elementFromPoint(x, y).dispatchEvent(new PointerEvent(k, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'pen', isPrimary: true, buttons: k === 'pointerup' ? 0 : 1, pressure: .5, clientX: x + dx, clientY: y })); p('pointerdown', 0); for (let d = 4; d < 60; d += 4) { p('pointermove', d); await new Promise(r => setTimeout(r, 8)); } p('pointerup', 60); })()`);
  await t.ev(`localStorage.setItem('hub.fixture.late', '3500')`);
  await t.ev(`${NAMED('Mark')}.click()`); await t.until(NAMED('Done marking')); check(!await t.ev(`!!${SIGN}`), `${at}: not there while marking`);
  await line(); await sleep(200); await t.ev(`${NAMED('Done marking')}.click()`);
  await says('Saving…', 'a mark on its way', 2000); await clear('“Saving…”'); await says('Saved', 'kept', 9000);
  // No signal.
  await t.ev(`localStorage.setItem('hub.fixture.late', '9000')`); await bars(); await t.signal(false);
  await t.ev(`${NAMED('Mark')}.click()`); await t.until(NAMED('Done marking')); await line(); await sleep(200); await t.ev(`${NAMED('Done marking')}.click()`);
  await says('Waiting for a signal', 'no signal', 3000); await clear('“Waiting for a signal”'); await shot('waiting');
  check(await t.ev(`${SIGN}.getAttribute('aria-live') === 'polite'`), `${at}: and it is said aloud`);
  await t.signal(true); await sleep(200); await bars(); await says('Saved', 'kept after all', 14_000);
  // Refused.
  await t.ev(`(() => { localStorage.setItem('hub.fixture.late', '0'); const was = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'hub.fixture.marks') throw new Error('full'); return was.call(this, k, v); }; window.mend = () => { Storage.prototype.setItem = was; }; })()`);
  await bars(); await t.ev(`${NAMED('Mark')}.click()`); await t.until(NAMED('Done marking')); await line(); await sleep(300); await t.ev(`${NAMED('Done marking')}.click()`); await t.ev('mend()');
  await says('Some of it was not saved', 'refused', 3000); await clear('“Some of it was not saved”'); await shot('lost');
  await bars(); await t.ev(`${SIGN}.querySelector('button').click()`); await sleep(300);
  check(await t.ev(`/did not reach the Hub/.test(document.querySelector('.dir-part-reader').textContent) && document.activeElement.classList.contains('dir-part-reader')`), `${at}: a tap says what to do, and the pedals still turn`); await shot('note');
  await says('Saved', 'read', 4000);
  // With the bars, and never in performance mode.
  await t.ev(`document.querySelectorAll('[data-side]')[1].click()`); if (!await t.until(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`, 1500)) { await t.ev(`document.querySelectorAll('[data-side]')[1].click()`); await sleep(500); } await sleep(400);
  check(await t.ev(`(() => { const e = ${SIGN}; return !e || !e.firstElementChild.checkVisibility({ visibilityProperty: true, opacityProperty: true }); })()`), `${at}: gone with the bars`);
  await bars(); await t.ev(`${NAMED('More')}.click()`); await sleep(400); await t.ev(`${NAMED('Performance mode')}.click()`); await sleep(600);
  check(await t.ev(`!${SIGN} && !!document.querySelector('.dir-part-reader')`), `${at}: not there in performance mode`);
}

const t0 = Date.now();
try {
  const sizes = up(port + 1).then(() => sign(834, 1194)).then(() => Promise.all([sign(1194, 834), sign(375, 812), sign(744, 1133), sign(667, 375)]));
  for (const r of await Promise.allSettled([store(), sizes])) if (r.status === 'rejected') check(false, `stopped: ${r.reason?.stack ?? r.reason}`);
} finally {
  p.kill(); for (const s of started) try { process.kill(-s.pid); } catch { /* it has ended */ }
  await sleep(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failed ? `\n${failed} failed` : `\nThe saved sign: everything holds (${Math.round((Date.now() - t0) / 1000)} s).`);
process.exit(failed ? 1 : 0);
