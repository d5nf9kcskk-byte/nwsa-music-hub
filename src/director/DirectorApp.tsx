import './director.css';
import { StaffDisplayMenu } from './StaffDisplayMenu';
import './uiUpdates.css';
import './dirShell.css';
import './hub2Staff.css';
import { useEffect, useLayoutEffect, useMemo, useState, lazy, Suspense } from 'react';
import { useNavigate, useLocation, useNavigationType, useSearchParams } from 'react-router';
import { Home, ClipboardList, Users, Calendar, FileText, ClipboardCheck, Megaphone, Music, CalendarClock, Menu, X, LogOut, Search, UserX, UserCog, QrCode, UserCircle, FolderOpen, ShieldCheck, GraduationCap, Mail, ClipboardSignature , Gavel, BookOpen, Repeat, ScanLine, FileSpreadsheet, Ticket, Inbox, Mic, History as HistoryIcon } from 'lucide-react';
import { QrKitView } from './qr/QrKitView';
import { DirectorsManager } from './directors/DirectorsManager';
import { AuthGate } from './components/AuthGate';
import { currentDirectorRoles, useCurrentDirector } from './currentDirector';
import { ScreenOpened } from './historyOut';
import { TeacherApp } from './teacher/TeacherApp';
import { AssistantApp } from './assistant/AssistantApp';
import { ClassroomTeacherApp } from './classroom/ClassroomTeacherApp';
import { ChaperoneApp } from './chaperone/ChaperoneApp';
import { DirectorSearch } from './components/DirectorSearch';
import { InstallAppButton } from './components/InstallAppButton';
import { PushAlertsPanel } from './components/PushAlertsPanel';
import { AppVersionRow } from './components/AppVersionRow';
import { Hub2PreviewToggle } from './components/Hub2PreviewToggle';
import { WriteTray } from './components/WriteTray';
import { useWriteBusy } from './writeStatus';
import { useModalA11y } from '../shared/useModalA11y';
import { backdropClose } from '../shared/backdropClose';
import { useSystemDark, type PubThemeChoice } from '../public/theme';
import { StatusStrips } from '../shared/StatusStrips';
import { ConcertDayBanner } from '../shared/ConcertDayBanner';
import { NoteBurst } from '../shared/NoteBurst';
import { useLogoEgg } from '../shared/useLogoEgg';
import { useEggCheer, useTapN } from '../shared/useEggCheer';
import { batonInHandLine } from '../shared/whimsy';
import '../shared/whatsNew.css';
import '../shared/concertDayBanner.css';
import { WhatsNewBanner } from '../shared/WhatsNewBanner';
import { useUrgentRelaySweep } from './announcements/urgentRelay';
import { AttendanceTab } from './attendance/AttendanceTab';
import { RosterView } from './roster/RosterView';
import { WhosOutView } from './roster/WhosOutView';
import { SetupView } from './setup/SetupView';
import { Tip } from './quiet/Tip';
import { DirMenu } from './quiet/DirMenu';
import './quiet/quiet.css';
import { ScheduleView } from './schedule/ScheduleView';
import { ScheduleChangeView } from './schedule-changes/ScheduleChangeView';
import { ScheduleSwapView } from './schedule/ScheduleSwapView';
import { RotationsView } from './rotations/RotationsView';
import { NotesView } from './notes/NotesView';
import { AssignmentsView } from './assignments/AssignmentsView';
import { AnnouncementManager } from './announcements/AnnouncementManager';
import { MessagesView } from './messages/MessagesView';
import { ApprovalsView } from './approvals/ApprovalsView';
import { ReadAloudView } from './readAloud/ReadAloudView';
import { RequestsView } from './requests/RequestsView';
import { usePendingActions } from './hooks/usePendingActions';
import { pendingCount } from './pendingActions';
import { SignupsView } from './signups/SignupsView';
import { CheckinView } from './checkin/CheckinView';
import { JuriesView } from './juries/JuriesView';
import { GradebookView } from './grades/GradebookView';
import { useParentMessages } from './hooks/useParentMessages';
import { useCopyRequests, requestMineFilter } from './hooks/useCopyRequests';
import { usePlannedAbsences } from './hooks/usePlannedAbsences';
import { absenceAwaiting } from './absenceDecision';
import { RepertoireManager } from './repertoire/RepertoireManager';
import { DocumentsView } from './documents/DocumentsView';
import { TodayView } from './today/TodayView';
import { LessonsView } from './lessons/LessonsView';
import { MyLessonsView } from './teacher/MyLessonsView';
import { EnsembleHubView } from './ensembles/EnsembleHubView';
import { EnsemblesView } from './ensembles/EnsemblesView';
import { ClassesView } from './ensembles/ClassesView';
import { CollegeView } from './ensembles/CollegeView';
import { useEnsembles } from './hooks/useEnsembles';
import {
  highSchoolEnsembles, highSchoolClasses,
  collegeEnsembles, collegeClasses, todayStr,
} from './utils';
import { hasDirectorRole, isStaffMember } from './hooks/useDirectors';
import type { CurrentDirector } from './currentDirector';
import type { DirTab, DirNavOpts } from './types-nav';
import { DirNavGroup, type DirNavGroupSpec } from './DirNavGroup';
import { looksOnly, panelName, runsTheOffice, scopedTab, scopedTabs } from './scopedRoles';
import { ORG } from '../org';
import { SkipToMain } from '../shared/SkipToMain';

// ORG.features.personnel as a bare build-time boolean (vite.config.ts
// `define`; scripts/vite-defines-shim.mjs supplies it outside Vite). The
// object form does NOT constant-fold — gating on `ORG.features.personnel`
// left the personnel chunk and its strings in the NWSA bundle — so every
// personnel gate in this file uses this literal instead.
declare const __ORG_PERSONNEL__: boolean;
declare const __ORG_READER__: 'on' | 'read-only' | 'off';

// Paid-roster screens (#personnel) — org-gated AND code-split. For school
// orgs the ternary folds to null at build time, so their bundles reference
// no personnel chunk and carry none of its strings; for adult orgs the
// chunk loads on first open, like the director surface itself in main.tsx.
// A player's own home (#member-sign-in): personnel builds only.
const MemberApp = __ORG_PERSONNEL__ ? lazy(() => import('./member/MemberApp')) : null;
const MusicianViewButton = __ORG_PERSONNEL__ ? lazy(() => import('./member/MusicianView').then(m => ({ default: m.MusicianViewButton }))) : null;
// My library is the reader's (#reader-library, #reader-addon): an org with no reader has no button and none of its code.
const LibraryButton = __ORG_PERSONNEL__ && __ORG_READER__ !== 'off' ? lazy(() => import('./member/LibraryButton').then(m => ({ default: m.LibraryButton }))) : null;
const PersonnelManager = __ORG_PERSONNEL__
  ? lazy(() => import('./personnel/PersonnelManager'))
  : null;
// Take Roll and Who's Out on the paid roster (#aiso-roll): same tabs, marks keyed by player.
const TakeRollPage = __ORG_PERSONNEL__ ? lazy(() => import('./personnel/RollScreens').then(m => ({ default: m.TakeRollPage }))) : null;
const ServiceWhosOut = __ORG_PERSONNEL__ ? lazy(() => import('./personnel/RollScreens').then(m => ({ default: m.ServiceWhosOut }))) : null;
// Messages to players (#messages): in a personnel org the Messages screen IS
// the Office (inbox, write, sent, chat links, and the public form as a pane),
// so there is no new tab and no new nav row. Folded away in every other org.
const OfficeView = __ORG_PERSONNEL__ ? lazy(() => import('./office/OfficeView')) : null;
const OfficeNavBadge = __ORG_PERSONNEL__ ? lazy(() => import('./office/OfficeNavBadge')) : null;
// Players' requests (#member-requests): the personnel org's Requests screen and badge.
const MemberRequestsView = __ORG_PERSONNEL__ ? lazy(() => import('./requests/MemberRequestsView')) : null;
const MemberRequestsBadge = __ORG_PERSONNEL__ ? lazy(() => import('./requests/MemberRequestsView').then(m => ({ default: m.MemberRequestsBadge }))) : null;
const OfficeAlertsButton = __ORG_PERSONNEL__ ? lazy(() => import('./office/OfficeAlerts').then(m => ({ default: m.OfficeAlertsButton }))) : null;
const HistoryView = __ORG_PERSONNEL__ ? lazy(() => import('./history/HistoryView')) : null;
const MenuDot = __ORG_PERSONNEL__ ? lazy(() => import('./member/MenuDot')) : null;
// A page whose file is still on its way. The page melt holds for this class (hub2Dissolve.ts).
const LOADING = __ORG_PERSONNEL__ ? <p className="dir-loading" role="status">Loading…</p> : null;
// The office's big pages, fetched once the first screen is up, so that line is rarely seen.
const AHEAD = __ORG_PERSONNEL__ ? () => Promise.allSettled([import('./personnel/PersonnelManager'), import('./personnel/RollScreens'), import('./office/OfficeView')]) : null;
/** How far down the page was, by history entry. */
const PLACES = new Map<string, number>();

/**
 * Navigation groups shared by the desktop rail and the phone menu (redesign
 * Phase 4). Frequency-ordered: the daily loop sits at top level; everything
 * else is grouped. On a school build <DirMenu> draws them, with the groups as
 * folds (#quiet-pages). This also fixes a long-standing defect — Who's Out and
 * Subs & Pull-outs were valid tabs with no menu entry anywhere.
 */
type NavItem = { id: DirTab; label: string; Icon: typeof ClipboardList };
const NAV_TOP: NavItem[] = [
  { id: 'today',    label: 'Today',     Icon: Home          },
  { id: 'roll',     label: 'Take Roll', Icon: ClipboardList },
  // Every student request waiting on a director — absences and copies
  // (#requests). Up here, not in Library: a request nobody sees is the bug
  // this screen was built for. Badge = waiting requests for MY groups.
  { id: 'requests', label: 'Requests',  Icon: Inbox         },
  { id: 'schedule', label: 'Calendar',  Icon: Calendar      },
  // TWO doors, named by who moves (docs/schedule-ux-two-doors.md §1):
  // a PERSON going somewhere different vs. an ENSEMBLE meeting at a
  // different time. Both tab ids predate the split, so old deep links keep
  // working — `scheduleChanges` was "Temporary Roster Changes", then Phase
  // 1's embedded Students tab, now the student door.
  { id: 'scheduleChanges', label: 'Move a Student', Icon: UserCog       },
  { id: 'scheduleSwap',    label: 'Change a Day',   Icon: CalendarClock },
  // The standing-rotation reference point (two-doors §4, Phase 4d) — kept
  // beside Move a Student, whose "Every week…" verb it backs.
  { id: 'rotations',       label: 'Rotations',      Icon: Repeat        },
  // The school keeps it under People (#quiet-pages).
  ...(__ORG_PERSONNEL__ ? [{ id: 'whosOut' as const, label: "Who's Out", Icon: UserX }] : []),
];
const NAV_GROUPS: { head: string; items: NavItem[] }[] = [
  {
    head: 'People',
    items: [
      ...(__ORG_PERSONNEL__ ? [] : [{ id: 'whosOut' as const, label: "Who's Out", Icon: UserX }]),
      // Ensembles / Classes / College are NOT here (#one-nav). They were, and
      // they went to the very same tabs as the group accordions' "All
      // Ensembles" / "All Classes" / "College Hub" rows — two differently
      // named menu rows a few inches apart in the same rail, landing on one
      // screen. The accordions win because they also list the groups
      // themselves, so the hub sits with the thing it is a hub for.
      // One roster surface per org kind (#personnel): the paid adult roster
      // for orgs with the flag, the student roster for everyone else. The
      // student screens' grade/guardian assumptions and the paid roster's
      // pay-adjacent details must never share a screen.
      ...(__ORG_PERSONNEL__
        ? [{ id: 'personnel' as const, label: 'Personnel', Icon: Users }]
        : [{ id: 'roster' as const, label: 'Roster', Icon: Users }]),
      // Distinct icon/label from 'myLessons' on purpose: this is the Dean
      // overview of every applied teacher's log (payroll/grade tracking,
      // LessonsView.tsx), not a teacher's own studio. Both used to share
      // GraduationCap and sit adjacent in this same list, which read as two
      // copies of one screen — reported directly as confusing.
      { id: 'lessons', label: 'All Lessons',   Icon: FileSpreadsheet },
      { id: 'notes',  label: 'Progress Notes', Icon: FileText },
    ],
  },
  {
    head: 'Library',
    items: [
      // Concerts (#concerts) — the season as its own door. It is the Calendar
      // filtered to Concerts, not a second editor: same event form, same
      // two-sided piece links, so the program can only be edited one way.
      { id: 'concerts',      label: 'Concerts',      Icon: Ticket         },
      { id: 'repertoire',    label: 'Repertoire',    Icon: Music          },
      { id: 'documents',     label: 'Documents',     Icon: FolderOpen     },
      { id: 'assignments',   label: 'Assignments',   Icon: ClipboardCheck },
      { id: 'signups',       label: 'Forms',         Icon: ClipboardSignature },
      { id: 'juries',        label: 'Juries',        Icon: Gavel          },
      // Quarter grades and the report the district collects (#gradebook).
      // Org-gated: an org with no grading periods configured has no such
      // report to build, so the entry does not render at all.
      ...(ORG.grading ? [{ id: 'gradebook' as const, label: 'Gradebook', Icon: GraduationCap }] : []),
      // Concert check-in (#concert-checkin) — the door station's records and
      // the cumulative CSV.
      { id: 'concertCheckin', label: 'Concert Check-In', Icon: ScanLine },
      { id: 'announcements', label: 'Announcements', Icon: Megaphone      },
      // What Student Assistants read out at rehearsal (#read-aloud).
      { id: 'readAloud',     label: 'Read-Aloud',    Icon: Mic            },
      // Student Assistant sign-off queue (#approvals) — staff-only, and
      // rendered only for staff shells, so a Teacher never sees the entry.
      { id: 'approvals',     label: 'Approvals',     Icon: ShieldCheck    },
      // Parent contact-form inbox (#parent-messages) — org-gated.
      ...(ORG.features.contactForm ? [{ id: 'messages' as const, label: 'Messages', Icon: Mail }] : []),
    ],
  },
];

/**
 * An adult orchestra's screens (#adult-cleanup). A personnel org has no
 * students, guardians, classes, lessons, grades or juries, so a screen built
 * on one of those has nothing to show there. Those screens are left out of
 * its shell: off both menus (the two lists above are trimmed in place, and
 * the rail and the phone drawer both map them), and not an address either
 * (VALID_TABS below), so an old link to one opens Today rather than an empty
 * school screen. Take Roll and Who's Out run on the paid roster (#aiso-roll).
 */
const ADULT_TABS: readonly DirTab[] = [
  // No Change a Day: an orchestra edits the event itself (Grant, 2026-11-25).
  'today', 'roll', 'schedule', 'whosOut',
  'personnel',
  'concerts', 'repertoire', 'documents', 'signups', 'announcements', 'messages', 'requests',
  'ensembles', 'ensembleHub', 'directors', 'history',
];
if (__ORG_PERSONNEL__) {
  const kept = (i: NavItem) => ADULT_TABS.includes(i.id);
  NAV_TOP.splice(0, NAV_TOP.length, ...NAV_TOP.filter(kept));
  for (const g of NAV_GROUPS) g.items = g.items.filter(kept);
  // People held Personnel alone, and the office's two ways to reach players
  // sat at the bottom of Library: Announcements and Messages join Personnel.
  const library = NAV_GROUPS.find(g => g.head === 'Library');
  const people = NAV_GROUPS.find(g => g.head === 'People');
  if (library && people) {
    const talk = library.items.filter(i => i.id === 'announcements' || i.id === 'messages');
    library.items = library.items.filter(i => !talk.includes(i));
    people.items.push(...talk);
  }
}

const TAB_TITLES = {
  today:           'Today',
  roll:            'Take Roll',
  roster:          'Roster',
  lessons:         'All Lessons',
  myLessons:       'My Lessons',
  schedule:        'Calendar',
  scheduleChanges: 'Move a Student',
  scheduleSwap:    'Change a Day',
  rotations:       'Rotations',
  repertoire:      'Repertoire',
  requests:        'Requests',
  documents:       'Documents',
  notes:           'Progress Notes',
  assignments:     'Assignments',
  announcements:   'Announcements',
  readAloud:       'Read-Aloud',
  ensembleHub:     'Ensemble',
  ensembles:       'Ensembles',
  classes:         'Classes',
  college:         'College',
  whosOut:         'Who\u2019s Out',
  messages:        'Messages',
  signups:         'Forms',
  juries:          'Juries',
  concerts:        'Concerts',
  concertCheckin:  'Concert Check-In',
  gradebook:       'Gradebook',
  approvals:       'Approvals',
  personnel:       'Personnel',
  directors:       __ORG_PERSONNEL__ ? 'Admins' : 'Directors',
  setup:           'Setup and tools',
  ...(__ORG_PERSONNEL__ ? { history: 'History' } : {}),
} as Record<DirTab, string>;

const VALID_TABS: readonly DirTab[] = __ORG_PERSONNEL__ ? ADULT_TABS : [
  'today', 'roll', 'lessons', 'myLessons', 'schedule', 'scheduleChanges', 'repertoire', 'documents',
  'notes', 'assignments', 'announcements', 'readAloud', 'ensembleHub', 'ensembles', 'classes', 'college', 'whosOut', 'scheduleSwap', 'rotations',
  'messages', 'requests', 'signups', 'juries', 'concerts', 'concertCheckin', 'gradebook', 'approvals', 'directors', 'setup',
  // The roster URL segment follows the org kind too (#personnel), so a
  // school build has no /director/personnel route and an adult build no
  // /director/roster \u2014 an off-org deep link falls back to Today.
  'roster',
];

/**
 * One- or two-sentence "here's what this screen is for" line under each
 * section's header (#ux \u2014 directors asked for a short pointer to get going).
 * Rendered centrally so every tab gets one without touching each view.
 */
const TAB_HINTS: Partial<Record<DirTab, string>> = {
  today:           'Your day at a glance \u2014 everything happening today, with one-tap roll for each rehearsal.',
  roll:            'Pick an ensemble, then mark who\u2019s here. Tap a student to cycle Present, Absent, and Tardy.',
  schedule:        'The full calendar of rehearsals, concerts, and events. Tap a day to see or add its events.',
  whosOut:         'Every absence and pull-out in one place. Switch Day and Month to spot patterns.',
  ...(__ORG_PERSONNEL__ ? {
    roll:    'Pick a call, then mark only who is late, absent or excused. Everyone else counts as here.',
    whosOut: 'Every late, absent and excused mark at a call. Switch Day and Month to spot patterns.',
  } : {}),
  scheduleSwap:    'Whole-ensemble changes for a day \u2014 swap blocks, combine into one room, change time or room, or cancel. Families see a red banner automatically.',
  scheduleChanges: 'One student somewhere different \u2014 with another ensemble for the day, at a lesson, or out. Staff-only: both rosters update instantly, and no family banner is posted. Start from the student, or from a day.',
  rotations:       'Every standing weekly rotation in one place \u2014 who rehearses where on which weekdays. Rehearsals only: on a concert day they play with whichever ensemble is on stage.',
  ensembles:       'Create ensembles, add students to their rosters, and open any ensemble\u2019s hub \u2014 schedule, roll, repertoire, and documents.',
  classes:         'Theory, history, vocal lit, and master classes \u2014 each with its own roster, roll, assignments, announcements, and documents.',
  college:         'College ensembles and dual-enrollment classes \u2014 kept separate from the high-school lists. Shared groups like Symphony stay under Ensembles.',
  roster:          'Every student in the program. Tap a student to edit their info or which ensembles they\u2019re in.',
  lessons:         'Private lessons teachers have logged. Download CSV for the Dean\u2019s record (pay tracking later).',
  myLessons:       'Your own private-lesson students — schedule sessions, grade each one, and adjust who is assigned to you.',
  notes:           'Private progress notes per student. Only directors ever see these.',
  concerts:        'Every concert on the calendar — what’s coming up first, then everything earlier under “Earlier”. Tap one to fix its date, time, place, who is playing, and the program — the pieces and the order they go in.',
  requests:        'What students have asked you for \u2014 a rehearsal off, or a copy of their part. Opens on your own groups. Approving an absence marks it excused on the roll; declining needs a note, and the student is emailed your answer.',
  repertoire:      'What each ensemble is playing, by ensemble or by concert. This feeds the printed program.',
  documents:       'Handbooks, forms, and files for families. Anything you post here shows on the public site.',
  assignments:     'Post practice assignments and exams. Students see them on the public site.',
  announcements:   'Post news for families \u2014 school-wide or per ensemble. Urgent posts show as a red banner.',
  readAloud:       'What your Student Assistants read out at rehearsal \u2014 recent announcements for each ensemble and for everyone in music fill in on their own. Add your own points here; an assistant\u2019s point waits for you under Approvals.',
  messages:        'Messages families send through the public Contact Us form. Reply opens your own email app.',
  signups:         'Sign-ups, permission slips, registrations \u2014 anything students or families fill out. They pick their name (or type it, on a form open to anyone with the link), answer your questions, and sign. You see who has and hasn\u2019t, and get a spreadsheet and the signed forms.',
  juries:          'End-of-semester juries. Add one as soon as you know it\u2019s happening \u2014 a name is enough \u2014 and fill in the date, room, panel, and running order as each gets decided.',
  gradebook:       'Every grade in the Hub, one spreadsheet per class. High school tables build the district email; college tables copy into a spreadsheet for MDC.',
  approvals:       'Everything a Student Assistant has submitted, waiting on you. Nothing they send reaches families until you approve it here \u2014 taking roll is the exception and still lands right away.',
  directors:       'Who can sign in and at what level. Tap the pencil to edit roles and assignments \u2014 ensembles, class sections, or applied-lesson students.',
  // Spread-conditional so the string ships only in personnel-org bundles.
  ...(__ORG_PERSONNEL__ ? {
    personnel: 'Everyone the orchestra hires: players, conductors and staff. Open a person to see their contact details and contracts.',
    // The screens an adult orchestra keeps, in its own words (#adult-cleanup):
    // the lines above talk about students, families and a district.
    today:         'Today\u2019s rehearsals and concerts, and what comes next.',
    schedule:      'Every rehearsal, concert and event. Choose a day to see or add its events.',
    concerts:      'Every concert, soonest first. Open one to change its date, time, place or program.',
    repertoire:    'The pieces the orchestra is playing, by concert. The concert program is built from this.',
    scheduleSwap:  'Whole-ensemble changes for a day: swap blocks, combine into one room, change time or room, or cancel. Players see a red banner automatically.',
    ensembles:     'Create ensembles and open any ensemble\u2019s hub: schedule, repertoire and documents.',
    documents:     'Handbooks, forms and files for players.',
    requests:      'What players have told or asked the Office. An issue that is stopping a player comes first. Every answer goes to the player\u2019s Hub messages.',
    announcements: 'Post news for players. A new post alerts the phones of players who turned alerts on. An urgent post shows as a red banner. Nobody is emailed unless you tick Also email everyone on that post.',
    messages:      'Write to players and answer their messages. A message goes on the player\u2019s page in the Hub. Nobody is emailed unless you tick the box for that message. Section chat links and the Contact Us form are here too.',
    signups:       'Forms players fill out and sign. You get a spreadsheet and the signed forms.',
    directors:     'Who can sign in to the Office, and what each person can do.',
    history:       'Everything done in the Hub, newest first: who did it, when, and what it said before. Only you see this, and nobody can change it.',
  } : {}),
};

/** People-group nav — `myLessons` appears only for director+teacher combos. */
function navGroups(showMyLessons: boolean): typeof NAV_GROUPS {
  return NAV_GROUPS.map(g => {
    if (g.head !== 'People') return g;
    const items = [...g.items];
    if (showMyLessons) {
      const lessonsIdx = items.findIndex(i => i.id === 'lessons');
      if (lessonsIdx >= 0) {
        items.splice(lessonsIdx + 1, 0, { id: 'myLessons', label: 'My Lessons', Icon: GraduationCap });
      }
    }
    return { ...g, items };
  });
}

/**
 * Appearance — the SAME three-way choice the public site has had since
 * #dark-view: Automatic (follow this device) / Light / Dark, remembered per
 * device under `dir.theme`, resolved through the one media query in
 * src/public/theme.ts.
 *
 * It used to be a two-state flag that defaulted to light and never asked the
 * device, so a Mac in dark mode showed a dark student site and a white staff
 * panel side by side with nobody having touched a setting — the most visible
 * disagreement between the two sides.
 *
 * Automatic stores NOTHING (the key is removed), so "never pressed the
 * button" and "chose Automatic" are one state. That is what keeps a director
 * who deliberately picked Light on Light: the old button always wrote an
 * explicit 'light' or 'dark', so a stored value is always a real choice.
 */
const DIR_THEME_KEY = 'dir.theme';

function storedDirTheme(): PubThemeChoice {
  try {
    const v = localStorage.getItem(DIR_THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function saveDirTheme(choice: PubThemeChoice) {
  try {
    if (choice === 'auto') localStorage.removeItem(DIR_THEME_KEY);
    else localStorage.setItem(DIR_THEME_KEY, choice);
  } catch { /* private mode — the choice still applies for this page */ }
}

/**
 * Who is signed in. `rail` renders the desktop sidebar's skin instead of the
 * phone drawer's — ONE component with a prop, never a second copy (#one-nav),
 * the same shape as <AppVersionRow rail />.
 *
 * This row lived in the drawer header ALONE, and dirShell.css hides the
 * hamburger that opens that drawer at ≥1024px, so a director on a laptop
 * could not see which account they were signed in as. The drawer passes its
 * close button as children; `dir-menu-title` is shared by both surfaces on
 * purpose — it is a text style (ellipsis, weight), not a surface style.
 */
function AccountRow({ user, rail = false, children }: {
  user: { displayName: string | null; email: string | null; photoURL: string | null };
  rail?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={rail ? 'dir-rail-item' : 'dir-menu-header'} style={rail ? { cursor: 'default' } : undefined}>
      {user.photoURL
        ? <img className="dir-avatar" src={user.photoURL} alt="" referrerPolicy="no-referrer" />
        : <UserCircle size={rail ? 18 : 20} />}
      <span className="dir-menu-title" title={user.email ?? undefined}>
        {user.displayName ?? user.email ?? ORG.appName}
      </span>
      {children}
    </div>
  );
}

function pickShell(me: CurrentDirector | null): 'staff' | 'teacher' | 'classroom' | 'assistant' | 'chaperone' | 'member' {
  if (!me) return 'staff';
  if (isStaffMember(me)) return 'staff';
  if (hasDirectorRole(me, 'teacher')) return 'teacher';
  if (hasDirectorRole(me, 'classroom')) return 'classroom';
  if (hasDirectorRole(me, 'assistant')) return 'assistant';
  if (hasDirectorRole(me, 'chaperone')) return 'chaperone';
  if (__ORG_PERSONNEL__ && (me.roles as string[]).includes('member')) return 'member';
  return 'staff';
}

/** What only AISO's office does (a school build has none of it): fetches its big pages ahead, forgets DirNavOpts.create
 *  once the page it was for is up, and on Back or Forward returns to the place on the page that was left. */
function useOfficeShell(tab: DirTab, office: boolean, setStarting: (tab: null) => void) {
  const { key } = useLocation();
  const back = useNavigationType() === 'POP';
  // Said once: the address has moved on, so the form is open.
  useEffect(() => setStarting(null), [key, setStarting]);
  useEffect(() => {
    if (!office) return;
    const t = setTimeout(AHEAD!, 2000);
    return () => clearTimeout(t);
  }, [office]);
  // A layout effect, so that the new page's own first scroll is never written down as the old page's place.
  useLayoutEffect(() => {
    const save = (e: Event) => {
      const page = e.target as HTMLElement;
      if (page.id === 'main') PLACES.set(key, page.scrollTop);
    };
    document.addEventListener('scroll', save, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', save, { capture: true });
  }, [key]);
  useLayoutEffect(() => {
    const page = document.getElementById('main');
    const place = back ? PLACES.get(key) : 0;
    if (!page || !place) return;
    // A list that is still loading leaves the page too short, so this asks again as it fills, until the place is
    // reached, the person moves, or three seconds are up.
    const done = new AbortController();
    const put = () => {
      page.scrollTop = place;
      if (page.scrollTop > place - 2) done.abort();
    };
    const filling = new MutationObserver(put);
    const t = setTimeout(() => done.abort(), 3000);
    done.signal.addEventListener('abort', () => { filling.disconnect(); clearTimeout(t); });
    for (const move of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(move, () => done.abort(), { capture: true, passive: true, signal: done.signal });
    filling.observe(page, { childList: true, subtree: true });
    put();
    return () => done.abort();
    // The tab alone, as the reset to the top is: a drawer, or ?event= in the address, never moves the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
}

export default function DirectorApp() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // AISO's lists only: the school's are folds, which keep their own (Fold.tsx).
  const [ensemblesOpen, setEnsemblesOpen] = useState(false);
  const [classesOpen, setClassesOpen] = useState(false);
  const [collegeOpen, setCollegeOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [themeChoice, setThemeChoice] = useState<PubThemeChoice>(storedDirTheme);
  const systemDark = useSystemDark();
  const dark = themeChoice === 'auto' ? systemDark : themeChoice === 'dark';

  // Cmd/Ctrl+K opens the quick switcher (DirectorSearch already has full
  // keyboard navigation — it only lacked the shortcut).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(o => !o);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { ensembles } = useEnsembles();
  // Unread parent-messages badge (#parent-messages); listener only runs for
  // orgs with the contact form enabled.
  const { messages: parentMsgs } = useParentMessages(__ORG_PERSONNEL__ ? ORG.features.contactForm && runsTheOffice({ roles: currentDirectorRoles() }) : ORG.features.contactForm);
  const newMsgCount = parentMsgs.filter(m => m.status === 'new').length;
  // Student Assistant requests waiting on a director (#approvals).
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render (AISO has no Student Assistants)
  const { actions: pendingActions } = __ORG_PERSONNEL__ ? { actions: [] as never[] } : usePendingActions();
  const approvalCount = pendingCount(pendingActions);
  const writeBusy = useWriteBusy();
  const menuRef = useModalA11y<HTMLElement>(() => setMenuOpen(false), menuOpen);
  const me = useCurrentDirector();
  // Open copy requests for MY groups (#copy-requests); staff-only collection,
  // so other shells skip the listener rather than collect a denial.
  // …and absence requests waiting on an answer (#requests): ONE count for the
  // badge and the Today line, through the same filter the screen opens on.
  const isStaffShell = !!me && isStaffMember(me);
  // A personnel org has neither kind of request (#adult-cleanup): no listener.
  const { requests: copyRequests } = useCopyRequests(!__ORG_PERSONNEL__ && isStaffShell);
  const { absences: absenceRequests } = usePlannedAbsences(!__ORG_PERSONNEL__ && isStaffShell);
  const requestMine = useMemo(() => requestMineFilter(me, ensembles), [me, ensembles]);
  const todayForCount = todayStr();
  const requestCount =
    copyRequests.filter(r => r.status === 'new' && requestMine([r.ensembleId])).length
    + absenceRequests.filter(a => absenceAwaiting(a, todayForCount) && requestMine(a.ensembleIds)).length;
  const navCount = (id: DirTab) => (id === 'messages' ? newMsgCount : id === 'approvals' ? approvalCount : id === 'requests' ? requestCount : 0);
  // ONE badge per screen, the same in the rail and the phone drawer (#one-nav).
  const navBadge = (id: DirTab) => {
    // Personnel orgs: unread player threads count here too (#messages).
    if (__ORG_PERSONNEL__ && id === 'requests' && MemberRequestsBadge && isStaffShell) return <Suspense fallback={null}><MemberRequestsBadge /></Suspense>;
    if (__ORG_PERSONNEL__ && id === 'messages' && OfficeNavBadge && isStaffShell) return <Suspense fallback={null}><OfficeNavBadge extra={newMsgCount} /></Suspense>;
    const n = navCount(id);
    return n > 0 ? <span className="dir-nav-badge">{n}</span> : null;
  };
  // Owner-only Directors screen (#roles): everyone else — including every
  // Director — never even sees the entry point. A Teacher never reaches this
  // shell at all (see the AuthGate render-prop below).
  const isOwner = me ? hasDirectorRole(me, 'owner') : false;
  const showMyLessons = !!me && isStaffMember(me) && hasDirectorRole(me, 'teacher');
  // One orchestra (personnel orgs): no list of one. The Ensembles accordion
  // below folds to a plain row in Library, so a second can still be added.
  const oneOrchestra = __ORG_PERSONNEL__ && highSchoolEnsembles(ensembles).length <= 1;
  const shellNavGroups = __ORG_PERSONNEL__
    ? navGroups(showMyLessons)
      .map(g => ({ ...g, items: [...g.items, ...(oneOrchestra && g.head === 'Library' ? [{ id: 'ensembles' as const, label: 'Ensembles', Icon: Music }] : [])] }))
      .map(g => ({ ...g, items: g.items.filter(i => scopedTab(me, i.id) === i.id) })).filter(g => g.items.length)
      // The Owner's alone (#history): the rules refuse everybody else.
      .map(g => (g.head === 'People' && isOwner ? { ...g, items: [...g.items, { id: 'history' as const, label: 'History', Icon: HistoryIcon }] } : g))
    : navGroups(showMyLessons);
  // Scheduled URGENT posts queue their Teams/email relay when their moment
  // passes — swept from here so any open director session fires it, not just
  // the Announcements screen. Teachers/assistants can't write the queue.
  useUrgentRelaySweep(!!me && isStaffMember(me));
  // Hidden delight (#easter-eggs): five quick taps on the logo → note burst.
  const { cheer: logoCheer, onLogoTap } = useLogoEgg();
  const { cheer: panelCheer, show: showPanel } = useEggCheer();
  const onPanelTap = useTapN(5, 2500, () => showPanel(batonInHandLine()));
  const shell = pickShell(me);
  // Owner only (#chaperone-view): see the Chaperone app as a chaperone would.
  // Same data, same rules; an Arrived tick here is a real tick.
  const [asChaperone, setAsChaperone] = useState(false);
  // AISO: the screen about to open on its new form (DirNavOpts.create). Kept here, never in the address or the history.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  const starting = __ORG_PERSONNEL__ ? useState<DirTab | null>(null) : undefined;

  // Tab + intent live in the URL (/director/<tab>?ensemble=…&date=…), so the
  // browser Back button steps through tabs and a reload keeps your place.
  // /director/copyRequests was this screen's address before #requests folded
  // it into Requests; a bookmark to it still lands there.
  const rawSeg = location.pathname.split('/')[2] ?? '';
  const seg = rawSeg === 'copyRequests' ? 'requests' : rawSeg;
  // Personnel and Librarian (#aiso-roles) open only their own screens: any
  // other address lands on their first one, and the menus list only those.
  const tab: DirTab = __ORG_PERSONNEL__
    ? scopedTab(me, (VALID_TABS as readonly string[]).includes(seg) ? (seg as DirTab) : 'today')
    : (VALID_TABS as readonly string[]).includes(seg) ? (seg as DirTab) : 'today';
  const intent: DirNavOpts = {
    ensembleId: searchParams.get('ensemble') ?? undefined,
    date: searchParams.get('date') ?? undefined,
    eventId: searchParams.get('event') ?? undefined,
    // The same slot names a person on the paid roster in a personnel org,
    // where the address reads ?person= (see DirNavOpts.studentId).
    studentId: searchParams.get(__ORG_PERSONNEL__ ? 'person' : 'student') ?? undefined,
    announcementId: searchParams.get('announcement') ?? undefined,
    assignmentId: searchParams.get('assignment') ?? undefined,
    selectAll: searchParams.get('selectall') === '1' || undefined,
    // School closing is a school's mode; an adult org's Today has no door to it.
    closing: !__ORG_PERSONNEL__ && searchParams.get('closing') === '1' || undefined,
  };

  function go(t: DirTab, opts?: DirNavOpts) {
    const p = new URLSearchParams();
    if (opts?.ensembleId) p.set('ensemble', opts.ensembleId);
    if (opts?.date) p.set('date', opts.date);
    if (opts?.eventId) p.set('event', opts.eventId);
    if (opts?.studentId) p.set(__ORG_PERSONNEL__ ? 'person' : 'student', opts.studentId);
    if (opts?.announcementId) p.set('announcement', opts.announcementId);
    if (opts?.assignmentId) p.set('assignment', opts.assignmentId);
    if (opts?.selectAll) p.set('selectall', '1');
    if (opts?.closing) p.set('closing', '1');
    if (__ORG_PERSONNEL__) starting![1](opts?.create ? t : null);
    const qs = p.toString();
    navigate(`/director${t === 'today' ? '' : `/${t}`}${qs ? `?${qs}` : ''}`);
    setMenuOpen(false);
  }

  const sortedEnsembles = [...ensembles].sort((a, b) => a.order - b.order);
  const hsEnsembles = highSchoolEnsembles(sortedEnsembles);
  const hsClasses = highSchoolClasses(sortedEnsembles);
  const colEnsembles = collegeEnsembles(sortedEnsembles);
  const colClasses = collegeClasses(sortedEnsembles);
  const inHsEnsemble = tab === 'ensembleHub' && hsEnsembles.some(e => e.id === intent.ensembleId);
  const inHsClass = tab === 'ensembleHub' && hsClasses.some(e => e.id === intent.ensembleId);
  const inCollegeGroup = tab === 'college'
    || (tab === 'ensembleHub' && [...colEnsembles, ...colClasses].some(e => e.id === intent.ensembleId));

  // The ONE description of the shell's three group accordions (#one-nav). The
  // rail and the drawer each render this list through <DirNavGroup>; they used
  // to write it out twice by hand and had already drifted two ways (the
  // drawer's "All Classes" wore College's cap, and only the rail lit its
  // Ensembles heading on the All-Ensembles tab). Only one surface is on screen
  // at any width, so nobody could see the difference.
  // Each accordion ALWAYS renders its heading and its "All …" row; only the
  // per-group items are conditional. It used to drop out entirely when its
  // list was empty, which was fine while People carried duplicate rows to the
  // same tabs — now that those are gone, a school with no classes yet would
  // have had no door to the Classes tab and so no way to create its first one.
  // An adult orchestra (#personnel) has Ensembles alone: Classes and College
  // are school groupings, and their tabs are not in its shell at all.
  const groupAccordions: DirNavGroupSpec[] = __ORG_PERSONNEL__ && (scopedTabs(me) || oneOrchestra) ? [] : [
    ...([{
      key: 'ensembles',
      label: 'Ensembles',
      Icon: Users,
      headActive: inHsEnsemble || tab === 'ensembles',
      open: ensemblesOpen,
      toggle: () => setEnsemblesOpen(o => !o),
      all: { tab: 'ensembles' as DirTab, label: 'All Ensembles', Icon: Music },
      items: hsEnsembles,
    }]),
    ...(__ORG_PERSONNEL__ ? [] : [{
      key: 'classes',
      label: 'Classes',
      Icon: BookOpen,
      headActive: inHsClass || tab === 'classes',
      open: classesOpen,
      toggle: () => setClassesOpen(o => !o),
      all: { tab: 'classes' as DirTab, label: 'All Classes', Icon: BookOpen },
      items: hsClasses,
    }]),
    ...(__ORG_PERSONNEL__ ? [] : [{
      key: 'college',
      label: 'College',
      Icon: GraduationCap,
      headActive: inCollegeGroup,
      open: collegeOpen,
      toggle: () => setCollegeOpen(o => !o),
      all: { tab: 'college' as DirTab, label: 'College Hub', Icon: GraduationCap },
      // Both surfaces already rendered these two lists back to back with no
      // heading between them; concatenating is the same output.
      items: [...colEnsembles, ...colClasses],
    }]),
  ];

  // What the rail and the phone menu have in common, which is all but how
  // each one closes (#one-nav). School builds; AISO's rows are written below.
  const menu = {
    top: NAV_TOP, folds: shellNavGroups, groups: groupAccordions, tab, ensembleId: intent.ensembleId,
    count: navCount, hint: (id: DirTab) => TAB_HINTS[id], owner: isOwner, go, visit: (path: string) => navigate(path),
  };

  // Auto-open the accordion that owns the current tab (lists default closed).
  useEffect(() => {
    if (tab === 'ensembles' || inHsEnsemble) setEnsemblesOpen(true);
    if (tab === 'classes' || inHsClass) setClassesOpen(true);
    if (inCollegeGroup) setCollegeOpen(true);
  }, [tab, intent.ensembleId, inHsEnsemble, inHsClass, inCollegeGroup]);

  // A tab change is a new screen, so it opens at the top — the public side
  // gets this from <ScrollRestoration />. That component cannot do it here: it
  // only ever reads window.scrollY and calls window.scrollTo (react-router's
  // useScrollRestoration), and `.dir-app` is `overflow: hidden` with
  // `.dir-content` as the one page scroller (director.css), so window scroll
  // is always 0. Only one <ScrollRestoration /> may exist per app anyway.
  //
  // Keyed on the TAB alone, deliberately: an overlay opening, a drawer that
  // puts ?event=… in the URL, or a second tap on the tab you are already on
  // must not throw away the place you were reading.
  //
  // A layout effect, for the same reason react-router's own does it that way:
  // the reset lands before paint, so the new screen is never seen part-way
  // down. Found by querySelector: only one staff shell is ever mounted, so
  // there is only ever one `.dir-content` in the document.
  useLayoutEffect(() => { document.querySelector('.dir-content')?.scrollTo({ top: 0 }); }, [tab]);
  // After that reset, on purpose: effects run in order, so Back's place wins over the top.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  if (__ORG_PERSONNEL__) useOfficeShell(tab, !!me && shell === 'staff', starting![1]);

  const hubEnsemble = ensembles.find(e => e.id === intent.ensembleId);
  const title = tab === 'ensembleHub' && hubEnsemble ? hubEnsemble.name : TAB_TITLES[tab];
  // Remount the target view when the intent changes so preselects apply cleanly.
  // Every DirNavOpts field belongs here, or a screen keyed on it will not
  // remount when that field is the only thing that changed.
  const intentKey = `${intent.ensembleId ?? ''}|${intent.date ?? ''}|${intent.eventId ?? ''}|${intent.studentId ?? ''}|${intent.announcementId ?? ''}|${intent.assignmentId ?? ''}|${intent.selectAll ? '1' : ''}|${intent.closing ? '1' : ''}`;

  return (
    <AuthGate>
      {/* The school's four levels: nobody can be given one on AISO (DirectorsManager.tsx offers none there), so its
          build leaves their shells out, and an entry written by hand gets one plain sentence instead. */}
      {(user, signOut) => !__ORG_PERSONNEL__ && shell === 'teacher' ? (
        <TeacherApp user={user} signOut={signOut} alsoAssistant={!!me && hasDirectorRole(me, 'assistant')} />
      ) : !__ORG_PERSONNEL__ && shell === 'classroom' ? (
        <ClassroomTeacherApp user={user} signOut={signOut} />
      ) : !__ORG_PERSONNEL__ && shell === 'assistant' ? (
        <AssistantApp user={user} signOut={signOut} />
      ) : !__ORG_PERSONNEL__ && shell === 'chaperone' ? (
        <ChaperoneApp user={user} signOut={signOut} />
      ) : !__ORG_PERSONNEL__ && isOwner && asChaperone ? (
        <ChaperoneApp user={user} signOut={signOut} onExit={() => setAsChaperone(false)} />
      ) : __ORG_PERSONNEL__ && MemberApp && shell === 'member' ? (
        <Suspense fallback={<div role="status" style={{ padding: 32, textAlign: 'center', color: 'var(--pub-muted)' }}>Loading…</div>}><MemberApp user={user} signOut={signOut} /></Suspense>
      ) : __ORG_PERSONNEL__ && shell !== 'staff' ? (
        <div className="dir-auth">
          <h1>Nothing to open here</h1>
          <p>Your sign-in has a level that {ORG.appName} does not use. Ask the Owner to change it on the Admins screen.</p>
          <button type="button" className="dir-google-btn" onClick={signOut}>Sign out</button>
        </div>
      ) : (
        // Only DARK is stamped. Four rules read `:not([data-dir-theme="dark"])`
        // (hub2.css, hub2Staff.css), and an explicit "light" would still match
        // them — but leaving the attribute off keeps every selector behaving
        // exactly as it did before Auto existed.
        <div className="dir-app" data-dir-theme={dark ? 'dark' : undefined}>
          {/* A dark strip that names the Office. The school has the gold chip in
              the header instead (#quiet-pages), and its five taps with it. */}
          {__ORG_PERSONNEL__ ? <div className="dir-panel-banner no-print" role="note" onClick={onPanelTap} style={{ cursor: 'pointer' }}>
            <ScreenOpened name={title} />
            <span className="dir-panel-banner-dot" />
            <span>{looksOnly(me) ? 'Office · View only' : panelName(me)}</span>
            <span className="dir-panel-banner-sub">
              {looksOnly(me) ? '· Executive Director. Nothing here can be changed.' : '· editing area. Players see what you set here.'}
            </span>
          </div> : null}
          {/* The first Tab stop, so a keyboard user can pass the menu. Focus
              goes to the screen itself, the one scroller. */}
          <SkipToMain />
          {/* Desktop/iPad-landscape rail (≥1024px): the phone drawer's list in
              the phone drawer's order, just always on screen. */}
          <aside className="dir-rail no-print">
            <div className="dir-rail-brand">
              <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt={ORG.orgShortName} />
              <span className="dir-rail-brand-name">{ORG.appName}</span>
              {/* AISO: the dark strip above already names the panel; once is enough. */}
              {__ORG_PERSONNEL__ ? null : <span className="dir-panel-tag" onClick={onPanelTap}>Director Panel</span>}
            </div>
            <nav aria-label={__ORG_PERSONNEL__ ? 'Admin navigation' : 'Director navigation'} style={{ display: 'contents' }}>
              {__ORG_PERSONNEL__ ? (<>
                {NAV_TOP.filter(i => scopedTab(me, i.id) === i.id).map(({ id, label, Icon }) => (
                  <button key={id} className={`dir-rail-item ${tab === id ? 'active' : ''}`} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}>
                    <Icon size={18} /> {label}{navBadge(id)}
                  </button>
                ))}
                {/* Library is always open here, as it is in the phone drawer: one
                    arrangement at every width, so moving between phone and iPad
                    never means relearning where a screen lives (#one-nav). */}
                {shellNavGroups.map(g => (
                  <div key={g.head} style={{ display: 'contents' }}>
                    <div className="dir-rail-head">{g.head}</div>
                    {g.items.map(({ id, label, Icon }) => (
                      <button key={id} className={`dir-rail-item ${tab === id ? 'active' : ''}`} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}>
                        <Icon size={18} /> {label}
                        {navBadge(id)}
                      </button>
                    ))}
                  </div>
                ))}
                {groupAccordions.map(g => (
                  <DirNavGroup key={g.key} group={g} rail tab={tab} activeEnsembleId={intent.ensembleId} go={go} />
                ))}
              </>) : <DirMenu {...menu} rail onQr={() => setQrOpen(true)} onChaperone={() => setAsChaperone(true)} />}
            </nav>
            <div className="dir-rail-bottom">
              {/* A school's rows are all in DirMenu above. AISO has no public
                  site, start guide or suggestion form, so it gets none of them. */}
              {__ORG_PERSONNEL__ && (<>
                <button className="dir-rail-item" onClick={() => setQrOpen(true)}>
                  <QrCode size={18} /> QR kit
                </button>
                {isOwner && (
                  <button className={`dir-rail-item${tab === 'directors' ? ' active' : ''}`} onClick={() => go('directors')}>
                    <ShieldCheck size={18} /> Admins
                  </button>
                )}
                {OfficeAlertsButton && <Suspense fallback={null}><OfficeAlertsButton user={user} me={me} rail /></Suspense>}
                {/* My library (#reader-library) is a menu row, not a header icon (Grant, 2026-12-14).
                    The row decides who has one. */}
                {__ORG_PERSONNEL__ && LibraryButton && me ? (
                  <><Suspense fallback={null}><LibraryButton user={user} roles={me.roles?.length ? me.roles : [me.role ?? 'director']} rail /></Suspense><InstallAppButton rail /></>
                ) : <InstallAppButton rail />}
                <AppVersionRow rail />
                {isOwner && <Hub2PreviewToggle rail />}
              </>)}
              <div className="dir-rail-whats-new">
                <WhatsNewBanner audience="staff" />
              </div>
              <AccountRow user={user} rail />
              <button className="dir-rail-item dir-rail-signout" onClick={signOut}>
                <LogOut size={18} /> Sign out
              </button>
            </div>
          </aside>

          <header className="dir-header">
            <div className="dir-header-brand">
              <button type="button" className="dir-logo-chip" aria-label="Today" onClick={() => { onLogoTap(); if (tab !== 'today') go('today'); }}>
                <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt={ORG.orgShortName} className="dir-header-mark" />
              </button>
              <div>
                <div className="dir-header-title">{title}</div>
                <div className="dir-header-sub">
                  {__ORG_PERSONNEL__ ? null : <span className="dir-panel-tag" onClick={onPanelTap}>Director Panel</span>} {ORG.appName}
                </div>
              </div>
            </div>
            <div className="dir-header-actions">
              {writeBusy !== 'idle' && (
                <span className={`dir-save-cue ${writeBusy}`} role="status">
                  {writeBusy === 'saving' ? 'Saving…' : '✓ Saved'}
                </span>
              )}
              {/* ONE Display menu holds appearance, season and colors (Grant, 2026-12-19). */}
              <StaffDisplayMenu choice={themeChoice} onChoice={next => { setThemeChoice(next); saveDirTheme(next); }} />
              {/* A ternary on an existing child, so the school build is unchanged (#messages). */}
              {__ORG_PERSONNEL__ && MusicianViewButton && me && (hasDirectorRole(me, 'owner') || hasDirectorRole(me, 'director'))
                ? <Suspense fallback={null}><MusicianViewButton user={user} className="dir-hamburger dir-header-player" /></Suspense> : null}
              {__ORG_PERSONNEL__ && scopedTabs(me) ? null : (
              <button className="dir-hamburger" onClick={() => setSearchOpen(true)} aria-label="Search">
                <Search size={22} />
              </button>)}
              <button className="dir-hamburger dir-hamburger-menu" onClick={() => setMenuOpen(true)} aria-label="Menu">
                {/* A ternary on an existing child, so the school build is unchanged (#messages). The
                    dot is lit by the menu's own Messages and Requests badges, so it agrees with the rail. */}
                {__ORG_PERSONNEL__ && MenuDot ? (
                  <><Menu size={24} /><Suspense fallback={null}><MenuDot>
                    {[...NAV_TOP.filter(i => scopedTab(me, i.id) === i.id), ...shellNavGroups.flatMap(g => g.items)]
                      .filter(i => i.id === 'messages' || i.id === 'requests')
                      .map(i => <span key={i.id}>{navBadge(i.id)}</span>)}
                  </MenuDot></Suspense></>
                ) : <Menu size={24} />}
              </button>
            </div>
          </header>

          <main id="main" className="dir-content" tabIndex={-1}>
            <StatusStrips />
            <ConcertDayBanner checkinNav={{ onClick: () => go('concertCheckin') }} />
            {TAB_HINTS[tab] && tab !== 'today' && tab !== 'myLessons' && <Tip>{TAB_HINTS[tab]}</Tip>}
            {tab === 'gradebook'       && !__ORG_PERSONNEL__ && <GradebookView />}
            {tab === 'today'           && <TodayView onNavigate={go} requestCount={requestCount} />}
            {tab === 'roll' && TakeRollPage && <Suspense fallback={LOADING}><TakeRollPage key={intentKey} initialEventId={intent.eventId} initialDate={intent.date} /></Suspense>}
            {tab === 'whosOut' && ServiceWhosOut && <Suspense fallback={LOADING}><ServiceWhosOut key={intentKey} initialDate={intent.date} onNavigate={go} /></Suspense>}
            {tab === 'roll'            && !__ORG_PERSONNEL__ && <AttendanceTab key={intentKey} initialEnsembleId={intent.ensembleId ?? null} initialDate={intent.date} initialEventId={intent.eventId} onNavigate={go} />}
            {tab === 'roster'          && !__ORG_PERSONNEL__ && <RosterView key={intentKey} initialEnsembleId={intent.ensembleId ?? ''} initialStudentId={intent.studentId} initialSelectAll={intent.selectAll} onNavigate={go} />}
            {tab === 'lessons'         && !__ORG_PERSONNEL__ && <LessonsView onNavigate={go} />}
            {tab === 'myLessons'       && !__ORG_PERSONNEL__ && <MyLessonsView />}
            {tab === 'whosOut'         && !__ORG_PERSONNEL__ && <WhosOutView key={intentKey} initialDate={intent.date} initialEnsembleId={intent.ensembleId ?? ''} onNavigate={go} />}
            {tab === 'setup'           && !__ORG_PERSONNEL__ && <SetupView />}
            {tab === 'schedule'        && (
              <ScheduleView
                key={intentKey}
                {...(__ORG_PERSONNEL__ ? { create: starting![0] === 'schedule' } : {})}
                initialDate={intent.date}
                initialEventId={intent.eventId}
                initialEnsembleId={intent.ensembleId ?? ''}
                onNavigate={go}
              />
            )}
            {tab === 'concerts'        && (
              <ScheduleView
                key={intentKey}
                initialDate={intent.date}
                initialEventId={intent.eventId}
                initialEnsembleId={intent.ensembleId ?? ''}
                initialTypeFilters={['Concert']}
                initialCalView="list"
                listIncludesPast
                onNavigate={go}
              />
            )}
            {tab === 'scheduleChanges' && !__ORG_PERSONNEL__ && (
              <ScheduleChangeView
                key={intentKey}
                initialEnsembleId={intent.ensembleId ?? ''}
                initialStudentId={intent.studentId}
                // Arriving from a day/block (Change a Day's "Move a student…")
                // lands on that block's roster rather than the name search.
                initialMode={intent.date ? 'date' : undefined}
                initialDate={intent.date}
                initialEventId={intent.eventId}
                onNavigate={go}
              />
            )}
            {tab === 'scheduleSwap'    && !__ORG_PERSONNEL__ && <ScheduleSwapView key={intentKey} initialDate={intent.date} closing={intent.closing} onNavigate={go} />}
            {tab === 'rotations'       && !__ORG_PERSONNEL__ && <RotationsView />}
            {tab === 'repertoire'      && <RepertoireManager key={intentKey} asTab ensembleId={intent.ensembleId} onNavigate={__ORG_PERSONNEL__ && scopedTab(me, 'concerts') !== 'concerts' ? undefined : go} onClose={() => {}} />}
            {tab === 'documents'       && <DocumentsView key={intentKey} initialEnsembleId={intent.ensembleId ?? ''} />}
            {tab === 'notes'           && !__ORG_PERSONNEL__ && <NotesView />}
            {tab === 'assignments'     && !__ORG_PERSONNEL__ && <AssignmentsView key={intentKey} initialAssignmentId={intent.assignmentId} initialEnsembleId={intent.ensembleId} />}
            {tab === 'announcements'   && <AnnouncementManager key={intentKey} {...(__ORG_PERSONNEL__ ? { create: starting![0] === 'announcements' } : {})} asTab initialId={intent.announcementId} initialEnsembleId={intent.ensembleId} onClose={() => {}} />}
            {tab === 'messages'        && (__ORG_PERSONNEL__ && OfficeView
              ? <Suspense fallback={LOADING}><OfficeView key={intentKey} eventId={intent.eventId} form={<MessagesView />} /></Suspense>
              : <MessagesView />)}
            {tab === 'approvals'       && !__ORG_PERSONNEL__ && <ApprovalsView />}
            {tab === 'readAloud'       && !__ORG_PERSONNEL__ && <ReadAloudView />}
            {tab === 'requests'        && (__ORG_PERSONNEL__ && MemberRequestsView
              ? <Suspense fallback={LOADING}><MemberRequestsView onNavigate={go} /></Suspense>
              : !__ORG_PERSONNEL__ && <RequestsView />)}
            {tab === 'signups'         && <SignupsView />}
            {tab === 'concertCheckin'  && !__ORG_PERSONNEL__ && <CheckinView onNavigate={go} />}
            {tab === 'juries'          && !__ORG_PERSONNEL__ && <JuriesView />}
            {tab === 'personnel' && PersonnelManager && (
              <Suspense fallback={LOADING}>
                {/* Search opens a person here; an event on Today opens its roll. */}
                <PersonnelManager key={intentKey} initialPersonId={intent.studentId} initialEventId={intent.eventId} />
              </Suspense>
            )}
            {tab === 'ensembles'       && <EnsemblesView onNavigate={go} />}
            {tab === 'classes'         && !__ORG_PERSONNEL__ && <ClassesView onNavigate={go} />}
            {tab === 'college'         && !__ORG_PERSONNEL__ && <CollegeView onNavigate={go} />}
            {tab === 'ensembleHub' && intent.ensembleId && (
              <EnsembleHubView key={intentKey} ensembleId={intent.ensembleId} onNavigate={go} />
            )}
            {__ORG_PERSONNEL__ && HistoryView && tab === 'history' ? <Suspense fallback={LOADING}><HistoryView /></Suspense> : tab === 'directors' && (
              <DirectorsManager currentEmail={user.email} currentRole={me?.role ?? 'director'} currentRoles={me?.roles} />
            )}
          </main>

          <WriteTray />
          <NoteBurst cheer={logoCheer || panelCheer} />

          {qrOpen && <QrKitView onClose={() => setQrOpen(false)} />}
          {!__ORG_PERSONNEL__ && pushOpen && <PushAlertsPanel onClose={() => setPushOpen(false)} />}

          <DirectorSearch
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onOpenStudent={id => { setSearchOpen(false); go(__ORG_PERSONNEL__ ? 'personnel' : 'roster', { studentId: id }); }}
            onNavigate={go}
          />

          {menuOpen && (
            <div className="dir-menu-overlay" {...backdropClose(() => setMenuOpen(false))}>
              <nav className="dir-menu-panel" role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} ref={menuRef}>
                <AccountRow user={user}>
                  <button className="dir-menu-close" onClick={() => setMenuOpen(false)} aria-label="Close menu">
                    <X size={20} />
                  </button>
                </AccountRow>

                {__ORG_PERSONNEL__ ? (<>
                  {NAV_TOP.filter(i => scopedTab(me, i.id) === i.id).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      className={`dir-menu-item ${tab === id ? 'active' : ''}`}
                      onClick={() => go(id)}
                      aria-current={tab === id ? 'page' : undefined}
                    >
                      <Icon size={19} /> {label}{navBadge(id)}
                    </button>
                  ))}
                  {shellNavGroups.map(g => (
                    <div key={g.head}>
                      <div className="dir-menu-group-head">{g.head}</div>
                      {g.items.map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          className={`dir-menu-item ${tab === id ? 'active' : ''}`}
                          onClick={() => go(id)}
                          aria-current={tab === id ? 'page' : undefined}
                          title={TAB_HINTS[id]}
                        >
                          <Icon size={19} /> {label}
                          {navBadge(id)}
                        </button>
                      ))}
                    </div>
                  ))}
                  {groupAccordions.map(g => (
                    <DirNavGroup key={g.key} group={g} tab={tab} activeEnsembleId={intent.ensembleId} go={go} />
                  ))}

                  <div className="dir-menu-divider" />

                  <button className="dir-menu-item" onClick={() => { setQrOpen(true); setMenuOpen(false); }}>
                    <QrCode size={19} /> QR kit
                  </button>
                  {isOwner && (
                    <button className={`dir-menu-item${tab === 'directors' ? ' active' : ''}`} onClick={() => go('directors')}>
                      <ShieldCheck size={19} /> Admins
                    </button>
                  )}
                  {OfficeAlertsButton && <Suspense fallback={null}><OfficeAlertsButton user={user} me={me} onOpen={() => setMenuOpen(false)} /></Suspense>}
                  {__ORG_PERSONNEL__ && LibraryButton && me ? (
                    <><Suspense fallback={null}><LibraryButton user={user} roles={me.roles?.length ? me.roles : [me.role ?? 'director']} onOpen={() => setMenuOpen(false)} /></Suspense><InstallAppButton /></>
                  ) : <InstallAppButton />}
                  <AppVersionRow />
                  {isOwner && <Hub2PreviewToggle />}
                </>) : (
                  <DirMenu
                    {...menu}
                    onQr={() => { setQrOpen(true); setMenuOpen(false); }}
                    onAlerts={() => { setPushOpen(true); setMenuOpen(false); }}
                    onChaperone={() => { setAsChaperone(true); setMenuOpen(false); }}
                    onLeave={() => setMenuOpen(false)}
                  />
                )}

                <div className="dir-menu-divider" />
                <div className="dir-menu-whats-new">
                  <WhatsNewBanner audience="staff" />
                </div>
                <div className="dir-menu-divider" />

                <button className="dir-menu-item dir-menu-signout" onClick={signOut}>
                  <LogOut size={19} /> Sign out
                </button>
              </nav>
            </div>
          )}

        </div>
      )}
    </AuthGate>
  );
}
