import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import './base.css';
import './public/public.css';
import './public/look.css';
import './shared/seasons.css';
import './shared/hub2.css';
import './public/hub2Public.css';
// Every checkbox's box and every tick list's rows (#tick-lists). Before any
// screen's own stylesheet, so a screen can still size its box.
import './shared/tick.css';
// Last of the look's stylesheets: the glass re-points --pub-surface and the
// radii that hub2.css set a few lines up, so it has to win on order (#glass).
import './shared/hub2Glass.css';
import { initLook } from './public/look';
import { initHub2 } from './shared/hub2Preview';
import { initKeyboardViewport } from './shared/keyboardViewport';
import { dissolve } from './shared/hub2Dissolve';
import { changesPage } from './shared/hub2Motion';

import { PublicLayout } from './public/PublicLayout';
import { PublicHome } from './public/PublicHome';
import { PublicCalendar } from './public/PublicCalendar';
import { PublicEnsembles } from './public/PublicEnsembles';
import { PublicEnsemble } from './public/PublicEnsemble';
import { PublicLookup } from './public/PublicLookup';
import { PublicAddStudents } from './public/PublicAddStudents';
import { PublicSchedule } from './public/PublicSchedule';
import { PublicPiece } from './public/PublicPiece';
import { PublicSeating } from './public/PublicSeating';
import { PublicProgram } from './public/PublicProgram';
import { PublicEvent } from './public/PublicEvent';
import { PublicAnnouncementsPage } from './public/PublicAnnouncements';
import { PublicRepertoire } from './public/PublicRepertoire';
import { PublicAssignments } from './public/PublicAssignments';
import { PublicAssignment } from './public/PublicAssignment';
import { PublicDocuments } from './public/PublicDocuments';
import { PublicSignups } from './public/PublicSignups';
import { PublicSignup } from './public/PublicSignup';
import { PublicCheckin } from './public/PublicCheckin';
import { PublicCheckins } from './public/PublicCheckins';
import { StartGuide } from './public/StartGuide';
import { SeasonPage } from './public/SeasonPage';
import { RequiredConcertsPage } from './public/RequiredConcertsPage';
import { CampusMap } from './public/CampusMap';
import { PublicContact } from './public/PublicContact';
import { PublicAbsence } from './public/PublicAbsence';
import { PublicCopyRequest } from './public/PublicCopyRequest';
import { VanityRedirect } from './public/VanityRedirect';
import { NotFound } from './public/NotFound';
import { VANITY_SLUGS } from './shared/vanity';
import { AppError } from './shared/AppError';
import { ORG, applyBrand } from './org';
import { initPwa } from './pwa';

// ORG.features.personnel as a build-time literal (vite.config.ts `define`),
// as in DirectorApp.tsx: the object form does not constant-fold.
declare const __ORG_PERSONNEL__: boolean;
// The standalone reader (docs/fair-copy/reader-standalone.md), the same way.
declare const __ORG_STANDALONE__: boolean;

/**
 * Where a school-only page goes in a personnel org (#adult-cleanup). An adult
 * orchestra has no student records, so a schedule lookup, a class list, an
 * assignment, the concert door, a copy request or the start guide would open
 * as an empty school screen. Each of those routes below names its page for a
 * school build and this for an adult one, so an old link or a typed address
 * lands on Home. The ternaries fold at build time: a school bundle has no
 * redirect in it, and an adult bundle none of those pages.
 */
const HOME = <Navigate to="/" replace />;

// Code-split: students and parents never download the director surface.
// If a deploy replaced the hashed chunk while this tab was open (stale PWA
// shell requesting an asset the server no longer has), reload once to pick
// up the new shell instead of stranding the user on an error page.
// A standalone reader has no staff app: the fold drops its whole download.
const DirectorApp = __ORG_STANDALONE__ ? (null as never) : lazy(() => {
  const KEY = 'nwsa.chunkReload';
  return import('./director/DirectorApp')
    .then(mod => {
      try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
      return mod;
    })
    .catch(err => {
      try {
        if (!sessionStorage.getItem(KEY)) {
          sessionStorage.setItem(KEY, '1');
          window.location.reload();
          return new Promise<never>(() => {}); // reloading — never resolves
        }
      } catch { /* private mode — fall through to the error */ }
      throw err;
    });
});

// eslint-disable-next-line react-refresh/only-export-components
const MembersGate = __ORG_PERSONNEL__ && !__ORG_STANDALONE__ ? lazy(() => import('./public/MembersGate')) : null;
// Personnel org: a player's device opens their own page without downloading
// the staff app first (PersonnelEntry.tsx). The school build has neither.
const PersonnelEntry = __ORG_STANDALONE__ ? null : __ORG_PERSONNEL__ ? lazy(() => import('./director/PersonnelEntry')) : null;
// Personnel org: the staff/member shell's page colour follows the org look.
if (__ORG_PERSONNEL__) void import('./shared/personnelLook.css');
// Personnel org: the staff screens' edges and colour (personnelStaffLook.css).
if (__ORG_PERSONNEL__) void import('./shared/personnelStaffLook.css');
// The standalone reader: the reader alone, for one person with no orchestra.
// Its build hands every address to this one screen; every other build folds
// it away and keeps the routes below, byte for byte.
const ReaderApp = __ORG_STANDALONE__ ? lazy(() => import('./reader/ReaderApp')) : (null as never);

const router = createBrowserRouter(
  // The test is the bare flag and nothing else: with a runtime value beside it
  // the bundler keeps the Hub's routes, and every page they name, in the reader.
  __ORG_STANDALONE__ ? [
    { path: '*', errorElement: <AppError />, element: <Suspense fallback={<div role="status" style={{ padding: 32, textAlign: 'center', color: 'var(--pub-muted)' }}>Loading…</div>}><ReaderApp /></Suspense> },
  ] : [
    {
      path: '/',
      // Personnel org: members only (#members-gate); the ternary folds, so a
      // school bundle has neither the gate nor its chunk.
      element: __ORG_PERSONNEL__ && MembersGate
        ? <Suspense fallback={null}><MembersGate><PublicLayout /></MembersGate></Suspense>
        : <PublicLayout />,
      errorElement: <AppError />,
      children: [
        { index: true, element: <PublicHome /> },
        { path: 'calendar', element: <PublicCalendar /> },
        // One index per menu group (#one-nav). /ensembles used to list every
        // group in the school, which made it a second door to every class and
        // every college course.
        { path: 'ensembles', element: <PublicEnsembles section="ensembles" /> },
        { path: 'classes', element: __ORG_PERSONNEL__ ? HOME : <PublicEnsembles section="classes" /> },
        { path: 'college', element: __ORG_PERSONNEL__ ? HOME : <PublicEnsembles section="college" /> },
        { path: 'ensemble/:id', element: <PublicEnsemble /> },
        { path: 'repertoire', element: <PublicRepertoire /> },
        { path: 'lookup', element: __ORG_PERSONNEL__ ? HOME : <PublicLookup /> },
        // "Send to my other phone" (Hub 2.0 item 9). A published link: never rename.
        { path: 'add-students', element: __ORG_PERSONNEL__ ? HOME : <PublicAddStudents /> },
        { path: 'student/:id', element: __ORG_PERSONNEL__ ? HOME : <PublicSchedule /> },
        { path: 'piece/:id', element: <PublicPiece /> },
        { path: 'seating/:id', element: <PublicSeating /> },
        { path: 'event/:id', element: <PublicEvent /> },
        { path: 'announcements', element: <PublicAnnouncementsPage /> },
        { path: 'assignments', element: __ORG_PERSONNEL__ ? HOME : <PublicAssignments /> },
        // One assignment on its own page: instructions, the music it's on,
        // files, and the recorder, all together. `/submit` is the older
        // submit URL (already handed out on QR codes) — same page, scrolled
        // to the recorder.
        { path: 'assignments/:id', element: __ORG_PERSONNEL__ ? HOME : <PublicAssignment /> },
        { path: 'assignments/:id/submit', element: __ORG_PERSONNEL__ ? HOME : <PublicAssignment /> },
        { path: 'documents', element: <PublicDocuments /> },
        // Forms (#forms, formerly "Sign-ups"): the index, and one page per
        // form. The old /signups addresses stay mounted forever — they are in
        // announcements, QR codes and texts already sent (src/shared/formLink.ts).
        { path: 'forms', element: <PublicSignups /> },
        { path: 'form/:id', element: <PublicSignup /> },
        { path: 'signups', element: <PublicSignups /> },
        { path: 'signup/:id', element: <PublicSignup /> },
        // The concert door (#concert-checkin) — also reachable from the
        // concert card, the Home/Calendar banner, and a QR poster.
        { path: 'checkin', element: __ORG_PERSONNEL__ ? HOME : <PublicCheckins /> },
        { path: 'checkin/:id', element: __ORG_PERSONNEL__ ? HOME : <PublicCheckin /> },
        { path: 'start', element: __ORG_PERSONNEL__ ? HOME : <StartGuide /> },
        { path: 'concerts', element: <SeasonPage /> },
        // Concerts a group must attend without playing (#required-audience).
        { path: 'required-concerts', element: __ORG_PERSONNEL__ ? HOME : <RequiredConcertsPage /> },
        // Campus map is NWSA-only (hardcoded MDC Wolfson buildings) — other
        // orgs drop the route entirely (#org-config). A personnel build drops
        // the component too, so its words leave the bundle.
        ...(__ORG_PERSONNEL__ ? [] : ORG.features.campusMap ? [{ path: 'map', element: <CampusMap /> }] : []),
        // Parent→admin contact form (#parent-messages) — org-gated.
        ...(ORG.features.contactForm ? [{ path: 'contact', element: <PublicContact /> }] : []),
        // Rehearsal absence / early dismissal report (#absence-report) —
        // org-gated: a K-12 school-day bureaucracy model that assumes a
        // normal school day and an office, which doesn't fit every org.
        // A personnel org sends the address home whatever the flag says: the
        // report names a student.
        ...(__ORG_PERSONNEL__ ? [{ path: 'absence', element: HOME }]
          : ORG.features.absenceReport ? [{ path: 'absence', element: <PublicAbsence /> }] : []),
        // Ask a director for a copy of a part (#copy-requests).
        { path: 'copies', element: __ORG_PERSONNEL__ ? HOME : <PublicCopyRequest /> },
        { path: 'program/:id', element: <PublicProgram /> },
        // Vanity short links (#5) — per-org list in config/orgs/*.json.
        ...VANITY_SLUGS.map(v => ({ path: v.slug, element: <VanityRedirect slug={v.slug} /> })),
        // Anything else under the public site: a real page with a way back,
        // not the crash boundary.
        { path: '*', element: <NotFound /> },
      ],
    },
    {
      path: '/director/*',
      errorElement: <AppError />,
      element: (
        <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: __ORG_PERSONNEL__ ? 'var(--pub-muted)' : '#6b7686' }}>{__ORG_PERSONNEL__ ? 'Loading…' : 'Loading director tools…'}</div>}>
          {__ORG_PERSONNEL__ && PersonnelEntry ? <PersonnelEntry staffApp={DirectorApp} /> : <DirectorApp />}
        </Suspense>
      ),
    },
    // An invitation's address (#first-sign-in), personnel builds only: the
    // same door as /director, which PersonnelEntry moves on to after sign-in.
    // The same element in the same place, so React keeps the sign-in going.
    // Written out, not imported (FIRST_SIGN_IN_PAGE): the import moves a file
    // into the school's first download. passwordSetup.selfcheck.ts compares.
    ...(__ORG_PERSONNEL__ && PersonnelEntry ? [{
      path: '/first-sign-in.html',
      errorElement: <AppError />,
      element: (
        <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: 'var(--pub-muted)' }}>Loading…</div>}>
          <PersonnelEntry staffApp={DirectorApp} />
        </Suspense>
      ),
    }] : []),
    // Staff entry points — same AuthGate + DirectorApp as /director. After
    // sign-in, pickShell() chooses the panel from the account's roles
    // (director / applied teacher / classroom teacher / student assistant),
    // regardless of which URL they used to open the sign-in screen.
    {
      path: '/assistant/*',
      errorElement: <AppError />,
      element: (
        <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: '#6b7686' }}>Loading…</div>}>
          <DirectorApp />
        </Suspense>
      ),
    },
    {
      path: '/teacher/*',
      errorElement: <AppError />,
      element: (
        <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: '#6b7686' }}>Loading…</div>}>
          <DirectorApp />
        </Suspense>
      ),
    },
    {
      path: '/classroom/*',
      errorElement: <AppError />,
      element: (
        <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: '#6b7686' }}>Loading…</div>}>
          <DirectorApp />
        </Suspense>
      ),
    },
  ],
  // BASE_URL comes from the org's basePath (vite.config.ts); the router
  // basename is the same path without the trailing slash.
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') },
);

// The page change under the Hub 2.0 look (#hub2-motion): one liquid dissolve,
// and nothing at all with the look off. Subscribed BEFORE the app renders, so
// this runs first on every navigation (links, navigate(), Back and Forward
// alike) while the page being left is still on screen to be copied.
let here = router.state.location.pathname;
router.subscribe(state => {
  const next = state.location.pathname;
  if (next === here) return;
  const moved = changesPage(next, here);
  here = next;
  if (moved) dissolve();
});

// Org brand palette (no-op for NWSA — empty maps inject nothing).
applyBrand();
// A student's own colors (#look) and this time of year's look (#seasons),
// before the first render so they never flash. The staff shells get both
// too, stored apart from the student side (dir.look, dir.season.off).
initLook(ORG.personalize);
// The owner's on-device Hub 2.0 preview (#hub2-look). Off everywhere else,
// where it does nothing at all.
initHub2();
initKeyboardViewport();

// Offline app shell (#43) — registered after load so it never delays startup.
// When a NEW version installs under an open tab, src/pwa.ts shows a one-tap
// refresh toast instead of silently running yesterday's code.
window.addEventListener('load', initPwa);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
