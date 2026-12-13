# Architecture & data review — Hub 2.0 spec

Reviewer lens: collections, rules, caching, org layer, deploy/verification. Repo read-only at commit 4c9ab7b (2026-10-19).

## 1. Verdict

The spec's "migrate 1:1" list names 7 of the 55 Firestore collections the rules file actually governs, and the ones it omits are the ones the school uses every day (roll, contacts, sign-ups, grades, the staff allowlist). Rebuilding as a native app with accounts for everyone would retire the public door — static ICS feeds, QR posters, printed programs — that the current architecture exists to keep open; the goals that survive review (optional accounts, parent linking, lesson attachments, undo) are all additions to v1, each a collection plus a rules clause plus a self-check, none a rebuild.

## 2. Findings, ranked by consequence

**F1. The "1:1 migration" covers 7 of 55 collections; what is left out is the daily app.**
*Evidence:* `firestore.rules` has 56 `match /` blocks (1,510 lines; `grep -c "match /"`), 55 governed paths plus the deny-all catch-all. The spec (§0) names `ensembles, students, events, announcements, repertoire, rosterOverrides, lessons`. Omitted, with what each powers: `attendance` (Take Roll, L962); `contacts` (every family email/text, L924); `directors` (the staff allowlist AND per-teacher `lessonSlots`/`lessonLogSheets`/`examRubric`, L1377); the three `*Public` projections (the only thing the public site and `scripts/generate-feeds.mjs` read — and read BY the rules themselves, `quizSubmitterAllowed()` L180); `pendingActions` (approvals, L448); `feedSecrets` (three Cloud Function calendars, L894); five `signup*` collections (sign-ups, master-class performers, weekly-lesson generation); `assignments/Results/Keys/Submissions` (exams, tests, video); `gradeMarks` (gradebook); `seatingCharts` (printed program); `calendarViews` (every custom feed a student subscribed to); `plannedAbsences`, `parentMessages`, `schoolDayTardies`, `concertExcusals`, `concertCheckins`, `staffNotices`, `progressNotes`, `juries`, `documents`, `locations`, five personnel/contract collections, six mail queues, two logs.
*Why it matters:* move the seven and not `attendance` or `contacts` and roll cannot be taken and no family can be emailed. A "JSON Schema migration map" written from the spec's list is wrong on day one.
*Recommendation:* drop the migration entirely. There is nothing to migrate if v2 is additions to the same project (`nwsa-hub`, `.firebaserc`). If a map is wanted, generate it from `firestore.rules` match blocks + `src/director/types.ts` (84 exported types), not from memory.
*Confidence:* high.

**F2. Accounts-for-everyone replaces "privacy by what exists publicly" with "privacy by per-user rules" — and closes the public door the school depends on.**
*Evidence:* `publicMirror.ts` is the contract: `PUBLIC_STUDENT_KEYS` (7 fields), `publicOverrideFields()` strips `reason`, `PUBLIC_LESSON_KEYS` (8 fields) with a compile-time `Exactly<>` check against `src/shared/publicLesson.ts`. `generate-feeds.mjs` runs unauthenticated by default and the CLAUDE.md feeds rule says a credential "does NOT widen what any PUBLIC feed may read". Three calendar Cloud Functions are token-guarded because "a calendar app cannot sign in" (`functions/src/index.ts:50-60`). `config/orgs/nwsa.json` carries `vanitySlugs` (QR posters) and `calendarBundles` whose slugs are "a frozen subscription contract".
*Why it matters:* a subscribed calendar (Apple/Google Calendar pulling an `.ics` URL hourly) cannot present a login; a QR code on a poster cannot either; the printed program is built from `seatingCharts` + `studentsPublic`. Gate reads behind accounts and every subscribed calendar goes blank, every poster dead-ends at a sign-in, and a parent who never made an account sees nothing. Per-user rules also cost: each private read becomes a `get()` inside rules (a billed read per check) plus a matching client query — the "query and rule must agree" invariant, already load-bearing for `lessons` (L834-845), multiplied across every collection.
*Honest assessment:* per-user rules are BETTER for exactly two things the projection model cannot do — a student seeing their own grade, a parent seeing their own contact record. They are WORSE for everything already public: they add a failure mode (auth) to data with no privacy risk by construction. The hybrid dominates: keep the public door; add optional accounts only for identity-bound reads, each a NEW mirror with its own key allowlist (CLAUDE.md #gradebook: "never a loosened read rule").
*Recommendation:* no public screen, feed, or printed surface ever requires sign-in. Accounts are an overlay (see §4).
*Confidence:* high.

**F3. First-login auto-binding by email is an account-takeover vector and has no data to bind to.**
*Evidence:* `Student` (`types.ts:150-200`) has no email field. Emails live only in `StudentContact` (`types.ts:210`, staff-only: `contacts` L924 readable by `isStaff() || teacherAssignedTo()`), including `guardians[].email`. Every rules helper requires `request.auth.token.email_verified == true` (L100-115) — the comment names exactly this threat: "a forged federated account presenting an unverified claim to an email that happens to be on the allowlist." Firebase Email+Password (spec §3) does NOT set `email_verified` without a separate verification step; Apple Sign-In can hand back a private relay address that matches nothing on file.
*Why it matters:* auto-binding needs an email→student lookup the client can perform, i.e. a world-readable index of family emails — exactly what `contacts` exists to hide. A shared family Gmail (one address, two siblings) binds to the wrong child. An attacker registering `mom@gmail.com` on an unverified provider gets a minor's schedule and, in the spec's model, their grades.
*Recommendation:* flip the order. Primary: the director issues the link (invite code, or approves a claim). Email match is a HINT shown to the director ("matches Maria's guardian on file"), never the binding. Email+Password only with enforced verification.
*Confidence:* high.

**F4. New roles must not enter `directors/{email}`; a parallel link collection keeps the closed set closed.**
*Evidence:* `isKnownRole()` (L201) is the closed set — five roles today (`owner/director/teacher/classroom/assistant`; CLAUDE.md still says four, `classroom` was added). `hasRole()` reads `roles[]` on the directors doc and performs a `get()` per call. The directors doc is also the home of per-staff data (`lessonSlots`, `lessonLogSheets`, `examRubric`) with a `hasOnly([...])` self-update list at L1388.
*Why it matters:* `student`/`parent` roles there put ~300 family docs in the staff allowlist, make every `isKnownRole()` check consider them, and sit next to the "no role = director" default (L192-199). Every clause names its role; two more roles touch dozens of clauses.
*Recommendation:* ZERO new roles. One new collection `accountLinks/{uid}` = `{ studentIds: string[], kind: 'student'|'guardian', linkedBy, at }`, written by staff (or by a Cloud Function redeeming an invite), readable by its owner. One new helper `linkedTo(studentId)` = `request.auth.uid` doc contains it. Only the NEW per-student mirrors reference that helper; nothing existing changes.
*Confidence:* high.

**F5. SQLite caching in Expo is a second cache and a second b815.**
*Evidence:* `firestoreCache.ts` — one failed IndexedDB request latches the Firestore SDK for the page's life; the fix was "a database the page never opens cannot fail": public devices get `memoryLocalCache()`, staff keep persistence, one reload max. Pinned by `firestoreCache.selfcheck.ts` (self-checks step L67).
*Why it matters:* the Firestore SDK already owns a local cache with listener invalidation. A hand-written SQLite mirror beside it is two sources of truth, a sync layer nobody has written, and exactly the class of storage-under-the-SDK failure that produced the orphaned video submissions. Nothing a student does needs offline data.
*Recommendation:* delete the SQLite requirement. If native ever ships, use the SDK's own persistence with the same policy (staff on, public off).
*Confidence:* high.

**F6. "auditLog + 24h undo" mostly exists; what is missing is small.**
*Evidence:* `CalendarEvent.changeFrom` (`types.ts:373`) is a snapshot taken before the FIRST change, held across edits, cleared on revert, including absorbed blocks re-created under the same doc ids (ICS UIDs are frozen). `Lesson.changeFrom` (`types.ts:1224`) does the same for day-level cancels. `activityLog` (L1423) is append-only, Owner-read, but carries `action`/`detail` strings, not payloads. `pendingActions.dataJson` already shows a director a decoded write before it runs.
*Why it matters:* the schedule — the one place the spec names — is already undoable with no time limit; a generic undo engine is new work.
*Recommendation:* only if undo beyond the schedule is wanted: a `changes/{id}` doc `{collection, docId, before, after, byEmail, at}` written in the SAME batch as staff writes (the hooks already batch mirrors), staff-read; undo writes `before` back through the same hook from the director's own browser (#approvals: nothing privileged applies a payload). "24 hours" is a screen filter, not a rule.
*Confidence:* med (on whether anyone needs it).

**F7. A native rebuild silently drops most of the verification net and the deploy cadence.**
*Evidence:* `.github/actions/self-checks/action.yml` runs 64 steps on every deploy AND every PR; `deploy.yml` adds the CSP check (post-build, L66), feed generation (L69) and a "feeds produced events" assert (L81); `deploy-functions.yml` runs function self-checks before any credential is written. 36 workflows total; `functions/src/index.ts` exports 12 functions and imports `config/orgs/nwsa.json` directly (L17).
*What survives:* every pure check under `src/shared` and `scripts/*.mjs` — IF v2 imports those modules rather than rewriting them. Rules and functions deploys survive.
*Silently lost:* `one-nav.selfcheck.mjs` (greps `PublicLayout.tsx`/`DirectorApp.tsx` — passes forever against dead files), `backdropClose`, `grade-video`, `contractSheet`, `richText`; all four printed surfaces (`printViaPopup` is browser print-to-PDF); QR vanity slugs; and the hourly feed rebuild, which IS `deploy.yml`. Cadence too: v1 ships several times a day; a native binary waits on App Store review.
*Recommendation:* any "v2" keeps `deploy.yml` and the web app running; the feeds live in `dist/feeds`.
*Confidence:* high.

**F8. White-label does not survive a single native bundle.**
*Evidence:* `VITE_ORG` is a build-time define (`vite.config.ts:19`), injected as `__ORG_CONFIG__`; `nwsa.json` holds `basePath`, `ics` (frozen PRODID/UIDs), `vanitySlugs`, `features`, `terms`, `grading`. The functions bundle is NWSA-hardcoded already.
*Why it matters:* one native bundle ID = one store listing = one org. ASYO means a second binary and listing under its own Apple account; runtime switching puts both orgs' Firebase configs in one binary.
*Recommendation:* if native ever happens, ASYO stays web-only.
*Confidence:* med-high.

## 3. What the spec gets right

- Optional identity IS missing for two real needs: a student seeing their own grades/rubric, and a parent seeing/updating the contact record. Nothing in v1 can do either.
- Parent linking via director-issued invite code (its Method 1) is the correct primary — the spec just also lists two unsafe methods beside it.
- Push notifications: v1 has no way to tell a family "today changed" except a banner they must open. Worth doing.
- Lesson attachments (audio from the lesson) fit the existing `Lesson` doc + Storage pattern cleanly.
- "Diff preview, 1-tap confirm, undo" is right — and already how Change a Day and the approvals queue behave.

## 4. The better version (incremental, priority order)

1. **Nothing public changes.** The student site, feeds, posters and printed pages stay exactly as they are; no sign-in is ever required to see them.
2. **Optional "Sign in" on the student site** (Google + Apple; Email+Password only with forced verification). Signing in does nothing until a director links the account. New collection `accountLinks/{uid}`; rule: owner reads own doc, staff write. New helper `linkedTo(studentId)`.
3. **Linking:** director generates a code on the student's page (`inviteCodes/{code}`: staff write, one use, expiry). Redeemed by a small Cloud Function (like `concertCheckin`: server stamps the time, no client write path) that writes the link. Claim-and-approve rides the existing `pendingActions` queue as a fifth gated kind (`GATED_COLLECTIONS` + `pendingCapabilityFor()` + `ApprovalsView` change together, as CLAUDE.md requires).
4. **Each private thing a linked person may see is a NEW mirror with a pinned key list** — `studentGradesPrivate/{studentId}` (from `assignmentResults`/`gradeMarks`), `contactsOwn/{studentId}` (from `contacts`, guardian-editable fields only) — written in the same batch as the source, read if `linkedTo(studentId)`, each with its own self-check. Never a loosened rule on `students`, `contacts`, `lessons` or `assignmentResults`.
5. **Push** via a `pushTokens/{uid}` doc + one Cloud Function listening on `events` changes that already set `changeNote`; a web push subscription works in the PWA today, so no native app is needed for this.
6. **Lesson attachments:** `Lesson.attachments[]` (name, Storage path, size) + a `storage.rules` path `lessonAttachments/{lessonId}/{file}` anchored on the lesson existing and `teacherEmail` matching — same shape as `absenceExcusePhotos` (L195). Staff/teacher-only; not in `PUBLIC_LESSON_KEYS`, so publishing nothing.
7. **Undo beyond the schedule:** only if asked — the `changes/{id}` batch-written receipt from F6.
8. **No new roles, no SQLite, no migration map, no second client.** Every item above is a collection, a rule clause, a mirror, and a self-check in `.github/actions/self-checks/action.yml`.
9. **Consent/COPPA:** effectively no under-13s (brief). A Terms-accepted stamp on `accountLinks` at link time is enough; `userConsents` with IP and device fingerprint is more PII than the Hub holds today for anyone.
10. **Verification stays as is:** rules auto-deploy, 64 self-checks on PR and deploy, feeds asserted non-empty, functions self-checked before credentials.

## 5. Questions only Grant can answer

1. Do you want STUDENTS to see their own exam grades and rubric in the Hub (yes = mirror #4 is the first thing to build), or is the grade email enough?
2. Should a PARENT be able to edit their own contact record (phone/email) — or only see it? Edit changes the rules shape of `contactsOwn`.
3. Is push ("Thursday's Symphony moved to 3:30") worth asking families to sign in for, given today's device-local parent mode needs no account?
