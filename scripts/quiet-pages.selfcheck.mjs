#!/usr/bin/env node
/**
 * Pins the quiet pages, staff side and public side (#quiet-pages, .claude/rules/quiet-pages.md).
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
check(!app.includes('dir-page-hint') && app.includes("{TAB_HINTS[tab] && tab !== 'today' && tab !== 'myLessons' && <Tip>"),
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
check(code(`${DIR}/StaffDisplayMenu.tsx`).includes('<ShowTips onDone'), 'StaffDisplayMenu.tsx: "Show tips" is the only way back once tips are hidden.');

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
const NEVER = /<(StatusStrips|ConcertDayBanner|EnsembleFilter|GroupPicker|PushAlertsButton|PushAlertsPanel)\b|\{groupFilter\}|role="alert"|dir-save-error|dir-sc-error|dir-conflict-banner|\{closureHint\b|\boneMoreDay\b/;
/** Each `more={...}` list whole: it ends at the brace on its own indent. */
const moreLists = s => [...s.matchAll(/\n( *)more=\{(?:([^\n]*\/>)\}(?=\n)|([\s\S]*?)\n\1(?:<\/>|\))?\})/g)].map(m => m[2] ?? m[3]);
for (const f of screens) {
  const s = code(f);
  // DirPageHead draws its `more` list in a fold, so that counts as one.
  check(s.split('more={').length - 1 === moreLists(s).length, `${f}: write more={<> on its own line and close it on the same indent, so this check can read it.`);
  for (const inside of [...[...s.matchAll(/<(School)?Fold\b([\s\S]*?)<\/\1Fold>/g)].map(m => m[2]), ...moreLists(s)]) {
    // The event form's second picker, who must sit in the audience, is not the
    // one that says whose event this is.
    const hit = inside.replace(/<GroupPicker\s[^<]*?label="Groups required to attend"/, '').match(NEVER);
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
  for (const more of moreLists(s)) {
    check(!more.includes('dir-btn-primary'), `${f}: a main button inside the More list.`);
    check(!/=> \{\s*\}/.test(more), `${f}: a row under More that does nothing.`);
  }
  // A drawer's own Save is fine; a second big button straight after the head is not.
  check(!/\n( *)\S?[^\n]*<DirPageHead\b[\s\S]*?\n\1\/>\s*<button[^>]*dir-btn-primary/.test(s) && !/<button[^>]*dir-btn-primary[^>]*>(?:(?!<button|<DirPageHead)[\s\S]){0,200}<DirPageHead/.test(s),
    `${f}: a second main button beside the page head. Pass it as \`main\`, or put it under More.`);
}

// ── 4b. The screens used every day ──
// A fold over filters or views prints what is set, or a director sees half a
// list and does not know why.
for (const f of screens) {
  for (const [, tag] of code(f).matchAll(/<Fold title="(?:Filter|View|Sort)"([^>]*)>/g)) {
    check(/ says=\{/.test(tag), `${f}: a fold over filters says what is set while it is closed (\`says\`).`);
  }
}
const cal = code(`${DIR}/schedule/ScheduleView.tsx`);
check(cal.includes('<Fold title="Filter" says={filterSays}>') && cal.includes('lead={groupFilter}') && /const filterSays = \[\s*\.\.\.SCHED_TYPE_OPTIONS\.filter[^\n]*\n\s*\.\.\.ATTENDANCE_OPTIONS\.filter[^\n]*\n\s*\.\.\.COLLEGE_PRESETS\.filter/.test(cal),
  'ScheduleView.tsx: the group picker is on the page, and the closed Filter names the types, the required or optional pick and the college preset.');
const roster = code(`${DIR}/roster/RosterView.tsx`);
check(/lead=\{students\.length > 0 && \(\s*<LineBox/.test(roster) && roster.includes("says={[VIEW_LABEL[view], sort === 'scoreOrder' && 'Score order']"),
  'RosterView.tsx: search is on the page, and the closed View names the list and the order that are on.');
check(roster.indexOf('<EnsembleFilter') > 0 && roster.indexOf('<EnsembleFilter') < roster.indexOf('<Fold title="View"') && roster.split('<EnsembleFilter').length === 2,
  'RosterView.tsx: the group picker is on the page, above the View fold.');
for (const [f, src, names] of [['ScheduleView', cal, ['List view', 'Month view', 'Quick Add', 'Import a calendar file']], ['RosterView', roster, ['Who’s out', 'Import a roster file', 'Locations', 'Ensembles', 'Repertoire']]]) {
  for (const w of names) check(moreLists(src).join().includes(`<MoreRow label="${w}"`), `${f}.tsx: ${w} is not under More.`);
}
check(moreLists(cal).join().includes('<FilteredCalendarSubscribe') && ['Subscribe', 'Changes only'].every(w => code(`${DIR}/components/FilteredCalendarSubscribe.tsx`).includes(`<MoreRow label="${w}"`)),
  'ScheduleView.tsx: Subscribe and Changes only are under More.');
check(cal.split('<MyCalendarFeedPanel').length === 2, 'ScheduleView.tsx: My calendar opens in one place, the school\'s More list.');
check(roster.includes('<button type="button" className="dir-open-title">{lastFirst(student.name)}</button>'), 'RosterView.tsx: a student row opens from the keyboard (#keyboard-rows).');
check(code(`${DIR}/requests/RequestsView.tsx`).includes("says={`${scope === 'mine' ? 'My groups' : 'Everyone’s'}, ${KIND_LABEL[kind]}`}"),
  'RequestsView.tsx: the closed Filter always says whose requests these are. "My groups" is on from the start.');
const rollList = code(`${DIR}/attendance/AttendanceView.tsx`);
check(rollList.includes('{periods.length === 0 && !eventsLoading && anyGroup}') && /\{\(periods\.length > 0 \|\| eventsLoading\) && <div className="dir-more-field">/.test(rollList),
  'AttendanceView.tsx: on a day with nothing scheduled, "any ensemble" is on the page and not under More.');
const rollTab = code(`${DIR}/attendance/AttendanceTab.tsx`);
check(rollList.includes('const trackerRow = onTracker && <MoreRow label="Tracker"') && moreLists(rollList).filter(m => m.includes('{trackerRow}')).length === 2
  && rollTab.includes("onTracker={() => setMode('tracker')}") && rollTab.includes('<DirBack to="Take Roll" title="Tracker" onBack={() => setMode(\'roll\')} />'),
  'Take Roll: the Tracker is under More, with no ensembles too, and has a way back.');
check(moreLists(rollList).join().includes('<MoreRow label="List"') && rollList.includes('<DirBack to="One day" title="List"'), 'AttendanceView.tsx: the List is under More and has a way back.');
check(/heading\.current\?\.focus\(/.test(head) && head.includes('onClick={() => { backToHead(); onBack(); }}') && /if \(cameBackNow\(\)\) box\.current\?\.querySelector\('summary'\)\?\.focus\(/.test(head),
  'DirPageHead.tsx: a view that takes the page\'s place moves the keyboard to its title, and back to More.');

// ── 4c. The event form, the Gradebook, a form's answers and the day changes ──
const form = code(`${DIR}/schedule/EventForm.tsx`);
const formFolds = [...form.matchAll(/<(?:School)?Fold title=(?:"([^"]+)"|\{[^}]*'(Program)'\}) says=\{says\.(\w+)\}( (?:open|startOpen)[^\n]*)?>\n/g)];
check(formFolds.map(m => m[1] ?? m[2]).join() === 'Repeats,Individual performers,Audience and credit,Concert day,Program,Status and change note,Notes'
  && form.split(/<(?:School)?Fold\b/).length === 8,
  'EventForm.tsx: seven folds in the form\'s own order, each saying what is set inside it while it is closed.');
check(form.split(/<Fold\b/).length === 2 && /\{!__ORG_PERSONNEL__ && [^\n]*&& \(\n *<Fold title="Audience and credit"/.test(form),
  'EventForm.tsx: a field a personnel build has too goes in a SchoolFold. A plain Fold would fold it away at AISO.');
// Every field a fold can set is named in that fold's closed line, or the line is
// silent about something that is set.
const saysText = form.match(/\n  const says = \{\n([^]*?)\n  \};/)?.[1] ?? '';
const saysOf = Object.fromEntries(saysText.split(/\n(?=    \w+: )/).map(p => [p.trim().match(/^\w+/)[0], p]));
const FOLLOWS = { changeNoteEs: 'changeNote', pieceMovements: 'pieceIds', programChartId: 'seatingChartIds' }; // set only beside the other
for (const [, , attrs, body] of form.matchAll(/<(School)?Fold\b([^\n]*)\n([\s\S]*?)<\/\1Fold>/g)) {
  const key = attrs.match(/says=\{says\.(\w+)\}/)?.[1];
  const set = [...body.matchAll(/\bset\('(\w+)'|toggleStudentId\('(\w+)'|\{ ?\.\.\.f, (\w+):|\.\.\.f,\s*(\w+):/g)].map(m => m[1] ?? m[2] ?? m[3] ?? m[4]);
  if (key === 'day') set.push('partBooks');
  if (key === 'program') set.push('seatingChartIds');
  for (const field of new Set(set)) {
    const named = field === 'attendanceExcusedGrades' ? 'seniorsExcused(form)' : `form.${FOLLOWS[field] ?? field}`;
    check(saysOf[key]?.includes(named), `EventForm.tsx: ${field} is set inside a fold whose closed line (says.${key}) does not name it.`);
  }
}
check(/onChange=\{e => setRepeatUntil\(/.test(form) && ['repeatDays', 'repeatUntil'].every(w => saysOf.repeats?.includes(w)), 'EventForm.tsx: Repeats has its end date, and its closed line says it.');
check(saysOf.status?.includes("form.status === 'Scheduled' ? '' : form.status") && saysOf.status.includes("event?.changeFrom ? 'Changed' : 'Scheduled'"),
  'EventForm.tsx: the closed Status line says Scheduled only when that is all there is to say.');
const opens = Object.fromEntries(formFolds.map(m => [m[3], m[4] ?? '']));
check(opens.repeats?.includes('repeatDays.length > 0 && repeatDates.length === 0'), 'EventForm.tsx: Repeats opens while days are picked with no end date, which would save one event only.');
check(opens.audience?.includes('!!form.checkin?.enabled'), 'EventForm.tsx: Audience and credit is open when the check-in is on.');
check(opens.day?.includes('startOpen') && opens.program?.includes("open={form.type === 'Concert' || masterClassEvent}") && opens.performers?.includes('open={masterClassEvent}'),
  'EventForm.tsx: Concert day and Program are open on a concert, and performers and pieces on a master class.');
check(opens.status?.includes("open={form.status !== 'Scheduled' || !!form.changeNote || !!event?.changeFrom || asksAboutPost}"),
  'EventForm.tsx: Status opens itself on a cancelled or changed event, and when it has a question about the urgent post.');
check(/export function SchoolFold[^]*return __ORG_PERSONNEL__ \? <>\{props\.children\}<\/> : <Fold \{\.\.\.props\} \/>;/.test(fold),
  'Fold.tsx: on a personnel build SchoolFold is its children and nothing else.');
// What may not be folded is outside every fold: the fields a save can refuse, and its error.
const loose = form.replace(/<(School)?Fold\b[\s\S]*?<\/\1Fold>/g, '');
for (const w of ['>Title</label>', '>Date *</label>', '>Start</label>', '>End</label>', '>Location</label>', '>Venue address</label>', 'Ensembles and classes this is for', 'dir-conflict-banner', 'dir-expected-count', 'setConfirmDelete(true)', '{saveError &&']) {
  check(loose.includes(w), `EventForm.tsx: ${w} is inside a fold. It has to stay in sight.`);
}
const book = code(`${DIR}/grades/GradebookView.tsx`);
check(/main=\{spec\.layout\s*\? \{ label: 'Copy the email'[^\n]*\n\s*: \{ label: 'Copy the table'/.test(book) && !/className="gb-(?:steps|explain)"/.test(book.replace(/<Fold title="How this works"[\s\S]*?<\/Fold>/, '')),
  'GradebookView.tsx: Copy is the one main button, and the steps are inside "How this works".');
for (const w of ['label="Fill empty boxes with 100" Icon={ListChecks} disabled={loading} onClick={() => void fillEmpty()}', "setAdding(adding === 'grade' ?", "setAdding(adding === 'penalty' ?"]) {
  check(moreLists(book).join().includes(w), `GradebookView.tsx: ${w} is not under More.`);
}
check(book.includes('{copied === spec.id && <p className="gb-copied" role="status">'), 'GradebookView.tsx: Copy says that it copied.');
check(/@media print \{ \.dir-page-head, \.dir-gradebook > \.dir-fold, \.gb-copied \{ display: none !important; \} \}/.test(css), 'quiet.css: a printed page has no page head, and a printed Gradebook is its table.');
check(css.includes('.dir-drawer-body > .dir-btn { flex: none; }'), 'quiet.css: Delete fills a tall screen when the form is shorter than it.');
const answers = code(`${DIR}/signups/SignupsView.tsx`);
const rows = moreLists(answers).join();
for (const w of ['Edit form', "'Reopen' : 'Close now'", 'Email everyone', 'Copy names', 'label="CSV"', 'Emergency contacts', 'Download all signed forms', 'Print / save PDF']) {
  check(rows.includes(w), `SignupsView.tsx: ${w} is not under More on a form's page.`);
}
check(answers.includes('{!__ORG_PERSONNEL__ && oneMoreDay}') && answers.includes('const oneMoreDay = form.deadline && form.deadline <= today && !form.closed && ('), 'SignupsView.tsx: "Give one more day" is on the page when a form is due, not under More.');
const day = code(`${DIR}/schedule/ScheduleSwapView.tsx`);
check(/<Fold title="Quick options" says=\{quickOptions\.map\([\s\S]{0,300}?open=\{\(closing \|\| !!closureHint \|\| dayEvents\.some\(isChanged\) \|\| dayLessons\.some\(l => l\.changeFrom\)\) && date\}/.test(day),
  'ScheduleSwapView.tsx: the quick options are open when a day is being closed, the calendar says it is closed, or it already has changes.');
for (const w of ['label="Month"', 'label="List"', 'label="Move a Student"']) check(moreLists(day).join().includes(w), `ScheduleSwapView.tsx: ${w} is not under More.`);
check(day.includes('<DirBack to="One day" title={view === \'month\' ? \'Month\' : \'List\'}'), 'ScheduleSwapView.tsx: the month and the list have a way back to the day.');
check(day.includes("useState<'day' | 'list' | 'month'>('day')"), 'ScheduleSwapView.tsx: Change a Day opens on a day.');
check(day.split('onPick={pickDay}').length === 3 && /const pickDay = [^\n]*backToHead\(\);/.test(day), 'ScheduleSwapView.tsx: picking a day in the month or the list keeps the keyboard\'s place.');
check(moreLists(code(`${DIR}/schedule-changes/ScheduleChangeView.tsx`)).join().includes('label="Change a Day"'), 'ScheduleChangeView.tsx: Change a Day is not under More.');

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
check(code(`${DIR}/quiet/DirMenu.tsx`).includes("page({ id: 'setup',"), 'DirMenu.tsx: Setup and tools has no row in the menu.');
check(/getDocsFromServer\(query\(collection\(db, 'events'\), limit\(1\)\)\);\s*if \(!any\.empty\) throw/.test(read(`${DIR}/seedCalendar.ts`)),
  'seedCalendar.ts: the whole-season step replaces events, so it asks the server first and stops if the calendar has any.');
check(/await seedExtraSchedule\(\)/.test(setup) && /warn="Write every choir rehearsal/.test(setup) && setup.includes("if (warn && !(await ask(warn, 'Write again'))) return;"),
  'SetupView.tsx: choir and class sessions write over what is there, so the step says so and asks before it runs.');
check(/@media \(min-width: 1024px\) \{[\s\S]*?\.dir-app > \.dir-classroom-tabs \{ grid-row: 2 \/ 4; grid-column: 1;/.test(css),
  'quiet.css: a small shell\'s tabs need their own grid row at 1024px and up, or they push the header down.');

// ── 5b. The public side: Home, a student's page and the menu ──
const PUB = 'src/public';
const pubFold = code(`${PUB}/components/PubFold.tsx`);
const pubCss = read(`${PUB}/quietPublic.css`).replace(/\/\*[\s\S]*?\*\//g, '');
check(/<details key=\{here\} ref=\{ref\} id=\{id\} className="pub-fold"/.test(pubFold) && !/\.open = false|<details[\s\S]*\sopen(=|\s*>)[\s\S]*<summary/.test(pubFold) && pubFold.includes('<div className="pub-fold-body">{children}</div>'),
  'PubFold.tsx: the browser\'s own <details>, a new one for each student, its children always mounted, and only a person closes it.');
check(pubFold.includes("['pointerdown', 'wheel', 'keydown']"), 'PubFold.tsx: holding the place stops as soon as the person moves.');
check(/if \(hash !== `#\$\{id\}` \|\| !fold \|\| \(goingBack && left\.has\(here\)\)\) return;\s*fold\.open = true;\s*fold\.scrollIntoView\(\);/.test(pubFold),
  'PubFold.tsx: a link to `#id` opens the fold and goes to it, and Back leaves it as the person did. Next due, Ask and the check-in page link to things inside one.');
check(!/transition|animation|@keyframes|view-transition/.test(pubCss), 'quietPublic.css: no motion. A fold opens at once.');
check(/\.pub-fold-head \{[^}]*display: list-item;[^}]*list-style: disclosure-closed inside;[^}]*min-height: 44px;/.test(pubCss),
  'quietPublic.css: the fold\'s arrow is the browser\'s own, on the left, and the row is 44px tall.');

const PUB_NEVER = /<(CheckinStrip|SignupAlert|PubAnnouncements|StatusStrips|AlertGroupSections|ConcertDayBanner|FamilyAlertsButton|HomeNow|NowNext|NextDue)\b|pub-alert-banner|sched\.notYou|role="alert"|pub-next-concert/;
const pubScreens = readdirSync(join(ROOT, PUB), { recursive: true })
  .map(String).filter(f => f.endsWith('.tsx') && !f.endsWith('PubFold.tsx')).map(f => `${PUB}/${f}`);
/** Each fold on a page: its id, its opening tag and what is inside it. */
const pubFolds = s => [...s.matchAll(/\n( *)(?:\{[^\n]*)?<PubFold\b([\s\S]*?)<\/PubFold>/g)].map(m => m[2]);
const ids = {};
for (const f of pubScreens) {
  const s = code(f);
  const folds = pubFolds(s);
  check(s.split('<PubFold').length - 1 === folds.length, `${f}: a <PubFold> this check cannot read.`);
  for (const inside of folds) {
    // `{comingUp}` in a fold is the whole of `const comingUp = ...` above it.
    const parts = [...inside.matchAll(/\{(\w+)\}/g)].map(m => s.match(new RegExp(`\\n  const ${m[1]}(?::[^=]*)? = [\\s\\S]*?;\\n\\s*\\n`))?.[0] ?? '');
    const hit = [inside, ...parts].join('\n').match(PUB_NEVER);
    check(!hit, `${f}: ${hit?.[0]} is inside a fold. It has to stay in sight.`);
    check(/^\s*id=("[^"]+"|\{\w+\})/.test(inside) && /\ssays=\{/.test(inside), `${f}: a fold needs an id and \`says\`, the first thing inside it.`);
    (ids[f] ??= []).push(inside.match(/id=(?:"([^"]+)"|\{(\w+)\})/)?.slice(1).find(Boolean));
  }
}
const home = code(`${PUB}/PublicHome.tsx`);
const mine = code(`${PUB}/PublicSchedule.tsx`);
check(ids[`${PUB}/PublicHome.tsx`]?.join() === 'coming-up,groups,more', 'PublicHome.tsx: three folds, in this order: Coming up, Ensembles and classes, More.');
check(ids[`${PUB}/PublicSchedule.tsx`]?.join() === 'lessons,ASSIGNMENTS_ANCHOR,parts,coming-up,concerts,more',
  'PublicSchedule.tsx: the folds are Lessons, Assignments, Practice and parts, Coming up, Concert count, More.');
// What each page moved into a fold is still drawn there, once.
for (const [f, s, parts] of [
  ['PublicHome.tsx', home, ['{todayList}', '{comingUp}', '{groupLinks}', '{quickLinks}', 'to="/ensembles"', 'to="/classes"', 'to="/college"']],
  ['PublicSchedule.tsx', mine, ['<LessonTimes lessons={lessonsUpcoming}', '<AssignmentCard', '<PracticeCard', '{myParts.map(', "'calendar' : 'list'", '<PubSelect', '<StudentMonth', '<ConcertTally', '<PlannedAbsenceButton', '<SubscribeButton']],
]) for (const p of parts) check(pubFolds(s).filter(x => x.includes(p)).length === 1, `${f}: ${p} should be inside exactly one fold.`);
const order = (s, ...parts) => { const at = parts.map(p => s.lastIndexOf(p)); return at.every((x, i) => x > (i ? at[i - 1] : 0)); };
check(order(home, '<PubAnnouncements', '<AskField', '<SignupAlert', '<div className="pub-alert-banner">', '<HomeNow', '<FamilyAlertsButton', 'nextConcert ? `/event/', '<PubFold') && home.indexOf('<PubFold') > home.lastIndexOf('nextConcert ? `/event/'),
  'PublicHome.tsx: announcements, Ask, forms owed, today\'s changes in red, the Now card, phone alerts, the next concert, then the folds.');
check(order(mine, 'sched.notYou', '<PubAnnouncements', '<CheckinStrip', '<SignupAlert', '<NowNext', '<NextDue', '{todayItems.map(', "title: t('sched.changes')", '{myTimes.map(', '<PubFold id="more"') && mine.indexOf('<PubFold') > mine.lastIndexOf('{myTimes.map('),
  'PublicSchedule.tsx: the name and "Not you?", announcements, check-in, forms owed, now and next, today, changes ahead, booked times, then the folds.');
// Straight after the block before it: no condition of its own.
check(/\n {10}\)\}\s*(\{\}\s*)?<Link\s+to=\{nextConcert \?/.test(home), 'PublicHome.tsx: the next concert is always drawn, whoever is saved.');
check(/known \? 'home\.noConcert' : 'home\.notLoaded'/.test(home) && home.includes('every(s => blanks[s.id]) && (savedStudents.length === 0 || known || todayEvents.length > 0);')
  && home.includes('{todayOpen && todayList}') && home.includes('{!todayOpen && <><h2'),
  'PublicHome.tsx: "None posted yet" is said only from a list the server confirmed, and today\'s list is drawn once: in the open when no card has anything to say, else in the fold.');
check(/known \? undefined : t\('home\.notLoaded'\)/.test(mine) && mine.split('notHere ??').length === 4, 'PublicSchedule.tsx: "nothing" is said only from a list the server confirmed.');
const lists = code(`${PUB}/hooks/usePublicEvents.ts`);
check(lists.includes('known: prev.known || !snap.empty || !snap.metadata.fromCache') && lists.includes('known: daysKnown && concertsKnown'), 'usePublicEvents.ts: an empty answer from this device alone is not known.');
check(mine.includes('preview={changes.length}'), 'PublicSchedule.tsx: every change ahead is in sight, none behind "Show all".');
// Home may not read the whole roster for one student's card (spec 3.6).
const homeNow = code(`${PUB}/components/HomeNow.tsx`);
for (const [f, s] of [['PublicHome.tsx', home], ['HomeNow.tsx', homeNow]]) {
  check(!/useStudentsPublic|usePublicOverrides|useStudents\b|useLessons\b/.test(s), `${f}: a Home visit reads one student's record and their own pull-outs, never the whole roster.`);
}
check(homeNow.includes('loading || (known && (recordLoading') && homeNow.includes('!waiting && (!known ||'), 'HomeNow.tsx: with no calendar the card says so, and waits for nothing.');
check(homeNow.includes('useOneStudent(') && /studentDay\(saved\.id, \{ from: today, now \}, \{ students: student \? \[student\] : \[\], events, overrides, ensembles, forms, bookings, lessons \}\)/.test(homeNow),
  'HomeNow.tsx: the answer comes from studentDay(), given everything the student\'s own page gives it.');
const one = code(`${PUB}/hooks/usePublicRoster.ts`).split('export function useOneStudent')[1]?.split('\n}')[0] ?? '';
check(one.includes("doc(db, 'studentsPublic', id)") && one.includes("query(collection(db, 'rosterOverridesPublic'), where('studentId', '==', id))") && one.split('onSnapshot(').length === 3,
  'usePublicRoster.ts: useOneStudent() reads one record and one student\'s pull-outs, nothing wider.');
check(/__ORG_PERSONNEL__ \? \(\s*<>\s*\{todayList\}(?:(?!\{quickLinks\})[\s\S])*?<\/Link>\s*\{comingUp\}\s*\{groupLinks\}\s*<\/>\s*\) : \(/.test(home) && home.includes('{!__ORG_PERSONNEL__ && (orderedEnsembles.length > 0 ||'),
  'PublicHome.tsx: a personnel build keeps its own order, with nothing folded and no tiles that repeat the tab bar.');
// Everything that links to a part of a student's page links to a fold that is there.
const anchors = [...code('src/shared/ask/answer.ts').match(/student: \([^\n]*/)[0].matchAll(/'([\w-]+)'/g)].map(m => m[1]);
check(anchors.length === 3 && anchors.every(a => ids[`${PUB}/PublicSchedule.tsx`].includes(a)), `answer.ts: Ask links to a fold the student's page does not have (${anchors.join(', ')}).`);
check(code(`${PUB}/PublicCheckin.tsx`).includes('/student/${student.id}#concerts') && code(`${PUB}/components/NextDue.tsx`).includes('hash: ASSIGNMENTS_ANCHOR'),
  'The check-in page and Next due link to the fold, so what they name is open when the page is.');

// ── 6. The school's alone ──
const vite = read('vite.config.ts');
check(/ORG\.features\.personnel \? \[[^\]]*quietPages\(\)/.test(vite) && vite.includes("/\\/src\\/(director\\/quiet\\/quiet|public\\/quietPublic)\\.css$/.test(id) ? '' : null"),
  'vite.config.ts: a personnel build reads quiet.css and quietPublic.css as empty files.');

if (failures.length) {
  console.error(`quiet-pages self-check FAILED:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('quiet-pages self-check passed');
