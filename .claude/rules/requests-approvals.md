---
paths:
  - "src/director/requests/**"
  - "src/director/approvals/**"
  - "src/director/absenceDecision.ts"
  - "src/director/pendingActions.ts"
  - "src/director/readAloudBoard.ts"
  - "src/director/plannedAbsenceScope.ts"
  - "src/shared/copyRequest.ts"
  - "functions/src/requestDecision.ts"
  - "functions/src/plannedAbsenceConfirmation.ts"
  - "src/public/PublicCopyRequest.tsx"
  - "scripts/absence-report.selfcheck.mjs"
  - "scripts/apply-absence-email.mjs"
---

# Requests, approvals and assistants

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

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

