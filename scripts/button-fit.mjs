#!/usr/bin/env node
/**
 * Every button holds its words (#button-fit): opens the AISO fixtures site in headless Chrome and lists every button,
 * pill, tab and picker whose words are cut, broken inside a word, drawn past its edge, or closer than 4 px to it at
 * the sides or to a rounded corner. Exits 1 when it finds one. By hand, not in CI.
 *
 *   node scripts/button-fit.mjs [--url http://localhost:5175] [--route /director/personnel] [--widths 375,1280]
 *                               [--dark] [--long] [--json <file>] [--shots <folder> [--every]] [--jobs 6]
 *   node scripts/button-fit.mjs --self-test    one bad button of each kind, to see that each is caught
 *
 * Without --url it starts its own two dev servers: the fixtures one, and one with a made-up Firebase setup for the
 * sign-in screen. Without --route it walks every staff screen, the Player view and the sign-in screen: each page,
 * its folds, one button of each kind pressed, and the deep places listed in DEEP.
 * --long puts a much longer label into one of each kind of button first, so only the buttons that do not grow show.
 * A message preview (PREVIEWS) may end in "…": it is a preview, not a label.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const arg = name => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined; };
const has = name => argv.includes(`--${name}`);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const WIDTHS = (arg('widths') ?? '320,375,768,1024,1280').split(',').map(Number);
const JOBS = Number(arg('jobs') ?? 6);
const DARK = has('dark'), LONG = has('long');
const SHOTS = arg('shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PREVIEWS = '.off-row:not([aria-expanded]) .off-row-sub';
const ROUTES = [...['', '/roll', '/requests', '/schedule', '/whosOut', '/personnel', '/announcements', '/messages', '/concerts', '/repertoire',
  '/documents', '/signups', '/ensembles', '/ensembleHub?ensemble=orchestra'].map(p => `/director${p}`),
  '/director?role=owner', '/director?role=personnel', '/director?role=librarian', '/director/directors?role=owner', '/director?role=member'];
// Deep places: a route, then what to press, in order. "t:" is a button by its words or name, "s:" an option picked in
// its picker, anything else a selector.
const P = '/director/personnel', ST = '.pm-status button', PART = `${ST}[aria-label^="Pay: Part"]`, SENT = `${ST}[aria-label^="Contract: Sent"]`;
// "?" before a step: press it if it is there.
const DEEP = [
  [P, 't:View'],
  [P, 't:View', 't:Parts'],
  [P, 't:View', 't:Parts', '?.ch-row button, .ch-chair, .ch-row'],
  [P, 's:Whole roster'],
  [P, 's:Whole roster', 't:View'],
  [P, 's:Whole roster', 't:View', 't:Sub list'],
  [P, 's:Whole roster', 't:View', 't:Archived'],
  [P, 't:View', 't:Has not said yes'],
  [P, 't:Export'],
  [P, 't:More'],
  [P, 't:More', 't:Take Roll'],
  [P, 't:More', 't:Add a person'],
  [P, 't:More', 't:Contract templates'],
  [P, 't:More', 't:Contract templates', 't:Blank'],
  [P, 't:More', 't:Google Sheet'],
  [P, 't:More', 't:Import a spreadsheet'],
  [P, 't:More', 't:What the words mean'],
  [P, '.pm-row-btn'],
  [P, '.pm-row-btn', 't:Parts'],
  [P, '.pm-row-btn', 't:Pay'],
  [P, '.pm-row-btn', 't:History'],
  [P, SENT],
  [P, PART],
  [P, PART, 't:Open the contract'],
  [P, PART, 't:Open the contract', 't:Mark paid'],
  [P, SENT, 't:Pay', '.dir-pers-contract-open'],
  // The contract form, the player's full form, and a contract not yet sent.
  [P, '.pm-row-btn', 't:Pay', 't:New contract'],
  [P, '.pm-row-btn', 't:More details'],
  [P, `${ST}[aria-label^="Contract: Not sent"]`],
  [P, `${ST}[aria-label^="Contract: Not sent"]`, 't:Pay', '.dir-pers-contract-open'],
  [P, 'input.tick'],
  // The bar for the ticked players, its questions and its More.
  [P, 'input.tick', '[data-ask=email]'],
  [P, 'input.tick', '[data-ask=text]'],
  [P, 'input.tick', '.pers-bar .pm-menuwrap > button'],
  [P, 'input.tick', '.pers-bar .pm-menuwrap > button', 't:Invite'],
  [P, 'input.tick', '.pers-bar .pm-menuwrap > button', 't:as sent'],
  [P, 't:View', 't:A to Z, last name'],
  [P, 't:View', 't:By contract'],
  [P, 't:View', 't:By pay'],
  ['/director/messages', 't:New'],
  ['/director/messages', 't:Sent'],
  ['/director/messages', 't:Sent', '.off-row'],
  ['/director/messages', '.off-row'],
  ['/director/requests', 't:Sheet music'],
  ['/director?role=member', 't:Open'],
  ['/director?role=member', 't:More'],
  ['/director/schedule', '.dir-fab'],
  ['/director/schedule', 't:Import'],
  ['/director/concerts', '.dir-open-title'],
  ['/director/documents', 't:New'],
  ['/director/announcements', 't:New'],
  ['/director/signups', 't:New'],
  ['/director/signups', '.dir-signup-card button, .dir-signup-card'],
  ['/director', '?t:Menu'],
  ['/director', 't:Display'],
  ['/director', 't:Search'],
];

/** Runs in the page: every fault on it. */
function measure(previews) {
  const out = [];
  const px = n => Math.round(n * 10) / 10;
  const all = [...document.querySelectorAll('body *')];
  const clippedBox = el => { for (let e = el.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e); if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) return { e, s }; } return null; };
  const canvas = document.createElement('canvas').getContext('2d');
  for (const el of all) {
    const s = getComputedStyle(el);
    const tag = el.tagName;
    const cls = typeof el.className === 'string' ? el.className : '';
    const button = tag === 'BUTTON' || tag === 'SUMMARY' || tag === 'SELECT' || el.getAttribute('role') === 'tab' || el.getAttribute('role') === 'button'
      || (tag === 'LABEL' && /(^|\s)(pc-check|tick-row)(\s|$)/.test(cls))
      || /(^|[\s-])(btn|pill|chip|badge|tag)([\s-]|$)/.test(cls) || /^(pm-st|pm-tile|dir-kind-chip)$/.test(cls.split(' ')[0]);
    const painted = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0 || s.backgroundImage !== 'none';
    // A small round or boxed thing that only holds words is a pill, whatever its class is called.
    const pill = painted && parseFloat(s.borderTopLeftRadius) >= 8 && el.offsetHeight <= 44 && el.children.length === 0 && el.textContent.trim().length > 0 && el.textContent.trim().length < 60 && tag !== 'INPUT';
    if (!button && !pill) continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0) continue;
    if (el.closest('[inert], .dir-sr, .sr-only, .off-sr')) continue;
    const words = (tag === 'SELECT' ? el.selectedOptions[0]?.textContent : el.textContent).trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!words) continue;
    const where = `${tag.toLowerCase()}.${cls.trim().split(/\s+/).join('.')}`;
    const add = (kind, numbers) => out.push({ kind, where, words, numbers: `${numbers}; box ${px(r.width)}x${px(r.height)}` });
    if (tag === 'SELECT') {
      canvas.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const need = canvas.measureText(el.selectedOptions[0]?.textContent ?? '').width;
      const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      if (need > room + 1) add('cut', `needs ${px(need)}, has ${px(room)}`);
      continue;
    }
    // Past the screen, or past a box that hides what sticks out (a box that scrolls sideways is meant to).
    const clip = clippedBox(el);
    if (clip && /(hidden|clip)/.test(clip.s.overflowX)) { const c = clip.e.getBoundingClientRect(); if (r.right > c.right + 1 || r.left < c.left - 1) add('past edge', `${px(Math.max(r.right - c.right, c.left - r.left))} past its row`); }
    else if (clip && r.width > clip.e.clientWidth + 1) add('past edge', `${px(r.width - clip.e.clientWidth)} wider than the box it scrolls in`);
    else if (!clip && (r.right > innerWidth + 1 || r.left < -1)) add('past edge', `${px(Math.max(r.right - innerWidth, -r.left))} off the screen`);
    else if (tag === 'BUTTON' && !/absolute|fixed/.test(s.position)) { const c = el.parentElement.getBoundingClientRect(); if (c.width > 0 && r.right > c.right + 1 && !/(auto|scroll)/.test(getComputedStyle(el.parentElement).overflowX)) add('past edge', `${px(r.right - c.right)} wider than its place`); }
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let worst = null, cornerWorst = null, pastWorst = 0, brokenWord = '', cutBy = 0;
    const range = document.createRange();
    for (let n; (n = walk.nextNode());) {
      const parent = n.parentElement;
      if (!parent.checkVisibility() || parent.closest('.dir-sr, .sr-only, .off-sr') || parent.closest(previews)) continue;
      // A button inside a button-like box is measured as itself.
      const ps = getComputedStyle(parent);
      for (let e = parent; e && e !== el.parentElement; e = e.parentElement) {
        const es = getComputedStyle(e);
        if (es.overflow !== 'visible' || es.textOverflow === 'ellipsis' || es.webkitLineClamp !== 'none') cutBy = Math.max(cutBy, e.scrollWidth - e.clientWidth, es.webkitLineClamp !== 'none' ? e.scrollHeight - e.clientHeight : 0);
        if (e === el) break;
      }
      const size = parseFloat(ps.fontSize);
      for (const m of n.data.matchAll(/[^\s/-]+/g)) {
        range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter(q => q.width > 0.5);
        if (new Set(rects.map(q => Math.round(q.top / (size * 0.6)))).size > 1) brokenWord = m[0];
        for (const q of rects) {
          // The letters, not the line's own space above and below them.
          const top = q.top + Math.max(0, (q.height - size) / 2), bottom = top + Math.min(q.height, size);
          const past = Math.max(r.left - q.left, q.right - r.right, r.top - top, bottom - r.bottom);
          pastWorst = Math.max(pastWorst, past);
          if (!painted) continue;
          const side = Math.min(q.left - r.left, r.right - q.right);
          if (worst === null || side < worst) worst = side;
          const rad = Math.min(parseFloat(s.borderTopLeftRadius), r.height / 2, r.width / 2);
          for (const [x, y] of [[q.left, top], [q.right, top], [q.left, bottom], [q.right, bottom]]) {
            const cx = x < r.left + rad ? r.left + rad : x > r.right - rad ? r.right - rad : null;
            const cy = y < r.top + rad ? r.top + rad : y > r.bottom - rad ? r.bottom - rad : null;
            if (cx === null || cy === null) continue;
            const inside = rad - Math.hypot(x - cx, y - cy);
            if (cornerWorst === null || inside < cornerWorst) cornerWorst = inside;
          }
        }
      }
    }
    if (cutBy > 1) add('cut', `${px(cutBy)} hidden`);
    if (brokenWord) add('broken', `"${brokenWord.replace(/­/g, '')}" is split over two lines`);
    if (pastWorst > 0.75) add('past edge', `letters ${px(pastWorst)} outside the box`);
    else if (worst !== null && worst < 3.9) add('tight', `${px(worst)} from the side`);
    else if (cornerWorst !== null && cornerWorst < 3.5) add('tight', `${px(cornerWorst)} from the round corner`);
  }
  return out;
}

/** --long: one of each kind of button gets a much longer label, to see that it grows. */
function longer() {
  const seen = new Set();
  for (const el of document.querySelectorAll('button, summary')) {
    const key = el.className;
    if (seen.has(key) || !el.checkVisibility() || el.textContent.trim().length < 3) continue; // "×" and "Aa" are signs, not labels
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let last = null;
    for (let n; (n = walk.nextNode());) if (n.data.trim() && !n.parentElement.closest('.dir-sr')) last = n;
    if (!last) continue;
    seen.add(key); last.data += ' for the whole concert';
  }
}

const STEP = `(function step(want) {
  const vis = e => e.checkVisibility() && e.getBoundingClientRect().width > 0 && !e.closest('[inert]') && !e.disabled;
  let el;
  if (want.startsWith('s:')) {
    for (const s of [...document.querySelectorAll('select')].filter(vis)) {
      const o = [...s.options].find(o => o.textContent.trim() === want.slice(2));
      if (!o) continue;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value);
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }
  if (want.startsWith('t:')) {
    const t = want.slice(2).toLowerCase();
    const name = e => (e.getAttribute('aria-label') || e.textContent).trim().replace(/\\s+/g, ' ').toLowerCase();
    const scope = [...document.querySelectorAll('[role=dialog]')].filter(vis).at(-1) || document;
    const list = [...scope.querySelectorAll('button, summary, [role=tab], a')].filter(vis);
    el = list.find(e => name(e) === t) || list.find(e => name(e).startsWith(t)) || list.find(e => name(e).includes(t));
  } else el = [...document.querySelectorAll(want)].find(vis);
  if (!el) return false;
  el.scrollIntoView({ block: 'center' }); el.click(); return true;
})`;

// One button of each kind on a page. Tabs and chips by their words too: each opens something of its own.
const KINDS = `(() => {
  const seen = new Set(), out = [];
  [...document.querySelectorAll('main button, main summary, main [role=tab], .dir-fab')].forEach((e, i) => {
    if (!e.checkVisibility() || e.disabled || /sign out/i.test(e.textContent) || e.closest('[inert]')) return;
    const key = e.className + (/tab|chip|segment|toggle|summary/i.test(e.className + e.tagName + e.getAttribute('role')) ? e.textContent.trim() : '');
    if (seen.has(key)) return;
    seen.add(key); e.dataset.fit = String(out.push(1) - 1);
  });
  return out.length;
})()`;
const OPEN_FOLDS = `document.querySelectorAll('details').forEach(d => { d.open = true; })`;

// Nothing leaves the page: no print sheet, no share sheet, no mail app, no question.
const STUBS = dark => `window.print = () => {}; window.open = () => null; window.confirm = () => false; window.alert = () => {}; window.prompt = () => null;
  try { Object.defineProperty(navigator, 'share', { value: async () => {} }); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {}, write: async () => {} } }); } catch {}
  addEventListener('click', e => { if (e.target.closest && e.target.closest('a[href]')) e.preventDefault(); }, true);
  // Every screen starts clean: what one saved must not change what the next one shows.
  try { localStorage.clear(); sessionStorage.clear(); } catch {}
  localStorage.setItem('hub.partReader.hinted', '1');
  localStorage.setItem('dir.theme', '${dark ? 'dark' : 'light'}');
  addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent}'; document.head.append(s); });`;

const profile = mkdtempSync(join(tmpdir(), 'fit-'));
const chrome = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--hide-scrollbars', '--remote-debugging-pipe',
  '--disable-renderer-backgrounding', '--disable-background-timer-throttling', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0, buf = '';
const wait = new Map();
chrome.stdio[4].setEncoding('utf8').on('data', d => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } } });
const raw = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, m => m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)); chrome.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });

async function tab() {
  const { browserContextId } = await raw('Target.createBrowserContext');
  const { targetId } = await raw('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => raw(m, p, sessionId);
  await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: STUBS(DARK) });
  const ev = async expression => { const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text); return result.value; };
  return {
    send, ev,
    async size(width) {
      const mobile = width <= 768;
      await send('Emulation.setDeviceMetricsOverride', { width, height: width < 768 ? 812 : width < 1024 ? 1024 : 900, deviceScaleFactor: 1, mobile });
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: DARK ? 'dark' : 'light' }] });
    },
    /** Loaded, drawn, and its words no longer changing. */
    async go(url) {
      await send('Page.navigate', { url });
      let was = -1, same = 0;
      for (let t = 0; t < 40_000 && same < 4; t += 150) {
        await sleep(150);
        const n = await ev(`document.readyState === 'complete' && document.getElementById('root')?.innerText.length > 20 && !/Loading[^\\n]{0,30}…/.test(document.body.innerText) ? document.body.innerHTML.length : -1`).catch(() => -1);
        same = n > 0 && n === was ? same + 1 : 0; was = n;
      }
      await ev('document.fonts.ready.then(() => 1)');
    },
  };
}

async function selfTest() {
  const t = await tab();
  await t.size(375);
  const bad = [
    ['cut', 'cut', '<button style="width:60px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Assign parts for the concert</button>'],
    ['broken', 'broken', '<button style="width:64px;overflow-wrap:anywhere;padding:0 4px">Countersigned</button>'],
    ['past edge', 'past edge', '<button style="width:200px;height:20px;line-height:20px;padding:0 8px">Principal of the section, and concertmaster if asked for this concert today</button>'],
    ['tight', 'tight', '<button style="padding:2px 1px;border:1px solid;border-radius:999px">Signed</button>'],
    ['cut (picker)', 'cut', '<select style="width:90px;padding:0 20px 0 4px"><option>New Year\'s Concert, 2027</option></select>'],
    ['tight, far down a long page', 'tight', '<div style="height:5000px"></div><button style="padding:2px 1px;border:1px solid;border-radius:999px">Signed</button>'],
    ['past edge, a pill in a box that scrolls', 'past edge', '<div style="height:80px;overflow-y:auto"><span class="dir-pill" style="display:block;width:600px;border:1px solid;padding:0 8px">Signed</span></div>'],
    ['good', null, '<button style="padding:10px 16px;border:1px solid;border-radius:999px">Signed by both</button>'],
  ];
  let failed = 0;
  for (const [label, kind, html] of bad) {
    await t.send('Page.navigate', { url: `data:text/html,${encodeURIComponent(`<meta name="viewport" content="width=device-width"><body style="margin:20px;font:14px sans-serif">${html}`)}` });
    await sleep(200);
    const got = [...new Set((await t.ev(`(${measure})(${JSON.stringify(PREVIEWS)})`)).map(f => f.kind))];
    const ok = kind ? got.includes(kind) : got.length === 0;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: found ${got.join(', ') || 'nothing'}`);
    if (!ok) failed++;
  }
  return failed;
}

const servers = [];
function serve(port, env) {
  const p = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_ORG: 'aiso', ...env }, stdio: 'ignore', detached: true });
  servers.push(p);
  return `http://localhost:${port}`;
}
async function up(url) { for (let i = 0; i < 200; i++) { try { if ((await fetch(url)).ok) return; } catch { /* not yet */ } await sleep(200); } throw new Error(`no server at ${url}`); }

async function sweep() {
  const port = 5400 + Math.floor(Math.random() * 400);
  const base = (arg('url') ?? serve(port, { VITE_FIXTURES: '1' })).replace(/\/$/, '');
  const only = arg('route');
  const signIn = arg('url') || only ? null : serve(port + 401, { VITE_FIREBASE_API_KEY: 'made-up', VITE_FIREBASE_PROJECT_ID: 'demo-button-fit', VITE_FIREBASE_APP_ID: 'demo', VITE_FIREBASE_AUTH_DOMAIN: 'demo.invalid' });
  await up(base); if (signIn) await up(signIn);
  const pages = only
    ? [[only], ...DEEP.filter(d => d[0] === only)]
    : [...ROUTES.map(r => [r]), ...DEEP];
  const queue = WIDTHS.flatMap(w => [...pages.map(p => ({ w, base, p })), ...(signIn ? [{ w, base: signIn, p: ['/director'], label: 'sign in' }] : [])]);
  const found = new Map(), skipped = new Set();
  let done = 0, broke = 0;
  const note = (faults, w, screen) => {
    for (const f of faults) {
      const key = `${f.kind}|${f.where}|${f.words}|${w}`;
      if (!found.has(key)) found.set(key, { screen, width: w, ...f });
    }
  };
  const look = async (t, w, screen) => {
    await t.ev(OPEN_FOLDS);
    if (LONG) await t.ev(`(${longer})()`);
    await sleep(60);
    const faults = await t.ev(`(${measure})(${JSON.stringify(PREVIEWS)})`);
    note(faults, w, screen);
    if (SHOTS && (faults.length || has('every'))) {
      mkdirSync(SHOTS, { recursive: true });
      writeFileSync(join(SHOTS, `${screen.replace(/[^\w]+/g, '_')}-${w}.png`), Buffer.from((await t.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    }
  };
  await Promise.all(Array.from({ length: JOBS }, async () => {
    const t = await tab();
    for (let job; (job = queue.shift());) {
      const [route, ...steps] = job.p;
      const screen = job.label ?? [route, ...steps].join(' > ');
      try {
        await t.size(job.w);
        await t.go(job.base + route);
        let got = true;
        for (const s of steps) {
          const maybe = s.startsWith('?');
          got = await t.ev(`${STEP}(${JSON.stringify(maybe ? s.slice(1) : s)})`);
          // A busy machine can be slow to draw it: look again for a while before giving up.
          for (let again = 0; !got && !maybe && again < 8; again++) { await sleep(1000); got = await t.ev(`${STEP}(${JSON.stringify(s)})`); }
          if (got) await sleep(450); else if (!maybe) break; else got = true;
        }
        if (!got) { skipped.add(`${screen} at ${job.w}`); }
        else await look(t, job.w, screen);
        // One button of each kind, each from a fresh page.
        if (!steps.length && !job.label && !LONG) {
          const n = await t.ev(KINDS);
          for (let i = 0; i < n; i++) {
            if (i) { await t.go(job.base + route); await t.ev(KINDS); }
            const words = await t.ev(`(() => { const e = document.querySelector('[data-fit="${i}"]'); if (!e) return null; const w = (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30); e.click(); return w; })()`);
            if (words === null) continue;
            await sleep(400);
            await look(t, job.w, `${screen} > "${words}"`);
          }
        }
      } catch (e) { broke++; console.error(`! ${screen} at ${job.w}: ${e.message.split('\n')[0]}`); }
      if (++done % 25 === 0) console.error(`${done} done, ${queue.length} to go, ${found.size} faults`);
    }
  }));
  const list = [...found.values()];
  // One line per button: the widths it fails at, and the first screen it was seen on.
  const lines = new Map();
  for (const f of list) {
    const key = `${f.kind}|${f.where}|${f.words}`;
    const line = lines.get(key) ?? { ...f, widths: [] };
    line.widths.push(f.width); lines.set(key, line);
  }
  for (const l of [...lines.values()].sort((a, b) => a.where.localeCompare(b.where))) {
    console.log(`${l.kind.padEnd(9)} ${l.screen}  [${[...new Set(l.widths)].sort((a, b) => a - b)}]  ${l.where}  "${l.words}"  ${l.numbers}`);
  }
  if (skipped.size) console.error(`Not reached (no such button at some width):\n  ${[...skipped].join('\n  ')}`);
  console.log(`${lines.size} buttons do not hold their words${DARK ? ' (dark)' : ''}${LONG ? ' (with longer labels)' : ''}`);
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify(list, null, 1));
  if (skipped.size || broke) console.log(`${skipped.size + broke} screens were not checked`);
  return lines.size + skipped.size + broke;
}

let code = 1;
try { code = (has('self-test') ? await selfTest() : await sweep()) ? 1 : 0; }
finally {
  chrome.kill();
  for (const p of servers) { try { process.kill(-p.pid); } catch { /* gone */ } }
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
process.exit(code);
