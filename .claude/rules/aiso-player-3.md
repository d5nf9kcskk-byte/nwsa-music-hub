---
paths:
  - "src/director/member/**"
  - "src/reader/**"
  - "src/shared/memberView.ts"
  - "src/shared/library.ts"
  - "src/shared/libraryAudio.ts"
  - "src/shared/readerLimits.ts"
  - "src/shared/playerLinks.ts"
  - "src/shared/CalendarSync.tsx"
  - "src/shared/sectionLead.ts"
  - "functions/src/member*.ts"
  - "functions/src/passwordSetup*.ts"
  - "functions/src/personnelIndex.ts"
  - "functions/src/reader*.ts"
  - "functions/src/partReplace.ts"
  - "functions/src/partAdd.ts"
  - "functions/src/sectionPrint.ts"
  - "functions/src/officeCalls.ts"
  - "scripts/gate-rules.mjs"
  - "firestore.aiso.rules"
  - "storage.aiso.rules"
  - "scripts/ingest-bottega-set.mjs"
  - "scripts/newzik-sync.mjs"
  - "config/orgs/*.json"
---

# AISO player page, reader and sign-in (3 of 3)

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## Players sign in by invitation (Nov 2026, #member-sign-in, personnel orgs) (part 3)

- **The standalone reader is one more org build** (#reader-standalone, Dec
  2026; plan `docs/fair-copy/standalone-app-plan.md`, record
  `docs/fair-copy/reader-standalone.md`). `config/orgs/reader.json` sets
  `features.standalone` (needs `personnel` and a reader that is not off). The
  bundle reads it ONLY as the bare define `__ORG_STANDALONE__` (mirrored in
  the shim), in a ternary at each use: through a variable it may not fold, and
  an orchestra's bundle would change. In that build `main.tsx` hands every
  address to `src/reader/ReaderApp.tsx`, a shell around the Hub's own
  `member/Library.tsx` and `PartReader.tsx`. Never copy reader code into
  `src/reader/`, and never make it a second app. A new top-level `lazy()` in
  `main.tsx` must fold on `__ORG_STANDALONE__` (the bundler keeps an unused
  one, and the whole Hub would ship in the reader). The router's test is the
  bare flag alone, never `__ORG_STANDALONE__ && X`, which keeps every public
  page in the reader; and `vite.config.ts` marks `src/public` as free of side
  effects for that build only, or the pages' top-level lines stay. Every file of the
  reader's in `public/` is `reader-*` and listed in `reader.json` `assets`, so
  other builds prune it. No sending and nothing shared in that build (Turn
  together hidden, no shared-layer listener). Its own limits live in
  `src/shared/readerLimits.ts`, never in `library.ts`, which an orchestra's
  function bundles (esbuild keeps an unused constant). No word of the built
  reader says "Hub" (the csp check fails one). Sign-in is the reader's own
  (`src/reader/ReaderSignIn.tsx`: Google, or an email link; never AuthGate or
  MemberSignIn): only a proven address has a library, its owner is the
  account id, and a change of account deletes what the device kept
  (`readerAccount.ts`, pinned by its self-check). Its project's rules are its
  own files (`firestore.reader.rules`, `storage.reader.rules`,
  `firebase.reader.json`, which deploys only to `$READER_PROJECT`): every
  permission starts with `me(owner)` (that account, a proven address) or is
  false; proven by `scripts/reader-rules.emulator-check.mjs` in rules-checks,
  pinned as text by `src/reader/readerRules.selfcheck.ts`. Its functions
  are its own entry, `functions/src/readerIndex.ts` (`build-org.mjs` picks it
  for `features.standalone`): `memberLibrary` with the reader's limits
  (`readerLibrary.ts`) and two blocking functions that refuse every sign-in
  but Google and an email link (`readerAuth.ts`: email links need
  Email/Password on, which would let anyone pre-make a password account for
  someone's address). Never add an orchestra's function to that entry, and
  never deploy it but with `firebase.reader.json`. Its account panel
  (`AccountPanel.tsx`) exports everything as ZIPs read from the account
  (`readerExport.ts`, pure `exportPlan.ts` and `zip.ts`) and deletes the
  account through the function (`readerDelete.ts`: only within ten minutes of
  a sign-in, records first, the sign-in last). Its privacy page
  (`/privacy`, words in `readerPrivacy.ts`) is a draft until Grant sets
  `PRIVACY_APPROVED`; a change to what the reader keeps changes those words
  in the same pull request. It is published only by
  `.github/workflows/deploy-reader.yml` (`gh workflow run deploy-reader.yml
  --ref main`), to Firebase Hosting in its own project, after
  `scripts/reader-ready.mjs` finds Grant's steps done. Its
  address, support email and Firebase project are placeholders until Grant
  provisions them. Pinned in `src/reader/readerBuild.selfcheck.ts` and, on the
  built site, `scripts/csp.selfcheck.mjs` (the `reader-build` job in
  `pr-checks.yml`). Preview: `reader-fixtures` in `.claude/launch.json`.
- **The player page has a menu, panels with an edge, and frost** (Grant,
  2026-12-04: "really drab... a menu that shows up on the left... some
  frostiness... a little definition so that not all of the sections blur
  together"). `member/member.css` owns it: a rail from 1024px, a strip pinned
  under the header below that, lit by scroll position, no `#hash` (Back stays
  Back). The strip is four places and More (#short-menu, Jan 2027): `MENU_MAIN`
  in MemberApp names the four, More is a `Pick` listing every other section and
  is lit for them; the rail lists them all. A new section goes in `sections` and
  so lands in More by itself. What does not fit takes a second line: nothing
  slides and no word is cut. Messages is in it while the page loads too, so the
  second line never comes under the thumb. `stripHeight` keeps the strip's height
  in `--m-strip`, which every section's `scroll-margin-top` uses. Over a quarter
  of the screen (an iPhone's own very large text) it is not pinned: it scrolls away.
  Every `<section>` in `.dir-member-main` is a panel by STRUCTURE, so a
  new card needs no class; never style one inline, which is how they lost
  their edges to the glass. `--dir-border` is the app's one line (on AISO the
  gold rule), the same as the office's (#clear-lines), and panels take
  `--glass-hero-fx` (AISO's panelBlur is 0). The Next rehearsal is a panel
  like the rest (#next-rehearsal). The Musician view hides `#root`
  instead of laying an opaque sheet over it, which hid the colour field.
  Text boxes on the player page and the player sign-in are 16px or larger
  (an iPhone zooms the page on a smaller one); the staff `.dir-input` is
  shared with the school and stays 15px there; AISO's phones make it 16px
  (#phone-office). Pinned in `playerPage.selfcheck.ts`.
  The menu strip keeps its height with its entries hidden (`aria-busy`) until
  memberHome answers or fails (`menuReady` in MemberApp). Never gate it on a
  Firestore listener: one that never answers would hide the menu. memberHome
  with no endpoint or no account reports an error rather than waiting. The
  Next rehearsal links to `/event/<id>` through the router ("Details",
  #next-details). The player page offers no calendar download: a blob
  download does not come back in a Home Screen app on iPhone (WebKit 290847);
  the calendar syncs instead (#member-calendar, below).
  Pinned in `playerPage.selfcheck.ts`.
- **No concert-night card** (Grant, 2026-12-19, #next-rehearsal): the stage
  card of 2026-12-11 is gone with the Next call card, and so are
  `readyFacts()`, `stageTimes()` and its Spotlight pairs. AISO's field is org
  config (`hub2.field`, light and dark), painted by `personnelLook.css` on one
  layer. The parts reader melts with the page (`.dir-part-reader` in
  `OVERLAY`); keep its box a class, since a melted copy's inline style is
  replaced by its position.
- **Functions per org**: the school builds `functions/src/index.ts` with
  `npm run build`, exactly as before. A personnel org builds
  `functions/src/personnelIndex.ts` with `node functions/build-org.mjs <org>`
  (its config swapped in for nwsa.json) and deploys with
  `firebase deploy --config firebase.aiso.json`. NEVER deploy a personnel org
  with firebase.json: its predeploy builds the school's bundle. For AISO the
  *Deploy AISO functions* workflow (`deploy-functions-aiso.yml`, run by hand
  from `main`) does exactly that, after the self-checks. Every personnel
  HTTPS function is `runWith({ maxInstances: 20 })` (`capped` in
  `personnelIndex.ts`), except the sheet doorbell at 50
  (`DOORBELL_INSTANCES`); pinned in `passwordSetup.selfcheck.ts`. A new one
  uses `capped.onRequest`. `memberPart` checks the object's metadata size
  before downloading: no size or 0 is refused as unchecked (422), over 9 MB
  as too large (413). The personnel functions bundle never reads
  `SHEETS_API_BASE` or `SHEETS_TEST_TOKEN`: `build-org.mjs` defines them as
  undefined and fails if they remain.
- Client: gated on `__ORG_PERSONNEL__` and loaded lazily (`MemberSignIn`,
  `member/MemberApp`), so the school's dist is byte-identical. Fixtures:
  `?role=member` shows the second flute's home.
- Proof: `scripts/member-sign-in.emulator-proof.mjs` (real rules, the real
  invitation and password steps), in rules-checks.yml. personnel-rules,
  member-sign-in and messages-rules also run on
  `firebase.emulators.aiso.json` there, and the sheet-tabs proof is wired in.
- **The public menu has a Sign out row on personnel builds** (#331):
  `/director?signout` in `STAFF_LOGINS`, answered by `PersonnelEntry.tsx`
  (asks `signOutQuestion`, then AuthGate's sign-out), for players and staff.
  Its pages are plain lines, no Resources fold, and `/concerts` is "Concerts"
  everywhere on a personnel build (#short-menu).
  A personnel build's calendar import reads a `.ics` file only and its CSP
  names no `corsproxy.io`; the school keeps both (`csp.selfcheck.mjs` pins
  both ways). One ensemble, no ensemble filter on the public calendar,
  Schedule and Documents, and no chip, tag or section that only says its name. Pinned in `adult-shell.selfcheck.mjs`.
- **Calendar opens on List on personnel builds** (Grant, 2026-12-19: "the
  default view on Calendar should be List View, not Month View"): the public
  calendar and the office's Schedule, unless a link names a date (that opens
  the day). The school keeps Month. Pinned in `adult-shell.selfcheck.mjs`.
- **Ready to invite** (Dec 2026, the pre-invitation review; findings are kept
  off this public repo on purpose). Rules that must not regress:
  - A staff invitation link lasts 14 days; a link a player asks for, one hour.
    Every setup mail names the office, writes out the Hub's address, replies
    to `contactEmail`, and keeps the one-time token in the URL fragment.
  - **An invitation opens `/first-sign-in.html`** (#first-sign-in; Grant,
    2027-01-01: "Having it say 'director' is confusing"). `setupLink(..., invite)`
    in `src/shared/passwordSetupLink.ts`; a link a player asks for still opens
    `/director`. The page is a copy of `index.html` on the same door
    (`main.tsx`), and `PersonnelEntry` moves on to `/director` once signed in.
    Keep the `.html`: the service worker leaves such an address to the network,
    so a phone with an older copy of the Hub still opens the link. Never rename
    it. Deploy the site BEFORE the functions. Pinned in
    `passwordSetup.selfcheck.ts`.
  - Completing setup answers 400 ONLY for a spent, expired or weak attempt; a
    server fault answers "try again". `MemberSignIn` clears the code from the
    address on 400 only, then offers "Email me a new link".
  - `invite()` (`useMemberEntries.ts`) reads fresh, never from the screen's
    snapshot: it creates the new entry only after a read that succeeded, sends,
    and only AFTER the send succeeds deletes every other member entry for the
    same `personnelId` (a corrected address must not leave the old one signed
    in; a refused or failed send leaves the old sign-in working, and Invite
    again reuses the new entry). It refuses a staff address
    and another player's address, refuses until the inviter's own Google
    sign-in is tied, and a FIRST invitation waits until the player's contract
    is Sent (a Draft player would open an empty page).
  - `firestore.rules` `directorEditAllowed()`: an update never turns a staff
    entry into a member entry. Only the Owner's delete + create can, on purpose.
  - AISO only: a roster row that has ever had a sign-in is marked
    (`memberRows/<personnelId>`, `functions/src/memberRows.ts`), and then only
    the Owner adds another member entry for it (`scripts/gate-rules.mjs` 9c;
    Grant, 2026-12-14: "Owner only"). The password step marks it in its
    transaction; a Google sign-in is marked on the first member-function call
    (`signedInMember` in `personnelIndex.ts`), never in `bindGoogle`, which is
    the school's own. A row's FIRST mark deletes its other unused member
    entries (`markRow`). Marks are never deleted, not even with the roster
    row (a roster id can be made again). `scripts/aiso-mark-member-rows.mjs`
    marks old rows and deletes nothing.
  - The personnel manifest's `start_url` is `/director` (`id` and `scope` stay
    `/`), so the Home Screen icon opens the player's own page. Personnel
    `connect-src` carries `https://www.google.com/recaptcha/` (App Check);
    the school's policy does not.
  - The player page keeps cancelled and changed calls on screen
    (`member/playerPage.ts`, pinned by its self-check); parts, the part book
    and Requests still offer live calls only.
  - **Players see "Updated", never what a call was** (#player-no-history;
    Grant, 2026-12-20: the old place, "was Johns Creek...", confused
    musicians). A changed call (`isChanged()` in `member/playerPage.ts`: a
    note, or a different day, time or room against `changeFrom`) is tagged
    "Updated" and shows only how it stands now: no change note, no old day,
    time or room. A cancelled call still says Cancelled, with its note. The
    same on the public pages players read, through `__ORG_PERSONNEL__`
    ternaries that fold back to the school's words: `PubEventCard` (Updated
    tag, no note, no `changeLog` tooltip), `PublicEvent` (an Updated banner,
    not "Schedule change:"), `PublicHome` alerts, `GlobalAlerts` ("Updated
    today"), `EnsembleAlerts` and the Google Calendar notes
    (`calendarText.ts`). Staff screens keep the history. Pinned in
    `playerPage.selfcheck.ts`. Phone alerts and .ics notes too (Grant,
    2026-12-20: "make the calendar feeds and phone alerts say Updated
    too"): `buildPushPayload` (`pushAlerts.ts`) and `icsDescription`
    (`ics.ts`) read `typeof __ORG_PERSONNEL__ !== 'undefined' &&
    __ORG_PERSONNEL__`, true in AISO's functions bundle (`build-org.mjs`)
    and site, absent in the school's functions and the feed script, so the
    school's alerts and NWSA ICS text are unchanged. An updated call's alert
    reads "Today: Updated" and its .ics note "⚠ Updated"; a cancel keeps its
    note. AISO publishes no feed files (#members-gate); its calendar is
    #member-calendar, below. Pinned at the end of
    `pushAlerts.selfcheck.ts`, which loads fresh copies with the define on.
  - **A contract lists the calls it covers** (#contract-calls).
    `contractCalls()` in `personnel/concertRoster.ts` is `calledIds()` given
    the events, sorted by time, and `callLine()` in `member/playerPage.ts` is
    the one line per call. `ContractPrintSheet` prints the `calls` it is
    handed under the term, never inside the agreement. On the player page
    `pageContractCalls()` is the list: from today on it is the page's own
    `calledIds` over `events` (the `memberPart` window; `leadsUpTo` picks a
    rehearsal's previous concert from whatever list it is given, so the two
    must be one list), and the year back (`yearEvents`) only before today,
    with a note when the contract began before it. Never load more history
    for it.
  - **Office posts lead the player page** (#office-posts, #announcements-first;
    Grant, 2026-12-19: "An announcement needs everyone's attention
    immediately. It goes at the top, in the section called Announcements.").
    The first section of the page and the first menu entry, `m-news`, an h2
    headed "Announcements" in no group, above the welcome and the Next
    rehearsal; absent (no box, no menu entry) when nothing is live. Posts are
    `homeAnnouncementOrder(visibleAnnouncements())` over `playerEnsembleIds()`
    (roster row, live contracts, calls): urgent, then pinned; two, then "Show
    N more". An urgent post keeps its Urgent mark and has the warning stripe
    and tint (`.dir-member-post-urgent`); To do lists no post. The staff
    Player view is the same page. `announcements` is a world read; never add
    a member rule for it. Pinned in `playerPage.selfcheck.ts`.
  - **No time off from the call** (Grant, 2026-12-19, #app-issue). A call
    shows only "Excused" when memberHome's `excused` (event ids of the
    player's OWN Excused `serviceAttendance` marks and nothing else) names
    it. There is no "Ask for time off" button, no `ask` prop, and no
    `timeOffOn()` / `TIME_OFF_WORDS`. Widen `excused` only with the
    allowlist pinned in `memberView.selfcheck.ts`.
  - **Every call has the one day sheet on personnel builds** (Jan 2027):
    `ConcertDaySheet` under "When & where" on the event's page (call time,
    start to end, dress, place), for a rehearsal or a photo as for a concert.
    The card under it keeps the pieces and only what the sheet does not say
    (`personnelLook.css`, "Event page").
  - **A rehearsal has its own call time and dress on personnel builds**
    (#rehearsal-call): a ternary on the concert's day-sheet block in
    `EventForm.tsx`, so the school's form folds back to the concert block
    alone.
  - **The player header at 200% zoom**: below 280px Sign out is its icon
    alone (its `aria-label` is "Sign out"), the logo hides, and the name
    wraps. **"Sign out" is one line at every width and text size**
    (#signout-one-line): the name wraps between words beside Aa and Sign out,
    which drop to their own row only when a word would break (the brand is
    `width: min-content`, so the h1 must stay `overflow-wrap: break-word`,
    never `anywhere`). On a phone the menu strip is 92%
    `--dir-bg` under the look, so nothing shows through it. Sign out's pill
    rules start `.dir-app.dir-member > .dir-header` so they outrank the
    staff header's 44px squares in `uiUpdates.css` (0,4,0); at 0,3,0 the
    words spilled out of a 44px circle (Dec 19). A new header rule there
    must not outrank them. Pinned in `playerPage.selfcheck.ts`.
  - **A player prints their own contract** (agreement section 12, Dec 2026).
    Sent, Signed and Countersigned only (`canPrintContract` in
    `member/playerPage.ts`). It is the staff `ContractPrintSheet` through
    `printViaPopup`, drawn from the `memberHome` projection, which is never
    widened for it: the sheet reads a line as signed from `signedAt` /
    `countersignedAt`, since the projection has no `signature`, `acceptedBy`
    or `countersignedBy`. The signer's name prints first name first
    (`displayName`). Pinned by `contractSheet.selfcheck.tsx` and
    `playerPage.selfcheck.ts`.
  - **Who to phone on the day** is `ORG.dayOfPhone` (AISO: Cuong Tran, the
    number in section 4 of the agreement), a tap-to-call line in the Next
    rehearsal. Org config, so it is public in the site code; an org without
    it shows nothing.
  - **Sign out asks first** (`signOutQuestion` in `member/playerPage.ts`); the
    player page deletes no parts itself, AuthGate's auth listener does when the
    session ends, so Cancel keeps them. A refused part shows `memberPart`'s own
    words (`PartRefused`, 4xx only); a 5xx still opens the kept copy; "check
    your internet" is only for no answer. The status pills have their own AA
    pairs in `member/member.css`, measured by `playerPage.selfcheck.ts`.
  - **An invitation is marked `invite: true`, and a link a player asks for
    never retires one**; setting a password retires every link.
  - **One mail count, 300 a day** (Dec 2026). The sending account sends 300 a
    day in all, so every `mail` doc the personnel functions write first takes
    a place on `memberMailCaps/<UTC day>.count`, and each kind stops at its
    line (`MAIL_LINE` in `memberMail.ts`): invitations 300; the office's
    alerts and "a password was just set" 200 (`INVITE_RESERVE` 100);
    broadcasts, nudges and asked-for links 175 (`OFFICE_RESERVE` 25).
    Asked-for links also keep `ASKED_DAILY_LIMIT` (50) on
    `memberMailCaps/<day>_asked`. `takeMail()` in `passwordSetupStore.ts`
    reads both docs with ONE `getAll` in one transaction. An invitation takes
    its place before anything is retired, so a refused one ('full', 429)
    leaves the last link working. The Write screen's `DAILY_MAIL_CAP` is
    `MAIL_LINE.broadcast`. Pinned in `memberMail.selfcheck.ts`,
    `passwordSetup.selfcheck.ts` (which also fails if any email is sent
    without its place) and `officeCore.selfcheck.ts`. `memberMailCaps`,
    `officeAlerts` and `contractMail` carry `expireAt` and are in `TTL_GROUPS`
    (`scripts/aiso-console-settings.mjs`, item 10) with `mail`,
    `memberMailQueue` and `to`; a new dated server-only collection joins that
    list in the same change. (Dec 11: the AISO key was refused, 403, when
    creating the `officeAlerts` and `contractMail` policies; they need the
    Datastore index admin role or a hand step in the console.) When asking is used up the office gets one email
    that day (`alertOffice`), with no address in it. Every request answer
    leaves after `REQUEST_FLOOR_MS` (2.5 s, a budget of `REQUEST_WORST_OPS`
    round trips; one store transaction reads once): a new round trip on that
    path means raising `REQUEST_WORST_OPS`, or the self-check fails.
  - **What the Hub keeps about you** (#player-privacy):
    `src/public/PlayerPrivacy.tsx` at `/privacy` (`PRIVACY_PATH`, a published
    address), served by `MembersGate` before any sign-in check, so the
    school's `main.tsx` and bundle never see it. Linked from `MemberSignIn`
    and the invitation (`privacyLink()`). Every sentence must stay true of
    `types.ts`, the rules and `scripts/aiso-after-concert.mjs`, and Grant
    approves its words: a change to what the Hub keeps, who sees it or the
    cleanup changes this page in the same PR. The invitation and the
    asked-for link carry `PHONES_LINE` (iOS 16.4+, current Chrome on Android).
  - **A bookmark is enough** (#phone-setup; Grant, 2026-12-18, after a player
    could not find "the square to tap"). The player's phone steps
    (`member/InstallCoach.tsx`) and the invitation (`installLine()` in
    `functions/src/passwordSetup.ts`) say no install is needed and lead with a
    bookmark, and that most news is in the Hub and not in email (#email-opt-in); the Home Screen icon comes
    after, as optional, and says truthfully what it adds (on an iPhone, alerts
    that buzz). An iPhone menu is named by its look and place: three lines at
    the left end of the address box, three dots at its right end, or the
    Share square on older iPhones. Never "tap Share" alone. On the page the
    bookmark's steps are open and the Home Screen's are folded. Pinned in
    `playerPage.selfcheck.ts` and `passwordSetup.selfcheck.ts`.
  - **Players unsure of the technology** (#tech-averse; Grant, 2026-12-19:
    "some will outright reject it"). The measure: a 75-year-old who has never
    installed an app gets from the invitation to their first part alone.
    Text size is the player's own choice (`member/textSizeStore.ts`, Normal /
    Larger / Largest, per device): Aa in the page's header, the first row of
    Help, and the sign-in screen. It sets `data-m-size` on `<html>`, and
    `memberScale.css` multiplies `--m-rem` by `--m-zoom`, so the phone's own
    Larger Text still counts too; with bigger words the header's Aa and Sign
    out take their own row rather than break the name. "Show me around"
    (`member/PlayerTour.tsx`): a greeting on a device's first visit, then a
    tour that sits at the foot of the screen (sticky, never fixed: the glass
    traps fixed) and outlines each section in turn; Help brings it back. Its
    words are `member/helpWords.ts`, each step pointing at something the page
    draws; Help (`member/PlayerHelp.tsx`, `m-help`, the menu's last row) also
    holds the phone steps once hidden, a person to write to, the day-of phone
    and paper ("Tell the office. They can print..."). Choosing a password
    shows what is typed (one box, and no made-up phone password), and the new
    password stays in the sign-in box, hidden again, so step 2 is one tap.
    The invitation (`INVITE_STEPS`, `PAPER_REPLY` in
    `functions/src/passwordSetup.ts`) reads as three numbered steps before
    the link, offers paper and a person by reply, and draws the one-time link
    as a large button. The office keeps the paper promise from each player's
    card (`personnel/PaperCopy.tsx`): Print their calls (one large-type page,
    `paperCalls()` in `personnel/paperCalls.ts`, which is `playersCalled`
    given the events, cancelled calls left off), how to print their music
    and contract, and a Call link on their phone. Pinned in
    `playerHelp.selfcheck.ts`, `playerPage.selfcheck.ts` and
    `passwordSetup.selfcheck.ts`.
  - **A player's sign-in receipt is written by the member functions**
    (`signedInMember()` in `personnelIndex.ts`, `memberLoginReceipt()` in
    `memberToken.ts`), one per `auth_time`, never by the browser; the
    `loginEvents` create rule has no member clause.
  - **The Personnel level is shown only what the rules let it do** (Dec 2026;
    the personnel manager is an Admin). `runsTheOffice()` in `scopedRoles.ts`
    (Owner or Admin, the rules' `isStaff()`) gates the sheet link, player
    invitations and sign-ins, and the listeners for both; the Admins screen
    names what Personnel cannot do. Widen a rule to Personnel and show the
    control again in the same change. Pinned in `directorRoles.selfcheck.ts`.
    Personnel and Librarian assign parts (`assignsParts()`, #office-assign).
- **An archived player is out at once** (#roster-ended, Dec 2026).
  `playerEnded()` in `functions/src/memberToken.ts` is the one test (no roster
  row, or `status: 'Inactive'`). memberHome, memberPart and
  memberContractAccept refuse 403 with `PLAYER_ENDED` and `code: ROSTER_ENDED`
  (`src/shared/memberView.ts`). The player page clears its saved parts on
  that code only, never on a 403 alone: the one place the page deletes parts
  itself (Sign out still never does). On AISO, gate-rules substitution 7 adds
  `playerActive()` to `signedIn()` and `rosterActive()` to Storage's
  `isMember()`; `verifiedSelf()` stays without it, so the player reads their
  own entry. The player alert sender drops ended players too. Pinned in
  `memberToken.selfcheck.ts`, `playerPage.selfcheck.ts` and
  `members-gate.emulator-check.mjs` (in rules-checks).
- **A player who ties Google loses the password until they set it again.**
  The tie's fresh account replaces the password account, and the entry says
  `passwordSet: false`. "Email me a new link" restores it: `completeSetup`
  puts the password AND the entry's `googleSub` on one fresh account, so the
  player has both. Do not give players a tie that keeps the old account.
  Pinned in section 9 of `google-binding.emulator-proof.mjs`.
- **The player page's sizes follow the phone** (Dec 2026). The player page's
  and the player sign-in's font sizes are `--m-*` steps on `--m-rem`
  (`member/memberScale.css`, imported by MemberApp and MemberSignIn); no fixed
  px font size on either. Pinned in `playerPage.selfcheck.ts`.
- **`/director` on a personnel build goes through `PersonnelEntry.tsx`**: a
  device with a player's mark (`hub.memberUid`) opens MemberApp under
  AuthGate without the staff app. So does an invitation's address
  (#first-sign-in), which draws the sign-in form with no office file at all:
  the door carries the staff app's four style sheets for it. Its `isPlayer`
  must match `pickShell` (pinned); MemberApp imports `hub2Staff.css` itself
  for that reason.
- A personnel org is English only (`getLang`), its program page has no cover
  and no Print button (they print their own program), and its typed
  signatures use the self-hosted Dancing Script (personnel builds only,
  pinned by `csp.selfcheck.mjs`). AISO screen words: player, call, chair,
  Office (the staff side); the Musician view is the Player view.

## My profile (Jan 2, 2027, #my-profile)

Grant: "all personnel needs to be able to change their basic information,
meaning email, phone number, mailing address, and payment preferences just
that in their own profile".

- **Those and nothing else**, in `m-profile` on the player page
  (`member/MemberProfile.tsx`). The save is `memberHome` with `{ details }`,
  through `detailsPatch()` in `functions/src/memberDetails.ts`; no rule lets a
  member write `personnelContacts`. The staff Player view shows it, no button.
- **The email is where the office writes, never the sign-in address.** The
  form says so. A new sign-in address is still the office's Invite.
- **A kept `payHandle` must pass the test in `firestore.rules`**, or the office
  can never save that record again: change the two together.
- **The ways to be paid are the org's `payMethods`** (AISO: check only, Grant,
  2026-12-11: "For now, just say check"). Adding one there adds it here.
- No email goes out for a change (#email-opt-in). The history and the sheet
  hear of it as they do of an office edit.

Pinned in `memberDetails.selfcheck.ts`, `memberView.selfcheck.ts`,
`playerPage.selfcheck.ts` and the member-sign-in emulator proof.

## The calendar in a person's own calendar app (Dec 31, 2026, #member-calendar)

Grant: "They need to be able to sync it to their own calendar... We don't
want downloads. We don't want single one-off things that they can add to their
calendar, because if there's a change, they won't see it."

- **One way out of the Hub: a live calendar by a private link.** The function
  `memberCalendar` (`functions/src/memberFeed.ts`) serves
  `/<id>/<token>/calls.ics` (a player's own calls) and `/all.ics` (every
  event). Never a feed file on the site (#members-gate), never an `.ics`
  download, never "Add to my calendar" for one event on a personnel build.
- **The token is the access.** `calendarLinks/<hash of the address>` holds it
  and no rule matches it: do not add one. Every request asks again for the
  token, the `directors` entry and the roster row, so a reset link, a removed
  person and an archived player get nothing at once, and every refusal is the
  same 404. A failed read is 503, never 404: calendar apps drop a calendar
  that answers "not found". Never log a link.
- **A player chooses, staff do not.** A player picks Only my calls or Every
  AISO event (a player with no contract yet has no calls, and an empty
  calendar reads as broken); staff always get everything. Calls are
  `playersCalled()` over the page's own window, so the calendar and the
  player page agree.
- **One button, one sheet**: `src/shared/CalendarSync.tsx` (the button) and
  `member/CalendarSyncSheet.tsx` (loaded on the tap). On the Calendar, an
  event's page, the player page (never in Player view) and the office's
  Schedule. A new place uses the same button. In the sheet the device is one
  list ("Steps for"), and the link is written out only when the browser would
  not copy it.
- What each entry says is `icsDescription` in `src/shared/ics.ts`, shared with
  the school (`calendars.md`); the program comes from `programOf()` here.
- The season is kept ten minutes in a warm instance; who is asking and their
  contracts never are.
- The privacy page and `aiso-after-concert.mjs` name the link: a change to
  what it holds changes both.

Pinned in `memberFeed.selfcheck.ts`, `playerPage.selfcheck.ts`,
`pushAlerts.selfcheck.ts` and `aiso-after-concert.mjs --selfcheck`.
