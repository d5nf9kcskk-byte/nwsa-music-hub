# NWSA Music Hub

## Every session works in its own worktree (Aug 2026)

More than one Claude session runs against this repo at the same time. They
used to share the single checkout, and it failed in all the predictable ways
— in one afternoon: a session committed another session's uncommitted file
inside its own commit; a session switched the checkout onto a feature branch
and the next session's two commits silently landed there instead of `main`;
and a shared `npm run build` failed on a half-written file belonging to
nobody in the room.

**Start by calling `EnterWorktree`.** This instruction is what authorizes
that tool — it will not fire on its own. It branches from `origin/main` and
puts the session in `.claude/worktrees/<name>/`, where nothing you do can
touch another session's files or move its branch.

- Land work with `git push origin HEAD:main` after a rebase, or by pushing
  the worktree's branch and merging. **Never** switch the MAIN checkout's
  branch — another session is standing on it.
- Never `git add -A`, and never stage a file you did not edit. `git status`
  in a shared checkout lists other sessions' work too. Stage by path; when
  one file holds your change AND someone else's, stage only your own hunks
  (`git diff` → filter → `git apply --cached`).
- `ExitWorktree` when the work has landed, so `.claude/worktrees/` does not
  silt up with dead checkouts.
- Verify against the tree you are actually pushing. Testing on a shared
  checkout that carries someone else's WIP proves nothing about your commit.

## Org config / white-label (Aug 2026)

This codebase builds MORE THAN ONE deployment. `VITE_ORG` selects a JSON
file from `config/orgs/` (default `nwsa` — every existing command still
produces the NWSA site); the object is injected as `__ORG_CONFIG__` and read
via `src/org/index.ts` (`ORG`). Rules:

- Org names, brand colors, base path, contact email, ICS PRODID/UIDs,
  vanity slugs, and feature flags live in `config/orgs/*.json` — never
  hardcode a new org-specific string in `src/`; add a config field.
- The NWSA build must stay **behavior-identical and deterministic**: after
  touching the org layer, build twice with no `VITE_ORG` and confirm the
  `[sw-precache]` hash is stable, and `grep -ri asyo dist/` is empty.
- NWSA ICS values are frozen contracts (existing subscribers) — never
  change `ics.*` in `config/orgs/nwsa.json`.
- The demo org is `asyo` (Alpharetta Symphony Youth Orchestra), Firebase
  project `asyo-hub-demo`, deployed to the `asyo-music-hub` Pages repo via
  `.github/workflows/deploy-demo.yml`. Setup: `docs/demo-asyo-setup.md`.
- **AISO's site is built from `main`** (since 2026-12-03): `deploy-aiso.yml`
  runs hourly at :50 and on `gh workflow run deploy-aiso.yml --ref main`.
  **Ship AISO work by merging `claude/aiso` into `main`.** A publish by hand
  is overwritten by `main`'s next run; the by-hand steps in
  `docs/aiso-setup.md` are only for a workflow that cannot run.
- `scripts/seed-demo-org.mjs` must only ever write to `asyo-hub-demo`
  (it hard-aborts otherwise). NEVER seed `nwsa-hub` with demo data, and
  NEVER put real student data in any org's seed — demo people are fictional.
- NWSA-only modules stay NWSA-hardcoded and are feature-flagged off for
  other orgs (`features.campusMap`, `features.calendarSeed`): CampusMap,
  seedCalendar, classSchedule, the attendance-bulletin pipeline,
  import-official-calendar. Do not genericize them without a plan.
- **Personnel builds ship none of the school's people or history** (Dec
  2026, #292). Staff contacts, college classes, master-class sections, the
  campus map, the school egg and the school's What's New entries fold out on
  `__ORG_PERSONNEL__`; `buildOnlyAssets` in `config/orgs/*.json` lists files
  in `public/` that only that org's build ships. `csp.selfcheck.mjs` fails a
  personnel dist carrying a field-trip file or school names. A module loaded
  by plain Node uses `typeof __ORG_PERSONNEL__ !== 'undefined' &&
  __ORG_PERSONNEL__`. No staff push or feed doors on personnel builds (Phone
  alerts, Subscribe, My calendar; pinned in `pushAlerts.selfcheck.ts`). A
  player's own Alerts on this phone card is the one door (#player-push). Personnel
  forms are open-only (players have no roster record). The urgent banner's
  Edit is `isStaffMember()` there, since players have `directors` entries.
  On a personnel build the hidden gesture jokes in `whimsy.ts` return ''
  (NoteBurst draws nothing), the event page draws no floating action bar (the
  day sheet holds the one Add to my calendar), and an event chip has no
  ensemble monogram. `csp.selfcheck.mjs` fails a personnel dist that carries
  a joke sentence or `pub-event-actionbar`. A personnel-only prop on a shared
  element goes in a gated spread, `{...(__ORG_PERSONNEL__ ? { prop: value } :
  {})}`, never `prop={__ORG_PERSONNEL__ ? value : undefined}`: the second
  leaves `prop:void 0` in the school build and moves its hash.
- **On AISO every create the school takes without a sign-in needs one**
  (#290): `parentMessages`, `signupResponses`, `signupSlotBookings`,
  `plannedAbsences`, `copyRequests`, `assignmentSubmissions` and
  `quizSubmissions` need `signedIn()`, and `calendarViews` is `isStaff()`,
  by `scripts/gate-rules.mjs` substitution 6. The school's rules keep them
  open. A new no-sign-in create in `firestore.rules` needs a line there and a
  case in `members-gate.emulator-check.mjs`.
- **`csvValueEscape`** (`src/shared/csv.ts`) for exports with money: a plain
  number (a minus sign at most) goes out bare; everything else, handles and
  `+` phones included, keeps `csvEscape`'s apostrophe, because Excel strips
  CSV quotes before it reads a cell.

## The school's name — get this exactly right, everywhere

The school is **New World School of the Arts** ("NWSA"). It is NOT
"Northwestern School of the Arts" or any other variant. This has shipped
wrong before (the printed concert program, `src/public/PublicProgram.tsx`)
and must not happen again.

Before writing the school's full name anywhere in this codebase — code,
copy, seed data, docs — search first:
```
grep -rniE "northwestern|new world" --include="*.ts" --include="*.tsx" .
```
to confirm you're matching existing usage, not inventing a new variant.

- Full name: **New World School of the Arts**
- Abbreviation: **NWSA**
- App/brand name: **NWSA Music Hub** (formerly "NWSA Director" — that name is retired)

## Student privacy — the projection model (Aug 2026)

Decided by the director (session note, 2026-08-03; revised 2026-08-13):
student names, instruments, sections, ensemble membership, schedules, and
**grade level** are public; contacts, pronunciation, attendance, and notes
are staff-only. No opt-out system — privacy is enforced by what data
exists publicly, not per-student flags.

How it works — do not regress this:

- `students` and `rosterOverrides` are **staff-only** in `firestore.rules`
  (any allowlisted role may read; only the public projections are
  world-readable).
- The public site reads ONLY `studentsPublic` (name, preferredName,
  instrument, section, ensembleIds, status, grade — **never
  pronunciation**) and `rosterOverridesPublic` (all fields **except the
  free-text `reason`**), via `src/public/hooks/usePublicRoster.ts`.
- The field contract lives in `src/director/publicMirror.ts`. Every write in
  `useStudents` / `useRosterOverrides` / `useLessons` batches the mirror doc
  with the source doc; `scripts/backfill-public-projections.mjs` (GitHub
  Action) converges mirrors on demand.
- **A lesson's TIME is public; the rest of the lesson is not** (director's
  decision, 2026-09-01). `lessonsPublic` mirrors only `studentId`, `date`,
  `startTime`, `endTime`, `status`, `location`, `teacherName`, `instrument`,
  so a student's own `feeds/student-<id>.ics` can carry their lesson beside
  their rehearsals. This is a real widening and was chosen knowingly: that
  file is a public Pages artifact and student doc ids are already shared with
  `studentsPublic`, so who takes lessons with whom, and when, is now public.
  The mark, `gradeNote`, repertoire, notes and both parties' initials are NOT,
  and the guard is an ALLOWLIST in three places that must change together —
  `publicLessonFields()`, the `/lessonsPublic` key allowlist in
  `firestore.rules`, and `PUBLIC_LESSON_KEYS` in the backfill script. Adding a
  field to `Lesson` publishes nothing until all three say so. `lessons` itself
  stays staff-only; the private lessons Cloud Function below is unchanged.
- `scripts/generate-feeds.mjs` must only ever fetch the public projections
  for PUBLIC feeds.
  It runs unauthenticated by default; when `FIREBASE_SERVICE_ACCOUNT_JSON` is
  set it uses a service account instead (so App Check enforcement can be
  turned on without killing the feeds — docs/security-recommendations.md #1).
  The credential does NOT widen what any PUBLIC feed may read: public
  projections only.
- **The private lessons calendar is a Cloud Function, never a file**
  (#lessons-feed). It serves the staff-only `lessons` collection at
  `https://us-central1-<project>.cloudfunctions.net/lessonsFeed/<token>.ics`,
  and the unguessable token is the whole of its access control (a calendar
  app cannot sign in). Source: `functions/src/`.
  **Never publish it through the Pages pipeline.** The first attempt wrote
  `dist/feeds/lessons-<token>.ics`, and GitHub Pages IS the workflow artifact
  (`actions/upload-pages-artifact` takes the whole `dist/` tree) on a PUBLIC
  repo — anyone could download the run and take both the schedule and the
  token. `LESSONS_FEED_ENABLED = false` in `scripts/generate-feeds.mjs` is
  permanent; do not flip it, and never add a lessons file to
  `feeds/index.json`. Never log the token — workflow logs are public too.
  The function keeps the token in `feedSecrets/lessons` (staff-only), compares
  it in constant time, answers every failure with the same 404, reads names
  from `studentsPublic` rather than the staff-only `students`, and bounds its
  query window. `functions/src/lessonsFeed.selfcheck.ts` pins those guards and
  runs in `deploy-functions.yml` BEFORE any credential is written.
- Student doc IDs are RANDOM Firestore IDs, never the school-issued Student
  ID — doc IDs are effectively public (shared with `studentsPublic`, and in
  `/student/<id>` URLs and `feeds/student-<id>.ics`). The school ID lives
  only in the staff-only `schoolId` field on `students`.
  `scripts/migrate-student-doc-ids.mjs` repaired the Aug 2026 import that
  briefly violated this; keep any future importer on random IDs.
- **NEVER commit real student data** (names, grades, rosters) to this repo —
  seed/baseline rosters with real students were purged from files AND git
  history in Aug 2026. Contact info is imported at runtime from a private
  JSON file (`src/director/contactsImport.ts`), never committed.

## PWA / service worker — invariants (Aug 2026, PR #44)

The service worker is GENERATED by `vite-plugin-pwa` (config in
`vite.config.ts`); page-side lifecycle lives in `src/pwa.ts`. Do not
hand-write SW fetch/install logic. Rules that must not regress:

- **Prompt-flow updates**: a new SW installs and WAITS until the user taps
  the refresh toast. Never reintroduce `skipWaiting()`/`clients.claim()` on
  install — that puts a new SW in control of tabs running old code (the
  original bug this replaced).
- **Deterministic builds**: unchanged source → byte-identical `dist/sw.js`.
  The deploy cron rebuilds hourly to refresh ICS feeds; a
  nondeterministic SW would toast every open tab each time. Check the
  `[sw-precache]` line in the build log (contract in
  `docs/release-checklist.md`).
- **`dist/feeds/**` never enters the precache** — it's written AFTER
  `vite build` by `scripts/generate-feeds.mjs` and regenerates hourly
  (`globIgnores` + the navigateFallback denylist both enforce this).
- One-time cache migrations run in the SW's own `activate`
  (`public/sw-cleanup.js` via `importScripts`) — never from page code, which
  can execute while the OLD SW still controls the tab and needs its caches.
- The SW must keep ignoring cross-origin requests: Firestore offline is the
  SDK's IndexedDB cache, not Cache Storage.

## Firestore local cache — who gets IndexedDB (Sept 2026)

One failed IndexedDB request latches the Firestore SDK for the life of the
page: `SimpleDbTransaction.abort()` rejects with the raw browser error, the
retry path only recognises `IndexedDbTransactionError`, and the async queue's
failure is permanent — every later call throws `INTERNAL ASSERTION FAILED:
Unexpected state (ID: b815)`. A student hit that on Submit Video after the
100 MB upload had already succeeded, which is where the Storage-orphan
submissions came from. `src/director/firestoreCache.ts` is the ONE policy:

- **Public devices get `memoryLocalCache()`** — nothing on the student site
  needs offline data, and a database the page never opens cannot fail. Do not
  "restore offline for students"; that re-opens the bug.
- **Staff devices keep IndexedDB persistence** (#37 dead-zone roll; multi-tab
  per audit A8). A staff device is a browser that completed an allowlisted
  sign-in (`AuthGate` marks `localStorage`, sign-out forgets it), so the FIRST
  load after a fresh sign-in is memory-only and every later one persists.
  **An AISO player's phone counts as one, on purpose** (owner's call,
  2026-12-11): `markStaffDevice()` runs for member entries too, so the player
  page reopens offline at a venue with no signal (the `hub.memberUid` device
  mark leans on it). Sign-out purges it as for staff. Do not "fix" it to
  memory-only.
- **A latched queue reloads once** into the memory cache for that tab
  (`sessionStorage`), triggered by the SDK's single `INTERNAL UNHANDLED ERROR`
  log line via `onLog`. Never twice — a reload loop is worse than an error.

- **A SILENT hang reloads once too** (Oct 2026, the iPad incident). Multi-tab
  persistence shares one connection through IndexedDB, and iPad Safari
  freezes background tabs: with several Hub tabs open, the visible one showed
  "No ensembles yet", no My Lessons, and NO load-error strip — nothing threw.
  Closing the other tabs fixed it, which is the proof. `firebase.ts` now
  watches for a first server snapshot; after `STUCK_CACHE_MS` of VISIBLE time
  with none, it probes `firestore.googleapis.com`, and only if the network
  answers does it take the same one-shot memory fallback. The clock restarts
  on every `visibilitychange` (a frozen timer fires on wake and proves
  nothing), and a dead zone fails the probe and keeps its cache (#37).

- **Sign-out clears the cache at the next boot** (rule 5, Dec 2026): sign-out
  sets `hub.cacheClearPending` only after `signOut` resolves and before the
  clear; a refused sign-out keeps the staff mark and sets no clear mark. The
  next boot of a device that is not a staff device deletes
  `firestore/[DEFAULT]/<project>/main` through `indexedDB.deleteDatabase`
  (never the SDK's `clearIndexedDbPersistence`, which waits on Firestore's
  queue), and only when no tab holds the `hub.cacheOpen` Web Lock, which every
  persisting tab holds for its whole life. No Web Locks, no delete; a blocked
  delete waits on nothing; never a reload; only a confirmed delete or a staff
  sign-in lifts the mark.

`firestoreCache.selfcheck.ts` pins all five and runs in the deploy workflow.
Session record for rule 4: `docs/session-notes-2026-10-01-ipad-nav.md`.
Upgrading the SDK does not remove the need: no Firestore release through
12.18 changes the latch.

## Calendar feeds & filter views (Aug 2026)

- `src/shared/calendarView.ts` is the ONE definition of what a filtered
  calendar shows. The Schedule screen, the public calendar, and
  `scripts/generate-feeds.mjs` (which imports the `.ts` directly — Node
  strips types) all filter through it. Do not re-implement the filter.
- School-wide items (no `ensembleIds`) ride along with an ensemble filter;
  **academic Classes do not**, unless the type filter names them. Classes
  showing under "Symphony Orchestra" was a reported bug, not a feature.
- Every filter mix is subscribable: `feeds/view-<slug>.ics`, slug =
  `viewSlug()` hash of the filters. Common mixes are pre-built each deploy
  (`autoViewSpecs`); wider mixes are registered in `calendarViews` and built
  on the next feed refresh. **The slug hash is a frozen subscription
  contract** — `scripts/calendar-view.selfcheck.mjs` pins it.
- **Named bundles** (`src/shared/calendarBundles.ts`, configured per org in
  `config/orgs/*.json`) are curated calendars at a STABLE address
  (`feeds/bundle-<slug>.ics`) whose MEMBERSHIP is resolved on every build —
  by ensemble id and by name pattern, so a "Jazz Combo #2" created next term
  joins the bundle it matches without anyone re-subscribing. That is the one
  thing a hash-addressed view cannot do, since changing a view's filters
  changes its URL. Bundles are also defined NOT to overlap (an ensemble
  bundle drops the school-wide ride-along unless `includeSchoolWide`), so
  subscribing to several never repeats a holiday. A published slug is a
  subscription contract — never rename one.
  `scripts/calendar-bundles.selfcheck.mjs` pins both promises and runs in the
  deploy workflow.
- `calendarViews` is one of the app's unauthenticated writes (with
  `plannedAbsences`, `parentMessages`, `assignmentSubmissions`,
  `signupResponses`, `quizSubmissions`, `copyRequests`, and — only while
  `pushSettings/global.familiesOpen` is true — `pushSubscriptions`, #push) — students
  subscribing to their OWN mix is the point of the feature. It is safe only
  because of two structural guards: the doc ID is the hash of the filters,
  and the generator ignores any doc whose ID doesn't match its contents.
  Keep both if you touch either side.
- ICS text lives in `src/shared/ics.ts` and is shared with the in-app
  snapshot download, so calendar notes carry the same repertoire (free text
  AND linked pieces) either way.
- **"My calendar" is a THIRD kind of address** (#my-calendar, Sept 2026):
  per-person, token-guarded, and served by the `staffFeed` Cloud Function at
  `/staffFeed/<email>/<token>.ics`. A view is addressed by the hash of its
  filters and a bundle by a curated slug; this one is addressed by the
  PERSON, and its membership is derived at request time from their own
  `directors` doc (`resolveAssignedEnsembleIds`, patterns included) and run
  through the shared `eventMatchesView()`. Gaining an ensemble changes what
  arrives without changing the URL — the one thing a hash-addressed view
  cannot do. A function, not a file, because it also carries the applied
  teacher's staff-only `lessons`, scoped `where('teacherEmail','==',email)`.
  **`school: true` in `myCalendarView()` is load-bearing, not cosmetic**: with
  an empty ensemble list and `school:false`, `isEveryEnsemble()` is true and
  every event in the school matches, so an applied teacher — who legitimately
  has no ensembles — would be handed the whole calendar. `staffFeed.selfcheck.ts`
  pins that, and pins that one teacher never sees another's studio; it runs in
  `deploy-functions.yml`. Token doc: `feedSecrets/staff__<email>`, distinct
  from the appointments token, and its rules clause is gated on
  `isKnownRole()` rather than `isStaff()` on purpose — teachers, classroom
  teachers and assistants are exactly who it is for.
- **Booked form times ride on it too** (#my-calendar-slots, Oct 2026): every
  slot booked on a form whose `signupOwners` email is this person, through
  `appointmentVevents()` in `functions/src/appointmentsFeed.ts` — the ONE
  reader both feeds use, same UIDs. The director had subscribed to My calendar
  in Fantastical and the bookings lived only in the separate appointments
  calendar nobody knew to add. Pinned in `staffFeed.selfcheck.ts`.
- **The token feeds cache their body for 20 minutes** (#feed-cache, Dec
  2026). Calendar apps poll `lessonsFeed`, `staffFeed` and
  `appointmentsFeed` around the clock, and rebuilding on every poll cost
  about 1.1 million Firestore reads a day. `serveFeed()` in
  `functions/src/feedCache.ts` reads the token doc and compares it on EVERY
  request, and only then serves a body built on this instance in the last
  `FEED_TTL_MS` (20 minutes; staffFeed `STAFF_FEED_TTL_MS`, 60), keyed per feed and per email. So a wrong token never gets a
  cached body, a reset token revokes the old one on the next request, and a
  refusal is never cached (still `no-store`; success is
  `private, max-age=900`). The builds read only the `studentsPublic` and
  `repertoire` docs they name (`docsById`), never the whole collections.
  `feedCache.selfcheck.ts` pins it. The events window is still read whole per
  build; narrowing it by ensemble cannot be exact, since a school-wide event
  may have no `ensembleIds` field at all.
- **One-off meetings ride on `extraEventIds`** (#my-calendar-extras, Oct
  2026): the Schedule card's "+ My calendar" adds ONE event id to the
  person's OWN `directors` doc (self-update `hasOnly` list), and `staffFeed`
  adds it via `onMyCalendar()`. Never put staff on the event itself —
  `events` is world-readable and would publish who works here. It never
  widens the view; it only adds the listed meetings.
- **`assignedEnsembleIds` is the ONE answer to "whose group is this"** — it
  drives the staff named on a class/ensemble page (`assignedStaffForGroup`),
  the scoped role shells, and "my calendar". So the Directors editor must be
  able to express every group a person actually has. It could not: the picker
  offered `performingEnsembles()` to directors and the class list only to
  Classroom Teachers, so a DIRECTOR who teaches AP Theory, a college course,
  or a master class had no checkbox anywhere and their classes reached
  nothing. Fixed Sept 2026 — directors and applied teachers now get the class
  picker too, and the field is saved for applied teachers. Access-neutral by
  construction: every `firestore.rules` use of the field is gated on
  `isAssistantRole()`/`isClassroomRole()`, so ids on a director's or an
  applied teacher's doc grant nothing. **If you add a new kind of group, check
  the Directors editor offers it** — a group nobody can be assigned to is
  invisible to every one of those consumers at once.

## College and high school calendars are separate dependencies (Sept 2026, #college-hs-calendar-deps)

MDCPS (K-12) and Miami Dade College run their own academic calendars and they
do not line up — a MDCPS teacher-planning day or grading-period boundary is a
normal class day at MDC, and vice versa. `src/shared/academicCalendars.ts` is
the ONE place both calendars are defined, as two INDEPENDENTLY sourced sets:
`MDCPS_NO_SCHOOL` and `MDC_NO_SCHOOL`. Never derive one from the other, and
never let a college-facing generator fall back to the MDCPS set (or the
reverse) — that was the bug: `collegeSchedule.ts` used to reuse the MDCPS set
wholesale (labeled "college dual-enrollment students still follow many of
these campus closures"), so a dual-enrollment class went missing on every
MDCPS teacher-planning day even though MDC was in full session that day.

- **College groups depend on `MDC_NO_SCHOOL`** — `isCollegeSessionDay()` in
  `src/director/collegeSchedule.ts`, which also owns the MDC term-boundary
  logic (fall/spring start, finals, winter/spring break as date ranges, so
  `MDC_NO_SCHOOL` itself only needs holidays that fall INSIDE a term).
  Consumed by `seedCollegeProgram()` and `scripts/seed-college.mjs`.
- **High school groups depend on `MDCPS_NO_SCHOOL`** — the rehearsal/class
  generation in `src/director/seedCalendar.ts`, and the standing weekly
  lesson-time expansion in `src/director/lessonSchedule.ts` (`slotDates()`
  skips MDCPS no-school days when it expands a `lessonSlots` recipe into
  dated `Lesson` docs — see the RECIPE entry below).
- **`collegeLevel` decides, and nothing else does** (director's correction,
  2026-09-19). MDC decides college; MDCPS decides high school; there is **no
  crossover in either direction**. An MDC day off cancels the college groups
  and nothing else; an MDCPS day off cancels the high school groups and
  nothing else. In particular:
  - **College Chamber Orchestra is a college ensemble.** It follows MDC. It
    has no high school connection, and an MDCPS teacher-planning day does not
    touch it. `scripts/add-ensembles.mjs` and the `slotsForDay` entry in
    `seedCalendar.ts` used to gate its Thursday rehearsal on `MDCPS_NO_SCHOOL`
    — generating it straight through MDC's winter break while
    `collegeChamberRehearsalPatches()` patched those same doc ids against
    `isCollegeSessionDay`. Both now gate per GROUP, never per day.
  - **A master class is a high school class.** It follows MDCPS and has no
    college connection.
  Do NOT pick the dependency by where the room is, by which campus the class
  physically sits on, or by `kind`. An earlier pass reasoned from the room and
  put College Chamber Orchestra on the MDCPS calendar; that is wrong. The
  question is only ever "is this group college-level", and `isCollegeGroup()`
  is the app's ONE answer — it lives in `groupKind.ts` (re-exported by
  `utils.ts`) so Node-side code and `campusCalendar.ts` can read it without
  the org config.
- **`src/director/campusCalendar.ts` is that rule as code**, for everything
  that is not a generator. A generator knows at the call site what it is
  building; a SCREEN does not, and "Cancel the day" is the proof — it sweeps a
  whole date with no idea what is on it. `campusForGroup()` is exactly
  `isCollegeGroup` → MDC, else MDCPS. `campusForEvent()` needs EVERY group on
  the block to be a college group (a block mixing the two programs should not
  exist, so that is a fail-safe, not a rule about mixing), and an unresolvable
  group reads MDCPS, because under-cancelling is invisible and over-cancelling
  is on the review sheet. `campusForGroupId()` is the same answer for the
  SEED generators, which run from the hardcoded specs in `collegeClasses.ts`
  before any `ensembles` doc exists — `COLLEGE_GROUP_IDS` there is the ONE
  list, and the self-check pins that the two agree. `splitClosure()` is what a
  screen leads with. `campusCalendar.selfcheck.ts` pins the disagreement in
  BOTH directions (Sep 21: MDCPS off, MDC open; Dec 14: MDC's term over,
  MDCPS in session) and runs in the deploy workflow.
- **Fixing the generator does not fix the data.** The Sept 2026
  `collegeSchedule.ts` fix landed and `scripts/seed-college.mjs` was never
  re-run, so 51 college class sessions across 7 dates — every one an
  MDCPS-only closure — simply did not exist in Firestore until 2026-09-19.
  The director reported it as "you cancelled the college classes"; they had
  never been created. After changing which calendar a generator asks, re-run
  that generator (`Seed College Program` is `workflow_dispatch`, and by
  default it only adds what is missing, below) and verify against the live
  data, which is world-readable for `events`.
- **`scripts/calendar-closures-audit.mjs` is that verification**, as a command
  (*Audit Calendar Closures*, `workflow_dispatch`). It asks the live project
  whether every closure agrees with both calendars, in BOTH directions: no
  live high school block or lesson on an MDCPS closure, every college class
  present on the MDCPS-only ones, and no live college block on an MDC closure.
  Read-only, and it reads only `events`, `ensembles` and `lessonsPublic`, which
  are all `allow read`, so it prints no student names. Anonymous reads work
  until App Check enforcement; the workflow passes
  `FIREBASE_SERVICE_ACCOUNT_JSON` so it keeps working after (Nov 2026), and a
  hand run without that secret will be refused once enforcement is on.
  Findings in the FUTURE fail; findings in the past are printed and do
  not, because a stale block on a date that already happened is a record, not
  a schedule (`--since` moves that line, `--strict` fails on both). It is NOT
  in `.github/actions/self-checks`: those are pure and offline and gate every
  build, and this one needs the network and live data. Run it after a seed,
  after editing either calendar, and when setting up a new school year.
- **The college's term dates come from MDC's own published calendar and final
  exam schedule, never from the high school's last day** (2026-11-12). The
  code ended the college's spring on June 3, 2027, which is the MDCPS last
  day. It ran spring break through March 29, which is an MDCPS teacher
  planning day. It had classes on March 4, MDC's Employee Retreat. The real
  dates: the term is Jan 4 to April 30, 2027 (last day of classes and final
  exams), spring break is March 22 to 28, classes resume March 29, and
  March 4 has no classes. The three sources, all on mdc.edu and listed with
  their URLs above `MDC_NO_SCHOOL` in `src/shared/academicCalendars.ts`: the
  Final Exam Schedule for Spring 2027 (Term 2273), the Academic Calendar, and
  the 2027 holidays page. `MDC_YEAR` holds the year's two outer dates and
  `isCollegeSessionDay()` reads them. `campusCalendar.selfcheck.ts` pins each
  fact from both sides, and that every `MDC_NO_SCHOOL` date is inside a term
  (Memorial Day is an MDC holiday a month after the term ends, so it is not
  listed). On the live calendar the wrong dates had left 155 generated
  college meetings after April 30 and 7 on March 4, and none on March 29.
  - **`scripts/prune-college-sessions.mjs` (*Prune College Sessions*
    workflow) removes them.** Preview by default; it deletes only with
    `--apply` and the service account. It removes a generated college meeting
    on a day the college holds no classes, and refuses any that a person has
    touched (roll, a change note, a cancel, an edit, a roster move) or that
    has already happened. It reads `events` and the event id field of
    `rosterOverridesPublic` and nothing else. It runs only against the
    `nwsa-hub` project. Each delete carries the update time the read saw
    (`UPDATE_TIME` in `scripts/lib/hubTool.mjs`), so a meeting somebody
    cancels or edits between the read and the delete fails its batch instead
    of being deleted. Its `--selfcheck` runs in the self-checks.
  - **A college seed only ADDS WHAT IS MISSING.** `missingCollegeDocs()` in
    `collegeSchedule.ts` is the ONE decision behind `scripts/seed-college.mjs`
    (its default), the in-app "Add college program" and "Set up college
    program" buttons (`seedCollege.ts`), and the prune's "Missing classes"
    list: the groups and class meetings that do not exist, never one that
    does, and never one a combined block is holding (`changeFrom.absorbed`).
    That is how the March 29 classes get added after a prune. The old run
    merged the generator's fields over every meeting, `status` included, so a
    cancelled class came back as Scheduled. It still exists as `--overwrite`
    (the workflow's "Missing only" unticked, or `"missing_only": false` in the
    trigger file) and nowhere else. Do not give a seed a merge back.
  - **No seed creates a College Chamber Orchestra rehearsal safely.**
    `scripts/add-ensembles.mjs` and the in-app `seedCalendar()` write over
    every rehearsal that exists. The prune lists missing rehearsals apart
    from missing classes and says they need adding by hand.
  - *Seed College Program* and *Prune College Sessions* share the `hub-tools`
    concurrency group, so one never creates while the other deletes.
- **A cancelled day takes the day's private LESSONS with it.** They are in
  another collection and were never in `dayEvents`, so a cancelled Monday used
  to look empty with a violin lesson still on it. It cannot be tidied up
  afterwards either: `pendingSlotDates()` reads a week holding any lesson as
  covered, so the standing weekly time will never notice. `Lesson.changeFrom`
  is the receipt the day plan leaves — "Back to normal" restores only the
  lessons IT cancelled, never one a teacher cancelled for their own reasons,
  and a graded lesson is reported and left alone rather than rewritten. An
  MDC-scoped cancel takes no lessons at all (`LESSON_CAMPUS = 'mdcps'`): the
  applied lesson program IS the high school one — `lessonLog.ts` builds the
  official High School Lesson Log and `slotDates()` already generates every
  lesson against `MDCPS_NO_SCHOOL`. If applied lessons are ever offered to
  dual-enrollment students on MDC's calendar, `LESSON_CAMPUS` and
  `slotDates()` change together or they drift.

- **A no-school day has NO lessons — deleted, never "Cancelled"**
  (#no-school-lessons, director, 2026-11-21: "these were never going to be
  lessons this holiday week. During days off and holidays there are no
  lessons."). A Cancelled lesson on Thanksgiving reads as a teacher calling it
  off. So on any `MDCPS_NO_SCHOOL` date: `planDayChange` cancelDay emits
  `deleteLesson` (already-cancelled ones included) instead of `cancelLesson`,
  and *Remove No-School Lessons* (`scripts/remove-no-school-lessons.mjs`,
  which replaced the old Cancel No-School Lessons tool) deletes any that
  exist, lesson plus `lessonsPublic` mirror in one batch. Deleting is safe
  ONLY because `slotDates()` never generates on those dates; keep both or
  neither. A graded lesson or one with files is reported, never deleted. An
  ad-hoc closure on a normal school day (a storm) still CANCELS, so "Back to
  normal" can restore it. Pinned in `schedule-day-plan.selfcheck.mjs`.

Session record: `docs/session-notes-2026-09-19-college-hs-calendar.md` — the
director's correction verbatim, why reasoning from "where the room is" gave
the wrong answer, and the read-only audit that has to precede re-running a
seed that `set`s rather than merges.

## Change a Day: typed changes, room clashes, receipts (Nov 2026)

- **"Type what changed"** (#day-change-parse): `parseDayChange()` in
  `src/director/schedule/dayChangeParse.ts` reads one sentence into ONE
  `DayAction` — the same object a chip builds — and the screen opens the same
  review sheet on the day it names. It writes nothing. chrono-node for dates
  and times, group names plus `ORG.vanitySlugs` for groups, Locations for
  rooms. It REFUSES rather than guesses: an unknown group, a name matching two
  blocks that day, a move to another day, and every whole-day verb (those stay
  on the campus-scoped chips, #college-hs-calendar-deps). Single-block cancel
  is DayAction `cancel` (same writes as the block's Cancel sheet, no lessons).
  No model call: `DAY_CHANGE_MODEL_FALLBACK` is the named seam and stays
  `null` until a provider key and the school's vendor approval exist.
  `dayChangeParse.selfcheck.ts` pins it.
- **`roomClash`** is a `planDayChange` guard: after the plan, two live blocks on
  the same date, overlapping times, same `normalizeRoom(location)`. There is no
  rooms collection; the typed string is the room. Only clashes the plan
  CREATES are reported, and it warns rather than blocks.
- **Receipts outside Change a Day** (#change-receipts): `changeReceipt()` in
  `changePlan.ts` is what the Event form (edits, not repeats or creates) and
  `hub-calendar.mjs` `edit` add to a write that moves date, time, room or
  status — snapshot-once, like `captureOriginal`. A date move adds
  `changeFrom.date`, which `revertPlan` restores. All pinned in
  `scripts/schedule-day-plan.selfcheck.mjs`.
- **"Close a day" is Change a Day** (#close-a-day, director's call
  2026-11-04). Today's button used to sweep EVERY block on a date, on both
  campuses, and leave every private lesson standing, which is the
  #college-hs-calendar-deps mistake on a button. It now opens Change a Day
  with `closing` (a `DirNavOpts` field, so it survives the URL): the
  day-cancel buttons read "Close the high school / college / both" (a day
  with only one campus on it names that campus, never "School"), swaps and
  combines are hidden, and the action carries `closed: true`. That changes the
  WORDS only, never the writes: the note is `closedNote()` ("High school
  closed") and the one banner names the school and says "everything is
  cancelled", naming any concert outright, instead of listing every group.
  Same campus split, same lessons, same receipts, same Back to normal, all
  pinned in the day-plan self-check.

## Attending once is not membership (Dec 2026, #roster-membership)

Director, 2026-12-15: a soloist (a chorus student) came to two Symphony
rehearsals and was found on the Symphony roster, counted as a member of the
Southwood trip. "Someone attending a rehearsal once does not mean that they
are permanently part of the roster."

- **Never add a student to an ensemble's roster because they came to a
  rehearsal, soloed, sat in or subbed.** A one-off appearance is a sub-in, a
  guest or a performer on that event (`studentIds`, "Sub in", an event-scoped
  roster override), never a change to `ensembleIds` on the student.
- **Add to a roster only when the director says the student is a member.**
  Leave an unrecognised attendee off, and say so, rather than guessing.
- **When a roll or list shows someone who is on no roster, do not "fix" it by
  rostering them.** Report it. Removing a wrongly rostered student is a
  roster write, so it is made in the app (#student-data).

## Ensembles vs. classes (Aug 2026)

`Ensemble.kind` splits the one `ensembles` collection into performing groups
and classes. **Absent = `'ensemble'`** — every group that predates the field
keeps its meaning with no migration, and that default lives in exactly one
place: `isClassGroup()` / `isMasterClass()` / `performingEnsembles()` /
`classGroups()` in `src/director/utils.ts`. Never read `kind` directly.

- `'class'` — Music Theory, Jazz Theory, Music Appreciation, college courses.
  Roster, roll, assignments, documents. No repertoire library, no seating,
  never on a concert. A meeting carries `unitInfo` (unit/chapter), not
  `repertoire`.
- `'masterclass'` — also a class everywhere a LIST is shown, but its students
  play in it: a meeting picks performers (`studentIds`) and the pieces they
  bring (`pieceIds`), plus `guestPerformers` — free-text names of visiting
  players who are on no roster and must never get a student record, a feed
  entry, or an attendance mark.
- The four string master classes (`masterclass-*`) were seeded as ensembles
  before this existed. `scripts/migrate-group-kinds.mjs` stamps them by doc-id
  prefix and is idempotent; `scripts/seed-masterclass.mjs` now sets `kind`.
- "Whole Music Division" means `performingEnsembles`, not `musicEnsembles` —
  it must never sweep a theory section onto a concert.
- **College is a FLAG, not a kind** — `Ensemble.collegeLevel?: boolean`
  (dual-enrollment / Miami Dade College). `kind` decides BEHAVIOR (repertoire
  vs. unit vs. performers); college-ness decides none of it — a college course
  has the same roster, roll, units, and absence of repertoire as an in-house
  one. A fourth kind would fork every `kind === 'class'` branch for zero
  behavior difference. It is display + filtering only and never changes who may
  read anything. Read it through `groupKindLabel()` in `src/director/utils.ts`,
  the ONE spelling of "class" / "master class" / "college class" / "college
  master class", so the director list and the public class list cannot drift.
- **The public site splits ensembles from classes too** (as of this ship).
  `PublicEnsembles`, `PublicDocuments`, and the `PublicLayout` nav use
  `performingEnsembles()` / `classGroups()`; a class page leads with its
  documents and renders no repertoire and no seating. Nothing here widened
  what is world-readable — `documents` and `ensembles` are already
  `allow read` in `firestore.rules` and were before this change. The remaining
  `musicEnsembles()` calls on the public side are FILTER menus, where listing
  every group is correct.
- `scripts/../src/director/groupKind.selfcheck.ts` pins all of the above and
  runs in the deploy workflow.

## Student Assistant sign-off (Sept 2026, #approvals)

A Student Assistant's four optional capabilities (`schedule` / `repertoire` /
`signups` / `announcements`) no longer write anything. They raise a request in
`pendingActions`, a director approves it on the Approvals screen, and the write
happens then. `src/director/pendingActions.ts` is the ONE definition of what a
request is and what applying one does; `pendingActions.selfcheck.ts` pins it in
the deploy workflow.

- **Roll is never gated.** Attendance is the assistant's job and it is
  time-sensitive; a rehearsal's roll sitting unapplied until a director looks
  is worse than no gate. The `rollTaken` receipt on an event is the one thing
  an assistant still writes straight through, and `firestore.rules` says so.
- **A request carries no authority, and nothing privileged applies one.**
  Approving hands the decoded write back to the DIRECTOR'S OWN browser, which
  performs it through the same hooks a director's save uses — so the rules
  still judge the real write on its merits. A Cloud Function applying these
  with the Admin SDK would be a back door: the payload is written by the
  assistant, and admin credentials would apply whatever it said. Do not
  "simplify" it into one.
- **The gate is in the RULES, not only the app.** `announcements`,
  `repertoire`, `signupForms` and event create/delete/edit dropped their
  `assistantHas(...)` clauses in the same change — the queue is the only path,
  so a devtools console cannot walk around it. The capability still matters:
  it is what a queued request is checked against (`pendingCapabilityFor`).
- **A cleared field is encoded, not dropped.** These hooks read an explicit
  `undefined` as DELETE THIS FIELD, and `JSON.stringify` drops it — which is
  exactly the "the old value survived every clear" bug their comments describe.
  Clears ride as the `CLEAR` sentinel and decode back to `undefined`.
- **Query and rule agree**: an assistant may read only their OWN requests, and
  `usePendingActions` issues the matching `where('byEmail', ...)`. Change one
  and you must change the other.
- Adding a fifth gated collection means changing `GATED_COLLECTIONS`,
  `pendingCapabilityFor()` in `firestore.rules`, and the `runPlan` switch in
  `ApprovalsView` together — and dropping that collection's direct assistant
  write, or the gate is decoration.
- Known gap, deliberately not closed here: `storage.rules` never let an
  assistant upload, so an assistant's announcement is text and links only.
  Widening Storage to them is its own decision.

Session record: `docs/session-notes-2026-09-09-assistant-approvals.md`.

## Read-Aloud board (Oct 2026, #read-aloud)

Director, 2026-10-20: one place a Student Assistant reads announcements to
their ensemble from. Director side: Library → Read-Aloud; assistant side: a
baseline tab beside Take Roll (no capability needed).
`src/director/readAloudBoard.ts` is the ONE answer to what is on a group's
board, pinned by `readAloudBoard.selfcheck.ts` in the self-checks.

- **Announcements are read live, never copied.** A post for that group or
  school-wide (`ensembleId: null`) rides along for `ANNOUNCEMENT_WINDOW_DAYS`;
  urgent ones for as long as they are live.
- **Talking points live in `readAloudItems`**: staff and assistants read,
  staff write. Not public, no mirror. Audience is ensemble ids only; empty =
  everyone in music.
- **An assistant's point goes through `pendingActions`** as the fifth gated
  collection, gated on `EVERY_ASSISTANT` rather than a capability (reading to
  the ensemble is the baseline job). `GATED_COLLECTIONS`,
  `pendingCapabilityFor()` in `firestore.rules` and the `runPlan` switch in
  `ApprovalsView` were changed together; keep them that way.
- "Said" ticks are per device, per day, in `localStorage`. A scratch pad, not
  a record.

## Excused from a concert (Sept 2026, #concert-excusals)

Roll → Subs & Pull-outs → a student → **Excused from a concert**. Built for
religious observance (the first case: a bassist out Oct 3–4, 2026 for Shabbat
and Simchat Torah), and for medical, family and other reasons.

- **The roster effect is ordinary event-scoped pull-outs**, one per concert
  per ensemble the student plays with on it. That is the whole trick: every
  screen that already honours a pull-out drops them (event roster, Take Roll,
  Who's Out, the student's schedule and .ics). Do not add an "excused" branch
  to the resolver.
- **The WHY never rides on the pull-out.** The override's `reason` is the
  generic `EXCUSAL_REASON` because every Hub role (assistants included) reads
  `rosterOverrides`, and the public mirror carries no reason at all. Category
  and the request word for word live on `concertExcusals`, read by directors
  and applied teachers only (director's call, 2026-09-24), written and deleted
  by directors only, with **no update rule** — a record is kept as filed.
  The record, its pull-outs and their mirrors are written and deleted in ONE
  batch (`useConcertExcusals`), so there is never a pull-out without a record
  or a record without the pull-out.
- **The seating chart is never edited.** A chart is the ensemble's audition
  order and serves every concert it is attached to. The program's roster pages
  filter per concert through `removedIds()` + `seatsPlaying()`
  (`src/shared/concertRosters.ts`), so a student off Oct 3 stays seated for
  Oct 17. This applies to ANY pull-out on the concert, not only excusals.
- **The Gradebook's required-concert count** subtracts, per student, the
  concerts they were pulled from (`pulledFromEvent()` — true only when every
  ensemble they play with on it pulled them). The student's own "2 of 3"
  tally (`concertTally` function) is against a fixed semester GOAL, not
  concerts held, and is deliberately unchanged.
- `concertExcusal.selfcheck.ts` pins all four promises (and reads the rules
  file for the read clause) in the deploy workflow.

## Concerts take roll (Oct 2026, #concert-roll)

Director, 2026-10-02: concert days need a way to take attendance, because
missing a concert is grounds for failing the semester. Until then Take Roll
skipped concerts on purpose, the door check-in was on for only a few concerts
(mostly ones students attend as audience), and the Gradebook credited anyone
who performs — so a performer who simply did not show left no record anywhere.

- **`takesRoll(event)` in `src/director/utils.ts` is the list Take Roll is
  built from**: everything `takesAttendance` covers plus a non-cancelled
  concert. A SEPARATE question from `takesAttendance` on purpose — that one
  also decides what a standing rotation and a lesson conflict apply to, and a
  rotation says nothing about a performance; widening it drops every Wed/Thu
  rotator off a Jazz concert (`overrideApplies`). `concertRoll.selfcheck.ts`
  pins both halves.
- One roll per (concert × ensemble): the same `attendance` docs tagged with
  the concert's `eventId`, the same `rollTaken` receipt. No new collection and
  no rules change — the `attendance` rules and the assistant's receipt write
  never looked at event type. A concert's roll has no Lesson button.
- **`rollTarget(event)` is where every "Take Roll" button lands**: onto the
  roll when one group plays, onto that day's list when a concert has several
  (the Showcase has nine) so each director picks their own, and always with
  the date and event id. The date matters beyond concerts: the "roll was never
  taken yesterday" nudge used to open TODAY's roll.
- **"Excuse…" is the short door to the existing excusal, not a second
  mechanism.** `QuickExcusalSheet` (`schedule-changes/ConcertExcusal.tsx`)
  files exactly what the Move-a-Student form files, through the same
  `fileExcusal` hook — one batch holding the record and its event-scoped
  pull-outs — so the program, the seating page and the Gradebook follow with
  no new branch. Directors only (`canFile`) and only for a concert still to
  come (`excusableConcerts` refuses a past one: there is no seat to vacate;
  afterwards, mark Absent (Excused) on that concert's roll). Offered on the
  concert's roll and on its Roster (`EventRoster`). The note is optional; the
  long form on Move a Student stays for a full paper trail.
- **The Gradebook reads the roll for a concert that is required of the
  student** — a performer's concert counts unless it is marked Optional, an
  audience concert only when it is marked Required (`concertRequiredOf()`, see
  the Gradebook section; it used to be "only when marked Required", which left
  every performing concert out). `concertRoll()` / `rollEffect()` in
  `src/shared/ensembleGrades.ts` are the ONE answer: Absent = no credit, stays
  in the denominator; Absent (Excused) = out of the denominator, same as a
  pull-out; no mark after roll was finished = credited; roll never finished =
  exactly as before, because a roll nobody took cannot call anyone present.
  A completed pair of scans outranks an Absent or Excused mark. Marks are
  facts and count even if "Finish roll" was never pressed; only "no mark means
  present" needs the receipt. Pinned in `ensembleGrades.selfcheck.ts`.
- **Concert marks stay out of the rehearsal evidence.** `attendanceByStudent`
  skips marks whose `eventId` is a concert and `meetingsHeld` skips
  `type === 'Concert'`, so one absence is never counted twice and the rehearsal
  denominator does not grow.
- Not here, on purpose: roll for groups required to ATTEND as audience
  (`attendanceEnsembleIds` — the door check-in is that tool), and adding one
  individual performer to a concert (the event's Individual performers and
  "Sub in" already do it).

Session record: `docs/session-notes-2026-10-02-concert-roll.md`.

## A student's repertoire is what they PLAY (Sept 2026, #student-repertoire)

Being on a concert is not playing on it. `src/shared/studentRepertoire.ts` is
the ONE answer to "is this piece mine" for the student's schedule page (the
practice card, "My parts", and each event card's pieces). An audience-only
concert (`attendanceOnly`) contributes nothing; on a shared program a student
gets only pieces played by an ensemble they play with on that event (a piece
naming no ensemble is kept; a NAMED performer is never trimmed); and a work
with its own personnel chart on that concert drops a student it does not seat.
Reported by the director when a Symphony student required to hear College
Chamber Orchestra was handed its whole program to practise.
`studentRepertoire.selfcheck.ts` pins it in the self-checks.

## Required to attend, without playing (Oct 2026, #required-audience)

Students, 2026-10-26: it was not obvious when a group had to be in the
AUDIENCE for a concert it does not play (Symphony at Opera Scenes). The
requirement lived in one box low on the event page; every concert card said
only who plays. Now every `PubEventCard` carries a purple "Required to attend:"
line, the event page's hero repeats it (on a phone the card starts below the
day sheet), a group's own page lists the concerts it must attend, and
`/required-concerts` (top-level nav, beside Concert Season) lists them all as
ordinary concert cards. `src/shared/requiredAudience.ts` is the ONE reader,
pinned by `requiredAudience.selfcheck.ts`. Nothing new is stored: it reads
`attendanceEnsembleIds` / `attendanceStudentIds`, and a group that also PLAYS
the concert is never called audience. The page's "Mine" view answers through
`studentExpectation()`, so a senior an event excuses is not told to come.

## Part books on a concert (Oct 2026, #part-books)

Director, 2026-10-15: "publish books as part books somewhere on the concert
card so they can download all of their parts as one single book". A part book
is one PDF per player with every piece they play on the concert, in program
order. `CalendarEvent.partBooks` (label + link per book, in the order shown)
and `partBooksSharedUrl` (the folder) hold them; absent = no books, which is
every older event, and nothing renders. `src/shared/partBooks.ts` is the ONE
reader, pinned by `partBooks.selfcheck.ts` in the self-checks.

- **A student's own book uses the SAME matcher as a piece's own part**
  (`findPartForInstrument`), so the two can never disagree about a student's
  chair. Do not write a second matcher for books.
- **The matcher matches whole instruments** (Nov 2026). An instrument may end
  a longer word ("cello" in "Violoncello 1", "bass" in "Contrabass") or be
  plural ("Basses"), but never starts one and never merely modifies another,
  so a Bass player is never handed a Bassoon, Bass Trombone or Bass Drum book
  and a bassoonist never the Bass book. Before, plain substring matching did
  both on live cards (nine and thirteen). `partForInstrument.selfcheck.ts`
  pins it with label lists copied from those cards.
- **One rule for both answers to "is this part mine"** (Dec 2026, #288).
  `namesInstrument` in `src/shared/instrumentName.ts` (zero imports) is the
  rule for the school's `findPartForInstrument` AND AISO's `partIsMine`
  (which the `memberPart` guard asks). Two-word instruments are their own
  (`PAIRED`): Bass Trombone / Clarinet / Drum / Trumpet / Flute, English
  Horn, Alto Flute, Piccolo Trumpet, Contrabassoon, Double Bassoon, so a
  flutist is not handed the Alto Flute book. Add one there, for both, when a
  card first carries it. AISO's reading on top: a key ("in F", "B♭") is no
  instrument; a number, a mark or "and" ends a name; a bracket on a numbered
  book is that chair's doubling ("Flute 2 (Clarinet)" is the 2nd flute's), on
  an unnumbered one what else plays it. Pinned both ways in
  `memberView.selfcheck.ts` and `partForInstrument.selfcheck.ts`.
- **AISO also reads short names** (#332, Dec 2026). `SHORT` in
  `src/shared/memberView.ts`. A full stop parts two names except after a kind
  word (`KIND`: piccolo, alto, tenor, english, bass, baritone, soprano, snare
  and their short forms), where it joins, so "Tbn. Tuba" reaches both players
  and "Picc. Tpt." only the piccolo trumpet. `LETTERS` reads E.H., S.D. and
  B.D.; any other single letter and full stop ("B. Cl.") names nothing.
  `kindAfterRe()` reads "Cl. Bass" as a bass clarinet when the kind ends the
  name; it is built from `SHORT` on first use, never at module load, because a
  module-level `new RegExp` stays in the school's bundle and moves its hash.
  No lookbehind in `readLabel` (iOS before 16.4 cannot parse it). Every
  `<kind> saxophone` is its own instrument (`<kind>saxo`); "Sax" alone reaches
  every saxophonist; "Bar" is a baritone only before a sax. Never add any of
  this to `namesInstrument`. Pinned in `memberView.selfcheck.ts` and
  `ingest-bottega-set.mjs --selfcheck`.
- **Only a performer is offered their own book.** The concert card on a
  student's schedule already lists only what they play (#student-repertoire),
  so an audience-only concert shows no book link at all; the event page offers
  "My book" only when the saved student is named on the event or plays in one
  of its ensembles, never through `attendanceEnsembleIds`.
- The event page lists every book (`PartBooks.tsx`, anchor `#part-books`, one
  copy in the main column at every width); every other concert card links to
  that anchor. The Event form edits them under the concert day sheet, and
  writes the fields only when the event has books or the director adds some,
  so saving any other event writes nothing new.
- Books are not a substitute for a piece's parts: the per-piece links stay the
  source for "My part", copy requests and the piece page.

## School-day tardies vs. class attendance (Aug 2026)

Late to SCHOOL is **not** an attendance mark. The office bulletin's `TARDY`
section used to write `status: 'Late'` onto every one of a student's
ensembles, which made "arrived at the building late" and "walked into
Camerata late" indistinguishable. `mapBulletinToAttendance()` now returns
`null` for TARDY; `schoolDayTardyRows()` records it in `schoolDayTardies`
instead (doc id `${studentId}_${date}`, so re-running a bulletin updates one
record). Take Roll shows it as a chip beside the name — context, never a mark.
Staff-only, never mirrored publicly: it is attendance-class data.

## Seating charts (Sept 2026, #seating-sections / #seating-link)

A chart's `sections` array is rendered in STORED ORDER by `SeatingChartCard` —
there is no sort on the way out. That is the whole reason section order is an
editable thing: `buildSections()` seeds it in score order, but anything the
director adds afterwards is appended, and a "Violin 2" created after the fact
published below Cello and Bass on the page students read.

- **`scoreOrderRank()` in `src/director/scoreOrder.ts` is the ONE ranking**, for
  seats, sections, and jury running order alike. The editor's "Score order"
  button and `scripts/reorder-seating-sections.mjs` both defer to it (the script
  imports the `.ts` directly — Node strips types). Never add a second instrument
  spelling list; add a pattern to that table.
- **A script may reorder SECTIONS; it must never reorder SEATS.** Chair order
  inside a section is the director's audition result. The migration script is
  idempotent and skips a chart already in order, so `updatedAt` does not churn.
- **`src/director/seating/seatingLink.ts` is the ONE spelling of a chart's
  address** (`/seating/<id>`, `PublicSeating.tsx`, routed in `main.tsx`). The
  editor's copy button, the announcement a chart posts about itself, and the
  LinkPicker's Seating group all read it from there. Do not write the path out
  by hand. It lives in its own module rather than in `SeatingManager.tsx`
  because a non-component export there trips `react-refresh/only-export-components`.
- Giving a chart an address published NOTHING new: `seatingCharts` is already a
  world read and the page's names come from `studentsPublic`, the same
  projection `PublicEnsemble` uses. Keep it that way — a chart page must never
  reach `students`. (#privacy)
- **`dir-drawer-full` on a drawer OVERLAY takes it edge to edge** at every
  width, beating the ≥1024px right-pane rules in `dirShell.css` on specificity
  alone (no `!important`). Reach for it when a drawer holds a ROSTER rather than
  one decision — a whole seating chart in a 540px column pinned to the right
  edge is what it was added for. The cost is that there is no dimmed margin to
  click outside, so the panel needs its own ×/Cancel and `useModalA11y`.

Session record: `docs/session-notes-2026-09-08-seating-sections-and-links.md`.

## Who is playing at a master class (Sept 2026, #masterclass-performers)

`src/shared/eventPerformers.ts` is the ONE answer to "who plays at this
event" — the public event page, the .ics DESCRIPTION, the personal student
feed, and the student's own schedule screen all read it, or they drift.

- **The join is by the CLOCK, and by nothing else.** A booking points at a
  `slotDef` with a date and a start minute; a slot whose start falls inside the
  meeting's window is a performance in that meeting. There is no stored link
  and no new field, which is exactly why the master classes already on the
  calendar and the sign-ups already booked lit up with no migration — the
  director had already done the work once. It is also the only thing that could
  put a WRONG name on a running order, so `eventPerformers.selfcheck.ts` pins
  the containment rule and runs in the deploy workflow.
- **Bookings are joined for a `kind: 'masterclass'` group and for nothing
  else.** Sign-ups schedule lesson times, fittings and interest lists too, and
  a slot that happens to fall during a rehearsal must never make the rehearsal
  announce that somebody is playing at it.
- **An event with no start AND no end matches nothing.** Reading "no end" as
  "the rest of the day" would sweep in every later sign-up on that date. A
  missing section beats a wrong name.
- **A booked slot is its own route onto a student's schedule** — in
  `studentExpectation()` (optional `bookedEventIds`) and in the per-student feed
  in `scripts/generate-feeds.mjs`. It has to be: a student who signs up to play
  is usually NOT on the master class roster (that is what the sign-up is for),
  so neither membership nor `studentIds` reaches them, and the one event they
  personally committed to would be the one missing from their calendar. The two
  sides must keep using the same join.
- Nothing here widened what is public (#privacy). `signupSlotBookings` is
  already `allow read` — the public sign-up page greys out taken times with it
  — and each booking already carries `studentName`; `signupForms` is
  world-readable too. Named performers resolve through `studentsPublic`, never
  the staff-only `students`, and a doc id with no public record is DROPPED
  rather than printed.
- `guestPerformers` and `studentIds` on an event were write-only before this —
  saved by the Event form and rendered nowhere. They render now.
- **`icsDescription` gets performers through `lookups.performers`**, a function,
  not a field on the event: the answer is a join the event doc holds only half
  of. The sign-up confirmation email omits it (no roster to hand) and renders
  no performer line at all. The in-app snapshot download and `staffFeed` do not
  pass it yet — if you wire either up, use this module.

**Icons (#masterclass-icons).** `src/director/groupIcon.ts` upgrades a master
class from the class book to its instrument, read out of the group's own NAME
through `scoreOrderRank` — the ONE ranking table, so there is no second list of
instrument spellings and a "Flute Masterclass" created next term needs no edit.
🎻 for violin/viola, 🎸 for cello/bass (Unicode has no cello and no double
bass). A name the ranking cannot read keeps `EVENT_TYPE_ICON` rather than
guessing. `EVENT_TYPE_ICON` itself moved here from `utils.ts` and is re-exported
there, so this module reaches nothing that needs the org config and its
self-check runs without the Vite defines shim. Watch `Bass Masterclass`: the
ranking anchors the string bass as `^bass$` so Bassoon stays a woodwind, which
is why the class words come off the name before the rank is asked for.
`groupIcon.selfcheck.ts` pins all four sections and runs in the deploy workflow.

## What a student has: one module (Nov 2026, #student-day)

`src/shared/studentDay.ts` is the ONE answer to "what does this student have in
this date range": the events they are expected at (and how: performing, as a
sub, audience only), the master class slots they booked, the pieces they play
on each event, their lesson times, and the assignments due. The student page
(`PublicSchedule.tsx`) and the per-student calendar feed
(`scripts/generate-feeds.mjs`) both call it. Ask and Home's Now card must call
it too. Do not write another copy.

- **It decides nothing new.** It joins `studentExpectation`,
  `bookedPerformersForEvent`, `studentEventPieces` and the assignment rules.
  A new rule about who is expected goes in the resolver, not here.
- **Why it exists.** The feed script kept a hand copy of the page's logic
  ("plain node, no src imports") and the copy drifted three ways: it had no
  academic-class rule, it read a range pull-out with a missing date as
  open-ended where the resolver rejects it, and it matched an event pull-out
  by event id only where the resolver also matches the same ensemble's other
  meetings that day. On 2026-11-11 the live effect was one student feed
  missing 71 class meetings their page already showed.
- **Pure, and loadable by plain Node.** No React, no Firestore, no org config,
  no clock ("today" and "now" are arguments). Every relative import carries
  `.ts`, and it must never import `director/utils` (which reaches the org
  config). That is why six small rules live in the zero-import
  `src/shared/pureRules.ts`, re-exported by `utils.ts`. If this module stops
  loading under Node, the feed run fails and publishes no student calendars.
- **Public records only** (#privacy): `studentsPublic`,
  `rosterOverridesPublic`, `lessonsPublic`. It needs no staff-only field.
- **The short path is the same answer.** Only the student's own record and
  their own pull-outs are consulted, so a caller holding just those two gets
  what a caller holding the whole roster gets.
- **The feed keeps two choices of its own on purpose**: it writes events in
  fetch order (so an unchanged feed stays byte-identical), and it omits a
  cancelled lesson that the page shows struck through (#30).
- `studentDay.selfcheck.ts` runs under plain `node` in the self-checks and pins
  all of it, including that neither caller grows a copy back. It keeps the old
  page formula verbatim as its reference.
- Not switched: `DirectorSearch.tsx` `whereNow` (base membership only, by
  design a rougher answer) and `StudentDetail.tsx` (no sign-up data, its own
  sort and an 8-row cap). Moving either changes what staff see, so it is its
  own decision.

## Juries (Aug 2026) — a deliberate stub

`juries` + `src/director/juries/` exist to hold what is known as it firms up.
Every field but `name` is optional on purpose, because the date, running
order, and panel aren't settled until the juries are close. Do not grow this
into a scheduler, a scoring system, or a rubric engine without a plan.

`runningOrder.ts` is the only logic here, and it is deliberately list
arithmetic rather than process: `appendInScoreOrder()` adds a whole roster at
once (forty string players was forty typeahead searches) and
`sortIntoScoreOrder()` re-sorts, both leaning on the ONE ranking table in
`scoreOrder.ts`. Two promises it must keep, pinned by
`runningOrder.selfcheck.ts` in the deploy workflow: a bulk add NEVER reshuffles
an order the director already sequenced, and a sort loses nobody — an id whose
student record is gone moves to the end rather than vanishing from a jury. No
per-student slot times (that is the scheduler) and no marks or rubrics (that is
the scoring system); every field stays optional.

## Sign-ups (Aug 2026)

"Tell me you want to do this, and fill out the paperwork while you're here."
Built to replace the manual loop a director described: collect names → type
them into the state's system → email everyone the file → chase the signed
copies.

- `src/shared/signupEligibility.ts` is the ONE definition of who a sign-up
  reaches, and `src/shared/instrumentFamily.ts` the one instrument → family
  map (derived from `scoreOrderRank`, never a second spelling list). The
  public page, the Home/schedule alerts, and the director's "3 of 14
  responded" all filter through them. Pinned by
  `scripts/signup-eligibility.selfcheck.mjs`, which runs in the deploy
  workflow. Those two modules import with explicit `.ts` extensions on
  purpose — Node's type-stripping loader (the self-check) can't resolve
  extensionless relative imports.
- Audience has a third mode, **`'open'` (“Anyone with the link”)**: the form
  IS the intake, so there is no name to pick — the person types their own and
  the response carries **no `studentId` at all** (firestore.rules requires the
  key to be ABSENT, not blank; `signupSubmitterAllowed()`). It is the one mode
  without the roster anchor, so its brake is the same honeypot
  `parentMessages` uses — the exact-key-set rule. Nobody is “eligible” and
  nobody is “waiting” (`eligibleForSignup` returns false), so the director’s
  screen counts responses instead of “3 of 14”. Time slots can’t be offered on
  one — a booking is anchored to a student doc — and the editor refuses that
  combination, which is the only place it could be created.
- **The honeypot must never fire on a BROWSER** (Sept 2026). It did: the decoy
  was merely parked off-screen, Chrome's autofill and password managers filled
  it, the payload gained a `website` key, `keys().hasOnly` rejected the create,
  and the student got “check your connection” on every retry — forever, since
  the value never cleared. iOS Safari fills only what it can see, so the
  college-info sign-up worked on an iPhone and nowhere else. One definition
  now, `src/public/components/Honeypot.tsx`, used by the open sign-up AND the
  parent contact form, with two guards that must stay together: `.pub-hp` is
  `visibility: hidden` at zero size (autofill and password managers skip a
  field they cannot see; a bot reading the HTML still finds it), and
  `botFields()` discards a value the browser filled, detected via `:autofill`.
  Do not re-inline a bare `<input className="pub-hp">` in a form — that is the
  shape that broke. firestore.rules is unchanged and needs no change.
- **Two audiences, two predicates.** `signupShowsInAlerts()` answers “does this
  belong on the Hub home / schedule strip”; `signupShowsInIndex()` answers
  “does this list on `/signups`”. They are NOT the same question: an open
  sign-up stays off the alert strip (it targets people who aren't in the Hub)
  but must list on the index, or it exists at its own URL and nowhere else and
  a student who loses the link has no way back. The index reused the alerts
  predicate until Sept 2026, which is exactly that bug. Invite-only stays off
  both. `scripts/signup-eligibility.selfcheck.mjs` pins the pair.
- Audience is otherwise **ensembles + instrument families only** — never a list
  of student ids. `signupForms` is world-readable, and student doc ids are
  shared with `studentsPublic`, so an invite list would publish who was
  invited to what. Unrecognized/blank instruments fail CLOSED.
- `signupResponses` is the app's fifth unauthenticated write. There is
  deliberately **no public update rule** — an unauthenticated update would
  let anyone overwrite someone else's signed form. A student who comes back
  creates a second doc; `latestPerStudent()` keeps the newest. Keep it that
  way.
- **An open sign-up is an INTAKE, so it feeds the roster** (Sept 2026).
  `src/shared/signupRosterIntake.ts` is the ONE definition of what a response
  becomes: who is new, who is already on the roster, and field by field what
  each record ends up saying. College forced it — a dual-enrollment student
  reaches the school through the form and nothing else, so whatever they typed
  is the only record there will ever be, and all of it has to land. Split by
  sensitivity, not convenience: name / instrument / grade / ensembles on the
  `students` doc, and email, phone, the guardian and every free-text answer in
  `contacts` (answers under `contacts.extra`, the bucket that already exists
  to lose nothing) — because the student doc is mirrored to the
  world-readable `studentsPublic` and an address typed into a public form must
  never ride along. The plan is shown in full before any write, since a typed
  name is the only anchor an open response has. Four promises pinned by
  `signupRosterIntake.selfcheck.ts` in the deploy workflow: an import never
  REMOVES an ensemble or blanks a field, an ambiguous name resolves to NOBODY
  rather than to the wrong student, an existing guardian is never replaced by
  the one who signed (a guardian is a person, not a value — it merges by name
  or address and adds otherwise), and `status`/`schoolId` are never written
  from a response. Writes go through `useStudents`/`useContacts` so the public
  mirror stays batched with its source doc.
  A college student's YEAR is a grade: `grade` is the app's one answer to
  "what year is this person in", so dual-enrollment students carry
  `College Freshman`/`Sophomore`/`Junior`/`Senior` (`COLLEGE_YEAR_GRADES`),
  read per student from whichever question asks for it (`yearQuestionId` +
  `collegeYearGrade()`), never a flat `College` for the whole cohort. Those
  strings all START with "College" on purpose — the roster search is a
  substring match, so the cohort is still one search — and none of them
  matches the high-school branches (`startsWith('12')` for seniors,
  `startsWith('9')` for theory placement), which is correct: a college senior
  is not a graduating 12th grader. An answer it cannot read falls back to the
  plain grade rather than guessing, and the raw text stays in `extra`.
  A family is not one parent: the signature block holds ONE guardian, so the
  others arrive as questions the director wrote, and `guardianQuestion()`
  reads a label naming both a person (mother / father / guardian / parent 2 /
  emergency contact) and a detail (name / email / phone / relation) into
  another `contacts.guardians` entry. That list is already unlimited — read
  the questions, don't add a field. It under-claims on purpose: a label with
  only one of the two, or one that smells like a consent line, stays an
  ordinary answer in `extra`. `mergeGuardian()` is the ONE way an entry joins
  that list, and it never displaces anybody.
- Answers ride in ONE bounded `answersJson` string, not a map: rules can
  bound a string's length but can't reach inside a map to bound its values.
  Read it with `parseAnswers()`, which never throws.
- Signatures are typed names plus the write's timestamp. The PDF export is
  the browser's own print-to-PDF (`printViaPopup`) over an off-screen
  packet — no PDF dependency, and it's why `.dir-signup-print-host` is
  positioned off-screen rather than `display: none`.

## "Sign-ups" is called "Forms" (Oct 2026, #forms)

Director's call, 2026-10-01, landed after the Freedom Tower trip: the
section holds permission slips and registrations as well as sign-ups, so
every WORD a person sees says "Forms" (en) / "Formularios" (es). Nothing
else was renamed, on purpose: the collections stay `signupForms` /
`signupResponses`, the code stays `Signup…`, the director tab id stays
`'signups'`, the i18n key stays `nav.signups`, and the assistant capability
stays `'signups'` (it is stored on live `directors` docs). New public links
come from `src/shared/formLink.ts` (`/forms`, `/form/<id>`); the old
`/signups` and `/signup/<id>` routes stay mounted forever — they are in
announcements, QR codes and texts already sent.

- `formKind` (`src/shared/formKind.ts`) — Sign-up / Permission slip /
  Registration / Open form — is a LABEL and a starting template, never
  behavior. Absent on old forms; read it with `formKindOf()`.
- **The public list shows open forms only.** Closed and past ones are the
  archive: on the director's list under "Closed", never on the public page.

## Signing the official PDF (Oct 2026, #sign-pdf)

Some paperwork must come back as the district's OWN document — the M-DCPS
field-trip parent permission form, first for Freedom Tower 2026-10-04 — not as
answers to Hub questions (director's call, 2026-10-01: "they have to put it in
themselves, sign it themselves, and date it themselves"). `SignupForm.signPdf`
turns a sign-up into that: the public page renders the PDF
(`PdfSigner.tsx`, pdf.js legacy build for older phones), the family types on
it, signs with a finger, dates it, and `src/shared/pdfStamp.ts` stamps exactly
those marks onto the original file. Everything else — audience, deadline,
"Still waiting", roster gate — is the ordinary sign-up machinery.

- **The signed PDF is staff-only and has no URL.** It carries medical,
  insurance and phone details. `storage.rules` `/signupSignedForms/{formId}/
  {studentId}/{file}`: directors read (not assistants, not teachers), the
  director screen reads with `getBlob`, never `getDownloadURL` (a permanent
  bearer link to a minor's medical notes) — same posture as `/checkins`.
- **Upload FIRST, then the response.** A response that says submitted must
  have its form behind it, so the Storage anchor is the sign-up (exists, has
  `signPdf`, not closed) + a real student doc, and `signedPdfPath` on the
  response is pinned by `firestore.rules` to that same folder and the
  `signedPdfPathFor()` file shape. Create-only (`resource == null`): a second
  send is a second file and `latestPerStudent()` keeps the newest.
- **Not on an 'open' sign-up** — no student doc to file under; the editor
  refuses it.
- pdf.js + pdf-lib are lazy chunks kept OUT of the precache (`globIgnores`).
- Marks are PDF points from the top-left; `pdfStamp.ts` flips once.
  `pdfStamp.selfcheck.ts` pins: an undrawable name degrades a letter rather
  than losing the form, page counts survive stamping and merging.
- A sign-up can be created without a browser: `scripts/post-signup.mjs` +
  *Post Sign-up* from `config/signups/*.json` (world-readable content only).
- **Name, school ID and grade are QUESTIONS, not hand-typed** (director,
  2026-10-01): `signPdfFields` lists every spot each answer prints, so one
  answer fills both Section I and Section III. Find a blank's position with
  `pdftotext -bbox` and confirm it by stamping and rendering with `pdftoppm`
  before shipping. The school ID lands only in the staff-only PDF, never on
  the response doc. Signature then date, and the signer hands over to Date
  after each signature.
- **Emergency contacts and medical notes are `signPdfQuestions`** (field
  `source: 'question'`), which print onto the PDF and are stored NOWHERE else
  — never in `answersJson`, which assistants and applied teachers read. Keep it
  that way: phone numbers and a child's medications belong only in the
  directors-only signed PDF. `required`, `oneOf` (at least one of a group — the
  three phone numbers) and `extra` (the optional fold) are the whole grammar.
  A field with `maxWidth` shrinks a long answer to its blank
  (`fitTextSize`, same math on screen and in the stamp).
- **The emergency-contacts spreadsheet reads the PDFs** (`pdfFieldRead.ts`,
  `signups/emergencyContacts.ts`), in the director's browser, because the
  answers are stored nowhere else. Do not "fix" it by saving the answers to
  Firestore — that is the copy the design avoids. It subtracts the blank
  form's own text, then assigns each run to the blank on its line; a blank
  ends where the next one on its line starts. `pdfFieldRead.selfcheck.ts` is
  a real stamp → pdf.js round trip.
- `highSchoolOnly` (groups mode) drops `College …` grades via
  `isCollegeGrade()` in `signupEligibility.ts` — the district form is not for
  the dual-enrollment students in a mixed ensemble.
- **The Storage bucket needs a CORS policy** (`config/storage-cors.json`,
  *Set Storage CORS* workflow) or every in-browser Storage download (getBlob,
  fetch) silently hangs: the SDK retries a CORS refusal as a network blip for
  two minutes. That was "Open signed form" stuck on "Opening…". CORS grants no
  access; storage.rules still does.

## Field trip arrivals (Dec 2026, #trip-arrivals)

The Chaperone shell (`src/director/chaperone/ChaperoneApp.tsx`) shows ONE
roster per field-trip form: everyone the form is for (`eligibleForSignup`),
alphabetical, a check once their form is in, "Open form" (getBlob, never a
URL), and an "Arrived" box. The box is a HEAD COUNT, not the roll: it writes
`tripArrivals/{formId}_{studentId}` (`hooks/useTripArrivals.ts`) and never
`attendance`, and nothing reads it for grades. Rules: chaperone or
`canManageSignups()` reads, creates and deletes; no update (untick deletes);
exact keys `formId, studentId, arrivedAt, byEmail`, id pinned to its fields,
both ids must exist, `byEmail` is the signer. No public read, no mirror.
`isChaperoneRole()` is checked FIRST on purpose: chaining many role helpers
hits the rules evaluation limit and an error reads as deny.
`scripts/trip-arrivals.emulator-check.mjs` proves it (switch off and on) in
`rules-checks.yml`. Fixtures: `?role=chaperone`.

**Going home with a parent** (#trip-pickups, Dec 15 2026, the Southwood
concert: families who got the principal's special-permission form collect
their child there instead of the bus back). Each row also has a "Parent
pick-up" box, and a "Not on the bus back (N)" card at the top names who, so
the head count on the bus matches. It is `tripPickups/{formId}_{studentId}`:
the SAME rules as `tripArrivals` with `markedAt` in place of `arrivedAt`
(`useTripPickups` shares `useTripMarks` with the arrivals hook). A head-count
note, not a record of consent: the signed form stays with the principal, and
the page marks nobody on its own. Who is marked is entered in the app, never
in a file: this repo is public (#student-data). The emulator check asks every
answer of both collections.

## Roles & Firestore rules — invariants (Aug 2026, PR #44)

- **The `teacher` role is the Applied Teacher** (Aug 2026) — a private
  studio/instrument teacher, scoped to their OWN assigned students: those
  students' lessons, the grades on those lessons, and scheduling for them.
  NOT a classroom theory teacher (that's a director). The label reads
  "Applied Teacher" everywhere; the **stored value stays `'teacher'`** and
  must not be migrated — it's the `role` field on live `directors/{email}`
  docs, compared by name in `isTeacherRole()`/`isKnownRole()` and in the
  loginEvents/activityLog rules. Renaming it means a data migration plus a
  window where the rules accept BOTH strings, i.e. widening the closed set.
  Role words live in `STAFF_ROLE_LABEL` (`src/director/types.ts`) — the one
  place a future rename touches.
- **Lesson grades live on the `Lesson` doc**, not a grades collection
  (`grade` + `gradeNote`; marks and the term average in
  `src/director/lessonGrades.ts`, pinned by `lessonGrades.selfcheck.ts` in the
  deploy workflow). A lesson is already scoped to exactly one applied teacher,
  so the grade inherits that scoping and there is no second query/rule pair to
  keep in agreement. Don't split grades into their own collection without
  redoing the `where('teacherEmail', ...)` treatment on both sides.
  **The grade is a whole number 0–100** (director's call, Sept 2026 — the
  paper log's column is numeric and the district gradebook is a percentage).
  `lessonGradeValue()` is the ONE reader; anything it can't read — blank, a
  fraction, or one of the A–F letters this replaced — is IGNORED rather than
  scored as a zero, which is the only reason retiring the letters didn't turn
  every old lesson into a failure. Live docs graded before the change still
  hold letters and the log flags them "re-enter as a number"; there is no
  migration script, on purpose (only the teacher knows what the letter meant).
- **The family email is never a side effect of saving** (director's call,
  2026-09-03 — "that may become automatic in the future, but not right now").
  `enqueueLessonLogMail()` is called from a teacher's PRESS and nowhere else;
  a save only offers. `Lesson.logMailedAt` records that a line went out, so
  the row can say "Emailed Sep 3" instead of leaving a teacher to guess and
  double-send. If you ever wire this to a save path, that is the regression.
  The press writes `lessonLogMailQueue`; the `lessonLogMailSend` Cloud
  Function turns that into a `mail` doc for the Trigger Email extension —
  **not** the Power Automate flow the old runbook described, which was never
  built (`docs/lesson-log-email.md`). That queue doc is written by a
  signed-in teacher who controls every field on it, `recipients` included, so
  the function trusts NOTHING in it but `lessonId`: content comes from the
  stored lesson, addresses from `contacts/{studentId}`, and
  `queueRequestOk()` makes the lesson agree with the student the rules bound
  the request to. `mail` stays denied to every client.
- **Files on a lesson are staff-only, and the email link expires**
  (#lesson-attachments, Nov 2026, Hub 2.0 Phase 4). A teacher attaches up to
  three PDFs, pictures or audio clips to a log line. `Lesson.attachments`
  holds `{name, path, contentType, size}`; `src/director/lessonAttachments.ts`
  is the ONE definition (zero imports, the function loads it bare).
  - Storage `lessonAttachments/{lessonId}/{file}`: read and upload only by
    that lesson's own teacher or a director, anchored on the `lessons` doc
    existing (the `/absenceExcusePhotos` shape), 50 MB, PDF/image/audio,
    create-only, and `teacherEmail` metadata that must match the lesson so
    the owner can still delete the files after the lesson doc is gone. No
    public read and no download URL ever: the app opens a file with getBlob.
  - `lessons` has no key allowlist, so `lessonAttachmentsOk()` in
    firestore.rules is the one shape check: three slots, four keys, and each
    PATH pinned to `lessonAttachments/<that lesson>/`. That pin matters
    because the function signs whatever path the doc names; the function
    re-checks it (`attachmentsToSign`). Raising the three means editing the
    rules' per-slot checks too.
  - `attachments` is in NONE of the three public lesson allowlists and must
    never be. `lessonAttachments.selfcheck.ts` pins all of this.
  - The family email (still only on the teacher's press) gets one link per
    file: a **v2 signed URL, 30 days**, made by `lessonLogMailSend` through
    the Admin SDK (`signedUrlOptions`; v4 cannot outlive seven days). Never a
    Firebase download token. Signing needs the functions runtime service
    account to hold **Service Account Token Creator on itself**
    (`iam.serviceAccounts.signBlob`); without it the file is left out and the
    email says to ask the teacher. Do not "fix" that with a permanent link.
    The mailto fallback carries no link (no signer in the browser).
  - Deleting an attachment deletes the object after the save; deleting the
    lesson deletes them when the undo window lapses (`deleteStoredPaths`).
  - My Lessons opens with "This week: N lessons, M to log"
    (`thisWeekCounts()` in lessonLog.ts), counted from the lessons the screen
    already loads.
- **The whole paper form is on screen** (#applied). `src/director/lessonLog.ts`
  holds the per-lesson blanks; the ONCE-A-TERM ones (Jury Repertoire List, the
  three signature lines) are a `LessonLogSheet` in `lessonLogSheets` on the
  teacher's own `directors/{email}` doc — same home and same reason as
  `lessonSlots` below — keyed by `sheetKey(studentId, schoolYear, term)` so
  Fall and Spring are separate sheets, as on paper. Adding a key there means
  adding it to the `hasOnly([...])` self-update list in `firestore.rules` in
  the SAME change, or the write silently starts failing. The log form is a
  full PAGE, not a drawer, because the term's earlier rows must stay on screen
  above the row being written (`logRowsWithDraft()`); don't put it back in a
  drawer.
- **A weekly lesson time is a RECIPE, not a lesson** (Sept 2026).
  `lessonSlots` on the teacher's own `directors/{email}` doc holds one
  `{weekday, startTime, endTime, location?}` per assigned student — beside the
  `assignedStudentIds` it qualifies, so there is no new collection and no
  second query/rule pair. `src/director/lessonSchedule.ts` expands it into
  ordinary dated `Lesson` docs and nothing downstream knows a slot existed.
  Three promises pinned by `lessonSchedule.selfcheck.ts` in the deploy
  workflow: a date that already has a lesson is NEVER re-created (cancelled
  ones included — re-creating one would silently undo the teacher's
  cancellation), the weekly walk is bounded, and generation skips MDCPS
  no-school days (`MDCPS_NO_SCHOOL` in `src/shared/academicCalendars.ts` —
  see #college-hs-calendar-deps above). It changed from "generates every
  matching weekday, the teacher cancels the handful that don't happen" once
  the app had a real MDCPS calendar to check against (Sept 2026) — a lesson
  landing on a holiday was a bug, not a feature, once skipping it was
  possible. It still deliberately does not auto-create `rosterOverrides` for
  conflicts with OTHER events (rehearsals, sectionals) — it reports the count
  and the teacher confirms each pull-out, which is what tells the ensemble
  director.
- Roles are a CLOSED set enforced by `isKnownRole()` in `firestore.rules`
  (owner / director / teacher / classroom / assistant; a doc with no `role` =
  legacy director). Adding a new role means deliberately updating that helper and
  the role's specific rules — until then the new role can access nothing
  beyond its own `directors/{email}` doc. Never gate a collection on bare
  `signedIn()`.
- Every allowlist check requires `email_verified` (incl. the directors
  self-service paths via `verifiedSelf()`). Keep it that way if another
  sign-in provider is ever added.
- **Rules auto-deploy** (since Aug 2026). The *Deploy Firestore & Storage
  rules* workflow ships **both** `firestore.rules` and `storage.rules` on
  every push to `main` that touches them — and, since the demo was set up,
  `firestore.rules` to `asyo-hub-demo` as well (skipped when
  `ASYO_SERVICE_ACCOUNT_JSON` is absent). Rules are no longer per-project
  hand work for ANY org. Storage runs as its own step after
  Firestore, so a Storage failure can't take the Firestore deploy with it —
  that was the bug that kept Storage out of this workflow while the project
  was on Spark and had no bucket. To deploy by hand anyway:
  `firebase deploy --only firestore:rules,storage`. AISO's rules deploy in
  their own job (`deploy-rules-aiso`). firebase-tools is pinned in every
  deploy (rules 13.35.1 on Node 20, functions 15.39.0 on Node 22, emulator
  checks 15.28.1). `deploy-aiso.yml` publishes from a separate job and fails
  on an empty Firebase setting.
- **The rules are compiled on the real service before every deploy**
  (#rules-compile, Dec 2026). The `rules-compile` job in `rules-checks.yml`
  runs `firebase deploy --dry-run --only firestore:rules` for
  `firestore.rules` on `nwsa-hub` and `firestore.aiso.rules` on
  `aisymphony-hub`, on rules pull requests, by hand, and as part of the rules
  deploy's first job (`secrets: inherit`). The emulators do not apply the
  service's compile limits, so passing them does not prove a ruleset deploys.
  "Ruleset is too complex to compile" has come from the service itself: on
  Dec 11 it refused the school's unchanged file twice, then compiled it every
  time 15 minutes later. Re-run before shrinking the rules. A file refused on
  every run is over the limit; the error's own advice is to move helpers into
  the match blocks that use them. AISO's file is the bigger one (about 3.1 s
  to compile, against the school's 2.3 s).
- Sign-out must keep purging the Firestore IndexedDB cache
  (`AuthGate.handleSignOut`: flush-with-consent → `signOut` → `terminate` →
  `clearIndexedDbPersistence`) — staff caches hold grades, contacts,
  attendance, and notes (audit S7).
- **Query and rule must agree**: rules match per document, so a scoped read
  rule only works if the app's query asks for the same subset. A Teacher may
  read only their OWN `lessons`, and `useLessons.ts` issues the matching
  `where('teacherEmail', ...)` query — change one and you must change the
  other, or the listener errors for that role.
- `rosterOverridesPublic` is pinned to an exact key allowlist mirroring
  `publicOverrideFields()`. Adding a field to `RosterOverride` means adding it
  to `firestore.rules` in the SAME change, or the mirror write starts failing.
- `loginEvents` / `activityLog` verify the claimed `role` against the
  directors doc; `name` is display-only and must never gate access.
- Storage: staff uploads are capped at 50 MB, and student video submissions
  are capped at the assignment's own `maxVideoSizeMB` (read across services
  from the assignment doc). `src/director/storageCleanup.ts` deletes objects
  when the record pointing at them goes away — after the save for
  replacements, and only once the undo window lapses for undoable deletes.
- Deferred security work is tracked in `docs/security-recommendations.md`;
  the session record for all of the above is
  `docs/session-notes-2026-08-04-pwa-hardening.md`.

## Each listed person is tied to their own Google account (Nov 2026, #google-binding)

The Directors list names people by address. The server records, on each
entry, which sign-in account is that person's: `googleSub` (Google's own id
for them), `boundUid` (the one Hub sign-in account that goes with it),
`boundAt`, and `passwordSet` (for #password-sign-in; always false here).

- **Only `bindGoogle` writes the record** (`functions/src/googleBinding.ts`),
  and only from the token GOOGLE signs at a real Google sign-in
  (`googleIdToken.ts`: Google's keys, issued for one of this project's
  sign-in clients AND to that same client, a verified address that is the
  listed one). Neither file that does that check reads an environment
  variable, so nothing outside can switch it off. It reads "verified" from
  nowhere else. It
  never creates an entry and never moves a record to a different Google
  account. The app sends that token along; it never writes the record.
- **The account it records is always a FRESH one** (`freshAccount.ts`): a new
  account is made, the attach step is proven on it, and only then is the
  account the caller arrived on deleted and the address moved over. (A
  failure after that point leaves the person with no account until they
  sign in again, which puts it right.) The same
  Google sign-in then opens the fresh one, so there is no second pop-up. Do
  not "save a step" by recording the account the caller is already on: the
  fresh account is the mechanism, and `googleBinding.selfcheck.ts` fails if
  it goes. Nothing in `src/`, the rules or the functions keys data on a
  sign-in account's id; the browser's queue of unsent changes does, which is
  why the app lets it empty first and why other devices must sign in again.
- **One request at a time per person** (`entryLock.ts`, `signInLocks`, which
  no rule matches). Everything that reads or changes the account or the entry
  happens under that claim. A claim carries an id of its own and a request
  lets go of ITS claim only; one left by a crash, or dated in the future, is
  ignored after a minute.
- **No browser may set or alter the record, the Owner's included**
  (`bindingGuard()` in `firestore.rules`, pinned word for word by the
  self-check). The Owner may only REMOVE it from someone else's entry
  (Directors screen, Reset). `addDirector` carries an existing entry's record
  along unchanged, so re-adding a listed address does not clear it
  (`BINDING_KEYS` in `useDirectors.ts`). *Fix One Field* refuses `directors`,
  `serverConfig` and the server's other collections.
- **The app asks in ONE place**, `recordWith()` in `AuthGate.tsx`, straight
  after a Google sign-in. A person the rules already let in is never blocked:
  they get a note with "Confirm now" and "Later", and after two tries that
  did not finish the note stays away until the Hub is next opened. Only when
  the rules refuse the session is there a "One more step" screen.
- **The Hub offers to confirm only where the server step exists**:
  `features.googleConfirm` in `config/orgs/*.json`, true for NWSA only. The
  demo sites have founding addresses and no Cloud Functions, so there the
  note could only fail.
- **Every listed person is asked** (`ASKS_SERVER` in `AuthGate.tsx`). On
  the first live run only the founding address was asked and recorded; that
  condition was removed from the app and the server TOGETHER, and the
  self-check now fails if it comes back on either side: once the sign-in
  rules are in place, a person whose Hub never offers to confirm could
  never get their file access back. `docs/google-binding.md` has the steps,
  what a person sees when it worked and when it did not, and the stop button
  (delete the `bindGoogle` function in the Google Cloud console: a revert
  does not remove a deployed function).
- **It goes live in steps, on purpose**: the Owner alone, then everyone, then
  the sign-in rules with the requirement switched off, then the switch. The
  service worker holds a new app version until the person taps Refresh, so a
  phone on an old copy would be locked out the moment a stricter rule took
  effect. None of the steps on a concert day.
- **`honouredSignIn()` is the test, in three places that change together**:
  `firestore.rules`, `storage.rules`, and `functions/src/staffToken.ts`. A
  Google sign-in is honoured only when the session is on the account the
  entry names (`boundUid`) and that account has the entry's Google identity
  (`googleSub`); anything that is not a Google sign-in is refused; a new way
  of signing in gets a clause on purpose or gets nothing. Every gate calls
  it: `signedIn()` and `verifiedSelf()` in `firestore.rules` (the only two
  places that file reads a token for access; every role helper goes through
  `hasRole()`, which asks `signedIn()` first), the five staff helpers in
  `storage.rules`, and `staffFromIdToken()` in `functions/src/index.ts`, the
  ONE place a function may call `verifyIdToken` to learn who is asking
  (`bindGoogle` aside, which is what makes the record). Each such function
  checks the ROLE straight after, because an unlisted caller comes back with
  no entry rather than refused.
- **Firestore requires the record only once a server-only switch is on**
  (`serverConfig/signIn.googleTieRequired`, written by
  `scripts/require-google-ties.mjs` and nothing else; no client can write
  `serverConfig`, and only the Owner can read it). It is data and not a line
  of the rules for two reasons. This SAME `firestore.rules` is deployed to
  the demo projects, which have no Cloud Functions and so can never make a
  record: with no such document they work exactly as before. NEVER set it
  for a demo project. And turning it on or off is one write, instant and
  reversible, with no rules deploy. The bound clause comes first in the
  rule, so a bound person never costs a read of the switch. Even with the
  switch OFF, a sign-in that is not Google's is refused on a listed address.
- **"Confirmed" has ONE meaning**: the entry names an account (`boundUid`)
  and either a Google identity (`googleSub`) or `passwordSet === true`. The
  switch script (`isConfirmed` there) and the Directors screen
  (`isConfirmed` in `useDirectors.ts`) both use it. Turning the switch on
  counts EVERYONE listed, so an unused entry makes it refuse; remove the
  entry rather than forcing it. Player entries (roles exactly `['member']`,
  #member-sign-in) are not counted: they sign in with a password and the
  Directors screen does not list them. The school has none.
- **The switch runs for AISO too** (Dec 2026): *Require Google Ties* takes a
  project (`nwsa-hub`, the default, or `aisymphony-hub`). AISO's run uses
  AISO's own key with `EXPECT_PROJECT`, and aborts if the key is for any
  other project. It, and *Deploy AISO functions*, refuse to run from
  anything but `main`.
- **Storage and the functions always require the record, with no switch.** A
  Storage rule may look at only two Firestore documents and these already use
  both, and both exist only for the school's project. So a person with no
  record can neither upload nor open staff-only files until the app has had
  the record made. The three copies are NOT word for word the same;
  `staffToken.selfcheck.ts` pins each one.
- **The switch workflow's log says nothing about the result**: not whether
  the requirement is on, not how many people have no record. The choice is
  read from the run's event file (a step's environment is printed in the
  log), the script prints one fixed line, and the result goes to
  `serverConfig/signIn.lastRun` for the Owner's Directors screen. Its
  `clear-owner` mode is how an Owner who cannot get in is put right; never
  through *Fix One Field*, which refuses that collection.
- **A hand-made test token must be a Google sign-in on the account its entry
  names** (`firebase: { sign_in_provider: 'google.com', identities: {
  'google.com': [...] } }`, with `googleSub` and `boundUid` on the entry), or
  the staff rules refuse it (Storage and the functions always; Firestore
  once the switch is on).
- `scripts/sign-in-accounts-audit.mjs` (*Audit Sign-in Accounts* workflow)
  answers, in one word, whether every sign-in account is what the Hub
  expects. It prints OK or REVIEW NEEDED and never an address: this repo's
  logs are public. Which accounts, and which listed addresses have no sign-in
  account yet, go to `serverConfig/signInAudit`, which the Owner's Directors
  screen shows.
- **The checks run before every rules deploy AND every functions deploy**
  (`rules-checks.yml`, the first job of `deploy-rules.yml` and of
  `deploy-functions.yml`, and on pull requests that touch the rules):
  `googleBinding.selfcheck.ts` and `staffToken.selfcheck.ts` (also in
  `.github/actions/self-checks`), then two emulator checks that ask the
  REAL rules: `scripts/google-binding.emulator-proof.mjs` (real sign-ins,
  every role, all three gates) and the `visitor` mode of
  `scripts/rules-verdicts.emulator-check.mjs` (with the requirement on, a
  listed person with no record gets exactly what an unlisted Google account
  gets). The self-checks compare the rules word for word, which catches a
  regrouped condition; only the emulator checks can see a rule elsewhere
  that lets the same thing through another way. `googleBinding.selfcheck.ts`
  also pins that these wirings stay. That script's `record` and `compare`
  modes show what a rules change moved against `main`; use them for the
  next rules change too.

## Players sign in by invitation (Nov 2026, #member-sign-in, personnel orgs)

AISO's players (not staff) sign in with their own email and password; staff
keep Google. PR #244's staff password work, ported to MEMBERS only.

- **A player is a Directors entry `{ roles: ['member'], personnelId }`**, the
  chaperone pattern: a closed role NOT in `isKnownRole()`, so a member reads
  their own entry and nothing else in firestore.rules. `roles` is exactly
  `['member']` (`isMemberEntry()`), so a member entry can carry no staff role.
  Staff (Owner/Director) create one from Personnel (`memberEntryOk()`: that
  shape only, tied to a `personnel` row that exists, no binding keys), list
  member entries only (`where('roles','==',['member'])`, query and rule agree),
  and delete them. A member edits nothing on their own entry.
- **The password arm of `honouredSignIn()` is for member entries only**, in
  firestore.rules, storage.rules and `functions/src/memberToken.ts`: the bound
  account, `passwordSet === true` (only the personnel org's passwordSetup
  writes it). A password on a staff entry is refused everywhere. The school
  has no member entries, so its verdicts do not move (proved with
  `rules-verdicts.emulator-check.mjs` record/compare: 5,445 verdicts, 0 moved).
  `functions/src/staffToken.ts` is NOT changed: staff functions never honour
  a member, and the school's functions bundle stays byte-identical.
- **Members get NO read on the pay tier.** `personnel.notes`, `contracts.notes`
  ("never shown to the signer") and `payments.note` are the personnel
  manager's, and a rule cannot hide a field. A player's own row, contracts and
  payments come from the `memberHome` function through ONE projection,
  `src/shared/memberView.ts` (allowlists pinned by its self-check). Never
  loosen a pay-tier read rule for members.
- **Parts are staff-only Storage; a player's own parts come from a function**
  (#parts-guard, Dec 2026). `members/parts/<pieceId>/<file>` (the path
  `scripts/ingest-bottega-set.mjs` writes) is `allow read: if isStaff()`, no
  client writes. A member rule cannot be per chair (two-document limit, label
  matching is word work) and Storage `read` includes LIST, so the old
  member-read rule let any player list and download every rental part. The
  `memberPart` function (personnelIndex.ts → `functions/src/memberPart.ts`)
  takes `{ path }` with the member's Bearer token, asks `partAllowed()` in
  `src/shared/memberView.ts` (the path must be one of the piece's posted
  parts under `members/parts/<pieceId>/`), and answers the PDF bytes
  (refused over 9 MB: a 1st gen response is capped at 10 MB). The ingest and
  `member-parts check` refuse a part over `MAX_PART_BYTES`; the ingest
  accepts any Firestore card id and refuses a part no roster seat reaches
  unless `--unmatched`; `newzik-sync` replaces a Newzik part whose sha256
  changed, keeping each remaining page's id by page number. Never a
  download URL. Staff, including the Musician view preview, keep reading
  Storage directly. Pinned by `memberView.selfcheck.ts`,
  `passwordSetup.selfcheck.ts` and the member-sign-in emulator proof. Deploy
  order: functions FIRST, then storage rules, or players lose their parts in
  between.
  **Only the concerts a player is CALLED to** (Dec 2026). `partAllowed()` is
  `pieceParts()`, the SAME function MemberApp's "My parts" and each
  concert's part book call, so the page never lists a part the guard refuses
  and the guard never serves one the page does not list. Calls are
  `calledIds(contracts, service, events)` over the player's contracts as
  `memberView` reads them (Draft and Void call nobody), for events from today
  to `callsUntil(today)`, less any that is over (`isOver`). Page and function
  share ONE clock, `orgClock(ORG.timezone)`, never the device's. A piece is
  on a call when either side links them (its `eventIds` or the call's
  `pieceIds`). Each called concert is asked on its own, with its own seats,
  principals and part changes; a part is theirs if it is theirs on any, so a
  part change governs its own concert only. Rehearsals count only for a
  piece on no called concert, by the roster seat. No call, no part: there is
  no roster-seat fallback. `servePart` reads `concertPersonnel` for the
  called services only (`getAll`).
  **Every called player may read the score, view only** (#study-scores;
  Grant, 2026-12-19). `pieceParts()` gives a player who does not conduct the
  call every score of a piece on their calls, marked `study`, so `partAllowed()`
  serves it on the same calls and window as their parts (a live contract that
  calls them, until the last such call is over) and refuses it after. A study
  score is never in My parts' list, a part book, the offline download, a
  setlist or the Library: `partsOn` drops it and `studyScores` lists it apart,
  only where the in-app reader is (`READS`). `openScore` asks the Hub at every
  open and never calls `putPart` or `rememberOpen`; `memberPart` answers
  `Cache-Control: private, no-store`. The reader's `viewOnly` hides the File
  group (Save, Print, Share), makes Cmd/Ctrl+P do nothing and blocks the
  right-click menu, and member.css prints a blank page and blocks the iPhone
  long-press save. "Score + <part>" opens `StudyView.tsx`: the score and the
  player's own part in two panes (columns when wider than tall, rows when
  taller), each with its own page turn and zoom, view only the same way. A
  screenshot cannot be stopped, and the bytes reach the browser, so this keeps
  honest players honest; it is not DRM. Hire material is still refused
  (`rightsBlock`). Pinned in `memberView.selfcheck.ts`,
  `passwordSetup.selfcheck.ts`, `playerPage.selfcheck.ts` and
  `member-sign-in.emulator-proof.mjs`.
  **Every program piece has a row in My parts** (#324, Dec 2026).
  `pieceState()` in `member/playerPage.ts` is the one answer: parts (from
  `pieceParts`), "Parts not posted yet" (no file with role `part`; a score
  alone is not posted), or "No part for your chair" with a link to Messages.
  Never "tacet". A piece's folded row in My parts says it in a word
  (`PIECE_MARK`), and the staff card's Parts tab uses the same answer. There
  is no Program card (folded into My parts, Dec 19). An open piece shows only
  what a player plays from: its parts, the score, "Also on", the state line
  and a principal's `SectionChairs`; no notes and no Share (Grant,
  2026-12-19: "No one needs to know any of that stuff"). The contract card's pay breakdown is the staff `CompensationTable`
  with `player`, drawn from the `memberHome` projection alone (pinned field by
  field in `contractSheet.selfcheck.tsx`); there "Total" vs "Estimated total"
  is `isFlatFee()`. Without `player` (the printed agreement, the staff sheet)
  the table's words never change: it is the signed document, pinned byte for
  byte. Messages shows a chat for every section in `playerSections()` (roster
  section, concert-only chair, doubling seats on live calls). Pinned in
  `playerPage.selfcheck.ts`.
  **The whole book is "All my music"** (#concert-book; Grant, 2026-12-19: a
  "Part book" button told nobody it held every piece). `bookWords()` in
  `member/playerPage.ts` is the one set of words (a conductor's is "All my
  scores"), used by My parts and the reader's title. `member/ConcertBooks.tsx` draws it: `BookButton` (the same
  everywhere). No page count: no part records one.
  **The reader's Setlist** (#reader-setlist; Grant, 2026-12-19: "a setlist view that will
  show the entire setlist in the order of the program"). A top-bar button (icon and word)
  whenever more than one piece is reachable, never in concert mode or while marking. In a
  book (`pieces`) it lists each piece at its first page, TACET said; for a single part
  opened from a concert's row in My parts, `setOf()` in `MemberApp.tsx` hands the reader
  the concert's program (`setlist`), and a tap opens that piece's first part through the
  same `openPart`, carrying the program again. Previous and Next step one piece. The
  book's piece list lives here only; Bookmarks is the player's own. Nothing stored.
  Pinned in `playerPage.selfcheck.ts`.
  **My parts is ONE list per concert** (Grant, 2026-12-19: "This is way too
  confusing. All of this should be within one source"). `music` in
  `MemberApp.tsx`: each coming concert in date order, its book button at the
  TOP with "Download for this concert" under it, then every program piece in
  concert order, numbered, one `pieceRow()` each (a `<details>`: folded, the
  piece's mark from `pieceState()` and, when every part of theirs is a
  checked current copy from `listCheckedParts`, "On this device"; open, the
  player's parts for THAT concert, a study score, a "For bowing" or section
  book, the notes for players). There is no book in a rehearsal's order,
  anywhere (Grant, 2026-12-19: "Putting more than one of these is very
  confusing"; the order is on the calendar and from the podium): one book per
  concert, and pieces one by one. The Next call card of a rehearsal opens the
  next concert's whole book (`openNext`). Music on no coming concert's program goes
  under "Other music". A piece's address
  (`pieceRowId`) is on its first row only, and `showRow` opens it. Kept
  copies no coming call lists fold at the foot ("Older parts kept on this
  phone"). Never bring back a second list of the same pieces ("One piece at a
  time", a Program card, "Your part is up" chips). No `OnePieceFold`, no
  `BookPreview`. Parts open ONLY from My parts (and a part request's row):
  the Next rehearsal names its music as words and opens nothing. Pinned in
  `playerPage.selfcheck.ts`.
  **Under any Announcements, the top of the page is the Next rehearsal** (#next-rehearsal; Grant,
  2026-12-19: "The next call card button or area is way too confusing. It
  confuses it with the parts area. Just get rid of it altogether." And: "We
  don't really call it a next call. We just call it a rehearsal... don't make
  any of that link to viewing the parts. Make that only in the parts
  section."). A plain section, `m-next`, headed "Next rehearsal": the first
  live call that is not a concert (`callPlan()` in `member/playerPage.ts`,
  `rehearsal`), its day, call and start times with the zone, the place with
  Open in Maps, dress, and its music as a numbered list of words
  (`rehearsalPieces()`: its own program in rehearsal order, else the program
  of the first live concert on or after its day). Then Ask for time off, its
  notes (two lines, then More), the day-of phone line, and Details. A
  cancelled call before it is shown above it, struck through. No book
  button, no Open my part, no piece rows, no "On this device" tick, no
  download, and nothing that opens the reader: `playerPage.selfcheck.ts`
  fails the section if any of them comes back. There is no Next call card,
  no concert-night stage card and no stage check any more; Coming up lists
  every coming call, starting with the Next rehearsal's own and concerts
  included (five, then Full calendar), so a concert before the rehearsal is
  never lost and the rehearsal is never missing from the list. The words "Next call" reach
  no player.
  **Links to the player page** (#player-links; Grant, 2026-12-20). An
  office post links a player to a section of their own page at
  `/director#<menu id>` (`src/shared/playerLinks.ts`, zero imports): the
  LinkPicker's "Player page" group (personnel only, `if (__ORG_PERSONNEL__)`).
  MemberApp goes there once its menu is ready (a piece row `m-piece-<id>`
  opens through `showRow`), then drops the hash with `replace`, so Back stays
  Back. MembersGate sends a player whose entry is exactly `['member']`, and a
  signed-out visitor, on `/repertoire` or `/piece/<id>` to My parts and that
  piece's row (`playerLinkFor`), so links posted before work too; staff stay
  on the public page. A menu id that changes must change `PLAYER_LINKS` too.
  Pinned in `playerPage.selfcheck.ts`.
  **Search on a personnel build** also reads event notes, dress, venue
  address, call time and announcement text; an announcement hit opens
  `/announcements#ann-<id>` (#326). Every change in the shared
  `SearchOverlay.tsx` / `PubAnnouncements.tsx` is an `__ORG_PERSONNEL__`
  ternary or gated spread, so the school's dist is byte-identical. Pinned in
  `playerPage.selfcheck.ts`.
- **Parts open in the in-app reader, and a part a player has opened stays on
  the device until sign-out** (#parts-reader). `member/PartReader.tsx`
  (pdf.js legacy, tap thirds / swipe / arrow keys, wake lock taken while open
  and dropped on close, refusals swallowed). Never a link or `window.open` to
  the PDF: a Home Screen app on iPhone can lose its way back (WebKit 290847).
  The bytes (from `memberPart`) live ONLY in IndexedDB `hub-member-parts` (`member/partStore.ts`),
  keyed `<uid>|members/parts/...`; never Cache Storage, never the SW.
  `clearParts()` deletes the whole database on Sign out AND whenever auth
  goes null (AuthGate, personnel builds only). "Updated" = the kept copy's
  sha256 is not the card's `memberParts[].sha256`; online it refetches,
  offline it opens the kept copy and says so. Personnel builds PRECACHE
  everything the reader needs to open a saved part (Dec 2026): pdf.js's
  chunk, its `.mjs` worker, and its decoders
  `assets/pdfjs-wasm/{jbig2,openjpeg}.wasm`. A runtime cache missed a part
  saved in the first visit after install, which is never SW-controlled.
  Scanned parts (CCITT fax, JBIG2, JPEG 2000) draw only with those decoders
  (a white page with no error otherwise): `PartReader` passes `wasmUrl`,
  `pdfjsWasm` in `vite.config.ts` copies them from
  `node_modules/pdfjs-dist/wasm/`, and the `_nowasm_fallback.js` pair ships
  un-precached for phones with WebAssembly off. No CSP change for them: they
  compile in pdf.js's worker. `worker-src 'self'` is in the CSP for
  personnel builds only. All of it is conditional so the school's sw.js and
  index.html stay byte-identical. `partStore.selfcheck.ts` pins the key and
  the clear; `csp.selfcheck.mjs` pins worker-src, the decoders and the
  precache against the built dist, and that a school dist has none of it.
  An offline reopen before the device holds the player's own entry (the
  first session after a sign-in is memory-only) opens the player page from a
  device mark, `hub.memberUid` in localStorage (`rememberMember` in
  `partStore.ts`). AuthGate sets it at a member grant, drops it when the Hub
  answers with any other entry or none, and reads it ONLY in its 8-second
  no-answer timer, for that same account. It opens the page and grants
  nothing: the rules and the functions still judge every read and write, and
  the live watch refuses a removed player once the signal is back.
  `clearParts()` drops it. Pinned by `partStore.selfcheck.ts`.
  Fixtures: the Flute 2 sample is drawn by `hooks/fixturePartPdf.ts` (pdf-lib,
  deterministic, its sha256 is on the fixture card).
  **Visible page arrows** (#reader-arrows; Grant, 2026-12-19: "It's not
  obvious at all how to turn the page"). A `.dir-part-reader-arrow` at each
  side, in every view but concert mode (no button shows there), still shown
  when the bars hide; their pointer never reaches the stage, a click is one
  `step`. Never remove them. Pinned in `playerPage.selfcheck.ts`.
  **Instant page turns** (#reader-instant; Grant, 2026-12-20: "absolutely
  instant... no delay whatsoever, with a slight bit of animation"). Each view
  (a page, with the half-turned next page or the page beside it in score view)
  is drawn ONCE off screen into a kept bitmap at the current fit
  (`viewCache`, keyed by page and half; the cache is dropped whole when size,
  zoom, trim, width or score view change, and the old page stays up until the
  new one is drawn). A turn paints a kept view in a layout effect, with no
  wait; the page in view is drawn first, then its neighbours both ways, then
  the rest of the piece, one at a time, until `VIEW_CACHE_PX` (40 million
  pixels) is kept, letting go of the farthest page. Marks' page references
  are looked up at paint (`KeptRegion.pn`), so marks and white-out stay with
  the page. pdf.js lets go of every page once drawn (`p.cleanup()`) except the one or two in view (`heldPages`, #reader-speed), so a redraw at a new size or zoom does not decode a scan again; a new area size stretches the page at once and is drawn sharp once it has held `SETTLE_MS` (150 ms); music draws pass `intent: 'display'` and `annotationMode: 0`. Record and the deferred ingest images: `docs/fair-copy/reader-speed.md`.
  The turn shows a `TURN_MS` (140 ms) slide and fade on the page canvas,
  after the page is already painted; none in concert mode or for reduced
  motion; it is the one Web Animation allowed besides the dissolve and the
  liquid tap (`hub2.selfcheck.ts`). Measured in Chrome on a 16-page score:
  about 550 ms from tap to paint before, about 10 ms after. Pinned in
  `playerPage.selfcheck.ts`.
  **Bars hide by themselves; a page scrubber** (#reader-bars-auto, #reader-scrubber; Grant, 2026-12-20, after Newzik).
  `BARS_IDLE_MS` (3 s) after the last touch, key or turn, the top bar and foot hide (`data-bars="off"`, so the page
  re-fits to the whole area); a tap on the middle brings them back, side taps still turn. Never while a pointer is down,
  marking, in finger mode, concert mode or with a panel open (`quiet` in PartReader). The foot has no padding beyond the
  safe area. With the bars, `PageScrubber.tsx`, the reader's ONE strip of pages (the old sheet behind the page number is
  gone; the page number types a page), shows every page as small pictures over the foot, piece starts and bookmarks
  marked: drawn lazily, one at a time, cached per document; a finger slides, a large picture of the page
  under it shows, and lifting goes there. Pinned in `playerPage.selfcheck.ts`.
  **Zoom, sideways, and the store** (#315, Dec 2026). The reader zooms
  (pinch, double-tap the middle, Out / In under View; up to 3x, `MAX_ZOOM`)
  and draws the page again at the zoomed size, cleaning each page up once
  drawn. While zoomed, side taps and swipes do not turn; keys read down the
  page, then turn. A phone sideways (area wider than tall and under 400px
  tall, `SHORT_AREA`) fits the page width and scrolls. The stage captures
  each pointer (lift, cancel and lost hold all end it; a new primary pointer
  clears the rest), so side taps are read by position in `end`, and the side
  buttons' click turns only for a key or screen reader (`CLICK_AFTER_UP_MS`).
  pdf.js is imported INSIDE the reader: failing to load it (`failed ===
  'app'`) shows a message whose Try again reloads the app; failing to open
  the part (`'part'`) loads again. On a touch screen Save is the share sheet
  only: no share sheet for files, no Save, and `downloadPart` never runs
  (WebKit 290847). `csp.selfcheck.mjs` requires `pdf-*.js` and
  `pdf.worker.min-*.mjs`, the reader importing a built `pdf-*.js`, and all
  of them precached. `hub-member-parts` is version 2: a `meta` store (no
  bytes) beside `parts`, same keys, written and deleted in one transaction;
  `listParts` reads only `meta`, and a version 1 device is upgraded on open.
  Every connection closes on `versionchange`; a blocked open rejects (the
  caller downloads). `clearParts` resolves on success only, within
  `CLEAR_LIMIT_MS` (5 s). `readPart()` / `openingLabel()` are the one
  progress reader and label: a part button shows `openingLabel(progress)`
  from `readPart()` while it downloads (#323). A failed load of the reader's
  own file falls back to `ReaderUnavailable` in MemberApp (the reader's plain
  message, Try again reloads), never the crash screen. Pinned in
  `partStore.selfcheck.ts` and `playerPage.selfcheck.ts`.
  **A player's own marks on a part** (#reader-markings, Dec 2026; spec in
  `docs/reader-markings.md`). The reader takes `marks` (`ReaderMarks`: owner
  id + which part each reader page is); without it the reader is view-only,
  as before. Nothing to save, and NO TIMER anywhere in it: the tool strip
  (one row in the FOOTER: pen, highlighter, eraser, stamps, text,
  white-out, and Color, whose panel holds the colours and line sizes;
  page arrows the Pencil can tap) stays until Done; the tool in hand and
  Undo are always in the header, and Redo beside Undo while marking. An
  Apple Pencil always writes and opens
  nothing. **Pen or finger is `pointerRole()` in `member/markings.ts`**
  (#pen-finger, Grant 2026-12-18; a player's finger did nothing on Mark
  because a stored Pencil flag said this device used one): with Mark on,
  one finger writes until a stylus has been on the page in THIS reading;
  from then on the stylus writes and the hand moves the page (one finger
  drags, swipes or taps to turn, two pinch). Two fingers always move, zoom
  or turn (a two-finger sideways swipe), and a finger's stroke is dropped
  when a second finger or the stylus lands. The stylus flag lives while the
  part is open and is NEVER stored on the device; there is no "Write with a
  finger" button. Do not bring either back. Once a stylus is seen a finger
  turns only on a CLEAN TAP, decided on the lift (`handTurns`, `TAP_MS`,
  `MOVED_PX`, `PALM_MS`, `SWIPE_MS`: a web page gets no palm rejection; the
  values are for the iPad test). Finger writing is the framed mode
  (`fingerMode`: a framed page and a large Done; Done, a pedal press, a
  page arrow or closing ends it). Pinned in `markings.selfcheck.ts`. THE
  STRIP MOVES (#reader-toolbar): its Move grip, in the foot (never on the page,
  so it never draws or turns), drags it anywhere over the page or docks it top,
  left or right (bottom is the foot); `barDrop`, `barAt` and `barRoom` in
  `markings.ts` are the one answer, `placeTools` writes it onto the page with no
  render a frame, and the place is one versioned key, `hub.partReader.bar`. STAMPS
  (#reader-stamps, #reader-stamp-tray: 155 in `STAMPS`, `member/stamps.ts`,
  GENERATED by `scripts/gen-stamps.cjs` from Bravura's outlines, SIL OFL,
  licence `public/bravura-OFL.txt` in the personnel orgs' `assets` only) are
  entries in the same `strokes` map (`tool: 'st'`, `g`, ONE point): never a
  second collection or field, never rename or remove a stamp id (it is
  stored), a move writes only `strokes.<id>.pts` and a size only
  `strokes.<id>.w`. `stamps.ts` imports nothing, runs nothing and is
  literals; `markings.ts` imports only it. `STAMP_EM` and `emOf` keep the
  first 17 stamps within 15% of their old drawn size (pinned): do not
  change them without the same pin. SELECT (#reader-select) takes marks by
  a lasso or a tap and changes only the fields it changes (`pts`, `w`,
  `color`, `a`), one Undo per action; Delete is a tombstone; what is copied
  is in memory only (`clip`), never on the device. SHAPES (#reader-shapes)
  are pen strokes with `k: 1` (straight joins) and, when filled, `f: 1`; a
  pen or highlighter line held still `HOLD_MS` snaps straight. A new stroke
  field goes in `isStroke`, `ownStrokes` in `memberLibrary.ts` and
  `sameStroke` in `layers.ts` together, or a copy or a send drops it.
  SNIPPETS AND PICTURES (#reader-pictures, Dec 2026; docs/reader-markings.md)
  are one mark kind, `im`: `pts` is its box, `i` the 20-letter id of one JPEG
  (at most 2 MB, 1600px, made on the device) at Storage
  `members/markImages/<owner>/<id>` (`markImagePath`). Owner-only `get`, no
  list, no client update or delete, never a download link (`getBlob`; the
  upload's own link is taken off by `memberLibrary` op `picture`); the rule
  is in the last storage substitution of `gate-rules.mjs` and shuts with the
  reader. Kept on the device in the parts' store (`MARK_IMAGES`, label
  `waiting` until sent and unlinked; `sendWaiting` on reader or player page
  open and `online`; the player's Sign out names any still waiting; staff
  sign-out does not), never Cache Storage. The cleanup takes off any link
  left.
  The eraser takes one only by its edge (`rubsOut`). Drawn on the paper canvas (`onPaper`), never on a shared layer
  (`draftLive`, `sentLive` drop them); Save and Print draw them in and never
  keep a copy that lacks one. A library accept copies them as the
  recipient's own. The after-concert cleanup deletes a player's folder before
  their marks. Proved in `scripts/mark-images.emulator-check.mjs`. Strokes are
  vectors in PDF points of the page as shown at scale 1, top-left origin,
  0.1pt, thinned: `member/markings.ts` (pure, imports only `stamps.ts`, and RUNS
  NOTHING at import, because the shared `RepertoireManager.tsx` imports it
  and a top-level statement lands in the school's dist). Firestore:
  `markings/{ownerId}/parts/{partKey}/pages/{page}` = `{ sha256, strokes: {
  [id]: {tool, color, w, pts, t, a?, x?} } }` (`color`: `k`, `r`, `b` or
  `#rrggbb`; `a`: opacity, only when not the tool's own; #reader-palette,
  each tool's colour, size and opacity kept per device), written ONLY through `pageWrite`
  with `setDoc(..., { merge: true })` so two devices merge by stroke id.
  Never send an empty `strokes` map (a merge would replace the whole map),
  never `deleteDoc`: erasing sets `x` (a tombstone), undo removes it. A page
  doc is capped (600 kB, 1,000 strokes: Firestore's per-document INDEX
  limit, 40,000 entries and 8 MiB, not the 1 MiB) and spills to `<page>b`;
  `strokes` is exempt from indexing in AISO's project
  (`firestore.aiso.indexes.json`, deployed last in `deploy-rules.yml`) and
  every new orchestra's project needs the same. A page doc also carries
  `path` and `part` (which piece and part, in words). `ownerId` is
  the `personnelId`, or `staff:<uid>` for staff marking a posted part in
  Repertoire. Rules are AISO ONLY, added by `scripts/gate-rules.mjs`
  substitution 10 (nothing in `firestore.rules`): owner-only read and write,
  no delete, key allowlist, 1,500 strokes; the staff space is for Owner,
  Admin, Personnel and Librarian, and a roster id starting `staff:` owns
  nothing. `markOwner` reads the roles ONCE: a chain of `hasRole()` calls
  ran past the 1000-expression limit of one request. Proven by `scripts/markings.emulator-check.mjs` (rules-checks.yml).
  A concert book maps each page back to (part, page) with `bookSpans` /
  `pageRef`; a TACET page takes no marks. A replaced part (card sha256 is
  not the marks' sha256) keeps its marks by page number and says "made on
  an older copy", with Keep and Clear this page. The half-page turn (Half
  page under Turns, `hub.partReader.half`) shows the top of the next page over the
  bottom of this one. Marks are KEPT after a concert; the cleanup run
  deletes a player's only once their roster row is gone AND their newest
  mark is over 400 days old (`aiso-after-concert.mjs`, `KEEP_MARKS_DAYS`,
  the privacy page's own number). An Owner or Admin who gives
  themselves a player's sign-in sees that player's marks; no staff session
  does. **More tools and settings** (Dec 2026, `docs/reader-markings.md`
  and `docs/reader-layers.md`): breath mark and fingering stamps, typed
  text (`tx`, one point and `s`), and white-out (`wo`), which is drawn as
  paper white on ITS OWN canvas under every other mark, shared layers
  included: do not draw it on the ink canvas (that one is multiplied). Per
  player per part, on the settings doc's `prefs`: trim margins, fit width,
  more contrast, zoom, bookmarks (`bm`, by the part file's own page),
  `bare`, and `two` (score view, #reader-score-view: on a wide area this page
  and the next side by side, each a `Region` with its own `x0`/`x1` columns
  and `PageRef`; turns move two, `turnLands`/`spreadPages`/`regionAt` in
  `markings.ts`; no half turn while two show). **Save and Print hand over a marked copy** (#reader-marked-pdf,
  `member/markedPdf.ts`, pdf-lib loaded only then): `drawMarks` draws both
  the screen and the copy, so do not give the copy its own drawing code; a
  part with no marks, or `bare`, goes as posted. Personnel, Parts shows the
  OWNER who has their part (#reader-fetch-table) from `partFetches`, which
  the rules open to the Owner alone because the privacy page says so:
  change the two together or not at all. Not built: a
  block on hire parts, a desk layer, live notices, a history screen.
  **A batch of marked parts for the office** (#reader-batch-print, Dec
  2026; `functions/src/sectionPrint.ts`, `memberLibrary` op `print`,
  staff only): one PDF of a piece's ticked parts with what was SENT on
  their Orchestra and Section layers, drawn by `drawStroke` and
  `drawLayerTag` through `pdfPen`; do not give it its own drawing code.
  It refuses a piece with ANY hire part: keep that. It opens in the
  reader, so it raises no print dialog. Proof:
  `scripts/section-print.emulator-check.mjs`.
  **Before the first concert** (#reader-pilot, `docs/reader-pilot.md`):
  how the pilot runs, the fallback, what to watch, and the test before
  `scripts/newzik-sync.mjs` is retired (do not retire it before that
  test is signed off by Grant). One bound sign-in a roster row
  (`passwordSetupStore.ts` `bind`, in a transaction, with a
  `loginEvents` receipt): do not loosen it. No book is offered in a
  rehearsal's order (#concert-book).
  **My library** (#reader-library, Dec 2026; spec `docs/reader-library.md`,
  AISO's generated rules only): each player, and each Owner, Admin,
  Personnel Manager or Librarian, has their own PDFs at Storage
  `members/library/{owner}/{fileId}` and lists at Firestore
  `library/{owner}/{files,setlists,offers}`; `owner` is the marks' owner id.
  The limits (25 MB a file, 500 MB and 500 files a person,
  `src/shared/library.ts`) are enforced ONLY by the `memberLibrary` function
  and the rules: begin (quota counted in a transaction, a `pending` ticket)
  → upload straight to Storage (the rule reads that one ticket; a Storage
  rule may read two Firestore docs and `isMember()` uses both, so it cannot
  count) → commit (real size, `%PDF-`, sha256). Keep `resource == null` on
  the create rule: an upload over an existing object is a `create`. No
  client makes, replaces or deletes a file or its record. It opens in
  `PartReader` with the owner's own marks keyed by the file's path, and is
  kept on the device in the parts' store under `members/library/` (never in
  the player page's own lists: `listParts(uid, LIBRARY)`). Sending is by
  Hub email with one answer for every address, copied only on accept under
  the recipient's quota; never a received file, a hire-ticked file, or bytes
  equal to a part the Hub hands out. A file is deleted RECORD FIRST (`gone`
  in `memberLibrary.ts`: the record is the upload's ticket), and the library
  follows the reader add-on's state in all three places: rules
  (`readerOpen()`), Storage block and function (`libraryOp`). A setlist's id
  is a slot `00`-`49` and its items are JSON text, so the rules hold count
  and size. A setlist (`Setlists.tsx`) opens as ONE book through pdf-lib and
  `bookSpans`, like a concert book, so its marks are each piece's own marks;
  a player's setlist offers only their own parts, fetched through
  `memberPart`. Scan (`LibraryScan.tsx`) is the browser's camera input and
  pdf-lib, a page a photo, then the SAME import under the same limits: no
  `getUserMedia`, no recognition, no new dependency. The office's library is
  a header button
  (`LibraryButton`, a ternary on an existing child), not a tab: a tab would
  change the school's bundle. The office's library also lists every posted
  part by piece (#library-shelf, `shelf` on `Library`, passed only by
  `LibrarySheet`): a list of Repertoire's parts, never copies, opened with
  the office's own marks keyed by the part's path. Do not pass `shelf` from
  the player page. Proof: `scripts/library.emulator-check.mjs`;
  pins: `src/shared/library.selfcheck.ts`. The privacy page and
  `aiso-after-concert.mjs` (400 days, as marks) say and do the same.
  **Hidden from players since 2026-12-19** (Grant: "For now, hide my
  library from everyone's view. That's just confusing it all the more."):
  `LIBRARY_SHOWN = false` in `MemberApp.tsx` takes away the `m-library`
  menu row and the section, so the player page never loads the Library
  chunk. Nothing is deleted, and the office's Music Library button is
  unchanged. Showing it again is that one word, pinned in
  `library.selfcheck.ts`.
  **Crop mode** (#reader-crop; `CropMode.tsx`): Edition > Crop opens Newzik's full-screen box, saved per part as `PartPrefs.crop` (fractions of the page) and cut from every page the way the margin trim is, so marks stay on the paper; Reset removes it, Trim margins stays a separate switch.
  **The reader is Newzik's** (#reader-newzik; Grant, 2026-12-20: "Match
  Newzik exactly, but keep Save and Print at top"). This REPLACED the groups
  of #reader-groups (View, Turns, Practice at the foot) and the rule that
  every control is an icon with a word. Reading, the top bar is Close at the
  left, the title in the middle, and at the right ICONS ONLY: pencil (Mark),
  bookmark, Save, Print (Save and Print keep #reader-file-top's rules:
  `canSave()`, `sharesInstead()`, not `viewOnly`, not in concert mode or
  while marking), then "…". Each icon says its name in its label and
  tooltip. The writing bar (while marking) keeps its words. Bookmarks is
  Newzik's panel: title, a + at the left, a search box, and with none one
  "Add a bookmark". "…" is Newzik's order: Performance mode (concert mode),
  Edition (Crop = trim margins), Interactivity (Jump = go to page), Piece
  details, Share and export (Export to PDF = Save with marks, only for a part
  the person was handed, never a view-only score), Settings (Display,
  Annotations, Page turn, Bluetooth pedal, each a page with a back arrow).
  After them, the Hub's own rows: Score beside the part, Principal, Assign,
  Changes sent. Not built, on purpose: Extract pages, MIDI, Share by link,
  MusicXML, Note Identifier, Smart Annotations, Piano, Rearrange and Smart
  buttons (no such feature), Scroll mark, shock detection, face gestures,
  synchronization, and Hide the iOS status bar (a web app cannot: the status
  bar is the Home Screen icon's `apple-mobile-web-app-status-bar-style`).
  Settings live per device in `member/readerSettings.ts` (one localStorage
  key, `hub.partReader.settings`, zero imports): Sepia, Direct Annotation
  Mode (a Pencil writes without Mark), Turn pages with fingers, Next piece
  after last page, Show next piece title, and the pedal mode (`pedalBy`:
  arrows, Page Up/Down or both; one press is still one page), Show
  miniatures bar (the scrubber, `PageScrubber.tsx`, now the ONE strip of
  pages: the old `PageStrip` is gone and the page number asks for a page),
  Auto-dismiss menu bars (the 3 s hide of #reader-bars-auto, on by default),
  Animation (the 140 ms turn slide) and Close the toolbar after (3, 6 or 10
  s with nothing touched ends marking; Never, the default, keeps the tools
  until Done). The foot is Newzik's:
  previous and next piece, the setlist and help at the left, the page number
  at the right. The metronome, tuner, recording, automatic turns and Turn
  together have NO door any more (Newzik's menu as Grant took it has none);
  their code stays in the lazy `ReaderTools.tsx` chunk, which still serves
  Erased marks. Pinned in `playerPage.selfcheck.ts`. **The reader's Tools**
  (#reader-longtail, spec `docs/reader-longtail.md`) are that chunk. All of it is ONE lazy chunk
  (`ReaderTools.tsx`, with `practice.ts` its pure code and self-check):
  do not import it statically, or the school's bundle changes. Nothing in
  it shows in concert mode, and entering concert mode stops the metronome,
  the tuner and automatic turns: keep it so. The metronome and the pace
  are remembered in `localStorage` only. The tuner asks for the microphone
  ONLY when the player opens it, never with the reader, lets it go when it
  closes, and records and sends nothing; the privacy page says so, so do
  not add a recorder or an upload to it. Erased marks
  (`ReaderErased.tsx`, `erasedStrokes` in `markings.ts`) are the
  tombstones Phase 1 already keeps: Bring back removes the tombstone as
  Undo does, stores nothing new, and is offered only where the reader may
  write (`WRITES`). Face-gesture turns, a desk layer, "which pages
  differ", recording a rehearsal, interactive scores, publisher rental
  delivery and a native wrapper are NOT built; the spec says why, so read
  it before proposing one again.
  **Turn together** (synced page turns, `ReaderTurns.tsx`, `turns.ts`):
  opt-in, one tap to leave. A leader writes ONE small doc (page, time,
  name) at `turns/{partKey}/leads/{leader}`, or `library/{owner}/turns/
  {file}` for a piece of one's own library; it goes when they stop or
  close, is offered to nobody after `LEAD_FRESH_MS` (two hours), and
  `aiso-after-concert.mjs` deletes what is left. Only those the server
  handed that part read it; nobody writes another's lead; who follows is
  written nowhere: do not add a followers list. It is the one tool that
  goes on in concert mode, unseen. Proof:
  `scripts/turns.emulator-check.mjs`.
  **A recording with a piece** (`ReaderAudio.tsx`, `audioStore.ts`,
  `src/shared/libraryAudio.ts`): one MP3, M4A or WAV beside a piece of
  the player's OWN library, at Storage `members/library-audio/{owner}/
  {fileId}`, inside the same quota, through `memberLibrary`'s
  `audioBegin` (a named ticket on the piece's record) → upload →
  `audioCommit` (must name that ticket; real size, own first bytes, label
  agrees). Only the owner reads it; the office's screens do not show it;
  a sent piece NEVER carries it (the privacy page says so). It goes with
  its piece (`remove()`, not `gone()`, which `library.selfcheck.ts`
  pins). Recording a rehearsal is NOT built: it would hold every other
  musician's playing. Proof: `scripts/library-audio.emulator-check.mjs`.
  **Shared layers on a part** (#reader-layers, Dec 2026; spec
  `docs/reader-layers.md`, AISO's generated rules only): a part's
  Orchestra layer (Owner, Admin or Librarian write, as `staff:<uid>`; the Hub
  has no conductor mark, so the conductor writes from one of those; Grant,
  2026-12-14: "Librarian and other admin roles should absolutely be able to
  edit public layers") and Section layer (the concert's principal on every
  part of the section they lead, `isSectionBook()`; or the concertmaster on a
  string book; office accounts have none) are drawn UNDER the player's own marks.
  Only the players handed a part (`partFetches`, `turnHanded()`) and the
  Owner, Admin and Librarian read its layer pages; a kept copy with no
  record asks `memberPart` `{ path, handed: true }` once. The choice of
  copy is offered wherever a writer opens a part, alone or in a book
  (Repertoire, the office "My library" via `LibrarySheet` `layerFor`, a
  player's "My library", the concert's part book, setlists, score books).
  With Mark on, a bar under the top bar holds both choices side by side,
  "Only me" and "Everyone with this part", and a standing line in the
  layer's colour; never go back to one button that flips. The seat is the
  seat of the part ON THE PAGE (`ReaderMarks.layerFor(path)`; `layer` is the
  one-seat form Repertoire still passes, and `RepertoireManager.tsx` is in
  the school bundle, so leave it): turning to a part with no such seat puts
  the pen back on the writer's own copy and says so; Send covers only the
  part on the page ("Send this part" in a book, "N not sent" for the
  others), so another part's draft is never sent or dropped. On AISO's rules a player's sign-in in use
  (`googleSub` or `boundUid`) is the Owner's alone to delete. All of this is substitutions in
  `scripts/gate-rules.mjs`: the school's `firestore.rules` is untouched. See
  `docs/reader-layers.md`, 2026-12-14. Published, not live: a writer's marks are a private draft
  (`markKey(path + '#o' | '#s')`) until Send, which replaces their page docs
  whole at `partLayers/{partKey}/pages/{kind}{page}_{writer}` (page 0 is the
  writer's log). `strokes` and `sends` there are JSON TEXT, never maps: a
  map key one account picks (`constructor`, `toString`) latches the
  Firestore SDK of every account listening, so never store such a map in a
  doc another account listens to. Section write access is
  `partLayers/{partKey}.writers[personnelId]`, a time written only by the
  `memberPart` function (`{ path, grant: true }`, one day, asked before
  every Send) with plain values in a transaction: no `Timestamp`,
  `FieldValue` or `FieldPath` there (the rules proof installs two copies of
  the Admin SDK). The server also writes a Section writer's name on their
  log; the rules let a player only leave it. Never add a
  `/{path=**}/pages/{id}` rule: private marks and shared pages share the
  collection id `pages`. In concert mode an arriving send does not repaint
  the page on screen. `memberPart` records each fetch in
  `partFetches/{personnelId}`. Proven by `scripts/layers.emulator-check.mjs`
  (rules-checks.yml); pure code in `member/layers.ts`
  (`layers.selfcheck.ts`).
  Around it (2026-12-13, spec "Around the reader"): parts are **fetched ahead** (#parts-ahead) into IndexedDB only, one
  at a time with the count on the page, never in the Musician view or with
  data saving on; a part's chip reads "On this device" ONLY after its stored
  bytes hash to its sha256 (`listCheckedParts`; every tick on the page
  stands on it). **Concert mode** (#concert-mode, the reader's Concert
  button): page turns and the Pencil work; finger drawing, zoom, menus and
  prompts are off; one pedal press is one page (`e.repeat`, and `PEDAL_MS`
  for a second press the SAME way only; never delay the other way); a lock
  in plain sight, then Unlock (no hidden hold); neither Escape nor Back
  closes the part while it is on. Do not add a banner, prompt or button to
  the reader that shows in concert mode. The stage check (#stage-check) went
  with the concert-night card (2026-12-19): the page holds no wake lock of
  its own; the reader keeps the screen awake while a part is open.
  **Back where you were** (#reader-resume): the open part or book and its
  page are noted in `localStorage` while the reader is open
  (`rememberOpen`), dropped on close and at sign-out, and opened again by
  the next launch within `RESUME_MS`; iOS closes web apps mid-concert, so
  do not make the reader's close path skip `forgetOpen` or its page turns
  skip `onTurned`. The note names everything needed to open it again
  (`OpenWhat`) and the launch waits for nothing from the Hub: do not make
  the reopen wait on `memberHome` or look the part up in the page's lists
  (no internet in a hall; a call past its listed end lists no parts). **Download for this concert** (#concert-download): a
  foreground run with a count; its tick is `listCheckedParts`' answer,
  never the run's own.
  Pinned in
  `markings.selfcheck.ts` and `playerPage.selfcheck.ts`.
- **The pen test** (#pen-test, Dec 2026; `docs/fair-copy/pencil-test.md`):
  File, Pen test, office accounts only (a `staff:` owner). After each line it
  says what the page was sent (`penRate()` in `markings.ts`): pen points and
  events a second, and what drawing cost. It sets state once a line, on the
  lift, never while the pen moves. While it is on, a plain pen or highlighter
  line is also drawn to the browser's predicted points (`ink.guess`), which
  are never kept and never drawn in concert mode. Do not draw them for every
  player until the test on a real iPad says to. Nothing of it shows in
  concert mode. Pinned in `markings.selfcheck.ts`.
- **The reader is a Fair Copy add-on** (#reader-addon, spec
  `docs/reader-addon.md`). `features.reader` in the org config: `"on"`,
  `"read-only"` or `"off"` (missing = off; needs `personnel`). The bundle
  reads it ONLY as the bare define `__ORG_READER__` (Vite leaves `reader`
  out of `__ORG_CONFIG__`, so the key alone changes no bundle; the shim
  mirrors it). Off: `MemberApp` and the Library's posted parts load
  `member/PartFile.tsx` (name, Save, Print) instead of `PartReader`, no
  marks are built or primed, nothing reopens at launch, and `vite.config.ts`
  ships no pdf.js worker, decoders or `worker-src` (`READER_BUILT`);
  `csp.selfcheck.mjs` pins one of PartReader or PartFile on every personnel
  dist. Read-only: `PartReader`'s `WRITES` is false (no Mark, Undo, Send,
  Keep, Clear or bookmark change; view settings for the sitting only), the
  `memberPart` grant answers no writer, and `gate-rules.mjs` writes
  `readerOpen()` false, which every reader write rule starts with (a new
  reader write rule must start with it too). `gate-rules.mjs --org <org>`
  generates another personnel org's rules; `--reader <state> --out <dir>`
  is for proofs only. Proven by `scripts/reader-addon.emulator-check.mjs`
  (all three states). Save and Print helpers live in `member/partHandOver.ts`.
- **The standalone reader is one more org build** (#reader-standalone, Dec
  2026; plan `docs/fair-copy/standalone-app-plan.md`, record
  `docs/fair-copy/reader-standalone.md`). `config/orgs/reader.json` sets
  `features.standalone` (needs `personnel` and a reader that is not off). The
  bundle reads it ONLY as the bare define `__ORG_STANDALONE__` (mirrored in
  the shim), in a ternary at each use: through a variable it may not fold, and
  an orchestra's bundle would change. In that build `main.tsx` hands every
  address to `src/reader/ReaderApp.tsx`, a shell around the Hub's own
  `member/Library.tsx` and `PartReader.tsx`. Never copy reader code into
  `src/reader/`, and never make it a second app. A new top-level `lazy()` in
  `main.tsx` must fold on `__ORG_STANDALONE__` (the bundler keeps an unused
  one, and the whole Hub would ship in the reader). The router's test is the
  bare flag alone, never `__ORG_STANDALONE__ && X`, which keeps every public
  page in the reader; and `vite.config.ts` marks `src/public` as free of side
  effects for that build only, or the pages' top-level lines stay. Every file of the
  reader's in `public/` is `reader-*` and listed in `reader.json` `assets`, so
  other builds prune it. No sending and nothing shared in that build (Turn
  together hidden, no shared-layer listener). Its own limits live in
  `src/shared/readerLimits.ts`, never in `library.ts`, which an orchestra's
  function bundles (esbuild keeps an unused constant). No word of the built
  reader says "Hub" (the csp check fails one). Sign-in is the reader's own
  (`src/reader/ReaderSignIn.tsx`: Google, or an email link; never AuthGate or
  MemberSignIn): only a proven address has a library, its owner is the
  account id, and a change of account deletes what the device kept
  (`readerAccount.ts`, pinned by its self-check). Its project's rules are its
  own files (`firestore.reader.rules`, `storage.reader.rules`,
  `firebase.reader.json`, which deploys only to `$READER_PROJECT`): every
  permission starts with `me(owner)` (that account, a proven address) or is
  false; proven by `scripts/reader-rules.emulator-check.mjs` in rules-checks,
  pinned as text by `src/reader/readerRules.selfcheck.ts`. Its functions
  are its own entry, `functions/src/readerIndex.ts` (`build-org.mjs` picks it
  for `features.standalone`): `memberLibrary` with the reader's limits
  (`readerLibrary.ts`) and two blocking functions that refuse every sign-in
  but Google and an email link (`readerAuth.ts`: email links need
  Email/Password on, which would let anyone pre-make a password account for
  someone's address). Never add an orchestra's function to that entry, and
  never deploy it but with `firebase.reader.json`. Its account panel
  (`AccountPanel.tsx`) exports everything as ZIPs read from the account
  (`readerExport.ts`, pure `exportPlan.ts` and `zip.ts`) and deletes the
  account through the function (`readerDelete.ts`: only within ten minutes of
  a sign-in, records first, the sign-in last). Its privacy page
  (`/privacy`, words in `readerPrivacy.ts`) is a draft until Grant sets
  `PRIVACY_APPROVED`; a change to what the reader keeps changes those words
  in the same pull request. It is published only by
  `.github/workflows/deploy-reader.yml` (`gh workflow run deploy-reader.yml
  --ref main`), to Firebase Hosting in its own project, after
  `scripts/reader-ready.mjs` finds Grant's steps done. Its
  address, support email and Firebase project are placeholders until Grant
  provisions them. Pinned in `src/reader/readerBuild.selfcheck.ts` and, on the
  built site, `scripts/csp.selfcheck.mjs` (the `reader-build` job in
  `pr-checks.yml`). Preview: `reader-fixtures` in `.claude/launch.json`.
- **The player page has a menu, panels with an edge, and frost** (Grant,
  2026-12-04: "really drab... a menu that shows up on the left... some
  frostiness... a little definition so that not all of the sections blur
  together"). `member/member.css` owns it: a rail from 1024px, a strip pinned
  under the header below that, lit by scroll position, no `#hash` (Back stays
  Back). Every `<section>` in `.dir-member-main` is a panel by STRUCTURE, so a
  new card needs no class; never style one inline, which is how they lost
  their edges to the glass. `--dir-border` is the app's one line (on AISO the
  gold rule), the same as the office's (#clear-lines), and panels take
  `--glass-hero-fx` (AISO's panelBlur is 0). The Next rehearsal is a panel
  like the rest (#next-rehearsal). The Musician view hides `#root`
  instead of laying an opaque sheet over it, which hid the colour field.
  Text boxes on the player page and the player sign-in are 16px or larger
  (an iPhone zooms the page on a smaller one); the staff `.dir-input` is
  shared with the school and stays 15px. Pinned in `playerPage.selfcheck.ts`.
  The menu strip keeps its height with its entries hidden (`aria-busy`) until
  memberHome answers or fails (`menuReady` in MemberApp). Never gate it on a
  Firestore listener: one that never answers would hide the menu. memberHome
  with no endpoint or no account reports an error rather than waiting. The
  Next rehearsal links to `/event/<id>` through the router ("Details",
  #next-details). The player page offers no calendar download: a blob
  download does not come back in a Home Screen app on iPhone (WebKit 290847).
  Pinned in `playerPage.selfcheck.ts`.
- **No concert-night card** (Grant, 2026-12-19, #next-rehearsal): the stage
  card of 2026-12-11 is gone with the Next call card, and so are
  `readyFacts()`, `stageTimes()` and its Spotlight pairs. AISO's field is org
  config (`hub2.field`, light and dark), painted by `personnelLook.css` on one
  layer. The parts reader melts with the page (`.dir-part-reader` in
  `OVERLAY`); keep its box a class, since a melted copy's inline style is
  replaced by its position.
- **Functions per org**: the school builds `functions/src/index.ts` with
  `npm run build`, exactly as before. A personnel org builds
  `functions/src/personnelIndex.ts` with `node functions/build-org.mjs <org>`
  (its config swapped in for nwsa.json) and deploys with
  `firebase deploy --config firebase.aiso.json`. NEVER deploy a personnel org
  with firebase.json: its predeploy builds the school's bundle. For AISO the
  *Deploy AISO functions* workflow (`deploy-functions-aiso.yml`, run by hand
  from `main`) does exactly that, after the self-checks. Every personnel
  HTTPS function is `runWith({ maxInstances: 20 })` (`capped` in
  `personnelIndex.ts`), except the sheet doorbell at 50
  (`DOORBELL_INSTANCES`); pinned in `passwordSetup.selfcheck.ts`. A new one
  uses `capped.onRequest`. `memberPart` checks the object's metadata size
  before downloading: no size or 0 is refused as unchecked (422), over 9 MB
  as too large (413). The personnel functions bundle never reads
  `SHEETS_API_BASE` or `SHEETS_TEST_TOKEN`: `build-org.mjs` defines them as
  undefined and fails if they remain.
- Client: gated on `__ORG_PERSONNEL__` and loaded lazily (`MemberSignIn`,
  `member/MemberApp`), so the school's dist is byte-identical. Fixtures:
  `?role=member` shows the second flute's home.
- Proof: `scripts/member-sign-in.emulator-proof.mjs` (real rules, the real
  invitation and password steps), in rules-checks.yml. personnel-rules,
  member-sign-in and messages-rules also run on
  `firebase.emulators.aiso.json` there, and the sheet-tabs proof is wired in.
- **The public menu has a Sign out row on personnel builds** (#331):
  `/director?signout` in `STAFF_LOGINS`, answered by `PersonnelEntry.tsx`
  (asks `signOutQuestion`, then AuthGate's sign-out), for players and staff.
  A personnel build's calendar import reads a `.ics` file only and its CSP
  names no `corsproxy.io`; the school keeps both (`csp.selfcheck.mjs` pins
  both ways). One ensemble, no ensemble filter on the public calendar and
  Schedule. Pinned in `adult-shell.selfcheck.mjs`.
- **Calendar opens on List on personnel builds** (Grant, 2026-12-19: "the
  default view on Calendar should be List View, not Month View"): the public
  calendar and the office's Schedule, unless a link names a date (that opens
  the day). The school keeps Month. Pinned in `adult-shell.selfcheck.mjs`.
- **Ready to invite** (Dec 2026, the pre-invitation review; findings are kept
  off this public repo on purpose). Rules that must not regress:
  - A staff invitation link lasts 14 days; a link a player asks for, one hour.
    Every setup mail names the office, writes out the Hub's address, replies
    to `contactEmail`, and keeps the one-time token in the URL fragment.
  - Completing setup answers 400 ONLY for a spent, expired or weak attempt; a
    server fault answers "try again". `MemberSignIn` clears the code from the
    address on 400 only, then offers "Email me a new link".
  - `invite()` (`useMemberEntries.ts`) reads fresh, never from the screen's
    snapshot: it creates the new entry only after a read that succeeded, sends,
    and only AFTER the send succeeds deletes every other member entry for the
    same `personnelId` (a corrected address must not leave the old one signed
    in; a refused or failed send leaves the old sign-in working, and Invite
    again reuses the new entry). It refuses a staff address
    and another player's address, refuses until the inviter's own Google
    sign-in is tied, and a FIRST invitation waits until the player's contract
    is Sent (a Draft player would open an empty page).
  - `firestore.rules` `directorEditAllowed()`: an update never turns a staff
    entry into a member entry. Only the Owner's delete + create can, on purpose.
  - AISO only: a roster row that has ever had a sign-in is marked
    (`memberRows/<personnelId>`, `functions/src/memberRows.ts`), and then only
    the Owner adds another member entry for it (`scripts/gate-rules.mjs` 9c;
    Grant, 2026-12-14: "Owner only"). The password step marks it in its
    transaction; a Google sign-in is marked on the first member-function call
    (`signedInMember` in `personnelIndex.ts`), never in `bindGoogle`, which is
    the school's own. A row's FIRST mark deletes its other unused member
    entries (`markRow`). Marks are never deleted, not even with the roster
    row (a roster id can be made again). `scripts/aiso-mark-member-rows.mjs`
    marks old rows and deletes nothing.
  - The personnel manifest's `start_url` is `/director` (`id` and `scope` stay
    `/`), so the Home Screen icon opens the player's own page. Personnel
    `connect-src` carries `https://www.google.com/recaptcha/` (App Check);
    the school's policy does not.
  - The player page keeps cancelled and changed calls on screen
    (`member/playerPage.ts`, pinned by its self-check); parts, the part book
    and Requests still offer live calls only.
  - **Players see "Updated", never what a call was** (#player-no-history;
    Grant, 2026-12-20: the old place, "was Johns Creek...", confused
    musicians). A changed call (`isChanged()` in `member/playerPage.ts`: a
    note, or a different day, time or room against `changeFrom`) is tagged
    "Updated" and shows only how it stands now: no change note, no old day,
    time or room. A cancelled call still says Cancelled, with its note. The
    same on the public pages players read, through `__ORG_PERSONNEL__`
    ternaries that fold back to the school's words: `PubEventCard` (Updated
    tag, no note, no `changeLog` tooltip), `PublicEvent` (an Updated banner,
    not "Schedule change:"), `PublicHome` alerts, `GlobalAlerts` ("Updated
    today"), `EnsembleAlerts` and the Google Calendar notes
    (`calendarText.ts`). Staff screens keep the history. Pinned in
    `playerPage.selfcheck.ts`. Phone alerts and .ics notes too (Grant,
    2026-12-20: "make the calendar feeds and phone alerts say Updated
    too"): `buildPushPayload` (`pushAlerts.ts`) and `icsDescription`
    (`ics.ts`) read `typeof __ORG_PERSONNEL__ !== 'undefined' &&
    __ORG_PERSONNEL__`, true in AISO's functions bundle (`build-org.mjs`)
    and site, absent in the school's functions and the feed script, so the
    school's alerts and NWSA ICS text are unchanged. An updated call's alert
    reads "Today: Updated" and its .ics note "⚠ Updated"; a cancel keeps its
    note. AISO publishes no feed files (#members-gate). Pinned at the end of
    `pushAlerts.selfcheck.ts`, which loads fresh copies with the define on.
  - **A contract lists the calls it covers** (#contract-calls).
    `contractCalls()` in `personnel/concertRoster.ts` is `calledIds()` given
    the events, sorted by time, and `callLine()` in `member/playerPage.ts` is
    the one line per call. `ContractPrintSheet` prints the `calls` it is
    handed under the term, never inside the agreement. On the player page
    `pageContractCalls()` is the list: from today on it is the page's own
    `calledIds` over `events` (the `memberPart` window; `leadsUpTo` picks a
    rehearsal's previous concert from whatever list it is given, so the two
    must be one list), and the year back (`yearEvents`) only before today,
    with a note when the contract began before it. Never load more history
    for it.
  - **Office posts lead the player page** (#office-posts, #announcements-first;
    Grant, 2026-12-19: "An announcement needs everyone's attention
    immediately. It goes at the top, in the section called Announcements.").
    The first section of the page and the first menu entry, `m-news`, an h2
    headed "Announcements" in no group, above the welcome and the Next
    rehearsal; absent (no box, no menu entry) when nothing is live. Posts are
    `homeAnnouncementOrder(visibleAnnouncements())` over `playerEnsembleIds()`
    (roster row, live contracts, calls): urgent, then pinned; two, then "Show
    N more". An urgent post keeps its Urgent mark and has the warning stripe
    and tint (`.dir-member-post-urgent`); To do lists no post. The staff
    Player view is the same page. `announcements` is a world read; never add
    a member rule for it. Pinned in `playerPage.selfcheck.ts`.
  - **No time off from the call** (Grant, 2026-12-19, #app-issue). A call
    shows only "Excused" when memberHome's `excused` (event ids of the
    player's OWN Excused `serviceAttendance` marks and nothing else) names
    it. There is no "Ask for time off" button, no `ask` prop, and no
    `timeOffOn()` / `TIME_OFF_WORDS`. Widen `excused` only with the
    allowlist pinned in `memberView.selfcheck.ts`.
  - **A rehearsal has its own call time and dress on personnel builds**
    (#rehearsal-call): a ternary on the concert's day-sheet block in
    `EventForm.tsx`, so the school's form folds back to the concert block
    alone.
  - **The player header at 200% zoom**: below 280px Sign out is its icon
    alone (its `aria-label` is "Sign out"), the logo hides, and the name
    wraps (`overflow-wrap: anywhere`). On a phone the menu strip is 92%
    `--dir-bg` under the look, so nothing shows through it. Sign out's pill
    rules start `.dir-app.dir-member > .dir-header` so they outrank the
    staff header's 44px squares in `uiUpdates.css` (0,4,0); at 0,3,0 the
    words spilled out of a 44px circle (Dec 19). A new header rule there
    must not outrank them. Pinned in `playerPage.selfcheck.ts`.
  - **A player prints their own contract** (agreement section 12, Dec 2026).
    Sent, Signed and Countersigned only (`canPrintContract` in
    `member/playerPage.ts`). It is the staff `ContractPrintSheet` through
    `printViaPopup`, drawn from the `memberHome` projection, which is never
    widened for it: the sheet reads a line as signed from `signedAt` /
    `countersignedAt`, since the projection has no `signature`, `acceptedBy`
    or `countersignedBy`. The signer's name prints first name first
    (`displayName`). Pinned by `contractSheet.selfcheck.tsx` and
    `playerPage.selfcheck.ts`.
  - **Who to phone on the day** is `ORG.dayOfPhone` (AISO: Cuong Tran, the
    number in section 4 of the agreement), a tap-to-call line in the Next
    rehearsal. Org config, so it is public in the site code; an org without
    it shows nothing.
  - **Sign out asks first** (`signOutQuestion` in `member/playerPage.ts`); the
    player page deletes no parts itself, AuthGate's auth listener does when the
    session ends, so Cancel keeps them. A refused part shows `memberPart`'s own
    words (`PartRefused`, 4xx only); a 5xx still opens the kept copy; "check
    your internet" is only for no answer. The status pills have their own AA
    pairs in `member/member.css`, measured by `playerPage.selfcheck.ts`.
  - **An invitation is marked `invite: true`, and a link a player asks for
    never retires one**; setting a password retires every link.
  - **One mail count, 300 a day** (Dec 2026). The sending account sends 300 a
    day in all, so every `mail` doc the personnel functions write first takes
    a place on `memberMailCaps/<UTC day>.count`, and each kind stops at its
    line (`MAIL_LINE` in `memberMail.ts`): invitations 300; the office's
    alerts and "a password was just set" 200 (`INVITE_RESERVE` 100);
    broadcasts, nudges and asked-for links 175 (`OFFICE_RESERVE` 25).
    Asked-for links also keep `ASKED_DAILY_LIMIT` (50) on
    `memberMailCaps/<day>_asked`. `takeMail()` in `passwordSetupStore.ts`
    reads both docs with ONE `getAll` in one transaction. An invitation takes
    its place before anything is retired, so a refused one ('full', 429)
    leaves the last link working. The Write screen's `DAILY_MAIL_CAP` is
    `MAIL_LINE.broadcast`. Pinned in `memberMail.selfcheck.ts`,
    `passwordSetup.selfcheck.ts` (which also fails if any email is sent
    without its place) and `officeCore.selfcheck.ts`. `memberMailCaps`,
    `officeAlerts` and `contractMail` carry `expireAt` and are in `TTL_GROUPS`
    (`scripts/aiso-console-settings.mjs`, item 10) with `mail`,
    `memberMailQueue` and `to`; a new dated server-only collection joins that
    list in the same change. (Dec 11: the AISO key was refused, 403, when
    creating the `officeAlerts` and `contractMail` policies; they need the
    Datastore index admin role or a hand step in the console.) When asking is used up the office gets one email
    that day (`alertOffice`), with no address in it. Every request answer
    leaves after `REQUEST_FLOOR_MS` (2.5 s, a budget of `REQUEST_WORST_OPS`
    round trips; one store transaction reads once): a new round trip on that
    path means raising `REQUEST_WORST_OPS`, or the self-check fails.
  - **What the Hub keeps about you** (#player-privacy):
    `src/public/PlayerPrivacy.tsx` at `/privacy` (`PRIVACY_PATH`, a published
    address), served by `MembersGate` before any sign-in check, so the
    school's `main.tsx` and bundle never see it. Linked from `MemberSignIn`
    and the invitation (`privacyLink()`). Every sentence must stay true of
    `types.ts`, the rules and `scripts/aiso-after-concert.mjs`, and Grant
    approves its words: a change to what the Hub keeps, who sees it or the
    cleanup changes this page in the same PR. The invitation and the
    asked-for link carry `PHONES_LINE` (iOS 16.4+, current Chrome on Android).
  - **A bookmark is enough** (#phone-setup; Grant, 2026-12-18, after a player
    could not find "the square to tap"). The player's phone steps
    (`member/InstallCoach.tsx`) and the invitation (`installLine()` in
    `functions/src/passwordSetup.ts`) say no install is needed and lead with a
    bookmark and the link in the office's emails; the Home Screen icon comes
    after, as optional, and says truthfully what it adds (on an iPhone, alerts
    that buzz). An iPhone menu is named by its look and place: three lines at
    the left end of the address box, three dots at its right end, or the
    Share square on older iPhones. Never "tap Share" alone. Pinned in
    `playerPage.selfcheck.ts` and `passwordSetup.selfcheck.ts`.
  - **Players unsure of the technology** (#tech-averse; Grant, 2026-12-19:
    "some will outright reject it"). The measure: a 75-year-old who has never
    installed an app gets from the invitation to their first part alone.
    Text size is the player's own choice (`member/textSizeStore.ts`, Normal /
    Larger / Largest, per device): Aa in the page's header, the first row of
    Help, and the sign-in screen. It sets `data-m-size` on `<html>`, and
    `memberScale.css` multiplies `--m-rem` by `--m-zoom`, so the phone's own
    Larger Text still counts too; with bigger words the header's Aa and Sign
    out take their own row rather than break the name. "Show me around"
    (`member/PlayerTour.tsx`): a greeting on a device's first visit, then a
    tour that sits at the foot of the screen (sticky, never fixed: the glass
    traps fixed) and outlines each section in turn; Help brings it back. Its
    words are `member/helpWords.ts`, each step pointing at something the page
    draws; Help (`member/PlayerHelp.tsx`, `m-help`, the menu's last row) also
    holds the phone steps once hidden, a person to write to, the day-of phone
    and paper ("Tell the office. They can print..."). Choosing a password
    shows what is typed (one box, and no made-up phone password), and the new
    password stays in the sign-in box, hidden again, so step 2 is one tap.
    The invitation (`INVITE_STEPS`, `PAPER_REPLY` in
    `functions/src/passwordSetup.ts`) reads as three numbered steps before
    the link, offers paper and a person by reply, and draws the one-time link
    as a large button. The office keeps the paper promise from each player's
    card (`personnel/PaperCopy.tsx`): Print their calls (one large-type page,
    `paperCalls()` in `personnel/paperCalls.ts`, which is `playersCalled`
    given the events, cancelled calls left off), how to print their music
    and contract, and a Call link on their phone. Pinned in
    `playerHelp.selfcheck.ts`, `playerPage.selfcheck.ts` and
    `passwordSetup.selfcheck.ts`.
  - **A player's sign-in receipt is written by the member functions**
    (`signedInMember()` in `personnelIndex.ts`, `memberLoginReceipt()` in
    `memberToken.ts`), one per `auth_time`, never by the browser; the
    `loginEvents` create rule has no member clause.
  - **The Personnel level is shown only what the rules let it do** (Dec 2026;
    the personnel manager is an Admin). `runsTheOffice()` in `scopedRoles.ts`
    (Owner or Admin, the rules' `isStaff()`) gates the sheet link, player
    invitations and sign-ins, and the listeners for both; the Admins screen
    names what Personnel cannot do. Widen a rule to Personnel and show the
    control again in the same change. Pinned in `directorRoles.selfcheck.ts`.
    Personnel and Librarian assign parts (`assignsParts()`, #office-assign).
- **An archived player is out at once** (#roster-ended, Dec 2026).
  `playerEnded()` in `functions/src/memberToken.ts` is the one test (no roster
  row, or `status: 'Inactive'`). memberHome, memberPart and
  memberContractAccept refuse 403 with `PLAYER_ENDED` and `code: ROSTER_ENDED`
  (`src/shared/memberView.ts`). The player page clears its saved parts on
  that code only, never on a 403 alone: the one place the page deletes parts
  itself (Sign out still never does). On AISO, gate-rules substitution 7 adds
  `playerActive()` to `signedIn()` and `rosterActive()` to Storage's
  `isMember()`; `verifiedSelf()` stays without it, so the player reads their
  own entry. The player alert sender drops ended players too. Pinned in
  `memberToken.selfcheck.ts`, `playerPage.selfcheck.ts` and
  `members-gate.emulator-check.mjs` (in rules-checks).
- **A player who ties Google loses the password until they set it again.**
  The tie's fresh account replaces the password account, and the entry says
  `passwordSet: false`. "Email me a new link" restores it: `completeSetup`
  puts the password AND the entry's `googleSub` on one fresh account, so the
  player has both. Do not give players a tie that keeps the old account.
  Pinned in section 9 of `google-binding.emulator-proof.mjs`.
- **The player page's sizes follow the phone** (Dec 2026). The player page's
  and the player sign-in's font sizes are `--m-*` steps on `--m-rem`
  (`member/memberScale.css`, imported by MemberApp and MemberSignIn); no fixed
  px font size on either. Pinned in `playerPage.selfcheck.ts`.
- **`/director` on a personnel build goes through `PersonnelEntry.tsx`**: a
  device with a player's mark (`hub.memberUid`) opens MemberApp under
  AuthGate without the staff app. Its `isPlayer` must match `pickShell`
  (pinned); MemberApp imports `hub2Staff.css` itself for that reason.
- A personnel org is English only (`getLang`), its program page has no cover
  and no Print button (they print their own program), and its typed
  signatures use the self-hosted Dancing Script (personnel builds only,
  pinned by `csp.selfcheck.mjs`). AISO screen words: player, call, chair,
  Office (the staff side); the Musician view is the Player view.

## Personnel by concert (Nov 2026, #aiso-personnel, personnel orgs)

Steps 1 and 2 of the plan to keep AISO's Personnel in step with the
personnel manager's Google Sheet: `docs/aiso-personnel-screen.md`. The sheet
link itself is steps 3 and 4 below; step 5 is not built.

- **Who is on a concert is the contracts that call them** (`calledIds()` in
  `personnel/personnelOrder.ts`, the service roll's own answer). Taking a
  player off voids that contract (a Draft is deleted); the roster keeps them.
  **Given the events** (`calledIds(contracts, service, events)`, as the roll
  and the player page call it), a contract naming only concerts also calls
  the player to each such concert's rehearsals and dress: services of the
  rehearsal's own ensembles after the previous concert, no earlier than the
  contract's `startDate` when that is before the concert, else 8 weeks
  before. A contract naming any rehearsal is taken exactly as written.
  Without the events (concert rosters, the sheet) contracts are taken as
  written. Pay never reads this. The importer drafts each fee for the concert
  picked on its screen, never an open-ended season contract.
- **`concertPersonnel/{eventId}` holds only what a contract cannot**: the
  sections in the sheet's order with the chairs each needs, and `saidYes` (a
  booking flag, never a signature). Owner/Director only, exact key list, the
  event must exist; `personnel-rules.emulator-check.mjs` asks every field.
  Seated counts are always counted, never stored.
- `personnel/concertRoster.ts` is the screen's arithmetic (section order,
  chairs, this concert's contract, parts by `partIsMine`), pinned by its
  self-check. Typed values pass `refusedCell()` from `importPlan.ts`, the
  importer's own tax-id guard. `refusedHeader()` there refuses tax-id and
  bank headings (Account/Acct/Acc, Banking, Direct deposit, Checking,
  Savings, ABA, ACH, SWIFT, Transit, Wire, Beneficiary, Sort code), letting
  payment-handle columns through; outside a phone or handle column any 8 to
  17 digit value refuses the file.
- **Step 3, the Hub writes the sheet** (`functions/src/sheetPush.ts`, pure
  planner `sheetPlan.ts`). Only tabs registered in `sheetLinks` sync, each
  bound by its GID (never a tab name or the first tab), with a `kind` that
  picks ONE adapter behind a shared engine; `concertRoster` is the only kind.
  Columns are found by heading words; block or flat (Section column) layouts.
  Any paid-roster write re-plans each registered tab and sends only differing
  cells. A row without a Hub ID is matched once and FILLS the Hub before its
  ID is written, so the Hub never blanks what it had not heard; an unmatched
  row is never touched. Never log the sheet id or a cell (the sheet holds
  pay). `firestore.aiso.rules` is GENERATED: after any `firestore.rules`
  change run `node scripts/gate-rules.mjs`, or AISO deploys the old rules.
  The sheet-link help names the account to share the sheet with from org
  config `sheetShareWith` (AISO: its functions runtime account), with a Copy
  button. Pinned in `concertRoster.selfcheck.ts`. The sheet link's Open sheet
  button (#334) opens
  `docs.google.com/spreadsheets/d/<spreadsheetId>/edit#gid=<sheetId>` from the
  `sheetLinks` doc, in a new tab with `rel="noopener noreferrer"`, beside
  Change tab and Unlink (office only). Pinned in `concertRoster.selfcheck.ts`.
- **Step 4, two-way: one document shown two ways** (Nov 2026, Grant: "all
  things, and immediately"). `planSheetSync()` is a THREE-WAY comparison per
  cell: the sheet, the Hub, and `base` (what both held after the last pass,
  in `sheetState/{linkId}`, matched by no rule). Whichever side moved is the
  edit; both moved = the later edit wins (doorbell time vs the Hub's
  updatedAt; a tie is the Hub's). A pass compares STATE, so a missed wake-up
  loses nothing. The sheet wakes it through the workbook script
  `docs/aiso-sheet-sync.gs` (installable onEdit/onChange, a FORMAT change
  included, + every 5 min) →
  `sheetEdited`, a DOORBELL (`functions/src/sheetDoorbell.ts`, Dec 2026). A
  ring carries only a workbook id and a tab id; it sends no cells and no
  identity, and the pass re-reads the tab. Tabs are linked in the Hub only,
  never from the sheet. Every well-formed ring gets the same answer; a
  workbook no `sheetLinks` doc names gets nothing. Passes run in the
  background (`sheetRingPass`), one at a time per lane: a tab lane at most
  one per 5 s and 500 a day per workbook, the whole-workbook heartbeat lane
  at most one per 4 minutes and never counted, so the sync never falls
  behind its five-minute rhythm. The ring's server time is the sheet's side
  of a clash. Pinned by `sheetDoorbell.selfcheck.ts`. No echo: Sheets API writes never
  fire the workbook's triggers, and the Hub's own writes are skipped by
  commit time (`sheetState.echo`). Typed rows become players (roster name
  once = join) with a Draft contract; a deleted row voids (draft: deletes);
  Paid records what is owed only from a date in the last 12 months, up to
  today (no year = this year; after today is refused, never moved to another
  year), or a word from `PAID_YES` (yes, y, paid, x, a check mark = today)
  (Grant's call, 2026-12-11). Any other word is refused and put back, and so
  is a cleared Paid: the sheet never deletes a payment (undo it in the Hub),
  and `writeHub` has no delete path for Paid. A season contract's Paid is
  fixed (`SEASON_PAID`, set in `concertModel`). Pinned in
  `sheetPlan.selfcheck.ts` 7b and the sheet-push emulator proof 6b.
  Paid is read only from a row both sides already agreed on: on a first
  link, a row matched for the first time, or a row typed or pasted in, it is
  put back (`NEW_ROW_PAID`) and a typed-in player starts unpaid, because a
  copied tab carries last concert's payments. A `new` change carries no
  `paidOn`. Said-yes is not read on a first link from a row that already
  carries a Hub ID (`COPIED_YES`); a hand-made tab and a linked tab's
  typed-in rows keep theirs.
  Refused and put back: tax-id shapes, words in Seat, a fee on a non-flat,
  signed or season contract, a season player's row; >5 rows gone at once or a
  sort across sections is undone. A contract naming another concert too (its
  own rehearsals do not count) is paid and priced in the Hub: its Paid is
  fixed on every tab (`MULTI_PAID`) and its Pay, Cartage and doubling fees
  are locked, since one tab's edit would change the whole contract. On a
  copied tab's first link a Declined roster row stays that player's one row
  in any section; only a said-no-list name gets a new row. Never "simplify"
  the base away: without it a pass cannot tell which side changed. Spec:
  docs/aiso-personnel-screen.md "Step 4".
  **Roster seats and rows left alone** (#316, Dec 2026). The sync never
  rewrites a roster player's standing section or seat: a typed row that
  joins a roster player takes the roster's section and chair, and the row
  moves (or its cells are written back), listed with why. Every row the sync
  leaves alone or creates is listed on the Hub tab: an unknown Hub ID (read
  by name, never "taken off"), a name on the roster twice, an email with no
  name, a new player. Names match without accents (`personKey`), on the
  concert tabs and the Musicians tab alike; a name CHANGE is still
  accent-sensitive. A typed row with no usable Payment is never a $0 Draft:
  it waits, listed (`NO_FEE`), until a fee is typed; a typed 0 is a no-fee
  Draft on purpose. A join that would move a row counts toward
  `MAX_SHEET_MOVES`; past it, no such join is taken (`SORTED_WHY`). Money in
  the sheet goes through `moneyText()`: "1,200.00" and "1.200,00" are 1200,
  an ambiguous form is refused, and a blank Payment is put back. A Musicians
  pass that would change more than `MAX_SHEET_GONE` players' Status is put
  back whole, like mass vanishing. The status line's words live in
  `functions/src/sheetNotes.ts`, pinned in `sheetPlan.selfcheck.ts` (which
  also runs `sheetTable.selfcheck.ts`); they say when the workbook script has
  not rung for `QUIET_MS` (30 minutes).
- **An email from the sheet waits for staff** (#sheet-email, Grant
  2026-12-11). A new or changed Email from the sheet, and a typed-in row's
  first one, is stored as `personnelContacts.emailFromSheet` (+
  `emailFromSheetAt`), never as `email`. Invitations, broadcasts and nudges
  read `email` only; a player with an address waiting is not invited
  (`invitable()` in `concertRoster.ts`). The sync's view is `emailFromSheet ||
  email` (`sheetEmail()`), so the sheet keeps what was typed and nothing
  loops; Use it copies it into `email`, Keep removes it and the next pass
  writes the Hub's address back. A Hub-typed email settles any proposal.
  `src/director/personnel/emailFromSheet.ts` is the one definition. Only the
  functions write the proposal; a client may keep or remove it. Pinned in
  `sheetPlan.selfcheck.ts` §15, both sheet emulator proofs and
  `personnel-rules.emulator-check.mjs`.
- **Only a signed contract takes a payment** (#mark-paid, Dec 2026).
  `takesPayment()` in `src/director/personnel/contractMoney.ts` (Signed or
  Countersigned) is the one answer, asked by the card's Pay tab, the
  contract sheet and the manager's guard behind both. Mark paid asks first
  (`markPaidQuestion()`: amount, name first name first, method, day) and
  writes only on Record it; every payment delete asks first
  (`removePaymentQuestion()`) and deletes only on Remove it. The sheet asks
  the same predicate: `concertModel()` locks Paid with `UNSIGNED_PAID` on a
  contract that does not take payment, and `pay()` in `writeHub` refuses one
  again. On the player page the pay words follow the payments whatever the
  status, through `payState()`, the one total test. Pinned by
  `contractSheet.selfcheck.tsx`, `playerPage.selfcheck.ts`,
  `sheetPlan.selfcheck.ts` §7b and the sheet-push emulator proof 6b.
- **A concert row says its status in words** (#row-status; Grant,
  2026-12-20: the Sent pill, check and dollar had no key, and signed players
  showed nothing). Under each name, three labelled columns from
  `rowStatus()` in `concertRoster.ts`: Contract (None, Not sent, Sent,
  Signed, Countersigned, Void), Paid (Not due until `takesPayment`, then
  `payState`: Unpaid, Part paid, Paid, or No total) and Said yes, with a key
  above the cards. Contract opens the card on History, Paid on Pay, Said yes
  on Info. This concert's contract is `contractFor`, sorted by `byAgreement`
  (`personnelOrder.ts`): most agreed first, then newest, so a newer Draft
  never hides a signed contract (`officeCalls` sorts the same way). Never
  bring back an unlabelled icon on a row. Pinned in
  `concertRoster.selfcheck.ts` 4a.
- **A contract moves one way** (#contract-steps, Dec 2026). `contractStepOk()`,
  declared inside `match /contracts`, is the one answer, in two parts:
  `contractStampsOk()` (Draft to Sent carries `sentAt` number and `sentBy`
  text up to 254; a void carries `voidedAt`/`voidedBy` the same; no other step
  writes either pair) and `contractMoveOk()` (born Draft or Sent with no step
  records; Sent never back to Draft, so never deletable; Signed only with
  `signature`, `signedAt` and `recordedBy` equal to the signer-in's own
  address; Countersigned never back, `countersignedBy`/`At` written once; Void
  from any state, then note only). The hooks stamp `createdBy`,
  `sentAt`/`sentBy`, `recordedBy`, `voidedAt`/`voidedBy` (personnel builds
  only, in ternaries); History and the contract sheet read them. A new
  contract key goes in `contractShapeOk()` AND, if a step writes it,
  `contractStepOk()`. `mailQuietAt` is free on Draft and Sent (a quiet void
  carries its stamp) and refused on Signed, Countersigned and Void, because
  their `changed.hasOnly` lists leave it out. Mark sent's batch in
  `PersonnelManager.tsx` stamps a Draft it sends. A contract write the rules
  refuse says "reload", never Retry (`trackWrite(..., REFUSED_RELOADS)` in
  `useContracts.ts`, and Mark sent's `trackWrite(..., true)`, pinned in
  `contractMoney.selfcheck.ts`). Pinned in `personnel-rules.emulator-check.mjs`
  and `aiso-roles.emulator-check.mjs`.
- **A payment needs a signed contract, in the rules too.** Payment create and
  update `get` the contract and require Signed or Countersigned; delete does
  not, so taking a payment back always works. $0.01 to $100,000, and `paidOn`
  passes `calendarDate()` (declared inside `match /payments`) and `paidOnOk()`
  (screen); `contractMoney.selfcheck.ts` checks the two agree on every day of
  two years.
- **Log entries are bounded, and the writers clip** (the bounds are written
  out in each rule; `clipLogText()` in `src/director/logText.ts`):
  `loginEvents.name` and `activityLog.name` 300, `activityLog.action` 1 to
  100, `activityLog.detail` 500. The activity rule picks ONE test by the
  claimed role (`member` asks `isMember()`; anything else must be one of
  `isKnownRole()`'s five roles and asks `hasRole(<that label>)`): asking
  several role helpers runs a player's write past the per-request expression
  budget, and a refusal at the step limit fails
  `member-sign-in.emulator-proof.mjs`. `staffToken.selfcheck.ts` keeps the
  rule's five labels equal to `isKnownRole()`'s. Pinned in
  `directorRoles.selfcheck.ts`, `members-gate.emulator-check.mjs` and
  `staffToken.selfcheck.ts`.
- **A new rules helper goes inside the match block that uses it.** The
  database scope of `firestore.rules` is at the compiler's per-scope function
  limit (the ASYO demo project refused it once), and the emulator does not
  check that limit. `contractMoney.selfcheck.ts` keeps the contract and
  payment helpers inside their blocks.
- **Requests are sheet music and app issues; no time off** (#app-issue; Grant,
  2026-12-19: "time off is not relevant here"). The form offers "Sheet music"
  (stored kind `part`, live docs carry it), "Issues with the app"
  (`appIssue`) and "Something else" (`other`: its box is required, no other
  key). An app issue: a page from `ISSUE_PAGES`, a required description, an
  optional screenshot (PNG, JPEG or WebP under 10 MB), optional `blocking`
  (yes/no; a waiting yes is first in the office's list, "Stopping them",
  `isBlocking()`), `happenedAt` (datetime-local text on the org's clock,
  filled with now) and `often` (once/always), and the device facts the page
  adds itself (`deviceFacts()`: build id, user agent, screen size, Home
  Screen app or not). Sheet music and app issues take an optional `more`
  ("Anything else?", 1000). `memberRequestOk()` takes one shape per kind and
  refuses a new `timeOff`; older `timeOff` docs still show, answer (the
  Excused mark path stays) and withdraw. An app issue names the sender's
  `uid`, and the screenshot at `memberRequestShots/<id>/shot` (storage.rules)
  is created only by that account, only for a waiting app issue with `shot:
  true`, written after the report, create-only; staff read it with getBlob.
  The cleanup deletes an answered report's screenshot before the report. A
  call shows only the roll's "Excused" (memberHome `excused`); no "Ask for
  time off". Pinned in `playerPage.selfcheck.ts`, `officeCore.selfcheck.ts`,
  `messages-rules.emulator-check.mjs` and `members-gate.emulator-check.mjs`.
- **A player may withdraw their own request while it waits** (#member-requests,
  Dec 2026). `memberRequests` delete: `resource.data.status == 'pending' &&
  (isStaff() || isMemberOf(resource.data.personnelId))`; an answered request
  is still deleted by nobody. The page (`MemberRequests.tsx`) offers Withdraw
  on a waiting request only, never in the Player view, and asks first;
  `withdraw()` in `useMyRequests` refuses an answered one. A second request
  for a call or piece with one waiting is refused on the page (`askedAlready()`
  in `office/officeCore.ts`); there is no rules guard for it, on purpose (a
  call-derived doc id would stop a re-ask after a No). A waiting time-off
  request whose call is over or cancelled reads `lapsedWord()`, decided by
  reading that one call. Pinned in `officeCore.selfcheck.ts` and
  `messages-rules.emulator-check.mjs`.
- **A contract's `baseRateCents` is never below zero**, in `contractShapeOk()`
  and in the contract form. Pinned in `contractMoney.selfcheck.ts` and
  `personnel-rules.emulator-check.mjs`.
- **Invite is `inviteMember()` in `src/director/hooks/memberInvite.ts`**, which
  imports only `firebase/firestore` so `member-sign-in.emulator-proof.mjs` runs
  it against the real rules. Change Invite there, not in `useMemberEntries`. A
  non-Owner's one-address lookup (`where(documentId(), '==', email)` over
  member entries) is REFUSED, not empty, when the address holds no member
  entry, so `entryAt()` reads that refusal as "no entry"; the rules still
  judge the write. Pinned in `passwordSetup.selfcheck.ts` and the proof.
- **AISO takes no coursework uploads** (`submissions/`, `submissions-parts/`):
  gate-rules storage substitution makes both creates `if false`. A Storage
  rule cannot add a sign-in test there (two-document limit). The upload code
  never ships on a personnel site (`csp.selfcheck.mjs`). Pinned in
  `members-gate.emulator-check.mjs`.
- **A call that reaches no player says so** (#reach, Dec 2026).
  `contractReachNote()` / `serviceReachNote()` in `personnel/concertRoster.ts`
  ask `calledIds()` given the events, never a second answer, and both read a
  cancelled service as calling nobody. Shown on the contract form, the
  player card's contract list and the event form: a warning, never a block.
  Pinned in `concertRoster.selfcheck.ts`.
- **Who plays which part** (#part-assignment, Nov 2026): Personnel → a
  concert → Parts. `concertPersonnel.partHolders` (`{ pieceId, label,
  personnelIds }`) REPLACES the usual holders of one part on one piece at
  that concert; it never adds anyone to the concert. `partsForPlayer()` in
  `src/shared/memberView.ts` is the ONE answer for the player page, the staff
  card and the Parts view. Players get only `seats` (their own doubles) and
  `partChanges` (`mine` true/false, never another id) from `memberHome`.
  Hub only, not the sheet. Spec: docs/aiso-personnel-screen.md. On AISO a
  Librarian may change `partHolders` and nothing else on the record
  (#office-assign).
  **Per chair** (#parts-per-chair, Grant 2026-12-08: "assignments are to the
  notes that they are playing"): a file printed for several chairs ("Flute
  1-2") is one row per chair (`partChairs()`), a change is stored under the
  CHAIR label in the same `PartHolder` shape (no rules change), and each
  chair's holder gets the whole file. A change stored under the file's own
  label (before chairs) still governs every chair without its own and is
  shown with a Remove. `memberPart` reads `partAllowed()`, so deploy the
  personnel functions with the site or a player given a chair is refused the
  file the page lists.
  **A part change saves ONE chair** (#326): `savePartHolder(eventId, {
  pieceId, label, ids, usualIds })` in `useConcertPersonnel.ts` reads the
  stored record in a transaction and replaces only that entry
  (`applyPartChange` in `partAssignment.ts`), so two editors keep both
  changes. `savePartChange` is the policy: only a device that says it is
  offline queues a merge from the screen; online, any failure or no answer in
  `PART_SAVE_MS` (10 s) is refused with `PART_NOT_SAVED` and never followed
  by the whole-list write. Pinned in `partAssignment.selfcheck.ts` §8 and §8b
  and the pay-tier emulator check (a create on a concert with no record yet
  included).
- **A section's principal is per concert** (#section-principal, Grant
  2026-12-08): `concertPersonnel.principals` (`{ section, personnelId }`, one
  per section), ticked on the player's card. Not the roster
  (`sectionLeader` is standing) and not the contract: no pay moves. The
  principal takes chair 1 and the usual chair 1 takes their seat, on that
  concert only. `withPrincipals()` in `src/shared/memberView.ts` is the ONE
  answer, applied to the section cards, the Parts tab, the staff card and
  (through `memberHome`'s `chairs`) the player's own page and `memberPart`.
  `principalRows()` in `functions/src/memberPart.ts` is the ONE read of the
  principals' roster rows; `memberHome` and `memberPart` (`servePart`) both
  call it, so the page and the part guard seat a player the same way.
  Pinned in `passwordSetup.selfcheck.ts` and
  `member-sign-in.emulator-proof.mjs`. Rehearsals carry no mark, so the player page reads seats from concerts
  only. The roster's own seat is never written. The sheet is not told.
- **A principal chooses who plays their section's parts** (#principal-assign,
  Grant 2026-12-19). Seeing them was already there: `partsForPlayer` hands a
  concert's principal every book of the section they lead, `bowing`, shown as
  "For your section" and kept out of their concert book. Assigning is
  `src/shared/sectionLead.ts`: `sectionDesks` is what `memberHome` adds as
  `view.sections` (keys pinned in `memberView.selfcheck.ts`), only for a
  principal, only for the section they lead on a concert still to come that
  calls them: the section's called players (id, first name first, chair) and
  that concert's part changes on the section's books, where a player from
  another section is a count, never an id. `memberView` never adds it, so the
  staff Player view has none. A change goes through `memberPart` `{ assign }`
  (`assignChair` in `functions/src/memberPart.ts`): `sectionChange` checks
  the chair is a book of their section on a piece of that concert and every
  name is a section player there, on the server's own read; then ONE chair
  is saved with `applyPartChange` in a transaction, as the office's #326
  save. No rules change: players still have no write on `concertPersonnel`.
  The players' privacy page says a principal sees their section's names and
  chairs. Pinned in `memberView.selfcheck.ts`, `passwordSetup.selfcheck.ts`,
  `partAssignment.selfcheck.ts`, `playerPage.selfcheck.ts` and
  `member-sign-in.emulator-proof.mjs`.
  **The reader has a Principal button** (#principal-reader, Grant 2026-12-19): for that principal only, on a part or
  book of a concert they lead (never the Player view, concert mode, marking or a view-only score), a panel that is the
  same `SectionChairs` with the same `assignChair` save, for the piece on the page or any other on the concert
  (`PrincipalPanel`, `principalOptions` in MemberApp). Pinned in `playerPage.selfcheck.ts`.
  **The office has an Assign button** (#office-assign, Grant 2026-12-19): in the reader opened from Repertoire's posted
  parts or the office's Music Library (never the player page, concert mode, marking or a view-only score), for
  `assignsParts()` only (Owner, Admin, Personnel, Librarian; Grant: "conductor, personnel and librarian ... just as
  if they were principal"; the conductor writes from one of those). Its panel (`personnel/OfficeParts.tsx`, lazy) is
  Personnel → a concert → Parts itself (`PartsView`, `savePartHolder`), for any concert the piece is on, the piece on
  the page open first. A Librarian reads neither the roster nor contracts (pay tier): the panel asks `memberLibrary`
  op `calls` (`functions/src/officeCalls.ts`: the concert's called players, `OFFICE_CALL_KEYS` only, never a fee,
  note, contact or contract id) and reads `concertPersonnel` itself. AISO's generated rules (`OFFICE_ASSIGN` in
  `scripts/gate-rules.mjs`, nothing in `firestore.rules`) let `concertDesk()` read `concertPersonnel`, and let a
  Librarian write `partHolders` and the three stamps only (`librarianPartsOk`; delete stays `isPayroll()`). Roles are
  read ONCE (`deskRoles()`): `isPayroll() || isLibrarianRole()` ran a player's read past the 1000-expression budget.
  A Librarian's save is never queued (`savePartHolder(..., fresh)`). Personnel passes `assignsParts` but cannot open
  posted parts (Storage `members/parts` is staff and Librarian), so it assigns on Personnel → Parts; Storage was not
  widened. Proven in `aiso-roles.emulator-check.mjs`; pinned in `playerPage.selfcheck.ts`,
  `passwordSetup.selfcheck.ts` and `library.selfcheck.ts`. Deploy the AISO functions with the site.
  **Every door hands the reader the same tools** (#same-reader; Grant, 2026-12-20: "the same functions... for all
  logins"). The player page, the office's Music Library (shelf, setlists, score books) and Repertoire all open
  `PartReader` with marks, layers, the setlist or book pieces, and the Score button (`scoreFor`: the office's comes from
  `LibrarySheet`, every posted score). Only these differ, by the rules: Principal (a concert's principal), Assign
  (`assignsParts()`), and view-only study scores for a player. A new door passes the same props.
  Repertoire's posted part gets both from `repertoire/postedPartsReader.ts` (personnel only, called behind
  `__ORG_PERSONNEL__`): the Setlist is the next coming concert's program with this piece (else the last), a tap opens
  the same part name on that piece, else its score; Score is the piece's posted score.
- **The concertmaster bows every string book** (#concertmaster, Grant
  2026-12-13). `personnel.concertmaster` is STANDING (true or absent, never
  false; rules refuse anything else), at most one, set by the office
  (`runsTheOffice()`) on the player card's Info tab, which clears any other
  first. Not on the contract: no pay moves. `partsForPlayer(..., concertmaster)`
  adds every `isStringBook()` (violin, viola, cello, bass, through
  `partIsMine`, so Bass Trombone, Bass Clarinet, Contrabassoon, Bass Drum and
  a solo violin are not string books) of every piece on their calls, marked
  `bowing`. `pieceParts()` carries it, so My parts, the part guard
  (`memberPart`) and the staff card agree. A part change never takes a
  bowing book away. Bowing books are listed with "For bowing" but stay out of
  the concert's part book, a rehearsal's own order and the parts kept ahead:
  the player still performs from their own chair. The key is in
  `MEMBER_PERSON_KEYS`. The sheet never names it (pinned). Pinned in
  `memberView.selfcheck.ts`, `passwordSetup.selfcheck.ts`,
  `personnel-rules.emulator-check.mjs` and `member-sign-in.emulator-proof.mjs`.
- **A chair for one concert only** (#concert-chair, #320, Dec 2026).
  `concertPersonnel.chairs` (`{ personnelId, section, seat? }`) seats a
  roster player in a section and chair on that concert only; the roster's own
  section and seat are never written. `withConcertChairs()` in
  `src/shared/memberView.ts` is the ONE reader, applied before
  `withPrincipals()` by the Personnel screen, `memberView()` (memberHome,
  servePart) and `sheetPush.ts`. The sheet IS told (unlike principals): its
  tab shows the concert chair, and a Section or Seat edit on such a row moves
  the chair, not the roster. With a concert chair set, the player card's
  Section and Chair edit that chair, labelled "on this concert".
  Rules: each element a write ADDS to `chairs` or `principals` is checked
  (`seatListOk`, exact keys, bounded strings, `seat` int), one at a time or
  copied from the concert named in `copiedFrom`, because checking every
  element blows the 1000-expression limit. The write rule tests the role as a
  ternary (`isStaff() ? (...) : false`), never as the first term of an `&&`:
  after a refused role, `&&` terms still count toward the budget and a
  player's write ended at the step limit instead of a plain refusal. Pinned in
  `memberView.selfcheck.ts`, `passwordSetup.selfcheck.ts`,
  `personnel-rules.emulator-check.mjs`, `member-sign-in.emulator-proof.mjs`
  and `sheet-push.emulator-proof.mjs` 5c.
- **The office's Event form and piece form guard their records**
  (#office-guards, #330, Dec 2026, personnel builds).
  `src/director/schedule/formGuards.ts` holds the pure answers:
  `formChanged`/`formBase` (blank equals absent), `contractsNaming` (Void
  included), `callsUsingPiece` (either side of the link), `deleteCallVerdict`
  (Confirm only after a server read that succeeded and found no contract),
  `uncancelledReceipt` and `cancelPostId`. Escape, Back, the close button, a
  click outside and Cancel go through `closeOrAsk` and ask "Discard
  changes?"; a no re-arms Back with `registerOverlayClose(() => {})()`.
  Delete on a call a contract names is refused with "Cancel the call
  instead" (`DeleteCall` reads contracts from the server only after Delete is
  pressed, and fails closed). The form's cancel records its post in
  `changeAnnouncementId`; un-cancelling clears the cancel's note, drops the
  cancel from `changeFrom` (keeping any move) and takes down that post only.
  A piece on any call cannot be deleted; deleting one removes its
  `partHolders` in the same batch and never its Storage files, and a role
  that cannot write `concertPersonnel` is refused a piece with posted parts.
  No Part books, no seating roster and no new part links on personnel builds:
  parts reach players through Posted parts only, and staff open them in
  `PartReader`. Existing part links on pieces stay readable until the office
  clears them. Uploads (`FileUpload.tsx`) keep download URLs on purpose.
  Pinned in `playerPage.selfcheck.ts`.
- **Seats on a concert are the concert's** (#331, Dec 2026).
  `nextSeat(seated, needed, roster)` counts only the players ON the concert;
  the roster only says whether the section uses seats. A new player's standing
  seat is `rosterSeat()`, from the roster's own seats, and a different concert
  chair is stored as a concert-only chair. Joining a concert keeps a player's
  own chair while it is free (`joinSeat()`), else the section's next free
  chair, stored as that concert's chair; the chair is saved before the
  contract (no contract without it), and one add runs at a time per section.
  A typed concert chair another player holds is refused (`chairTakenLine()`).
  `setConcertChair` changes one player's entry in a transaction, is never
  queued (refused offline) and returns whether it saved. A save with no answer
  in 10 s never says "not saved" (`confirmedSave` in `partAssignment.ts`, for
  chairs and part changes): it says "Could not confirm the save. Check it
  before trying again.", since the transaction may still land. Pinned in
  `concertRoster.selfcheck.ts` and `partAssignment.selfcheck.ts`.
- **Delete Person is refused while any contract names the person**, asked of
  the server at delete time (`limit(1)`), and refused when it cannot be asked.
  Then `personnel` and `personnelContacts` go in one batch
  (`usePersonnel.deletePersonnel`), and only then the sign-in (Retry in the
  tray if it fails). Offered to `runsTheOffice()` only. Undo restores the card
  and `undoContact()`'s fields; no Undo at all when the card holds
  `emailFromSheet` (a restore without it would make the next sheet pass write
  the Hub's old or blank email over the sheet's). Pinned in
  `concertRoster.selfcheck.ts`.
- **The roster import names what differs** (`differsFrom()` in
  `importPlan.ts`, filled cells only) and leaves those players alone. An
  Instrument cell joins a section of the same `scoreOrderRank` that
  `namesInstrument()` agrees is the same instrument (either way round, plurals
  read as singular) before a new one is made (`sectionForInstrument()`).
  Pinned in `importPlan.selfcheck.ts`.
- **The sheet's quiet words are `src/shared/sheetQuiet.ts`** (zero imports),
  used by `functions/src/sheetNotes.ts` and the Personnel screen, which shows
  them from `status.at` even when no pass ran. A part request opens
  `/director/personnel?event=<id>&parts=1` (`partRequestConcert()`), that
  concert's Parts tab.
- **Copy from last concert** copies sections, chairs needed, principals,
  concert chairs and part assignments for pieces on the new program
  (`copiedSetup()` in `concertRoster.ts`), never contracts, said-yes or
  payments. It writes `copiedFrom`, which is what lets the rules accept many
  seats in one write.
- **Reports** (#320): the day-of call list (`dayOfCalls()`, asks
  `calledIds()` given the events) and the 1099 file (`form1099Csv()` in
  `personnelCsv.ts`: payments by `paidOn` year, Owners and Admins only, no tax
  number, which the Hub never holds).
- **Roll taken on a personnel service** is the school's `rollTaken` receipt,
  stamped for every ensemble on the call, or `_call` (`ROLL_CALL_KEY`) for a
  call with none (`withRollStamp()` in `personnelOrder.ts`). The stamp is
  `at`, `by`, `byRole` only, never an absent count: players read events on
  AISO. Finish roll is `runsTheOffice()` only, since Personnel cannot write
  events.
- **Saved venues** are `locations` docs with an optional `address`; no rules
  change.
- **Replace a part** goes through the personnel function `replacePart`
  (`functions/src/partReplace.ts`): staff only, the path must already be a
  part on the card, PDF only, at most `MAX_PART_BYTES`, an oversized
  `content-length` refused before reading, a claim on the part (`entryLock`,
  `part__<hash>`) while it saves the file and sets the card's `sha256`, on
  `capped` instances. `ReplacePart` and `SavedVenues` are lazy and null on the
  school build. Storage keeps no client writes under `members/parts/`.
- **A heavy scanned part is flagged, never changed** (#part-budget,
  `personnel/partBudget.ts`): over 500 KB a page, or a largest picture over
  12 megapixels, `ingest-bottega-set.mjs` prints `HEAVY, posted as it is` and
  `ReplacePart` says so after it replaces. Do not make it refuse (the 9 MB
  limit already does that) and do not downsample: a part's `sha256` is what
  saved copies and marks are matched to. The module imports nothing at load
  (pdf-lib comes in when a part is measured). Pinned in
  `partBudget.selfcheck.ts`.
- **Personnel on a phone**: below 600px the tools, tiles and sheet link fold
  behind one Tools button (a sheet with a sync problem stays shown), and the
  filters scroll in one row. Section cards, rows, the player card body and the
  concert picker use `minmax(0, 1fr)` columns, so nothing slides sideways at
  320px.
- `personnel/fixtureWrites.ts` makes the fixture build's edits stick in
  memory. It lives in the screen's chunk ON PURPOSE: the shared paid-roster
  hooks are also in the school's bundle (staff search), and putting it there
  moved the NWSA build.
- **Every payment write leaves a record** (#payment-log, Dec 2026).
  `paymentLog/{id}` is written in the SAME batch as the payment
  (`paymentRecord()` in `contractMoney.ts`; delete records are
  `del_<paymentId>_<logId>`, `deleteRecordId()`). `firestore.rules` refuses a
  payment create, change or delete without its matching record, a change
  record must show a change, and no client updates or deletes a record. A new
  payment write path must write the record too: a function (Admin SDK,
  unchecked by rules) does it itself, as `sheetPush.ts` does. A payment is
  more than $0 (`payableCents()`, rules `amountCents > 0`). The cleanup keeps
  records with their payments and deletes ones whose contract is gone.
- **Pay methods offered are org config** (`payMethods`; AISO: check only).
  Screens read `payMethodChoices()`; a stored method not offered still shows.
  The rules' allowlist stays wider.
- **The after-concert cleanup** also keeps pay method and handle while money
  is owed, and deletes a removed player's `loginEvents` and `activityLog`.

## Messages to players (Nov 2026, #messages, personnel orgs)

"Accountable messages, no chat room." Three things, all personnel-org only
(the school's rules, functions bundle and dist are unchanged):

- **Tracked broadcasts.** Owner/Director write to everyone, a section or one
  player (Messages → Write to players). The press writes a REQUEST to
  `memberMailQueue` (subject, body, audience, `byEmail` bound to the token; no
  address anywhere in it). `memberMailSend` (functions/src/memberMessages.ts,
  pure logic in `memberMail.ts`) re-checks it, reads recipients from the
  stored roster (`personnel` + `personnelContacts`: Contracted players for
  everyone/section, a SubList player only when named, never Inactive), writes
  ONE `mail/<queueId>_<personnelId>` per person with `create()` (a retry sends
  nothing twice) and one row per player under `memberMailQueue/<id>/to/`
  (queued / no-address). `memberMailStatus` carries the extension's verdict
  onto that row (sent / failed + a plain reason), exactly as the school's
  `mailStatusWriteback` does for grades; the school's is NOT reused or
  edited. The Sent list reads those rows. Caps: subject 150, body 5000, 200
  recipients a request, 300 mails per UTC day (`memberMailCaps/<day>`; over
  the cap sends NOTHING, never half a roster), reply-to the real sender,
  `expireAt` 30 days on `mail`, 90 on the queue and its rows. Merge field:
  `{name}` only. `mail` stays denied to every client.
  A broadcast's last line says who it went to (`audienceLine()` in
  `functions/src/memberMail.ts`): all contracted players, the section by
  name, or the call by `contractLabel()`. None on a message to one player.
  Never merged. Pinned in `memberMail.selfcheck.ts`.
- **The mail count** (#332). Write to players shows "N of 175 left today".
  `useMailLeft()` in `src/director/office/useOffice.ts` reads
  `memberMailCaps/<UTC day>` live and moves to the new day at UTC midnight and
  when the tab comes back into view; `mailCapDay()` (equal to the function's
  `capDay`) and `mailLeft()` are in `officeCore.ts`. Send stays off when a
  message needs more emails than are left, and stays allowed while the count
  is unknown (the function refuses over the cap). The read is AISO only
  (`scripts/gate-rules.mjs` substitution 9), owner or director (Admin on
  AISO), with no client write; the school's rules have no `memberMailCaps`
  clause. Pinned in `officeCore.selfcheck.ts` and
  `messages-rules.emulator-check.mjs`.
- **An announcement can also be emailed** (#announce-email; Grant,
  2026-12-19). The announcement form's "Also email everyone"
  (`announcements/AnnounceEmail.tsx`, lazy, personnel only) is a Write to
  players request and nothing else: `announcementMail()` in `officeCore.ts`
  makes `{ audience: 'all', subject, body }` (title; the post's rich text as
  plain text through `richTextToPlain`, cut to `BODY_MAX`; a link to
  `/announcements#ann-<id>`), sent by `useBroadcasts().send` after the post
  saved and has its id, so the same queue, function, daily count and Sent
  list. Same question first (`sendQuestion()`, the one wording Write uses,
  with the time for a later one) and the same tax
  number refusal (which stops the Post as well). Over the day's count, Post
  posts without the email. It is the third row of the form's When block
  (#send-later). Offered only to `runsTheOffice()`, and only for a post
  shown to Everyone (no broadcast audience matches one group). A post set to
  go up later emails at its post time (Grant, 2026-12-20): the request
  carries `sendAt` (the minute sweep sends it, #send-later) and the fixed id
  `postMailId(post, time)`, so the form finds it again. Opening the post
  ticks the box when it is still waiting; Save cancels it and writes it
  afresh (new time or words, or nothing if unticked), and writes nothing new
  if the cancel failed (the sweep took it); Delete and Archive cancel it.
  Only the form does this, so a post made with the box must be changed there.
  The draft keeps the box (`AnnFields.emailAll`). The form's hooks for it
  are build-time conditional (`__ORG_PERSONNEL__ ? useState(...) :
  undefined`), so the school's dist stays byte-identical. Pinned in
  `officeCore.selfcheck.ts` and `drafts.selfcheck.ts`.
- **Office threads.** ONE `threads/<personnelId>` per player, shared by all
  Owner/Directors (the Requests pattern: one inbox, not one per staff
  member). A player reads and writes only their own (`isMemberOf(pid)`: their
  honoured member entry's `personnelId`, never the request's). Messages are
  append-only (no edit, no delete), text ≤ 2000, `at` within -1 day/+10
  minutes of the server clock. The thread doc is the function's summary
  (`officeMessageSent`: last message, who wrote it); the only client write
  to it is a read stamp, one key per side (`staffReadAt` / `memberReadAt`).
  Unread = last message is from the other side and newer than your stamp
  (`office/officeCore.ts`). A message to a player who has set a password sends
  an email NUDGE with no message text (it may mention pay), at most every two
  hours per thread, inside the same daily cap. Messages is the personnel
  org's `messages` tab (the public Contact Us inbox is its "Website form"
  pane), so there is no new tab and no new nav row.
- **The office hears about it** (Dec 2026). A player's message
  (`officeMessageSent`) or new request (`memberRequestFiled`) sends the
  office (`contactEmail`) a short email with no text, linking to Messages or
  Requests. One stamp per player (`officeAlerts/{personnelId}`, server only)
  covers both, so at most one alert per player every two hours. The stamp,
  the day's count and the `mail` doc are written in ONE transaction. The
  last `OFFICE_RESERVE` (25) of the daily cap is the office's: broadcasts and
  nudges stop at 275. That is the Hub's own count, not a promise against
  Gmail's limit, which also counts invitations. The staff phone menu shows a
  dot while something waits.
- **Section chat links.** `sectionLinks/<slug of the section>` holds one
  optional https link (WhatsApp, WeChat, GroupMe...). Staff write; any player
  can read them all (a link is only as private as its members), and the app
  shows each player their own section's. The Hub relays NO player-to-player
  message and is not a custodian of any conversation between players.
- **Phone alerts for players** (#player-push; Grant, 2026-12-11, reversing
  the earlier "not built"). A player turns them on from their own page
  ("Alerts on this phone", `member/MemberAlerts.tsx` + `member/memberPush.ts`).
  A same-day change or cancellation with a change note, to a service that
  CALLS them, buzzes the phone. Who it reaches is `calledIds()` given the
  events, over the contracts the player's page sees, across
  `callsUntil(today)` (`functions/src/memberPush.ts`), never a second answer.
  AISO's `pushOnEventChange` in `personnelIndex.ts` is the school's
  `handleEventChange` with that reach: same-day test, `pushSent` claim,
  `buildPushPayload` words (title or group and the note; no name, no pay).
  Staff and family records are never sent from it. The record is
  `{ token, personnelId, createdAt, updatedAt }` at the token's hash
  (`MEMBER_SUB_KEYS`); its rule `pushMemberSub()` (`isMemberOf`, exact keys,
  no read, no update, delete by id) exists only in the generated
  `firestore.aiso.rules`, through gate-rules substitution 7, so the school's
  push rules are unchanged. Never offered in the staff Player view. Sign out
  and the auth listener turn it off, on the staff app and on the light player
  door (`PersonnelEntry.tsx`, inside the same AuthGate). AuthGate loads it by
  a personnel-only lazy import, and `memberPush.ts` fetches its own FCM token,
  because a new export from `pushClient.ts` moved the school's build. iPhone:
  Home Screen app only. The players' privacy page lists the record; change
  what it holds and that page together. Pinned in `pushAlerts.selfcheck.ts`,
  `pushSend.selfcheck.ts`, `csp.selfcheck.mjs` and
  `aiso-roles.emulator-check.mjs`. Staff still have no Phone alerts door on a
  personnel build. The FCM v1 API state is line 14 of *AISO console settings*.
- **A player on Google counts only on the tied account** (review,
  2026-12-08): `memberGoogleTied()` in `isMember()` / `isMemberOf()`, the
  member functions' own test (`memberToken.ts`), with or without the
  sign-in switch. Before it, while the switch was off, a Google session on
  an invited address that was never tied read and wrote that player's
  thread and requests. Pinned in `staffToken.selfcheck.ts`.
- Proof: `scripts/messages-rules.emulator-check.mjs` (the rules, 155 cases),
  `scripts/member-messages.emulator-proof.mjs` (the real trigger code on the
  emulator), `functions/src/memberMail.selfcheck.ts`,
  `src/director/office/officeCore.selfcheck.ts` (also checks the screen's
  "reaches N players" preview against the function's own plan).
- **A send is never lost silently** (Dec 2026). A message from either side,
  and a player's request, report sent / queued / refused / failed through
  `settleSend()` in `office/officeCore.ts` (wrapped by `sendOutcome()` in
  `useOffice.ts`). A write that was queued and is refused later goes to
  `onLate`: the words come back into the box, and staff also see it in the
  save tray. Answering a request is ONE `writeBatch` (answer, Excused mark,
  message); keep it one. An answered `memberRequests` doc cannot be deleted
  (rules and hook). `clearDrafts()` removes the `hub.msgDraft.*` and
  `hub.officeDraft.*` drafts in AuthGate's personnel sign-out branch. Every
  box whose words are kept refuses `hasTaxId()` on submit.
- Keep out of the school's bundle: the Office screen, its hooks and the badge
  load only through `__ORG_PERSONNEL__` ternaries in DirectorApp.tsx. A
  JSX child like `{__ORG_PERSONNEL__ && tab === 'x' && ...}` leaves a stray
  `!1` in the school build and moves its hash: put personnel-only content
  inside a ternary on an EXISTING child instead. In shared screens, never
  destructure a new prop in a shared component such as `EventChip`, and never
  add a `useState` there: either changes the school's compiled function and
  moves the `[sw-precache]` hash. A personnel-only UI state that needs no new
  hook can use a native `<details>` plus a sibling rule in
  `personnelLook.css`.
- **Contract emails** (#contract-mail, Dec 2026). `memberContractMail`
  (`contracts/{id}` onWrite) emails the player when a contract becomes Sent
  ("ready"), when a Sent contract changes in a field the player's page shows
  ("was updated"), and when a Sent, Signed or Countersigned contract is
  voided ("was withdrawn"). `contractNotice()` and `contractLabel()` in
  `src/shared/memberView.ts` are the one answer to when it sends and what it
  names. It names the concert, links to the Hub, and never carries terms or
  amounts. It goes only to a player who has set a password
  (`signsInMember()`), never to an archived one (`playerEnded()`), and only
  at `personnelContacts.email`.
- **Only a person's Hub change emails.** A write no person made stamps
  `mailQuietAt` equal to its own `updatedAt` (`quietWrite()`): every
  `sheetPush` contract update, and the Hub's automatic doubling-fee write
  (`updateContract(..., { quiet: true })`). A new automatic contract write
  must stamp it too, or a sheet pass could mail the whole roster. The rules
  refuse the stamp on a void of a signed contract.
- **One queue step for throttled mail.** `queueThrottled()` in
  `functions/src/memberMessages.ts` is the stamp, the place on the daily
  count and the mail doc, in one transaction with one read. The office alert
  uses it at `MAIL_LINE.office`, the contract email at `MAIL_LINE.broadcast`
  with `contractMail/{id}`. At most one contract email every two hours: a
  later change, a withdrawal included, sends nothing, and the player's page
  always shows the contract as it stands.
- **Mark sent is one batch.** `markSent()` in `PersonnelManager.tsx` moves
  the contract to Sent and, for an Owner or Admin, writes a thread line
  tagged `contractId`. `officeMessageSent` sends no nudge for a tagged line.
  The Personnel role's Mark sent writes no line (the thread rules are
  `isStaff()`). The nudge goes only to players who have set a password
  (`signsInMember()`), and says that replying to the email does not reach the
  thread.
- **Players on one call** (`audience: 'call'`, `eventId`, a string of at
  most 128 characters on any audience). The function reads the call and asks
  `playersCalled()` (`personnel/personnelOrder.ts`) over the contracts in
  `MEMBER_CONTRACT_STATUSES`, with the call window's events: the same answer
  as player alerts and the player page, never a second one. `previewReach()`
  mirrors `planRecipients()`, and `officeCore.selfcheck.ts` compares them.
  "Email the players on this call" is `runsTheOffice()` only.
- **A doubler is one chair per section, and only chairs.** A section reaches
  its doublers on the next concert (`nextConcert()`, `sectionDoublers()`),
  subs included. The seating cards (`seatRows`) and the player's own page
  (`memberView` seats) count one chair per section a doubler sits in. Pay (a
  doubling fee per extra seat in `sheetPush`) and the equipment tally are
  not this rule.
- **A shared address sends once.** The second player gets a `shared` row
  with `with`. Sent pills come from `broadcastPill()` and `tally()`. A
  `queued` row older than `STALE_MS` (one day) reads "Not sent". A request
  with neither `counts.sent` nor `counts.failed` predates the counts and reads
  "To N players", never "Not sent"; `memberMailSend` writes both at 0 before
  any mail.
- **AISO words.** Failure reasons come from `memberMailError()`, never the
  school's `plainMailError`. The cap refusal names the reset time in the
  org's zone (`capResetsAt()`). Function logs carry `errCode(err)` only.
- **Leaving an overlay for another screen.** A button inside a
  `closeOnBack` drawer that moves to another screen calls `navigate(to, {
  replace: leaveOverlays() })` (`src/shared/overlayBack.ts`): the new page
  takes the overlays' history entry. A pushed move is undone by that entry's
  pop, and on a phone the Schedule day page keeps the entry until Schedule
  unmounts, so waiting for the pop never ends.
- **On AISO the urgent-post relay** (`announcements/urgentRelay.ts`) is a
  no-op: AISO has no family push, and players get phone alerts through their
  own page.

## After a concert: save a copy, then clear (Dec 2026, #aiso-retention, personnel orgs)

Grant's call, 2026-12-06, changed 2026-12-11 for the 1099s ("Yes, keep
them"). `scripts/aiso-after-concert.mjs` (*AISO after-concert cleanup*
workflow, `--through <last concert date>`, optional `--1099s-filed <year>`)
is the ONE place player data leaves the Hub. Preview by default; `--apply`
saves the copy first and deletes only after reading it back.
`aisymphony-hub` only.

- **A player's own marks on parts are kept** (#reader-markings). The run
  deletes `markings/<player>/...` (marks, and settings for a part) only once that player's roster
  row is gone (removed by a run, or deleted in the app) AND the newest of them is over `KEEP_MARKS_DAYS` (400) old (#reader-retention): do not make it delete with the row again, and do not let a mark with no time on it count as old; `partFetches/<player>` goes with the row at once; staff marks (`staff:<uid>`) are never deleted here.
- **The copy lives in the project's own Storage** (`exports/`, which no rule
  matches, so only the console opens it): every contract and payment (kept
  four years for taxes), the roll, and the roster with email, phone, W-9
  status and union local. Never in this repo or an Actions artifact, and the
  log prints counts only (personnel ids can be name slugs).
- **Kept until the year's 1099s are filed.** AISO pays contractors and sends
  1099-NEC forms by Jan 31. A contract stays while any payment on it falls in
  a year not marked filed, or while it is not Void and not paid in full
  (payments reaching `contractTotalCents`, the sheet's and the Personnel
  card's own test, so part paid is kept); its payments stay with it. Such a
  contract on a finished concert holds that concert's tab open, and the run's
  log says how many, and to pay or void them. "Filed" is `--1099s-filed YYYY` (that year and every year
  before), given on a run after filing, NEVER guessed from the date; it is
  refused for this year or later. Anyone the Hub still holds a contract or a
  payment for keeps their roster row, email and mailing address. An Inactive
  player kept for a 1099 loses only their sign-in entry, account and
  emergency and pay fields.
- **A season contract with no end date (none, or blank) is never deleted**,
  nor its payments. "Done" for a season contract means a real end date on or
  before `--through`.
- **The date is bounded**: `--through` after today (Georgia) or more than 7
  days after the last concert on or before it is refused, so a typed year
  deletes nothing.
- **A concert's sheet tab is never emptied** (#aiso-personnel step 4 syncs it
  both ways). A finished concert stays open, its tab linked and its
  concertPersonnel and every contract that calls it kept, until all of those
  contracts can go. Then the cleanup deletes its `sheetLinks` entry FIRST,
  waits until no pass holds `signInLocks/sheet__<linkId>`, deletes its
  `sheetState`, and only then the rest. No pass writes that tab again. Proved
  in `sheet-push.emulator-proof.mjs` §14.
- **Deleted**: settled contracts and their payments; the roll of finished
  services; concertPersonnel of closed concerts; office messages, requests,
  broadcast records and finished mail up to the date; emergency contacts and
  pay method/handle of every kept player, and the address of anyone the Hub
  holds no contract or payment for; Inactive players whole when nothing is
  kept for them. An Inactive player still on a concert to come is held back
  whole. Also Contact form messages (`parentMessages`) up to the date,
  one-at-a-time sign-in claims (`signInLocks`) older than a day, and every
  kept player's `contacts.extra`. A player request still waiting, or about a
  service still to come, is kept. A removed player's sign-in account is
  deleted before their `passwordSetup`, `loginEvents`, `activityLog` and
  `directors` entry (`applyPlan`'s `deleteAccounts`), so a failed account
  delete keeps all of them for the next run; `auth/user-not-found` counts as
  deleted. Every Inactive player's `pushSubscriptions` records go when the
  run removes their sign-in (read by `personnelId`, deleted after the
  accounts and before the entries).
- **Kept**: Contracted and Sub list players and their sign-ins, music, parts,
  events, chat links. Its `--selfcheck` pins all of it.

## Playing-exam grading — one line, one rubric (Sept 2026, #exam-rubric)

The grade sheet used to be two lists of the SAME people: a roster row that
said "Submitted", and a separate "Video submissions" section further down
carrying everything a grader actually needed. You read a name twice to grade
it once, and the video opened in another tab. It is one list now — the row IS
the submission, and opening it plays the video with the rubric under it
(`src/director/assignments/GradeRow.tsx`). Two things must not regress:

- **Only the OPEN row renders a `<video>`.** A playing exam is up to 500 MB
  per student, and a player on every row would start pulling a roster's worth
  of video because a page rendered. THAT is the invariant; the `preload` value
  is not, and `preload="none"` was tried and reverted the same day. It leaves
  the element at `readyState` 0 with `duration` NaN, so the player is a dead
  black rectangle reading 0:00 with no total time and no first frame — it
  reads as "not playable" and the grader goes back to the link, which is the
  whole thing this screen replaced. `preload="metadata"` fetches the header
  and stops (measured: ~7 MB of a 40 MB file, bounded by the browser's own
  forward buffer) on a row the director deliberately opened. Do not "save
  bandwidth" by putting it back to none.
- **A submission from someone no longer on the roster still shows** (the
  "Videos from students not on this list" fold). Merging a submission-anchored
  list into a roster-anchored one is exactly where those would have vanished.

`src/director/examRubric.ts` is the ONE definition of what a rubric is and
what it adds up to; `examRubric.selfcheck.ts` pins it in the deploy workflow.

- **The rubric belongs to the EXAM, not to the app.** Another director weights
  a playing exam their own way, and a scale check is not a concerto jury. It
  is `Assignment.rubric`, seeded from the grader's own `directors/{email}`
  `examRubric`, edited on the assignment.
- **Three states, all meaningful.** ABSENT = nobody chose, so
  `rubricForAssignment()` falls back to the grader's default (Playing Exam
  only) — which is the whole reason exams created before this need no
  migration. A LIST is the exam's own. **EMPTY is not absent** — it means the
  director turned rubric grading off for that exam and must never be
  re-defaulted.
- **`examRubric` is in the directors self-update `hasOnly([...])` list in
  `firestore.rules`.** Same trap as `lessonSlots`/`lessonLogSheets`: drop it
  and saving a default starts failing silently.
- **An unscored line is not a zero.** A partial rubric produces no grade at
  all (`rubricScores()` returns null) and Confirm stays disabled. A rubric
  that shows 58 because four of six boxes are filled is a failing grade
  nobody gave.
- **A confirmed grade snapshots its own lines** (`AssignmentResult.rubric`
  carries each line's label, worth AND points). Re-weighting the exam
  afterwards therefore cannot rewrite a grade already filed; the row says it
  was given on an earlier rubric instead. `score` stays the whole-number
  percent, so a rubric that totals 60 still files a gradebook number.
- Grades are staff-only and have no public projection — `assignmentResults`
  never reaches the student site. Showing a student their own breakdown would
  be a NEW mirror with its own pinned allowlist, never a loosened read rule.

## "Which semester is it" — one answer (Sept 2026, #current-term)

`currentTerm(terms, today)` in `src/shared/concertCheckin.ts` is the ONE
answer, beside `termForDate` where a term is already defined. Every screen
that opens on a term defaults through it: the Assignments list, and a new
jury's term. Do NOT add month arithmetic anywhere in `src/` — a term's dates
are ORG CONFIG (`ORG.terms`, editable in Settings) because Fall does not start
on the first of August. At NWSA it starts Aug 17, and the hardcoded ">= month
8" guess is wrong for Aug 1-16, the winter gap, and all of June-July.

- Outside every term, `currentTerm` answers with the most recent term that has
  STARTED — in July that is the spring just finished, which is where the
  grades still being closed out are. Before the first term, the first one.
- An org with no `terms` configured (every org but NWSA today) gets `null`,
  and a screen with no term to show must show EVERYTHING rather than nothing.
  The Assignments filter renders only when `terms` is non-empty.
- An assignment due outside every term shows under "All semesters" only. It is
  never filed into the nearest term — a July make-up exam did not happen in a
  term nobody gave it in.
- **The applied-lesson log is deliberately NOT on this.** Its `TermRef`
  (`schoolYear` + Fall/Spring, month arithmetic in `src/director/lessonLog.ts`)
  is the identity of a stored `lessonLogSheets` key via `sheetKey()`. Those
  keys are live data; re-deriving them from `ORG.terms` would strand every
  sheet already written. It answers a different question — which printed sheet
  is this — and keeps its own math on purpose.
- `landingTerm()` decides which sheet a student opens on: the term we are in,
  falling back to their newest lesson's term only when this term has none.
  Following the newest lesson unconditionally was the bug — a standing weekly
  time generated in August writes lessons through May, so every student opened
  in September landed on the spring sheet. Pinned in `lessonLog.selfcheck.ts`.

## The CSP is generated, and it fails silently (Sept 2026, #csp)

`cspPlugin` in `vite.config.ts` injects a `<meta http-equiv>` policy at build
time — GitHub Pages cannot send headers, so this is the only delivery. It has
now shipped broken TWICE, and both times the failure looked like something
else entirely:

- `connect-src` was missing the Cloud Functions origin until three hours
  before the first concert that needed it. The function answered correctly and
  the browser refused to send the request; the page could only say "That did
  not reach the Hub."
- **`media-src` was missing altogether.** Storage was already listed for
  `connect-src`, so UPLOADING a playing exam worked and PLAYING one back did
  not: `<video>` fell through to `default-src 'self'`, the browser refused the
  media, and the player sat there with no error and no "cannot play" banner.
  The reported symptom was "it won't play, it won't load, nothing", and two
  plausible theories (the `preload` value, then a stale service worker) were
  both wrong before anyone looked at the policy.

**A CSP omission looks exactly like bad wifi from the inside.** Nothing
throws, no test fails, the feature is simply dead in the browser. So:

- **Every sink needs naming separately.** `media-src` does NOT fall back to
  `connect-src`; it falls back to `default-src`. Allowing Storage for one sink
  allows it for no other. Adding a feature that renders a NEW kind of remote
  resource means adding its directive in the SAME change.
- `blob:` must be listed explicitly wherever the app previews something a
  person just picked or recorded — `default-src 'self'` does not cover it.
- `scripts/csp.selfcheck.mjs` runs in `deploy.yml` AFTER the build (the
  policy only exists in the built `dist/index.html`) and pins the directives
  the app cannot work without, plus the guards that must not erode:
  `object-src 'none'`, `base-uri 'self'`, and no `'unsafe-inline'` in
  `script-src` (the two inline boot scripts are allowed by sha256 hash).

## Quarter grades and the district report (Sept 2026, #gradebook)

The Gradebook decides a quarter grade and builds the tables the teacher of
record is emailed. Four modules, three of them pure and pinned by a self-check
in `.github/actions/self-checks`.

- **The Hub does NOT grade attendance. The director does** (director's call,
  2026-09-14). An excused absence costs nothing and is a record only; an
  unexcused absence or lateness informs the Preparation mark, and by how much
  is a judgement made with the counts in view. So every category is a typed
  number, with the Hub's own records printed on the same line. Do not
  "finish the job" by computing one: roll here is exception-only, there is no
  Present record, and a rate resting on a denominator the director did not
  know they were creating is worse than a number they chose.
- **A box FOLLOWS the Hub until a director types over it** (the spreadsheet
  model, director 2026-10-14: "it should be continuously updating since it's
  all the same grades"). Playing Exams, Required Performance Attendance and the
  applied Lesson average are countable rather than observed, so they are LIVE:
  `buildTable()` in `src/director/grades/gradeTable.ts` works them out on every
  render from the exams, rolls, scans and lessons as they stand. They used to be
  a grey SUGGESTION that Fill COPIED into the box, and a copy is a snapshot —
  the lesson grades logged after the interim never reached the final, and an
  exam regraded after being added as a column never moved. Now a number typed
  into a box OVERRIDES the live one (as typing over a formula does);
  `categoryResult()` says which is which; a typed number is bold with a dot and
  its cell says "You typed 92. The Hub says 88." with "Undo: use the Hub
  number". **Never write a live number into a box** — that is the snapshot bug
  again. `fillValueFor()` is still the
  ONE answer to what Fill writes, and Fill is offered only on JUDGEMENT boxes,
  where nothing in the Hub can speak: full marks, never a computed value.
  Marks are keyed by PERIOD, not by interim-or-final, so what was entered at
  the interim is already there at the end of the quarter.
- **Automatic intake, no modes (Nov 2026 rebuild).** Every graded assignment of
  EVERY type, every concert required of someone on the table, and the lesson
  average is its own column, created by `buildTable()` the moment the first
  student on the table is graded — nobody adds a Hub column and nobody can
  remove one. A category is the mean of the cells that have a number, per
  student. Banned, and pinned by `gradeTable.selfcheck.ts` A1-A7: a hand-made
  column changing which Hub items count (the old "once one exam column exists
  the rest drop out" flip), a due-date or "as of" gate on an ASSIGNMENT grade
  (the "as of" date governs only dated things: concerts, lessons, roll), and a
  blank read as zero anywhere, the email and the college export included.
  Which category a type lands in is config (`assignmentTypes` on a category;
  anything unclaimed lands in the `suggest: 'exams'` one). A Hub column can be
  switched to "Not counting" (`off:<key>` on the table doc `_table`, filed as
  `${groupKey}_${periodId}__table` so no rules change); it stays on screen.
  Hand-made columns (`x:` grades, `d:` penalties) are registered on that same
  table doc. The UI may not say pinned, tally or suggest, and every button is
  one of a fixed list of verb phrases: the self-check reads the TSX for both.
- **High school and college never share a table (Nov 2026).** `tableSpecs()`
  is the ONE answer to which tabs exist: the configured district reports
  ("Camerata · HS"), any other HS group with a grade this quarter, and a
  College table for every group with college members that is the person's own
  (`assignedEnsembleIds`). `rosterFor()` filters by world, so a college student
  is never in the Brent Mounger email and a high schooler is never in a college
  table. A college student in Symphony is on "Orchestra · College", so the
  grade follows the student. College marks live in `gradeMarks` under
  `college:<ensembleId>` (no new collection, no rules change); a college
  table reads the student's old HS-key doc until its first save copies it
  across. College plan: `plans.college` in config (the default plan plus
  Applied Lessons, labels "Exams & Tests"). College tables end in "Copy the
  table": name, every column, category averages, final, blank never zero.
- **Re-normalize over scored categories** — the workbook's formula verbatim, so
  an unscored category leaves numerator and denominator both and an interim in
  week three is not dragged down by an exam that has not happened. A blank is
  never a zero (`gradeValue`, same fail-closed shape as `lessonGradeValue`).
  Below `COVERAGE_FLOOR` of the plan there is **no percent at all**: a
  confident 94 built from one category, arriving in a district gradebook, is
  the worst thing this code can produce.
- **`meetingsHeld` is the ROLL RECEIPT, not the calendar.** A rehearsal that
  was cancelled, moved, or never rolled is not a meeting anybody missed. It
  follows that skipping roll shrinks the number for everyone in the group,
  which is correct and is why the screen prints it beside the absences rather
  than hiding it inside a percentage.
- **School-day tardies are not attendance** and must never reach this module
  (#tardies). The four roll marks stay in SEPARATE buckets, because the
  director grades unexcused and excused differently and summing them would
  take that choice away.
- **`parseName()` is the ONE name parser, and the roster stores names BOTH
  ways.** Checked live 2026-09-14: 120 of 142 active students as
  "Rose, William F." and 22 as "Vincent T. Blades", with every student on the
  two district tables in the comma form. A parser that assumed one of them put
  the middle initial in the district's Last Name column and sorted the whole
  table by it. A comma is the signal and it is the only reliable one, since a
  two-word surname is indistinguishable from a middle name without being told.
- **The grading calendar is org config; there are NO interim dates.** The
  M-DCPS calendar publishes grading-period boundaries, a school-day count per
  quarter, and the days with no students. It publishes no interim date for any
  quarter. What exists is the teacher of record asking for the numbers by a
  given morning, which is a request and not a deadline this repo gets to
  store. An earlier pass derived one by back-solving a percentage through the
  quarter from one such request; it gave Sep 22 for Q1 and the real ask was a
  week earlier. `defaultCutoff` opens an interim on TODAY and the person
  running the report moves it.
  `gradingPeriods.selfcheck.ts` proves the configured boundaries plus
  `MDCPS_NO_SCHOOL` reproduce the district's printed counts exactly (45 / 46 /
  42 / 47, totalling 180). That only passes if the boundaries AND every
  no-school day are right, which is what makes it a test rather than a
  restatement.
- **An interim covers the QUARTER TO DATE**, never the weeks since the last
  report. Getting this wrong produces numbers that are individually plausible
  and collectively wrong.
- **A quarter already sent keeps its weights** (#gradebook-period-plans,
  director 2026-11-16). Weights are read on every render, so changing
  `grading.plans` re-grades every quarter on screen, including ones the
  district already has. A period's own `plans` replaces the standing plans for
  that period only, and `planFor()` in `ensembleGrades.ts` is the ONE
  resolver. Q1 2026 is frozen at Required Performance Attendance 15 (the
  standing plans dropped it to 10 from Q2). Before changing a standing weight
  mid-year, copy the current plans onto every quarter already sent.
  `gradingPeriods.selfcheck.ts` pins Q1's exact weights.
- **Every district-specific string is org config** (`ORG.grading`): the
  weights, the comment codes, the comment triggers (79 or lower, effort 3,
  conduct C or lower), the standing request shown at the top of the screen,
  and the three table layouts. Camerata carries a Last Name column and says
  "Behavior"; Symphony drops it and says "Conduct". That is a fact about the
  course SECTION, not anybody's preference, which is why it travels on the
  layout and not in `src/`.
- **`gradeMarks` is staff-only with no public projection, and is not getting
  one.** `assignmentResults` has none either; showing a student their own
  breakdown would be a NEW mirror with its own pinned allowlist, never a
  loosened read rule (#privacy). The doc id is
  `${groupKey}_${periodId}_${studentId}` and `firestore.rules` requires the
  key fields to MATCH it, so a document cannot claim to be about a group or a
  period it is not filed under.
- The applied table is the teacher's STUDIO: the union of `assignedStudentIds`
  with anyone they actually taught in the window. A student with no lesson
  logged still appears and shows an honest blank rather than dropping off the
  report.
- **`checkin.entryOnly` credits a concert on the ARRIVAL scan alone**, for the
  night the check-out station fails. `scansCredited()` in `concertCheckin.ts`
  is the ONE answer, called by the director's board, the grade evidence, and
  the Cloud Function behind the student's own tally — if those disagree, the
  student is holding the wrong number. Per event, with no site default: a
  default would quietly retire the check-out everywhere.
  Which concerts have it is `config/entry-only-concerts.json`, applied by the
  *Set concert entry-only* workflow, so the exemption and its reason are a diff
  rather than somebody's shell history.

- **Columns** (#gradebook-columns; one concert or exam 2026-10-01, rebuilt
  2026-10-14). A table's columns are the union of the keys its
  `gradeMarks.scores` docs hold, so there is no new collection and no rules
  change (`scores` is an open map), and `tallyGrade` (plan ids only) can never
  count a column as a category. `parseColumnKey()` is the ONE reader of four
  kinds: `concert:<eventId>` / `exam:<assignmentId>` (LINKED — blank is the
  Hub's live number, a typed number overrides), `x:<categoryId>:<label>` (a
  grade of the director's own, 0-100, averaged in) and
  `d:<categoryId>:<points>:<label>` (an INCIDENT count — a phone out, acting
  out — each one takes `points` off the box). A box is the average of its
  columns, or with no exam / concert columns of its live source; incident
  columns come off afterwards and **never create a score** (no base, no value),
  and a typed box is marked down too.
  A column exists because some doc holds its key, so ADDING one writes a
  literal `null` for the roster and CLEARING a cell writes `null` — never a
  delete, which could remove the last key a column had. Only Remove deletes
  (`REMOVE` in `useGradeMarks.writeCells`, which is also how a merge save
  clears: it deep-merges maps, so a key merely left out of a patch survives).
  The label is part of a field name, so `cleanLabel()` strips the characters a
  field name wants escaped. Concert numbers are `concertScore()`: in+out (or
  `scansCredited`) 100, one scan 50, none 0, a performer 100 unless the roll
  marked them Absent, and BLANK — never zero — for a concert that is not theirs,
  an excusal, or Absent (Excused).
  Four more rules, each found by an independent review of the first version
  (`gradeTable.selfcheck.ts` §9 pins them): a linked column follows the Hub only
  INSIDE the report's window (a concert dated after the "As of" date, or an exam
  due after it, is blank — a typed number there still counts) and the Add menus
  stop at the same cutoff; a CANCELLED concert's column is blank and says
  "(cancelled)"; someone in the AUDIENCE is measurable only when the concert is
  marked Required (no Required flag means no door station, and "no scan" must not
  read as "did not come"); and a performer's roll is read from the group whose
  concert it is — the table's own group when it plays, else the groups the
  student plays with there — so two district tables never disagree about one
  student at one concert. Any event marked Required counts whatever its type.
- **The screen waits for its records.** Numbers are built from eight listeners
  (students, events, roll, check-ins, overrides, assignments, results, lessons)
  plus `gradeMarks`; until all have answered a table is incomplete (a missing
  check-in reads as a concert not attended), so Fill, Follow the Hub, Add/Remove
  column, +1 and the email are disabled behind a "Loading" banner.
  `useGradeMarks` keeps the previous period's docs until the new snapshot lands,
  so it excludes them and reports `loading` meanwhile.
- **Which concerts are required of a student** is `concertRole()` /
  `concertRequiredOf()`, reading the same three lists `studentExpectation` uses
  for a student's schedule: a PERFORMER is required unless the concert is marked
  Optional (playing in it is the requirement); someone in the AUDIENCE
  (`attendanceEnsembleIds` / `attendanceStudentIds`) only when it is marked
  Required, because that flag is also what turns on the door check-in, the only
  evidence an audience member leaves; an event that lists nobody is school-wide.
  This replaced "the Required flag is the one switch for 'this concert
  counts'": the Symphony's own concerts were never flagged, so they appeared in
  no list and counted for nothing, and no screen said why.
- **The screen and the email read ONE model.** `GradebookView` builds a
  `TableModel` for EVERY layout and the email's tables come from those same
  rows. They used to be built from whatever had been TYPED, so a number that was
  only ever a grey suggestion on screen never reached the district.

Design record: `docs/superpowers/specs/2026-09-14-gradebook-design.md`.
Session records: `docs/session-notes-2026-09-14-gradebook.md`, and for the live
boxes, columns and the Q1 concert/exam diagnosis
`docs/session-notes-2026-10-14-gradebook-live-columns.md`.

## Student data never leaves the app (Sept 2026)

A roster write is not a candidate for the trigger-file workflow pattern. This
repo is PUBLIC, so a committed list and an Actions log are both public, and a
doc id is not anonymous — anyone can map it to a name through `studentsPublic`.
Archiving a student, editing a grade, changing a contact: those happen in the
authenticated app, where the rules apply and nothing lands outside Firestore.

The concert exemption above is fine to route that way because a concert is a
public event. A student's withdrawal is a record about a minor. When an agent
is asked to make a roster change directly, the answer is the app, and the
useful thing it can do instead is VERIFY afterwards from `studentsPublic`,
which is world-readable already and so exposes nothing new.

## Online tests (Sept 2026, #online-test)

A Written Test can carry a test students take on the public assignment page,
picking their name off the class roster. Built for a college history exam: listening
identification, terms, and short answers, taken on phones in class, results
into Excel. `src/shared/quiz.ts` is the ONE definition of a test, a key, a
score, and the results sheet; `quiz.selfcheck.ts` pins it in the self-checks.

- **The key is never public.** `assignments` is a world read, so
  `Assignment.quiz` holds QUESTIONS ONLY and the answers live in the
  staff-only `assignmentKeys/{assignmentId}`. `splitQuizFile()` is the only
  place a test file is divided, and the director loads it in the app, never
  through a seed script or workflow: this repo and its Actions logs are
  public. Do not commit a test file with answers in it.
- **A written answer is not a zero.** Choice questions score against the key;
  text questions are graded by a person, so the auto total covers choice
  points only and its header says so. The results sheet carries the written
  text with an EMPTY score column. A missing key scores as not-yet
  (`unkeyed`), never as wrong.
- **Answers match by question id, never by position** — a re-ordered test must
  not move one student's answer under another question.
- **The class roster is the gate, not the link.** Students have no accounts and
  an assignment URL is public, so "only this class can take it" is enforced
  where it can be: the form offers ONLY that assignment's roster
  (`studentsPublic`, filtered by the assignment's `ensembleIds` plus anyone
  named in `studentIds`), and `quizSubmitterAllowed()` in `firestore.rules`
  re-checks that membership on every create. A student in another class is
  refused by the rules, not just by the screen. The consequence to live with:
  somebody missing from the Hub roster cannot submit, so the roster has to be
  right before the test opens.
- `quizSubmissions` is the app's sixth unauthenticated create. Same shape as
  `signupResponses`: exact key set (which is also the honeypot, via
  `Honeypot.tsx`), a students/{id} anchor, one bounded `answersJson` string,
  and NO public update — a second send is a second doc and
  `latestPerStudent()` keeps the newest.
- **Open/closed is enforced in the rules**: a create requires the assignment's
  `acceptsQuizSubmissions == true`. The public page also hides the questions
  while the test is closed, but that is courtesy, not security — the doc is
  world-readable either way.
- The public form drafts answers into `localStorage` so a reloaded phone loses
  nothing, and DELETES the draft on a successful send so a shared computer
  never opens onto the last student's name and answers.
- **The key is EDITABLE in the app, per question** (`setQuizAnswer`, the
  panel's Answer key list). A test file must name an answer for every choice
  question, but three listening excerpts share one option list and which one
  was played is decided in the room — whatever the file guessed is not it.
  Safe at any time because **a submission stores the student's ANSWERS and
  never a score**: scoring is computed on read, so changing an answer
  re-scores every test already sent. Keep it that way; caching a score onto a
  submission would freeze the first, possibly wrong, key.
- **A test grades on the ROSTER ROW, through the rubric machinery**
  (`quizGradeLines` / `quizAutoPicks` / `quizLineNotes` in `src/shared/quiz.ts`,
  rendered by `GradeRow`'s `lineNotes` + `seedPicks`). Each section's choice
  questions collapse into ONE line the key fills in; every written question is
  a line to mark with the student's words under it. One total, one Confirm, one
  snapshot — do NOT add a second sum for tests, it could only disagree with
  this one. Those functions are shaped structurally (`id`/`label`/`max`) rather
  than importing `RubricCriterion`, so `quiz.ts` stays free of the director
  layer. Three promises pinned by `quiz.selfcheck.ts`:
  a section holding ANY unkeyed question **seeds nothing** (an unset answer is
  not a wrong answer, and a line seeded two-thirds low gets confirmed by
  someone not stopping to check); a choose-N section raises lines only for the
  questions THAT student answered (a question they were told they could skip
  must not inflate their denominator); and a filed grade is never rewritten
  underneath a director — fixing the key afterwards makes the row SAY the
  scored part moved (`autoStale`), and re-scoring is the director's press.

Session record: `docs/session-notes-2026-09-22-online-test-key-and-grading.md`.

## Rehearsal absence reports (Sept 2026)

`/absence` (org-gated: `features.absenceReport`, true for NWSA, false for
ASYO — a K-12 school-day bureaucracy model that assumes an office and a
normal school day, which doesn't fit an evening/weekend youth orchestra)
replaced what was first scoped as an external Google Form. It widens the
existing `plannedAbsences` collection (#27) rather than adding a new one —
that collection already had two unauthenticated writers (the
`PlannedAbsenceButton` modal on `/student/:id`, and
`scripts/apply-absence-email.mjs`'s Mail.app parser), and every new field is
OPTIONAL in `firestore.rules` so both keep working, forever, sending only
the original 6 keys. `acknowledged` (the policy checkbox) can never become
an unconditional `== true` requirement for the same reason.

- Three categories (`AbsenceCategory` in `src/director/types.ts`): Leaving
  Early (Office Note) requires a photo; Full-Day Absence and Parent Sign-Out
  reuse the existing `reason` field rather than adding a second one. The
  category list is hand-duplicated in `firestore.rules`'s `category in [...]`
  check — `scripts/absence-report.selfcheck.mjs` pins the TypeScript side and
  names the risk, but can't close the loop on the rules file automatically.
- **Ensemble scoping**: a report naming specific `ensembleIds` shows on
  Take Roll's "reported ahead" chip only for THOSE rolls
  (`plannedAbsenceAppliesToRoll()` in `src/director/plannedAbsenceScope.ts` —
  zero imports, like `groupKind.ts`, so the self-check can import it under
  Node without pulling in the org config). Absent/empty `ensembleIds` is the
  original button's meaning ("out for every rehearsal today"), and both
  older writers never set the field, so they keep matching every roll.
- **The excuse-slip photo needs no Cloud Function.** The client generates the
  `plannedAbsences` doc's id locally, writes the Firestore doc FIRST, then
  uploads straight to `absenceExcusePhotos/{that doc's id}/excuse.jpg` —
  `storage.rules` anchors the upload on that doc already existing (same
  existence-anchor + size + content-type shape as `/submissions`), so no
  function is needed, and doc-first ordering means a failed upload never
  loses the report itself, only the photo (the director can chase that up
  directly). Read is staff/assistant-only, never public — an office excuse
  slip is at least as sensitive as the free-text `reason` field
  `plannedAbsences` already keeps staff-eyes-only.
- **No director-facing email, at any cadence — not even a digest.** This
  repo has no scheduled Cloud Function anywhere, and its only cron-like
  mechanism (GitHub Actions `schedule:`) is self-documented as unreliable
  (see `sync-drive-photos.yml`'s header). More fundamentally, nothing in this
  app emails staff synchronously off a public form submission — not
  `parentMessages`, not `signupResponses`, not a lesson pull-out (the
  structurally identical "known-ahead partial absence" case). Director
  awareness here is the same as everywhere else: live in-app reads (the
  Requests screen and its badge — #requests below — Take Roll's chip, Who's
  Out), never email. A receipt-on-submit email for the student exists
  (`functions/src/plannedAbsenceConfirmation.ts`) but is **not deployed**
  (`NOT_DEPLOYED` in `deployList.selfcheck.ts`, the director's call). The
  student's email that DOES go out is the director's ANSWER (#requests).
- `scripts/absence-report.selfcheck.mjs` runs in the deploy workflow (see
  `.github/actions/self-checks/action.yml`).

## Music copy requests (Sept 2026, #copy-requests)

Public Resources → **Request Music Copies** (`/copies`, `PublicCopyRequest.tsx`;
every piece page links to it with `?piece=<id>`). A student picks their name,
the ensemble, and the piece off the posted repertoire, or types the title when
the director has not posted it. The PART is typed and required; a part with no
number ("Violin") gets a non-blocking "which one?" warning (`partLooksVague`).
Directors work the list on the **Requests** screen (#requests below).

- `src/shared/copyRequest.ts` is the ONE definition: reasons, field ceilings,
  and `copyRequestIsMine()`. A request is MINE when it is for a group I am
  assigned to (`resolveAssignedEnsembleIds`), when its group has nobody
  assigned (synced `staff` empty and no `conductorName`), or when I have no
  groups at all. A request nobody owns is a copy nobody makes. The badge and
  the screen both go through `requestMineFilter()` so they cannot disagree.
- `copyRequests` is the app's seventh unauthenticated create: exact key set
  (also the honeypot), a real `students/{id}` AND `ensembles/{id}` anchor, a
  closed reason enum, ceilings everywhere, no public update, staff-only read
  (a request names a student). `copyRequest.selfcheck.ts` pins the reason list
  and ceilings against the rules clause; change both together.
- In-app only, no email to staff, same stance as `plannedAbsences`.

## Requests — one inbox for what students ask (Oct 2026, #requests)

The director reported getting NO absence requests: `plannedAbsences` had no
badge and no list (only Who's Out, one day at a time), and no screen called
`setStatus`, so every report ever filed sat "pending" with nobody able to
answer it. **Requests** (`src/director/requests/RequestsView.tsx`, top of the
director menu beside Take Roll, old `/director/copyRequests` URL aliased) is
now the ONE place a student request is answered: absences and copies today,
and a future kind is one more `Kind` on that screen, not a new screen.

- **One count.** The nav badge, the Today line ("N student requests waiting")
  and the screen's "Waiting" list all go through `requestMineFilter()`
  (`hooks/useCopyRequests.ts`) and `absenceAwaiting()`
  (`src/director/absenceDecision.ts`). `DirectorApp` computes the number once
  and hands it to `TodayView`; badges render through ONE `navBadge(id)` in
  both rail and drawer. An absence naming no group (older writers) is
  everyone's. A pending absence for a day already past is NOT waiting — it
  sits under "Answered & past", where it can still be approved.
- **YES does the thing.** Approving an absence writes the excused roll marks
  and the answer in ONE batch (`usePlannedAbsences.approve`), planned by
  `absenceExcuseMarks()`: one mark per roll-taking block that day, per group
  the student named (or every group they are in, for an older report),
  limited to the time window; arriving late → `LateExcused`, everything else
  → `Excused` (there is no "left early" mark; the reason line says what it
  was). **Never a downgrade**: Absent/Late become excused, an excused mark or
  a Lesson is left alone. Marks carry `source: 'request'` + `reason`, shown
  on Take Roll. Blocks not yet on the calendar get nothing — the roll chip
  still shows the request. `absenceDecision.selfcheck.ts` pins all of it.
- **NO needs a note.** `status: 'declined'` + `decisionNote`; nothing on the
  roll changes, and Take Roll's chip reads "Asked ahead, declined". Copy
  requests gained "Can't do" the same way.
- **The student is emailed the answer** — `absenceDecisionMail` (approve or
  decline) and `copyDeclineMail` (decline only; "copied" is not mailed), both
  in `functions/src/requestDecision.ts`, both on the `--only` list. They fire
  only on a status CHANGE that carries `decidedAt`, which only the Requests
  screen writes — a staff-filed "arriving late" heads-up (`addReport`) is
  marked approved without it and is never mailed, and never reaches the
  inbox. The copy form gained an OPTIONAL `email` (rules key + ceiling,
  pinned by `copyRequest.selfcheck.ts`); without one a decline reaches nobody
  and the decline box says so. `requestDecision.selfcheck.ts` pins the mail.
- Nothing became more readable: both collections keep their read rules, and
  the staff `update` they already had covers every new field.

## Phone alerts for same-day changes (Nov 2026, #push)

Hub 2.0 Phase 2. A director changes or cancels something happening TODAY and
the phones following that group buzz with the change note. Director's call:
the director trials it on their own phone first; families come later, only
after App Check enforcement is on and a two-week trial shows iPhone
subscriptions hold. The family side is BUILT and switched OFF.

- **`src/shared/pushAlerts.ts` is the ONE definition** of a subscription's
  fields (`STAFF_SUB_KEYS` / `FAMILY_SUB_KEYS`), which change is worth a push
  (`pushWorthy`: event dated today in `ORG.timezone`, a non-blank
  `changeNote`, and the note or the status moved — so Change a Day moves,
  swaps, combines, cancels and closures ("Close a day"), and the quick
  Cancel / Back on all count; "Back to normal" clearing the note does not), who it
  reaches (`subscriptionReaches`: a school-wide event reaches everyone, a
  staff `scope: 'all'` device hears everything, otherwise the ensemble lists
  must meet), and what it says (`buildPushPayload`). Zero imports, so the
  function bundle and the Node self-check load it bare.
- **A payload is the event's title or its ensembles' names, plus the
  director's change note.** All already world-readable. The builder reads no
  other field, so a student id, performer, audience list or roster move can
  never ride along. App words ("Today:", type names) go in the device's
  `lang`; the note is the director's own text.
- **Only the Cloud Functions send.** `pushOnEventChange` (an `events` onUpdate
  trigger) and `pushTestAlert` (staff-only HTTPS, ID token checked against
  the allowlist, and only to the caller's OWN device). There is no
  client-writable send queue, for the reason `mail` has none. Each change
  claims `pushSent/<eventId>_<fingerprint>` with `create()` BEFORE sending, so
  an at-least-once retry never buzzes a phone twice; `pushSent` is denied to
  every client (a client marker could suppress a real alert). Tokens FCM
  reports dead are deleted. Logic in `functions/src/pushSend.ts`.
- **Subscriptions** live at `pushSubscriptions/<sha256(token)>`, and the rules
  recompute that hash from the token being written (`hashing.sha256`), so a
  doc can only sit at its own token's address. NO client read, ever: a list
  of tokens is a list of every family's phone. Delete is open by doc id, which
  is how a device unsubscribes (the id is unguessable and unlistable).
  Staff create/update their OWN device (`staffEmail` == the signed-in email,
  `isKnownRole()`).
- **The family gate is `pushSettings/global.familiesOpen`** — world-readable
  so Home knows whether to render "Get alerts on this phone", Owner/Director
  to write, absent = closed. While it is false the rules refuse every family
  create; the button's own check is courtesy. **The sender checks it too**
  (Nov 2026): `deviceMaySend()` in `pushAlerts.ts`, read once per change in
  `handleEventChange`, so closing the switch stops every family phone that
  already signed up, not only new sign-ups; their records are kept and
  reopening resumes them. A failed read counts as CLOSED (`.catch(() =>
  false)`): families fail closed and staff still get the alert, because
  `pushOnEventChange` is a v1 trigger with no retry policy and a throw would
  lose it for everyone. While closed, a phone that already signed up still
  sees the Home card with "Turn off" only (`FamilyAlertsButton`), so a family
  can always remove its own record. A family device is one with no
  `staffEmail`. A family create is the app's
  EIGHTH unauthenticated write: exact key set (the honeypot), `scope` pinned
  to `'groups'`, bounded arrays, a `students/{id}` anchor, no update (a
  changed list is a delete + create). **Why families wait for App Check:**
  this write needs no account and costs us a send per change, so without
  App Check nothing stops a script from filling the collection. The director
  flips the switch from Menu → Phone alerts, behind a confirm that says so.
  `docs/privacy-notice.md` (and `.es.md`) describe the family side as built
  (updated Nov 2026, before it opens: the token, language, ensembles and
  saved student ids a family phone stores, and that closing stops them).
  Change what a family subscription stores and both notices change with it.
- **The service worker stays generated and deterministic.** The push and
  notificationclick handlers are `public/push-handler.js`, pulled in by the
  workbox `importScripts` option beside `sw-cleanup.js` and kept out of the
  precache. Messages are DATA-only and that handler always draws the
  notification (iOS revokes a subscription that receives silent pushes). No
  `skipWaiting`, no `clients.claim`. A tap opens only a URL inside the SW's
  own scope.
- **The messaging SDK is lazy.** `src/shared/pushClient.ts` imports
  `firebase/messaging` dynamically and is itself only ever imported
  dynamically (the staff panel, the family button), so nobody downloads it
  before tapping. `getToken` gets the app's EXISTING registration
  (`navigator.serviceWorker.ready`) and no VAPID key: the SDK's built-in
  default key works with FCM with no console step
  (`VITE_FIREBASE_VAPID_KEY` overrides it if the project ever makes its own).
- **CSP**: `firebaseinstallations.googleapis.com`,
  `fcmregistrations.googleapis.com` and `fcm.googleapis.com` are in
  `connect-src` and pinned by `scripts/csp.selfcheck.mjs` (#csp: an
  omission fails silently, as "Turn on alerts" spinning).
- **iPhone only delivers to a Hub added to the Home Screen** (iOS 16.4+,
  opened from the icon). `pushSupport()` says so instead of offering a
  button that cannot work, and "Add to Home Screen" is now step one of the
  Start Guide (`/start`) and of every poster in the QR kit.
- Self-checks: `src/shared/pushAlerts.selfcheck.ts` (in
  `.github/actions/self-checks` and the functions `selfcheck` script) pins the
  rules side — send path closed, key allowlists equal, no reads, family clause
  gated on `familiesOpen == true` — plus reach and no-student-data;
  `functions/src/pushSend.selfcheck.ts` pins per-language sends, send-once,
  and dead-token cleanup.

## Spanish change notes and the banner drafter (Nov 2026, #banner-drafter)

Hub 2.0 Phase 3 item 14, built and switched OFF ("always behind a confirm;
never a writer"). A Spanish-reading family used to see Spanish chrome around
an English change note. `CalendarEvent.changeNoteEs` is the director's
CONFIRMED Spanish version of `changeNote`, and nothing else.
`src/shared/changeNoteEs.ts` is the ONE place it is read and guarded;
`src/director/schedule/changeNoteEs.selfcheck.ts` (self-checks) and
`functions/src/bannerDrafter.selfcheck.ts` (functions selfcheck) pin it.

- **One reader.** Every public surface shows the note through
  `changeNoteFor(event, formatLang())`: Spanish only for a Spanish reader when
  a confirmed Spanish note exists, otherwise the English exactly as before.
  `.ics` feeds and push alerts stay English on purpose (a later option). The
  self-check fails on any `{x.changeNote}` rendered raw under `src/public`.
- **A stale Spanish note is the worst outcome**, so a write that changes or
  clears the English note without confirming new Spanish clears it:
  `reconcileChangeNoteEs()` runs inside `useEvents.updateEvent` (mapping the
  clear to `deleteField()`) and the Hub Calendar tool's `stage()`; `revertPlan`
  clears it on "Back to normal"; editing the English in the Event form empties
  the Spanish box. A write that touches neither field, or an event with no
  Spanish note, gains no new key, so flag-off writes are unchanged. Any NEW
  path that writes `changeNote` must go through one of those.
- **The flag** is `features.bannerDrafter` in `config/orgs/*.json`, false in
  every org (pinned). Off: no box renders, the Event form strips
  `changeNoteEs`, the review sheet passes none. On: a Spanish box and "Draft
  Spanish" under the note in the Event form and on Change a Day's review sheet
  (`ChangeNoteEsField`); only Save / Confirm writes the field.
- **The drafter function** `draftChangeNoteEs` (`functions/src/bannerDrafter.ts`)
  reads only `req.body.note` (bounded), from a verified allowlisted staff
  account, and sends only that text to Anthropic. It writes nothing. It is in
  `NOT_DEPLOYED`. Its key is `runWith({ secrets: ['ANTHROPIC_API_KEY'] })`,
  **never `defineSecret()`**: firebase-tools resolves defineSecret params for
  the WHOLE codebase before `--only` filters, so a missing secret would fail
  every other function's deploy too (pinned).
- Events have no key allowlist in `firestore.rules`, so no rules change: the
  field is the same public sentence in another language on a world-readable
  doc. Turning it on: `docs/banner-drafter.md`. No What's New entry until then.

## One nav, every width (Sept 2026, #one-nav)

**A change to what a person SEES is not shipped until it is visible at every
width.** Not the width you happened to check — every one.

This app has no responsive JavaScript: nothing branches on viewport size, so
"phone" and "desktop" are the same React tree with different CSS. Except in the
two shells, which write their nav out TWICE by hand — `PublicLayout.tsx` as the
phone drawer (`.pub-menu-panel`) and the desktop rail (`.pub-sidebar`, hidden
below 1024px by `pubShell.css`), and `DirectorApp.tsx` as `.dir-menu-panel` and
`.dir-rail`. Two hand-written trees over the same arrays is the whole trap, and
it has now bitten twice:

- `t('nav.college')` existed in the public rail ALONE, so the word "College"
  was invisible on every phone in the school. It shipped, and nobody noticed
  for weeks, because everybody who looked was on a laptop.
- `InstallAppButton` and `AppVersionRow` were in the director DRAWER alone —
  and `dirShell.css` hides the hamburger that opens it at ≥1024px. A director
  on a laptop could not install the app and could not see which build they were
  running, which is the one question those rows exist to answer.

Both fixed here; the rules that keep them fixed:

- **A destination goes in ONE list, mapped by both surfaces.** `NAV_TOP` and
  `RESOURCES` have never drifted. Everything typed out twice has. When a row
  legitimately needs a different skin per surface, that is a prop on ONE
  component (`<AppVersionRow rail />`), never a second copy.
- **The director's Ensembles / Classes / College accordions are ONE component**
  — `src/director/DirNavGroup.tsx`, rendered by the rail and the drawer over
  the single `groupAccordions` spec in `DirectorApp.tsx`. Written twice, they
  had already drifted: the drawer's "All Classes" wore College's GraduationCap
  while the rail's wore BookOpen, and only the rail lit its Ensembles heading
  on the All-Ensembles tab. What differs per surface is class names and icon
  sizes, and that lives in the `RAIL` / `DRAWER` skins — **never a class name
  written into the markup**, which would hand one surface the other's styling
  with nobody able to see it. Library is always expanded on BOTH surfaces
  (Oct 2026): the rail used to fold it shut while the phone kept it open, and
  a director moving between iPad and phone had to relearn where every
  Library screen lived. Same list, same order, same open/closed state — the
  only difference by width is whether the menu is always showing.
- **`scripts/one-nav.selfcheck.mjs` pins both shells** in the deploy workflow.
  Public: every `t('…')` key in one tree must be in the other, with **no
  exemption list on purpose** — the sets are exactly equal today, and an
  exemption list is how a check like this rots into a formality. Director:
  `DirectorApp.tsx` may not write a group-row class (`dir-rail-dot`,
  `dir-menu-dot`, `dir-menu-subitem`), and `DirNavGroup.tsx` must keep exactly
  three `<button>`s and name no surface class outside its skins. That last one
  exists because it was found by deliberately breaking it: a hardcoded
  `dir-menu-dot` on the ensemble row passes every other check, looks right in
  the drawer, and silently gives the rail the wrong dot. A genuine one-sided
  row means writing the reason in that file's header, not adding a name to an
  array.
- **Nothing here renders a component in CI** — no vitest, jest, jsdom or
  playwright, and adding one for this is not worth it. So the check covers the
  public nav's labels and NOTHING else. Everything past that is a person
  looking at 375×812 and again at ≥1024px. `preview_start` ignores worktrees,
  so look at the landed or deployed tree, not a local preview.
- **Still written twice, currently in agreement, so watch it**: the event
  page's address + Get Directions block (`PublicEvent.tsx` ~164-181 in the
  desktop-only side panel, ~275-314 in the main flow). Change one, change the
  other in the same commit.

## Overlays, and the editor that is a page (Sept 2026, #backdrop-drag / #assignment-page)

**`src/shared/backdropClose.ts` is the ONE spelling of click-outside-to-close.**
Never write `onClick={e => e.target === e.currentTarget && onClose()}` on a
backdrop again — that shipped in 49 places and threw work away. A `click` fires
on the nearest COMMON ancestor of press and release, so a drag-select that
starts in a textarea and releases past the panel edge arrives as a click ON the
backdrop and the test passes. The helper closes only when both ends of the
gesture were the backdrop. Its remembered target is MODULE state, not a closure
(handlers are rebuilt between `pointerdown` and `click` whenever a controlled
input re-renders), and it listens on `pointerdown` so mouse, touch and pen are
one path. `backdropClose.selfcheck.ts` rebuilds the handlers mid-gesture to pin
exactly that, and runs in the deploy workflow.

**The assignment editor is a PAGE, not a drawer**, with no focus trap and no
Escape — an assignment is written while looking things up in the Hub, so the
shell's nav has to stay reachable. Its draft lives in `localStorage`
(`assignments/assignmentDraft.ts`), keyed per assignment, cleared only once a
save is QUEUED; Cancel keeps it and only "Start over" discards. Deliberately
not Firestore: `assignments` is world-readable, so a half-written exam there is
a published exam. `attachments`, `publishAt` and `rubric` stay OUT of the draft
— the last two carry a meaningful "not set" that JSON cannot tell from absent
(the CLEAR-sentinel trap), and guessing wrong changes when an exam posts or how
it is scored.

**Overlays opened from inside a drawer portal to `<body>`** (Oct 2026,
#link-picker). `LinkPicker`'s fixed overlay, rendered inside the announcement
form, resolved against the drawer and the phone header hid its search row.
It now uses `createPortal(..., document.body)`; do the same for any new
full-screen overlay. Record: `docs/session-notes-2026-10-18-link-picker-search.md`.

## Picking groups (Sept 2026, #group-picker)

`GroupPicker` + `src/director/groupBuckets.ts` are how every screen that picks
ensembles/classes does it: Events (×2), Students, Repertoire, Documents,
Personnel, Directors (×2). Not Sign-ups (uses `FilterMenu`), and not the
STUDENT pickers in My Lessons / Directors.

- **`groupBuckets()` buckets exactly what it is handed and FILTERS NOTHING.**
  Load-bearing: the Event form deliberately offers Dance, Theater and Visual
  Arts because the calendar covers every division, while the roster and
  repertoire forms hand over `musicEnsembles(...)`. A picker that decided for
  itself would drop three divisions off the Event form in silence — nothing
  throws, the group is just un-pickable. Anything matching no named section
  comes out in a trailing bucket. Deciding WHICH groups a screen offers stays
  with the screen. `groupBuckets.selfcheck.ts` pins losslessness.
- **`FilterMenu` is not a substitute** — there empty means ALL, which in an
  editor field reads as "every group" when the director meant school-wide.
- **`EventForm` has no `toggleEnsemble`, and must not get one back.** Picking
  the FIRST group pre-fills a blank location and start/end time from that
  group's defaults; `setEnsembleIds` keeps that by reading the newly-ticked id
  as the one in the new list that was not in the old.
- **`assignedEnsembleIds` is ONE field edited by TWO pickers** on the Directors
  screen, each blind to the other's kind of group. The merge is
  `directors/assignedSlices.ts` — used by both pickers AND the assistant
  `FilterMenu` branch — with a third slice for ids belonging to neither (a
  group renamed or deleted) that is CARRIED, never cleaned up. That field is
  the one answer to "whose group is this" (#my-calendar), so a lost id is not a
  display bug. `assignedSlices.selfcheck.ts` pins it.

## Posting an assignment without a browser (Sept 2026)

`scripts/post-assignment.mjs` + the *Post Assignment* workflow write one
assignment from `config/assignments/*.json`. The text is a FILE, not a workflow
input: eighteen instrument parts do not fit in the Actions tab, and a file is a
reviewable diff rather than somebody's shell history (as
`config/entry-only-concerts.json` already is). Fine to route this way because
an assignment is world-readable coursework — a roster write still is not
(#student-data). The doc id is stable so a re-run updates rather than
duplicating, and it carries forward every field the APP owns:
`googleDriveFolderId` above all, since that folder is created by the Connect
Google Drive button (a Google popup no agent can drive) and a blind overwrite
would silently unhook it from a live exam. It refuses an ensemble or piece id
that does not exist — otherwise the exam posts, reaches nobody, and links to no
music, with no error anywhere.

Session record: `docs/session-notes-2026-09-17-assignment-editor-and-group-picker.md`.

## Calendar and announcements without a browser (Oct 2026, #hub-tools)

*Hub Calendar* and *Hub Announcement* (`scripts/hub-calendar.mjs`,
`scripts/hub-announcement.mjs`, plumbing in `scripts/lib/hubTool.mjs`) change
events and announcements from the Actions tab, one JSON request per run.
Usage: `docs/hub-tools.md`. Rules that keep them safe:

- **Preview by default.** Nothing is written without `--apply` (the
  workflow's "apply" box) AND the service account. A preview without the
  service account reads the world-readable collections over public REST, so
  it runs anywhere until App Check enforcement, which refuses anonymous
  reads; the workflow always passes the secret, so previews from the Actions
  tab keep working.
- **The app's own logic, imported, never copied.** A move or cancel goes
  through `captureOriginal` / `planDayChange` / `bannersForEvents`, so the
  snapshot, the one-banner-per-event rule and "Back to normal" behave exactly
  as on the Schedule screen. `loadAppModules()` stubs the CLIENT Firebase SDK
  to `db = null`; nothing here may write through it.
- **Every op but add/post names its target twice** — id plus an `expect`
  (date for events, title for posts) — and refuses on a mismatch.
- **The urgent alert follows `urgentRelay.ts`**: queued now for a post made
  now, left to the Hub's sweep for a scheduled one, never re-sent by an edit,
  `notifyQueue/ann-<id>` created and never overwritten. `"alert": false`
  stamps `relayQueuedAt` so the sweep skips it too. Change the relay's entry
  shape and this tool together.
- **No student data, ever** (#student-data): the input box and the log are
  public. Neither tool writes pull-outs, performers, audience lists, lessons
  or anything on `students`; a day cancel that must take private lessons
  stays in the app. `delete` refuses an event with roll or a roster move on it.
- **A change alert names its post, and every post that comes down withdraws
  its unsent alerts** (#uncancel). `notifyQueue.announcementId` is written by
  `announceChange` and `hub-calendar.mjs`; change the entry shape in both
  together. `relayWithdrawal()` (changePlan.ts) is the one rule. In the app
  the withdrawal runs inside `deleteAnnouncement`, the only place a post is
  deleted; in the Hub tools every post delete goes through
  `postDeleteWrites()` in `scripts/lib/hubTool.mjs`. A new way to delete a
  post uses one of the two. Pinned in `schedule-day-plan.selfcheck.mjs`.
- **The Hub tools' client-SDK stub must export every name `changeOps.ts` /
  `changePlan.ts` import from `firebase/firestore`**, or the tools cannot load
  the app. The day-plan self-check loads the app the way the tools do.

## Colors & background (Sept 2026, #look)

Students pick a top-bar color, a menu color and a page background from the
Appearance (sun/moon) menu → "Colors & background…". Per device, in
`localStorage` (`pub.look`), like the Light/Dark choice — there are no student
accounts to hang it on. `src/public/look.ts` applies it; `look.css` is
everything it changes.

- **A curated palette, never a color picker.** The colors are org config
  (`personalize` in `config/orgs/*.json`); absent = the feature is off. What's
  stored is palette IDS, so a retired color reads as Default.
- **Readability is pinned, not hoped for** (`look.selfcheck.ts`, in the
  self-checks). Header colors must carry the header's white text. Menu text
  takes whichever of white/ink reads (`inkOn`), and every shade `look.css`
  derives from it must pass AA. A page tint may never read worse than the
  stock background, in either theme. Cards keep their own surface.
- **No personal photos** (director's call, Oct 2026). The feature was rolled
  back in late Sept and restored without "Use your own photo"; backgrounds
  are the palette tints plus the drawn `PATTERNS` (staff, dots, piano keys,
  eighth notes, sound waves, vinyl, equalizer) and nothing else. `initLook`
  deletes any leftover `pub.look.photo` from a device. Do not re-add an
  upload of any kind.
- **The menu color covers the rail AND the phone drawer** (#one-nav).
- **Seasonal looks (#seasons, Oct 2026)** — a matched top bar, menu, page tint
  and music-themed drawing for a stretch of the year (Autumn Leaves, Danse
  Macabre, Harvest Overture, Nutcracker, Auld Lang Syne, Love Song, Music In
  Our Schools Month, Rite of Spring, Jazz Appreciation Month, Finale, Steel
  Pan Summer). Director's calls, 2026-10-01: **seasons and secular
  celebrations only, never a religious holiday**; **ON for everyone by
  default**; one tap off (the sun/moon menu on the public site, the emoji
  button in every staff header); **when it ends or is turned off, the
  person's own setup comes back**; the staff side gets it too.
  - `personalize.seasons` in the org config holds the colors and dates; the
    LIST ORDER is the priority (first window holding today wins — short ones
    sit above long ones). Dates are `MM-DD`, `easter` or `thanksgiving`.
  - `src/shared/seasons.ts` decides; `src/shared/seasons.css` draws (and
    holds the staff-side rules, scoped to `.dir-app`). A season PAINTS ON TOP
    and never writes over a saved look — that is what makes "back the way it
    was" free. The only thing stored is the season INSTANCE someone turned
    off (`pub.season.off` / `dir.season.off` = `<id>:<start>`), so next year's
    comes back on. `?season=<id>` previews one out of its dates.
  - `seasons.selfcheck.ts` pins Easter/Thanksgiving, the calendar (every
    season must win days every year, so the order can't bury one), and
    readability on both sides in both themes — including every drawn mark,
    which dark mode lays twice. A new drawing keeps one color and one
    opacity per `<g>` so the check can read it.
  - The staff header keeps WHITE text in every season (no neon there), and
    the Director Panel banner is never recolored.
- **The staff shells get the same sheet** (#look-staff, Nov 2026, director's
  ask): the palette button beside the season button in all four staff
  headers (`LookButton` in `SeasonButton.tsx`). **Stored APART**, under
  `dir.look`, the way the season switch is already apart per side: a
  director checking the student site must see what students see, and a
  student's pick on a shared laptop must not restyle the director panel.
  `look.ts` is the ONE store for both sides; the staff side paints
  `data-dir-look-*` + `--dir-look-*`, which the staff rules in `seasons.css`
  read for a person's own colors AND the season (the season paints through
  the same values). A staff header keeps white text, neon swatch or not. The
  public tint rule stays scoped to `:has(.pub-app)`; the staff one to
  `.dir-app`. `look.selfcheck.ts` §4c pins staff readability. Known and not
  this feature's: the stock staff muted grey is 4.34:1 on its own page.

## Hub 2.0 look, behind the owner's preview (Nov 2026, #hub2-look)

The new look ("Studio Bright" everywhere, Concert Hall's serif on concert,
event and program titles, Spotlight on concert night) is built behind a
preview only the OWNER can turn on, on their own device. Nobody else sees
any change. Later sessions apply it page by page.

- **The switch** is `src/shared/hub2Preview.ts`, the ONE reader/writer of
  localStorage `hub2.preview`. index.html's boot script (the one that sets
  `data-pub-theme`) sets `data-hub2="on"` on `<html>` before first paint.
  The toggle (`Hub2PreviewToggle`) renders under `isOwner` in the rail AND
  the drawer. It covers the public pages on that device too (same origin).
  **No URL parameter, ever**: a preview must not be shareable.
- **For everyone is one word in the org config** (`hub2.forEveryone`, built
  Nov 2026, false until the director's date, Sun Dec 13, 2026, after the
  last concert). org-statics in `vite.config.ts` writes it into the boot
  script as a literal `true`/`false` (so it is on before first paint, and
  the CSP hashes the final script), `hub2PreviewOn()` answers true so tokens
  and fonts follow, and the owner's toggle hides itself. `hub2.selfcheck.ts`
  §1b pins every link. With it on, the look's fonts join the precache by
  themselves (`globIgnores`), so phones keep them offline at a venue. The
  flip commit also adds a What's New entry (audience `both`), per the What's
  New rule. Flip it on a non-concert day the director can check, and confirm
  the deployed `index.html` says `var hub2Everyone = true;`.
  `scripts/csp.selfcheck.mjs` recomputes every inline script's hash from the
  built page, so a boot-script edit the CSP did not see fails the build.
- **Colors are org config** (`hub2` in `config/orgs/*.json`), injected as
  `--hub2-*` custom properties by `hub2Tokens.ts`. `src/shared/hub2.css` maps
  the existing `--pub-*` / `--dir-*` tokens onto them and holds no color of
  its own. An org without `hub2` (ASYO) has the attribute taken back off, so
  its preview is the stock look.
- **Every rule is scoped under `[data-hub2="on"]`, and specificity is the
  contract** (the shells' CSS loads in different chunks, so file order is
  not). The selectors sit ABOVE the stock dark themes and BELOW a student's
  tint (#look) and a season (#seasons), which keep painting on top. The
  ladder is written out in hub2.css's header. Flag off must stay
  pixel-identical to main: check Home, My Schedule, an event, Calendar and
  director Today at 390px and 1024px, light and dark.
- **Fonts are self-hosted and never precached.** `hub2Fonts.ts` imports the
  @fontsource latin files and is loaded ONLY by dynamic import while the
  preview is on. `globIgnores` keeps `assets/*.woff2` out of the precache and
  one same-origin `runtimeCaching` rule caches them on first use, so a
  visitor without the preview downloads no font file. No Google Fonts (the
  CSP allows none, and the app works offline).
- `hub2.selfcheck.ts` pins the switch, the scoping and the fonts; the
  palette's AA readability (both themes, under every tint and season) rides
  in `look.selfcheck.ts` and `seasons.selfcheck.ts`.
- **Themed so far: the public site** (`src/public/hub2Public.css`, Nov
  2026). Studio Bright everywhere (Plus Jakarta, big tabular times, 12px
  rows, plum selected states, sun "owed" chips); Concert Hall's Newsreader
  titles and gold hairlines on pages carrying `.pub-hall` (event, program,
  Concerts); Spotlight on the check-in pages (`.pub-checkin`,
  `.pub-checkins`) and the public Tonight banner, by re-pointing the
  `--pub-*` tokens inside the stage. Those page
  classes have NO stock CSS (the self-check fails if one gains any), which is
  what lets a component carry them with the preview off.
- **Motion: ONE liquid dissolve between pages, on one clock** (#hub2-motion).
  The look used to carry a per-panel page morph, an arrive stagger, a drill
  slide, a scroll reveal, a pop, a press ripple, a rolling count, a
  self-drawing check and a note burst, each on its own clock. After five rounds
  of tuning ("They don't move at the same rate") all of it was deleted
  (2026-11-10, `docs/design/liquid-dissolve-plan.md`), and the director picked
  the replacement from `docs/design/liquid-dissolve-sample.html` on 2026-11-11:
  "Liquid, slow, smooth". `src/shared/hub2Dissolve.ts` is the ONE mover:
  - **Two copies, an ordinary filter, no backdrop-filter.** The page being
    left is cloned into a `.hub2-ghost` placed BESIDE the live scroller (same
    parent, so every shell rule still styles it; z 39, under the header at
    50/100 and the tab bar at 60, so the bars stay sharp), and that copy melts
    with `filter: blur() saturate() brightness() contrast()`, the contrast
    pivoted on the page colour (`--hub2-bg`). The live page meanwhile hides
    with `visibility` alone while the new page renders into it. At the peak it
    HOLDS (bounded) if the new page still shows `.pub-skeleton-card` /
    `.dir-loading`; then the new page is cloned at the same melt under the
    old copy, the old copy fades while both are formless, the new copy
    clears, and over the last fifth the live page (real glass) is revealed
    under it as the copy fades. A second change mid-way retargets.
  - **Why not a lens.** The first build (PR #237) laid one fixed sheet over the
    page and animated its `backdrop-filter`. Chrome painted it; the director's
    iPhone computed it (32px at the peak) and never painted it, so every change
    was a quick fade. Do not go back to animating a backdrop-filter. Copies are
    `overflow: hidden`, not scrollers: an iPhone draws a scroller as its own
    native layer. Playwright's WebKit screenshots paint NO compositor effect
    (no backdrop-filter, no animated filter), so they cannot verify this;
    Chrome screenshots can, and WebKit can still verify the logic.
  - **Never an ancestor of live glass.** opacity, filter, mask, clip-path or
    mix-blend-mode on an ancestor flattens every card in it, silently. Filter
    and opacity go on the copies only (their glass is switched off: under a
    filter it would be flat anyway); the live page only ever changes
    `visibility`. And never
    the View Transitions API: Safari and Firefox switch `backdrop-filter` off
    for its whole duration (WebKit 302256).
  - **One clock, in the org config**: `hub2.glass.dissolveMs` (1600),
    `dissolveBlur` (32px), `dissolveHoldMs` (1200), emitted as
    `--hub2-dissolve-*`. The curve is the one `LAW` in the module.
    `dissolveMs: 0` turns it off.
  - **Wired in three ways only.** `router.subscribe` in `main.tsx`, registered
    BEFORE the app renders so it runs while the old page is still on screen
    (links, `navigate()`, Back and Forward alike; `changesPage()` keeps a filter
    tap or hash link still). `useDissolvedState()`, a `useState` whose setter
    dissolves, for a page swapped IN PLACE (director, 2026-11-11: "Yes, melt
    those too"): the three staff shells' tabs, Check-In's concert page,
    Schedule's day page (phone widths only), the assignment editor and grade
    sheet, and a form and its editor. A new list-to-page swap uses it too.
    And drawers (`OVERLAY` in the module: the editing drawers, sheets and
    pop-up forms, never a menu or search) melt BY THEMSELVES: a
    MutationObserver sees one arrive or leave after React's commit and before
    paint, so no drawer needs wiring. The page under a drawer stays put; the
    drawer forms out of the peak melt, and a closing one is put back where it
    was as its own copy and melts away. A drawer's copy sits over the REAL
    page, so its pane is the solid `--hub2-surface` (hub2Glass.css), or the
    page shows through it sharp with the form's words on top.
  - **One tap motion, on the AISO player page only** (#tap-feel; Grant,
    2026-12-06, picked "E, Liquid" from a tappable sample). A tapped button or
    link squishes and settles over 900ms (`member/liquidTap.ts`, imported by
    `MemberApp.tsx` alone, so the school never loads it). Transform only,
    nothing for reduced motion, nothing inside a dialog (the parts reader turns
    pages on taps). `hub2.selfcheck.ts` §7 pins all of it, and that it and the
    dissolve are the only Web Animations in `src/`.
  - **A drawer forming holds the page's taps.** Its copy takes no tap and the
    hidden drawer cannot, so `guardTap` in `hub2Dissolve.ts` drops taps on the
    page until the drawer shows. A focus asked for while hidden does not land;
    once the drawer shows, its `data-autofocus` control gets focus if nothing
    in it has. Pinned in `hub2.selfcheck.ts` §7. Staff drawers that focus
    their panel (`useModalA11y`) still lose that focus under the look; adding
    `data-autofocus` to a panel is the fix when wanted.
  - **Nothing at all** with the look off, reduced motion, reduced
    transparency, or a browser that cannot animate a backdrop filter: the page
    simply changes.
  - `hub2.selfcheck.ts` §7 pins all of it: no animation or transition in the
    look's sheets beyond the three ambient loops in `hub2Glass.css` and `none`,
    no script that animates except `hub2Dissolve.ts`, no literal duration in it,
    no backdrop-filter animated, only copies animated and the live page only
    revealed, copies beside the page, not scrollers and under the bars, the
    gate, and the wiring. A new motion goes on that list on purpose or not
    at all. Verify motion by pausing and seeking (headless Chrome reports
    reduced motion by default; override it and assert the override).
- **The public hub2 rules are `@media screen` only** (all of
  `hub2Public.css`, and the `--pub-*` block of `hub2.css`). Paper (program,
  season fridge copy, Start Guide, QR kit) prints identically with the
  preview on. Keep every new public rule inside that block; the self-check
  enforces it.
- **Teal text reads as text on the page, not only on a card.** Under the
  preview the accent must clear 4.5:1 on the page background, on every
  student tint and on every season's page (`look.selfcheck.ts`,
  `seasons.selfcheck.ts`). The light accent is #0E7585 for that reason
  (4.97:1 on the page, 5.4:1 under white), and it is the staff teal too.
  **The stock public site uses the same teal since Nov 2026** (#contrast,
  director's call): `--pub-accent` in `public.css` was #0d7e8e, 4.46:1 on the
  page. `look.selfcheck.ts` §4b pins the stock accent (with each org's
  `brand` overrides) as text on the page and a card, under white, and on
  every tint. The stock STAFF teal (`--dir-primary`, 4.36:1 on the staff
  page) is still #0d7e8e; the new look replaces it.
- **White on a teal fill takes `--pub-accent-fill` in dark, on the stock site
  and under the preview.** The dark accent is a light teal for TEXT and white
  on it is 2.8:1 ("Add to my calendar", the check-in strip, every Send). The
  stock dark theme (`uiUpdates.css`) re-points `--pub-accent` to
  `--pub-accent-fill` on every white-on-accent fill, inside a `:where()` so it
  adds no specificity and a plum selected state or the Spotlight gold still
  wins; `hub2.css` maps the fill to `--hub2-accent-fill`. An org that sets its
  own dark `--pub-accent` must set its own `--pub-accent-fill` in `brandDark`
  too (ASYO and AS use a purple), or its buttons borrow NWSA teal;
  `look.selfcheck.ts` fails otherwise. `hub2.selfcheck.ts` scans every rule in
  `src/public` and `src/shared` CSS that puts white text on a background using
  `--pub-accent` (solid, as a fallback, or in a gradient: the header, the
  concert-day "Check in") and fails until it is in that list. Inline styles in
  components are not scanned; none exist today. **The header is the one
  exception:** the Aa and sun/moon menus open inside it and show teal TEXT on
  a dark card, which the re-point would drop to 3:1, so a separate
  `:where(.pub-header)` dark rule redraws only its background (still below a
  student's header color and a season). The self-check accepts that rule and
  fails if the header ever joins the re-point list.
- **Staff screens are themed** (`src/director/hub2Staff.css`, imported by all
  four shells): Studio Bright soft cards, big times and numbers (Today, roll
  counts, Gradebook, Check-In), sun on waiting chips and nav badges; Concert
  Hall's Newsreader on a concert's title on Schedule, Today's coming-up list,
  the event drawer (Title field, gold hairline under its labels), the
  concert's roll and roster, and Check-In; Spotlight on Today's concert card
  and on Check-In's page for a concert held today. Components
  carry hooks for it (`data-event-type`, `data-hub2-spotlight`,
  `.dir-today-time`, `.dir-roll-concert`, `.dir-hall-title`) that NO other
  stylesheet may read, so flag off stays pixel-identical. **Prints never take
  the preview**: every staff rule, including the `--dir-*` mapping in
  hub2.css, is `@media screen`, and print gets the stock font back. The
  light `--dir-primary` is the plain accent (#0E7585, one teal for both
  sides), chosen to read as text on the page and under white. The ConcertDayBanner is untouched.
  `hub2.selfcheck.ts` §6 pins all of it.

### "The Higgsfield design", on every page, alive (Nov 2026, #hub2-alive)

When the director says "the Higgsfield design" he means the six mockups made
in his Higgsfield account on 2026-11-02 (Studio Bright, Concert Hall,
Spotlight; phone and laptop). They are not in this repo. On 2026-11-04 he said
the look above had misunderstood him: it took the mockups' colors and fonts
and restyled a handful of screens. He wants it on every page, with much more
motion, and approved a sketch of exactly that ("100 times yes"). The sketch is
the reference: `docs/hub2-alive/concept.html`; design and piece-by-piece plan
in `docs/superpowers/specs/2026-11-04-hub2-alive-design.md` and
`docs/superpowers/plans/2026-11-04-hub2-alive.md`. All of it ships with the
look on Dec 13 by the same one-word flip; nothing new to switch.

- **Parts, not pages.** The look attaches to the ~20 shared parts every screen
  is built from (`dir-btn`, `dir-label`, `dir-section-head`, drawers,
  `dir-ens-row`, segments, empty states; `pub-section-title`, `pub-card`,
  `pub-quick-btn`, `pub-event`, menu items, fields), so every screen changes
  at once, including screens built later. A new screen built from these parts
  needs nothing more. Do not go back to styling screens one by one: that is
  how the first pass stopped at five.
- **The eight motions of that sketch are gone** (2026-11-10): arrive, the
  page change, press, open, choose, count, finish and live. `hub2MotionOn()`,
  `hub2Celebrate()`, `Hub2Count` and their classes no longer exist. The page
  change came back as the one dissolve above; nothing else did. The parts
  stay. Take Roll still never moves on its own.
- **Proof is a contact sheet.** `scripts/hub2-contact-sheet.mjs` drives the
  system Chrome (no dependency) against the fixtures server and photographs
  every routed page, look on or off, at any widths. Run it before saying a
  piece reached every page; the Browser pane draws no frames while hidden.

### The glass (Nov 2026, #glass)

The look is glass: translucent panels that blur a slowly drifting colour
field behind them. The director chose it from `docs/design/glass-sample.html`
on 2026-11-07 (Full glass, Dissolved edges); `src/shared/hub2Glass.css` is all
of it, loaded last by `main.tsx`, and `docs/design/glass-redesign-plan.md` is
the design record.

- **It reaches every page by re-pointing tokens, not by styling pages.**
  `--pub-surface` / `--dir-surface` become a translucent tint, and
  `--pub-border` / `--dir-border` are the app's ONE hairline, `--glass-line`
  (ink 16%), declared on the root AND on `.dir-app` because each shell has its
  own theme switch. A box you type into takes `--glass-edge` (ink 58%, 3:1 or
  more measured from painted pixels) by re-pointing the tokens on itself, so
  state colours still win; a tick box has its own token (`.tick`, #tick-lists).
  Lines are back (#clear-lines, Grant 2026-12-19: the musician side and the
  admin side "should be consistent between both"): never set a border token to
  transparent, and never give a sheet its own hairline or field edge; a stage
  (Spotlight, the sign-in card, the parts reader) sets the same two tokens in
  its own ink. On AISO the one line is the gold rule: `personnelLook.css` sets
  `--glass-line: var(--aiso-rule)` on the root and the staff shell, so the
  office, the player page and the public site draw the same gold; never write
  `--dir-border` to a colour of its own there. Only the chrome (header, menu,
  rail, bars, heroes) is named by hand, because a blur has to sit on the
  element that has something behind it. A class in the glass lists must be one
  the app renders (§ "the list that rots" in `hub2.selfcheck.ts`).
  `hub2.selfcheck.ts` and `personnelStaffLook.selfcheck.ts` pin the lines.
- **The backdrop-root trap, found in more than a dozen places:** opacity,
  filter, mask, clip-path or mix-blend-mode on an ANCESTOR of a glass element
  re-points its blur at that ancestor's own subtree, which paints nothing, so
  the glass goes flat with nothing thrown. Always reported as "it does not look
  glassy". On the element itself it is fine. Fade a copy, never a parent.
- **Two theme switches.** `data-pub-theme` on `<html>` (student site) and
  `data-dir-theme` on `.dir-app` (staff). Each glass palette block names both,
  the staff arm through `:is(:has(...))` on the root (a bare `:has()` in a
  comma list invalidates the whole rule on an engine without it).
- **Contrast is measured from painted pixels**, never reasoned: the teal
  accent used as text on the page sets the field's ceiling, and the floating
  tab bar's 70% tint is the one number that is not the sample's.
- **Three ways off, all landing on a solid panel:** blur radii of "0px" in
  `hub2.glass`, `prefers-reduced-transparency`, and no `backdrop-filter`.
- **Screen only and colours from the palette**: no colour literal but
  `white` / `black` / `transparent`, and paper prints as without the look.
- The only motion is the three ambient loops (drifting field, pane shine,
  living logo) and the page dissolve (#hub2-motion), which never animates a
  backdrop-filter.

## Clear cards, and a page per concert (Oct 2026, #clear-cards)

Director, 2026-10-27, on an iPhone: Check-In "all blurs together and looks like
a 1990s website". Tapping a concert revealed its scans BELOW the fold with no
sign anything happened, and `.dir-card` (used only there) had no style at all,
so every section was bare text on the season's bats. Rules for every screen:

- **Anything that holds content is a surface with a visible edge.**
  `.dir-card` (director.css) is the generic one; the named card classes share
  `--dir-card-shadow`; public cards use `--pub-shadow-1`. Never ship a class
  that only LOOKS like it should be a card, and never sit a section's content
  straight on the page background.
- **Every card, row and field has a visible line under the look** (#clear-lines,
  2026-12-19). The accent stripes stay a glow; everything else that draws a
  border draws `--glass-line`.
- **The season drawing is texture.** `seasons.css` lays a `--season-wash` of
  the page's own tint OVER the pattern on both sides. Do not remove the wash
  to make a season "pop"; that is what made the page unreadable.
- **On a phone, a drill-down is its own page, not a reveal below.**
  `CheckinView` swaps the list for one concert's page (back button, top of
  page, and the phone's Back gesture via `registerOverlayClose`). Do the same
  for any list → detail screen.
- Check it at 390px wide before shipping (#one-nav). Part 2 (same day) walked
  every screen in all four staff shells plus the public site with a probe
  listing visible text that has no surface behind it, and fixed the shared
  pieces it found once in `director.css` / `public.css`: empty states
  (`.dir-empty`, `.dir-empty-inline`, `.dir-loc-empty`) are dashed panels; the
  "Coming up" lists (`.dir-up-row`, `.pub-upcoming`) are stacked panels; month
  calendars, Gradebook notes and the Read-Aloud header are cards; and the
  roots that had no side gutter (`.dir-ra`, `.dir-signups`, `.dir-messages`,
  `.dir-gradebook`) have 16px. **Never cancel a card from inline style**
  (`background: 'inherit' | 'transparent'`, `border: 'none'` on a `*-row` /
  `*-card` element). That is how Who's Out and My Lessons lost theirs.
- **Schedule on a phone opens a tapped date as its own page** (below 1100px:
  `.day-open` hides the grid, a "‹ Month" row and day arrows appear, and Back
  returns). At 1100px+ the two-pane split is unchanged.
- **Purple TEXT is `--dir-blue-text`, never `--dir-blue`** (Oct 2026). The
  logo purple was unreadable as text in dark mode ("Open roll", the section
  labels). `--dir-blue-text` equals `--dir-blue` in light and is a lighter tint
  in dark; fills with white text keep `--dir-blue`. The exception is a rule
  that also hardcodes a LIGHT background (the active menu item, note
  category chips): those keep `--dir-blue`, since their background is light
  in both themes.
- **A page-level `.dir-btn` is `flex: 0 0 auto`.** The class is shaped for
  drawer footers (`flex: 1`), and in a column-stacked page that collapsed it to
  a sliver (Juries' New Jury).
- **A student's schedule page leads with Announcements, then TODAY**
  (`PublicSchedule.tsx`, iPhone check 2026-10-27; announcements moved first
  2026-12-19, #announcements-first). On a real student it started five
  screens down, under the concert-count form, the subscribe/absence buttons
  and every announcement printed in full. Order now: the student's name,
  announcements (urgent first, `collapseAfter={2}`, as Home), check-in,
  forms owed, Now/Next, Today, subscribe/absence, practice, times,
  assignments, concert count, the full schedule. Keep the day above the
  tools.
- **Announcements come first on every first screen** (#announcements-first;
  Grant, 2026-12-19: "announcements should show up at the very top of the
  page for every single person in the organization"). Staff Today, the
  public Home, a student's page and the player page: nothing but the page's
  title above them, headed "Announcements", urgent first
  (`homeAnnouncementOrder`), an urgent or important post marked as such
  (Today's rows too), nothing drawn when none are live. The shells' own strips above a page (the concert-day banner, the
  urgent banners and check-in strip on Home) are not page content and stay.
  Pinned in `playerPage.selfcheck.ts`.
- **Greet a person with `firstName()`** (`src/shared/personName.ts`), never
  `name.split(' ')[0]`, which said "Tous,'s calendar" for every student
  stored "Last, First".
- **Fixtures can show every shell**: a `VITE_FIXTURES=1` build takes
  `?role=teacher|classroom|assistant` (AuthGate, fixtures only), so a layout
  change can be looked at as each kind of user without signing in.

## Dates and times: staff stay English, Spanish weekdays stay lowercase (Nov 2026, #staff-english)

- **Staff shells format in English, always.** The EN|ES choice lives in one
  localStorage key the public site writes, and the staff shells have no toggle
  to put it back, so a director who once tapped ES saw "3:30 p.m." on the
  concert-day banner. `formatLang()` in `src/shared/dates.ts` answers 'en' on
  any staff path (`isStaffPath()` in `src/shared/staffShell.ts`, decided from
  the URL so the first render is right). `dateLocale()` and `formatTime()` go
  through it. A public component that also renders in a staff shell (the
  announcement preview uses `PubAnnouncements`) picks its words the same way.
  Adding a fifth staff route means adding its segment there; the self-check
  reads `main.tsx` to catch it.
- **A date inside a sentence uses `fmtLongDateInline`.** `fmtLongDate` is a
  heading and capitalizes the Spanish weekday; "hasta el Miércoles" was the bug.
- `src/shared/dateLang.selfcheck.ts` pins both, and fails on any
  `{ date: fmtLongDate(` / `fmtDayHeader(` / `fmtFullDate(` in a `t()` call.
- **"Is today's concert over"** (#317, Dec 2026) is `concertOver(e, nowHM)`
  in `src/shared/concertToday.ts`: true past the end time, or three hours
  after the start when there is no end time; an untimed concert is never
  over. Its self-check pins this. On personnel builds the concert-day banner
  asks it with `orgClock(ORG.timezone)`. The school's banner never drops a
  concert early: it carries the check-in door, and check-out comes after the
  concert ends.

## Concert equipment counts itself (Dec 2026, #equipment-auto)

Chairs, music stands and percussion on a concert are COUNTED, not typed.
`src/shared/equipment.ts` is the one rule and `shownEquipment()` the one
reader, for the Edit Event form and the public event page alike; pinned by
`equipment.selfcheck.ts` in the self-checks. Grant's rules (2026-12-11):

- Chairs: one per player except string basses. Percussion, harp, keyboard
  one each. No conductor chair (the podium checkbox covers the podium).
- Stands: strings one per two, rounded up per SECTION; winds, brass, harp,
  keyboard one each; percussion one per STATION on the program's list
  (timpani, mallets, battery), never per percussionist.
- A stored value is a TYPED override and stops following the roster; clearing
  it ("Back to automatic") resumes the count. An automatic value is never
  stored, so there is no flag to drift.
- Percussion is the union of each program piece's own `percussion` list,
  naming the pieces. A piece with no list whose instrumentation does not rule
  percussion out is FLAGGED, on the form and the public page. Never guess.
- Who is counted: a school counts live from `studentsPublic` +
  `rosterOverridesPublic` (`schoolTally`, publishes nothing new). A personnel
  org's roster is private, so the `equipmentTally*` functions
  (`functions/src/equipmentTally.ts`, personnel builds only) write
  `equipment.tally` onto the event on every contract, player or event write.
  Counts only, never a name or a fee.

## Fixes on both sites (Dec 2026, #shared-fixes)

These change the school site and AISO alike, on purpose.

- **Stored links render through `safeHref()`** on the public site, not only
  on the way in. It allows web, `mailto:` (with a query), `tel:`, `sms:`,
  `webcal://`, `/x`, `./x` and `#x`, and refuses `//`, `/\` and whitespace in
  an in-app path. A stored link takes `href`, `target` and `rel` from
  `linkAttrs()`, which opens only a web link in a new tab
  (`opensInNewTab()`). `richText.selfcheck.ts` reads every `href={...}` under
  `src/public`, allows `safeHref(...)`, `linkAttrs(...)` or a short list of
  addresses the page builds itself, and fails a stored address forced into a
  new tab.
- **A drawer's focus under the look**: `focusAfterForming()` moves focus only
  when it is on the body or nowhere: to the drawer's `data-autofocus`
  control, else its `[role="dialog"][tabindex="-1"]` panel; only a drawer
  with no dialog falls back to a `[tabindex="-1"]` element. Pinned in
  `hub2.selfcheck.ts` §7.
- **Drawers never start under the chrome**: a phone sheet is capped at
  `100dvh - 104px`; at 1024px and up the pane starts at `--dir-bar-h` (the
  black bar, a fixed 31px plus the notch). Pinned in `hub2.selfcheck.ts` §8.
- **Solid floating panels** (`solidFloats()` in `hub2Tokens.ts`) are written
  with the tokens only for an org whose `hub2.glass.panelBlur` is 0.
  `hub2Glass.css` carries no copy, so an org whose panels blur cannot change.
  Pinned in `hub2.selfcheck.ts` §5.
- **Filter menus are solid for every org** (#fm-solid, Dec 2026):
  `.pub-fm-panel`, `.dir-fm-panel` (the venue suggestions too) and `.gb-tip`
  take `--hub2-surface` in `hub2Glass.css`, never a blur: inside a glass card
  (a backdrop root) the blur goes flat. The ticked staff option reads
  `--hub2-accent`, and a `.pub-card` holding an open menu rises one step
  (`z-index: 1`) above the cards after it. Pinned in `hub2.selfcheck.ts` §9.
- **`/director` is `dist/director/index.html`**, a byte copy of `index.html`
  written by `org-statics`, in `globIgnores`. Pinned in `hub2.selfcheck.ts` §4.
- **`changeNoteBesideStatus()`** is the reader where a note sits beside the
  status; everywhere else stays `changeNoteFor()`. Google Calendar's notes use
  `changeNoteFor(e, formatLang())` and are cut without splitting an emoji; the
  .ics stays English (`calendarText.ts`).
- **The update notice** has Later and Refresh, takes `ORG.hub2.dark` colours,
  sits at `--nwsa-bottom-chrome` and at `--z-toast`, below the parts reader.
  On personnel builds Refresh asks first while a dialog, drawer, editor page
  or typed-in field is on screen. `--nwsa-bottom-chrome` is 12px where nothing
  is docked, 76px under `:has(.pub-tabbar)` below 1024px (88px under the
  look), 76px in every staff shell at every width
  (`:has(.dir-app:not(.dir-member))`), and 12px on the player page.
- **Imports**: `parseDelimited()` picks tab, `;` or `,` with `delimiterOf()`,
  which reads the heading line only, counts outside quoted cells, and counts
  every separator when that line has an odd number of quote marks. Every row
  is numbered by its file line; messages use `cells.line`.
- **Announcement edits online are checked or refused, never queued**
  (`saveAnnouncementEdit()` in `hooks/announcementSave.ts`): the transaction
  compares `updatedAt` with the copy the form opened on; a failure or no
  answer within `CHECK_MS` (10 s) refuses with `CHECK_FAILED`, never followed
  by a plain update. Only `navigator.onLine === false` saves the plain, queued
  update. The form waits `CHECK_MS + 2500` for a checked edit, so it stays
  open on a refusal.
- **Sign-out** goes through `signOutSteps()` and reports each failed step by
  cause (`signOutMessage()`); a kept copy only when removing it was tried and
  failed.
- **Today and now on the public calendar and a student's schedule** come from
  `orgClock(ORG.timezone)` (`usePastDimming()` in `NowLine.tsx`) everywhere on
  those pages, never the device clock.
- **A print window that is blocked says so** (`print.blocked`) on every build,
  and never prints the screen behind it.

- **#office-guards and #uncancel are both orgs' now** for Edit Event, and the
  announcement form asks "Discard changes?" too. `askToClose` lives in
  `src/shared/overlayBack.ts`. `cancelPostId(event, posts, events)` never
  offers a post another event also records. The post comes down only after
  the save resolves. Pinned in `schedule-day-plan.selfcheck.mjs` and
  `backdropClose.selfcheck.ts`.
- **A form write that may become a Student Assistant's request never carries
  `deleteField()`**: the request is JSON (`encodeProposalData`). Edit Event's
  put-back-on clears the receipt with `null` there and writes no post link
  (`shouldProposeWrites()`).
- **Public dates and times never use the device's own locale**: no
  `toLocaleDateString` / `toLocaleTimeString` with `undefined` or `[]`, and no
  `toLocaleString` on a date that way, in `src/public` or `src/shared`
  (`dateLang.selfcheck.ts` §5b; a number's `toLocaleString` is fine).
- **The crash screen on a staff page** reads `data-dir-theme`, then the
  stored `dir.theme`.
- **The keyboard values never outlive the keyboard** (#keyboard-stuck, Grant
  2026-12-20: a player card ended mid-screen over a blank band every time he
  came back to the Home Screen app). `--vv-top`, `--vv-h`, `--vv-pad` and
  `data-keyboard` (`src/shared/keyboardViewport.ts`) hold only while
  `keyboardUp()` says so: a field that takes typing has focus, the page is
  showing, and the visual viewport is shorter at scale 1. iOS can put the
  keyboard away while the app is in the background and send no
  visualViewport event on return, so the box is also measured again on
  `visibilitychange`, `pageshow`, `focusin`/`focusout` and window `resize`.
  Never set those values from anywhere else. Pinned in
  `keyboardViewport.selfcheck.ts`.
- **Nothing paints under a header on an iPhone** (#header-bleed, Grant
  2026-12-19: "nothing should go behind the header and then be seen above
  it"). `-webkit-overflow-scrolling: touch` makes its scroller a stacking
  context in iOS WebKit only, so a drawer inside `.dir-content` or
  `.pub-content` sat under the sticky header whatever its z-index, and Chrome
  never showed it. Never set it (momentum scrolling is the default since
  iOS 13). Every overlay in `OVERLAY` (`hub2Dissolve.ts`) takes a z-index above
  its shell's header (`.dir-header` 100, `.pub-header` 50); a new modal uses
  `var(--z-modal)`. Check a stacking bug on the iOS Simulator, not in Chrome.
  Pinned in `hub2.selfcheck.ts` §8b.
- **A staff page name never runs under the header buttons**
  (#header-title-fit, Grant 2026-12-19). The name is one line that ends in
  "..." (uiUpdates.css), its column shrinks, and `.dir-header` keeps 8px
  before the first button (4px at 359px and under). AISO's phones take 15px up
  to 480px and 14px up to 400px (personnelLook.css); the school keeps 18px. No
  stylesheet may let a staff page name wrap or overflow, stop its column
  shrinking, or set another header gap. Pinned in `hub2.selfcheck.ts` 8c. The
  same one-line rule reaches the player page's name, so a long player name
  ends in "..." too. On AISO's office the name had only "..." at 320px and
  nothing at 280px, so below 375px Player view is its eye alone, the logo
  yields up to 480px, and on a phone the Display menu hangs from the header's
  right edge (personnelLook.css). A player's name on Personnel and Messages
  wraps by words and is never cut. Pinned in `personnelStaffLook.selfcheck.ts`.
  AISO's public pages follow the same rule (#public-fit, personnelLook.css):
  the header measures its own room (`container: pubhead`), so the orchestra's
  name takes two lines, then the logo and at the narrowest Share step aside
  before anything is squeezed, and on a phone the Display menu hangs from its
  right edge; Home's tiles, Coming up rows, page titles, an event's date and
  Add to my calendar wrap by words, and its Google / Apple choice is never
  wider than its row; the month grid's columns may shrink; the tab bar's
  words get smaller only on the narrowest bar. Pinned in the same self-check.

## Tick lists: one box, one row (Dec 2026, #tick-lists)

Grant, 2026-12-19, on AISO's Program order: "There is no checkbox, there's no
division, and there's no clarity of lines." The empty box was drawn with
`--dir-border`, which the glass look had made transparent.

- `src/shared/tick.css` is the ONE checkbox: every `<input type="checkbox">`
  in `src` carries `className="tick"`, and a drawn box (a row that is a
  button) is `<span className={`tick${on ? ' on' : ''}`} aria-hidden />`.
  Never style a checkbox on one screen, and never give a box a class of its
  own again.
- The box's edge is `--tick-line` (muted text colour), never `--dir-border`
  or `--pub-border`. Ticked is filled with a drawn check, so the state is not
  colour alone.
- A multi-select list's row is `tick-row` (a hairline between rows, 44px);
  items of a list whose row holds other controls take `tick-lines` on the
  list. A long list scrolls in `tick-list`.
- `tick.selfcheck.ts` pins every checkbox, the rows of each list, and the
  3:1 colour pairs for every org; a new checkbox without `tick` fails it.

## Keyboard access and readable marks (Dec 2026, #keyboard-marks)

- **Status marks are measured** (#status-marks):
  `src/director/statusMarks.selfcheck.ts` reads `director.css`,
  `uiUpdates.css` and `personnel/personnel.css` and requires every
  `.dir-status-badge`, `.dir-event-status` and active roll button to clear
  4.5:1 in light and dark. Amber and green fills take `--dir-mark-ink`; red,
  teal and violet use the deeper `--dir-*-fill` tokens with white. A new mark
  gets a pair there, or the check fails.
- **A clickable row needs a keyboard way in** (#keyboard-rows): a `div` with
  `onClick` gets a real `<button className="dir-open-title">` on its title,
  whose click bubbles to the row. Never a component declared inside another
  component (Schedule's `eventCard()` is a function for this reason): it
  remounts on every render and drops focus.
- **One Escape closes one overlay** (#overlay-stack): `useModalA11y` keeps a
  module-level stack of open overlays; only the top one answers Escape and
  traps Tab, and a key press one overlay answered is never taken by the one
  under it. Pinned by `src/shared/useModalA11y.selfcheck.ts`. Open order
  decides the top, so an overlay that mounts already holding an open child
  would land under it; nothing opens that way today.
- **Skip link** (#skip-link): `SkipToMain` (`src/shared/SkipToMain.tsx`,
  styled in `base.css`) is the first child of every shell, outside its nav
  (#one-nav), and points at that shell's `<main id="main" tabIndex={-1}>`.
  One `id="main"` per page: the AISO player page has none because the Player
  view nests it in the Admin Panel. A new shell gets both.

## Drafts: unsent writing is never lost (Dec 2026, #drafts)

Grant, 2026-12-19: an AISO announcement he had typed for seven minutes in the
Chrome app vanished; the only copy left was Chrome's own session file. The
announcement form (both orgs) and Write to players (personnel) now keep every
change in localStorage as it is typed. `src/director/drafts.ts` is the ONE
store: one key per draft, `hub.draft.<kind>.<email>.<id>`, so two windows
never write over each other and another staff member on the same browser sees
none of yours. Not Firestore: an `announcements` doc is a published post.

- **A draft is removed only when its post or message is sent** (Post queued,
  Delete, a broadcast `ok`), or when the form is put back to the post as saved.
  Leaving the announcement form keeps the draft and asks nothing; it asks
  "Discard changes?" only with no signed-in address to keep it under.
- Changes to a posted announcement are one draft per post (`edit-<id>`), and
  Edit carries on from it. A post saved after the draft began shows a warning,
  and Post replaces that newer copy (the draft's `baseUpdatedAt`).
- Kept through sign-out on purpose (keyed by person). The office's per-player
  thread drafts (`hub.officeDraft.*`) are still cleared at sign-out.
- A lost form's text can sometimes be dug out of Chrome's
  `Default/Sessions/Apps_*` or `Session_*` files: a `<textarea>` or `<input>`
  value is saved there as UTF-16 whenever the page pushes a history entry.
- `drafts.selfcheck.ts` pins the store and both screens.

## Post later and expire (Dec 2026, #send-later)

Grant, 2026-12-19: announcements and messages to players can be set to send
later, and announcements to expire after a set time or at a date and time.
"The post time and expire time should be in the same block." ONE block
(`src/director/components/WhenFields.tsx`, a fieldset of tick rows): "Post
now" (ticked) or "Post later" with a date and a time, then "Expire post",
unticked, with a date and a time when ticked and "Up for 1 day / 3 days /
1 week" quick fills. One plain sentence under it. Write to players uses the
same rows ("Send now", "Send later"). Do not split it into two sections
again. On personnel builds "Also email everyone" (#announce-email) is the
block's third row, a child of `WhenCard`; another option joins the same way.
`src/shared/whenPick.ts` is the one reading of the times, pinned with the
block's shape by `whenPick.selfcheck.ts`.

- **Typed times are the ORG's clock** (`ORG.timezone`, through `zonedEpoch`),
  never the device's; a device elsewhere sees the zone named. This changed
  "Send later" on announcements, which read the device's clock before.
- **Expire post is `Announcement.expiresAt`, an exact moment** (epoch ms). An
  "Up for" fill counts from when the post goes up. The older
  date-only `expiresOn` is still read and still written by Change a Day's
  banners and the Hub tools. `isExpired()` is the ONE test, either field takes
  a post down, and every reader goes through it (`visibleAnnouncements`, the
  read-aloud board, the urgent relay's stale check). A form whose expiry was
  not touched writes neither field; one that was writes `expiresAt` and clears
  `expiresOn`. A rewritten change banner clears `expiresAt` (its day is its one
  take-down), in `announceChange` and `hub-calendar.mjs` alike.
- **Write to players sends later from the server, never a browser.** The
  request carries `sendAt` (rules: an int, at most 366 days ahead);
  `memberMailSend` leaves it alone; `memberMailScheduled` (pubsub, every
  minute, one instance) runs `sendDue`, which claims each due request in a
  transaction (no `status` to `'sending'`) and sends it through the one
  `deliver()`. The day's count is taken THEN: no room, nothing is sent and Sent
  shows the refusal. Cancel deletes the request, which the rules allow only
  while it has no `status`, so a message is cancelled or sent, never both. A
  request more than `SEND_LATE_LIMIT_MS` (a day) past its time is never sent,
  and Sent reads it as Not sent. Pinned in `memberMail.selfcheck.ts`,
  `officeCore.selfcheck.ts`, `messages-rules.emulator-check.mjs` and
  `member-messages.emulator-proof.mjs`.
- **Only where `features.sendLater` is on** (org config; ON for AISO since
  2026-12-20, Grant's call: Cloud Scheduler API enabled on `aisymphony-hub`
  and `firebase-adminsdk-fbsvc`, the deploy account, given
  `roles/cloudscheduler.admin`). A scheduled function in a deploy fails
  EVERY function when the project has no Cloud Scheduler or the deploying
  account may not use it (#385, 2026-12-14). Off, `memberMailScheduled` is
  `undefined` (the loader skips it) and Write to players shows no Later.
  Turning it on: enable the Cloud Scheduler API on the project, give the
  deploy account Cloud Scheduler Admin, set the flag, deploy functions, then
  the site. Announcements need none of this.

## Text boxes grow (Dec 2026, #grow-boxes)

Grant, 2026-12-19: every text box can be dragged taller at its bottom-right
corner, grows with its text until it is 75% of the visible screen and then
scrolls, and while an on-screen keyboard is up fits the part above it.

- **Every textarea is `<GrowTextarea>`** (`src/shared/GrowTextarea.tsx`), a
  real `<textarea>` (Chrome's session restore keeps its text) sized on every
  new value. Never write a bare `<textarea>` in `src/`.
- `src/shared/autoGrow.ts` is the rule: `nextHeight` (pure) and `GROW_CAP`
  (0.75). "Visible" is `visualViewport.height`: iOS never shrinks the layout
  viewport for the keyboard. The box is measured in one hidden textarea,
  never by collapsing the real one (the page under it would jump), and
  brought above the keyboard by scrolling its own scrollers, never
  `scrollIntoView` (an iPhone measures that against the layout viewport).
- A size dragged by hand stays until the text grows past it; `max-height`
  stops the drag at the same 75%. An iPhone or iPad draws no corner for CSS
  `resize`, so on a touch screen `grip()` draws one (an inline
  `background-image`) and drags it with pointer events, after stopping the
  touch's default so the page does not scroll.
- `textarea { resize: vertical }` is in `base.css`. No stylesheet may set
  `resize: none`, `both` or `horizontal`, or `field-sizing` (it would make a
  restored draft's length the box's starting size).
- `growBox.selfcheck.ts` pins all of it; `index.html` keeps
  `interactive-widget=resizes-content` for Android.

## What's New banner (auto)

Product/UX changes that affect all staff or the public student site must
update `src/shared/whatsNew.ts` in the same ship commit. Full include/exclude
rules: `.cursor/rules/whats-new.mdc`. Do not wait to be asked.
