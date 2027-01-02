#!/usr/bin/env node
/**
 * Pins what an adult orchestra does NOT get (#adult-cleanup).
 *
 * A personnel org (`features.personnel`) has no students, guardians, classes,
 * lessons, grades or juries, so a screen built on one of those opens empty
 * there. Three lists keep those screens out of its app:
 *
 *   ADULT_TABS in DirectorApp.tsx    the staff screens it KEEPS. An allow-list,
 *                                    and also its VALID_TABS, so a saved link to
 *                                    anything else opens Today.
 *   the trim list in PublicLayout    the public menu rows it drops.
 *   the HOME routes in main.tsx      the public addresses that go to Home.
 *
 * Why a check: no workflow builds a personnel org with checks, and nothing
 * renders a component in CI. A school screen put back on one of these lists
 * would ship to an orchestra with nobody looking. It is source text or it is
 * nothing, the same reason scripts/one-nav.selfcheck.mjs reads its JSX.
 *
 * Lives in scripts/ rather than beside the modules: it reads files, and
 * tsconfig.app.json carries no node types.
 */
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

function assert(cond, msg) {
  if (!cond) {
    console.error(`adult-shell self-check FAILED: ${msg}`);
    process.exit(1);
  }
}

/** The quoted strings inside `<start> … <end>`. */
function listAfter(src, start, end, what) {
  const a = src.indexOf(start);
  assert(a !== -1, `could not find ${what} (looked for \`${start}\`) — renamed?`);
  const b = src.indexOf(end, a);
  assert(b !== -1, `${what} never closes with \`${end}\``);
  return [...src.slice(a + start.length, b).matchAll(/'([^']+)'/g)].map(m => m[1]);
}

// ── Staff: the tabs an adult orchestra keeps ───────────────────────────────
const shell = read('../src/director/DirectorApp.tsx');
const adultTabs = listAfter(shell, 'const ADULT_TABS: readonly DirTab[] = [', '];', 'ADULT_TABS');
assert(adultTabs.length >= 5, `only found ${adultTabs.length} tabs in ADULT_TABS — the match is probably wrong`);

// Every one of these is a screen about students, guardians, classes, lessons,
// grades or juries. `roster` is the STUDENT roster; the adult one is `personnel`.
const SCHOOL_TABS = [
  'roll', 'requests', 'scheduleChanges', 'rotations', 'whosOut', 'roster',
  'lessons', 'myLessons', 'notes', 'assignments', 'juries', 'gradebook',
  'concertCheckin', 'readAloud', 'approvals', 'classes', 'college',
];
// Three of them have an ADULT screen of their own (#aiso-take-roll,
// #aiso-requests): the same tab id, a different screen. Allowed only while
// the school screen is gated off and the adult one is wired in its place.
const ADULT_VERSIONS = {
  roll: [/tab === 'roll'\s+&& TakeRollPage &&/, /tab === 'roll'\s+&& !__ORG_PERSONNEL__ && <AttendanceTab/],
  whosOut: [/tab === 'whosOut'\s+&& ServiceWhosOut &&/, /tab === 'whosOut'\s+&& !__ORG_PERSONNEL__ && <WhosOutView/],
  requests: [/tab === 'requests'\s+&& \(__ORG_PERSONNEL__ && MemberRequestsView/],
};
const hasAdultVersion = t => (ADULT_VERSIONS[t] ?? []).length > 0 && ADULT_VERSIONS[t].every(re => re.test(shell));
const leaked = SCHOOL_TABS.filter(t => adultTabs.includes(t) && !hasAdultVersion(t));
assert(leaked.length === 0,
  `ADULT_TABS lists ${leaked.join(', ')} — a school screen, which opens empty in a personnel org.`);
assert(adultTabs.includes('today') && adultTabs.includes('personnel'),
  'ADULT_TABS must keep Today (where every other address falls back to) and Personnel.');
assert(shell.includes('const VALID_TABS: readonly DirTab[] = __ORG_PERSONNEL__ ? ADULT_TABS : ['),
  'VALID_TABS must be ADULT_TABS in a personnel org, or a saved link still opens a school screen there.');

// ── Public: menu rows and addresses built on a student record ─────────────
const layout = read('../src/public/PublicLayout.tsx');
const trimmed = listAfter(layout, 'const school = [', '];', "PublicLayout's school-only menu list");
const MENU_ROWS = ['/lookup', '/required-concerts', '/checkin', '/assignments', '/copies', '/absence'];
const untrimmed = MENU_ROWS.filter(p => !trimmed.includes(p));
assert(untrimmed.length === 0,
  `PublicLayout no longer drops ${untrimmed.join(', ')} from a personnel org's menus.`);

const main = read('../src/main.tsx');
const SCHOOL_ROUTES = [
  'lookup', 'student/:id', 'add-students', 'classes', 'college', 'required-concerts',
  'checkin', 'checkin/:id', 'assignments', 'assignments/:id', 'assignments/:id/submit', 'copies', 'start',
];
// Each address exactly once: a second, ungated route for the same path would
// otherwise pass the check below and still mount the school page.
const doubled = SCHOOL_ROUTES.filter(p => main.split(`{ path: '${p}',`).length !== 2);
assert(doubled.length === 0, `main.tsx declares ${doubled.map(p => `/${p}`).join(', ')} more or less than once.`);
const open = SCHOOL_ROUTES.filter(p => !main.includes(`{ path: '${p}', element: __ORG_PERSONNEL__ ? HOME : `));
assert(open.length === 0,
  `main.tsx renders ${open.map(p => `/${p}`).join(', ')} in a personnel org instead of sending it Home.`);
assert(main.includes("__ORG_PERSONNEL__ ? [{ path: 'absence', element: HOME }]"),
  'main.tsx must send /absence Home in a personnel org whatever its feature flag says.');

// ── What an orchestra gets instead (Dec 2026) ──────────────────────────────
// A Sign out row in the public menus, in the ONE list both navs map; it asks
// first, then signs out through AuthGate's own sign-out, player or staff.
const logins = layout.slice(layout.indexOf('const STAFF_LOGINS'), layout.indexOf('] : [', layout.indexOf('const STAFF_LOGINS')));
assert(logins.includes("{ to: '/director?signout', label: 'nav.signOut' },"),
  'PublicLayout must list Sign out in STAFF_LOGINS on a personnel build: the public half has no other way out.');
const words = read('../src/shared/translations.ts');
const fold = words.slice(words.indexOf('...(typeof __ORG_PERSONNEL__'));
assert(/'nav\.signOut':\s+\{ en: 'Sign out'/.test(fold), 'translations.ts must carry nav.signOut in the personnel fold.');
// Plain lines and one name for one page (#short-menu).
assert(layout.includes('NAV_TOP.push(...RESOURCES.map(r => ({ ...r, end: false })));')
  && ['/announcements', '/repertoire', '/documents', '/forms'].every(p => layout.includes(`{ to: '${p}', label: `))
  && layout.includes("const school = ['/lookup', '/required-concerts', '/checkin', '/assignments', '/copies', '/absence', '/contact'];")
  && ['NAV_TOP', 'RESOURCES'].every(l => layout.includes(`${l}.splice(0, ${l}.length, ...${l}.filter(kept));`))
  && (layout.match(/\{!__ORG_PERSONNEL__ && \(\s*<NavGroup \{\.\.\.group\('(?:drawer|rail)', 'resources'\)\}/g) ?? []).length === 2
  && /'nav\.concerts':\s+\{ en: 'Concerts'/.test(fold),
  'A personnel org\'s menus list Announcements, Repertoire, Documents and Forms as plain lines, with no Resources fold, and /concerts is called Concerts.');
const entry = read('../src/director/PersonnelEntry.tsx');
assert(entry.includes("const signingOut = new URLSearchParams(useLocation().search).has('signout');")
  && entry.includes('if (signingOut) return <AuthGate>{(user, signOut) => <SignOutNow user={user} signOut={signOut} />}</AuthGate>;')
  && entry.indexOf('if (signingOut)') < entry.indexOf('if (staff) return <StaffApp />;')
  && /const here = window\.location\.pathname;\s+window\.history\.replaceState\(window\.history\.state, '', here\);\s+if \(await ask\(signOutQuestion\(saved\.length, waiting\), 'Sign out'\)\) signOut\(\);/.test(entry),
  'PersonnelEntry must answer /director?signout for player and staff alike: ask, drop the query, then AuthGate\'s sign-out.');

// One ensemble, nothing to filter: no ensemble menu on either calendar.
const ONE_ENSEMBLE = '{__ORG_PERSONNEL__ && musicEnsembles(ensembles).length < 2 ? null : <FilterMenu';
{
  // The staff calendar's picker is one const, used twice: under this condition
  // for a personnel org, and in the page head for the school (#quiet-pages).
  const src = read('../src/director/schedule/ScheduleView.tsx');
  assert(/\{__ORG_PERSONNEL__ && !page!\.id && \(\s*<div className="dir-multi-filter">[\s\S]{0,300}?\{musicEnsembles\(ensembles\)\.length < 2 \? null : groupFilter\}/.test(src)
    && src.split('groupFilter').length === 4 && src.includes('lead={groupFilter}'),
    'ScheduleView.tsx must drop its ensemble filter when a personnel org has one ensemble.');
}
for (const [file, label] of [['../src/public/PublicCalendar.tsx', "allLabel={t('nav.allEnsembles')}"]]) {
  const src = read(file);
  const at = src.indexOf(label);
  assert(at > 0 && src.lastIndexOf(ONE_ENSEMBLE, at) > src.lastIndexOf('/>', at),
    `${file.split('/').pop()} must drop its ensemble filter when a personnel org has one ensemble.`);
}

// Calendar opens on List on a personnel build, on both calendars (Grant,
// 2026-12-19), or as the person left it when they come back to it. The school
// keeps Month; a staff link to a date opens that day.
assert(read('../src/public/PublicCalendar.tsx').includes("useState<'month' | 'list'>(__ORG_PERSONNEL__ ? left!.view ?? 'list' : 'month')"),
  'PublicCalendar must open on List on a personnel build.');
assert(read('../src/director/schedule/ScheduleView.tsx').includes("useState<'month' | 'list'>(initialCalView ?? (__ORG_PERSONNEL__ && !initialDate ? 'list' : 'month'))"),
  'ScheduleView must open on List on a personnel build unless a link names a date.');

// An event on the office calendar opens to READ, as its players see it, and
// Edit is on that page (#view-first; Grant, 2026-12-31). The school's opens
// the form.
{
  const cal = read('../src/director/schedule/ScheduleView.tsx');
  const view = read('../src/director/schedule/EventView.tsx');
  assert(cal.split('onClick={() => (__ORG_PERSONNEL__ ? page!.view(e.id) : setEditing(e))}').length === 3
    && cal.split('setEditing(e)').length === 3
    && cal.includes('const page = __ORG_PERSONNEL__ ? useEventPage(initialEventId) : null;')
    && cal.includes('if (!__ORG_PERSONNEL__ && initialEventId && !focusConsumed'),
    'ScheduleView: a tap on an event, and a link to one, opens the players\' page on a personnel build, never the form.');
  assert(/onEdit=\{\(\) => setEditing\(eventsById\[page!\.id\] \?\? null\)\}/.test(cal) && /onClick=\{onEdit\}>.*Edit<\/button>/.test(view),
    'EventView: Edit is on the page, and opens that event\'s form.');
  assert(view.includes('<OfficeEvent.Provider value={id}><PublicEvent /></OfficeEvent.Provider>'),
    'EventView must draw the members\' own event page, not a copy of it.');
  assert(read('../src/director/schedule/useEventPage.ts').includes('else if (left.current !== null)'),
    'useEventPage: a calendar left at its very top (0) goes back to the top too.');
  const card = read('../src/public/components/PubEventCard.tsx');
  assert(card.includes("(__ORG_PERSONNEL__ || e.type === 'Concert') && e.callTime") && card.includes("e.type !== 'Concert' && e.dress &&"),
    'PubEventCard: a personnel rehearsal shows its call time and dress.');
}

console.log(
  `adult-shell self-check OK — ${adultTabs.length} staff tabs kept, none of ${SCHOOL_TABS.length} school ones;`
  + ` ${MENU_ROWS.length} menu rows and ${SCHOOL_ROUTES.length + 1} addresses closed`,
);
