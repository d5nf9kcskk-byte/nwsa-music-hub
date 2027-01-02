#!/usr/bin/env node
/**
 * Every word is whole (#button-fit, #no-cut-words): opens a fixtures site in headless Chrome and lists
 *   every word that is cut off ("…" included), split in two, past an edge, or under other words; every field whose value
 *   does not fit; and every button, pill, tab and picker whose words are closer than 4 px to its sides or a round corner.
 * Exits 1 when it finds one. By hand, not in CI (CI runs cut-words.selfcheck.mjs, which reads the stylesheets).
 *
 *   node scripts/button-fit.mjs [--org aiso|nwsa] [--url http://localhost:5175] [--route /director/personnel] [--widths 375,1280]
 *                               [--dark] [--text 130] [--names] [--long] [--json <file>] [--shots <folder> [--every]] [--jobs 6] [--dist <folder>]
 *                               [--again <a --json file>, to look again only where it found a fault]
 *                               [--part 1/4, to share the walk between four runs]
 *                               [--notes, every error, banner, question and "saved" line drawn at once, with long words in it]
 *   node scripts/button-fit.mjs --self-test    one bad example of each kind, to see that each is caught
 *
 * Without --url it builds the site twice and serves it: with the fixtures, and with a made-up Firebase setup for the
 * sign-in screen. --dist <folder> keeps the two builds there and uses them again (remove it after a change). Without --route it walks every screen: each page, its folds, one button of each kind pressed, and the
 * deep places listed in DEEP. --text 130 draws every word at 130% in boxes of the same size. --names gives the made-up
 * people and concerts long real-world names. --long puts a much longer label into one of each kind of button.
 * A preview (cut-words.mjs) may end in "…". An email address may turn only after its @ or a dot (EmailText).
 * --notes needs a --dist folder of its own. After the walk it opens the shut-in messages one at a time (notes.vite.mjs),
 * then lists every message that no screen showed, and why.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PREVIEWS as ALLOWED } from './cut-words.mjs';

const argv = process.argv.slice(2);
const arg = name => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined; };
const has = name => argv.includes(`--${name}`);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const WIDTHS = (arg('widths') ?? '320,375,440,768,1024,1280').split(',').map(Number);
const JOBS = Number(arg('jobs') ?? 6);
const DARK = has('dark'), LONG = has('long'), NAMES = has('names'), NOTES = has('notes'), TEXT = Number(arg('text') ?? 100);
const ORG = arg('org') ?? 'aiso', AISO = ORG === 'aiso';
const SHOTS = arg('shots');
const [SHARE, SHARES] = (arg('part') ?? '1/1').split('/').map(Number);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// The sign-in screen, and an invitation's own page before and after its link (#first-sign-in).
const SIGN_IN = AISO ? [['/director'], ['/director', 't:Set up or reset'], ['/first-sign-in.html'], ['/first-sign-in.html#setup=abcdefghijklmnopqrstuvwx&for=amara.okwuosa@example.org']] : [['/director']];

const PREVIEWS = ALLOWED.flatMap(p => p.css ?? []).join(', ');
const STAFF = ['', '/roll', '/requests', '/schedule', '/whosOut', '/ensembles', '/concerts', '/repertoire', '/documents', '/signups', '/announcements', '/messages', '/directors', '/setup'];
const PUBLIC = ['/', '/calendar', '/concerts', '/ensembles', '/repertoire', '/announcements', '/documents', '/forms', '/contact', '/no-such-page'];
const ROUTES = AISO ? [
  ...[...STAFF, '/personnel', '/ensembleHub?ensemble=orchestra', '/schedule?event=fx-new-years-concert', '/schedule?event=fx-dress'].map(p => `/director${p}`),
  '/director?role=owner', '/director?role=personnel', '/director?role=librarian', '/director?role=executive', '/director/directors?role=owner', '/director/history?role=owner', '/director?role=member',
  ...PUBLIC, '/ensemble/orchestra', '/piece/fx-blue-danube', '/event/fx-new-years-concert', '/event/fx-dress', '/event/fx-sectional-cancelled',
  '/program/fx-new-years-concert', '/form/fx-signup-players',
] : [
  ...[...STAFF, '/scheduleChanges', '/scheduleSwap', '/rotations', '/roster', '/lessons', '/notes', '/classes', '/college', '/ensembleHub?ensemble=symphony-orchestra',
    '/assignments', '/juries', '/gradebook', '/concertCheckin', '/readAloud', '/approvals'].map(p => `/director${p}`),
  ...['owner', 'teacher', 'classroom', 'assistant', 'chaperone'].map(r => `/director?role=${r}`),
  ...PUBLIC, '/classes', '/college', '/ensemble/symphony-orchestra', '/piece/fx-beethoven5', '/lookup', '/student/fx-s1', '/student/fx-s8', '/event/fx-winter-concert',
  '/event/fx-rehearsal', '/program/fx-winter-concert', '/seating/fx-chart-orch', '/assignments', '/assignments/fx-exam', '/form/fx-signup-fieldtrip', '/form/fx-signup-allstate',
  '/checkin', '/start', '/required-concerts', '/map', '/absence', '/copies', '/add-students',
];
// Deep places: a route, then what to press, in order. "t:" is a button by its words or name, "s:" an option picked in
// its picker, anything else a selector.
const P = '/director/personnel', ST = '.pm-status button', PART = `${ST}[aria-label^="Pay: Part"]`, SENT = `${ST}[aria-label^="Contract: Sent"]`;
// "?" before a step: press it if it is there. "*" at the end: every button there is by then, one at a time.
const M = '/director?role=member', MUSIC = 't:Open all my music', R = '.dir-part-reader';
const DEEP = AISO ? [
  // The reader: its bars, each of its menus and cards, and what those open.
  [M, MUSIC, '*'],
  [M, MUSIC, 't:More', '*'],
  [M, MUSIC, 't:More', 't:Settings', '*'],
  [M, MUSIC, 't:Recordings', '*'],
  [M, MUSIC, 't:Tuner', '*'],
  [M, MUSIC, 't:Metronome, ', '*'],
  [M, MUSIC, 't:Next page', 't:Bookmarks', '*'],
  [M, MUSIC, `${R}-now`, '*'],
  [M, MUSIC, `${R}-markbtn`, '*'],
  // The Music Library, and a part opened from it.
  ['/director?role=owner', '?t:Menu', 't:Music Library', '*'],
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
  [P, 't:More', 't:Add a person', 't:New instrument'],
  // The executive director: the same screens, to read.
  ...[['t:View'], ['t:Export'], ['t:What the words mean'], ['.pm-row-btn'], ['.pm-row-btn', 't:Parts'], ['.pm-row-btn', 't:Pay'], ['.pm-row-btn', 't:History'], [SENT], ['s:Whole roster']].map(s => ['/director?role=executive', ...s]),
  [P, 't:More', 't:Contract templates'],
  [P, 't:More', 't:Contract templates', 's:Blank'],
  [P, 't:More', 't:Google Sheet'],
  [P, 't:More', 't:Import a spreadsheet'],
  [P, 't:More', 't:What the words mean'],
  [P, '.pm-row-btn'],
  [P, '.pm-row-btn', 't:Parts'],
  [P, '.pm-row-btn', 't:Pay'],
  [P, '.pm-row-btn', 't:History'],
  // Who changed what, the Owner's alone: on a card, a contract and a call.
  [`${P}?role=owner`, '.pm-row-btn', 't:History', 't:Who changed what'],
  [`${P}?role=owner`, '.pm-row-btn', 't:Pay', '.dir-pers-contract-open', 't:Who changed what'],
  ['/director/schedule?event=fx-dress&role=owner', 't:Who changed what'],
  [P, SENT],
  [P, PART],
  [P, PART, 't:Open the contract'],
  [P, PART, 't:Open the contract', 't:Mark paid'],
  [P, SENT, 't:Pay', '.dir-pers-contract-open'],
  // The contract form, the player's full form, and a contract not yet sent.
  [P, '.pm-row-btn', 't:Pay', 't:New contract'],
  [P, '.pm-row-btn', 't:More details'],
  [P, 's:Whole roster', 't:Feldstein, Micah', 't:More details', 't:Delete person'],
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
  ['/director/messages', 't:More'],
  ['/director/messages', 't:More', 't:Chat links'],
  ['/director/messages', 't:More', 't:Website form'],
  ['/director/requests', 't:Sheet music'],
  ['/director?role=member', 't:Open'],
  ['/director?role=member', 't:More'],
  ['/director/schedule', '.dir-fab'],
  ['/director/schedule', 't:More'],
  ['/director/schedule', 't:More', 't:Import'],
  ['/director/schedule', 't:More', 't:Quick Add'],
  ['/director/roll', 't:Other dates'],
  ['/director/history?role=owner', '?t:Filter'],
  ['/director/directors?role=owner', 't:Edit renata'],
  ['/director/directors?role=owner', 't:Edit theodora'],
  ['/director/directors?role=owner', 't:Remove'],
  ['/director/directors?role=owner', 't:Add an admin'],
  // The musicians' page as the office opens it: its two lists, and what it opens.
  ['/director?role=owner', 't:Player view'],
  ['/director?role=owner', 't:Player view', 's:Score order'],
  ['/director/concerts', '.dir-open-title'],
  ['/director/repertoire', 't:Edit', 't:Delete'],
  ['/director/documents', 't:New'],
  ['/director/announcements', 't:New'],
  ['/director/signups', 't:New'],
  ['/director/signups', '.dir-signup-card button, .dir-signup-card'],
  ['/director', '?t:Menu'],
  ['/director', 't:Display'],
  ['/director', 't:Search'],
] : [
  ['/director/schedule', '.dir-fab'],
  ['/director/concerts', '.dir-open-title'],
  ['/director/roll', 't:More', 't:Tracker'],
  ['/director/roster', '.dir-open-title'],
  ['/director/documents', 't:New'],
  ['/director/announcements', 't:New'],
  ['/director/signups', 't:New'],
  ['/director/assignments', 't:New'],
  ['/director?role=teacher', 't:Forms'],
  ['/director?role=classroom', 't:Assignments'],
  ['/director?role=classroom', 't:Documents'],
  ['/director', '?t:Menu'],
  ['/director', 't:Display'],
  ['/director', 't:Search'],
  ['/', '?t:Menu'],
  ['/', 't:Search'],
];
// --names: what each made-up name becomes, in the fixtures as they load.
const LONGER = AISO ? [
  ["New Year's Concert", "New Year's Eve Gala: Strauss, Lehár and the Atlanta International Festival Chorus"],
  ['Okwuosa, Amara', 'Okwuosa-Featherstonehaugh, Amaranthine'], ['Kowalczyk, Dominik', 'Kowalczyk-Villanueva de la Fuente, Dominik Bartholomew'],
  ['Dominik Kowalczyk', 'Dominik Bartholomew Kowalczyk-Villanueva de la Fuente'], ['amara.okwuosa@', 'amaranthine.okwuosa-featherstonehaugh@'],
  ['The Blue Danube', 'An der schönen blauen Donau (The Blue Danube), Waltz for Orchestra'], ['Rehearsal Hall', 'Rehearsal Hall B, Performing Arts Education Annex'],
  ['Dress rehearsal', 'Dress rehearsal with chorus and children’s choir'],
] : [
  ['Winter Concert', 'Concierto de Invierno: Música Latinoamericana para Coro, Orquesta Sinfónica y Conjunto de Vientos'],
  ['Hernandez, Isabella', 'Hernández-Montenegro de la Vega, Isabella Guadalupe'], ['Alvarez, Maria', 'Álvarez-Villavicencio, María-Fernanda'],
  ['Wind Ensemble', 'Wind Ensemble and Percussion Orchestra'], ['Symphony No. 5', 'Symphony No. 5 in C minor, Op. 67 (Schicksals-Sinfonie)'],
  ['Jazz in the Plaza', 'Jazz in the Plaza: an evening with the faculty and the alumni big band'], ['Room 210', 'Room 210, Performance Building, second floor'],
];

/** Runs in the page: every fault on it. `wide` is the screen: on a phone, innerWidth grows with a page that is too wide. */
function measure(previews, wide) {
  const out = [];
  const px = n => Math.round(n * 10) / 10;
  const all = [...document.querySelectorAll('body *')];
  // (A box pinned to the screen is not held by what it sits in.)
  const clippedBox = el => { if (getComputedStyle(el).position === 'fixed') return null; for (let e = el.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e); if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) return { e, s }; if (s.position === 'fixed') return null; } return null; };
  const canvas = document.createElement('canvas').getContext('2d');
  const SKIP = '[inert], .dir-sr, .sr-only, .off-sr, .pub-sr, .visually-hidden, svg, script, style, noscript, option';
  const named = (el, kind, words, numbers) => out.push({ kind, where: `${el.tagName.toLowerCase()}.${(typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).join('.')}`, words: words.trim().replace(/\s+/g, ' ').slice(0, 60), numbers, note: el.closest('[data-note]')?.dataset.note });
  // What hides or holds an element, from the inside out: the boxes that cut, up to the first that scrolls that way.
  const holders = new Map();
  const held = el => {
    if (holders.has(el)) return holders.get(el);
    const box = { sl: -Infinity, sr: Infinity, st: -Infinity, sb: Infinity, l: -Infinity, r: Infinity, t: -Infinity, b: Infinity, scrollX: null, scrollY: false, gone: false };
    let pos = getComputedStyle(el).position, skipTo = false;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      const holds = s.position !== 'static' || s.transform !== 'none' || s.filter !== 'none' || s.backdropFilter !== 'none' || s.contain.includes('paint');
      if (!(skipTo && !holds)) {
        skipTo = false;
        if (e !== document.body && s.overflow !== 'visible' && s.display !== 'inline') {
          const q = e.getBoundingClientRect();
          if (q.width < 4 || q.height < 4) box.gone = true;
          // What is in sight of it: a box that scrolls hides what is scrolled away, which is no fault.
          box.sl = Math.max(box.sl, q.left); box.sr = Math.min(box.sr, q.right); box.st = Math.max(box.st, q.top); box.sb = Math.min(box.sb, q.bottom);
          if (!box.scrollX) { if (/hidden|clip/.test(s.overflowX)) { box.l = Math.max(box.l, q.left); box.r = Math.min(box.r, q.right); } else if (e.scrollWidth > e.clientWidth + 1) box.scrollX = e; }
          if (!box.scrollY) { if (/hidden|clip/.test(s.overflowY)) { box.t = Math.max(box.t, q.top); box.b = Math.min(box.b, q.bottom); } else if (e.scrollHeight > e.clientHeight + 1) box.scrollY = true; }
        }
        if (s.clipPath !== 'none' && /inset\((50|100)%|circle\(0/.test(s.clipPath)) box.gone = true;
        pos = s.position;
        if (pos === 'fixed') break;
        if (pos === 'absolute') skipTo = true;
      }
    }
    holders.set(el, box);
    return box;
  };
  // One lies over the other on purpose: from either up to what holds both, there is a layer (a drawer, a bar that sticks).
  const layered = (a, b) => [[a, b], [b, a]].some(([x, y]) => { for (let e = x; e && !e.contains(y); e = e.parentElement) { const s = getComputedStyle(e); if (/fixed|sticky|absolute/.test(s.position) || (s.position === 'relative' && s.zIndex !== 'auto')) return true; } return false; });
  const spans = [], range0 = document.createRange(), seenCut = new Set();
  // The box a word's line belongs to, and the word before it in that box.
  const blockOf = el => { let b = el; while (getComputedStyle(b).display === 'inline' && b.parentElement) b = b.parentElement; return b; };
  let before = null;
  const words0 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = words0.nextNode());) {
    const el = n.parentElement;
    if (!n.data.trim() || el.closest(SKIP) || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const size = parseFloat(getComputedStyle(el).fontSize), h = held(el);
    if (size < 2 || h.gone) continue;
    let cut = 0, half = 0, off = 0, side = 0, split = '', dot = '';
    const block = blockOf(el);
    for (const m of n.data.matchAll(/[^\s]+/g)) {
      range0.setStart(n, m.index); range0.setEnd(n, m.index + m[0].length);
      const rects = [...range0.getClientRects()].filter(q => q.width > 0.5);
      // The dot between two facts ends a line (keepTimes), and never starts one.
      if (m[0][0] === '·' && rects[0] && before?.block === block && rects[0].top > before.bottom - 3) dot = n.data.slice(m.index);
      if (rects.length) before = { block, bottom: rects.at(-1).bottom };
      for (const q of rects) {
        if (q.right < -500) continue; // parked far off the screen: the print sheets
        const t = q.top + Math.max(0, (q.height - size) / 2), b = t + Math.min(q.height, size);
        if (b - h.b > 2 && h.b - t > 2) half = Math.max(half, h.b - t);
        cut = Math.max(cut, h.l - q.left - 1.5, q.right - h.r - 1.5, (h.t - t) - size * 0.25, (b - h.b) - size * 0.25);
        if (!h.scrollX) off = Math.max(off, q.right - wide, -q.left);
        else if (h.scrollX.clientHeight > innerHeight * 0.6 && h.scrollX.clientWidth > wide * 0.5) side = Math.max(side, h.scrollX.scrollWidth - h.scrollX.clientWidth);
        const seen = { n, el, l: Math.max(q.left, h.sl), r: Math.min(q.right, h.sr), t: Math.max(t, h.st), b: Math.min(b, h.sb), w: m[0] };
        if (seen.r - seen.l > 1 && seen.b - seen.t > 3) spans.push(seen);
      }
      // A link has no place to break; an address turns after its @ and its dots; an ordinary word does not break at all.
      const mail = /\w@/.test(m[0]);
      if (!/:\/\/|www\./.test(m[0])) for (const k of m[0].matchAll(mail ? /[^\s@.\-]+/g : /[^\s/\-–—\u00ad\u200b]+/g)) {
        if (/[@_]|\.\w+[./]|^\W*$/.test(k[0]) || k[0].length < 3) continue;
        if (mail) { // one piece of it longer than the whole line has to turn somewhere
          let box = el; while (box.clientWidth === 0 && box.parentElement) box = box.parentElement;
          const s = getComputedStyle(el), b = getComputedStyle(box);
          canvas.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
          if (canvas.measureText(k[0]).width > box.clientWidth - parseFloat(b.paddingLeft) - parseFloat(b.paddingRight) - 2) continue;
        }
        range0.setStart(n, m.index + k.index); range0.setEnd(n, m.index + k.index + k[0].length);
        const lines = new Set([...range0.getClientRects()].filter(q => q.width > 0.5).map(q => Math.round(q.top / (size * 0.6))));
        if (lines.size > 1) split = k[0];
      }
    }
    if (cut > 0 && !(previews && el.closest(previews))) { const key = el; if (!seenCut.has(key)) { seenCut.add(key); named(el, 'cut', n.data, `${px(cut)} hidden`); } }
    if (half && previews && el.closest(previews)) named(el, 'half a line', n.data, `${px(half)} of it in sight`);
    if (dot) named(el, 'dot', dot, 'a line starts with the dot');
    if (off > 1.5) named(el, 'past edge', n.data, `${px(off)} off the screen`);
    if (side > 1 && !h.scrollX.matches('.gb-scroll')) { // the gradebook is a sheet of columns: it scrolls on purpose
      const end = h.scrollX.getBoundingClientRect().right + 1, wider = [...h.scrollX.querySelectorAll('*')].filter(e => !e.closest('svg, [aria-hidden="true"]') && e.checkVisibility() && e.getBoundingClientRect().right + h.scrollX.scrollLeft > end).at(-1);
      named(h.scrollX, 'sideways', n.data, `the page is ${px(side)} wider than the screen${wider ? `, for ${wider.tagName.toLowerCase()}.${wider.getAttribute('class') ?? ''} "${wider.textContent.trim().slice(0, 30)}"` : ''}`);
    }
    if (split) named(el, 'broken', n.data, `"${split}" is split over two lines`);
  }
  // Words over words, in one layer of the page.
  spans.sort((a, b) => a.t - b.t);
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length && spans[j].t < spans[i].b - 2; j++) {
    const a = spans[i], b = spans[j];
    if (a.n === b.n) continue;
    const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), v = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (w > 3 && v > 4 && !layered(a.el, b.el)) { named(a.el, 'overlap', `${a.w} / ${b.w}`, `${px(w)}x${px(v)} on top of each other`); break; }
  }
  // Words that run under a button beside them.
  for (const b of document.querySelectorAll('button, a.dir-btn, a.dir-tool-btn, a.pub-btn')) {
    if (b.closest(SKIP) || !b.textContent.trim() || !b.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const s = getComputedStyle(b), q = b.getBoundingClientRect(), h = held(b), r = { left: Math.max(q.left, h.sl), right: Math.min(q.right, h.sr), top: Math.max(q.top, h.st), bottom: Math.min(q.bottom, h.sb) }; // the part in sight
    if (s.backgroundColor === 'rgba(0, 0, 0, 0)' && !parseFloat(s.borderLeftWidth)) continue;
    const a = spans.find(a => !b.contains(a.el) && !a.el.contains(b) && Math.min(a.r, r.right) - Math.max(a.l, r.left) > 3 && Math.min(a.b, r.bottom) - Math.max(a.t, r.top) > 4 && !layered(a.el, b));
    if (a) named(a.el, 'overlap', `${a.w} / ${b.textContent.trim().slice(0, 30)}`, 'the words run under the button');
  }
  // A field shows its whole value, and its whole hint when it is empty.
  for (const el of document.querySelectorAll('input, textarea')) {
    if (/^(checkbox|radio|range|color|file|hidden|submit|button|date|time|month|week|datetime-local|password)$/.test(el.type) || el.closest(SKIP) || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const s = getComputedStyle(el), text = el.value || el.placeholder;
    if (!text || el.clientWidth < 4 || held(el).gone) continue;
    if (el.tagName === 'TEXTAREA') { if (el.scrollHeight > el.clientHeight + 4 && el.clientHeight < innerHeight * 0.4) named(el, 'cut', text, `${el.scrollHeight - el.clientHeight} of its height hidden`); continue; }
    canvas.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const need = canvas.measureText(text).width, room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    if (need > room + 1) named(el, 'cut', text, `${el.value ? 'value' : 'hint'} needs ${px(need)}, has ${px(room)}`);
  }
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
    const add = (kind, numbers) => out.push({ kind, where, words, numbers: `${numbers}; box ${px(r.width)}x${px(r.height)}`, note: el.closest('[data-note]')?.dataset.note });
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
    else if (!clip && (r.right > wide + 1 || r.left < -1)) add('past edge', `${px(Math.max(r.right - wide, -r.left))} off the screen`);
    // A margin below 0 is a text link's touch area, over the edge on purpose.
    else if (tag === 'BUTTON' && !/absolute|fixed/.test(s.position)) { const c = el.parentElement.getBoundingClientRect(), over = r.right + Math.min(0, parseFloat(s.marginRight) || 0) - c.right; if (c.width > 0 && over > 1 && !/(auto|scroll)/.test(getComputedStyle(el.parentElement).overflowX)) add('past edge', `${px(over)} wider than its place`); }
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let worst = null, cornerWorst = null, pastWorst = 0;
    const range = document.createRange();
    for (let n; (n = walk.nextNode());) {
      const parent = n.parentElement;
      if (!parent.checkVisibility() || parent.closest('.dir-sr, .sr-only, .off-sr') || parent.closest(previews)) continue;
      const ps = getComputedStyle(parent);
      const size = parseFloat(ps.fontSize);
      for (const m of n.data.matchAll(/[^\s/-]+/g)) {
        range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter(q => q.width > 0.5);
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
    if (pastWorst > 0.75) add('past edge', `letters ${px(pastWorst)} outside the box`);
    else if (worst !== null && worst < 3.9) add('tight', `${px(worst)} from the side`);
    else if (cornerWorst !== null && !/^.{1,2}$/.test(el.textContent.trim()) && cornerWorst < (tag === 'BUTTON' ? 3.5 : 2)) add('tight', `${px(cornerWorst)} from the round corner`);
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

/** --notes: every message on the page gets long words. Gives back which ones are on it. */
function wordy() {
  const seen = [];
  for (const el of document.querySelectorAll('[data-note]:not(.dir-save-cue)')) { // "Saved" and "Saving" are all that one ever says
    if (el.closest('[inert]') || !el.checkVisibility() || el.getBoundingClientRect().width < 4) continue;
    seen.push(el.dataset.note);
    if (el.closest('button, a, [class*="pill"], [class*="-tag"], [class*="badge"]')) continue; // a label: these few words are all it ever says
    if (el.dataset.long) continue;
    el.dataset.long = '1';
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), words = 'Hernández-Montenegro de la Vega, Isabella Guadalupe: that did not reach the Hub, so nothing was changed. Check the internet, then try again.';
    let first = null;
    for (let n; !first && (n = walk.nextNode());) if (n.data.trim().length > 2 && !n.parentElement.closest('button, a, [aria-hidden=true], .dir-sr, .dir-tray, .app-status-strip')) first = n;
    if (first) first.data += ` ${words}`; else if (!el.children.length) el.append(words);
  }
  return seen;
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
// Every button of what is on top: a dialog, the reader, or the page. Not those there before the last press (data-was):
// the place that opened this one has pressed them.
const ALL = `(() => {
  const vis = e => e.checkVisibility() && e.getBoundingClientRect().width > 0 && !e.closest('[inert]') && !e.disabled;
  const scope = [...document.querySelectorAll('.dir-part-reader, [role=dialog]')].filter(vis).at(-1) || document.querySelector('main') || document;
  const seen = new Set(), out = [];
  for (const e of scope.querySelectorAll('button, summary, [role=tab]')) {
    const key = (e.getAttribute('aria-label') || e.textContent).trim().replace(/\\d+/g, '');
    if (!vis(e) || seen.has(key) || e.hasAttribute('data-was') || e.hasAttribute('data-side') || /sign out/i.test(key)) continue;
    seen.add(key); e.dataset.fit = String(out.push(1) - 1);
  }
  return out.length;
})()`;
const OPEN_FOLDS = `document.querySelectorAll('details').forEach(d => { d.open = true; })`;

// Nothing leaves the page: no print sheet, no share sheet, no mail app, no question.
const STUBS = dark => `window.print = () => {}; window.open = () => null; window.confirm = () => false; window.alert = () => {}; window.prompt = () => null;
  try { Object.defineProperty(navigator, 'share', { value: async () => {} }); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {}, write: async () => {} } }); } catch {}
  addEventListener('click', e => { if (e.target.closest && e.target.closest('a[href]')) e.preventDefault(); }, true);
  // Every screen starts clean: what one saved must not change what the next one shows.
  try { localStorage.clear(); sessionStorage.clear(); } catch {}
  try { navigator.serviceWorker.register = async () => { throw new Error('none here'); }; } catch {}
  localStorage.setItem('hub.partReader.hinted', '1');
  localStorage.setItem('dir.theme', '${dark ? 'dark' : 'light'}');
  addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent}${TEXT === 100 ? '' : `*{-webkit-text-size-adjust:${TEXT}%!important;text-size-adjust:${TEXT}%!important}`}'; document.head.append(s); });`;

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
        const n = await ev(`document.readyState === 'complete' && document.getElementById('root')?.innerText.length > 20 && !/Loading[^\\n]{0,30}…/.test(${NOTES ? `[...document.querySelectorAll('body *')].filter(e => !e.children.length && !e.closest('[data-note]')).map(e => e.textContent).join('\\n')` : 'document.body.innerText'}) ? document.body.innerHTML.length : -1`).catch(() => -1);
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
    ['cut by a clamp', 'cut', '<h2 style="width:120px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">Sinfonietta for strings, harp and timpani in three movements</h2>'],
    ['a name ending in "…"', 'cut', '<div style="width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Villanueva-Castellanos, Rafael</div>'],
    ['a name split in two', 'broken', '<div style="width:70px;overflow-wrap:anywhere">Featherstonehaugh</div>'],
    ['off the screen', 'past edge', '<p style="white-space:nowrap">A long line that says where to park and when to load in, with no place to turn</p>'],
    ['words on words', 'overlap', '<div style="position:relative;height:30px"><div>Downbeat 7:30 PM</div><div style="margin-top:-14px">Rehearsal Hall</div></div>'],
    ['a name under a button', 'overlap', '<div style="display:flex;width:200px"><div style="flex:1;min-width:0;width:0">Villavicencio</div><button style="flex:none;width:150px;border:1px solid;background:#fff;padding:8px 40px">Edit</button></div>'],
    ['a shortened post cut through a line', 'half a line', '<div style="max-height:50px;overflow:hidden;line-height:20px;width:120px">One line, and two, and three, and a fourth one</div><button class="clamped-text-toggle">Read more</button>'],
    ['good: cut between two lines', null, '<div style="max-height:40px;overflow:hidden;line-height:20px;width:120px">One line, and two, and three, and a fourth one</div><button class="clamped-text-toggle">Read more</button>'],
    ['a line that starts with a dot', 'dot', '<div style="width:58px">Principal<span> · Flute</span></div>'],
    ['good: a line that ends with one', null, '<div style="width:66px">Principal<span>\u00a0· Flute</span></div>'],
    ['a field shorter than its value', 'cut', '<input style="width:80px" value="amaranthine.okwuosa@example.org">'],
    ['an address split inside a word', 'broken', '<div style="width:110px;overflow-wrap:anywhere">amaranthine.okwuosa@example.org</div>'],
    ['good: an address that turns after a dot', null, '<div style="width:110px;overflow-wrap:anywhere">amaranthine.<wbr>okwuosa@<wbr>example.<wbr>org</div>'],
    ['a fold that is shut', null, '<div style="height:0;overflow:hidden"><p>Shut, so nothing here is cut</p></div>'],
    ['good: a link whose touch area goes past its place', null, '<div style="width:max-content">Google account <button style="background:none;border:0;padding:8px 6px;margin:-8px -6px;font:inherit">Reset</button></div>'],
    ['good: a name that wraps', null, '<div style="width:120px">Villanueva-Castellanos, Rafael</div>'],
    ['good', null, '<button style="padding:10px 16px;border:1px solid;border-radius:999px">Signed by both</button>'],
  ];
  let failed = 0;
  for (const [label, kind, html] of bad) {
    await t.send('Page.navigate', { url: `data:text/html;charset=utf-8,${encodeURIComponent(`<meta name="viewport" content="width=device-width"><body style="margin:20px;font:14px sans-serif">${html}`)}` });
    await sleep(200);
    const got = [...new Set((await t.ev(`(${measure})(${JSON.stringify(PREVIEWS)}, 375)`)).map(f => f.kind))];
    const ok = kind ? got.includes(kind) : got.length === 0;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: found ${got.join(', ') || 'nothing'}`);
    if (!ok) failed++;
  }
  return failed;
}

/** The site, built once and served from its files: one small download a screen, where a dev server sends hundreds. */
const BASE = AISO ? '' : '/nwsa-music-hub', temps = [], servers = [];
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', json: 'application/json', png: 'image/png', woff2: 'font/woff2', woff: 'font/woff', pdf: 'application/pdf', mjs: 'text/javascript', wasm: 'application/wasm', webmanifest: 'application/manifest+json' };
async function site(env, keep) {
  const dir = keep && existsSync(join(keep, 'index.html')) ? keep : keep ?? mkdtempSync(join(tmpdir(), 'fit-site-'));
  if (!keep) temps.push(dir);
  if (!existsSync(join(dir, 'index.html'))) {
    const p = spawn('npx', ['vite', 'build', ...(NOTES ? ['--config', 'scripts/notes.vite.mjs'] : []), '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { env: { ...process.env, ...(AISO ? { VITE_ORG: 'aiso' } : {}), ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
    if (await new Promise(ok => p.on('exit', ok))) throw new Error('the site did not build');
  }
  const server = createServer((q, r) => {
    const path = decodeURIComponent(q.url.split('?')[0]).slice(BASE.length) || '/';
    const file = join(dir, path), real = file.startsWith(dir) && existsSync(file) && statSync(file).isFile() ? file : join(dir, 'index.html');
    let body = readFileSync(real);
    if (NAMES && real.endsWith('.js') && body.includes(LONGER[0][0])) { let text = body.toString(); for (const [was, now] of LONGER) text = text.replaceAll(was, now); body = Buffer.from(text); }
    r.writeHead(200, { 'content-type': TYPES[real.split('.').at(-1)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }); r.end(body);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  servers.push(server);
  return `http://localhost:${server.address().port}${BASE}`;
}

async function sweep() {
  const only = arg('route');
  const keep = name => arg('dist') && join(arg('dist'), name);
  const [base, signIn] = await Promise.all([
    arg('url')?.replace(/\/$/, '') ?? site({ VITE_FIXTURES: '1' }, keep('site')),
    arg('url') || only || SHARE > 1 ? null : site({ VITE_FIREBASE_API_KEY: 'made-up', VITE_FIREBASE_PROJECT_ID: 'demo-button-fit', VITE_FIREBASE_APP_ID: 'demo', VITE_FIREBASE_AUTH_DOMAIN: 'demo.invalid' }, keep('sign-in')),
  ]);
  const pages = only
    ? [[only], ...DEEP.filter(d => d[0] === only)]
    : [...ROUTES.map(r => [r]), ...DEEP].filter((_, i) => i % SHARES === SHARE - 1);
  // One visit for the phones, one for the tablet, one for the desks: the page is measured at each width of the visit.
  const visits = [WIDTHS.filter(w => w < 768), WIDTHS.filter(w => w >= 768 && w < 1024), WIDTHS.filter(w => w >= 1024)].filter(v => v.length);
  // --again: only the places a run before this one found at fault.
  const again = arg('again') && [...new Map(JSON.parse(readFileSync(arg('again'), 'utf8')).map(f => [JSON.stringify(f.at), f.at])).values()];
  const queue = again ? visits.flatMap(ws => again.map(a => ({ ws, base: a.label ? signIn : base, ...a, press: a.press ?? null }))) : visits.flatMap(ws => [...pages.map(p => ({ ws, base, p })), ...(signIn ? SIGN_IN.map(p => ({ ws, base: signIn, p, label: ['sign in', ...p].join(' > ') })) : [])]);
  const found = new Map(), skipped = new Set(), shown = new Set(), met = new Map(), crashed = new Map();
  let done = 0, broke = 0, busy = 0;
  const look = async (t, ws, screen, at) => {
    if (await t.ev(`/This page could not open|Something went wrong/.test(document.body.innerText)`)) throw new Error('the page did not open');
    await t.ev(OPEN_FOLDS);
    if (NOTES) {
      for (const n of await t.ev(`(${wordy})()`)) shown.add(n);
      const said = await t.ev('({ met: Object.keys(window.__noteMet ?? {}), broke: window.__noteBroke ?? {} })');
      for (const n of said.met) if (!met.has(n)) met.set(n, at);
      for (const [n, why] of Object.entries(said.broke)) crashed.set(n, why);
    }
    if (LONG) await t.ev(`(${longer})()`);
    for (const w of ws) {
      await t.size(w);
      await sleep(ws.length > 1 ? 180 : 60);
      // With --text the boxes keep their size, a shortened post's too, so a cut through its line says nothing there.
      const faults = (await t.ev(`(${measure})(${JSON.stringify(PREVIEWS)}, ${w})`)).filter(f => TEXT === 100 || f.kind !== 'half a line');
      for (const f of faults) {
        const key = `${f.kind}|${f.where}|${f.words}|${w}`;
        if (!found.has(key)) found.set(key, { screen, width: w, ...f, at });
      }
      if (SHOTS && (faults.length || has('every'))) {
        mkdirSync(SHOTS, { recursive: true });
        writeFileSync(join(SHOTS, `${screen.replace(/[^\w]+/g, '_')}-${w}.png`), Buffer.from((await t.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      }
    }
  };
  const visit = async (t, { ws, base: at, p, label, press, force }) => {
    const [route, ...rest] = p, each = rest.at(-1) === '*', steps = each ? rest.slice(0, -1) : rest;
    let screen = label ?? [route, ...steps].join(' > ');
    await t.size(ws[0]);
    const forced = force && await t.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__noteForce = ${JSON.stringify(force)};` });
    await t.go(at + route);
    if (forced) await t.send('Page.removeScriptToEvaluateOnNewDocument', forced);
    for (const s of steps) {
      if (each) await t.ev(`document.querySelectorAll('button, summary, [role=tab]').forEach(b => { if (b.checkVisibility()) b.dataset.was = ''; })`);
      const maybe = s.startsWith('?');
      let got = await t.ev(`${STEP}(${JSON.stringify(maybe ? s.slice(1) : s)})`);
      // A busy machine can be slow to draw it: look again for a while before giving up.
      for (let again = 0; !got && !maybe && again < 8; again++) { await sleep(1000); got = await t.ev(`${STEP}(${JSON.stringify(s)})`); }
      if (!got && !maybe) { skipped.add(`${screen} at ${ws}`); return; }
      await sleep(450);
    }
    const PICK = each ? ALL : KINDS;
    if (press === null) { /* --again: just look */ }
    else if (press === undefined) {
      // One button of each kind (or each button there is), each from a fresh page.
      if ((each || !steps.length) && !label && !LONG) { const n = await t.ev(PICK); queue.push(...Array.from({ length: n }, (_, i) => ({ ws, base: at, p, press: i }))); }
    } else {
      await t.ev(PICK);
      const words = await t.ev(`(() => { const e = document.querySelector('[data-fit="${press}"]'); if (!e) return null; const w = (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30); e.click(); return w; })()`);
      if (words === null) return;
      await sleep(400);
      screen = `${screen} > "${words}"`;
    }
    await look(t, ws, force ? `${force} on ${screen}` : screen, { p, press, label });
  };
  const walk = () => Promise.all(Array.from({ length: JOBS }, async () => {
    let t = await tab();
    for (;;) {
      const job = queue.shift();
      if (!job) { if (!busy) break; await sleep(200); continue; }
      busy++;
      let late;
      try { await Promise.race([visit(t, job), new Promise((_, no) => { late = setTimeout(() => no(new Error('still busy after 90 seconds')), 90_000); })]); }
      catch (e) { broke++; console.error(`! ${job.force ? `${job.force} on ` : ''}${job.p.join(' > ')} at ${job.ws}: ${e.message.split('\n')[0]}`); if (/still busy/.test(e.message)) t = await tab(); }
      clearTimeout(late);
      busy--;
      if (++done % 50 === 0) console.error(`${done} done, ${queue.length} to go, ${found.size} faults`);
    }
  }));
  await walk();
  // The messages behind something shut, each opened where the walk came past it.
  if (NOTES) { queue.push(...visits.flatMap(ws => [...met].filter(([n]) => !shown.has(n)).map(([force, a]) => ({ ws, base: a.label ? signIn : base, ...a, press: a.press ?? null, force })))); await walk(); }
  const list = [...found.values()];
  // One line per button: the widths it fails at, and the first screen it was seen on.
  const lines = new Map();
  for (const f of list) {
    const key = `${f.kind}|${f.where}|${f.kind === 'sideways' ? '' : f.words}`;
    const line = lines.get(key) ?? { ...f, widths: [] };
    line.widths.push(f.width); lines.set(key, line);
  }
  for (const l of [...lines.values()].sort((a, b) => a.where.localeCompare(b.where))) {
    console.log(`${l.kind.padEnd(9)} ${l.screen}  [${[...new Set(l.widths)].sort((a, b) => a - b)}]  ${l.where}  "${l.words}"  ${l.numbers}${l.note ? `  (message ${l.note})` : ''}`);
  }
  if (skipped.size) console.error(`Not reached (no such button at some width):\n  ${[...skipped].join('\n  ')}`);
  console.log(`${lines.size} places do not hold their words${DARK ? ' (dark)' : ''}${LONG ? ' (with longer labels)' : ''}${NAMES ? ' (with long names)' : ''}${TEXT === 100 ? '' : ` (text at ${TEXT}%)`}`);
  if (NOTES) {
    const every = new Map(['site', 'sign-in'].map(d => join(arg('dist'), d, 'notes.json')).filter(existsSync).flatMap(f => JSON.parse(readFileSync(f, 'utf8'))).map(m => [m.id, m]));
    const left = [...every.values()].filter(m => !shown.has(m.id));
    console.log(`Messages shown: ${shown.size} of ${every.size}. Not shown:\n  ${left.map(m => `${m.id}  [${m.when}]  ${crashed.get(m.id) ? `broke: ${crashed.get(m.id)}` : met.has(m.id) ? 'opened, and still not there' : 'its screen was not open'}`).join('\n  ')}`);
  }
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify(list, null, 1));
  if (arg('json') && NOTES) writeFileSync(`${arg('json')}.shown`, [...shown].join('\n'));
  if (skipped.size || broke) console.log(`${skipped.size + broke} screens were not checked`);
  return lines.size + skipped.size + broke;
}

let code = 1;
try { code = (has('self-test') ? await selfTest() : await sweep()) ? 1 : 0; }
finally {
  chrome.kill();
  for (const x of servers) { x.close(); x.closeAllConnections(); }
  await sleep(300);
  for (const d of temps) rmSync(d, { recursive: true, force: true });
  rmSync(profile, { recursive: true, force: true });
}
process.exit(code);
