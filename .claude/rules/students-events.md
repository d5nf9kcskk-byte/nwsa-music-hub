---
paths:
  - "src/shared/studentDay.ts"
  - "src/shared/studentRepertoire.ts"
  - "src/shared/eventPerformers.ts"
  - "src/shared/partBooks.ts"
  - "src/shared/requiredAudience.ts"
  - "src/shared/instrumentName.ts"
  - "src/shared/instrumentFamily.ts"
  - "src/shared/concertRosters.ts"
  - "src/shared/equipment.ts"
  - "src/shared/pureRules.ts"
  - "src/director/seating/**"
  - "src/director/juries/**"
  - "src/director/scoreOrder.ts"
  - "src/director/groupKind.ts"
  - "src/director/groupIcon.ts"
  - "src/director/utils.ts"
  - "src/director/schedule-changes/**"
  - "src/director/attendance/**"
  - "src/public/PublicSchedule.tsx"
  - "src/public/PublicEvent.tsx"
  - "src/public/PublicSeating.tsx"
---

# Students, rosters and events

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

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

