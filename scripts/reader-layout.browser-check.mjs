#!/usr/bin/env node
/**
 * The reader's layout (#reader-layout) in a real Chrome, on the AISO fixtures: the page never moves and is never
 * drawn again for a card or the piano, and everything stays on the screen at every size. By hand, about a minute.
 *
 *   node scripts/reader-layout.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--only 320x568]  (or --only piano,bars,cards)
 *
 * Without --url it starts its own dev server. Not an iPad: stacking and real touch are the Simulator's to say.
 */
import { PAST_FRONT } from './reader-past-front.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5300 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'layout-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', '--autoplay-policy=user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), subs = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else subs.forEach(f => f(m)); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

const HAS = name => `[...document.querySelectorAll('button')].some(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
/** The reader, opened on a whole concert as a player. `size`: the player's own text size. */
async function open(w, h, { size = '', hints = false, motion = false, settings, block } = {}) {
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId), errors = [], asked = [];
  subs.push(m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Page.javascriptDialogOpening') { asked.push(m.params); void send('Page.handleJavaScriptDialog', { accept: true, promptText: m.params.defaultPrompt }); }
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion ? 'no-preference' : 'reduce' }] });
  // Every drawing of music, and every painting of a page, is counted. Not the small pictures of the page strip.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `performance.setResourceTimingBufferSize(5000); ${hints ? '' : `localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1');`} ${settings ? `localStorage.setItem('hub.partReader.settings', '${JSON.stringify(settings)}');` : ''} window.drawn = 0;
    for (const what of ['fill', 'stroke', 'fillText', 'drawImage', 'putImageData']) { const was = CanvasRenderingContext2D.prototype[what]; CanvasRenderingContext2D.prototype[what] = function (...a) { if (this.canvas.width > 200) window.drawn++; return was.apply(this, a); }; }` });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } check(false, `${w} by ${h}: waited in vain for ${what}; the keys are on ${await ev(`document.activeElement.className + ' ' + (document.activeElement.getAttribute('aria-label') ?? '')`).catch(() => '?')}`); return false; };
  const at = name => ev(`(() => { const e = [...document.querySelectorAll('button, input, summary')].find(b => b.offsetWidth && !b.closest('[inert]') && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)})); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const tap = async name => { const a = await at(name); if (!a) { check(false, `there is a button ${name}`); return; } await click(...a); await sleep(80); };
  const key = async k => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k }); await sleep(80); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  if (block) { await send('Network.enable'); await send('Network.setBlockedURLs', { urls: block }); }
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await until(HAS('Open all my music'), 40_000);
  if (size) await ev(`document.documentElement.dataset.mSize = '${size}'`);
  // Pressed by script: the page's own header would lie over it at the largest text.
  await ev(`[...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Open all my music')).click()`);
  await until(HAS('Metronome, '), 30_000);
  await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100 && drawn > 0`, 15_000);
  if (!hints) await ev(PAST_FRONT); // the first-time tip is put away by a page turn
  return { ev, until, at, tap, click, key, shot, send, errors, asked, done: () => raw('Target.disposeBrowserContext', { browserContextId }) };
}
/** Wait until nothing has been drawn for a while: the pages ahead are drawn one at a time. */
const calm = async g => { for (let was = -1, same = 0; same < 4;) { const n = await g.ev('drawn'); same = n === was ? same + 1 : 0; was = n; await sleep(250); } };
/** Where the page is, and what is on it: the box and the pixels of its canvas. */
const PAGE = `(() => { const c = document.querySelector('.dir-part-reader-page canvas'), r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 41) h = (h * 31 + d[i]) | 0; return [r.left, r.top, r.width, r.height, c.width, h].map(n => Math.round(n * 100) / 100).join(); })()`;
const still = async (g, before, what) => { const now = await g.ev(PAGE), n = await g.ev('drawn'); check(now === before.page && n === before.drawn, `${what}: the page has not moved and nothing was drawn again${now === before.page && n === before.drawn ? '' : ` (${before.page} then ${now}; ${n - before.drawn} drawn)`}`); };
const SEEN = sel => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(b => b.offsetWidth).filter(b => { const r = b.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }).map(b => b.getAttribute('aria-label') ?? b.className).join()`;
const OFF = `document.querySelector('.dir-part-reader').dataset.bars === 'off'`;

/** The metronome and the tuner from the home page (#reader-home-tools): no part open. */
const home = async (w, h) => {
  const g = await open(w, h, { motion: true }), name = `${w} by ${h}, home`;
  const CARD = `document.querySelector('.dir-home-tools:not(.hub2-ghost) .dir-part-reader-changes')`, SHUT = `!document.querySelector('.dir-home-tools:not(.hub2-ghost)')`;
  // The dissolve takes no tap elsewhere while a card forms, as with every drawer, so the check waits it out.
  const FORMED = 2500;
  await g.key('Escape'); await g.until(`!document.querySelector('.dir-part-reader')`);
  for (const tool of ['Metronome', 'Tuner']) {
    await g.ev(`{ const b = [...document.querySelectorAll('.dir-member button')].find(b => b.textContent.trim() === '${tool}'); b.scrollIntoView({ block: 'center' }); b.focus(); b.click(); }`);
    await g.until(CARD); await sleep(FORMED); await g.shot(`${w}x${h}-home-${tool}`);
    check(await g.ev(`!!document.activeElement.closest('.dir-home-tools')`), `${name}: the ${tool} card has the keys, the first time too`);
    const r = await g.ev(`(() => { const r = ${CARD}.getBoundingClientRect(); const holder = document.querySelector('.dir-home-tools').getBoundingClientRect(); const under = document.elementFromPoint(5, innerHeight - 5); return [r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, r.height > 100, !under.closest('.dir-home-tools'), getComputedStyle(${CARD}).pointerEvents]; })()`);
    check(r[0] && r[1] && r[2] && r[3] === 'auto', `${name}: the ${tool} card is whole on the screen and covers nothing else (${r})`);
    await g.send('Emulation.setEmulatedMedia', { media: 'print' });
    check(await g.ev(`document.querySelector('.dir-member').innerText.length > 100 && !${CARD}.offsetWidth`), `${name}: with the ${tool} open, Print prints the page and not the card`);
    await g.send('Emulation.setEmulatedMedia', { media: '' });
    await g.key('Escape'); await sleep(FORMED);
    check(await g.ev(`!document.querySelector('.dir-home-tools:not(.hub2-ghost)') && document.activeElement.textContent.trim() === '${tool}'`), `${name}: Escape shuts the ${tool} and its button has the keys`);
  }
  await g.ev(`[...document.querySelectorAll('.dir-member button')].find(b => b.textContent.trim() === 'Metronome').click()`); await g.until(CARD); await sleep(FORMED);
  await g.ev(`[...document.querySelectorAll('.dir-member button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Open all my music')).click()`);
  await g.until(HAS('Metronome, '), 30_000);
  check(await g.ev(SHUT), `${name}: a part shuts it`);
  await g.key('Escape'); await g.until(`!document.querySelector('.dir-part-reader')`);
  // Back shuts the card and stays on the page.
  await g.ev(`[...document.querySelectorAll('.dir-member button')].find(b => b.textContent.trim() === 'Metronome').click()`); await g.until(CARD); await sleep(FORMED);
  await g.ev(`history.back()`); await sleep(FORMED);
  check(await g.ev(`!document.querySelector('.dir-home-tools:not(.hub2-ghost)') && location.pathname === '/director' && !!document.querySelector('.dir-member')`), `${name}: Back shuts the card and stays on the page`);
  // Another tab's change is taken, not written over.
  await g.ev(`[...document.querySelectorAll('.dir-member button')].find(b => b.textContent.trim() === 'Metronome').click()`); await g.until(CARD); await sleep(FORMED);
  await g.ev(`{ const k = 'hub.partReader.metro'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), bpm: 132 })); window.dispatchEvent(new StorageEvent('storage', { key: k })); }`); await sleep(FORMED);
  check(await g.ev(`[...${CARD}.querySelectorAll('input')].some(i => i.value === '132') || ${CARD}.textContent.includes('132')`), `${name}: a tempo set in another tab is taken`);
  await g.key('Escape'); await sleep(FORMED);
  // Player view: the office's bar stays over the card, and Escape shuts the card alone.
  await g.send('Page.navigate', { url: `${base}/director/personnel` });
  const VIEW = `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Player view')`, METRO = `[...document.querySelectorAll('.dir-member button')].find(b => b.textContent.trim() === 'Metronome')`;
  await g.until(VIEW, 40_000); await g.ev(`${VIEW}.click()`); await g.until(METRO, 30_000); await g.ev(`${METRO}.click()`); await g.until(CARD); await sleep(FORMED);
  check(await g.ev(`getComputedStyle(document.querySelector('.dir-musician-bar')).visibility === 'visible'`), `${name}: in Player view the bar above stays`);
  await g.key('Escape'); await sleep(FORMED);
  check(await g.ev(`!document.querySelector('.dir-home-tools:not(.hub2-ghost)') && !!document.querySelector('.dir-musician-bar')`), `${name}: in Player view Escape shuts the card alone`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`);
  await g.done();
};

const reads = async (w, h) => {
  const g = await open(w, h), name = `${w} by ${h}`;
  await calm(g);
  await g.shot(`${w}x${h}-open`);
  check(!await g.ev(SEEN('.dir-part-reader-head button, .dir-part-reader-foot button, .dir-part-reader-float button')), `${name}: every button is on the screen ${await g.ev(SEEN('.dir-part-reader-head button, .dir-part-reader-foot button, .dir-part-reader-float button'))}`);
  check(await g.ev(HAS('Tuner')) && await g.ev(HAS('Metronome, ')) && await g.ev(`document.querySelectorAll('.dir-part-reader-footright [role=switch] i').length === 1 && getComputedStyle(document.querySelector('.dir-part-reader-footright [role=switch]'), '::after').content === 'none'`), `${name}: the tuner, the metronome and its switch, with one knob`);
  const before = { page: await g.ev(PAGE), drawn: await g.ev('drawn') };
  await g.tap('More'); await g.until(HAS('Piano')); await still(g, before, `${name}: the menu`);
  await g.tap('Piano'); check(await g.until(`document.querySelector('.dir-reader-piano')`), `${name}: Piano opens the keyboard`);
  await g.shot(`${w}x${h}-piano`);
  await still(g, before, `${name}: the piano`);
  check(await g.ev(OFF), `${name}: the piano puts the bars away`);
  await g.key('Escape');
  check(await g.until(`!document.querySelector('.dir-reader-piano') && document.querySelector('.dir-part-reader')`), `${name}: Escape shuts the piano, not the part`);
  await g.key('Tab'); await g.until(`!(${OFF})`);
  await g.tap('Recordings of this piece'); await g.until(HAS('Add recordings')); await g.until(`!/Looking/.test(document.querySelector('[data-tool=sounds]').innerText)`); await still(g, before, `${name}: the recordings`);
  await g.shot(`${w}x${h}-list`);
  await g.tap('Close Recordings');
  for (const [name2, shut] of [['Tuner', 'Close Tuner'], ['Metronome, ', 'Close Metronome']]) { await g.tap(name2); await g.until(HAS(shut)); await still(g, before, `${name}: the ${name2.toLowerCase().replace(', ', '')}'s card`); await g.tap(shut); }
  await g.until(OFF, 12_000); await still(g, before, `${name}: the bars hidden`);
  await g.key('Tab'); await g.until(`!(${OFF})`); await still(g, before, `${name}: the bars back`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`);
  await g.done();
};
/** Page numbers are the piece's own, the player's words for a bookmark included. */
const numbers = async () => {
  const g = await open(834, 1194);
  await g.tap('Next piece'); await sleep(300);
  check(/^1( |–)/.test(await g.ev(`document.querySelector('.dir-part-reader-pageno').textContent`)), 'the second piece begins on its own page 1');
  await g.tap('Bookmarks'); await g.tap('Add a bookmark'); await sleep(500);
  const card = await g.ev(`[document.querySelector('.rd-bm-name').value, document.querySelector('.rd-bm-page > input').value]`);
  check(card.join() === 'Bookmark 1,1', `the card there is on the piece's own page 1 (${card})`);
  await g.tap('Save bookmark'); await sleep(500);
  const row = await g.ev(`document.querySelector('.rd-bm-go')?.innerText.replace(/\\s+/g, ' ')`);
  check(/^Bookmark 1 .+ · Page 1$/.test(row ?? ''), `and its row says the piece, and Page 1 (${row})`);
  await g.shot('bookmarks'); await g.key('Escape');
  check(await g.ev(`!!document.querySelector('.dir-part-reader') && !document.querySelector('.dir-bm')`), 'Escape after the tick shuts the panel, never the part');
  await g.tap('Setlist: '); check(!await g.ev(`/p\\. \\d/.test(document.querySelector('.dir-part-reader-setlist').innerText)`), 'the Setlist names no page of the whole book');
  await g.done();
};
/** The piano with the rest: what opens lies over it, marking puts it away, and the keys go where they should. */
const piano = async () => {
  const g = await open(375, 812), SHOWN = `!!document.querySelector('.dir-reader-piano')`;
  const play = async () => { await g.tap('More'); await g.until(HAS('Piece details')); await g.ev(`[...document.querySelectorAll('.dir-part-reader button')].find(b => b.textContent.trim() === 'Piece details').previousElementSibling.click()`); return g.until(SHOWN); };
  await g.tap('Tuner'); await g.until(HAS('Close Tuner')); await play();
  check(await g.until(`document.activeElement.className === 'dir-part-reader'`), 'over an open tuner, the piano leaves the keys with the reader');
  check(await g.until(OFF, 1000), 'the piano puts the bars away at once');
  /** An open card, grown to its full size, with the point under it aimed at the button that opened it: on the piano for
   *  the sounds, on the gear itself for the settings. */
  const CARD = `(() => { const p = document.querySelector('.dir-reader-piano'), c = p.querySelector('.dir-reader-piano-card'), door = p.querySelector('[aria-expanded="true"]'), b = door.getBoundingClientRect(), r = c.getBoundingClientRect(); const s = getComputedStyle(p, '::before'), bare = c.dataset.kind === 'list' && !c.dataset.below && p.querySelector('.dir-reader-piano-head').offsetHeight > 60; const on = c.dataset.kind === 'set' ? getComputedStyle(door, '::after').content !== 'none' : bare ? s.content === 'none' : s.content !== 'none'; const off = c.dataset.kind === 'set' || bare ? 0 : p.getBoundingClientRect().left + parseFloat(s.left) + 8 - (b.left + b.width / 2); return [Math.round(r.width - c.offsetWidth), on ? Math.round(off) : 99, r.left >= 0 && r.right <= innerWidth && b.left + b.width / 2 > r.left && b.left + b.width / 2 < r.right]; })()`;
  for (const [door, shot] of [['Sound: ', 'sounds'], ['Piano settings', 'settings']]) {
    await g.tap(door); await sleep(500); const [short, off, on] = await g.ev(CARD); await g.shot(`piano-${shot}`);
    check(!short && Math.abs(off) <= 12 && on, `the piano's ${shot} card is whole, on the screen, and points at its button (${short}, ${off})`);
    if (shot === 'sounds') {
      check(await g.ev(`[...document.querySelectorAll('.dir-reader-piano-card li > button')].every(b => b.querySelectorAll('svg').length === 2)`), 'each family of sounds has its icon');
      await g.ev(`document.querySelector('.dir-reader-piano-card li > button').click()`); await sleep(500);
      check(await g.ev(`(() => { const u = document.querySelector('.dir-reader-piano-card ul'), c = u.parentElement; return u.dataset.in === 'next' && Math.round(u.getBoundingClientRect().left - c.getBoundingClientRect().left) < 20 && c.scrollWidth <= c.clientWidth; })()`), 'its instruments slide in, and come to rest inside the card');
    }
    await g.tap(door);
  }
  // Switched straight from one card to the other, it grows again; and up the page, the sounds card hangs under the name.
  await g.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await g.tap('Piano settings'); await sleep(400);
  await g.ev(`window.grew = false; document.addEventListener('transitionrun', e => { if (e.target.matches('.dir-reader-piano-card') && e.propertyName === 'scale') window.grew = true; }, true)`);
  await g.tap('Sound: '); await sleep(400);
  check(await g.ev('window.grew'), 'one card switched for the other grows too');
  await g.ev(`document.querySelector('.dir-reader-piano-card').focus()`); await g.tap('Piano settings'); await sleep(300);
  check(await g.ev(`document.activeElement !== document.body`), 'switching from a card that has the keys keeps them in the reader');
  await g.tap('Sound: '); await sleep(300);
  await g.ev(`window.shrank = false; document.addEventListener('transitionrun', e => { if (e.target.matches('.dir-reader-piano-card[data-off]') && e.propertyName === 'scale') window.shrank = true; }, true)`);
  await g.tap('Sound: '); await sleep(400);
  check(await g.ev(`window.shrank && getComputedStyle(document.querySelector('.dir-reader-piano-card')).display === 'none'`), 'shut, the card shrinks back into its button and is gone');
  await g.tap('Sound: '); await sleep(300);
  await g.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await g.tap('Sound: '); await g.tap('Move the keyboard'); await sleep(300); await g.tap('Sound: '); await sleep(500);
  const under = await g.ev(`(() => { const p = document.querySelector('.dir-reader-piano'), c = p.querySelector('.dir-reader-piano-card').getBoundingClientRect(), n = p.querySelector('.dir-reader-piano-name').getBoundingClientRect(); return [c.top >= n.bottom, c.bottom <= innerHeight]; })()`);
  check(under.join() === 'true,true', `at the top of the page, the sounds card is under the name and on the screen (${under})`);
  await g.tap('Sound: '); await g.tap('Move the keyboard'); await sleep(300);
  await g.ev(`document.querySelector('.dir-reader-piano').style.setProperty('--pi-y', '160px')`); await sleep(200);
  await g.click(188, 300); await g.until(`!(${OFF})`); await sleep(300); // the piano put the bars away: a tap on the middle
  await g.tap('Setlist: '); await g.until(`document.querySelector('.dir-part-reader-setlist button')`);
  check(await g.ev(`[...document.querySelectorAll('.dir-part-reader-setlist button')].every(b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) || b.disabled; })`), 'the Setlist opens over the piano, not under it');
  await g.key('Escape'); check(await g.ev(SHOWN), 'Escape shuts the Setlist first');
  await g.tap('Mark'); check(await g.until(`!(${SHOWN})`) && await g.ev(HAS('Done')), 'marking puts the piano away, and Done is there');
  await g.tap('Done'); check(await g.until(SHOWN), 'and Done brings it back');
  await g.key('Escape'); check(await g.until(`!(${SHOWN})`) && await g.ev(`!!document.querySelector('.dir-part-reader')`), 'Escape shuts the piano, not the part');
  await g.ev(`document.querySelector('.dir-part-reader-scrub button').focus()`);
  await g.until(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`, 6000); await g.key('Tab');
  check(await g.until(`!(${OFF})`), 'with the keys on the page strip as it hides, Tab still brings the bars back');
  await g.done();
  // Where the card has to scroll (a phone on its side): shut and opened again, it is at its top.
  const low = await open(844, 390), UP = `document.querySelector('.dir-reader-piano-card')`;
  await low.tap('More'); await low.until(HAS('Piece details')); await low.ev(`[...document.querySelectorAll('.dir-part-reader button')].find(b => b.textContent.trim() === 'Piece details').previousElementSibling.click()`); await low.until(`document.querySelector('.dir-reader-piano')`);
  const OPEN = `${UP} && !${UP}.dataset.off && ${UP}.getBoundingClientRect().height > 0`, GONE = `getComputedStyle(${UP}).display === 'none'`;
  await low.tap('Sound: '); await low.until(OPEN); const moved = await low.ev(`(${UP}.scrollTop = 100, ${UP}.scrollTop)`);
  await low.tap('Sound: '); const gone = await low.until(GONE); await low.tap('Sound: '); const back = await low.until(OPEN);
  const at = await low.ev(`${UP}.scrollTop`);
  check(gone && back && moved > 0 && at === 0, `a card left scrolled opens again at its top (was at ${moved}, opens at ${at})`);
  await low.done();
};
/** On a phone the timeline of a recording stands in the strip's place: Mark must not show the strip for a moment as it goes. */
const noFlash = async (w, h) => {
  const g = await open(w, h, { motion: true, settings: { autoHide: false } });
  await g.tap('Recordings of this piece'); await g.until(HAS('Add recordings')); await g.ev(LOAD); await g.until(HAS('Play Slow')); await g.tap('Play Slow');
  await g.until(`document.querySelector('.dir-part-reader-foot .dir-reader-time')`); await g.tap('Close Recordings'); await sleep(400);
  const SHOWS = `!!document.querySelector('.dir-part-reader-scrub')?.offsetWidth`, was = await g.ev(SHOWS);
  const then = await g.ev(`(async () => { [...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Mark')).click(); const at = []; for (let i = 0; i < 8; i++) { await new Promise(r => requestAnimationFrame(r)); at.push(${SHOWS}); } return at.some(Boolean); })()`);
  check(!was && !then, `${w} by ${h}, a recording in the strip's place: Mark does not show the strip as it goes (${was}, ${then})`);
  await g.done();
};
/** After a turn on the page the bars go in about a second; after a touch on a bar they stay their four (#reader-bars-auto). */
const waits = async (w, h) => {
  const g = await open(w, h), name = `${w} by ${h}`, MID = `document.querySelectorAll('[data-side]')[1].click()`;
  await calm(g);
  const gone = async (ms, act) => { if (await g.ev(OFF)) { await g.ev(MID); await sleep(100); } await act(); const t = Date.now(); for (;;) { const off = await g.ev(OFF), at = Date.now() - t; if (off || at > ms) return off ? at : Infinity; await sleep(50); } };
  const side = async () => { const [x, y] = await g.ev(`(() => { const r = document.querySelectorAll('[data-side]')[2].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); await g.click(x, y); };
  const a = await gone(6000, side); check(a > 200 && a < 2000, `${name}: a tap at the side, and the bars are gone in a second (${a} ms)`);
  const b = await gone(6000, () => g.key('ArrowRight')); check(b > 200 && b < 2000, `${name}: a pedal's turn the same (${b} ms)`);
  const c = await gone(6000, () => g.ev(`(() => { const row = document.querySelector('.dir-part-reader-scrub-row'), at = row.querySelector('[aria-current]').previousElementSibling.getBoundingClientRect(); for (const t of ['pointerdown', 'pointerup']) row.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 9, pointerType: 'touch', clientX: at.left + 9, clientY: at.top + 9 })); })()`));
  check(c > 3000 && c < 5500, `${name}: a page taken from the strip, and they stay their four seconds (${c} ms)`);
  const v = await gone(6000, () => g.ev(`document.querySelector('.dir-part-reader-scrub-row [aria-current]').nextElementSibling.click()`));
  check(v > 3000 && v < 5500, `${name}: a page taken from the strip by VoiceOver, which sends no touch, the same (${v} ms)`);
  const two = await gone(6000, async () => { const [x, y] = [w / 2, h / 2], at = (dx, ids) => ids.map(i => ({ x: x + dx, y: y + i * 90, id: i })), send = (type, touchPoints) => g.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', at(120, [0])); await send('touchStart', at(120, [0, 1])); for (let i = 1; i <= 6; i++) { await send('touchMove', at(120 - 40 * i, [0, 1])); await sleep(16); } await send('touchEnd', at(-120, [1])); await sleep(200); await send('touchEnd', []); });
  check(two > 200 && two < 2000, `${name}: a swipe with two fingers, the second up a little later: a second (${two} ms)`);
  const d = await gone(6000, async () => {}); check(d > 3000, `${name}: brought back by a tap, four seconds too (${d} ms)`);
  // Zoomed in, they go the same; a tap brings them back, and a second one does not send them away.
  const mid = () => g.click(w / 2, h / 2), wide = () => g.ev(`document.querySelector('.dir-part-reader-page canvas').getBoundingClientRect().width`), was = await wide();
  await mid(); await mid(); await sleep(500); check(await wide() > was * 1.5, `${name}: two taps zoom in`);
  check(await g.until(OFF, 7000), `${name}: zoomed, the bars go too`); await mid(); await sleep(600);
  check(!await g.ev(OFF), `${name}: zoomed, a tap brings the bars back`); await mid(); await sleep(600);
  check(!await g.ev(OFF) && await wide() > was * 1.5, `${name}: and the next tap leaves them, and the zoom`);
  await g.done();
};
/** The bars slide (#reader-bars-slide): stopped half way, the page is where it was; away, nothing of them is left to press. */
const slides = async (w, h) => {
  const g = await open(w, h, { motion: true }), name = `${w} by ${h}, sliding`, HELD = '.dir-part-reader-head, .dir-part-reader-foot, .dir-part-reader-scrub';
  await calm(g);
  const MOVES = `document.getAnimations().filter(a => a.transitionProperty && a.effect.target.matches(${JSON.stringify(HELD)}))`;
  // Half way: every slide is stopped at 100 ms and read there, then let go.
  const half = async (what, want) => {
    const got = await g.ev(`(async () => { ${what}; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const all = ${MOVES}; for (const a of all) { a.pause(); a.currentTime = 100; } const page = ${PAGE};
      const at = all.filter(a => a.transitionProperty === 'translate').map(a => [a.effect.target.className.match(/reader-(head|foot|scrub)/)[1], a.effect.getTiming().duration, Math.round(a.effect.target.getBoundingClientRect()[a.effect.target.matches('.dir-part-reader-head') ? 'bottom' : 'top'])]); for (const a of all) a.play(); return { page, at }; })()`);
    check(got.page === before.page && got.at.map(a => a[0]).sort().join() === want && got.at.every(a => a[1] === 200), `${name}: half way, ${want} are moving and the page is not (${JSON.stringify(got.at)})`);
    const y = Object.fromEntries(got.at.map(a => [a[0], a[2]])); check(y.head > 0 && y.head < rest.head && y.scrub > rest.scrub && y.foot - y.scrub === rest.foot - rest.scrub, `${name}: the strip and the foot go together`);
  };
  const before = { page: await g.ev(PAGE), drawn: await g.ev('drawn') };
  const rest = await g.ev(`Object.fromEntries([['head', 'bottom'], ['foot', 'top'], ['scrub', 'top']].map(([n, e]) => [n, Math.round(document.querySelector('.dir-part-reader-' + n).getBoundingClientRect()[e])]))`);
  const MIDDLE = `document.querySelectorAll('[data-side]')[1].click()`;
  check(await g.ev(`!document.querySelector('.dir-part-reader').dataset.bars`), `${name}: nothing slides as the reader opens`);
  await half(MIDDLE, 'foot,head,scrub');
  check(await g.until(`[...document.querySelectorAll(${JSON.stringify(HELD)})].every(e => getComputedStyle(e).display === 'none')`), `${name}: away, none of them can be pressed or reached`);
  await still(g, before, `${name}: away`);
  await half(MIDDLE, 'foot,head,scrub'); await sleep(400); await still(g, before, `${name}: back`);
  // Turned while the bars were away: the strip has the page in sight as it comes back.
  await g.ev(MIDDLE); await sleep(400); for (let i = 0; i < 11; i++) await g.key('PageDown'); await g.ev(MIDDLE); await sleep(400);
  check(await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-scrub [aria-current]').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.querySelector('.dir-part-reader').scrollTop === 0; })()`), `${name}: the strip comes back with the page on it`);
  check(await g.ev(`document.querySelector('.dir-part-reader-scrub [aria-current]').getAttribute('aria-label') === 'Page ' + document.querySelector('.dir-part-reader-pageno').textContent.trim().split(' ')[0]`), `${name}: and names it as the page number does`);
  check(await g.ev(`document.querySelector('.dir-part-reader > .dir-sr[aria-live]').textContent.endsWith('Page ' + document.querySelector('.dir-part-reader-pageno').textContent.trim().replace(' / ', ' of '))`), `${name}: and it is read out the same way`);
  // The bars go under a finger on the strip: its lift goes nowhere.
  const NO = `document.querySelector('.dir-part-reader-pageno').textContent.trim()`, no = await g.ev(NO);
  const lift = await g.ev(`(async () => { const row = document.querySelector('.dir-part-reader-scrub-row'), r = row.getBoundingClientRect(), p = t => row.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 9, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + 9 }));
    p('pointerdown'); ${MIDDLE}; await new Promise(r => setTimeout(r, 400)); const gone = getComputedStyle(row.parentElement).display; p('pointerup'); await new Promise(r => setTimeout(r, 300)); return gone; })()`);
  check(lift === 'none' && await g.ev(NO) === no, `${name}: a finger that lifts from a strip already gone turns no page`);
  // Mark: the strip and the foot go down out of sight, over a page that stays, and nothing of them can be pressed.
  await g.ev(MIDDLE); await sleep(400);
  const strip = await g.ev(`document.querySelector('.dir-part-reader-scrub-row').scrollLeft`);
  const leave = await g.ev(`(async () => { const page = ${PAGE}; [...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Mark')).click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const box = document.querySelector('.dir-part-reader-leaving'); if (!box) return null; const a = box.getAnimations()[0]; a.pause(); const at = t => { a.currentTime = t; return ['foot', 'scrub'].map(n => Math.round(box.querySelector('.dir-part-reader-' + n).getBoundingClientRect().top)); };
    const inert = box.inert, from = at(0), mid = at(100), to = at(200), y = innerHeight - 20; at(0); const under = [0.1, 0.5, 0.9].some(x => box.contains(document.elementFromPoint(innerWidth * x, y))); const row = box.querySelector('.dir-part-reader-scrub-row').scrollLeft; a.play();
    await new Promise(r => setTimeout(r, 400)); return { from, mid, to, under: under || !inert, row, still: page === ${PAGE}, left: !!document.querySelector('.dir-part-reader-leaving, .dir-part-reader-foot, .dir-part-reader-scrub') }; })()`);
  check(leave && leave.from.join() === [rest.foot, rest.scrub].join() && leave.mid[0] > leave.from[0] && leave.to.every(y => y >= h) && Math.abs(leave.row - strip) < 40, `${name}: Mark sends the strip and the foot down from where they were (${JSON.stringify(leave)}, ${strip})`);
  check(leave && !leave.under && !leave.left, `${name}: and they cannot be pressed as they go, and are gone after`);
  const back = await g.ev(`(async () => { [...document.querySelectorAll('button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('Done marking')).click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const all = ${MOVES}.filter(a => a.transitionProperty === 'translate').map(a => a.effect.target.className.match(/reader-(head|foot|scrub)/)[1]).sort().join(); await new Promise(r => setTimeout(r, 400)); return all; })()`);
  check(back === 'foot,head,scrub', `${name}: Done brings them back the same way (${back})`);
  await g.ev(MIDDLE); await sleep(400);
  // Done, stopped at once: the foot is a box of its own from the first frame, or its buttons lie loose on the music.
  await g.ev(MIDDLE); await sleep(400); await g.tap('Mark'); await g.until(HAS('Done marking'));
  const [x, y] = await g.at('Done marking');
  await g.ev(`(() => { window.feet = []; const b = document.elementFromPoint(${x}, ${y}); b.addEventListener('click', () => { const t = performance.now(), look = () => { const f = document.querySelector('.dir-part-reader-foot'); if (f) window.feet.push(getComputedStyle(f).display + Math.round(document.querySelector('.dir-part-reader-room').offsetHeight / 40)); if (performance.now() - t < 400) requestAnimationFrame(look); }; requestAnimationFrame(look); }, { once: true }); })()`);
  await g.click(x, y); await sleep(600);
  const feet = await g.ev('[...new Set(window.feet)]');
  check(feet.length === 1 && feet[0].startsWith('flex'), `${name}: Done puts the foot straight in its place (${feet})`);
  // Shut: the copy that melts keeps its bars where they were.
  await g.ev(`(() => { window.tops = []; const look = () => { const h = document.querySelector('.dir-part-reader.hub2-ghost > .dir-part-reader-head'); if (h) window.tops.push(Math.round(h.getBoundingClientRect().top)); requestAnimationFrame(look); }; look(); })()`);
  await g.ev(`document.querySelector('.dir-part-reader-head button').click()`); await sleep(700);
  const tops = await g.ev('[...new Set(window.tops)]');
  check(tops.length === 1 && tops[0] === 0, `${name}: shut, the melting copy's bars stay put (${tops})`);
  await g.done();
};
/** What floats over the page (#reader-pills): in reach, off the page arrows, its cards aimed at the right button; a turn with
 *  the bars away shows its number and takes it back; and where the bars stay for good, the tools are off the music. */
const pills = async (w, h) => {
  const g = await open(w, h, { motion: true }), name = `${w} by ${h}, floating`, RECT = sel => `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; })()`;
  await calm(g);
  const over = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const no = await g.ev(RECT('.dir-part-reader-pageno')), tools = await g.ev(RECT('.dir-part-reader-footright')), on = await g.ev(RECT('.dir-part-reader-arrow[data-to="on"]'));
  check(!over(no, on) && !over(tools, on) && !over(no, tools), `${name}: the page number, the arrow and the tools are clear of each other (${[no, on, tools].map(r => `${Math.round(r.t)}-${Math.round(r.b)}`)})`);
  check(await g.ev(`[...document.querySelectorAll('.dir-part-reader-float button')].every(b => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [-13, 0, 13].every(d => b.contains(document.elementFromPoint(x, y + d))); })`)
    && await g.ev(`(() => { const b = document.querySelector('.dir-part-reader-pageno'), r = b.getBoundingClientRect(); return [r.top - 4, r.bottom + 4].every(y => document.elementFromPoint(r.left + r.width / 2, y) === b); })()`), `${name}: every one of them can be pressed, the page number over 44 px`);
  for (const [open2, shut, tool] of [['Tuner', 'Close Tuner', 'tuner'], ['Metronome, ', 'Close Metronome', 'metro']]) {
    const [x] = await g.at(open2); await g.tap(open2); await g.until(HAS(shut)); await sleep(400);
    const c = await g.ev(`(() => { const e = document.querySelector('[data-tool="${tool}"] > .dir-part-reader-changes'), r = e.getBoundingClientRect(), tip = getComputedStyle(e, '::after'); return { l: r.left, t: r.top, r: r.right, b: r.bottom, tip: tip.display === 'none' ? null : r.right - parseFloat(tip.right) - 1 - 8 }; })()`);
    check(c.t >= 0 && c.l >= 0 && (h > 500 ? !over(c, tools) && Math.abs(c.tip - x) < 3 : c.tip === null), `${name}: the ${tool} card is on the screen${h > 500 ? ' over the tools, its tip at its button' : ', with no tip'} (${Math.round(c.t)}-${Math.round(c.b)}, tip ${c.tip} for ${x})`);
    await g.tap(shut); await sleep(300);
  }
  // The large picture of a page under a finger lies over the tools, not under them.
  check(await g.ev(`(async () => { const row = document.querySelector('.dir-part-reader-scrub-row'), r = row.getBoundingClientRect(), p = (t, x) => row.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 9, pointerType: 'touch', clientX: x, clientY: r.top + 9 })), at = [...row.children].filter(b => b.getBoundingClientRect().right <= innerWidth).at(-1).getBoundingClientRect();
    p('pointerdown', at.left + 9); await new Promise(r => setTimeout(r, 300)); const k = document.querySelector('.dir-part-reader-scrub-peek'); k.style.pointerEvents = 'auto'; const q = k.getBoundingClientRect(), f = document.querySelector('.dir-part-reader-footright').getBoundingClientRect(), x = Math.max(q.left, f.left) + 3, ok = x > q.right || k.contains(document.elementFromPoint(x, f.top + f.height / 2)); p('pointercancel', at.left + 9); return ok; })()`), `${name}: a page's large picture is over the tools`);
  // The bars away: a turn says its number, then it goes, and it is never in the way of a finger.
  await sleep(300); await g.ev(`document.querySelectorAll('[data-side]')[1].click()`); await g.until(OFF); await sleep(400);
  const FLASH = `(() => { const f = document.querySelector('.dir-part-reader-flash'), s = getComputedStyle(f), r = f.getBoundingClientRect(); return [f.textContent.trim(), s.visibility, Number(s.opacity), document.elementFromPoint(r.left + 9, r.top + 9) !== f].join(); })()`;
  check(/,visible,0,true$/.test(await g.ev(FLASH)), `${name}: hiding the bars says no number`);
  const seen = await g.ev(`(async () => { document.querySelector('.dir-part-reader-arrow[data-to="on"]').click(); const out = []; for (const ms of [150, 300, 700]) { await new Promise(r => setTimeout(r, ms)); out.push(${FLASH}); } return out; })()`);
  if (h > 500) check(/^2 .*,visible,1,true$/.test(seen[0]) && /^2 .*,visible,1,true$/.test(seen[1]) && /,0,true$/.test(seen[2]), `${name}: a turn shows its number and takes it back (${seen.join(' then ')})`);
  await g.done();
  const s = await open(w, h, { settings: { autoHide: false } }); await calm(s);
  const page = await s.ev(RECT('.dir-part-reader-page')), low = await s.ev(RECT('.dir-part-reader-footright'));
  if (h > 500) check(page.b <= low.t + 1, `${name}: with Auto-dismiss off the page ends above the tools (${Math.round(page.b)} and ${Math.round(low.t)})`);
  else check(await s.ev(`document.querySelector('.dir-part-reader-float[data-at="bottom"]').offsetHeight`) === 0, `${name}: with Auto-dismiss off the tools take no row from a phone on its side`);
  const before = { page: await s.ev(PAGE), drawn: await s.ev('drawn') };
  await s.tap('Metronome, '); await s.until(HAS('Close Metronome')); await still(s, before, `${name}: with Auto-dismiss off, the metronome's card`);
  await s.done();
  // Recording, or with the list of recordings open, the click can still be switched. The bars stay: on a busy Mac they went first.
  const r = await open(w, h, { settings: { autoHide: false } }); await calm(r); const CLICK = `(() => { const b = document.querySelector('.dir-part-reader-footright [role=switch]'), q = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); })()`;
  if (h > 500) for (const [press, tool] of [['Recordings of this piece', 'sounds'], ['Record', 'takes']]) {
    await r.ev(`document.querySelector('.dir-part-reader [aria-label="${press}"]').click()`); await r.until(`document.querySelector('[data-tool="${tool}"]:not([data-closing])')`); await sleep(500);
    check(await r.ev(CLICK), `${name}: the click can be switched with the ${tool} card open`); await r.shot(`${w}x${h}-${tool}`);
  }
  if (h > 500) { await r.key('Escape'); await sleep(300); }
  check(await r.ev(`(() => { const b = document.querySelector('.dir-part-reader-markbtn'); return getComputedStyle(b.querySelector('svg')).color === getComputedStyle(b).color; })()`), `${name}: Mark's pencil is the colour of its words`);
  // The score beside the part: the number is over the part, and nothing of the score's is under it.
  await r.tap('More'); await r.ev(`[...document.querySelectorAll('.dir-part-reader-row, .dir-part-reader button')].find(b => /^Score beside/.test(b.textContent.trim()) || b.getAttribute('aria-label') === 'Score beside the part').click()`);
  if (await r.until(`document.querySelector('.dir-part-reader-duo[data-on] .dir-study-pane canvas')`, 15000)) {
    await sleep(600); await r.shot(`${w}x${h}-score`);
    const hit = await r.ev(`(() => { const ok = b => { const q = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); }, part = document.querySelector('.dir-part-reader-duo > .dir-part-reader-stage').getBoundingClientRect(), all = [...document.querySelectorAll('.dir-part-reader-pageno')].filter(b => b.offsetWidth), n = all[0]?.getBoundingClientRect(); return { covered: [...document.querySelectorAll('.dir-study-pane button, .dir-part-reader-float button')].filter(b => b.offsetWidth && !b.disabled && !ok(b)).map(b => b.getAttribute('aria-label') ?? b.textContent), one: all.length, over: !!n && n.left >= part.left && n.top >= part.top - 9 && n.right <= part.right + 1 }; })()`);
    check(!hit.covered.length && hit.one === 1 && hit.over, `${name}: beside the score the page number is over the part, and covers none of the score's buttons (${JSON.stringify(hit)})`);
    // The smallest phone's panel covers all of the score: nothing of it is left to tap.
    await r.ev(`document.querySelector('.dir-part-reader [aria-label="Bookmarks"]').click()`); await sleep(200);
    const pane = await r.ev(`(() => { const p = document.querySelector('.dir-study-pane'), q = p.getBoundingClientRect(); for (let y = q.bottom - 6; y > q.top; y -= 10) for (let x = q.right - 6; x > q.left; x -= 20) if (p.contains(document.elementFromPoint(x, y))) return [x, y]; })()`);
    const SCORE = `document.querySelector('.dir-study-pane').innerText`, was = await r.ev(SCORE);
    if (pane) { await r.click(...pane); check(await r.until(`!document.querySelector('.dir-part-reader-sheet:not([data-open="off"])')`), `${name}: a tap on the score shuts an open panel too`); await sleep(300); check(await r.ev(SCORE) === was, `${name}: and does not turn the score (${was.match(/\d+ \/ \d+/)})`); }
  }
  await r.done();
};
/** What opens comes out of its button (#reader-cards, #reader-title): it points at it, grows from it in 200 ms, stays on the
 *  screen, and the page stays where it is. The title lists the program; a menu's group unrolls. */
/** The reader's own question, where the browser's box came up (#reader-ask): nothing behind it takes a key or a tap. */
const ask = async (w, h) => {
  const g = await open(w, h), name = `${w} by ${h}, a question`;
  const UP = `document.querySelector('dialog.rd-ask')?.open === true`, page = () => g.ev(`document.querySelector('.dir-part-reader-pageno').textContent.trim()`);
  const count = async () => g.ev(`Object.values(JSON.parse(localStorage.getItem('hub.fixture.marks') ?? '{}')).flatMap(d => Object.values(d)).flatMap(d => Object.values(d.strokes ?? {})).filter(s => s && !s.x).length`);
  const counter = () => g.ev(`document.querySelector('.dir-part-reader-pageno').click()`);
  const typed = async text => { await g.send('Input.insertText', { text }); };
  const was = await page();
  await counter(); await g.until(UP);
  check(await g.ev(`document.activeElement === document.querySelector('.rd-ask input')`), `${name}: the box has the keys`);
  await g.tap('Go'); await sleep(100);
  check(await g.ev(UP), `${name}: the second tap of a double tap answers nothing`);
  await g.key('PageDown'); await g.key('ArrowRight'); await sleep(300);
  check(await page() === was && await g.ev(UP), `${name}: a pedal turns nothing behind it`);
  for (const type of ['rawKeyDown', 'keyUp']) await g.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(200);
  check(await g.ev(`!(${UP}) && !!document.querySelector('.dir-part-reader-page canvas')`), `${name}: Escape shuts the question and not the reader`);
  await counter(); await g.until(UP); await sleep(300); await g.ev(`history.back()`); await sleep(1200);
  check(await g.ev(`!(${UP}) && !!document.querySelector('.dir-part-reader-page canvas')`), `${name}: Back shuts the question and not the reader`);
  const sheet = () => g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page canvas').getBoundingClientRect(); return Math.round(r.width) + ' by ' + Math.round(r.height); })()`);
  const size = async tall => { await g.send('Emulation.setDeviceMetricsOverride', { width: w, height: tall, deviceScaleFactor: 1, mobile: false }); await sleep(900); };
  await counter(); await g.until(UP);
  const full = await sheet();
  await size(Math.round(h * 0.55)); // as an Android keyboard does
  check(await sheet() === full, `${name}: a keyboard under the box leaves the page as it was (${full}, ${await sheet()})`);
  await size(h); await g.tap('Cancel'); await sleep(300);
  check(await sheet() === full, `${name}: and as it was after it (${full}, ${await sheet()})`);
  // Turned with the box up, then the keyboard put away: the page is fitted to the room there is now.
  await counter(); await g.until(UP); await g.send('Emulation.setDeviceMetricsOverride', { width: h, height: Math.round(w * 0.5), deviceScaleFactor: 1, mobile: false }); await sleep(900);
  await g.send('Emulation.setDeviceMetricsOverride', { width: h, height: w, deviceScaleFactor: 1, mobile: false }); await sleep(900);
  await g.tap('Cancel'); await sleep(900); const turned = await sheet();
  await g.send('Emulation.setDeviceMetricsOverride', { width: h, height: w - 1, deviceScaleFactor: 1, mobile: false }); await sleep(900);
  await g.send('Emulation.setDeviceMetricsOverride', { width: h, height: w, deviceScaleFactor: 1, mobile: false }); await sleep(900);
  check(await sheet() === turned, `${name}: turned with the box up, the page is not left small (${turned}, ${await sheet()})`);
  await size(h); await sleep(300);
  if (await g.ev(`!!document.querySelector('.dir-part-reader[data-bars="off"]')`)) { await g.key('Tab'); await sleep(400); }
  if (h < 500) {
    await counter(); await g.until(UP);
    await g.ev(`{ const r = document.documentElement; r.dataset.keyboard = 'up'; r.style.setProperty('--vv-top', '0px'); r.style.setProperty('--vv-h', '63px'); }`); await sleep(100); // what an iPhone on its side leaves
    const low = await g.ev(`[...document.querySelectorAll('.rd-ask input, .rd-ask button')].map(e => Math.round(e.getBoundingClientRect().bottom))`);
    check(low.length === 3 && low.every(b => b <= 63), `${name}: over a sideways keyboard the field and both buttons are seen (${low})`);
    await g.ev(`{ const r = document.documentElement; delete r.dataset.keyboard; r.style.removeProperty('--vv-top'); r.style.removeProperty('--vv-h'); }`);
    await g.tap('Cancel'); await sleep(300);
  }
  await counter(); await g.until(UP); await sleep(600); await typed('3'); await g.tap('Go'); await sleep(600);
  check(await g.ev(`!(${UP})`) && (await page()).startsWith('3 '), `${name}: Go to page goes there (${was} to ${await page()})`);
  await g.tap('Mark'); await g.until(HAS('Done marking')); await sleep(500);
  const box = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-page canvas').getBoundingClientRect(); return [r.left + r.width * 0.3, Math.max(r.top, 0) + 200]; })()`);
  await g.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box[0], y: box[1], button: 'left', clickCount: 1 });
  for (let i = 1; i <= 8; i++) await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0] + i * 10, y: box[1] + i * 4, button: 'left', buttons: 1 });
  await g.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box[0] + 80, y: box[1] + 32, button: 'left', clickCount: 1 }); await sleep(400);
  const lines = await count();
  check(lines === 1, `${name}: one line is written (${lines})`);
  await g.tap('Clear page'); await g.until(UP); await sleep(600); await g.tap('Cancel'); await sleep(300);
  check(await count() === lines && await g.ev(`!(${UP})`), `${name}: Cancel clears nothing`);
  await g.tap('Clear page'); await g.until(UP); await sleep(600); await g.tap('Clear'); await sleep(500);
  check(await count() === 0, `${name}: Clear takes the marks off`);
  // Settings → Close the toolbar after: it waits for the answer.
  await g.ev(`localStorage.setItem('hub.partReader.settings', JSON.stringify({ closeAfter: 3 })); window.dispatchEvent(new Event('hub.partReader.settings'))`);
  await g.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box[0], y: box[1], button: 'left', clickCount: 1 });
  for (let i = 1; i <= 8; i++) await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0] + i * 10, y: box[1] + i * 4, button: 'left', buttons: 1 });
  await g.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box[0] + 80, y: box[1] + 32, button: 'left', clickCount: 1 }); await sleep(400);
  await g.tap('Clear page'); await g.until(UP); await sleep(4000);
  check(await g.ev(`${HAS('Done marking')} && ${UP}`), `${name}: marking does not end under the question`);
  await g.tap('Cancel');
  check(g.asked.length === 0, `${name}: no browser box (${g.asked.map(a => a.message)})`);
  check(!g.errors.length, `${name}: no errors ${g.errors.join()}`);
  await g.done();
};

const cards = async (w, h) => {
  const g = await open(w, h, { motion: true }), name = `${w} by ${h}`;
  await calm(g);
  const before = { page: await g.ev(PAGE), drawn: await g.ev('drawn') };
  for (const [button, card] of [['Bookmarks', '[aria-label="Bookmarks"]'], ['More', '[aria-label="More"]'], ['Setlist: ', '[aria-label="Setlist"]'], ['', '[data-at="title"]']]) {
    const from = button ? `[...document.querySelectorAll('.dir-part-reader button')].find(b => b.offsetWidth && (b.getAttribute('aria-label') ?? '').startsWith('${button}'))` : `document.querySelector('.dir-part-reader-now')`;
    const got = await g.ev(`(async () => { const b = ${from}, m = b.getBoundingClientRect(), x = m.left + m.width / 2; b.click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const c = document.querySelector('.dir-part-reader-sheet:not([data-open="off"])${card}'), all = document.getAnimations().filter(a => a.effect.target === c && a.transitionProperty === 'scale');
      for (const a of all) { a.pause(); a.currentTime = 0; } const small = c.getBoundingClientRect(); for (const a of all) a.finish();
      const r = c.getBoundingClientRect(), t = getComputedStyle(c.parentElement, '::before'), at = c.parentElement.getBoundingClientRect(), tip = at.right - parseFloat(t.right) - 7;
      return { ms: all.map(a => a.effect.getTiming().duration).join(), small: [small.width / r.width, small.left, small.right], x, tip, box: [r.left, r.top, r.right, r.bottom], wide: c.scrollWidth - c.clientWidth }; })()`);
    const what = `${name}: ${button || 'the title'}`.replace(': ', ', ').trim();
    check(got.ms === '200' && Math.abs(got.small[0] - .15) < .02 && got.small[1] - 2 <= got.x && got.x <= got.small[2] + 2, `${what}: the panel grows out of its button in 200 ms ${JSON.stringify([got.ms, got.small, got.x])}`);
    check(Math.abs(got.tip - got.x) < 1.5, `${what}: its point is at the button (${got.tip}, ${got.x})`);
    check(got.box[0] >= 0 && got.box[1] >= 0 && got.box[2] <= w && got.box[3] <= h && got.wide <= 0, `${what}: the panel is on the screen, nothing in it cut off at the side (${got.box.map(Math.round)}, ${got.wide})`);
    await still(g, before, what);
    await sleep(250); await g.shot(`${w}x${h}-card-${button.replace(/\W/g, '') || 'title'}`);
    if (button === 'More') {
      const rows = await g.ev(`(async () => { [...document.querySelectorAll('.dir-part-reader-row')].find(b => b.textContent.startsWith('Settings')).click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const a = document.getAnimations().find(a => a.transitionProperty === 'grid-template-rows'); if (!a) return null; a.pause(); a.currentTime = 0; const box = document.querySelector('.dir-part-reader-sub'), was = box.offsetHeight; a.finish(); return [a.effect.getTiming().duration, was, box.offsetHeight]; })()`);
      check(rows?.[0] === 300 && rows[1] < 4 && rows[2] > 100, `${name}: a group in the menu unrolls in 300 ms (${rows})`);
    }
    await g.key('Escape');
  }
  await g.tap('Setlist: '); const there = await g.ev(`document.querySelectorAll('.dir-part-reader-setlist > li').length`);
  { // Its search box: the pieces that match, under their own numbers, and an iPhone keyboard leaves it in what is seen.
    const LIST = `[...document.querySelectorAll('.dir-part-reader-setlist > li')].map(l => l.querySelector('.dir-part-reader-setno').textContent + ' ' + l.querySelector('span').firstChild.textContent).join('|')`;
    const all = (await g.ev(LIST)).split('|'), want = all[2], page = await g.ev(`document.querySelector('.dir-part-reader-pageno').textContent`);
    await g.ev(`document.querySelector('input[aria-label="Search the setlist"]').focus()`);
    await g.send('Input.insertText', { text: want.slice(want.indexOf(' ') + 1) }); await sleep(100);
    check(await g.ev(LIST) === want, `${name}: the search shows that piece, under its own number (${await g.ev(LIST)} for ${want})`);
    await g.key('ArrowLeft'); await g.key('ArrowRight'); await sleep(200);
    check(await g.ev(`document.querySelector('.dir-part-reader-pageno').textContent`) === page, `${name}: arrows in the search box turn no page`);
    await g.ev(`{ const r = document.documentElement; r.dataset.keyboard = 'up'; r.style.setProperty('--vv-top', '0px'); r.style.setProperty('--vv-h', '${Math.round(h * 0.55)}px'); }`); await sleep(100);
    const box = await g.ev(`(() => { const r = document.querySelector('[aria-label="Setlist"]').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; })()`);
    check(box[0] >= 0 && box[1] <= Math.round(h * 0.55), `${name}: with a keyboard up the Setlist stands above it (${box})`);
    await g.ev(`{ const r = document.documentElement; delete r.dataset.keyboard; r.style.removeProperty('--vv-top'); r.style.removeProperty('--vv-h'); }`);
    if (h < 500) {
      await g.ev(`{ const r = document.documentElement; r.dataset.keyboard = 'up'; r.style.setProperty('--vv-top', '0px'); r.style.setProperty('--vv-h', '51px'); }`); await sleep(100); // what an iPhone on its side leaves
      const seen = await g.ev(`[...document.querySelectorAll('input[aria-label="Search the setlist"], .dir-part-reader-setlist > li:first-child')].map(e => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; })`);
      check(seen.length === 2 && seen.every(([top, bottom]) => top >= 0 && bottom <= 54), `${name}: over a sideways keyboard the box and a match are seen (${seen})`); // a row is 52 tall
      await g.ev(`{ const r = document.documentElement; delete r.dataset.keyboard; r.style.removeProperty('--vv-top'); r.style.removeProperty('--vv-h'); }`);
    }
    await g.ev(`document.querySelector('input[aria-label="Search the setlist"]').select()`);
    await g.send('Input.insertText', { text: 'zzzz' }); await sleep(100);
    check(await g.ev(`document.querySelector('[aria-label="Setlist"] [role="status"]')?.textContent`) === 'Nothing found.', `${name}: a search that finds nothing says so`);
    await g.key('Escape'); await g.tap('Setlist: ');
    check((await g.ev(LIST)).split('|').length === there, `${name}: opened again, every piece is listed`);
  }
  await g.key('Escape');
  await g.ev(`document.querySelector('.dir-part-reader-now').click()`);
  check(await g.ev(`document.querySelectorAll('[data-at="title"] .dir-part-reader-setlist > li').length`) === there && there > 1, `${name}: the title lists the program`);
  const said = await g.ev(`document.querySelector('.dir-part-reader-now').innerText`);
  await g.ev(`[...document.querySelectorAll('[data-at="title"] .dir-part-reader-setlist button')].find(b => !b.disabled && !b.hasAttribute('aria-current')).click()`); await sleep(300);
  check(!await g.ev(`!!document.querySelector('[data-at="title"]')`) && await g.ev(`document.querySelector('.dir-part-reader-now').innerText`) !== said, `${name}: a tap there goes to that piece and shuts the list`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`);
  await g.done();
  // The marking tools' panels too, from the pen in hand and from Stamps, though those stand by `transform`.
  const m = await open(w, h, { motion: true }); await m.until(`document.querySelector('.dir-part-reader-markbtn')`); await m.ev(`document.querySelector('.dir-part-reader-markbtn').click()`); await m.until(`document.querySelector('.dir-part-reader-bar')`); await sleep(400);
  for (const [button, card] of [['.dir-part-reader-pens > button[aria-pressed="true"]', '.dir-part-reader-kit > .dir-part-reader-sheet:not([data-open="off"])'], ['[aria-label="Stamps"]', '.dir-part-reader-tray:not([data-open="off"])']]) {
    const got = await m.ev(`(async () => { const b = document.querySelector('${button}'); b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); const q = b.getBoundingClientRect(), x = q.left + q.width / 2; b.click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const c = document.querySelector('${card}'), all = document.getAnimations().filter(a => a.effect.target === c && a.transitionProperty === 'scale'); for (const a of all) { a.pause(); a.currentTime = 0; } const s = c.getBoundingClientRect(); for (const a of all) a.finish(); const r = c.getBoundingClientRect();
      return { n: all.length, x, small: [s.left, s.right], box: [r.left, r.top, r.right, r.bottom] }; })()`);
    check(got.n === 1 && got.small[0] - 24 <= got.x && got.x <= got.small[1] + 24 && got.box[0] >= 0 && got.box[1] >= 0 && got.box[2] <= w && got.box[3] <= h, `${name}, marking: the panel grows out of ${button} and is on the screen (${JSON.stringify(got)})`);
    await sleep(300);
  }
  // And the cards under the bars, and the Setlist: shut, each is put back where it stood, shrinks into its button and goes.
  await m.ev(`[...document.querySelectorAll('.dir-part-reader button')].find(b => b.textContent.trim() === 'Done')?.click()`); await sleep(500);
  for (const [button, card] of [['[aria-label="More"]', '.dir-part-reader-menu'], ['.dir-part-reader-now', '[data-at="title"]'], ['[aria-label^="Bookmarks"]', '.dir-bm'], ['[aria-label^="Setlist: "]', '[aria-label="Setlist"]']]) {
    await m.ev(`document.querySelector('${button}').click()`); await sleep(500);
    const stood = await m.ev(`Math.round(document.querySelector('${card}').getBoundingClientRect().top)`);
    await m.key('Escape'); await sleep(40);
    const ghost = await m.ev(`(() => { const c = document.querySelector('${card}'); if (!c) return null; const a = c.getAnimations().filter(a => a.transitionProperty === 'scale'); for (const x of a) { x.pause(); x.currentTime = 0; } const top = Math.round(c.getBoundingClientRect().top); for (const x of a) x.play(); return [c.parentElement.inert, a.length, top]; })()`);
    await sleep(400);
    check(ghost && ghost[0] && ghost[1] === 1 && Math.abs(ghost[2] - stood) < 2 && await m.ev(`!document.querySelector('${card}')`), `${name}: shut, ${card} shrinks where it stood and is gone (${ghost}, stood at ${stood})`);
  }
  // From one card to the next, the one leaving stays where it was; marking starts with no card left over the page.
  await m.ev(`document.querySelector('.dir-part-reader-now').click()`); await sleep(500);
  const left = () => m.ev(`Math.round(document.querySelector('[data-at="title"]').offsetLeft)`), from = await left();
  await m.ev(`document.querySelector('[aria-label="More"]').click()`); await sleep(20);
  const went = await left(); await sleep(500);
  check(Math.abs(went - from) < 2, `${name}: the title card leaves from where it stood (${from}, ${went})`);
  await m.ev(`document.querySelector('.dir-part-reader-markbtn').click()`); await sleep(20);
  check(await m.ev(`(() => { const c = document.querySelector('.dir-part-reader-menu'); return !c || !c.getClientRects().length; })()`), `${name}: Mark takes the menu away at once`);
  await m.done();
  const q = await open(w, h); await q.ev(`document.querySelector('.dir-part-reader-now').click()`);
  check(await q.ev(`!document.getAnimations().some(a => a.effect.target.closest('.dir-part-reader-changes-at')) && document.querySelector('[data-at="title"]').getBoundingClientRect().width > 200`), `${name}: with reduced motion a panel is just there`);
  // One part, opened by itself: the title has the player's other part of the piece, and a tap opens it.
  await q.key('Escape'); await sleep(200); await q.key('Escape'); await q.until(`!document.querySelector('.dir-part-reader')`);
  await q.ev(`[...document.querySelectorAll('[id^=m-piece] button')].find(b => b.textContent.trim().startsWith('Flute 1Updated')).click()`); await q.until(`/^Flute 1, /.test(document.querySelector('.dir-part-reader-now')?.innerText ?? '')`, 15000); await sleep(500);
  await q.ev(`document.querySelector('.dir-part-reader-now').click()`);
  const mine = await q.ev(`[...document.querySelectorAll('[data-at="title"] ol')[0].querySelectorAll('button')].map(b => b.innerText.trim())`);
  check(mine.join() === 'Flute 1,Piccolo', `${name}: the title lists the player's own parts of this piece and no other (${mine})`);
  await q.ev(`[...document.querySelectorAll('[data-at="title"] ol')[0].querySelectorAll('button')][1].click()`);
  check(await q.until(`/^Piccolo, /.test(document.querySelector('.dir-part-reader-now')?.innerText ?? '')`, 15000), `${name}: and a tap opens the other one`);
  await q.done();
};
/** Going to another part from the title, when it has to be fetched first (#reader-title): it never takes the place of a take, of
 *  marking or of a reader they have shut, and what went wrong is said in the reader. Then the title's list as the device turns. */
const late = async (w, h) => {
  const g = await open(w, h), name = `${w} by ${h}`;
  const full = `(() => { const b = document.querySelector('.dir-part-reader-now b'); return b.scrollHeight <= b.clientHeight + 1 ? '' : b.innerText; })()`;
  for (const size of ['', 'largest']) {
    await g.ev(`document.documentElement.dataset.mSize = '${size}'`);
    const cut = []; for (let i = 0; i < 12; i++) { await sleep(150); const c = await g.ev(full); if (c) cut.push(c); if (!await g.ev(`(() => { const b = document.querySelector('.dir-part-reader-foot [aria-label^="Next piece"]'); if (!b || b.disabled) return false; b.click(); return true; })()`)) break; }
    check(!cut.length, `${name}, ${size || 'normal'} text: the whole name of each piece and part is in the bar ${cut.join(', ')}`);
  }
  await g.ev(`document.documentElement.dataset.mSize = ''`);
  await g.key('Escape'); await g.until(`!document.querySelector('.dir-part-reader')`);
  const flute = async () => { await g.ev(`[...document.querySelectorAll('[id^=m-piece] button')].find(b => b.textContent.trim().startsWith('Flute 1Updated')).click()`); await g.until(`/^Flute 1, /.test(document.querySelector('.dir-part-reader-now')?.innerText ?? '')`, 15000); await calm(g); };
  await flute();
  // The device has lost its copy (`lost`), and what is fetched waits for `free()`.
  await g.ev(`(() => { const get = IDBObjectStore.prototype.get, digest = crypto.subtle.digest.bind(crypto.subtle);
    IDBObjectStore.prototype.get = function (...a) { if (window.lost && this.name === 'parts' && /members\\/parts\\//.test(String(a[0]))) throw new Error('lost'); return get.apply(this, a); };
    crypto.subtle.digest = async (...a) => { await window.held; return digest(...a); }; })()`);
  const hold = () => g.ev(`(() => { window.lost = true; window.held = new Promise(r => { window.free = r; }); })()`);
  const other = () => g.ev(`(() => { document.querySelector('.dir-part-reader-now').click(); return new Promise(r => setTimeout(() => { [...document.querySelectorAll('[data-at="title"] ol')[0].querySelectorAll('button')][1].click(); r(); }, 100)); })()`);
  const TITLE = `document.querySelector('.dir-part-reader-now')?.innerText ?? ''`, NOTE = `document.querySelector('.dir-part-reader-note[role=alert]')?.innerText ?? ''`;
  const lit = await g.ev(`(() => { document.querySelector('.dir-part-reader-now').click(); return new Promise(r => setTimeout(() => r([...document.querySelectorAll('[data-at="title"] button[aria-current]')].map(b => b.disabled).join()), 100)); })()`);
  check(lit === 'true,true', `${name}: the lit rows, this part and this piece, open nothing (${lit})`);
  await g.key('Escape');
  await hold(); await other();
  check(await g.until(`/^Opening Piccolo/.test(${TITLE})`), `${name}: a part being fetched says so in the title`);
  await g.ev(`[...document.querySelectorAll('.dir-part-reader-now')][0].click()`); await sleep(100); await g.ev(`document.querySelector('[data-at="title"] button[aria-current]').click()`);
  check(await g.until(`/^Flute 1, /.test(${TITLE})`), `${name}: and a tap on the lit row calls it off`); await g.ev('window.free()'); await sleep(1200); check(await g.ev(`/^Flute 1, /.test(${TITLE})`), `${name}: for good`);
  const card = async () => { await g.tap('Recordings of this piece'); await g.until(`document.querySelector('.dir-part-reader [aria-label="Record"]')`); await g.ev(`document.querySelector('.dir-part-reader [aria-label="Record"]').click()`); await g.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); };
  await hold(); await other(); await g.until(`/^Opening Piccolo/.test(${TITLE})`); await card(); await g.ev('window.free()'); await sleep(1500);
  check(await g.ev(`/^Flute 1, /.test(${TITLE}) && !!document.querySelector('.dir-reader-rec-go')`), `${name}: it does not take the recorder's card away`);
  await hold(); await other(); await g.until(`/^Opening Piccolo/.test(${TITLE})`);
  await g.ev(`document.querySelector('.dir-reader-rec-go').click()`); await g.until(`document.querySelector('.dir-reader-rec-go[data-on]') && document.body.innerText.includes('Recording.')`, 15000);
  await g.ev('window.free()'); await sleep(1500);
  check(await g.ev(`/^Flute 1, /.test(${TITLE}) && !!document.querySelector('.dir-reader-rec-go[data-on]')`), `${name}: it does not end a take that began meanwhile (${await g.ev(TITLE)})`);
  await calm(g); const before = { page: await g.ev(PAGE), drawn: await g.ev('drawn') };
  await other(); check(await g.until(`/^You are recording/.test(${NOTE})`), `${name}: a tap there during a take says to stop first`);
  await sleep(300); await still(g, before, `${name}: that note`);
  await g.ev(`document.querySelector('.dir-reader-rec-go').click()`); await g.until(`document.querySelector('.dir-reader-rec[data-phase="took"]')`, 15000); await sleep(800);
  await other(); check(await g.until(`/^Save or delete your recording/.test(${NOTE})`), `${name}: and then to save or delete it`); await g.tap('Save'); await g.until(HAS('Close Recordings')); await g.tap('Close Recordings'); await sleep(400);
  await hold(); await other(); await g.until(`/^Opening Piccolo/.test(${TITLE})`);
  await g.ev(`document.querySelector('.dir-part-reader-markbtn').click()`); await g.until(HAS('Done marking')); await g.ev('window.free()'); await sleep(1500);
  check(await g.ev(HAS('Done marking')), `${name}: nor marking`);
  await g.tap('Done marking'); await g.until(`/^Flute 1, /.test(${TITLE})`);
  await g.ev(`Object.defineProperty(navigator, 'onLine', { get: () => !window.off, configurable: true }); window.off = true; window.lost = true;`);
  await other(); check(await g.until(`/internet/.test(${NOTE})`) && await g.ev(`/^Flute 1, /.test(${TITLE})`), `${name}: a part that does not come says why, in the reader (${await g.ev(NOTE)})`);
  await g.ev('window.off = false');
  await hold(); await other(); await g.until(`/^Opening Piccolo/.test(${TITLE})`);
  await g.ev(`document.querySelector('.dir-part-reader-close').click()`); await g.until(`!document.querySelector('.dir-part-reader')`); await g.ev('window.free()'); await sleep(1500);
  check(await g.ev(`!document.querySelector('.dir-part-reader')`), `${name}: nor does it open the reader again once it is shut`);
  await g.ev('window.lost = false'); await flute();
  for (const button of ['.dir-part-reader-now', '[aria-label="More"]']) {
    await g.ev(`document.querySelector('${button}').click()`); await sleep(100);
    await g.send('Emulation.setDeviceMetricsOverride', { width: h, height: w, deviceScaleFactor: 1, mobile: false }); await sleep(600);
    const got = await g.ev(`(() => { const m = document.querySelector('${button}').getBoundingClientRect(), c = document.querySelector('.dir-part-reader-changes-at'), r = document.querySelector('.dir-part-reader-changes-at > .dir-part-reader-sheet').getBoundingClientRect(); return { x: m.left + m.width / 2, tip: c.getBoundingClientRect().right - parseFloat(getComputedStyle(c, '::before').right) - 7, box: [r.left, r.top, r.right, r.bottom].map(Math.round) }; })()`);
    check(Math.abs(got.x - got.tip) < 1.5 && got.box[0] >= 0 && got.box[2] <= h && got.box[3] <= w, `${name}: turned with a panel open, it still points at ${button} and is on the screen (${JSON.stringify(got)})`);
    await g.key('Escape'); await g.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(600);
  }
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`);
  await g.done();
};
/** The single part Flute 1, out of the book; and the score beside it. */
const single = async g => { await g.key('Escape'); await g.until(`!document.querySelector('.dir-part-reader')`); await g.ev(`[...document.querySelectorAll('[id^=m-piece] button')].find(b => b.textContent.trim().startsWith('Flute 1Updated')).click()`); await g.until(`/^Flute 1, /.test(document.querySelector('.dir-part-reader-now')?.innerText ?? '')`, 15000); await calm(g); };
const beside = async g => { await g.tap('More'); await g.ev(`[...document.querySelectorAll('.dir-part-reader-row, .dir-part-reader button')].find(b => /^Score beside/.test(b.textContent.trim()) || b.getAttribute('aria-label') === 'Score beside the part').click()`); await g.until(`document.querySelector('.dir-part-reader-duo[data-on] .dir-study-pane canvas')`, 15000); };
const record = async g => { await g.tap('Recordings of this piece'); await g.until(`document.querySelector('.dir-part-reader [aria-label="Record"]')`); await g.ev(`document.querySelector('.dir-part-reader [aria-label="Record"]').click()`); await g.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); await g.ev(`document.querySelector('.dir-reader-rec-go').click()`); await g.until(`document.body.innerText.includes('Recording.')`, 15000); await calm(g); };
/** Play, Repeat and Record in the foot before anything was opened (#reader-bar-start), at every size; and a score to study, which has
 *  no marks, has its piece's recordings too: the ones the player's own part has. */
const starts = async (w, h, size) => {
  const g = await open(w, h, { size }), name = `${w} by ${h}${size ? `, ${size} text` : ''}, nothing opened yet`; await calm(g);
  const FOOT = `[...document.querySelectorAll('.dir-part-reader-foot button')].filter(b => b.offsetWidth).map(b => { const r = b.getBoundingClientRect(); return { n: b.getAttribute('aria-label').split(':')[0], off: b.disabled, l: r.left, r: r.right, y: Math.round(r.top + r.height / 2), w: r.width, h: r.height, hit: b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }; })`;
  await g.until(`document.querySelector('.dir-part-reader-foot [aria-label="Record"]')`);
  const foot = await g.ev(FOOT), last = foot.slice(-4);
  check(last.map(b => b.n).join() === 'Recordings of this piece,Play,Repeat,Record' && last.map(b => b.off).join() === 'false,true,true,false', `${name}: Play and Repeat pale, and Record ready (${last.map(b => `${b.n}${b.off ? ' (pale)' : ''}`)})`);
  check(foot.length === 7 && foot.every((b, i) => b.l >= 0 && b.r <= w && b.w >= 43.5 && b.h >= 43.5 && b.y === foot[0].y && b.hit && (!i || b.l >= foot[i - 1].r - 0.5)), `${name}: all seven buttons of the foot in one row, 44 px, none over another (${foot.map(b => `${Math.round(b.l)}-${Math.round(b.r)}`)})`);
  // What the first use brings is not fetched before it: the recorder, YouTube. (The metronome's file is, and is not started.)
  const early = await g.ev(`performance.getEntriesByType('resource').map(e => e.name).filter(n => /ReaderYouTube\\b|RecorderCard/.test(n)).join()`);
  check(!early && await g.ev(`!document.querySelector('[data-tool=sounds]')`), `${name}: and nothing else was loaded for it ${early}`);
  check(await g.until(`performance.getEntriesByType('resource').some(e => /ReaderTools\\.tsx/.test(e.name))`), `${name}: the metronome's file is fetched ahead, so the first Play is counted in`);
  await g.shot(`starts-${w}x${h}${size ? `-${size}` : ''}`);
  const before = { page: await g.ev(PAGE), drawn: await g.ev('drawn') };
  await g.tap('Record'); // "Recordings of this piece" begins with it too: the list
  await g.until(`document.querySelector('[data-tool=sounds]')`); await g.tap('Close Recordings'); await sleep(300);
  await g.ev(`document.querySelector('.dir-part-reader-foot [aria-label="Record"]').click()`);
  check(await g.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`), `${name}: one tap on Record opens the recorder, its microphone ready`);
  await sleep(300); await still(g, before, name);
  // The keys go back to the reader with the card: a pedal's Space turns the page, and does not open the microphone again.
  await g.tap('Close Record'); await g.until(`!document.querySelector('.dir-reader-rec-go')`); const [x, y] = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader-foot [aria-label="Record"]').getBoundingClientRect(); return [r.left + 22, r.top + 22]; })()`);
  await g.click(x, y); await g.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`); await g.tap('Close Record'); await sleep(400);
  check(await g.ev(`document.activeElement.classList.contains('dir-part-reader')`), `${name}: the recorder shut, the keys are the reader's again (${await g.ev('document.activeElement.className')})`);
  await g.done();
};
/** The bar's file missed as the part opened: nothing is said, and the next tap on the button asks for it again. */
const missed = async (w, h) => {
  const g = await open(w, h, { block: ['*/member/ReaderSounds.tsx*'] }), name = `${w} by ${h}, the recordings did not load`; await calm(g);
  check(await g.ev(`![...document.querySelectorAll('.dir-reader-bar, .dir-part-reader-changes')].some(e => e.offsetWidth)`), `${name}: nothing is said unasked`);
  await g.send('Network.setBlockedURLs', { urls: [] }); await g.tap('Recordings of this piece');
  check(await g.until(HAS('Add recordings')) && await g.ev(`!!document.querySelector('.dir-reader-bar')`), `${name}: with signal again, a tap brings the list and the bar`);
  await g.done();
};
const scored = async (w, h) => {
  const g = await open(w, h, { settings: { autoHide: false }, block: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*', '*://*.ytimg.com/*', '*://*.googlevideo.com/*'] }), name = `${w} by ${h}, a score to study`, LIST = `document.querySelector('[data-tool=sounds]')?.innerText ?? ''`;
  await g.key('Escape'); await g.until(`!document.querySelector('.dir-part-reader')`);
  await g.ev(`(() => { const li = [...document.querySelectorAll('[id^=m-piece] li')].find(l => l.textContent.trim().startsWith('Flute 1Updated')); window.piece = li.closest('[id^=m-piece]').id; [...document.getElementById(piece).querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Score')).click(); })()`);
  await g.until(`/^Score/.test(document.querySelector('.dir-part-reader-now')?.innerText ?? document.querySelector('.dir-part-reader')?.getAttribute('aria-label') ?? '')`, 15000); await g.until(HAS('Record')); await calm(g);
  await g.shot(`scored-${w}x${h}`);
  check(await g.ev(`['Mark', 'Save', 'Print', 'Bookmark'].every(n => ![...document.querySelectorAll('.dir-part-reader button')].some(b => b.offsetWidth && (b.getAttribute('aria-label') ?? '').startsWith(n)))`), `${name}: still only to read: no Mark, Save, Print or bookmark`);
  await g.tap('Recordings of this piece'); await g.until(HAS('Add recordings')); await g.ev(LOAD); await g.until(HAS('Play Slow')); await g.tap('Play Slow');
  check(await g.until(`document.querySelector('.dir-part-reader-foot [aria-label="Pause"]')`), `${name}: a recording is added to its piece, and plays`);
  await g.tap('Find on YouTube'); await g.until(`document.querySelector('.dir-reader-tube-sheet')`); if (await g.ev(HAS('I agree'))) await g.tap('I agree'); await g.until(`document.querySelector('.dir-reader-tube-sheet input')`);
  const words = await g.ev(`document.querySelector('.dir-reader-tube-sheet input')?.value ?? ''`); check(/Strauss/.test(words), `${name}: Find on YouTube starts with the composer too ("${words}")`);
  check(await g.ev(`['.dir-reader-tube-sheet input', '.dir-part-reader-page canvas'].map(s => document.querySelector(s).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))).join()`) === 'true,false', `${name}: a right click has its menu in a text box, for Paste, and none on the page`);
  await g.key('Escape'); await g.until(`!document.querySelector('.dir-reader-tube-sheet')`); await sleep(400);
  if (await g.ev(HAS('Close Recordings'))) await g.tap('Close Recordings'); await sleep(300); await g.ev(`document.querySelector('.dir-part-reader-foot [aria-label="Record"]').click()`);
  check(await g.until(`document.querySelector('.dir-reader-rec-go:not(:disabled)')`), `${name}: and the recorder opens on it`);
  await g.ev(`document.querySelector('.dir-reader-rec-go').click()`); await g.until(`document.body.innerText.includes('Recording.')`, 15000); await sleep(800); await g.ev(`document.querySelector('[aria-label="Stop recording"]').click()`);
  await g.until(`document.querySelector('.dir-reader-rec[data-phase="took"]')`, 15000); await g.tap('Save');
  check(await g.until(`document.querySelector('[data-tool=sounds]')`) && !await g.ev(`document.body.innerText.includes('the piece you began it on')`), `${name}: Save opens the list with the take: it is this piece's`); await g.tap('Close Recordings');
  await g.key('Escape'); if (!await g.ev(`!document.querySelector('.dir-part-reader')`)) await g.key('Escape'); await g.until(`!document.querySelector('.dir-part-reader')`);
  await g.ev(`[...document.getElementById(piece).querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Flute 1Updated')).click()`); await g.until(HAS('Mark'), 15000); await calm(g);
  await g.tap('Recordings of this piece');
  check(await g.until(HAS('Play Slow')) && await g.ev(`!/other pieces/.test(${LIST})`), `${name}: what was added there is with the player's own part of the piece`);
  check(!g.errors.length, `${name}: no errors ${g.errors.slice(0, 2).join(' ')}`); await g.done();
};
/** A take in the other layouts, Auto-dismiss off and the score beside: its note moves the page in neither. Then its card after the
 *  device turned with the bars away, and the pedal that ends finger drawing and opens the next piece in one press. */
const take = async (w, h) => {
  const refused = async (g, what) => { const before = { page: await g.ev(PAGE), drawn: await g.ev('drawn') }; await g.ev(`document.querySelector('.dir-part-reader-now').click()`); await sleep(100); await g.ev(`[...document.querySelectorAll('[data-at="title"] button')].find(b => !b.disabled).click()`); await g.until(`/^You are recording/.test(document.querySelector('.dir-part-reader-note[role=alert]')?.innerText ?? '')`); await sleep(400); await still(g, before, `${w} by ${h}, ${what}: "You are recording"`); };
  const g = await open(w, h, { settings: { autoHide: false } }); await single(g); await record(g); await refused(g, 'Auto-dismiss off'); await g.done();
  const s = await open(w, h); await single(s); await beside(s); await record(s); await refused(s, 'the score beside');
  // The note lies over the score's own buttons: a tap goes through it, and puts it away.
  const zoom = await s.ev(`(() => { const b = [...document.querySelectorAll('.dir-study-bar button')].find(b => /zoom in/i.test(b.getAttribute('aria-label') ?? '') || b.title === 'Zoom in'), r = b.getBoundingClientRect(), at = [r.left + r.width / 2, r.top + r.height / 2]; return b.contains(document.elementFromPoint(...at)) ? at : null; })()`);
  check(zoom, `${w} by ${h}: "You are recording" lets a tap through to the score's buttons`);
  if (zoom) { await s.click(...zoom); check(await s.until(`!document.querySelector('.dir-part-reader-over > *')`), `${w} by ${h}: and the tap puts it away`); }
  // While a take goes on the top bar is away (#reader-rec-screen), so it ends here.
  await s.ev(`document.querySelector('[aria-label="Stop recording"]').click()`); await s.until(`document.querySelector('.dir-reader-rec-rows')`); await s.ev(`[...document.querySelectorAll('.dir-reader-rec-rows button')].find(b => b.textContent.trim() === 'Save').click()`); await s.until(HAS('Close Recordings')); await s.tap('Close Recordings');
  // A press on the score that shuts a menu but never becomes a click: the next key still turns the score.
  const SCORE = `document.querySelector('.dir-study-page').textContent`, was = await s.ev(SCORE);
  if (await s.ev(OFF)) { await s.key('Tab'); await s.until(`!(${OFF})`); await sleep(400); }
  await s.tap('More'); await s.until(`document.querySelector('.dir-part-reader-changes-at > [aria-label="More"]')`);
  const [x, y] = await s.ev(`(() => { const r = document.querySelector('.dir-study-label').getBoundingClientRect(); return [r.left + 5, r.top + 5]; })()`);
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: w / 2, y: h - 20, button: 'left', clickCount: 1 });
  check(await s.until(`!document.querySelector('.dir-part-reader-changes-at > [aria-label="More"]')`), `${w} by ${h}: a press on the score shuts the menu`);
  await s.ev(`document.querySelector('.dir-study-tools [title="Next page"]').focus()`);
  await s.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(200);
  check(await s.ev(SCORE) !== was, `${w} by ${h}: and the next key turns the score (${was}, ${await s.ev(SCORE)})`);
  await s.done();
  const t = await open(w, h, { settings: { nextPiece: true } }); await single(t);
  await t.key('End'); await sleep(300); await t.tap('Mark'); await t.until(HAS('Done marking')); await t.key('PageDown');
  check(await t.until(`/Blue Danube/.test(document.querySelector('.dir-part-reader-now')?.innerText ?? '')`, 15000), `${w} by ${h}: the pedal at the end, while a finger writes, opens the next piece at the first press`);
  await calm(t); await record(t); await t.until(OFF, 12_000);
  await t.send('Emulation.setDeviceMetricsOverride', { width: h, height: w, deviceScaleFactor: 1, mobile: false }); await sleep(600); await t.key('Tab'); await t.until(`!(${OFF})`); await sleep(500);
  const at = await t.ev(`(() => { const b = document.querySelector('.dir-part-reader-foot [aria-label="Record"]').getBoundingClientRect(); return { x: b.left + b.width / 2, aim: innerWidth - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rd-tool-aim')) }; })()`);
  check(Math.abs(at.x - at.aim) < 1.5, `${w} by ${h}: turned with the bars away, the recorder's card points at its button once they are back (${JSON.stringify(at)})`);
  await t.done();
};
/** A phone on its side, its camera at one end (#reader-notch): every button, and every word of a note, is clear of it. */
const notch = async (w, h) => {
  const g = await open(w, h, { hints: true }), name = `${w} by ${h}, the camera at the side`, IN = 62;
  await g.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: IN, right: IN, bottom: 20 } }); await sleep(400);
  const OUT = sel => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(b => b.offsetWidth).filter(b => { const r = b.getBoundingClientRect(); return r.left < ${IN} - 1 || r.right > innerWidth - ${IN} + 1; }).map(b => b.getAttribute('aria-label') ?? b.textContent.slice(0, 20)).join()`;
  const all = '.dir-part-reader-head button, .dir-part-reader-foot button, .dir-part-reader-float button, .dir-part-reader-arrow, .dir-part-reader-tip > *';
  check(!await g.ev(OUT(all)), `${name}: the buttons and the note are clear of it ${await g.ev(OUT(all))}`); await g.shot(`${w}x${h}-notch`);
  await g.tap('Got it'); await g.tap('Got it'); await g.ev(PAST_FRONT);
  await g.tap('Setlist: '); await sleep(300);
  const got = await g.ev(`(() => { const b = document.querySelector('.dir-part-reader-foot [aria-label^="Setlist: "]').getBoundingClientRect(), c = document.querySelector('.dir-part-reader-changes-at[data-at="foot"]'), r = c.firstElementChild.getBoundingClientRect(); return { x: b.left + b.width / 2, tip: c.getBoundingClientRect().right - parseFloat(getComputedStyle(c, '::before').right) - 7, left: r.left }; })()`);
  check(Math.abs(got.x - got.tip) < 1.5 && got.left >= IN, `${name}: the Setlist is clear of it and points at its button (${JSON.stringify(got)})`);
  await g.key('Escape');
  // Every other card, on the camera's side or not.
  for (const [button, card] of [['More', '.dir-part-reader-changes-at > [aria-label="More"]'], ['Bookmarks', '.dir-part-reader-changes-at > [aria-label="Bookmarks"]'], ['Tuner', '[data-tool=tuner] > *'], ['Metronome, ', '[data-tool=metro] > *'], ['Record', '[data-tool=takes] > *']]) {
    if (button === 'Record') { await g.tap('Recordings of this piece'); await g.until(`document.querySelector('.dir-part-reader-foot [aria-label="Record"]')`); await g.key('Escape'); await g.until(`!document.querySelector('[data-tool=sounds]')`); }
    if (button === 'Record') await g.ev(`document.querySelector('.dir-part-reader-foot [aria-label="Record"]').click()`); else await g.tap(button); await g.until(`document.querySelector('.dir-part-reader ${card}')`); await sleep(300);
    const c = await g.ev(`(() => { const r = document.querySelector('.dir-part-reader ${card}').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; })()`);
    check(c[0] >= IN && c[1] <= w - IN, `${name}: the card of ${button.replace(', ', '')} is clear of it (${c})`);
    await g.shot(`${w}x${h}-notch-${button.trim().replace(',', '')}`);
    await g.key('Escape'); await g.until(`!document.querySelector('.dir-part-reader ${card}')`);
  }
  await g.tap('Mark'); await g.until(HAS('Done')); await sleep(300);
  const bars = '.dir-part-reader-tools';
  check(!await g.ev(OUT(bars)), `${name}: and what marking shows ${await g.ev(OUT(bars))}`);
  for (const [tray, box] of [['Stamps', '.dir-part-reader-tray:not([data-open="off"])'], ['Shapes', '.dir-part-reader-shapecard:not([data-open="off"])']]) {
    // By script: on a phone on its side the tray that is open lies over the bar.
    await g.ev(`[...document.querySelectorAll('.dir-part-reader-tools button')].find(b => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith('${tray}')).click()`); await g.until(`document.querySelector('${box}')?.getAttribute('aria-label')?.startsWith('${tray}')`); await sleep(300);
    check(!await g.ev(OUT(box)), `${name}: the tray of ${tray}`); await g.shot(`${w}x${h}-notch-${tray}`);
  }
  // By script: the tray lies over the bar on a phone on its side.
  await g.ev(`[...document.querySelectorAll('.dir-part-reader-tools button')].find(b => /^Done/.test((b.getAttribute('aria-label') ?? b.textContent).trim())).click()`); await g.until(`!document.querySelector('.dir-part-reader').hasAttribute('data-draw')`); await sleep(400); if (await g.ev(OFF)) { await g.key('Tab'); await sleep(400); }
  await g.tap('More'); await g.until(HAS('Settings')); await g.tap('Settings'); await g.tap('Annotations');
  await g.ev(`[...document.querySelectorAll('.dir-part-reader button')].find(b => b.textContent.trim().startsWith('Erased')).click()`); await g.until(`document.querySelector('.dir-part-reader-changes')`); await sleep(300);
  check(!await g.ev(OUT('.dir-part-reader-changes')), `${name}: the Erased card`); await g.key('Escape');
  await g.tap('More'); await g.tap('Edition'); await g.tap('Crop'); await g.until(`document.querySelector('.crop-mode button')`); await sleep(300);
  check(!await g.ev(OUT('.crop-mode button')), `${name}: and Crop ${await g.ev(OUT('.crop-mode button'))}`);
  await g.done();
  // The score beside: the part begins in the middle of the screen, so only what is at the ends keeps clear.
  const s = await open(w, h); await single(s); await beside(s);
  const inner = await s.ev(`(() => { const p = document.querySelector('.dir-part-reader-area').getBoundingClientRect(), b = document.querySelector('.dir-part-reader-arrow[data-to="back"]').getBoundingClientRect(); return Math.round(b.left - p.left); })()`);
  await s.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: IN, right: IN, bottom: 20 } }); await sleep(500);
  const now = await s.ev(`(() => { const p = document.querySelector('.dir-part-reader-area').getBoundingClientRect(), b = document.querySelector('.dir-part-reader-arrow[data-to="back"]').getBoundingClientRect(); return { back: Math.round(b.left - p.left), next: Math.round(document.querySelector('.dir-part-reader-arrow[data-to="on"]').getBoundingClientRect().right), words: Math.round(document.querySelector('.dir-study-label').getBoundingClientRect().left) }; })()`);
  check(now.back === inner && now.next <= w - IN && now.words >= IN, `${name}: the score beside: the arrow in the middle stays put, the ends keep clear (${inner}, ${JSON.stringify(now)})`);
  await s.shot(`${w}x${h}-notch-score`); await s.done();
};
/** Half a minute of a low note, put in "Add recordings". */
const LOAD = `(() => { const n = 8000 * 30, b = new DataView(new ArrayBuffer(44 + n)), t = (p, s) => [...s].forEach((c, i) => b.setUint8(p + i, c.charCodeAt(0))); t(0, 'RIFF'); b.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); t(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); const d = new DataTransfer(); d.items.add(new File([b], 'Slow.wav', { type: 'audio/wav' })); const i = document.querySelector('[data-tool=sounds] input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`;
/** A recording begins to play where the bars stay, or the score is beside: its timeline takes the page strip's place. */
const plays = async (w, h) => {
  for (const what of ['Auto-dismiss off', 'the score beside', 'Auto-dismiss off, no strip', 'the score beside, no strip', 'Auto-dismiss off, the score beside, no strip']) {
    const g = await open(w, h, { settings: { autoHide: !what.includes('Auto'), minis: !what.includes('no strip') } });
    if (what.includes('beside')) { await single(g); await beside(g); }
    await calm(g);
    // On a busy Mac the bars have gone by themselves by now.
    if (await g.ev(OFF)) { await g.key('Tab'); await g.until(`!(${OFF})`); await sleep(400); }
    const before = { page: await g.ev(PAGE), drawn: await g.ev('drawn') };
    await g.tap('Recordings of this piece'); await g.until(HAS('Add recordings')); await g.ev(LOAD); await g.until(HAS('Play Slow')); await g.tap('Play Slow');
    check(await g.until(`document.querySelector('.dir-part-reader-foot .dir-reader-time')`), `${w} by ${h}, ${what}: the timeline is there`); await sleep(500);
    await still(g, before, `${w} by ${h}, ${what}: a recording plays`);
    await g.shot(`plays-${w}x${h}-${what.replace(/\W+/g, '-')}`);
    // Where the timeline lies: all of it can be pressed, and the tools float clear of it.
    const hit = `[...document.querySelectorAll('.dir-part-reader-foot .dir-reader-slider, .dir-part-reader-footright button, .dir-part-reader-pageno, .dir-part-reader-arrow')].filter(b => b.offsetWidth).filter(b => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map(b => b.getAttribute('aria-label')).join()`;
    await g.tap('Close Recordings'); await g.until(`!document.querySelector('[data-tool=sounds]')`);
    if (await g.ev(OFF)) { await g.key('Tab'); await g.until(`!(${OFF})`); await sleep(400); }
    check(!await g.ev(hit), `${w} by ${h}, ${what}: the timeline, the tools, the page number and the arrows are clear of each other ${await g.ev(hit)}`);
    // Bars that stay never uncover what they lie on. (Beside a score the page number may.)
    if (what.includes('Auto')) check(await g.ev(`(() => { const end = Math.min(...['.dir-part-reader-page canvas', '.dir-part-reader-area'].map(q => document.querySelector(q).getBoundingClientRect().bottom)); return ['.dir-part-reader-footright', '.dir-part-reader-foot'].every(q => document.querySelector(q).getBoundingClientRect().top >= end - 1); })()`), `${w} by ${h}, ${what}: no music is under the timeline or the tools`);
    // The narrow row beside the tools holds an hour's times, and the words of a file that will not play, at the largest text.
    if (what === 'Auto-dismiss off, no strip') {
      const fits = `(() => { const t = document.querySelector('.dir-reader-time'), r = document.createRange(); r.selectNodeContents(t); const a = r.getBoundingClientRect(), b = t.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 && a.right <= b.right + 1; })()`;
      // Written and measured in one go: the recording is playing, and would write its own time back.
      await g.ev(`void (document.documentElement.dataset.mSize = 'largest')`); await sleep(300);
      check(await g.ev(`(() => { for (const s of document.querySelectorAll('.dir-reader-time > :not(.dir-reader-slider)')) s.textContent = '1:12:58'; return ${fits}; })()`), `${w} by ${h}: an hour's times fit the narrow row at the largest text`);
      check(await g.ev(`(() => { document.querySelector('.dir-reader-time').textContent = 'This device cannot play that recording.'; return ${fits}; })()`), `${w} by ${h}: and so do the words of a file that will not play`);
    }
    // A piece with no Setlist has no piece before or after: its arrows give way too, or Record is alone on a row.
    await g.ev(`document.querySelector('.dir-part-reader-foot [title="Setlist"]')?.remove()`);
    check(await g.ev(`new Set([...document.querySelectorAll('.dir-part-reader-foot button')].filter(b => b.offsetWidth && !b.closest('[data-tool]')).map(b => Math.round(b.getBoundingClientRect().top + b.offsetHeight / 2))).size`) === 1, `${w} by ${h}, ${what}: with no Setlist the buttons are still one row`);
    if (w < 375) check(await g.ev(`document.querySelector('.dir-part-reader-footleft').offsetWidth`) === 0, `${w} by ${h}, ${what}: and no line stands alone before them`);
    await g.done();
  }
};
/** "You are recording" stays when the tap that asks for the next piece raises it, and goes with a half turn or a scroll by the pedal. */
const noted = async (w, h) => {
  const g = await open(w, h, { settings: { nextPiece: true } }), NOTE = `/^You are recording/.test(document.querySelector('.dir-part-reader-note[role=alert]')?.innerText ?? '')`, how = h > 500 ? 'a half turn' : 'a scroll';
  if (h > 500) await g.ev(`localStorage.setItem('hub.partReader.half', '1')`);
  await single(g); await record(g);
  await g.ev(`document.querySelector('.dir-part-reader-now').click()`); await sleep(100); await g.ev(`[...document.querySelectorAll('[data-at="title"] button')].find(b => !b.disabled).click()`); await g.until(NOTE);
  await g.key('PageDown'); check(await g.until(`!(${NOTE})`) && await g.ev(`/^1\\D/.test(document.querySelector('.dir-part-reader-pageno, .dir-part-reader-flash').textContent)`), `${w} by ${h}: ${how} on the same page puts "You are recording" away`);
  // Two fingers that turn past the end say it as the first lifts; the second does not take it away.
  const two = async (x0, x1, y) => { const at = x => [{ x, y, id: 0 }, { x, y: y + 60, id: 1 }]; await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(x0) }); for (let i = 1; i < 6; i++) { await g.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(x0 + (x1 - x0) * i / 5) }); await sleep(16); } await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: at(x1).slice(1) }); await sleep(60); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  await g.key('End'); await g.until(`/^3\\D/.test(document.querySelector('.dir-part-reader-pageno, .dir-part-reader-flash')?.textContent ?? '')`); await calm(g);
  // A page that scrolls is read to its end first.
  for (let i = 0; i < 12 && !await g.ev(NOTE); i++) { await g.click(w * 0.85, h * 0.32); await sleep(350); }
  await sleep(300); check(await g.ev(NOTE), `${w} by ${h}: a tap at the right of the last page says it, and its own lift does not take it away`);
  await g.click(w * 0.15, h * 0.32); check(await g.until(`!(${NOTE})`), `${w} by ${h}: the next tap does`);
  if (h > 500) { await g.key('End'); await sleep(400); await two(w * 0.8, w * 0.3, h * 0.2); await sleep(500); check(await g.ev(NOTE), `${w} by ${h}: two fingers past the end say it, and it stays`); }
  await g.done();
};
/** The first time, at the largest text on the smallest phone: the notes give way, never the foot. */
const first = async (w, h, size) => {
  const g = await open(w, h, { size, hints: true }), name = `first time, ${w} by ${h}, ${size || 'normal'} text`;
  await g.shot(`first-${w}x${h}-${size}`);
  check(!await g.ev(SEEN('.dir-part-reader-head button, .dir-part-reader-foot button, .dir-part-reader-float button, .dir-part-reader-tip button')), `${name}: every button is on the screen ${await g.ev(SEEN('.dir-part-reader-head button, .dir-part-reader-foot button, .dir-part-reader-float button, .dir-part-reader-tip button'))}`);
  const cut = await g.ev(`[...document.querySelectorAll('.dir-part-reader-hint, .dir-part-reader-tip')].map(e => [e.offsetHeight, e.scrollHeight - e.clientHeight].join('/')).join()`);
  console.log(`     ${name}: notes, height and what is cut off: ${cut}`);
  check(!(await g.ev(`[...document.querySelectorAll('.dir-part-reader-tip button, .dir-part-reader-float button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && getComputedStyle(b).visibility === 'visible' && !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map(b => b.getAttribute('aria-label') ?? b.textContent).join()`)), `${name}: the note's button and the pills are clear of each other and of the bars`);
  check(await g.ev(`(() => { const n = document.querySelector('.dir-part-reader-pageno'), a = n.getBoundingClientRect(); return getComputedStyle(n).visibility !== 'visible' || ![...document.querySelectorAll('.dir-part-reader-arrow')].some(b => { const r = b.getBoundingClientRect(); return r.width && r.left < a.right && a.left < r.right && r.top < a.bottom && a.top < r.bottom; }); })()`), `${name}: and the page number of the arrows`);
  check(await g.ev(`(() => { const [n, f] = ['.dir-part-reader-pageno', '.dir-part-reader-footright'].map(s => document.querySelector(s)), a = n.getBoundingClientRect(), b = f.getBoundingClientRect(); return getComputedStyle(n).visibility !== 'visible' || a.bottom <= b.top || a.right <= b.left; })()`), `${name}: and the two pills of each other`);
  const NOTE = `document.querySelector('.dir-part-reader-tip')?.innerText ?? ''`;
  await sleep(4500); check(await g.ev(`/^Tap the arrow/.test(${NOTE})`), `${name}: how to turn stays until it is put away`);
  await g.tap('Got it'); check(await g.until(`/^You can write/.test(${NOTE})`), `${name}: Got it, then it says the pen is there`);
  await g.tap('Got it'); check(await g.until(`!${NOTE}`), `${name}: Got it, and the page is clear`);
  await g.tap('More'); await g.tap('Help'); check(await g.until(`/^Tap the arrow/.test(${NOTE})`), `${name}: Help in the menu says it again`);
  // At the largest text on a phone the note lies over the arrow; a pedal still turns.
  await g.key('Escape'); check(await g.until(`!${NOTE}`) && await g.ev(`!!document.querySelector('.dir-part-reader')`), `${name}: Escape puts Help away, not the part`);
  await g.tap('More'); await g.tap('Help'); await g.until(`/^Tap the arrow/.test(${NOTE})`);
  check(await g.ev(`(() => { const n = document.querySelector('.dir-part-reader-tip'); return n.hasAttribute('data-more') === n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).pointerEvents === (n.hasAttribute('data-more') ? 'auto' : 'none'); })()`), `${name}: a note takes the finger only when it is cut`);
  // On its side a page is read down first, so it takes some presses.
  for (let i = 0; i < (h > 500 ? 1 : 14) && await g.ev(`!!(${NOTE})`); i++) await (w < 600 ? g.key('PageDown') : g.tap('Next page'));
  check(await g.until(`!${NOTE}`), `${name}: and turning a page puts it away`);
  await g.done();
};

try {
  for (let i = 0; i < 200 && !(await fetch(`${base}/director`).then(r => r.ok, () => false)); i++) await sleep(200);
  const only = arg('--only') ?? '', size = /^\d+x\d+$/.test(only) && only.split('x').map(Number), named = !size && only ? only.split(',') : null;
  await (await open(834, 1194)).done();
  // Two at a time: this may not be all the Mac is doing.
  const two = (name, run, ...pairs) => pairs.map(sizes => [name, sizes.map(a => () => run(...a))]);
  const parts = [
    ['numbers', [() => numbers(), () => first(320, 568, 'largest')]],
    ['piano', [piano]],
    ...two('home', home, [[320, 568], [375, 812]], [[568, 320], [834, 1194]]),
    ...two('notch', notch, [[667, 375], [874, 402]]),
    ...two('starts', starts, [[320, 568, ''], [320, 568, 'largest']], [[375, 812, ''], [360, 640, '']], [[568, 320, ''], [640, 520, '']], [[744, 1133, ''], [1194, 834, '']]),
    ['missed', [() => missed(834, 1194)]],
    ...two('scored', scored, [[375, 812], [834, 1194]]),
    ...two('plays', plays, [[320, 568], [375, 812]], [[375, 620], [480, 700]]),
    ...two('first', first, [[375, 812, 'largest'], [834, 1194, '']], [[568, 320, 'largest'], [667, 375, '']], [[320, 568, ''], [375, 667, 'larger']], [[402, 714, ''], [874, 402, '']], [[600, 560, ''], [640, 520, '']]),
    ['bars', [() => slides(375, 812), () => slides(834, 1194)]], ['bars', [() => waits(834, 1194), () => noFlash(375, 812)]],
    ...two('pills', pills, [[320, 568], [375, 812]], [[568, 320], [834, 1194]]),
    ...two('ask', ask, [[320, 568], [834, 1194]], [[667, 375]]),
    ...two('cards', cards, [[320, 568], [375, 812]], [[568, 320], [834, 1194]]),
    ...two('late', late, [[320, 568], [375, 812]], [[568, 320], [834, 1194]]),
    ...two('take', take, [[375, 812], [834, 1194]]),
    ...two('noted', noted, [[375, 812], [667, 375]]),
    ...two('reads', reads, [[320, 568], [375, 812]], [[667, 375], [834, 1194]], [[744, 1133], [1194, 834]]),
  ];
  if (named?.some(n => !parts.some(([name]) => name === n))) throw new Error(`--only knows ${[...new Set(parts.map(([n]) => n))]}`);
  if (size) await reads(...size); else for (const [name, runs] of parts) if (!named || named.includes(name)) await Promise.all(runs.map(f => f()));
} catch (e) { check(false, String(e?.stack ?? e)); }
await new Promise(r => { p.once('exit', r); p.kill('SIGKILL'); });
if (server) process.kill(-server.pid);
rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-layout browser check: ok');
process.exit(failed ? 1 : 0);
