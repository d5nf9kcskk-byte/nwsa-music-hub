# Review — AI / chat-first lens (Hub 2.0 spec §1.2, §1.3, §2, §6)

Reviewer date: 2026-10-19. Evidence is from the live v1 source at the paths cited.

## 1. Verdict

"Chat-first" fails the spec's own 3-second rule: for every question a family actually asks, the current app answers in zero or one tap from a saved-student page, and typing a sentence plus an LLM round trip can never beat that. The director's natural-language schedule editor is ~85% already shipped (Change a Day's enumerated plans, conflict guards, review sheet, snapshot-once undo); the part that is new — an LLM parsing "Move Thursday's Symphony block" — should be a **parser behind the existing confirm sheet**, not an interface, and the one place an LLM would genuinely earn its cost is **drafting the family-facing change note in English and Spanish**, which v1 cannot do today.

## 2. Findings, ranked by consequence

### F1. Chat is slower than the existing path for every top family question — high confidence

*Claim.* No question in the parent/student top-10 is faster typed than tapped.

*Evidence.* Tap counts read from the public screens (0 = visible on landing with a saved student):

| Question | Where v1 answers it | Taps |
|---|---|---|
| Is rehearsal cancelled today? | Home alert banner, filtered to this device's saved students (`PublicHome.tsx:68,150-160`; `GlobalAlerts.tsx`) | 0 |
| Where is my kid right now / at 3pm? | Home → "Maya's schedule" → pinned Now/Next card with room (`PublicHome.tsx:184-189`, `NowNext.tsx`) | 1 |
| What do I bring Thursday? | Same page, Practice This Week card (`PracticeCard.tsx`) | 1 |
| What's my lesson time? | Same page, `LessonTimes` (`PublicSchedule.tsx:312,347`) | 1 |
| When is the concert? | Home → Concerts, or upcoming list on Home (`PublicHome.tsx:203,310`) | 0–1 |
| Is there a form I have to fill out? | `SignupAlert` at top of Home and student page | 0 |
| How do I check in tonight? | `CheckinStrip` pinned above everything (`PublicSchedule.tsx:250`) | 1 |
| Which room / how do I get there? | Event card → Get Directions (`PublicEvent.tsx`) | 2 |
| Who else is in Symphony / what's the seating? | QR poster → `/so` vanity slug (`config/orgs/nwsa.json:63-71`) → ensemble page | 1 |
| Something else — find anything | Existing Find Anything overlay, local fuzzy search, no network (`SearchOverlay.tsx`) | 1 + typing |

The chat path is: tap bubble (1) → type ~30 characters (8–12 s on a phone) → LLM round trip (1–3 s) → read prose → possibly answer a clarifying question (double it). "Which Maya?" is already solved once, permanently, by the "Is this you?" confirm card (`PublicLookup.tsx:195-215`), not re-asked per query.

*Why it matters here.* Families are on phones, often in a car at 3:05. The student page was designed as the one answer to all ten questions at once; a chat turns ten zero-tap answers into ten typed questions.

*Recommendation.* Drop the Chat tab and bubble from the family side. Keep the saved-student page as the primary interface; if a search is wanted, the existing overlay already indexes events, repertoire, announcements, ensembles and assignments locally.

### F2. An LLM between the record and the kid is a safety regression — high confidence

*Claim.* Cancellation status must never pass through prose synthesis.

*Evidence.* Today "cancelled" is a deterministic read of `status === 'Cancelled'` and `changeNote` (`PublicHome.tsx:68`); the banner text is the director's own `changeNote` string, rendered raw (`PublicHome.tsx:158`). Spec §1.3 routes answers through "response synthesis" — a paraphrase step. A `changeNote` of "Changed — now 3:30" sitting beside a cancelled sibling block is exactly the input that produces a confident wrong "yes, cancelled."

*Why it matters.* A kid told rehearsal is cancelled goes home; a kid told it is on waits at school. Both failure modes strand a minor. There is no acceptable error rate.

*Recommendation.* If any assistant exists, schedule answers are **rendered cards from the record** (`PubEventCard`/`EventChip`), never generated sentences. The LLM may choose which card to show; it may not describe it.

### F3. "Chat history per user in Firestore" is a new record about minors with no projection — high confidence

*Claim.* It contradicts the privacy model in CLAUDE.md ("privacy is enforced by what data exists publicly").

*Evidence.* Every public-side collection is either a pinned-allowlist projection or one of six shape-checked unauthenticated writes (CLAUDE.md §Student privacy; `firestore.rules` `lessonsPublic` allowlist at ~871). A chat log holds free text parents write about their children ("my ex is not allowed to pick her up") — staff-readable, LLM-readable, no retention rule. `concertCheckins` is called "the most sensitive collection on the student side" for carrying a photo; a transcript is worse.

*Recommendation.* No stored chat history. If a conversational surface survives for staff, keep the thread in session memory only.

### F4. A "local full-text index" on staff phones is a second copy of staff-only data — high confidence

*Claim.* It re-opens the problem sign-out purging was built to close, and it must re-implement the query/rule agreement a second time.

*Evidence.* Sign-out runs `terminate` → `clearIndexedDbPersistence` precisely because "staff caches hold grades, contacts, attendance, and notes (audit S7)" (CLAUDE.md §Roles). Rules match per document, so a Teacher reads lessons only via `where('teacherEmail', ...)` (`firestore.rules:834-849`; `useLessons.ts`). An index "scoped according to role permissions" (§2) is a third place — after the query and the rule — that must encode who may see what, in SQLite, on a device. Sending the retrieved lesson notes and contacts to a third-party LLM API is also a vendor-data-agreement question §4A does not answer ("never used to train" is not "never sent").

*Recommendation.* Index only the public projections (what `SearchOverlay` already does). Staff-only text (lesson notes, contacts, grades) never enters an index or an LLM prompt.

### F5. The NL schedule editor is mostly shipped; the new part should be a parser, not the interface — high confidence

*Claim.* Line by line, §6 vs. what landed Aug 29 2026:

| Spec §6 | v1 today |
|---|---|
| Parse "Move Thursday's Symphony block" | **Gap** — but Quick Add already does NL → structured draft client-side with chrono-node, no LLM, behind the real form (`quickAdd.ts:5-15`, mounted in `ScheduleView.tsx`) |
| Deterministic conflict detection | Shipped: `collision`, `lessonWindow`, `strandedOverride`, `rollTaken`, `gradedLesson` guards (`changePlan.ts:120-135`); student double-booking via `findLessonConflicts` over `resolveRoster` (`lessonConflicts.ts`) |
| Diff preview card, 1-tap confirm | Shipped: `PlanReviewSheet` renders the "after" board from `applyPlan()` (`ScheduleSwapView.tsx:959`, `changePlan.ts:330+`) |
| Atomic writes | Shipped: `writes[]` replayed through the director's own hooks |
| 24-hour undo via `auditLog` | Shipped differently and better: snapshot-once `changeFrom` + `revertPlan` + campus-scoped "Back to normal", including the day's lessons (`changePlan.ts:16-80, 280-300`; `useLessons.ts:168-195`) |

What NL adds over the day board: resolving "Thursday" and "Symphony". The board already enumerates every valid swap/combine/cancel for the day as one-tap chips (`ScheduleSwapView.tsx:143-200`) — at NWSA there are two rehearsal periods, so that list is short.

*Why it matters.* `pendingActions` is explicit that a request carries no authority and "nothing privileged applies one" (`pendingActions.ts:14-20`). An NL editor executing through a Cloud Function with the Admin SDK is the back door that file names. The LLM's output must be a `DayAction` (`changePlan.ts:95`) fed to `planDayChange` → review sheet → the director's browser, so `firestore.rules` still judges the real write.

*Recommendation.* Build "type a sentence" as a third entry into the existing pipeline: text → (chrono + local matcher first; LLM only when they fail) → `DayAction` → `PlanReviewSheet`. Zero new write paths, zero new undo.

### F6. Global 24-hour undo is the wrong undo — high confidence

*Claim.* Per-write inverses stored with the write (`changeFrom`) are smaller, already exist, and are correct; a global undo must reverse writes other people built on top of.

*Evidence.* `changePlan.ts` surfaces exactly those dependents as guards — roll taken against an absorbed block, a pull-out on a deleted event, a graded lesson — because it is per-write and knows them. `activityLog` is append-only `action`/`detail` strings, owner-read only (`firestore.rules:1423-1436`); it records that something happened, not how to reverse it, and is the right shape for an audit trail, wrong for undo.

*Recommendation.* No `auditLog`-backed undo. Extend `changeFrom` to any write that still lacks a receipt (an EventForm field edit; a `rosterOverride` is its own receipt — undo is delete). Keep `activityLog` as the audit.

### F7. "Room availability" needs no room model — medium confidence

*Evidence.* `CalendarEvent.location` is a free string (`types.ts:283`); `CampusLocation.room` keys the directions directory on that same string (`types.ts:1075-1080`); ensembles carry `defaultLocation` (`types.ts:84`). A same-room guard is: same date, overlapping times, equal normalized `location` — one more `PlanGuard` next to `collision`. Known ceiling: two spellings of one room miss; the directory is the normalizer.

*Recommendation.* Add `{ kind: 'roomClash' }` to `planDayChange`. Do not invent a rooms collection.

### F8. Token cost is small; key custody and an unauthenticated endpoint are the real cost — medium confidence

*Evidence.* No LLM is called anywhere in v1 (grep over `src/`, `functions/src/`, `scripts/`). Families have no accounts, so a chat for them is an unauthenticated Cloud Function holding a vendor key, needing App Check, rate limits and abuse handling the repo has never had. Scale: 500 users × ~2 queries per school day × 180 days ≈ 180k calls/yr — low hundreds to low thousands of dollars depending on model (not priced here). The dollar figure is not the objection; the operational surface is.

## 3. What the spec gets right

- "Exactly one primary path per feature" and max-5 destinations — v1's own bar.
- A diff preview with one-tap confirm before any schedule write — correct, and already the shipped shape.
- Deterministic conflict detection, not LLM judgement — correct.
- Undo for schedule changes must exist — it does; keep the principle.
- Structured drafting as an LLM job (§1.3 "structured drafting") — that is the one good use.

## 4. The better version (my lens)

1. **No chat for families.** The saved-student page already answers the top ten questions in zero or one tap; keep improving that page.
2. **Keep Find Anything as the search.** It is local, free, offline, and reads only public data.
3. **Director "type what changed" box on Change a Day**, beside the chips: chrono + the Quick Add matcher first, an LLM only when those cannot read the sentence. Output is a `DayAction`; the review sheet and the director's own browser do the rest.
4. **LLM drafts the family banner in EN and ES.** Today the banner is the director's English `changeNote` rendered raw, while Spanish families read Spanish chrome around an English alert. Draft both, director edits, director posts.
5. **LLM as a second-opinion parser for absence emails**, keeping `apply-absence-email.mjs`'s contract: exactly one name and one date or it goes to the human queue, same `plannedAbsences` shape.
6. **LLM turns a pasted district/MDC calendar into the import JSON** the existing importer reviews — a drafter, never a writer.
7. **One room-clash guard** in `planDayChange`, string-matched on `location`.
8. **Undo stays `changeFrom`.** Extend receipts to the few writes without one; `activityLog` remains the audit.
9. **Nothing staff-only ever reaches an index or a prompt.** Lesson notes, contacts, grades, attendance stay where the rules put them.
10. **If a staff assistant is ever built, it answers with cards, not sentences** — and remembers nothing after the tab closes.

## 5. Questions only Grant can answer

1. Have families asked questions the student page did not answer? (Parent messages, emails this term.) If not, there is no assistant to build.
2. Would you post a Spanish banner you cannot read yourself, or must a person check it first? Decides whether the EN/ES drafter needs a reviewer step.
3. Is sending lesson-log text or contact details to an outside AI vendor acceptable under the school's data agreements? If not, any assistant is confined to public data — which the existing search already covers.
