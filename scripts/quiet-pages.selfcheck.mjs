#!/usr/bin/env node
/**
 * Pins the staff side's quiet pages (#quiet-pages, .claude/rules/quiet-pages.md).
 *
 * A page gets loud one button and one paragraph at a time, and no one of them
 * looks wrong in a diff. So the parts and the promises are pinned here as
 * source text, the way one-nav.selfcheck.mjs pins the menus: nothing here has
 * a runtime handle without a browser.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = p => readFileSync(join(ROOT, p), 'utf8');
/** Source without its comments: a comment may name what the code may not do.
 *  A comment never starts right after a word or a quote; `accept="image/*"`
 *  does, and used to swallow the code below it. */
const code = p => read(p).replace(/(?<![\w"'`])\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };

const DIR = 'src/director';
const screens = readdirSync(join(ROOT, DIR), { recursive: true })
  .map(String).filter(f => f.endsWith('.tsx')).map(f => `${DIR}/${f}`);

// ── 1. The shells: no dark banner, no standing help paragraph ──
const app = code(`${DIR}/DirectorApp.tsx`);
const SMALL = ['teacher/TeacherApp', 'classroom/ClassroomTeacherApp', 'assistant/AssistantApp', 'chaperone/ChaperoneApp'];
check(app.split('dir-panel-banner no-print').length === 2 && app.includes('{__ORG_PERSONNEL__ ? <div className="dir-panel-banner no-print"'),
  'DirectorApp.tsx: the dark banner is the personnel build\'s alone. The school has the gold chip in the header.');
check(app.split('dir-page-hint').length === 2 && app.includes('(__ORG_PERSONNEL__ ? <div className="dir-page-hint no-print">'),
  'DirectorApp.tsx: a help paragraph is back in the shell. A line on what a page is for goes through <Tip>, which a person can hide.');
for (const f of SMALL) {
  const s = code(`${DIR}/${f}.tsx`);
  check(!s.includes('dir-panel-banner'), `${f}.tsx: the dark banner is back.`);
  check(s.split('className="dir-scope').length === 2, `${f}.tsx: expected exactly one line saying what this shell covers (.dir-scope).`);
}
for (const f of screens) {
  check(!code(f).includes('dir-sc-intro'), `${f}: an intro paragraph (.dir-sc-intro). The shell's tip already says what the page is for; put a missing word in TAB_HINTS.`);
}

// ── 2. Tips can be hidden, and brought back from every shell ──
const tip = code(`${DIR}/quiet/Tip.tsx`);
check(/if \(useTipsHidden\(\)\) return null;[\s\S]*Hide tips/.test(tip), 'Tip.tsx: a tip carries "Hide tips" and draws nothing once tips are hidden.');
check(code(`${DIR}/StaffDisplayMenu.tsx`).includes('!__ORG_PERSONNEL__ && <ShowTips'), 'StaffDisplayMenu.tsx: "Show tips" is the only way back once tips are hidden.');

// ── 3. Fold: the browser's own, and still ──
const fold = code(`${DIR}/quiet/Fold.tsx`);
const css = read(`${DIR}/quiet/quiet.css`).replace(/\/\*[\s\S]*?\*\//g, '');
check(/<details ref=\{ref\} className="dir-fold" onInvalidCapture=/.test(fold), 'Fold.tsx: a <details> that opens itself when a field inside fails the browser\'s check.');
check(/if \(open && ref\.current\) ref\.current\.open = true;/.test(fold) && !/\.open = false|<details[^>]*\sopen=/.test(fold),
  'Fold.tsx: `open` opens it and never closes it. Only a person closes a fold.');
check(/<div className="dir-fold-body">\{children\}<\/div>/.test(fold), 'Fold.tsx: the children are always mounted, or a field in a closed fold would not save.');
check(!/transition|animation|@keyframes|view-transition/.test(css), 'quiet.css: no motion. A fold opens at once.');
check(/\.dir-fold-head \{[^}]*display: list-item;[^}]*list-style: disclosure-closed inside;[^}]*min-height: 44px;/.test(css),
  'quiet.css: the fold\'s arrow is the browser\'s own, on the left (list-item, inside), and the row is 44px tall.');

// What may never be folded away. Fold.tsx has the list in words.
const NEVER = /<(StatusStrips|ConcertDayBanner|EnsembleFilter|GroupPicker|PushAlertsButton|PushAlertsPanel)\b|role="alert"|dir-save-error/;
for (const f of screens) {
  const s = code(f);
  // DirPageHead draws its `more` list in a fold, so that counts as one.
  const folded = [...s.matchAll(/<Fold\b([\s\S]*?)<\/Fold>/g), ...s.matchAll(/\bmore=\{([\s\S]*?)\n\s*\/>\n/g)];
  for (const [, inside] of folded) {
    const hit = inside.match(NEVER);
    check(!hit, `${f}: ${hit?.[0]} is inside a fold. It has to stay in sight.`);
  }
}

// ── 4. DirPageHead: one main button at most ──
const head = code(`${DIR}/quiet/DirPageHead.tsx`);
check(/\bmain\?: PageAction;/.test(head) && head.split('dir-btn-primary').length === 2,
  'DirPageHead.tsx: `main` is one action, not a list, and the head draws one main button.');
for (const f of screens) {
  const s = code(f);
  if (!s.includes('<DirPageHead')) continue;
  for (const [, more] of s.matchAll(/\bmore=\{([\s\S]*?)\n\s*\/>\n/g)) {
    check(!more.includes('dir-btn-primary'), `${f}: a main button inside the More list.`);
  }
  // A drawer's own Save is fine; a second big button straight after the head is not.
  check(!/<DirPageHead[\s\S]*?\n\s*\/>\s*<button[^>]*dir-btn-primary/.test(s) && !/<button[^>]*dir-btn-primary[^>]*>(?:(?!<button|<DirPageHead)[\s\S]){0,200}<DirPageHead/.test(s),
    `${f}: a second main button beside the page head. Pass it as \`main\`, or put it under More.`);
}

// ── 5. Set-up tools live on Setup and tools ──
const SEEDS = /\b(seedCalendar|seedSchoolCalendar|seedExtraSchedule|seedAcademicClasses|seedMasterclasses|seedCollegeProgram|importContactsFile)\(/g;
const setup = code(`${DIR}/setup/SetupView.tsx`);
for (const f of screens) {
  if (f.endsWith('/setup/SetupView.tsx')) continue;
  const hit = code(f).match(SEEDS);
  check(!hit, `${f}: calls ${hit?.[0]}). Once-a-year tools are on Setup and tools.`);
}
check(new Set(setup.match(SEEDS)).size === 7, 'SetupView.tsx: one of the seven set-up tools is gone, and nowhere else has it.');
check(setup.includes('<RosterImport') && setup.includes('<IcsImport'), 'SetupView.tsx: loads a roster file and a calendar file.');
check(app.split("onClick={() => go('setup')}").length >= 3, 'DirectorApp.tsx: Setup and tools is in the rail and in the phone menu.');
check(/getDocsFromServer\(query\(collection\(db, 'events'\), limit\(1\)\)\);\s*if \(!any\.empty\) throw/.test(read(`${DIR}/seedCalendar.ts`)),
  'seedCalendar.ts: the whole-season step replaces events, so it asks the server first and stops if the calendar has any.');
check(/await seedExtraSchedule\(\)/.test(setup) && /warn="Write every choir rehearsal/.test(setup) && setup.includes('if (warn && !window.confirm(warn)) return;'),
  'SetupView.tsx: choir and class sessions write over what is there, so the step says so and asks before it runs.');
check(/@media \(min-width: 1024px\) \{[\s\S]*?\.dir-app > \.dir-classroom-tabs \{ grid-row: 2 \/ 4; grid-column: 1;/.test(css),
  'quiet.css: a small shell\'s tabs need their own grid row at 1024px and up, or they push the header down.');

// ── 6. The school's alone ──
const vite = read('vite.config.ts');
check(/ORG\.features\.personnel \? \[[^\]]*quietPages\(\)/.test(vite) && vite.includes("id.endsWith('/src/director/quiet/quiet.css') ? '' : null"),
  'vite.config.ts: a personnel build reads quiet.css as an empty file.');

if (failures.length) {
  console.error(`quiet-pages self-check FAILED:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('quiet-pages self-check passed');
