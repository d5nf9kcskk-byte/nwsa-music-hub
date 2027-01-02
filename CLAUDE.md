# NWSA Music Hub

## Where the rest of the invariants live (Dec 2026, #claude-md-split)

This file holds only what every session needs. Everything else moved, word for word, into `.claude/rules/`, one file per area. Each rule file has a `paths:` list and Claude Code loads it when a session reads or edits a matching file. If you change a file with a shell command (`sed -i`) the rule does not load: open the rule file first. A code comment that cites a `#tag` means the section tagged that way here or in a rule file: `grep -rn "#tag" CLAUDE.md .claude/rules`.

| Rule file | Covers | Loads for |
| --- | --- | --- |
| `.claude/rules/aiso-player.md` | Player sign-in by invitation, the parts guard, the in-app reader, marks, layers, library, the player page, mail count, player privacy | the player page, the reader, member functions, generated AISO rules, org config |
| `.claude/rules/aiso-player-2.md` | continued from the file above | the player page, the reader, member functions, generated AISO rules, org config |
| `.claude/rules/aiso-player-3.md` | continued from the file above | the player page, the reader, member functions, generated AISO rules, org config |
| `.claude/rules/aiso-reader-touch.md` | The reader's floating marking tools, the throw, two and three finger taps | the reader, `glide.ts`, `markings.ts`, `member.css`, `readerMotion.css` |
| `.claude/rules/aiso-reader-layout.md` | Where the reader's bars, notes, cards and buttons are, and the check that the page stays still | `PartReader.tsx`, `PageScrubber.tsx`, `readerMotion.css` |
| `.claude/rules/aiso-reader-sound.md` | Recordings with any piece: the list, the upload, the quota, the sweep, landing order | the reader's audio files, the library function, the after-concert cleanup |
| `.claude/rules/aiso-reader-piano.md` | The reader's piano keyboard: its sounds, tuning, silence, and leaving the page alone | the piano's own files |
| `.claude/rules/aiso-reader-takes.md` | A player's own recordings in the reader: the store, the recorder, speed and pitch, the iPad test page | the take files, `sound-test.html`, the takes scripts |
| `.claude/rules/aiso-reader-youtube.md` | YouTube in the reader: the window's rules, the search, its limits, the key, what is kept | the YouTube window, search function and proofs |
| `.claude/rules/aiso-personnel.md` | Personnel by concert, contracts, payments, the two-way sheet sync, part assignment, the after-concert cleanup | the Personnel screen, sheet functions, AISO scripts |
| `.claude/rules/aiso-personnel-2.md` | continued from the file above | the Personnel screen, sheet functions, AISO scripts |
| `.claude/rules/aiso-messages.md` | Tracked broadcasts, office threads, mail caps, contract emails, announcement email, player phone alerts | the Messages screen, mail functions |
| `.claude/rules/aiso-history.md` | AISO's history of every change: how it is recorded, who did it, what is never kept, a new collection | history code, the personnel functions' entry, the activity log |
| `.claude/rules/calendars.md` | Calendar feeds and filter views, college and high school calendars, Change a Day, the Hub calendar tools, dates and times | calendar and feed code, the schedule screen, college seeds, Hub tools |
| `.claude/rules/students-events.md` | Ensembles vs. classes, concert roll and excusals, student repertoire, required audience, part books, tardies, seating, master classes, the student day, juries, equipment | roster, roll, seating and concert-card code |
| `.claude/rules/requests-approvals.md` | Student Assistant sign-off, the Read-Aloud board, absence reports, music copy requests, the Requests inbox | the Requests and Approvals screens, absence and copy-request code |
| `.claude/rules/push-and-notes.md` | Same-day phone alerts (family and staff), the push service worker handler, Spanish change notes, the banner drafter | push, service-worker handler and change-note code |
| `.claude/rules/signups-forms.md` | Sign-ups and Forms, the signed official PDF, the open-sign-up roster intake, field trip arrivals and pick-ups | the Forms screen, public form pages, PDF stamping, chaperone shell |
| `.claude/rules/grades-assignments.md` | The quarter grades and district report, playing-exam rubric, online tests, the current term, posting an assignment | the Gradebook, Assignments, exam and quiz code |
| `.claude/rules/ask.md` | Ask, the search that answers a typed question: when it may answer, what it reads, the chips, who is asking | the public search, `src/public/ask`, `src/shared/ask`, `src/director/ask` |
| `.claude/rules/password-sign-in.md` | Staff email and password sign-in, built and switched off: who a password is honoured for, the emailed link, its limits, the school and AISO apart | the sign-in screen, the Directors screen, the password functions, the rules files |
| `.claude/rules/ui-look.md` | The Hub 2.0 look, the glass, dissolve motion, student colors and seasonal looks | any stylesheet, look and season code, the shells, vite.config.ts |
| `.claude/rules/aiso-reader-practice.md` | The reader's metronome, its green beat frame, the tuner and pitch pipe, their cards | `ReaderTools.tsx`, `practice.ts`, `readerTools.css` |
| `.claude/rules/aiso-reader-layers.md` | A player's own layers on a part: where they are kept, deleting, what is never sent, the gray while marking | `ownLayers.ts`, the layers' card, `layers.ts`, `markStore.ts` |
| `.claude/rules/aiso-reader-select.md` | Select's menu and its two fingers, Paste at the touch, turned pictures, words typed on the page | `SelectMenu.tsx`, `PageText.tsx`, `words.ts`, `selectPlace.ts`, `markings.ts`, their checks |
| `.claude/rules/aiso-reader-crop.md` | Crop page by page: the still frame, the two stored fields, the one place a touch becomes a page point | `CropMode.tsx`, `pagePoints.ts`, `usePagePicture.ts`, their check |
| `.claude/rules/aiso-reader-bookmarks.md` | Bookmarks: the list, the card, the colour, which part one is saved under | `BookmarksPanel.tsx`, `bookmarks.ts`, `layers.ts`, their checks |
| `.claude/rules/aiso-reader-jumps.md` | Jumps and smart buttons on the music: the stored list, the placing screens | `PlaceMode.tsx`, `SmartMode.tsx`, `spots.ts`, their check |
| `.claude/rules/aiso-reader-turning.md` | How a page turns in the reader: the half turn's line, scroll first and its red mark, the page curl, and what was measured | `halfSplit.ts`, `SplitLine.tsx`, `scrollFirst.ts`, `pageCurl.ts`, their check |
| `.claude/rules/aiso-reader-follow.md` | Page turns that follow a recording: what is kept, when a page turns, remembering a stretch | `follow.ts`, `useFollow.ts`, the turns' card and lines, their checks |
| `.claude/rules/aiso-reader-rearrange.md` | A player's own order of the pages: the list, posted pages and shown pages, a page on its side, a replaced part, the saved copy | `RearrangeMode.tsx`, `pageOrder.ts`, `orderedDoc.ts`, `arrangedPdf.ts`, their checks |
| `.claude/rules/aiso-reader-rehearsal.md` | The conductor's Rehearsal panel in the reader: one button for the order and the players, who has it, what the server answers | `RehearsalPanel.tsx`, `rehearsalPeople.ts`, `officeCalls.ts` |
| `.claude/rules/aiso-reader-saved.md` | The reader's saved sign: what it answers for, when it may say Saved, the notes on the device | `saved.ts`, `SavedSign.tsx`, `markStore.ts`, their checks |
| `.claude/rules/aiso-reader-setup.md` | The reader's pens, tools and Settings follow the sign-in account: what is synced, what stays on a device, the merge | `readerSetup.ts`, `readerSettings.ts`, `PartReader.tsx` |
| `.claude/rules/ui-conventions.md` | One nav at every width, overlays, group picking, clear cards, shared fixes, tick lists, keyboard access, drafts, post later and expire, growing text boxes | shared components, public pages, staff shell components |
| `.claude/rules/quiet-pages.md` | The staff side's quiet pages: one main button, More, folds, tips, Setup and tools | staff screens and shells, the quiet parts |
| `.claude/rules/uploads.md` | Uploads that lose their connection: the one way a file goes up, when it is given up, what is kept | `putFile.ts`, `orLost.ts`, every screen that sends a file |

**New invariants go in the rule file for the code you changed**, or in a new rule file with a `paths:` list if none fits. Never add an area section to this file: `scripts/claude-md.selfcheck.mjs` caps it (60,000 characters), caps every rule file at 38,000 (Claude Code hands a 200K-context session only the first 40,000 characters of an on-demand file), and fails a rule file with no `paths:` list, a path pattern that matches no tracked file, or a rule file this table does not list.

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
  alerts, Subscribe, My calendar; pinned in `pushAlerts.selfcheck.ts`); the one
  calendar is Sync to my calendar, a private link each (#member-calendar). A
  player's own Alerts on this phone card is the one door (#player-push). Personnel
  forms are open-only (players have no roster record). The urgent banner's
  Edit is `isStaffMember()` there, since players have `directors` entries.
  On a personnel build the hidden gesture jokes in `whimsy.ts` return ''
  (NoteBurst draws nothing), the event page draws no floating action bar (the
  day sheet holds the one Sync to my calendar), and an event chip has no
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
`boundAt`, `passwordSet`, and `staffPassword` (the last two are
#password-sign-in's; this step always writes `passwordSet` false).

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
  (`googleSub`). A password sign-in has an arm of its own (#password-sign-in
  for staff, #member-sign-in for AISO's players); anything else is refused; a
  new way of signing in gets a clause on purpose or gets nothing. Every gate calls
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
  switch OFF, a sign-in that is not Google's is refused on a listed address
  unless it is a password on the account its entry records.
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

## What's New banner (auto)

Product/UX changes that affect all staff or the public student site must
update `src/shared/whatsNew.ts` in the same ship commit. Full include/exclude
rules: `.cursor/rules/whats-new.mdc`. Do not wait to be asked.
