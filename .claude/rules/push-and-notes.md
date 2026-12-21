---
paths:
  - "src/shared/pushAlerts.ts"
  - "src/shared/pushClient.ts"
  - "functions/src/pushSend.ts"
  - "public/push-handler.js"
  - "src/shared/changeNoteEs.ts"
  - "functions/src/bannerDrafter.ts"
---

# Phone alerts and Spanish change notes

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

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

