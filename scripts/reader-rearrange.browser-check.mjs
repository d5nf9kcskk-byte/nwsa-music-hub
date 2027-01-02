#!/usr/bin/env node
/**
 * A player's own order of the pages (#reader-rearrange) in a real Chrome, on the AISO fixtures' whole concert (a book of several
 * parts): a page moved, turned, copied, taken out and a blank one put in, with a finger, and then what the reader makes of it:
 * the pages, a mark, a bookmark, the page noted, and everything as it was once it is put back. By hand, a minute or two.
 *
 *   node scripts/reader-rearrange.browser-check.mjs [--url http://localhost:5175] [--shots <folder>] [--size 375x812]
 *
 * Without --url it starts its own dev server. Not an iPad: a finger's drag over a list that scrolls is the Simulator's to show.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { PAST_FRONT } from './reader-past-front.mjs';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const shots = arg('--shots'), port = 5800 + Math.floor(Math.random() * 500), base = arg('--url') ?? `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'rearrange-')), sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const server = arg('--url') ? null : spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', VITE_FIXTURES: '1' }, stdio: 'ignore', detached: true });
const p = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-pipe', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map(), errors = [];
p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); } });
const raw = (method, params = {}, sessionId) => new Promise(r => { wait.set(++id, r); p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function run(w, h) {
  const at = `${w} by ${h}`;
  const { result: { browserContextId } } = await raw('Target.createBrowserContext');
  const { result: { targetId } } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { result: { sessionId } } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, params) => raw(m, params, sessionId);
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('hub.partReader.hinted', '1'); localStorage.setItem('hub.partReader.markTip', '1'); } catch { /* Chrome's own error page has no storage */ }
    navigator.canShare = () => true; navigator.share = async d => { window.shared = d.files[0]; window.handed = (window.handed ?? 0) + 1; };
    { const make = URL.createObjectURL; URL.createObjectURL = b => { if (b.type === 'application/pdf') { window.shared = b; window.handed = (window.handed ?? 0) + 1; } return make.call(URL, b); }; }` });
  const ev = async expression => { const { result: r } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (what, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await ev(`!!(${what})`).catch(() => false)) return true; await sleep(50); } check(false, `${at}: waited in vain for ${what}`); return false; };
  const FIND = name => `[...document.querySelectorAll('.dir-part-reader button, .rearr button')].find(b => b.offsetWidth && !b.closest('[inert]') && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(name)}))`;
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  const dab = async q => { await touch('touchStart', [q]); await touch('touchEnd', []); await sleep(150); };
  const tapOn = async (find, what) => {
    const q = await ev(`(() => { const b = ${find}; if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    // Nothing after a missing button means anything: a picture, and the end.
    if (!q) { await shot('missing'); throw new Error(`${at}: there is no ${what} (${await ev(`JSON.stringify({ bars: document.querySelector('.dir-part-reader')?.dataset.bars, page: document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') })`)})`); }
    await dab(q); await sleep(450);
  };
  const tap = name => tapOn(FIND(name), `a button ${name}`);
  const key = async k => { const e = { key: k, code: k, windowsVirtualKeyCode: { Escape: 27, ArrowRight: 39, ArrowLeft: 37 }[k] }; await send('Input.dispatchKeyEvent', { type: 'keyDown', ...e }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...e }); await sleep(450); };
  const shot = async name => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${at.replaceAll(' ', '')}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  /** Every doc kept of the first part that has an order, or of any: its settings and its marks. */
  const kept = () => ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks') ?? '{}'); const out = {}; for (const [k, d] of Object.entries(a)) for (const [i, v] of Object.entries(d)) out[k + '/' + i] = v; return out; })()`);
  const orders = async () => Object.values(await kept()).map(d => d.prefs?.ord).filter(o => o?.length);
  const label = () => ev(`document.querySelector('.dir-part-reader-page canvas[role="img"]').getAttribute('aria-label')`);
  /** What the page on screen looks like: its shape, and where its ink is, as an 8 by 8 picture. */
  const look = () => ev(`(() => { const c = document.querySelector('.dir-part-reader-page canvas[role="img"]'), o = document.createElement('canvas'); o.width = o.height = 8; const x = o.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, 8, 8); x.drawImage(c, 0, 0, 8, 8); const d = x.getImageData(0, 0, 8, 8).data; return { r: +(c.width / c.height).toFixed(2), ink: Array.from({ length: 64 }, (_, i) => d[i * 4]) }; })()`);
  const apart = (a, b) => a.ink.reduce((n, v, i) => n + Math.abs(v - b.ink[i]), 0) / 64;
  /** The bars up, and up afresh: they hide 4 seconds after the last touch, and a tap on one that is sliding away presses nothing. */
  const bars = async () => { for (let i = 0; i < 4; i++) { const off = await ev(`document.querySelector('.dir-part-reader').dataset.bars === 'off'`); await dab([w / 2, h / 2]); await sleep(600); if (off) return; } };
  const openIt = async () => {
    await bars(); await tap('More');
    if (!await ev(`!!(${FIND('Rearrange')})`)) await tap('Edition');
    await tap('Rearrange'); await until(`document.querySelector('.rearr-page')`, 15_000); await sleep(400);
  };
  /** The pages on the screen, in order: 0 for a blank one. */
  const list = () => ev(`[...document.querySelectorAll('.rearr-page')].map(b => { const a = b.getAttribute('aria-label'), m = a.match(/page (\\d+) as posted/); return a.includes('blank') ? 0 : m ? +m[1] : +a.match(/Page (\\d+)/)[1]; }).join(' ')`);
  const pick = n => tapOn(`document.querySelectorAll('.rearr-page')[${n - 1}]`, `page ${n} on the Rearrange screen`);
  const turn = async by => { await ev(`document.querySelector('.dir-part-reader').focus()`); await key(by > 0 ? 'ArrowRight' : 'ArrowLeft'); await sleep(700); };
  /** The file Save hands over: its name, and each page's size and turn. */
  const saved = async () => {
    await ev(`window.shared = null`); await bars(); await tap('Save');
    return theFile();
  };
  const theFile = async () => {
    if (!await until(`window.shared`, 20_000)) { await shot('not-saved'); console.log(await ev(`JSON.stringify({ bars: document.querySelector('.dir-part-reader')?.dataset.bars, page: document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label'), notes: [...document.querySelectorAll('.dir-part-reader-note')].map(n => n.textContent), on: document.activeElement?.className })`)); return null; }
    const { name, b64 } = await ev(`(async () => { const a = new Uint8Array(await window.shared.arrayBuffer()); let s = ''; for (const v of a) s += String.fromCharCode(v); return { name: window.shared.name ?? '', b64: btoa(s) }; })()`);
    const pdf = await PDFDocument.load(Buffer.from(b64, 'base64'));
    return { name, pages: pdf.getPages().map(p => ({ w: Math.round(p.getWidth()), h: Math.round(p.getHeight()), q: p.getRotation().angle })) };
  };
  /** `again`: the app was shut with the part open, and opens it by itself where it was. */
  const start = async again => {
    await send('Page.navigate', { url: `${base}/director?role=member` });
    if (again) { await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 40_000); return; }
    const ALL = `[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Open all my music'))`;
    await until(ALL, 40_000);
    await ev(`${ALL}.click()`);
    await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1500);
  };
  await start();
  check(await ev(PAST_FRONT), `${at}: past the concert's own page`); await sleep(800);

  const first = await label(), posted1 = await look();
  const many = +(first.match(/page \d+ of (\d+)/)?.[1] ?? 0);
  check(many >= 2, `${at}: a part of two pages or more is open (${first})`);

  // ── Nothing done: Done keeps nothing ──
  await openIt();
  await until(`document.querySelectorAll('.rearr-page img').length >= 2`, 20_000);
  const was = await list();
  await shot('posted');
  await tap('Done');
  check((await orders()).length === 0 && await label() === first, `${at}: Done with nothing changed keeps nothing and moves nothing`);

  // ── Moved, a blank page, a copy ──
  await openIt();
  await pick(1); await tap('Move'); await tap('To the end');
  const moved = await list();
  check(moved === [...was.split(' ').slice(1), was.split(' ')[0]].join(' '), `${at}: the first page goes to the end (${was}, then ${moved})`);
  await tap('Put back as posted');
  check(await list() === was, `${at}: and Put back as posted is one tap`);
  await pick(1); await tap('Blank page'); await tap('Copy');
  const order = (await list()).split(' ').map(Number);
  check(order.filter(n => n === 1).length === 2 && order.includes(0) && order.length === was.split(' ').length + 2, `${at}: a blank page and a copy are in (${order.join(' ')})`);
  await shot('changed');
  await tap('Done'); await sleep(900);
  const ord = (await orders())[0];
  check(Array.isArray(ord) && ord[0].n === was.split(' ').length && ord.slice(1).map(e => e.p).join(' ') === order.join(' '), `${at}: kept as a list with its count (${JSON.stringify(ord)})`);
  check((await label()).includes(`of ${many + 2}`), `${at}: the page number counts them (${await label()})`);
  check(apart(await look(), posted1) < 6, `${at}: the page on screen is the same page`);

  // ── A mark on one copy is on the other, and kept by the posted page ──
  await ev(`document.querySelector('.dir-part-reader').focus()`);
  await bars(); await tap('Mark'); await sleep(600);
  const box = await ev(`(() => { const r = document.querySelector('.dir-part-reader-page canvas[role="img"]').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const on = (fx, fy) => [box[0] + box[2] * fx, h / 2 + box[3] * (fy - 0.5)], pen = (type, [x, y], buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen' });
  await pen('mousePressed', on(0.3, 0.5));
  for (let i = 1; i <= 12; i++) await pen('mouseMoved', on(0.3 + i * 0.03, 0.5 + (i % 2) * 0.01));
  await pen('mouseReleased', on(0.66, 0.5), 0); await sleep(700);
  const marks = Object.entries(await kept()).filter(([, d]) => d.strokes && Object.keys(d.strokes).length);
  check(marks.length === 1 && /\/1$/.test(marks[0][0]), `${at}: a line is kept on the posted page 1 (${marks.map(m => m[0].split('/').pop())})`);
  await tap('Done'); await sleep(500);
  const inkOn = () => ev(`(() => { const c = [...document.querySelectorAll('.dir-part-reader-page canvas')].find(c => c.className.includes('ink')) ?? document.querySelectorAll('.dir-part-reader-page canvas')[1]; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })()`);
  const here = await inkOn();
  const copyAt = order.lastIndexOf(1) - order.indexOf(1);
  for (let i = 0; i < copyAt; i++) await turn(1);
  check(here > 50 && await inkOn() > 50, `${at}: and it shows on the copy too (${here}, ${await inkOn()} pixels)`);

  // ── The page noted, and where in the order: the app opens again on the copy ──
  const there = await label();
  await start(true);
  check(await until(`document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') === ${JSON.stringify(there)}`, 15_000), `${at}: opened again, it is at the copy it was left at (${there})`);

  // ── The saved copy: their order, or as posted ──
  const mine = await saved();
  await openIt(); await tap('Put back as posted'); await tap('Done'); await sleep(900);
  const asPosted = await saved();
  check(!!mine && !!asPosted && mine.pages.length === asPosted.pages.length + 2, `${at}: the saved copy has the blank page and the copy (${mine?.pages.length} pages, ${asPosted?.pages.length} as posted)`);

  // ── Turned, and taken out ──
  await openIt();
  await tap('Put back as posted'); await pick(1); await tap('Turn'); await tap('Done'); await sleep(900);
  const side = await look();
  check(Math.abs(side.r - 1 / posted1.r) < 0.03, `${at}: a page turned stands on its side (${posted1.r}, then ${side.r})`);
  await shot('turned');
  const sideways = await saved();
  check(!!sideways && sideways.pages.length === asPosted?.pages.length && sideways.pages.filter((p, i) => p.q !== asPosted.pages[i].q).length === 1, `${at}: and it is turned in the saved copy`);
  await openIt();
  await tap('Put back as posted'); await pick(1); await tap('Take out'); await tap('Done'); await sleep(900);
  check(!(await label()).includes('page 1 of ' + many) && (await label()).includes(`of ${many - 1}`), `${at}: a page taken out is gone from the count (${await label()})`);
  check(Object.entries(await kept()).some(([k, d]) => /\/1$/.test(k) && Object.keys(d.strokes ?? {}).length), `${at}: and its mark is kept`);

  // ── A bookmark on the second copy, a blank page to pair two, and the part opened afresh ──
  await openIt();
  await tap('Put back as posted'); await pick(1); await tap('Copy'); await tap('Done'); await sleep(900);
  const addMark = async () => { await bars(); await tap('Bookmarks'); await tap(await ev(`!!(${FIND('New bookmark')})`) ? 'New bookmark' : 'Add a bookmark'); };
  await ev(`document.querySelector('.dir-part-reader').focus()`);
  for (let i = 0; i < 9 && !(await label()).includes('page 1 of'); i++) await turn(-1);
  await addMark(); await tap('Save bookmark'); await key('Escape');
  await turn(1); await addMark();
  check(await ev(`document.querySelector('.rd-bm-there')?.textContent ?? ''`).then(t => t.includes('The tick replaces it')), `${at}: on the second copy the card says this page has a bookmark`);
  await key('Escape'); await key('Escape');
  await openIt();
  await tap('Put back as posted'); await pick(1); await tap('Blank page'); await tap('Move'); await tap('To the end'); await tap('Done'); await sleep(900);
  await ev(`localStorage.removeItem('hub.partReader.open')`);
  await start(); check(await ev(PAST_FRONT), `${at}: past the concert's own page again`); await sleep(800);
  check((await label()).includes('page 1 of'), `${at}: opened afresh it shows the first page of their order (${await label()})`);

  // ...and by itself, from its own row: here the first page on screen is a page of the part. The blank is the last page now, so page 1 comes up.
  const said1 = await label();
  await ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks')); for (const d of Object.values(a)) for (const v of Object.values(d)) if (v.prefs?.ord?.length) v.prefs.ord = [v.prefs.ord[0], { p: 2 }, { p: 1 }]; localStorage.setItem('hub.fixture.marks', JSON.stringify(a)); localStorage.removeItem('hub.partReader.open'); })()`);
  await send('Page.navigate', { url: `${base}/director?role=member` });
  const ROW = `[...document.querySelectorAll('details button.dir-line-item')][0]`;
  await until(ROW, 40_000); await ev(`${ROW}.closest('details').open = true; ${ROW}.click()`);
  await until(`document.querySelector('.dir-part-reader-page canvas')?.offsetWidth > 100`, 30_000); await sleep(1500);
  check((await label()).includes('page 1 of 2'), `${at}: a part opened from its row shows the first page of their order (${said1}, then ${await label()})`);

  // ── "Save all my parts" (#save-all): the same order in it, handed over once, and not again by itself when the order changes ──
  await ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks')); for (const d of Object.values(a)) for (const v of Object.values(d)) if (v.prefs?.ord?.length) v.prefs.ord = [v.prefs.ord[0], { p: 1, q: 90 }]; localStorage.setItem('hub.fixture.marks', JSON.stringify(a)); localStorage.removeItem('hub.partReader.open'); })()`);
  await send('Page.navigate', { url: `${base}/director?role=member` });
  await until(`document.querySelector('.dir-member-saveall')`, 40_000); await ev(`document.querySelector('.dir-member-saveall').click()`);
  const all = await theFile(); await sleep(600);
  check(!!all && all.pages.length === asPosted.pages.length - was.split(' ').length + 1 && all.pages.filter(p => p.q === 90).length === asPosted.pages.filter(p => p.q === 90).length + 1, `${at}: Save all my parts has the pages in their order (${all?.pages.length} pages, ${asPosted?.pages.length} as posted)`);
  await ev(PAST_FRONT); await sleep(800);
  await openIt(); await tap('Put back as posted'); await pick(1); await tap('Copy'); await tap('Done'); await sleep(4000);
  check(await ev(`window.handed`) === 1, `${at}: and it is handed over once, whatever is done to the pages after (${await ev(`window.handed`)})`);

  // ── Another copy, with as many pages: as posted, said, and a look at Rearrange keeps the old order ──
  await ev(`(() => { const a = JSON.parse(localStorage.getItem('hub.fixture.marks')); for (const d of Object.values(a)) for (const v of Object.values(d)) if (v.prefs?.ord?.length) v.prefs.ord = [{ n: v.prefs.ord[0].n, of: 'another' }, { p: 2 }, { p: 1 }]; localStorage.setItem('hub.fixture.marks', JSON.stringify(a)); localStorage.removeItem('hub.partReader.open'); })()`);
  await start(); await ev(PAST_FRONT); await sleep(1200);
  check((await label()).includes(`of ${many}`) && await ev(`document.body.textContent.includes('in order on another copy of this part')`), `${at}: an order made for another copy is not used, and the reader says so`);
  await openIt(); await tap('Done');
  check((await orders())[0]?.[0].of === 'another', `${at}: a look at Rearrange, then Done, keeps the old order`);
  const plain = await saved(); await sleep(600);
  check(plain?.pages.length === asPosted?.pages.length && await ev(`document.body.textContent.includes('in order on another copy of it')`), `${at}: and a copy that is saved has every page, and says so (${plain?.pages.length} pages)`);

  // ── All back ──
  await openIt(); await pick(1); await tap('Turn'); await tap('Put back as posted'); await tap('Done'); await sleep(900);
  check((await orders()).length === 0 && (await label()).includes(`of ${many}`), `${at}: everything is as posted again`);

  // ── Cancel and Escape keep nothing, and never shut the part ──
  await openIt(); await pick(1); await tap('Turn'); await key('Escape');
  check((await orders()).length === 0 && await ev(`!document.querySelector('.rearr') && !!document.querySelector('.dir-part-reader')`), `${at}: Escape leaves the screen, keeps nothing, and the part stays open`);
  await raw('Target.disposeBrowserContext', { browserContextId });
}

try {
  if (server) for (let i = 0; i < 120; i++) { if (await fetch(base).then(r => r.ok, () => false)) break; await sleep(500); }
  const size = arg('--size')?.split('x').map(Number);
  for (const [w, h] of size ? [size] : [[834, 1194], [1194, 834], [375, 812], [812, 375]]) await run(w, h);
} catch (e) { check(false, `it ran to the end: ${e.stack ?? e}`); }
check(errors.length === 0, `no error in the page (${errors.slice(0, 3).join(' | ')})`);
p.kill(); if (server) try { process.kill(-server.pid); } catch { /* gone */ }
await sleep(300); rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} failed` : '\nall ok');
process.exit(failed ? 1 : 0);
