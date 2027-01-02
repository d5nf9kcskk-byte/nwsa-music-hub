---
paths:
  - "src/director/grades/**"
  - "src/director/assignments/**"
  - "src/shared/ensembleGrades.ts"
  - "src/shared/quiz.ts"
  - "src/director/examRubric.ts"
  - "src/shared/concertCheckin.ts"
  - "scripts/post-assignment.mjs"
  - "config/assignments/**"
---

# Grades, exams and assignments

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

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

- **The table slides sideways, and says so** (#gb-sideways, Jan 2027). While
  it is wider than its frame a line above it says to swipe, and while columns are
  hidden to the right that edge is shaded (`data-sideways` on `.gb-frame`, measured in `GradebookView`).
  The student's name stays put at every width; under 768px the Final column
  does not, because name and Final together leave no room for a grade.

Design record: `docs/superpowers/specs/2026-09-14-gradebook-design.md`.
Session records: `docs/session-notes-2026-09-14-gradebook.md`, and for the live
boxes, columns and the Q1 concert/exam diagnosis
`docs/session-notes-2026-10-14-gradebook-live-columns.md`.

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

