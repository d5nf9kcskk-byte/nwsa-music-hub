---
paths:
  - "src/shared/calendarView.ts"
  - "src/shared/calendarBundles.ts"
  - "src/shared/ics.ts"
  - "src/shared/academicCalendars.ts"
  - "src/shared/dates.ts"
  - "src/shared/staffShell.ts"
  - "src/director/campusCalendar.ts"
  - "src/director/collegeSchedule.ts"
  - "src/director/collegeClasses.ts"
  - "src/director/seedCalendar.ts"
  - "src/director/lessonSchedule.ts"
  - "src/director/schedule/**"
  - "scripts/generate-feeds.mjs"
  - "scripts/calendar-*.mjs"
  - "scripts/*college*.mjs"
  - "scripts/hub-*.mjs"
  - "scripts/lib/hubTool.mjs"
  - "scripts/schedule-day-plan.selfcheck.mjs"
  - "functions/src/staffFeed.ts"
  - "functions/src/lessonsFeed.ts"
  - "functions/src/appointmentsFeed.ts"
  - "functions/src/feedCache.ts"
---

# Calendars, feeds and Change a Day

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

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
- **A personnel build writes its own entry** (#personnel-ics, Grant,
  2026-12-31: "make sure that the rehearsal order and any other notes that are
  on the rehearsal card show up in the synced calendar"). `personnelNotes()` in
  `ics.ts`, one item per line: Cancelled or Updated, call and start time,
  dress, our slot, the numbered order with its movements, free-text
  repertoire, the notes whole, then groups and links. A line added to
  `PubEventCard` or the day sheet for players goes there too. The order comes
  from `lookups.program`; `programFrom` names the concert it was borrowed from,
  so a concert's program is never called the rehearsal order. The entry begins
  at the call time and, with no end time, runs two hours from the START.
  Everything sits behind `PERSONNEL` in branches that fold away: a shared
  variable moves the school's built site, whose text is frozen. Pinned in
  `src/shared/ics.selfcheck.ts`.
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
    on a day the college holds no classes or in a semester the class does not
    run, and refuses any that a person has
    touched (roll, a change note, a cancel, an edit, a roster move) or that
    has already happened. It reads `events` and the event id field of
    `rosterOverridesPublic` and nothing else. It runs only against the
    `nwsa-hub` project. Each delete carries the update time the read saw
    (`UPDATE_TIME` in `scripts/lib/hubTool.mjs`), so a meeting somebody
    cancels or edits between the read and the delete fails its batch instead
    of being deleted. Its `--selfcheck` runs in the self-checks.
  - **A class meets only in the semester its `term` names** (Dec 24, 2026).
    `classMeetsOn()` in `collegeSchedule.ts` is the one test, read by the
    generator and by the prune. Before it, nothing read `term`, so the fall's
    sixteen classes were generated again across the spring (426 meetings of
    fourteen fall-only classes). `COLLEGE_CLASSES` holds both semesters:
    a fall class says nothing (`COLLEGE_TERM`), a spring one `SPRING_TERM`,
    and Opera Workshop and College Forum `BOTH_TERMS`. A new semester's
    classes are NEW entries with new ids. Never rename or re-date an old one:
    its group holds that semester's roster, documents and grades. University
    Orchestra is on the printed schedule but is the Symphony Orchestra's
    rehearsals on the Hub, so it has no class entry.
    It meets Tue and Thu 1:10 to 2:25 all year. The printed Spring 2027
    schedule says 1:00 to 2:15, and that is WRONG (Grant, Dec 25, 2026:
    "It's 1:10 to 2:25"). Never change it to match the page.
    Symphonic Literature (MUL 4500) has NO ROOM on purpose. The page says
    4302, and Grant said on Dec 26, 2026 that it should not be there and to
    leave the room blank for now. Never fill it in from the page; wait for
    him to name a room. For everything else, the printed schedule decides
    times, rooms and teachers for college classes (Grant, Dec 25).
  - **A college seed only ADDS WHAT IS MISSING.** `missingCollegeDocs()` in
    `collegeSchedule.ts` is the ONE decision behind `scripts/seed-college.mjs`
    (its default), the in-app "College program" set-up on Setup and tools
    (`seedCollege.ts`), and the prune's "Missing classes"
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
  with `closing` (a `DirNavOpts` field, so it survives the URL; `create`, a
  new form opened at once, on purpose does not, or Back would open it again): the
  day-cancel buttons read "Close the high school / college / both" (a day
  with only one campus on it names that campus, never "School"), swaps and
  combines are hidden, and the action carries `closed: true`. That changes the
  WORDS only, never the writes: the note is `closedNote()` ("High school
  closed") and the one banner names the school and says "everything is
  cancelled", naming any concert outright, instead of listing every group.
  Same campus split, same lessons, same receipts, same Back to normal, all
  pinned in the day-plan self-check.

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

## The calendar opens an event to read first (Dec 31, 2026, #view-first)

Grant: "the first thing that shows is a full page (the way that the musicians
would see it)... there should be an edit button, but it should not be the
first thing". Personnel builds; the school's calendar still opens the form.

- **A tap on an event, in the list or the month, and a link to one (Today, a
  search, a concert's heading) opens `EventView.tsx`**, never `EventForm`.
  Edit is in the bar at its top, and the form opens over the page, so closing
  it shows the event as it now stands.
- **It is the members' own `PublicEvent`, never a copy.** `OfficeEvent`
  (`src/public/officeEvent.ts`) names the event and hides the page's own Back
  and "See full calendar". What players should read about an event goes on
  `PublicEvent` or `PubEventCard`, and both sides have it.
- **`useEventPage.ts` owns the way back**: the calendar returns where it was
  left. An event opened by a link takes no Back entry, so Back returns to the
  screen that linked it. A link on the page goes through `leaving()`, or
  closing the calendar undoes the move (`leaveOverlays`).
- **`<html>` follows the office's light or dark while the page is open**: the
  members' colours are set there, by another switch.
- **A rehearsal's call time and dress are on `PubEventCard`** too.
- **The office calendar's toolbar is three buttons**: the view, Sync to my
  calendar, and More, which holds Quick Add and Import
  (`schedule/calendarMore.css`). An event's kind is drawn by
  `EventTypeIcon.tsx`, never by an emoji.

Pinned in `scripts/adult-shell.selfcheck.mjs` and `hub2.selfcheck.ts` section 7.
