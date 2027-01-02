---
paths:
  - "src/director/signups/**"
  - "src/director/chaperone/**"
  - "src/shared/signup*.ts"
  - "src/shared/pdfStamp.ts"
  - "src/shared/formKind.ts"
  - "src/shared/formLink.ts"
  - "src/public/components/Honeypot.tsx"
  - "scripts/post-signup.mjs"
  - "scripts/signup-eligibility.selfcheck.mjs"
  - "scripts/trip-arrivals.emulator-check.mjs"
---

# Sign-ups, forms and field trips

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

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
- **The signing box is a modal `<dialog>`** (Jan 2027). The card it sits in is
  glass, and `backdrop-filter` makes `position: fixed` mean "fixed to the
  card": from the day the look went live the box opened halfway down a tall
  card, often off the screen, and a family could not sign. Never put it back
  to a fixed `<div>`.
- **Measure a tap or a pen stroke against the element's painted width**
  (`rect.width`), never a CSS width: Larger text zooms `.pub-app`, and the two
  differ there.
- **A long answer shrinks to 5 points, then turns onto a second line**
  (`fitText`, one function for the screen and the stamp). Every field needs a
  `maxWidth`, name, ID and grade included, or it prints over the next label.
  For the NEXT trip's file put `allergies` at x 386, width 182 (as in
  `fixtures.ts`): at 339 its second line touches the printed note above. The
  three past trips keep 339, because the spreadsheet finds an answer by where
  it was stamped.
- **The response is sent in a transaction** (`submitSignupResponse`), never a
  plain `addDoc`: with no signal an addDoc waits without an answer, so the
  page sat on "Sending" for good. A try whose answer is lost on the way back
  can still leave a second record; `latestPerStudent()` keeps the newest.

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

