# Red-team of the synthesis (`docs/hub-2-0-cross-examined-spec.md`)

Target: the synthesis, not the spec. Code checked read-only at the main checkout, 2026-10-19. Ranked; 12 defects.

---

**1. Phase 1 item 8 overrides a recorded owner decision and does not say so.**
*What's wrong:* "`excludeFromPublic` honored by the projection and the feeds (from Phase 0's answer, or regardless — it costs little and the audit asked for it)." (§4, item 8)
*Evidence:* `CLAUDE.md:79`: "No opt-out system — privacy is enforced by what data exists publicly, not per-student flags" — director's decision 2026-08-03, revised 08-13, i.e. AFTER the Aug audit's S2 the security reviewer cites. The synthesis turns a question the owner already answered into a plan item marked "regardless."
*Severity:* must-fix.
*Exact fix:* Move item 8 out of Phase 1 and into §6 as: "7. **In August you decided against a per-student opt-out flag** (privacy by what exists publicly, not by flags). The registrar's answer in Phase 0 may reopen that. Do you want it reopened? If no, item 8 does not exist."

**2. Push is a seventh unauthenticated write, and acceptance criterion 2 cannot be tested.**
*What's wrong:* "Subscriptions ride on the device's saved identity, as parent mode does; no account needed" (item 10) and "reaches nobody else" (§5.2).
*Evidence:* Student doc ids are public (CLAUDE.md, #privacy), so with no account anyone can subscribe to any child's changes — "nobody else" is unfalsifiable. The two reviewers disagree here: platform F5 wants a doc "keyed by the device's saved student"; security F7 wants "FCM tokens at `devices/{uid}`, owner-writable only." The synthesis picked one silently. `src/director/firebase.ts:23-27` and CLAUDE.md:218 count today's unauthenticated writes; this adds one with the same abuse shape as `calendarViews`.
*Severity:* must-fix.
*Exact fix:* Replace the criterion with: "A director's change with a change note reaches every phone that saved that student; a phone that saved nobody gets nothing. Subscribing needs no account, so anyone can subscribe to any public student — acceptable because the schedule is already public — but the subscription list is a new unauthenticated write, so App Check (item 9) ships BEFORE push, not beside it."

**3. The push estimate drops a stated caveat and two constraints in this codebase.**
*What's wrong:* "it is a week of work, not a rewrite" (§2.1); "within a minute, on an iPhone" (§5.2).
*Evidence:* Platform F5 was "medium on iOS push reliability" and noted "reports of subscriptions silently lapsing" — the body text keeps neither (only the appendix). No review promised latency. `functions/src/index.ts` exports six functions, all `https.onRequest`; there is no Firestore-triggered function in the repo, so item 10 adds the first (new deploy/IAM surface — see memory "Functions deploy shipped only lessonsFeed"). The service worker is generated (`vite.config.ts:252`, `generateSW`) and must stay byte-identical per build (CLAUDE.md PWA invariants); the FCM handler therefore goes in via `importScripts` like `sw-cleanup.js` (`vite.config.ts:276`). CSP needs `fcmregistrations.googleapis.com`, not only "the messaging origin."
*Severity:* must-fix.
*Exact fix:* "About a week of code, plus a two-week trial on five staff iPhones before any family sees it — iPhone web push is known to drop subscriptions quietly, and this would be the Hub's first function that fires on a database change rather than on a web request. Delivery time is whatever Apple gives; do not promise a minute."

**4. "Text me my link" is wrong-sized.**
*What's wrong:* "a per-person unguessable URL ... same token pattern as `staffFeed`" (item 7).
*Evidence:* `staffFeed`'s token (`functions/src/staffFeed.ts`, `feedSecrets` rule `firestore.rules:894`) guards STAFF-ONLY lessons read with admin rights. Parent mode holds only public student ids; a link carrying them is no more secret than `/student/<id>` already is. No token, no function. The repo already has `smsLink()` (`src/director/rosterEmail.ts:214`) which opens the phone's own Messages app — no SMS vendor.
*Severity:* should-fix.
*Exact fix:* "7. 'Send this to my other phone': a link that carries the children saved on this device, offered through the phone's share sheet (or an `sms:` link, which the Hub already uses for staff). No secret, no server work — the page is public already. Hours."

**5. App Check "days" is code time, not calendar time — and it is the CSP trap again.**
*What's wrong:* Phase 1 "(days each)" includes "9. App Check enforcement."
*Evidence:* `firebase.ts:33-39`: ship in monitor mode → watch metrics until traffic is verified → credential the feed generator → then enforce. That is weeks of waiting. reCAPTCHA v3 loads Google scripts, so `script-src`/`frame-src`/`connect-src` change — the omission §2.1 itself calls the trap.
*Severity:* should-fix.
*Exact fix:* "9. App Check: a day of setup, then two to three weeks watching before it is switched to enforce, with the security-policy additions for Google's reCAPTCHA in the same commit."

**6. Blind spot all six shared: the address itself.**
*What's wrong:* §1 calls the public door "a web address that a QR poster opens in one tap" and never names the address.
*Evidence:* `config/orgs/nwsa.json:9`: `publicUrlDisplay` is `d5nf9kcskk-byte.github.io/nwsa-music-hub`. A random-looking username on a poster is the most plausible reason anyone wants "a real app in the store," and `docs/security-recommendations.md:173` already lists a custom domain as an open owner decision. No review mentions it. This is also the fairest steelman of the spec: the store confers legitimacy, and the synthesis answers that need nowhere.
*Severity:* should-fix.
*Exact fix:* Add to §3's "three things" and to §6: "**The Hub's address is a GitHub username.** A school-looking domain (about $12 a year and one DNS record) is the cheap answer to 'it doesn't look official' — which may be the real reason a store app was asked for. Do you want one?"

**7. Blind spot: nobody measured whether families use the Hub.**
*What's wrong:* §2.3's zero-tap answers and §3's "parent mode ... works today" assume a family has saved a student.
*Evidence:* The brief's "used daily" is staff usage; the app has no analytics (grep for `getAnalytics|gtag` finds none in `src/`); device-local identity cannot be counted. Every reviewer argued from code, none from use.
*Severity:* should-fix.
*Exact fix:* Phase 0 item 5: "Count what already exists: check-ins per concert against the roster, absence reports and sign-up responses this term. At the next concert door ask one question: 'Did you open the Hub this week?' If most families say no, the first job is adoption, not features."

**8. Internal tension on who confirms a link, and a dropped question.**
*What's wrong:* Item 21 makes the director's Confirm the guard on every link; Appendix cites users-ux F4's cost "~200 codes and an approval queue"; the two are never reconciled, and security Q1 ("will you confirm every link yourself?") is missing from §6.
*Severity:* should-fix.
*Exact fix:* Item 21, add: "Any staff member may confirm — an applied teacher for their own students — and Phase 5 starts with one ensemble, not the school." §6, add: "8. **Will you personally confirm every parent link**, or may teachers confirm their own students'?"

**9. Decisions made for the owner under "Not in the plan."**
*What's wrong:* "Yahoo login" and the native question are closed without the owner's input; users-ux Q3 (should an attachment reach the family?) became "Optionally linked" (item 16) with the question dropped; the platform review's only conditional route to a store icon — a thin wrapper around the SAME web build, published by the institution — is never named.
*Severity:* should-fix.
*Exact fix:* §6 Q1, append: "If the school does want an icon, the one safe shape is a thin shell around the existing web app, published by the school, and even that risks Apple's 'repackaged website' rejection." Add Q9: "Should a lesson attachment travel to the family in the emailed line, or stay teacher-only?" In "Not in the plan," change "Yahoo login" to "Yahoo login for staff (staff sign in with Google today; nothing changes for anyone)."

**10. Fidelity slips in numbers and sources.**
*Evidence:* "`CLAUDE.md` says ... a 1,455-line rules file" (§3) — CLAUDE.md states no line count; 1,455 is the brief's figure. "Four printed surfaces" (§2.1) — users-ux measured "≥8 print surfaces." Check-in page "3 translated strings" — a strict count of `t('…')` calls today is 0 (`PublicCheckin.tsx`), 0 for the others; say "0 to 3." "Google Classroom" (§2.4) appears in no review (legal named ParentSquare and Remind). §1's MDCPS vetting sentence drops legal F1's caveat that the text came from a search snippet of a script-rendered page.
*Severity:* nit.
*Exact fix:* "the brief said 1,455 lines"; "at least eight printed surfaces"; "0–3 translated strings"; drop "Google Classroom"; §1 add "(the district page quoted could not be loaded directly; the wording is from a search excerpt)."

**11. The self-check loss is overstated.**
*What's wrong:* "Most of the ~64 automated self-checks ... would be lost" (§2.1).
*Evidence:* Architecture F7 body: "every pure check under `src/shared` and `scripts/*.mjs` survives IF v2 imports those modules"; the named casualties are the five that grep React files, plus print, QR, feeds.
*Severity:* should-fix.
*Exact fix:* "Of the ~64 checks, the ones that read the web app's screens would keep passing against dead files — the worst kind of failure — and the rest survive only if v2 reuses the same shared code rather than rewriting it."

**12. Undefined terms for a non-developer.**
*Evidence:* "mirror" (§3, undefined — "projection" was); "bearer credential of about 31 bits" (§2.2); "App Check" (§3, §4); "rules emulator" (§5.5); "content-security policy" (item 10); "WebView arrival" (item 7).
*Severity:* should-fix.
*Exact fix:* First uses → "a *mirror*: a second copy of a record holding only the fields chosen for that audience"; "about two billion possible codes — a number a script can try through unattended"; "App Check: proof that a request came from a real browser on the Hub's own site, not a script"; "the rules test harness, run on a laptop with fake data"; "the browser's list of which internet addresses the page may talk to"; "a link opened inside Instagram's or WhatsApp's built-in browser."

---

**What the synthesis gets right and must survive revision.** The spine is correct and well-evidenced: do not rebuild, do not give students accounts, do not put a model between a child and the word "cancelled." Putting district authorization first (§1, Phase 0) is the single most valuable thing in the document and no reviewer but legal saw it. The §3 table is the right shape — "status today / what to build" against the live code — and its judgements on the schedule editor (parser behind the existing review sheet, zero new write paths), undo (`changeFrom`, not a global engine), and grades (a new mirror, never a loosened rule) are faithful to both the reviews and `CLAUDE.md`. The Spanish-forms gap and the "record is behind the code" correction are real finds. The six questions in §6 are genuinely the owner's, and the plan's rule — every item is a collection, a rules clause, a mirror and a self-check — is the project's own discipline restated. Keep all of that; the defects above are about ordering, two overstated estimates, one overridden decision, and the two things nobody looked at: the address on the poster and whether families actually open it.
