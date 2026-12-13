# Platform & feasibility review — Hub 2.0 spec

Reviewer lens: can this school ship and keep shipping a native Expo app, and what does it buy over the PWA that is live today. Date checked: 2026-10-19.

## 1. Verdict

The spec's platform section rests on a false premise ("Sign in with Apple is mandatory") and a buried cost: it swaps a push-to-live-in-minutes static site that one non-developer maintains through AI sessions for two app stores, a yearly native-toolchain treadmill, and a legal-entity enrollment nobody at NWSA can sign. Every capability it claims only a native app can give — push, PDF, offline, home-screen install — the installed web app already has or can add in a week; the better v2 is the same PWA with web push added and the spec's real product ideas (parent linking, lesson "last time / this time", undo) built on it.

## 2. Findings, ranked by consequence

**F1. Sign in with Apple is not mandatory; the spec manufactures the obligation and then calls it a mandate.**
*Evidence:* Guideline 4.8 (developer.apple.com/app-store/review/guidelines, read today) applies only to apps that use "a third-party or social login service … to set up or authenticate the user's primary account," and is waived when the app "exclusively uses your company's own account setup and sign-in systems" or "is an education, enterprise, or business app that requires the user to sign in with an existing education or enterprise account." The spec itself chooses Google and Yahoo OAuth (§3), which is what triggers 4.8.
*Why it matters:* "Mandatory" is being used to justify a native rebuild. It is a consequence of a login-menu choice, not a platform fact — and 4.8 governs App Store apps, not websites.
*Recommendation:* Strike "mandatory." Keep the current model: staff sign in with Google against the allowlist (`directors/{email}`, `isKnownRole()` in `firestore.rules`); families have no account.
*Confidence:* high.

**F2. The app would have to be published by a legal entity that NWSA is not, or by Grant personally.**
*Evidence:* Apple organization enrollment requires "a legal entity" (no DBAs, trade names or branches), a D-U-N-S number (waived for government bodies) and a person "with legal authority to bind" it (developer.apple.com/support/enrollment). The fee waiver ($99/yr → $0) is for nonprofits, accredited institutions and government entities that are "not an individual, sole proprietor, or single-person business" (developer.apple.com/support/membership-fee-waiver). Google Play organization accounts likewise require a D-U-N-S/verified payments profile (support.google.com/googleplay/android-developer/answer/10841920); a personal account created after Nov 2023 must run a closed test with 12 testers for 14 continuous days before it can publish (answer/14151465).
*Why it matters:* NWSA is a program inside two public institutions. The entity is the School Board of Miami-Dade County or Miami Dade College; getting their counsel to bind the district to Apple's licence for one music program is a months-long ask with an uncertain answer. The alternative is Grant's personal account: a student-data app for minors listed under a private individual's name, with certificates, push keys and the app's existence tied to him. The spec does not mention the question.
*Recommendation:* Treat "who is the publisher" as a gate before any native work. If the answer is "nobody can sign," native is off the table.
*Confidence:* high.

**F3. Release cadence collapses from minutes to days, and the one thing that saved two real incidents disappears.**
*Evidence:* `.github/workflows/deploy.yml` deploys every push to `main` after 80 self-check files (`find … -name '*.selfcheck.*'`) and rebuilds hourly for feeds. CLAUDE.md records the CSP fix landing "three hours before the first concert that needed it." Apple's App Review page states 90% of submissions reviewed within 24 hours; Apple's June 2026 statement reported 90% within 48 hours, average 1.5 days (reported via 9to5Mac, unverified against a primary). EAS Update can hot-patch JavaScript, but anything touching native modules (the spec's push, PDF, SQLite plugins) is a store build + review + users waiting for auto-update.
*Why it matters:* This project's working method is "fix it in a session, it's live before the rehearsal." A roll-call bug found Tuesday morning cannot be fixed by Tuesday's rehearsal through a store.
*Recommendation:* Keep the web deploy as the ONLY deploy path. Any native shell, if ever built, must be a thin loader of the web build so the store binary never changes.
*Confidence:* high.

**F4. The spec names a dead package and commits a non-developer to a yearly native upgrade treadmill.**
*Evidence:* `expo-av` (spec §3) was deprecated in SDK 54 and removed in SDK 55 (expo.dev/blog/upgrading-to-sdk-55); current is SDK 57 (June 30 2026). Expo ships three major SDKs a year (expo.dev/changelog/sdk-57). Apple raises the minimum Xcode/iOS SDK for submissions annually, so an untouched Expo app typically cannot be re-submitted a year later without an SDK upgrade. `react-native-pdf` shows ~326 open issues and a last commit ~7 months old (snyk.io advisor). Apple distribution certificates and provisioning profiles expire yearly and renew through Apple's 2FA on the account holder's device.
*Why it matters:* The owner cannot debug Xcode. Today the stack is nine runtime dependencies (`package.json`) on a static host; a failing self-check is readable text, a failing native upgrade is a Gradle/CocoaPods log. Cloud AI sessions have no Mac and no Apple device for the 2FA prompts.
*Recommendation:* Drop custom config plugins, `expo-av`, `react-native-pdf`, SQLite. None is needed (see F5).
*Confidence:* high.

**F5. Everything the spec says needs native, the installed web app already has or can add.**
*Evidence:* Web Push for Home Screen web apps: iOS 16.4+ (webkit.org, March 2023); Declarative Web Push without a service worker: Safari 18.4+ (webkit.org "Meet Declarative Web Push"); Firebase Cloud Messaging supports Safari web push (firebase.blog/posts/2023/08/fcm-for-safari). Offline + install: `vite.config.ts` VitePWA precache, `public/manifest.json` (`display: standalone`, shortcuts for Take Roll/Today/Calendar), `src/director/components/InstallAppButton.tsx`. PDF: the browser renders PDFs natively and the four printed surfaces use browser print-to-PDF (`SignupsView.tsx:63-65` "No PDF library needed"). Video: `<video>` already plays submissions (`media-src` in the CSP). Local cache: Firestore's own IndexedDB persistence for staff (`firestoreCache.ts`).
*Why it matters:* Push is the one real gap — the live app has zero push code (`grep pushManager|getMessaging src` is empty) and `docs/POWER-AUTOMATE-RELAY.md` says a static site "can't push notifications," which is no longer true. That is a week of work on the PWA, not a rewrite. Honest limits: on iPhone the app must be on the Home Screen first, and reports of subscriptions silently lapsing exist (OneSignal docs).
*Recommendation:* Add web push to v1: FCM JS SDK (or raw VAPID from a Cloud Function), a `pushSubscriptions` doc keyed by the device's saved student/staff identity, `connect-src` for `fcm.googleapis.com` added in the same commit (the CSP trap in CLAUDE.md), and a self-check. Make "Add to Home Screen" the first step of the student start guide, since it is the gate for iPhone push.
*Confidence:* high on capability; medium on iOS push reliability.

**F6. The native rebuild loses the things that make this school's app work and that no doc proposes giving up.**
*Evidence:* QR vanity slugs on printed posters (`config/orgs/nwsa.json:63` — `/so /cam /cco …`) open the schedule in one tap with no install. The public door has no accounts by design (brief; `usePublicRoster.ts`). ICS feeds are static files (`src/public/feedUrl.ts`) rebuilt hourly by `deploy.yml`. Four printed surfaces. EN/ES and the "Aa" zoom control. Nothing in `docs/` or CLAUDE.md states a store presence as a goal (grep for "app store|play store|native app" returns nothing).
*Why it matters:* A QR code on a poster that leads to an App Store page, an install, a consent gate and an account is the opposite of "as easy as the student flow." The spec's §4A.3 blocking consent screen before any content also collides with 5.1.1(v): "If your app doesn't include significant account-based features, let people use it without a login."
*Recommendation:* Keep the no-account public door as the product. Accounts only where a write needs a real identity (staff; possibly parents, see Q2).
*Confidence:* high.

**F7. White-label (ASYO) becomes N developer accounts, N listings and N review queues.**
*Evidence:* Guideline 4.2.6: template apps "will be rejected unless they are submitted directly by the provider of the app's content"; 4.3(a): "Don't create multiple Bundle IDs of the same app." Today an org is a JSON file in `config/orgs/` and a Pages repo (`deploy-demo.yml`).
*Why it matters:* The ASYO demo exists to show the Hub generalises. Natively, each org needs its own publisher entity, own $99 (or waiver), own certificates, own review — or one combined "picker" app, which defeats the branding.
*Recommendation:* Keep orgs as config + Pages deployments.
*Confidence:* high.

**F8. Android is small here but not zero, and the PWA already covers it for free.**
*Evidence:* Piper Sandler spring/fall 2025: 88%/87% of US teens own an iPhone; parents skew more Android. Dual-platform native means Play's testing gate (F2), a second review flow and Android-specific bugs.
*Why it matters:* ~12% of students and more parents would otherwise be second-class; today they get the same app from the same URL.
*Recommendation:* No action; the PWA is the Android plan.
*Confidence:* medium (national teen figures, not Miami).

Costs for the record: Apple $99/yr unless an eligible entity enrolls; Google $25 once; EAS Free = 15 iOS + 15 Android builds/month, low-priority queue; Starter $19/mo; Production $199/mo (expo.dev/pricing, read today). Current stack: $0 hosting.

## 3. What the spec gets right

- Push notifications are a real gap; a push for a same-day change is the highest-value item on the list.
- Parent–student linking by code and "copy forward" in lessons are good, platform-neutral product ideas.
- Account deletion and a consent record matter wherever accounts exist (staff already do).
- Undo with an audit trail: `Lesson.changeFrom` and `pendingActions` already do half of this; finishing it is right.

## 4. The better version (platform lens)

- Stay a web app on GitHub Pages. It is already installable, offline, on both phone platforms, and fixable before the next rehearsal.
- Add push to the app you have: a Cloud Function sends, the installed app receives. On iPhone this needs "Add to Home Screen" first — make that step one of the start guide and the QR kit.
- Nobody creates an account to see a schedule. Push subscriptions ride on the device's saved student, like parent mode does today.
- Staff keep Google sign-in against the allowlist. No Sign in with Apple, no Yahoo, no email+password to support.
- Do not enroll in Apple's or Google's developer programs. There is no stated need and no clean publisher.
- Drop the native plugins: PDF, video and printing already work in the browser; Firestore already caches.
- Keep every org as a JSON file and a Pages site, the way ASYO works now.
- If a store icon is ever demanded by the school, the only safe shape is a thin wrapper (Capacitor) around the SAME web build, published by the institution — and even that risks rejection under 4.2 as "a repackaged website." Decide it then, not now.
- Spend the saved effort on the spec's product ideas: parent linking, "last time / this lesson," day-level undo.

## 5. Questions only Grant can answer

1. Has anyone — the school, MDC, a parent — actually asked for an App Store app, or is the icon the goal? (If nobody asked, F2–F7 end the discussion.)
2. Who at NWSA/MDCPS/MDC could legally sign Apple's and Google's agreements for the school, and would they? (Decides whether native is even possible without your personal account.)
3. For a same-day cancellation, is a push to the installed app the notification you want, or is email + calendar alert already enough? (Decides whether push is week one or never.)
