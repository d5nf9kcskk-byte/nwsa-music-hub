#!/usr/bin/env node
/**
 * Pins that the public nav says the same thing at every width (#one-nav).
 *
 * src/public/PublicLayout.tsx writes the nav out TWICE — the phone drawer
 * (<nav className="pub-menu-panel">) and the desktop rail (<aside
 * className="pub-sidebar">, which pubShell.css hides below 1024px). They are
 * two hand-written JSX trees over the same arrays, and on 2026-09-17 they were
 * found to have drifted seven ways. The one that mattered: t('nav.college')
 * existed in the RAIL alone, so the word "College" was invisible on every
 * phone in the school. Nothing threw, no test failed, nobody noticed for
 * weeks — because everybody who looked was on a laptop.
 *
 * This has no runtime handle. You cannot ask a running app "is there a group
 * you only render above 1024px" — at any given moment the browser is one width
 * and renders one tree. So it is checked as source text, the same reason and
 * the same way scripts/grade-video.selfcheck.mjs reads its JSX.
 *
 * THE RULE: the two trees must name the SAME destinations. Every translation
 * key one of them renders, the other renders too. There is deliberately NO
 * exemption list — the sets are exactly equal today, and an exemption list is
 * how a check like this rots into a formality. If a genuine one-sided row ever
 * has to exist, that is a decision worth writing down here in prose, with the
 * reason, rather than a name quietly added to an array.
 *
 * Lives in scripts/ rather than beside the module: it reads a file, and
 * tsconfig.app.json carries no node types, so a `node:fs` import under src/
 * fails `tsc -b` and takes the build with it.
 */
import { readFileSync } from 'node:fs';

const FILE = new URL('../src/public/PublicLayout.tsx', import.meta.url);

function assert(cond, msg) {
  if (!cond) {
    console.error(`one-nav self-check FAILED: ${msg}`);
    process.exit(1);
  }
}

const src = readFileSync(FILE, 'utf8');

// aria-label={t('nav.menu')} labels the PANEL, not a destination, and the
// drawer's close button legitimately has no rail counterpart. Strip them, or
// chrome shows up as drift.
const code = src.replace(/aria-label=\{[^}]*\}/g, '');

function region(open, close, what) {
  const a = code.indexOf(open);
  assert(a !== -1, `could not find the ${what} (looked for \`${open}\`) — did it get renamed?`);
  const b = code.indexOf(close, a);
  assert(b !== -1, `the ${what} never closes with \`${close}\``);
  return code.slice(a, b);
}

const drawer = region('<nav className="pub-menu-panel"', '</nav>', 'phone drawer');
const rail = region('<aside className="pub-sidebar', '</aside>', 'desktop rail');

// Both trees render every label through t('…'); NAV_TOP and RESOURCES carry
// their keys as strings and the renderer calls t(label), so a mapped list
// contributes its keys through that call site either way.
const keysIn = s => new Set([...s.matchAll(/\bt\(\s*'([^']+)'\s*\)/g)].map(m => m[1]));

const inDrawer = keysIn(drawer);
const inRail = keysIn(rail);

assert(inDrawer.size > 5, `only found ${inDrawer.size} labels in the phone drawer — the region match is probably wrong`);

const drawerOnly = [...inDrawer].filter(k => !inRail.has(k)).sort();
const railOnly = [...inRail].filter(k => !inDrawer.has(k)).sort();

assert(
  drawerOnly.length === 0,
  `these are in the PHONE drawer and not the desktop rail: ${drawerOnly.join(', ')}\n`
  + '  A student on a laptop cannot see them. Add them to the rail, or explain the\n'
  + '  exception in this file\'s header comment.',
);
assert(
  railOnly.length === 0,
  `these are in the DESKTOP rail and not the phone drawer: ${railOnly.join(', ')}\n`
  + '  A student on a phone cannot see them — this is the exact shape of the\n'
  + '  College bug. Add them to the drawer, or explain the exception in this\n'
  + '  file\'s header comment.',
);

// The mapped lists are the reason the sets stay equal without anybody minding
// them. If the rail goes back to typing the top destinations out by hand, the
// keys above still match but the ORDER and the LABELS can drift again, which
// is how /concerts came to read "Concert Season" on a phone and "Concerts" on
// a laptop. One map per surface, no more.
const railMapsNavTop = /NAV_TOP\.map\(/.test(rail);
assert(railMapsNavTop, 'the desktop rail must map NAV_TOP, not hand-write the top destinations');
assert(/NAV_TOP\.map\(/.test(drawer), 'the phone drawer must map NAV_TOP, not hand-write the top destinations');

// Each group (Ensembles, Classes, College, Resources, Help) is drawn by the one
// NavGroup, so a group cannot open, or say what is inside it, on one menu only.
const uses = s => [...s.matchAll(/<NavGroup \{\.\.\.group\('(drawer|rail)', '(\w+)'\)\}([^>]*)>/g)].map(m => [m[1], `${m[2]}${m[3]}`]);
for (const [what, tree] of [['drawer', drawer], ['rail', rail]]) {
  assert(uses(tree).every(([menu]) => menu === what) && uses(tree).length === 5, `the ${what} should draw five groups, each with group('${what}', ...)`);
  assert(!/pub-(menu|side)-expand/.test(tree), `the ${what} writes a group's heading itself. It belongs in NavGroup.`);
}
assert(
  uses(drawer).map(u => u[1]).join() === uses(rail).map(u => u[1]).join() && uses(rail).some(u => u[1].includes("resources") && u[1].includes('says={inResources}')),
  'the two public menus draw their groups differently, or Resources no longer says what is inside it',
);

// ── The director shell ────────────────────────────────────────────────────
//
// Same disease, same file shape: DirectorApp.tsx wrote its Ensembles /
// Classes / College accordions out TWICE, ~300 lines apart, once for the rail
// and once for the drawer. They had drifted two ways before anyone looked —
// the drawer's "All Classes" row wore the GraduationCap (College's icon) and
// only the rail lit its Ensembles heading on the All-Ensembles tab. Nobody
// could see it, because only one of the two is on screen at any width.
//
// Both surfaces now render src/director/DirNavGroup.tsx over ONE spec. These
// three class names belong to a group ROW, so their presence back in
// DirectorApp.tsx means somebody started hand-writing a tree again.
//
// `dir-rail-head` and `dir-rail-expand` are deliberately NOT on this list: the
// Library accordion legitimately uses them and is rail-only on purpose (the
// phone keeps Library expanded — "no accordion tax once the menu is open").
const shell = readFileSync(new URL('../src/director/DirectorApp.tsx', import.meta.url), 'utf8');
for (const c of ['dir-rail-dot', 'dir-menu-dot', 'dir-menu-subitem']) {
  assert(
    !shell.includes(c),
    `DirectorApp.tsx writes "${c}" — a nav group row belongs in DirNavGroup.tsx,\n`
    + '  or the rail and the drawer start drifting again.',
  );
}

// ONE renderer inside the component: the heading, the group's own hub row, and
// the per-ensemble row. A rail-only or drawer-only special case cannot be
// added without a fourth <button>, so it cannot be added without turning this
// red. Per-surface differences belong in the RAIL / DRAWER skins.
const groupSrc = readFileSync(new URL('../src/director/DirNavGroup.tsx', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  // Line comments too, or a comment NAMING a class trips the scan below.
  .replace(/\/\/[^\n]*/g, '');
const buttons = (groupSrc.match(/<button\b/g) ?? []).length;
assert(
  buttons === 3,
  `DirNavGroup.tsx renders ${buttons} <button> elements, expected 3 (heading, "All …" row, ensemble row).\n`
  + '  A fourth usually means a per-surface special case that belongs in a skin.',
);

// And the markup below the skins must not name a surface class DIRECTLY.
// Found by deliberately breaking it: hardcoding `className="dir-menu-dot"` on
// the ensemble row passes every check above, renders correctly in the drawer,
// and silently gives the RAIL the drawer's dot — invisible to whoever is
// looking, which is this whole bug's signature. Strip the two skin literals,
// and no surface class may remain.
const belowSkins = groupSrc
  .replace(/const RAIL: Skin = \{[\s\S]*?\};/, '')
  .replace(/const DRAWER: Skin = \{[\s\S]*?\};/, '');
// Backticks count: className={`dir-menu-dot`} is the same mistake wearing a
// different quote, and matching only ' and " would wave it straight through.
const hardcoded = belowSkins.match(/['"`]dir-(?:rail|menu)-[\w -]*['"`]/g) ?? [];
assert(
  hardcoded.length === 0,
  `DirNavGroup.tsx hardcodes ${hardcoded.join(', ')} outside the RAIL/DRAWER skins.\n`
  + '  A class named in the markup is the same class on both surfaces, so one of\n'
  + '  them silently gets the other\'s styling. Put it in the two skins instead.',
);

// The school's whole menu is ONE component, src/director/quiet/DirMenu.tsx
// (#quiet-pages): seven rows, then People, Library, Groups and Setup as folds.
// The rail and the phone menu each draw it once, so a row cannot be in one and
// not in the other. What is left to pin is that nobody writes a row beside it,
// that every page is still in it, and what may never be folded away.
const menu = readFileSync(new URL('../src/director/quiet/DirMenu.tsx', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
const menuUses = [...shell.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/<DirMenu\b[\s\S]*?\/>\}?\n/g)].map(m => m[0]);
assert(
  menuUses.length === 2 && menuUses.every(u => u.includes('{...menu}')) && menuUses.filter(u => /\brail\b/.test(u)).length === 1,
  'the rail and the phone menu must each draw <DirMenu {...menu}> once, from the same list (DirectorApp.tsx)',
);
// Drawn, not only written down somewhere: each line below is in the menu once.
// A row added, moved or put behind a condition changes this list on purpose.
const DRAWN = [
  '{top.map(i => page(i))}',
  '{folds.map(f => fold(f.head, f.items.map(i => i.id), f.items.map(i => page(i, hint(i.id)))))}',
  "{fold('Groups', ['ensembles', 'classes', 'college', 'ensembleHub'], groups.map(g => (",
  '<DirNavGroup key={g.key} group={g} rail={rail} tab={tab} activeEnsembleId={ensembleId} go={go} />',
  "{fold('Setup', ['setup', 'directors'], <>",
  "{page({ id: 'setup', label: 'Setup and tools', Icon: Wrench }, hint('setup'))}",
  "{owner && page({ id: 'directors', label: 'Directors', Icon: ShieldCheck }, hint('directors'))}",
  "{row('QR Kit', QrCode, onQr)}",
  "{row('Start guide (all audiences)', HelpCircle, () => visit('/start?staff=1'))}",
  '<a className={cls} href={DIRECTOR_FEEDBACK_FORM_URL} target="_blank" rel="noreferrer" onClick={onLeave}>',
  '<MessageSquarePlus size={size} /> Suggest a change',
  '<InstallAppButton rail={rail} />',
  '<AppVersionRow rail={rail} />',
  "{owner && row('Chaperone view', Bus, onChaperone)}",
  '{owner && <Hub2PreviewToggle rail={rail} />}',
  "{row('View public site', ExternalLink, () => visit('/'))}",
  '<PushAlertsButton rail={rail} onOpen={onAlerts} />',
];
const drawn = menu.slice(menu.lastIndexOf('return (')).split('\n').map(l => l.trim())
  .filter(l => l && !/^(return \(|\);|<>|<\/>|<\/a>|\}|<\/>\)\}|\)\)\)\})$/.test(l));
assert(
  drawn.join('\n') === DRAWN.join('\n'),
  'DirMenu.tsx no longer draws exactly the rows listed here. If you meant it, change the list in this file too. First difference:\n    '
    + (drawn.find((l, i) => l !== DRAWN[i]) ?? `missing ${DRAWN[drawn.length]}`),
);
// Its lists: Who's Out is the school's row under People and AISO's own on top.
const WHOS = `[{ id: 'whosOut' as const, label: "Who's Out", Icon: UserX }]`;
for (const [line, why] of [
  [`...(__ORG_PERSONNEL__ ? ${WHOS} : []),`, "Who's Out on top is AISO's alone; the school keeps seven rows"],
  [`...(__ORG_PERSONNEL__ ? [] : ${WHOS}),`, "Who's Out is the school's first row under People"],
  ['    : navGroups(showMyLessons);', 'My Lessons is added for a director who also teaches'],
  ["items.splice(lessonsIdx + 1, 0, { id: 'myLessons', label: 'My Lessons', Icon: GraduationCap });", 'My Lessons sits under All Lessons'],
  ['top: NAV_TOP, folds: shellNavGroups, groups: groupAccordions, tab,', 'the menu is given the whole of each list'],
]) assert(shell.split(line).length === 2, `DirectorApp.tsx: expected this once, ${line.trim()} (${why})`);
assert(
  /const rows = \(\s*<>\s*<button\s+className=\{`\$\{skin\.item\} \$\{tab === all\.tab/.test(groupSrc)
    && groupSrc.includes("<Fold title={label} current={headActive} startOpen={group.key === 'ensembles'} open={headActive && `${tab}|${activeEnsembleId ?? ''}`}>{rows}</Fold>"),
  'DirNavGroup.tsx: a group opens with its "All ..." row, and its fold opens for the page you are on',
);
const quietCss = readFileSync(new URL('../src/director/quiet/quiet.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
assert(
  [...quietCss.matchAll(/([^{}]*\.dir-nav-badge[^{}]*)\{[^}]*(?:display: none|visibility|opacity)/g)].map(m => m[1].trim()).join() === '.dir-fold[open] > .dir-fold-head > .dir-nav-badge',
  'quiet.css: a fold hides its count only while it is open',
);
for (const label of ['View public site', 'Start guide', 'Suggest a change', 'Setup and tools</', 'Chaperone view', 'PushAlertsButton']) {
  assert(!shell.includes(label), `DirectorApp.tsx writes "${label}" itself. A menu row belongs in DirMenu.tsx, where both menus get it.`);
  assert(menu.includes(label.replace('</', '')), `"${label.replace('</', '')}" is in neither menu any more (DirMenu.tsx).`);
}
// Every page the school can open has a row. Two are reached another way: a
// group's own page (its row is the group) and My Lessons (only for a director
// who also teaches, added by navGroups).
const listOf = (from, to) => {
  const a = shell.indexOf(from);
  assert(a !== -1, `could not find \`${from}\` in DirectorApp.tsx`);
  return shell.slice(a, shell.indexOf(to, a));
};
const topRows = [...listOf('const NAV_TOP: NavItem[] = [', '\n];').matchAll(/^ {2}\{ id: '(\w+)'/gm)].map(m => m[1]);
assert(
  topRows.join() === 'today,roll,requests,schedule,scheduleChanges,scheduleSwap,rotations',
  `the menu opens with seven rows, in this order: Today, Take Roll, Requests, Calendar, Move a Student, Change a Day, Rotations. Found: ${topRows.join(', ')}`,
);
const inMenu = new Set([
  ...topRows,
  ...[...listOf('const NAV_GROUPS:', '\n];').matchAll(/\bid: '(\w+)'/g)].map(m => m[1]),
  ...[...listOf('const groupAccordions:', '\n  ];').matchAll(/all: \{ tab: '(\w+)'/g)].map(m => m[1]),
  ...[...menu.matchAll(/page\(\{ id: '(\w+)'/g)].map(m => m[1]),
  'ensembleHub', 'myLessons',
]);
assert(shell.includes("{ id: 'myLessons', label: 'My Lessons'"), 'My Lessons has no row for a director who also teaches');
const pages = [...listOf('const VALID_TABS: readonly DirTab[] = __ORG_PERSONNEL__ ? ADULT_TABS : [', '];').matchAll(/'(\w+)'/g)].map(m => m[1]);
const lost = pages.filter(p => !inMenu.has(p));
assert(pages.length > 25 && lost.length === 0, `no menu row opens: ${lost.join(', ')} (of ${pages.length} pages)`);
// The four folds. Each one adds up the counts inside it and opens for the page
// you are on; Phone alerts is outside them, since it also turns alerts off.
assert(
  /current=\{holds\.includes\(tab\)\} open=\{holds\.includes\(tab\) && here\} badge=\{badge\(holds\.reduce\(\(n, id\) => n \+ count\(id\), 0\)\)\}/.test(menu),
  'a menu fold opens for the page you are on, and shows the sum of the counts inside it while it is closed',
);
assert(
  /<\/>\)\}\s*\{row\('View public site'/.test(menu),
  'View public site and Phone alerts come after the folds, never inside one',
);

// One orchestra (personnel orgs): no Ensembles list of one, but the screen
// keeps a plain row in Library on both surfaces (the one shellNavGroups list
// they both map), so a second orchestra can still be added. Folds away in the
// school build.
assert(
  /const oneOrchestra = __ORG_PERSONNEL__ && highSchoolEnsembles\(ensembles\)\.length <= 1;/.test(shell)
    && /groupAccordions: DirNavGroupSpec\[\] = __ORG_PERSONNEL__ && \(scopedTabs\(me\) \|\| oneOrchestra\) \? \[\] :/.test(shell)
    && /oneOrchestra && g\.head === 'Library' \? \[\{ id: 'ensembles' as const, label: 'Ensembles'/.test(shell),
  'with one orchestra, the Ensembles accordion must fold to a plain Library row (DirectorApp.tsx oneOrchestra)',
);
// The public site asks the same on both of its navs: the drawer's heading and
// its list, and the rail's heading. Each condition folds to the school's own.
assert(
  (src.match(/\{__ORG_PERSONNEL__ && navPerforming\.length <= 1 \? null : /g) || []).length === 1
    && /\{navPerforming\.length > \(__ORG_PERSONNEL__ \? 1 : 0\) && \(/.test(src),
  'with one orchestra, the public drawer and rail must both drop the Ensembles list (PublicLayout.tsx)',
);

console.log(
  `one-nav self-check OK — public nav: ${inDrawer.size} labels identical in both navs;`
  + ` director nav: one menu, ${pages.length} pages, all reachable`,
);
