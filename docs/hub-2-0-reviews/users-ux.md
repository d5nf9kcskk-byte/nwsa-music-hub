# Users & UX review — Hub 2.0 spec (Option A nav, dashboards, Lessons module, parent linking)

Reviewer lens: the hurried student, the Spanish-speaking parent off a QR poster, the applied teacher logging weekly, the director at the podium. Evidence is from the live repo (local checkout at 4c9ab7b, 2026-09-24; live `main` read via GitHub API through 2026-10-18).

## 1. Verdict

Option A is a nav drawn for an app that does not exist: it has no tab for Take Roll (the director's most-used screen), spends a slot on "Chat" for every role, buries ~25 director destinations behind a tab called "Manage", and gives students and parents a "Lessons" tab whose public content is three lines already on My Schedule. The Lessons module and parent linking mostly re-describe what shipped in Sept–Oct 2026, while the spec as written drops Spanish, text size, print, and QR-to-web entry — the four things that make the current public site usable by its actual families.

## 2. Findings, ranked by consequence

**F1 — The director tab set omits Take Roll and hides the daily verbs in "Manage".**
*Evidence:* `src/director/DirectorApp.tsx:93-107` — the director's top level is seven verbs: Today, Take Roll, Calendar, Move a Student, Change a Day, Rotations, Who's Out. Below it, People (3–4 rows) and Library (11 rows on 9/24; 12 on live main with Copy Requests) plus Ensembles/Classes/College accordions, QR Kit, Directors — roughly 30 destinations. Option A offers Home, Schedule, Music, Manage, Chat. Commits since 9/25 show what the director actually opened: Take Roll (concert roll 10/3), Change a Day (Pops day 9/25, CCO day 9/29, Oct 6 swap), Announcements (9/15, 9/29, 10/1), Assignments grading (9/17–9/22), Gradebook (Q1 due 10/15), Forms (field trip 10/1–10/5). Inferred top six for a week: Today · Take Roll · Calendar/Change a Day · Announcements · Assignments (grade sheet) · Forms; Gradebook quarterly.
*Why it matters:* Roll is taken 20× a day one-handed on an iPad; it must be one tap from anywhere (study §7, director lens). "Manage" holding Roster, All Lessons, Notes, Concerts, Repertoire, Documents, Assignments, Forms, Juries, Gradebook, Check-In, Announcements, Approvals, Messages, Copy Requests, Directors, Rotations, Move a Student, Who's Out is exactly the enumerated option wall the owner rejected (memory: "Director UX: few real options").
*Recommendation:* Keep the shipped shape — seven verbs on top, People, Library — and let the phone bottom bar be Today · Take Roll · Calendar · Announcements · More. "Manage" and "Music" are not director tabs.
*Confidence:* high.

**F2 — "Lessons" as a student/parent tab is an empty room; lesson content is staff-only by decision.**
*Evidence:* `lessonsPublic` carries only `studentId, date, startTime, endTime, status, location, teacherName, instrument` (CLAUDE.md "Student privacy"; `publicMirror.ts:79-87` allowlist). `LessonTimes.tsx:71-93` already renders exactly that on `/student/:id` (PublicSchedule.tsx:312, 347). The spec's "attachments, practice goals, notes" are on the staff-only `lessons` doc and reach the family only when the teacher presses Email (`MyLessonsView.tsx:467`, `logMailedAt`; director's call 2026-09-03: never automatic).
*Why it matters:* Not every music student has an applied teacher; for the rest the tab is blank. For the ones who do, the tab would show the same three lines My Schedule shows. Showing notes/goals requires a NEW public mirror with its own rule allowlist — a privacy decision the director made the other way, not a nav decision.
*Recommendation:* No Lessons tab for students/parents. If the director wants families to see lesson comments, decide THAT (a per-student private read, which needs identity — see F4), then the place for it is the existing My Schedule page.
*Confidence:* high.

**F3 — Option A as written drops Spanish, text size, print and QR-to-web entry; and the current forms a parent fills are already English-only.**
*Evidence:* The spec contains zero occurrences of Spanish/i18n/locale/text size/print/QR (grep of hub2-spec.md). The live header mounts `LangToggle` and `TextSizeControl` (`PublicLayout.tsx:239-240`), `translations.ts` holds 347 EN/ES keys, and there are ≥8 print surfaces (`PublicProgram`, `SeasonPage`, `StartGuide`, `QrKitView`, `PrintableUpdates`, `SignupsView` packets, `ContractSheet`). Measured gap today: `PublicAbsence.tsx` 0 `t()` calls / 16 English lines; `PublicSignup.tsx` 0 / 12; `PublicCheckin.tsx` 3 / 15; `StartGuide.tsx` 1 / 2. Parent mode copy IS translated (`translations.ts:114-120`).
*Why it matters:* The parent persona arrives from a paper QR to a web URL in a WebView; a native app turns that into an App Store wall. The absence report — the one form a parent fills under stress — is English-only now, and nothing in the spec fixes it.
*Recommendation:* Carry EN/ES, Aa, print and URL entry as non-negotiable acceptance criteria in any v2. Separately (and cheaply, in v1): key `/absence`, `/form/:id`, `/checkin/:id` through `t()` — ~45 strings.
*Confidence:* high (measured).

**F4 — Parent accounts + invite codes buy one real thing (identity across devices) and cost ~200 codes plus a director approval queue.**
*Evidence:* Parent mode exists device-locally: `PublicLookup.tsx:138-147` toggle "I have more than one student. Remember all of them on this device"; chips on `/student/:id` (PublicSchedule.tsx:220-229); per-child buttons on Home (PublicHome.tsx:182-190); absence report prefills from the remembered child (PublicAbsence.tsx:71-78). What a parent CANNOT see today: attendance marks, grades, lesson comments, contacts — all staff-only with no public projection (CLAUDE.md #gradebook, #privacy). Scale: ~142 students, ~10–15 staff (brief). Method 3 ("Claim & Approve") is a verification queue on the director.
*Why it matters:* An account changes nothing a parent can see until the director ALSO decides to publish per-child private data (a new mirror per item). What it does fix is the study's §7 finding: WebView/QR arrivals and a second phone lose device-local identity. That is a real but small problem compared with handing out ~200 six-character codes at the start of a school year and approving the stragglers.
*Recommendation:* Keep no-account parent mode as the default path. If cross-device identity is wanted, the lightest form is the one already in the codebase: a per-person token URL (`feeds/student-<id>.ics` and `staffFeed/<email>/<token>` are exactly this) — "text yourself this link" — not OAuth + Apple sign-in + a code the director types.
*Confidence:* medium (the value side depends on Q1 below).

**F5 — The Lessons module is ~80% shipped; the spec's "auto-load Last Time" and "one-tap Copy Forward" were considered and deliberately made explicit taps.**
*Evidence:* The log is a full page, term rows above the draft row ("N earlier lessons shown above this row", `MyLessonsView.tsx:1803-1806`; `logRowsWithDraft`, CLAUDE.md "don't put it back in a drawer"). `last` = previous non-cancelled row (line 1547); "Same as last lesson" buttons for repertoire AND comments (lines 1891, 1916) with the comment: "Empty by default — NOT carried forward… A blind copy risks a teacher… logging last week's piece as this week's" (1559-1563). Statuses: `Lesson.status: EventStatus` = Scheduled/Completed/Cancelled (`types.ts:1216`); "Rescheduled" was rejected in favour of Cancel + Add lesson (1760-1775). Also shipped: weekly slot recipe → dated lessons, MDCPS no-school skipping, `changeFrom` receipt, numeric grade 0–100, jury repertoire list and three signature lines, Email the family per line with delivery status ("⚠ Not delivered", What's New 9/23), "N lessons still need a grade" cue (line 646).
*Genuinely missing:* per-lesson attachments (no field on `Lesson`); a structured practice-goal field (today it is free text in `gradeNote`, placeholder "what to practise"); a student-facing view of comments (blocked by F2's privacy decision). "Instant push alerts" contradicts the director's standing rule that nothing leaves on save and no staff notification is automatic (CLAUDE.md "The family email is never a side effect of saving"; "/absence: no director-facing email, at any cadence").
*Recommendation:* Add an attachments list to the lesson row (audio/PDF to Storage under the teacher's existing 50 MB cap) and let the emailed line carry the links. Do not add push. Do not add "Rescheduled".
*Confidence:* high.

**F6 — "Music" is a label, not a capability; every music door already exists and the real ask (one book per player) shipped 10/15.**
*Evidence:* `/repertoire`, piece pages with "⭐ My part" as an external PDF link (`PublicPiece.tsx:117-119`), `/documents` (categories Syllabus/Handbook/Form — not parts), PracticeCard on My Schedule, part books on concerts with "My book" on the student's own schedule card (live commit 10/15, What's New "Your whole concert in one PDF"), Request Music Copies `/copies` (9/25). Students do not read parts off a phone; the director's own words were "download all of their parts as one single book".
*Recommendation:* No Music tab. Resources keeps Repertoire; the concert card keeps Part books. If anything, surface "My book" on Home on concert days.
*Confidence:* high.

**F7 — Role-tailored dashboards already exist; the only missing widget is a student one, and it is a JSX reorder.**
*Evidence:* Public Home: announcements first (10/16), today's events, per-child schedule buttons, coming up. Director Today: lessons today, roll receipts ("Roll not taken yet", TodayView.tsx:483), follow-up queue of unexcused absences, announcements, term checklist, coming up. Teacher landing: My students + "N lessons still need a grade" + "M need student initials" (MyLessonsView.tsx:643-646). On `/student/:id`, NowNext (room + time now/next) renders at line 266, below CheckinStrip, SignupAlert, ConcertTally, Subscribe and Planned absence — the study flagged this (§7, student lens).
*Recommendation:* Student: move NowNext + "next due" + today's lesson directly under the name. Parent: nothing beyond that. Teacher: "this week: N lessons, M to log" line at top (data is there). Director: none — Today is the dashboard.
*Confidence:* high.

**F8 — "Chat" as a fifth tab for every role takes the slot a daily destination needs.**
*Evidence:* The four public tabs (Home / Calendar / My Schedule / Concerts, `PublicLayout.tsx:546-561`) are frozen by owner decision and study rule (1) "the public nav is five destinations and never grows". Teacher shell today is two segments — Lesson Log | Forms (`TeacherApp.tsx:48-107`).
*Why it matters:* A parent at 6:55 pm needs Check-in and My Schedule, not an assistant. A search box already exists (SearchOverlay, header).
*Recommendation:* If a conversational assistant ships, it is the search field, not a tab.
*Confidence:* high.

## 3. What the spec gets right

- Five-tab ceiling and "exactly one primary path per feature" — the current public tab bar and `NAV_TOP`/`RESOURCES` already obey this; keep it as a rule.
- Role-tailored home — correct, and shipped on all three sides.
- Lesson attachments and the Last Time / This Lesson framing — the two-pane *idea* matches how the shipped log already reads (rows above, draft below); attachments are the one real gap.
- Parent switching between children with a strict per-child boundary — the right boundary; the shipped version achieves it by publishing nothing per-child that is private.
- Local caching for offline reads — the PWA precache already does this for the shell; the Firestore memory-cache decision (CLAUDE.md "Firestore local cache") must survive any rewrite.

## 4. The better version (one minute to read)

- Families keep the four tabs they know: **Home · Calendar · My Schedule · Concerts**, with Check-in beside them in the menu on concert days. Nothing new becomes a tab.
- A student's own page leads with **right now / next up / next due / today's lesson**, then the buttons.
- Parents stay on **"Remember all of them on this device"** — no sign-up, no code. The one extra: "**Text me my link**" so a second phone or a WhatsApp link opens the same children.
- The three forms a parent fills — **Report an absence, Forms, Check-in — in Spanish** too, this month, in the current app.
- Director keeps **seven verbs on top** (Today, Take Roll, Calendar, Move a Student, Change a Day, Rotations, Who's Out); phone bar = Today · Take Roll · Calendar · Announcements · More.
- Applied teachers keep the **one log page**, gaining **attachments on a lesson row** and a "this week: N lessons, M to log" line. Email stays a press.
- Lesson comments stay **staff-only** unless the director decides otherwise — and then they go on My Schedule, not a new tab.
- **Music** stays where students find it: Repertoire, My part, and **My book** on the concert card.
- Search is the assistant. No Chat tab.
- Spanish, text size, print and a plain URL from a QR poster are **acceptance criteria**, not features.

## 5. Questions only Grant can answer

1. Do you want a parent to see anything you currently keep staff-only — their own child's attendance marks, lesson comments, grades? (If no, accounts buy almost nothing; if yes, each item is a separate publishing decision before any login screen.)
2. Of a typical week, how many times do you open Take Roll vs. anything under Library? (Decides whether the phone bar is Today · Roll · Calendar · Announcements, or something else.)
3. Would you accept a lesson attachment (audio/PDF) travelling to the family inside the emailed lesson line, or should attachments stay teacher-only?
