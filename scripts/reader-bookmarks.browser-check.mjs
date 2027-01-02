#!/usr/bin/env node
/**
 * Bookmarks in the reader (#reader-bookmarks) in a real Chrome, on the AISO fixtures' whole concert (a book of several
 * parts): make, change, move, take off and go to one, with a finger, at iPad and phone sizes. By hand, a minute or two.
 *
 *   node scripts/reader-bookmarks.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--size 375x812]
 *
 * Without --url it starts its own dev server. Not an iPad: the on-screen keyboard is the Simulator's to show.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PAST_FRONT } from './reader-past-front.mjs';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5800 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'bookmarks-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function run(w, h, short = false) {
  const at = `${w} by ${h}`;
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1'); } catch { /* Chrome's own error page has no storage */ }` });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } check(false, `${at}: waited in vain for ${what}`); return false; };
  /** The button of that name in the reader, on screen and not put away. */
  const FIND = name => `[...document.querySelectorAll('.dir-part-reader button')].find(b => b.offsetWidth && !b.closest('[inert]') && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  const dab = async q => { await touch('touchStart', [q]); await touch('touchEnd', []); await sleep(150); };
  /** A finger on the middle of it, where it is drawn, brought into sight first. */
  const tapOn = async (find, what) => {
    const q = await ev(`(() => { const b = ${find}; if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!q) return check(false, `${at}: there is ${what}`);
    await dab(q); await sleep(450);
  };
  const tap = name => tapOn(FIND(name), `a button ${name}`);
  const key = async k => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: { Escape: 27, Enter: 13, ArrowRight: 39, ArrowLeft: 37, Backspace: 8 }[k], ...(k === 'Enter' ? { text: '\r' } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k }); await sleep(450); };
  /** The words typed over all of a name box. */
  const type = async (box, text) => { await ev(`(() => { const t = document.querySelector(${JSON.stringify(box)}); t.focus(); t.select(); })()`); await send('Input.insertText', { text }); await sleep(250); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${at.replaceAll(' ', '')}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  /** What is kept: each part's bookmarks, by the part's path. */
  const kept = () => ev(`Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('hub.fixture.marks') ?? '{}')).filter(([k]) => /^markings\\/[^/]+\\/parts$/.test(k)).flatMap(([, d]) => Object.values(d)).filter(d => d.prefs?.bm?.length).map(d => [d.path, d.prefs.bm]))`);
  const pageNow = () => ev(`document.querySelector('.dir-part-reader-page canvas').getAttribute('aria-label')`);
  const rows = () => ev(`[...document.querySelectorAll('.rd-bm-go > span')].map(s => [s.firstChild.textContent, s.querySelector('small').textContent])`);
  const open = async () => { await ev(`window.dispatchEvent(new Event('resize'))`); if (await ev(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`)) { await dab([w / 2, h / 2]); await sleep(600); } await tapOn(`document.querySelector('.dir-part-reader button[aria-label^="Bookmarks"]')`, 'the Bookmarks button'); };
  const start = async () => {
    await send('Page.navigate', { url: `${base}/director?role=member` });
    const ALL = `[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Open all my music'))`;
    await until(ALL, 40_000);
    await ev(`${ALL}.click()`);
    await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1500);
    check(await ev(PAST_FRONT), `${at}: past the concert's own page`); await sleep(800);
  };
  await start();
  if (short) {
    // ── A phone on its side, the largest text: three bookmarks, so the list scrolls ──
    await open(); await tap('Add a bookmark'); await tap('Save bookmark');
    await ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks')); for (const [k, d] of Object.entries(a)) if (/\\/parts$/.test(k)) for (const v of Object.values(d)) if (v.prefs?.bm?.length) v.prefs.bm = [1, 2, 3].map(p => ({ p, n: 'Bookmark ' + p })); localStorage.setItem('hub.fixture.marks', JSON.stringify(a)); })()`);
    await start(); await ev(`document.documentElement.dataset.mSize = 'largest'`); await open();
    const SHEET = `document.querySelector('.dir-bm')`;
    check(await ev(`${SHEET}.scrollHeight > ${SHEET}.clientHeight`), `${at}: three bookmarks make the list scroll`);
    await tap('Change Bookmark 3'); await sleep(300);
    check(await ev(`(() => { const s = ${SHEET}.getBoundingClientRect(); return [...document.querySelectorAll('.rd-bm-card .dir-part-reader-menu-head button, .rd-bm-name')].every(e => { const r = e.getBoundingClientRect(); return r.top >= s.top && r.bottom <= s.bottom; }); })()`), `${at}: a card opened from a scrolled list shows its X, tick and name`);
    await shot('sideways-card');
    await ev(`${SHEET}.scrollTop = 999`); await key('Escape');
    check(await ev(`${SHEET}.scrollTop === 0`), `${at}: back on the list, it starts at the top`);
    await tapOn(`document.querySelector('.rd-bm-edit')`, 'Edit');
    check(await ev(`(() => { const b = document.querySelector('.rd-bm-edit'), r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(); return b.scrollWidth <= b.clientWidth && t.right <= ${SHEET}.getBoundingClientRect().right; })()`), `${at}: "Done" is all there`);
    await shot('sideways-edit');
    await raw('Target.disposeBrowserContext', { browserContextId });
    return;
  }
  const first = await pageNow();

  // ── The first bookmark: the card opens on this page ──
  await open();
  check(await ev(`!!(${FIND('Add a bookmark')})`), `${at}: with none, the list offers Add a bookmark`);
  await shot('empty');
  /** Where the card's left edge is on each frame as it comes in. */
  await ev(`window.xs = []; (function look() { const c = document.querySelector('.rd-bm-card'); if (c) window.xs.push(Math.round(c.getBoundingClientRect().left)); if (window.xs.length < 60) requestAnimationFrame(look); })()`);
  await tap('Add a bookmark'); await sleep(600);
  const xs = await ev(`window.xs`);
  check(new Set(xs).size > 5 && xs.every((x, i) => !i || x <= xs[i - 1]), `${at}: the card slides in from the right (${[...new Set(xs)].slice(0, 6).join(', ')} to ${xs.at(-1)})`);
  await until(`document.querySelector('.rd-bm-picture img')`, 20_000);
  check(await ev(`document.querySelector('.rd-bm-name').value === 'Bookmark 1' && document.querySelector('.rd-bm-page > input').value === '1' && document.activeElement.tagName !== 'TEXTAREA'`), `${at}: it suggests Bookmark 1 on page 1, and raises no keyboard`);
  const fits = `(() => { const s = document.querySelector('.dir-bm').getBoundingClientRect(), t = document.querySelector('.rd-bm-tick').getBoundingClientRect(); return s.left >= 0 && s.right <= innerWidth && s.bottom <= innerHeight && t.top >= s.top && t.right <= s.right; })()`;
  check(await ev(fits), `${at}: the card is on the screen, its tick in sight`);
  await shot('card');
  await tap('Save bookmark');
  check(JSON.stringify((await rows()).map(r => r[0])) === '["Bookmark 1"]', `${at}: the tick keeps it and the list is back`);
  let had = Object.entries(await kept());
  check(had.length === 1 && had[0][1][0].p === 1 && had[0][1][0].c === '#d11a2a', `${at}: kept with its part, on that part's page 1 (${JSON.stringify(had)})`);
  const partOne = had[0]?.[0];

  // ── A second: another page by the arrow, another colour, a long name ──
  await tap('New bookmark');
  const long = 'Letter B after the fermata';
  await tap('Page after'); await tap('Colour:');
  await shot('colours');
  await tap('Blue'); await type('.rd-bm-name', long);
  await tap('Save bookmark');
  had = (await kept())[partOne] ?? [];
  check(had.length === 2 && had[1].p === 2 && had[1].n === long && had[1].c !== had[0].c, `${at}: a second on page 2, in its colour, and the first stays (${JSON.stringify(had)})`);
  check(await ev(`!!(${FIND('Filter by colour')})`), `${at}: two colours in use, so the list can be filtered by colour`);
  await tap('Filter by colour'); await tap('Blue');
  check((await rows()).length === 1 && (await rows())[0][0] === long, `${at}: only that colour's`);
  await tap('Filter by colour');

  // ── Escape leaves the card, then the panel, and never the part ──
  await tap('New bookmark');
  check(await ev(`document.querySelector('.rd-bm-name').value === 'Bookmark 2' && document.querySelector('.rd-bm-colours, [aria-label^="Colour:"]').getAttribute('aria-label') === 'Colour: Blue'`), `${at}: the next is Bookmark 2, in the colour last used`);
  check(await ev(`document.querySelector('.rd-bm-there')?.textContent ?? ''`).then(s => s.includes('Bookmark 1')), `${at}: this page has one, and the card says the tick replaces it`);
  await key('Escape');
  check(await ev(`!!document.querySelector('.dir-bm') && !document.querySelector('.rd-bm[data-card]')`), `${at}: Escape goes back to the list`);
  await key('Escape');
  check(await ev(`!document.querySelector('.dir-bm') && !!document.querySelector('.dir-part-reader')`), `${at}: and again shuts the panel, not the part`);
  check((await kept())[partOne].length === 2, `${at}: nothing was changed by looking`);

  // ── A bookmark made before colours: still there, name and page ──
  await ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks')); for (const [k, d] of Object.entries(a)) if (/\\/parts$/.test(k)) for (const v of Object.values(d)) for (const b of v.prefs?.bm ?? []) delete b.c; localStorage.setItem('hub.fixture.marks', JSON.stringify(a)); })()`);
  await start();
  await open();
  check(JSON.stringify((await rows()).map(r => [r[0], r[1].replace(/^.*· /, '')])) === JSON.stringify([['Bookmark 1', 'Page 1'], [long, 'Page 2']]), `${at}: old bookmarks keep their names and pages (${JSON.stringify(await rows())})`);
  await shot('list');

  // ── Tapping one goes there, and a pedal turns the page ──
  await tapOn(`[...document.querySelectorAll('.rd-bm-go')][1]`, 'the second row');
  await sleep(500);
  const there = await pageNow();
  check(there !== first && /page 2 of/.test(there), `${at}: a tap goes to it (${there})`);
  check(await ev(`!document.querySelector('.dir-bm') && document.querySelector('.dir-part-reader').dataset.bars === 'off' && document.activeElement === document.querySelector('.dir-part-reader')`), `${at}: the panel and bars are out of the way and the reader has the keys`);
  await key('ArrowLeft');
  check(await pageNow() === first, `${at}: a pedal turns the page`);

  // ── Another part of the book: its own page 1, saved under it ──
  for (let n = 0; n < 40 && !(n && /page 1 of/.test(await pageNow()) && await ev(`!!document.querySelector('.dir-part-reader button[aria-label^="Bookmarks"]')`)); n++) await key('ArrowRight');
  const second = await pageNow();
  await open(); await tap('New bookmark');
  await tap('Save bookmark');
  const both = await kept();
  check(Object.keys(both).length === 2 && both[partOne].length === 2 && Object.entries(both).some(([k, v]) => k !== partOne && v[0].p === 1), `${at}: in the next part it is kept under that part, on its page 1 (${second}; ${JSON.stringify(both)})`);
  check((await rows()).length === 3 && (await rows()).every(r => /Page [12]$/.test(r[1])), `${at}: the list has all three, by each piece's own pages (${JSON.stringify((await rows()).map(r => r[1]))})`);

  // ── Changed by its i: moved to another page ──
  await tap(`Change ${long}`);
  await type('.rd-bm-page > input', '1'); await type('.rd-bm-name', 'Coda');
  check(await ev(`document.querySelector('.rd-bm-there')?.textContent ?? ''`).then(s => s.includes('Bookmark 1')), `${at}: moved onto a marked page, it says what the tick replaces`);
  await type('.rd-bm-page > input', '99');
  check(await ev(`document.querySelector('.rd-bm-picture img, .rd-bm-wait') && document.querySelector('.rd-bm-picture button[aria-label="Page after"]').disabled`), `${at}: a page past the end is the last one, not the first digit's`);
  await tapOn(`document.querySelector('.rd-bm-swatch')`, 'the colour');
  await tapOn(`document.querySelector('.rd-bm-card .rd-bm-colours button')`, 'a colour');
  check(await ev(`!!document.activeElement.closest('.rd-bm-card')`), `${at}: a colour picked leaves the keys in the card`);
  await type('.rd-bm-page > input', '2'); await key('Enter');
  had = (await kept())[partOne];
  check(had.length === 2 && had[1].p === 2 && had[1].n === 'Coda', `${at}: changed in place (${JSON.stringify(had)})`);

  // ── Edit: a name typed in place, and the red minus ──
  await tapOn(`document.querySelector('.rd-bm-edit')`, 'Edit');
  await shot('edit');
  await type('.rd-bm-rows li:first-child .rd-bm-rename', 'Start');
  // Shut by a tap on the page while the box still has the keys: the name is kept already.
  await dab([12, h - 12]); await sleep(500);
  had = (await kept())[partOne];
  check(had[0].n === 'Start' && had[0].p === 1 && had.length === 2, `${at}: a name typed in the list is kept as it is typed (${JSON.stringify(had)})`);
  await open(); await tapOn(`document.querySelector('.rd-bm-edit')`, 'Edit');
  await type('.rd-bm-rows li:first-child .rd-bm-rename', ''); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', windowsVirtualKeyCode: 8 }); await sleep(200);
  await key('Enter');
  check((await kept())[partOne][0].n === 'Start' && await ev(`document.querySelector('.rd-bm-rename').value === 'Start'`), `${at}: a box left empty keeps the old name`);
  // Rubbed out a letter at a time, then Return: the old name comes back, and Escape shuts the panel, never the part.
  await ev(`(() => { const t = document.querySelector('.rd-bm-rows li:first-child .rd-bm-rename'); t.focus(); t.setSelectionRange(9, 9); })()`);
  for (let i = 0; i < 5; i++) await key('Backspace');
  await key('Enter');
  check((await kept())[partOne][0].n === 'Start', `${at}: a name rubbed out letter by letter keeps the old one (${(await kept())[partOne][0].n})`);
  await key('Escape');
  check(await ev(`!!document.querySelector('.dir-part-reader') && !document.querySelector('.dir-bm')`), `${at}: Escape after Return shuts the panel, never the part`);
  await open(); await tapOn(`document.querySelector('.rd-bm-edit')`, 'Edit');
  await tap('Delete Start');
  had = (await kept())[partOne];
  check(had.length === 1 && had[0].n === 'Coda', `${at}: the red minus takes off that one only (${JSON.stringify(had)})`);
  check(Object.keys(await kept()).length === 2, `${at}: and the other part's stays`);
  await key('Escape');
  check(await ev(`!!document.querySelector('.dir-part-reader') && !document.querySelector('.dir-bm')`), `${at}: Escape after the red minus shuts the panel, never the part`);

  // ── A row swiped shows Delete, and Undo brings it back (#reader-swipe) ──
  await open();
  const ROW = `document.querySelector('.rd-bm-rows li.rd-swipe')`, coda = JSON.stringify((await kept())[partOne]);
  const [l, r, y] = await ev(`(() => { const b = ${ROW}.getBoundingClientRect(); return [b.left, b.right, b.top + b.height / 2]; })()`);
  await touch('touchStart', [[r - 60, y]]); for (let x = r - 60; x > l + 8; x -= 20) { await touch('touchMove', [[x, y]]); await sleep(8); } await touch('touchEnd', []); await sleep(700);
  const slid = await ev(`${ROW}.scrollLeft`);
  await shot('swiped');
  check(slid > 60 && JSON.stringify((await kept())[partOne]) === coda && await ev(`!!document.querySelector('.dir-bm')`), `${at}: a row swiped shows Delete, and nothing is done yet (${slid})`);
  await tap('Swiped: delete Coda');
  check(!(await kept())[partOne] && await ev(`document.querySelector('.dir-bm .rd-undo > span')?.innerText === 'Deleted Coda.'`), `${at}: Delete takes it off and says so, with no box`);
  await shot('deleted');
  await tapOn(`document.querySelector('.dir-bm .rd-undo button')`, 'Undo');
  check(JSON.stringify((await kept())[partOne]) === coda && await ev(`!document.querySelector('.dir-bm .rd-undo button')`), `${at}: Undo puts it back, page, name and colour (${JSON.stringify((await kept())[partOne])})`);
  // Two deletes, the Undo still in sight on a short panel, and each one back, the last first.
  const sorted = async () => JSON.stringify(Object.entries(await kept()).sort()), had2 = await sorted(), DEL = `${ROW}.querySelector('.rd-swipe-del')`, UNDO = `document.querySelector('.dir-bm .rd-undo button')`;
  await ev(`document.querySelector('.dir-bm').style.maxHeight = '150px'`);
  await tapOn(DEL, 'Delete'); await tapOn(DEL, 'Delete');
  await ev(`document.querySelector('.dir-bm').scrollTop = 0`); await sleep(200);
  check(!Object.keys(await kept()).length && await ev(`(() => { const b = ${UNDO}, r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`), `${at}: two deleted, and Undo is in sight on a short panel`);
  await tapOn(UNDO, 'Undo'); await tapOn(UNDO, 'Undo');
  check(await sorted() === had2, `${at}: Undo twice brings both back (${await sorted()})`);
  await ev(`document.querySelector('.dir-bm').style.maxHeight = ''`);
  // Its page has a new bookmark by now: Undo does not lay the old one over it.
  await tapOn(`${ROW}.querySelector('.rd-bm-go')`, 'a bookmark'); await open();
  await tapOn(`document.querySelector('.rd-bm-go[aria-current]').parentElement.querySelector('.rd-swipe-del')`, 'Delete');
  await tap('New bookmark'); await sleep(500); await tap('Save bookmark'); await sleep(500);
  check(await ev(`!document.querySelector('.rd-bm[data-card]') && !${UNDO}`), `${at}: with a new one on that page, Undo offers nothing to lay over it`);
  await key('Escape');
  check(await ev(`!!document.querySelector('.dir-part-reader') && !document.querySelector('.dir-bm')`), `${at}: Escape after Undo shuts the panel, never the part`);

  // The only bookmark, deleted from the front page, which is no part's: the panel stays, with its Undo.
  await open(); for (let n = Object.values(await kept()).flat().length; n > 1; n--) await tapOn(DEL, 'Delete'); await key('Escape');
  const only = await sorted(), front = () => ev(`/ page 1 of 1$/.test(document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') ?? '')`);
  for (let n = 0; n < 40 && !await front(); n++) { await ev(`document.querySelector('.dir-part-reader-arrow[data-to="back"]')?.click()`); await sleep(400); }
  check(await front() && Object.values(await kept()).flat().length === 1, `${at}: on the front page, with one bookmark`);
  await open(); await tapOn(DEL, 'Delete');
  check(!Object.keys(await kept()).length && await ev(`!!${UNDO}`), `${at}: the only bookmark deleted from the front page, and Undo is there`);
  await shot('front-undo'); await tapOn(UNDO, 'Undo'); check(await sorted() === only, `${at}: and Undo brings it back (${await sorted()})`); await key('Escape');

  await raw('Target.disposeBrowserContext', { browserContextId });
}

for (const [w, h] of (arg('--size') ? [arg('--size').split('x').map(Number)] : [[834, 1194], [1194, 834], [744, 1133], [375, 812]])) await run(w, h).catch(e => check(false, `${w} by ${h}: ${e.stack}`));
if (!arg('--size')) await run(844, 390, true).catch(e => check(false, `844 by 390: ${e.stack}`));
check(!errors.length, `no page error (${errors[0] ?? ''})`);
if (server) process.kill(-server.pid);
p.kill(); await sleep(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
console.log(failed ? `${failed} failed` : 'reader-bookmarks: all passed');
process.exit(failed ? 1 : 0);
