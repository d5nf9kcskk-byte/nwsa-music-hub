/**
 * Every checkbox is the app's one tick box, and every tick list has lines
 * (#tick-lists).
 *
 *   npx tsx src/shared/tick.selfcheck.ts
 *
 * Grant, 2026-12-19, on AISO's Edit Event, Program order: "There is no
 * checkbox, there's no division, and there's no clarity of lines." The piece
 * search drew its empty box with --dir-border, which the glass look makes
 * transparent, so only a ticked row had a box. src/shared/tick.css is now the
 * one box (`.tick`) and the one row (`.tick-row`). This pins:
 *   1. tick.css: its own colours, never --dir-border or --pub-border; the box
 *      drawn, ticked, part-ticked; loaded before the screens' stylesheets.
 *   2. every `<input type="checkbox">` in src carries `tick` (written as
 *      type="checkbox" or type={'checkbox'}; a type held in a variable is
 *      not seen, so write it out);
 *   3. the two drawn boxes (piece search, filter menus) are `tick` spans in a
 *      row that carries the checkbox meaning, and their old boxes are gone;
 *   4. the multi-select lists use `tick-row`, so each has a line between rows;
 *   5. the colours, measured: the empty edge and the ticked fill clear 3:1 on
 *      the panel, and the check clears 3:1 on the fill, light and dark, for
 *      the stock staff and public pages and each org's look, on the look's
 *      surface and on its page colour (a glass panel is a see-through tint of
 *      one over the other). A colour field drawn on the page is measured from
 *      painted pixels in the PR.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio } from './color.ts';

let failed = 0;
const check = (ok: boolean, msg: string): void => { if (!ok) { failed++; console.error(`FAIL: ${msg}`); } };
const root = new URL('../../', import.meta.url).pathname;
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[^]*?\*\//g, '');

// 1. The stylesheet.
const css = noComments(read('src/shared/tick.css'));
const rule = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
};
const box = rule('.tick');
check(/appearance:\s*none/.test(box), '.tick draws its own box (appearance: none)');
check(/border:\s*2px solid var\(--tick-line\)/.test(box), '.tick edge is --tick-line');
check(/--tick-line:\s*var\(--dir-text-muted\)/.test(box), '.tick edge defaults to the staff muted text');
check(/--tick-on:\s*var\(--dir-blue\)/.test(box), '.tick fill defaults to the staff plum');
check(!/--dir-border|--pub-border/.test(css), 'tick.css never uses --dir-border or --pub-border');
check(/\.tick:checked,\s*\.tick\.on\s*\{[^}]*background-color:\s*var\(--tick-on\)[^}]*background-image:\s*var\(--tick-mark\)/.test(css),
  'a ticked box (input or drawn span) fills with --tick-on and draws --tick-mark');
check(/\.tick:indeterminate\s*\{[^}]*var\(--tick-ink\)/.test(css), 'a part-ticked box draws a dash');
check(/\.pub-app \.tick\s*\{[^}]*--tick-line:\s*var\(--pub-muted\)/.test(css), 'the public box edge is the public muted text');
check(/@media \(forced-colors: active\)\s*\{\s*\.tick\s*\{[^}]*appearance:\s*auto/.test(css), 'high contrast gets the browser box back');
check(/\.tick\.on\s*\{\s*forced-color-adjust:\s*none;\s*background:\s*Highlight/.test(css), 'high contrast: a drawn ticked box is a solid highlight square');
// A chip's input is the chip's box: unseen but reachable, never display:none.
const chip = noComments(read('src/director/director.css'));
check(!/\.dir-checkbox-tag input\s*\{[^}]*display:\s*none/.test(chip) && /\.dir-checkbox-tag input\s*\{[^}]*opacity:\s*0/.test(chip),
  'a chip keeps its input in reach of the keyboard and screen readers');
check(/\.dir-checkbox-tag input:disabled\s*\{\s*opacity:\s*0;?\s*\}/.test(chip),
  'a locked chip does not show its unseen box (.tick:disabled sets opacity too)');
check(/\.dir-checkbox-tag:has\(input:focus-visible\)\s*\{[^}]*outline:\s*2px solid/.test(chip),
  'a chip draws a focus ring when its unseen box has the keyboard');
check(/@media \(forced-colors: active\)\s*\{\s*\.dir-checkbox-tag\.checked\s*\{[^}]*outline:\s*2px solid CanvasText/.test(chip),
  'in high contrast a ticked chip wears a ring (its fill is flattened)');
check(/\.tick-row \+ \.tick-row,\s*li \+ li > \.tick-row,\s*\.tick-lines > li \+ li\s*\{\s*border-top:\s*1px solid/.test(css), 'tick rows have a line between them');
check(/\.tick-row\s*\{[^}]*min-height:\s*44px/.test(css), 'a tick row is a 44px target');
const main = read('src/main.tsx');
check(main.includes("import './shared/tick.css';") && main.indexOf("import './shared/tick.css';") < main.indexOf("import './shared/hub2Glass.css';"),
  'main.tsx loads tick.css, before the glass and every screen stylesheet');

// 2. Every checkbox.
function walk(dir: string, ext: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}
/** Each `<input ...>` JSX element, read with brace depth so `=>` inside {} does not end it. */
function inputs(s: string): string[] {
  const out: string[] = [];
  for (let i = s.indexOf('<input'); i !== -1; i = s.indexOf('<input', i + 1)) {
    let d = 0, j = i + 6, q = '';
    for (; j < s.length; j++) {
      const c = s[j];
      if (q) { if (c === q) q = ''; continue; }
      if (c === '"' || ((c === "'" || c === '`') && d > 0)) { q = c; continue; }
      if (c === '{') d++; else if (c === '}') d--;
      else if (c === '>' && d === 0) break;
    }
    out.push(s.slice(i, j + 1));
  }
  return out;
}
let boxes = 0;
for (const f of walk(join(root, 'src'), '.tsx')) {
  for (const el of inputs(readFileSync(f, 'utf8'))) {
    if (!/type=(?:"checkbox"|\{\s*['"`]checkbox['"`]\s*\})/.test(el)) continue;
    boxes++;
    check(/className="(?:[^"]* )?tick(?: [^"]*)?"/.test(el),
      `${f.slice(root.length)}: a checkbox without className="tick": ${el.replace(/\s+/g, ' ').slice(0, 90)}`);
  }
}
check(boxes >= 60, `expected the app's 60-odd checkboxes, found ${boxes}: the scan broke`);

// 3. The drawn boxes.
const picker = read('src/director/repertoire/PiecePicker.tsx');
check(/className=\{`dir-piece-row tick-row[^`]*`\}[^]{0,200}?role="checkbox"\s+aria-checked=\{sel\}/.test(picker),
  'PiecePicker: a search row is a tick row with role="checkbox" and aria-checked');
check(picker.includes("<span className={`tick${sel ? ' on' : ''}`} aria-hidden />"), 'PiecePicker: the row draws the tick box');
const menu = read('src/shared/FilterMenu.tsx');
check((menu.match(/-fm-opt tick-row/g) ?? []).length === 2, 'FilterMenu: both kinds of option are tick rows');
check((menu.match(/<span className=\{`tick\$\{[^}]+\}`\} aria-hidden \/>/g) ?? []).length === 2, 'FilterMenu: both draw the tick box');
const allCss = walk(join(root, 'src'), '.css').map(p => readFileSync(p, 'utf8')).join('\n');
check(!/\.dir-piece-check|-fm-box\b|\.pers-tick|\.dir-roster-check/.test(allCss), 'the old per-screen boxes are gone from the stylesheets');

// 4. The multi-select lists: each list's own row, named, so losing one list's
// line fails here even when another list in the same file keeps its own.
for (const [file, rows] of [
  ['src/director/components/GroupPicker.tsx', ['className="dir-group-picker-row tick-row"']],
  ['src/director/repertoire/PiecePicker.tsx', ['className="dir-piece-mvt-all tick-row"', 'className="dir-piece-mvt-row tick-row"', 'className={`dir-piece-row tick-row']],
  ['src/director/teacher/MyLessonsView.tsx', ['<label key={s.id} className="tick-row">']],
  ['src/director/directors/DirectorsManager.tsx', ['<label key={s.id} className="tick-row">']],
  ['src/director/personnel/ContractForm.tsx', ['<label key={e.id} className="pers-service tick-row">', '<label key={id} className="pers-service tick-row">']],
  ['src/director/personnel/PartsView.tsx', ['className="pm-row-btn tick-row"']],
  ['src/director/member/Library.tsx', ['<label key={x.path} className="tick-row">']],
  ['src/director/readAloud/ReadAloudView.tsx', ['<label className="dir-ra-check tick-row">', '<label key={c.id} className="dir-ra-check tick-row">']],
  ['src/director/repertoire/RepertoireManager.tsx', ['className="dir-programmed-row tick-row"']],
  ['src/director/assignments/QuizPanel.tsx', ['className={`dir-quiz-pick tick-row ']],
] as const) {
  const src = read(file);
  for (const row of rows) check(src.includes(row), `${file}: a tick list's row lost its line (${row})`);
}
check((read('src/director/personnel/PartsView.tsx').match(/className="pm-row-btn tick-row"/g) ?? []).length === 2,
  "PartsView: both of the part list's box rows are tick rows");
check(/<ol className="pm-rows tick-lines">/.test(read('src/director/personnel/PersonnelManager.tsx')),
  "Personnel's section rows (a box on every player) have a line between them");

// 5. The colours.
const AA_UI = 3;
const pair = (what: string, fg: string, bg: string) => {
  const r = contrastRatio(fg, bg);
  check(r >= AA_UI, `${what}: ${fg} on ${bg} is ${r.toFixed(2)}:1, under 3:1`);
};
const tokens = (file: string, sel: string): Record<string, string> => {
  const s = noComments(read(file));
  const i = s.indexOf(`${sel} {`);
  const body = i < 0 ? '' : s.slice(i, s.indexOf('}', i));
  check(i >= 0, `${file}: the token block "${sel}" moved`);
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(m => [m[1], m[2].toLowerCase()]));
};
const WHITE = '#ffffff', INK = '#10151b';
check(/--tick-ink:\s*#ffffff/.test(box) && (css.match(/--tick-ink:\s*#10151b/g) ?? []).length === 2,
  'the marks are white on a light-theme fill and ink on a dark-theme one');
const sl = tokens('src/director/director.css', ':root');
const sd = { ...sl, ...tokens('src/director/uiUpdates.css', '.dir-app[data-dir-theme="dark"]') };
const plumTexts = ['nwsa', 'aiso'].map(o => JSON.parse(read(`config/orgs/${o}.json`)).hub2?.dark?.plumText as string);
for (const [name, t, on, mark] of [
  ['staff light', sl, sl['--dir-blue'], WHITE],
  ['staff dark', sd, sd['--dir-blue-text'], INK],
  ...plumTexts.map(p => [`staff dark (look plum text ${p})`, sd, p.toLowerCase(), INK] as const),
] as const) {
  pair(`${name}: empty box edge`, t['--dir-text-muted'], t['--dir-surface']);
  pair(`${name}: ticked fill`, on, t['--dir-surface']);
  pair(`${name}: check on the fill`, mark, on);
}
const pl = tokens('src/public/public.css', ':root');
const pd = { ...pl, ...tokens('src/public/uiUpdates.css', ":root[data-pub-theme='dark']") };
for (const [name, t, mark] of [['public light', pl, WHITE], ['public dark', pd, INK]] as const) {
  pair(`${name}: empty box edge`, t['--pub-muted'], t['--pub-surface']);
  pair(`${name}: ticked fill`, t['--pub-accent'], t['--pub-surface']);
  pair(`${name}: check on the fill`, mark, t['--pub-accent']);
}
for (const org of readdirSync(join(root, 'config/orgs')).filter(f => f.endsWith('.json'))) {
  const h = JSON.parse(read(`config/orgs/${org}`)).hub2;
  if (!h) continue;
  const lightPlum = h.light.plum, darkFill = h.dark.plumText ?? h.light.plumText;
  pair(`${org} look light: empty box edge`, h.light.muted, h.light.surface);
  pair(`${org} look light: ticked fill`, lightPlum, h.light.surface);
  pair(`${org} look light: check on the fill`, WHITE, lightPlum);
  pair(`${org} look dark: empty box edge`, h.dark.muted, h.dark.surface);
  pair(`${org} look dark: ticked fill`, darkFill, h.dark.surface);
  pair(`${org} look dark: check on the fill`, INK, darkFill);
  // A glass panel is a see-through tint of the surface over the page, so the
  // box must also read on the page colour itself. (A colour field drawn on the
  // page, AISO's, is measured from painted pixels in the PR.)
  pair(`${org} look light: empty box edge on the page`, h.light.muted, h.light.bg);
  pair(`${org} look light: ticked fill on the page`, lightPlum, h.light.bg);
  pair(`${org} look dark: empty box edge on the page`, h.dark.muted, h.dark.bg);
  pair(`${org} look dark: ticked fill on the page`, darkFill, h.dark.bg);
}

if (failed) { console.error(`${failed} tick check(s) failed`); process.exit(1); }
console.log(`tick: ${boxes} checkboxes are the one tick box; the lists have lines; the colours clear 3:1`);
