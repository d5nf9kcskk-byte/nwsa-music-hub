# The reader as a standalone app: iPad, iPhone, browser and Mac

Written 2026-12-18 on Fable 5.2, for Grant. This is a plan. No code changes with it.

Read for it: `origin/main` at `9152143c`; `~/Documents/Claude/reader-plan.md` and
`reader-competitive.md`; `docs/fair-copy/*`; `docs/reader-*.md`; the reader code in
`src/director/member/`; and Apple, WebKit, Capacitor, Tauri, Firebase and Google
pages opened on 18 December 2026 (listed at the end, cited as [A1], [W2] and so
on). `docs/reader-newzik-parity.md` had not landed on `origin/main` or any pushed
branch when this was written, so it is not reflected here.

## The short version

- **Today** the reader lives inside the AISO Hub. It already runs on an iPad, an
  iPhone, a Mac and any browser, because the Hub is an installable web app. It is
  not standalone: it carries AISO's name, needs an AISO sign-in, and keeps your
  own music inside one orchestra's database.
- **The goal** is one reader with its own name and icon that works with no
  orchestra at all, holds your own library and marks, keeps them in step across
  your devices, and can also open an orchestra's parts when you belong to one.
- **The recommended way** is one codebase in several wrappers. The reader stays in
  this repository. It gains a second way of being built (a reader-only build with
  its own web address and its own database), and that same build is wrapped in a
  small real app for iPad and iPhone. On a Mac you use the web address, and the
  iPad app also runs on your Mac because it has an Apple chip.
- **Not recommended:** rewriting the reader as a native Apple app in Swift. It
  would be the best possible Pencil feel, and it would also be a second codebase
  that has to be kept in step with the Hub forever by an owner who is not a
  developer.
- **The one thing that could change this** is the Apple Pencil test on your own
  iPad, which the first plan called for and which has still not been run. It is
  step one below.
- **Cost:** the Apple Developer Program at 99 US dollars a year [A2], and a few
  dollars a month at most for the reader's own database. Nothing else has to be
  bought.

## 1. Why this was not in the first plan

You asked for an app on your iPad, your iPhone and in the browser, with Mac as a
bonus. The first plan did not deliver that, and it should have said so. Plainly:

1. **It counted "installs to the Home Screen" as "is an app".** `reader-plan.md`
   line 11 decided the reader would live inside the Hub's installable web app and
   wrote that this made "phone, iPad and web" one codebase. That is true of the
   code. It is not what you asked for. A reader that only exists as a screen
   inside the AISO Hub is not a reader you can use on its own.
2. **It parked the real app behind a test that was never run.** Line 109 held a
   native wrapper back "only if the Phase 1 Pencil test fails or App Store
   presence is needed to sell". The Pencil test was step 1j. It has not been done
   (`docs/reader-longtail.md` still lists it as not done), so the wrapper stayed
   parked by default and nobody came back to it.
3. **Mac was never mentioned.** Not in the plan, not in the research.
4. **Nothing planned a reader outside the Hub.** The personal library that was
   built (Phase 3, `docs/reader-library.md`) is "for members": its owner is an
   AISO roster row or an AISO office account. A person with no orchestra cannot
   have one.
5. **A conclusion about the market was applied to you.** The competitor research
   asked whether the reader could "stand alone against forScore for a solo
   player" and answered no. That is a fair answer about selling to strangers. It
   was then used as a reason not to plan a standalone reader at all, including
   for your own use, which the same research names as a goal ("Grant can replace
   his own Newzik use").
6. **A locked rule was read too widely.** `docs/fair-copy/NON-GOALS.md` says no
   "second React app beside this repo", and `VISION.md` says "do not stand up a
   parallel app". Those rules are about not starting a second codebase. They were
   read as "no app other than the Hub", which they do not say. Section 7 below
   deals with them.

None of that was your instruction. It was a planning mistake, and this document
is the missing piece.

## 2. What "standalone" means here

**Standalone means all five of these:**

1. **Its own name, icon and address.** Not "AISO Hub". Working name in this plan:
   Fair Copy Reader.
2. **No orchestra needed.** A person can open it, bring in their own PDFs (files
   of sheet music), read them, mark them, build setlists and print or save marked
   copies, with no roster, no invitation and no Hub account.
3. **Your own devices stay in step.** A mark made on the iPad is on the iPhone,
   the Mac and the browser. This needs a personal account, which belongs to the
   reader and to no orchestra.
4. **It works with no signal.** Music you have opened or downloaded stays on the
   device.
5. **It still plugs into a Hub.** If you belong to an orchestra that runs the Hub
   (AISO today), you add that orchestra inside the reader and its parts, concert
   books and shared layers appear beside your own music. The orchestra's music
   stays under the orchestra's rules the whole time (section 6).

**Standalone does not mean:**

- A product to beat forScore for strangers. The research finding stands: for a
  solo player with no orchestra the reader has no edge today. This plan gets you
  your own reader and gives AISO players a real app. A public launch is the last
  step and is optional.
- A second codebase. See section 7.
- Anything for the school. The NWSA build has no reader and no accounts for
  students, and nothing here changes that. Its build stays byte-identical.

**A picture to hold on to: one reader, several shelves.** A shelf is a place
music comes from.

| Shelf | Whose it is | Where it lives | Who decides what you may open |
|---|---|---|---|
| My music | Yours | The reader's own database | You |
| An orchestra (AISO) | The orchestra's | That orchestra's Hub database | The Hub, call by call, exactly as today |

The reader screen (the page, the pen, the tools) is the same for both. Only the
shelf differs.

## 3. What is tied to the Hub today, and what has to come apart

Good news first: the reader screen itself was built with a clean edge. It is
handed the PDF and told whose marks to show. It does not know or care where they
came from. The ties are in the parts around it.

| Piece | Where | Tied to the Hub? | What has to change |
|---|---|---|---|
| The reader screen: page drawing, pen, eraser, stamps, text, half-page turns, concert mode, tools, marked copies | `PartReader.tsx`, `markings.ts`, `markedPdf.ts`, `practice.ts`, `ReaderTools.tsx` | No | Nothing. Reused as it is |
| Copies kept on the device | `partStore.ts` (it imports nothing) | No | Nothing on the web. In the app wrapper the same five operations sit on the app's own file storage (section 4) |
| Saving and syncing marks | `markStore.ts` | Yes. It writes to "the" database of the build, and a build has exactly one | It is told which shelf it is writing to |
| My library, setlists, scan, recordings | `Library.tsx`, `libraryStore.ts`, `Setlists.tsx`, `audioStore.ts`, the `memberLibrary` server function | Yes. The owner is a roster row or `staff:<account>`, the server checks a Hub sign-in, and the limits are 25 MB a file and 500 MB a person | A personal owner, a sibling server function with the same three steps (begin, upload, commit), and its own limits |
| Which parts are yours | `MemberApp.tsx`, the `memberHome` and `memberPart` server functions | Yes, on purpose. The Hub works out your parts from your contracts and calls, and the server checks again before handing over a file | Stays in the Hub. The reader asks the Hub. One small new answer is added: "list my parts" (section 5, Phase 3) |
| Shared layers and Turn together | `layers.ts`, `ReaderTurns.tsx`, Hub rules | Yes, on purpose. They depend on who was handed a part | Stay in the Hub's database. The reader shows them only on an orchestra shelf |
| Sign-in | `AuthGate.tsx` (office: Google), `MemberSignIn.tsx` (players: email and password by invitation) | Yes | Unchanged for the Hub. The reader gets its own personal sign-in. Inside an app wrapper Google's pop-up sign-in is refused by Google [C11] and its native sign-in is used instead [C12] |
| Which web addresses the Hub's servers answer | Every Hub function answers only pages loaded from the Hub's own address (`ALLOWED_ORIGIN` in `functions/src/`); the file store has the same kind of list (`config/storage-cors.json`) | Yes | Each Hub adds the reader's addresses to both lists (Phase 3). The player's sign-in remains the lock; the list is a second fence |
| Build switches | `features.reader`, `__ORG_READER__`, `__ORG_PERSONNEL__`: the reader is compiled only into an orchestra's player page | Yes | A reader-only build, as one more org config (section 7) |
| Name, colours, words | AISO's look; "Hub", "player", "call" | Yes | The reader's own name, icon and colours from its own config |

So the work is mostly at the edges: who you are, which database, and which
server. The hard part that was already built (ink, layers, books, offline
copies, the rules that protect players) is kept.

One more thing follows from this. Because every build uses the same reader
screen, each marking feature the other session is adding right now (the
Newzik-parity work) arrives in the standalone reader with no extra work.

## 4. The ways to build it, compared

Four ways to put the reader on an iPad and iPhone, then the ways to reach a Mac.

- **Installed web app.** What exists today. A website added to the Home Screen,
  which then opens full screen like an app. Since iOS 26 every site added to the
  Home Screen opens this way by default [W6].
- **App wrapper.** A small real app whose only job is to show our web pages
  inside itself, with a bridge so those pages can use things only real apps get.
  The tool for this is Capacitor: free, open source, made by the Ionic company.
  Inside the app is a "web view", the part of iOS that draws web pages. It is the
  same engine Safari uses. Capacitor 9 is current (9.2.0, 11 December 2026) and
  needs Xcode 27, Apple's app-building program [C1]. This Mac has Xcode 27.2.
- **App wrapper plus a native ink layer.** The same wrapper, with one piece
  written in Swift (Apple's programming language): a clear sheet over the page
  that catches the Pencil the way Apple's own apps do, and hands each finished
  stroke to the reader's existing mark store.
- **Native Swift app.** The reader rebuilt from nothing in Swift, using
  PencilKit (Apple's drawing engine) and PDFKit (Apple's PDF engine). No web
  code.

| What matters for a music reader | Installed web app (exists) | App wrapper | Wrapper plus native ink | Native Swift app |
|---|---|---|---|---|
| Pencil feel | Not yet tested | Same as the web app | Apple's own handling | Best |
| Palm on the glass | The reader's own rules | Same | The system's | The system's |
| Music kept on the device | iOS may clear it when space is short | Safe in the app's own files | Same | Safe |
| Big scanned scores | Limited by browser memory | Same, with a way out later | Same | Best |
| Screen stays awake | Yes, from iOS 18.4 | Yes | Yes | Yes |
| Download while closed | No | No, without extra native work | Same | Yes |
| Page-turn pedals | Yes | Yes | Yes | Yes |
| "Open in" from Mail, Files, AirDrop | No | Yes | Yes | Yes |
| App Store review | None (no store) | Applies | Applies | Applies |
| Code shared with the Hub | All of it | All, plus a thin wrapper | All, plus some Swift | None |
| Upkeep for one owner | Nothing new | Low to medium | Medium | High, for good |
| Extra cost | None | 99 USD a year | Same | Same |

The notes behind each row:

**Pencil feel and palm rejection.** This is the row that matters most and the
one nobody has measured.

- A web page, in Safari or in a wrapper, receives the Pencil as "pointer
  events". Since Safari 18.2 it also receives the fine in-between points and
  predicted points that make a line smooth and feel close to the tip [W7]. The
  reader already uses the in-between points (`PartReader.tsx`). It does not yet
  draw the predicted ones, which is the usual way to make ink feel nearer the
  tip, so the web ink has not been seen at its best.
- A web page is told nothing about a resting palm. That is why the reader has
  its own rules (#pen-finger in `CLAUDE.md`): once a Pencil is seen, a finger
  turns the page only on a clean tap. Those thresholds are still marked
  "starting values for the iPad test".
- Pencil double-tap and squeeze do not reach web pages. I found no web feature
  for them, and the open WebKit thread on Pencil Pro shows hover works but twist
  does not [W8].
- How many Pencil points a second a web page really gets, against the 240 a
  second Apple gives native apps [N3], I could not find measured anywhere.
- A native layer gets all of it: every point, predicted points [N3], a
  "Pencil only" setting that leaves palms and fingers to the system [N1], and
  double-tap and squeeze [N2]. No ready-made Capacitor piece for this exists [C9],
  so it would be Swift written for this project. The hard part is keeping the
  clear sheet lined up with the page while you zoom and scroll.
- A wrapper by itself changes nothing here. Same engine, same ink.

**Music kept on the device, and iOS clearing it.**

- An installed web app may use up to about 60 percent of the disk, and iOS can
  still delete a site's stored data when the device runs short of space, unless
  the site was granted "persistent" storage. WebKit grants that by its own
  judgement, and being on the Home Screen counts in favour [W1]. The reader
  already asks.
- A plain Safari tab is worse: data a page stored can be deleted after seven
  days of Safari use without a visit. A Home Screen web app is exempt [W2]. So
  on iPad and iPhone the web version must be used from the Home Screen icon,
  never from a tab, if the music is to stay.
- In a wrapper, Capacitor's own guide says to treat web-view storage as
  temporary on iOS, the browser database included [C3]. The answer is to keep
  the PDFs in the app's own files instead [C4]. iOS does not clear those, and
  they are part of the device's backup. The reader's part store has five simple
  operations and imports nothing, so pointing it at the app's files is a small
  job. This is the clearest gain a wrapper gives.

**Big scanned scores.** The reader draws each page with pdf.js (the PDF library
it uses) onto a canvas. iOS raised the largest canvas from 4096 to 8192 pixels a
side in 2024 [W9]. There is also a limit on total canvas memory; I found no
current figure. The reader already holds at most three pages and flags heavy
scans (#part-budget). A wrapper has the same engine and so the same limits, but
it leaves a way out: a small native piece could draw pages with Apple's PDF
engine and hand over pictures. That is built only if a real score proves it is
needed. A native app has no such limit to speak of.

**Screen stays awake.** The web's screen-lock feature works in Home Screen web
apps from iOS 18.4; before that it was broken there [W3]. A wrapper uses the
native switch through a small maintained plugin [C8], on every iOS version the
wrapper supports (16 and later [C1]).

**Download while the app is closed.** Safari has no background download for web
apps [W4]. A wrapper can download with progress while open [C5]; Capacitor's
background helper gets about 30 seconds and no promise of when it runs [C7].
True background download is native work. It is not worth building: a part is at
most 9 MB and the reader's "Download for this concert" already finishes in the
foreground in seconds.

**Page-turn pedals.** A Bluetooth pedal presents itself as a keyboard that sends
arrow or page keys (maker manuals, seen in search results only; the makers'
pages would not open). The reader already turns on those keys, with its own
guard against double presses. This is the same in every option.

**Getting music in.** An installed web app can open the Files picker and can
share a file out, but it cannot appear in the share sheet as a place to send a
PDF: WebKit has not built that [W5]. So from Mail or AirDrop you would save to
Files first, then import. A real app registers as something that opens PDFs
[A13] and receives the file directly [C6]. For a reader this is an everyday
difference.

**App Store review.** Apple's rules, as read on 18 December 2026 [A1]:

- *4.2, minimum functionality.* An app must be more than a repackaged website.
  A wrapper that only loads a web address is the classic refusal. Ours would
  carry its pages inside the app, work with no signal, open PDFs from other
  apps, and take Pencil marks, which is app-like. It is still the review risk
  to respect.
- *2.5.2, self-contained.* An app may not download code that changes what it
  does. So the web files go inside the app [C2], and a new version reaches
  people through Apple, not by the app quietly reloading a website. Services
  exist that push web updates into wrapped apps and say Apple allows it; this
  plan does not use one. Fewer moving parts.
- *4.8, sign-in.* An app that offers Google sign-in for its main account must
  also offer a sign-in that keeps the email private and collects only name and
  email. In practice that is Sign in with Apple. An app that uses only its own
  email-and-password accounts is exempt.
- *5.1.1(v), accounts.* If the app does not truly need an account, people must
  be able to use it without one, and an app that creates accounts must let
  people delete them inside the app.
- *3.1.1, payment.* Anything sold inside the app to unlock features must use
  Apple's in-app purchase. Apps sold directly to organisations for their own
  people may let those people in without it (3.1.3(c)), which fits an
  orchestra paying by invoice. Apps on the United States store may link out to
  other ways to pay. Small sellers pay Apple 15 percent [A10]. None of this
  bites while the app is free, which is this plan.
- Review is usually quick: Apple says at least half of submissions in under 24
  hours and 90 percent in under 48 [A9].

**Code shared with the Hub.** Web app: all of it. Wrapper: all of it, plus a
folder of settings and three or four small plugins. Native ink adds a few
hundred lines of Swift. A native Swift app shares nothing: ink, stamps, layers,
concert books, turn-together, offline checks and the hand-over to the Hub's
rules would each be built a second time and then kept in step by hand.

**Upkeep for one owner who is not a developer.** A wrapper adds these chores,
none of them weekly:

- The Apple membership renews each year. If it lapses the app stops being
  available.
- A test build lasts 90 days [A4]. Until the app is on the Store, a fresh build
  must go up at least that often. A scheduled job can do it.
- Each spring Apple raises the minimum tools an upload must be built with
  (Xcode 26 or later since 28 April 2026 [A11]), and Capacitor has a new major
  version about once a year. That is one upkeep session a year, more if Apple
  changes a rule.
- A change to the reader reaches the web at once but reaches the app only when
  a new build is uploaded. A workflow does the build; standard build machines
  are free for a public repository like this one, and one with Xcode 27 exists
  [G1].
- Native ink adds the one thing no session can check: how the pen feels. Every
  change to it needs your hand on your iPad.

A native Swift app is a second product to keep alive, in a language you do not
read, with every reader feature owed twice.

**Tauri.** Tauri is another wrapper tool, built on the Rust language. On Apple
devices it uses the same web view as Capacitor [T1], so the ink, storage and
memory answers are identical. It adds a Rust toolchain, its own project says
the mobile side is not where they want it and that not every plugin works on
mobile [T1], and it has no official keep-awake plugin. Its advantage is
Windows and Linux desktop apps, which nobody here needs. Not recommended.

### The Mac

| Way | What it is | Verdict |
|---|---|---|
| Browser, or the web app in the Dock | Open the reader's address in any browser. In Safari on macOS 14 or later, "Add to Dock" makes it a web app with its own window and its own stored data [W11] | **Use this.** Works today, costs nothing, always the newest version, and a Mac is where you organise a library with a keyboard |
| The iPad app, running on the Mac | Apple offers iPad apps to Macs with Apple chips automatically, and they can be tested there through TestFlight [A5] [A7]. This Mac has an Apple chip | **Free extra with Phase 2.** Try it. Known rough edges: a fixed window size unless the app adopts iPad multitasking [A7], and one report of mouse-wheel scrolling failing in a Capacitor app (a forum post, not confirmed) |
| Mac Catalyst | Apple's way to build a true Mac version from an iPad app, a checkbox in Xcode [A8] | Not now. Capacitor has no official support for it that I could find |
| A desktop wrapper (Tauri or Electron) | A second wrapper just for the Mac | Not now. Capacitor's community Electron platform is marked unmaintained [C10], and a second wrapper is a second thing to keep alive |

## 5. The recommended path

**One codebase, several wrappers.** Keep the reader in this repository. Give it
a reader-only build with its own address and its own database. Wrap that build
with Capacitor for iPad and iPhone. Use the web address on the Mac, with the
iPad app on the Mac as an extra. Add a native ink layer only if your Pencil test
says the web ink is not good enough. Do not write a native Swift reader.

Why this and not the others:

- It is the only path where every reader feature is built once.
- A wrapper fixes the web app's real weaknesses for a reader (music safe on the
  device, a screen that stays awake on older iPads, "Open in" from Mail) and
  costs little to keep.
- The one weakness a wrapper does not fix, the pen, has a fallback that stays
  inside the same path.
- It needs no Apple account until Phase 2, so Phase 1 can start now.

Effort is counted in pull requests (one reviewed change each, as the reader
phases were). These are estimates. The first reader plan guessed four to six
for its Phase 1 and it took about twice that, so read each range as "at least".

### Phase 0. Use it now, and run the Pencil test

*What you get:* your own PDFs in the reader today on the iPad, the iPhone, the
Mac and any browser, through the AISO Hub's "My library", and a clear answer on
whether the web ink is good enough.

- Nothing has to be built to start using it. The Hub at
  `app.aisymphonyorchestra.org` goes on the Home Screen of the iPad and iPhone
  and in the Dock on the Mac. Its limits today: 25 MB a file and 500 MB in all.
  The total can be raised for one account by one setting; the per-file limit
  cannot without a rules change, so the largest scanned scores wait for Phase 1.
- One small pull request (built 2026-12-19): a one-page test sheet,
  [pencil-test.md](pencil-test.md); a small readout in the reader (File, Pen
  test, office accounts only) that says how many pen points a second the page
  is receiving, so the test produces a number as well as a feeling; and the
  predicted pen points drawn ahead of the tip, so the web ink is judged at its
  best. (The predicted points were drawn only while the pen test was on.
  Since 2026-12-31 everyone has them, held short: `docs/reader-markings.md`,
  "The ink keeps up with the pen".)
- **The test, on your iPad with your Pencil, in the Home Screen app:**
  1. Write fast and small: fingerings, bowings, a dynamic. Does the line keep
     up with the tip, and are curves smooth or made of straight pieces?
  2. Do the same in Newzik or forScore straight after, on the same page.
  3. Rest your palm first, then write. Does anything draw or turn?
  4. Tap to turn straight after lifting the Pencil. Does it turn once?
  5. Write near the bottom corners. Does iOS take a screenshot or open Quick
     Note?
  6. Turn Scribble on in Settings and write. Are strokes dropped?
  7. Zoom in and write. Do the marks stay where you put them after zooming out?
  8. Open your largest scanned score and turn 50 pages quickly. Does the app
     reload or show a white page?
  9. Leave the part open for 30 minutes. Does the screen stay on?
  10. Turn pages with your pedal for five minutes. Any double turns?
  11. Switch to another app for ten minutes and come back. Same piece, same
      page?
  12. Turn on Airplane Mode and open a piece you opened before.
- *Effort:* 1 pull request. *Cost:* none. *Only you:* the test, about an hour.
- *What it decides:* whether the native ink layer joins Phase 2. If the web ink
  is good enough, it never needs building.

### Phase 1. The reader at its own address

*What you get:* Fair Copy Reader in the browser, at its own address, with its
own name and icon, and installable to the Home Screen and the Dock. You sign in
with Google or an email address. You bring in PDFs of any reasonable size, mark
them, build setlists, scan from the camera, print or save marked copies, and
find all of it on every device. No orchestra involved. No Apple account needed.

- *Reused:* the reader screen and all its tools; the device store; the library,
  setlist and scan screens; the marked-copy export; the limits and shapes in
  `src/shared/library.ts`; the self-checks.
- *New:*
  - A reader-only build: one more org config in `config/orgs/`, so the school's
    and AISO's builds do not change by a byte.
  - Its own Firebase project. A Firebase project is one separate database, file
    store and sign-in list at Google; each orchestra already has its own.
  - A home screen for a person with no orchestra: the library first.
  - A personal sign-in screen.
  - The "which shelf" seam in the mark store and library store.
  - Rules for the new project. They are much smaller than a Hub's: you alone
    read and write your own library and your own marks. Proven in the emulator
    like the others.
  - The library's server function for personal accounts: the same begin,
    upload, commit steps, with its own limits (starting values: 200 MB a file,
    20 GB a person for your account, the Hub's 500 MB for anyone else).
  - A workflow that publishes it.
  - The reader's own privacy page, account deletion, and an "Export everything"
    button.
- *Left out on purpose:* sending pieces to other people, shared layers and Turn
  together. Those need an orchestra and stay on the orchestra shelf.
- *Effort:* 7 to 10 pull requests.
- *Cost:* the Firebase project must be on Google's pay-as-you-go plan, because
  file storage now requires it [F2]. The first 5 GB of files are free; past
  that it is roughly 2 to 3 US cents per GB a month, and 12 cents per GB
  downloaded [F2]. A 20 GB library is about 50 cents a month. Sign-in and the
  database stay inside the free amounts for one person [F2]. A web address of
  its own costs a small yearly fee (not priced for this plan).
- *Only you:* put a payment card on the new Firebase project and set a budget
  alert; buy the web address; approve the privacy page's words.
- *Why its own address from the first day:* a web app's stored music belongs to
  its address. Move the address later and every device starts again empty.

### Phase 2. The app on your iPad, iPhone and Mac

*What you get:* a real app with its own icon, installed through TestFlight
(Apple's app for installing test versions) on the iPad and iPhone, and the same
app on the Mac. Music is kept in the app's own files. The screen stays awake.
A PDF in Mail, Files or AirDrop offers "Open in Fair Copy Reader". Sign in with
Apple is there beside Google and email.

- *Reused:* the whole Phase 1 build, packed inside the app.
- *New:*
  - An `ios/` folder in this repository: the Capacitor project. It holds
    settings, icons and a short list of plugins. No reader logic lives in it.
  - The device store pointed at the app's own files [C4].
  - The native keep-awake switch [C8].
  - Registering as a PDF opener and taking in the file [A13] [C6].
  - Native sign-in for Apple and Google through the maintained Firebase plugin
    [C12], because Google refuses sign-in inside an app's web view [C11].
  - A workflow that builds the app and uploads it to TestFlight, and a
    scheduled run so a build never reaches its 90th day.
  - The app build leaves out the service worker (the web's offline helper):
    an Apple engineer says there is no supported way to run one in an app's
    web view [W10], and it is not needed when the pages are inside the app.
  - If Phase 0 said the ink is not good enough: the native ink layer, here.
- *Effort:* 6 to 9 pull requests, plus 3 to 5 if the native ink layer is built.
- *Cost:* the Apple Developer Program, 99 US dollars a year [A2]. A free Apple
  account is not enough: apps installed that way stop working after seven days
  [A3].
- *Only you:*
  - Enrol in the Apple Developer Program as an individual. It needs your Apple
    account with two-step sign-in turned on, and your own legal name is shown
    as the seller. Enrolling as an organisation needs a registered legal entity
    and a D-U-N-S number [A2]; that can wait until Fair Copy is a company.
  - Accept Apple's agreements when they appear.
  - Create the app's record on Apple's App Store Connect website. Apple does
    not allow this step to be automated [A12]. The app's name is reserved at
    that moment.
  - Make one upload key there, so builds go up without your password.
  - Install TestFlight on each device and accept the invitation.
  - Run the Phase 0 test again, in the app.
- *Test on your devices:* everything in the Phase 0 list, plus: open a PDF from
  Mail and from AirDrop; delete the app and reinstall it, then check your music
  and marks come back after sign-in; fill the iPad's storage close to full and
  check nothing is lost; on the Mac, scroll with the mouse wheel and resize the
  window.

### Phase 3. Your orchestra's music in the same app

*What you get:* an "Add an orchestra" step in the reader. After signing in to
AISO there, AISO's shelf appears beside your own music: your scores and parts
for the calls you are on, concert books in program order, the Orchestra and
Section layers, Turn together. AISO's players can use the app the same way.

- *Reused:* the `memberPart` function, unchanged; the code that decides which
  parts are yours (`pieceParts`); the marks and layer rules, unchanged; concert
  books; the checked "On this device" copies.
- *New, in the reader:* a short list of orchestras it knows (AISO first); a
  second sign-in held beside your personal one (a player's email and password,
  or an office account's Google sign-in); an orchestra's kept copies in their
  own box on the device.
- *New, in the Hub:*
  - One small answer, working name `memberShelf`: "list the parts you would
    hand me now". It is built on the same code the guard uses, and a self-check
    pins the two together so the list can never show a part the guard refuses.
  - The reader's addresses added to the lists of who may call the Hub's
    functions and its file store.
- *Why Firebase allows this:* one app can talk to two Firebase projects at
  once, each with its own sign-in [F1].
- *Effort:* 6 to 9 pull requests, each with an emulator proof, and a security
  review of the whole phase, because it widens who may call a live orchestra's
  servers. Hub functions deploy first, then the reader.
- *Cost:* none.
- *Only you:* approve one new sentence on AISO's privacy page; try it at a
  rehearsal.
- *Until this phase lands,* AISO's music stays where it is now, in the Hub.
  Nothing there changes or breaks.

### Phase 4. On the App Store

*What you get:* the app installs from the App Store with no TestFlight and no
90-day clock. First as an **unlisted** app: on the Store, found only through a
link you give out, never in search [A6]. That is the right setting for you and
for AISO's players. Making it public is a later choice.

- *New:* the Store listing (name, description, screenshots); Apple's privacy
  and age forms; a support page; a test account and notes for Apple's
  reviewer; a way to use the app on one device with no account, so rule
  5.1.1(v) cannot be used to refuse it; a note in the submission asking for
  unlisted distribution [A6].
- *Effort:* 3 to 5 pull requests, then Apple's review, usually a day or two
  [A9]. A refusal usually means one more round.
- *Cost:* nothing beyond the membership.
- *Only you:* approve the listing's words and pictures; answer or approve the
  privacy and age forms; read Apple's emails.

### Later, each only when something proves it is needed

- The native ink layer, if it was not needed at Phase 2 and players later ask.
- Pages drawn by Apple's PDF engine, if a real score runs the web view out of
  memory.
- Download while the app is closed.
- An Android app. Capacitor builds one from the same wrapper; not priced here.
- Selling to individuals. That means Apple's in-app purchase, and it reverses a
  standing decision in `NON-GOALS.md`.
- A true Mac build, if the iPad app on the Mac disappoints and the web app is
  not enough.

### Adding it up

| Phase | You get | Pull requests | New yearly cost |
|---|---|---|---|
| 0 | Your music in the reader today; the ink verdict | 1 | 0 |
| 1 | The reader at its own address, with sync | 7 to 10 | A few dollars, plus a web address |
| 2 | The app on iPad, iPhone and Mac | 6 to 9 (9 to 14 with native ink) | 99 USD |
| 3 | AISO's music in the same app | 6 to 9 | 0 |
| 4 | On the App Store, unlisted | 3 to 5 | 0 |

About 23 to 34 pull requests in all. At the pace the reader was built, the
building is weeks, not months. The calendar is set by the tests on real devices
at the end of each phase, which only you can do, and by Apple's enrolment and
review. You could also stop after Phase 2 and have everything you asked for
except AISO's music in the same app.

## 6. Data: accounts, storage, sync, backup, privacy

### Two kinds of account, never mixed

- **A personal account** belongs to the reader. Google or email in Phase 1, Sign
  in with Apple added in Phase 2. It owns your library and your marks. A
  settings screen lets you attach a second way of signing in to the same
  account, so Apple and Google do not become two separate libraries.
- **An orchestra account** is what it is today: a player's email and password by
  invitation, or an office account tied to its Google identity. It lives in the
  orchestra's own project and is checked by the orchestra's own rules.

The reader holds both side by side on a device. It never merges them. The
reader's database is not even told which orchestra you added: that is kept on
the device, and each device signs in to the orchestra itself, as the Hub
already requires.

### What lives where

| Thing | Lives in | Kept on the device | Who can open it |
|---|---|---|---|
| Your PDFs | The reader's file store, in your account's folder | Yes, once opened or downloaded | You |
| Your marks, bookmarks, view settings, setlists | The reader's database | Yes | You |
| A recording beside a piece | With the piece | Yes | You |
| An orchestra's parts and scores | The orchestra's Hub | Yes, in a separate box, removed when you sign out of the orchestra or leave its roster | Whoever the Hub's guard says, call by call |
| Your marks on an orchestra's part | The orchestra's database | Yes | You, as today |
| Orchestra and Section layers | The orchestra's database | Yes | Those handed that part, as today |

### Sync

Nothing new is invented. Marks are already stored as separate strokes that two
devices can add to without overwriting each other, and marks made with no
signal upload later. Files download when first opened and stay; the app adds a
"keep everything on this device" switch for a concert trip. Unsent marks wait
in web-view storage, which iOS can clear in an emergency [C3], so the reader
should say plainly when marks have not yet been saved to the account. That
line is part of Phase 2.

### Backup, in three layers

1. **At Google.** Turn on the database's point-in-time recovery and the file
   store's soft delete for the reader's project, as `reader-plan.md` already
   asked for AISO. (Google settings; not re-checked for this plan.)
2. **On the device.** In the app, your PDFs sit in the app's documents area,
   which is part of the device's own backup [C4].
3. **In your hands.** "Export everything" gives you a folder of your original
   PDFs and their marked copies. You are never locked in.

A personal library is kept until you delete it. Deleting the account deletes
everything in it. There is no clean-up run on personal accounts.

### Privacy

- **Players' data never leaves the Hub's rules.** The reader talks to the Hub
  directly, as the player. Nothing from a Hub is ever written to the reader's
  own database: no part, no mark, no roster row, no pay, not the fact of
  membership.
- **The reader's own database holds only** a sign-in email (or Apple's stand-in
  address), your files, your marks, your setlists and your recordings. No
  advertising, no tracking, no usage analytics. The tuner still records and
  sends nothing.
- **The reader gets its own privacy page**, and you approve its words, by the
  same rule as the players' page (#player-privacy).
- **AISO's privacy page gains one sentence** in Phase 3: the app is another way
  to open the same parts, and copies it keeps are removed at sign-out.
- **Nothing for students.** The school's site gets no reader, no accounts and
  no change.
- **This repository is public.** The wrapper folder holds no secret. Apple's
  upload key and every service key stay in the repository's private secrets,
  and build logs print no names or addresses.

### AISO's parts guard stays exactly as it is

The guard is the `memberPart` function: it hands a part's bytes only to a player
whose contract calls them to a concert that uses it, and never gives out a
download link.

- The function does not change. The app is one more caller that presents the
  same sign-in and gets the same yes or no.
- The new list (`memberShelf`) is read-only and can show only what the guard
  would hand over.
- An archived player is refused at once, and the app clears that orchestra's
  kept copies on the same signal the Hub page uses today.
- Hire parts are refused, with no Save or Print, as today.
- The reader offers no "copy to My music" for an orchestra's part. One honest
  limit, unchanged from today: a player can already Save their own part when it
  is not hire material, and a saved file can be brought in anywhere.
- The read-only state of a lapsed orchestra is honoured: its shelf opens, the
  pen does not write on its parts.
- What does change on the Hub, and is the reason for the security review: the
  list of web addresses the Hub's functions answer gains the reader's. The
  player's sign-in stays the lock. The address list is a second fence and is
  widened by two entries, on purpose. Password setup by invitation link stays
  on the Hub's own web page and is not opened to the app.

## 7. The rule against a second app

`NON-GOALS.md` says Fair Copy is not "a second React app beside this repo", and
`VISION.md` says "One product lineage. Do not stand up a parallel app."

**This plan keeps that rule.** The rule exists so that there is one body of code
to maintain. The standalone reader is that same code:

- It is built from this repository, as one more org config. The repository
  already builds four sites this way (NWSA, ASYO, AS and AISO).
- The app wrapper is packaging. It holds no reader logic, in the same way the
  Home Screen icon and its settings file are packaging.
- No reader code is copied anywhere.

**What would break the rule:** a reader rewritten in Swift; a reader moved to
its own repository; reader code copied into a second project. This plan
recommends against all three.

**The wording should change, because it was misread once already.** With the
first pull request of Phase 1 (not with this document), replace the line in
`NON-GOALS.md` with:

> A second codebase beside this repo. The parts reader is not one. It is built
> from this repo three ways: inside an orchestra's Hub (the add-on,
> `docs/reader-addon.md`), on its own for one person (the standalone reader,
> `docs/fair-copy/standalone-app-plan.md`), and inside an app wrapper for iPad
> and iPhone. A reader rewritten in another language, or kept in another
> repository, is a second codebase and stays out.

and add to the list in `VISION.md`:

> The reader also stands on its own: the same code, built with its own name,
> address and database, for a person with no orchestra.

Two other lines in `NON-GOALS.md` stay as they are and this plan respects them:
no paid tier for individuals, and no payment code. The standalone reader is
free.

The research finding also stays: this is not an attempt to beat forScore for
strangers. It is your own reader, and a real app for the players of orchestras
that run the Hub.

## 8. Risks, and what would change the recommendation

1. **The web ink is not good enough.** The largest risk, and still unmeasured.
   Phase 0 measures it before anything is spent. The fallback is the native ink
   layer, inside the same path.
2. **Apple refuses the app as a wrapped website (rule 4.2).** Lowered by packing
   the pages inside the app, working offline, opening PDFs from other apps and
   taking Pencil marks. If refused anyway: stay on TestFlight with scheduled
   builds, keep the web version, and try again with the native ink layer, which
   makes the app plainly more than a website.
3. **The 90-day clock on test builds.** A scheduled build covers it; Phase 4
   removes it.
4. **Yearly upkeep is skipped.** If the membership lapses or a required tool
   version is missed, the app stops updating or stops being available. One
   reminder a year, set when Phase 2 lands.
5. **A leak between the shelves.** A mistake that copies an orchestra's part or
   mark into the personal database would break the promise in section 6. Kept
   out by design (two databases, two sign-ins, no copy button), by a self-check,
   and by the Phase 3 security review.
6. **Google sign-in for office accounts inside the app.** It has to go through
   Google's native sign-in [C11] [C12], and the Hub must see the very same tied
   account it sees on the web. That needs a proof before Phase 3 relies on it.
   The fallback costs little: office accounts keep using the Hub in the browser,
   and players, who sign in with a password, are not affected.
7. **Very large scores.** A scan of several hundred pages may exhaust the web
   view's memory. Phase 0 and Phase 2 both test your largest score. The way out
   is native page drawing.
8. **Cost if it is opened to the public.** Storage is paid per person. The
   Hub's 500 MB limit applies to everyone but you, and there is no paid tier to
   cover more, so a public launch needs that decision first.
9. **Support.** A public app brings strangers' questions. Staying unlisted
   avoids that until you want it.
10. **The name.** "Fair Copy" is a working title. The App Store name is fixed
    when the record is created in Phase 2, so the name has to be settled by
    then. I did not check whether it is free.
11. **Marks not yet saved.** In the app, marks made offline wait in storage iOS
    may clear [C3]. Rare, and the same is true of the Hub today. The reader
    will say when marks are not yet saved.

**What would change the recommendation:**

- *The Pencil test fails and the native ink layer does not fix it.* Then a
  native Swift reader for the iPad is the honest answer. It would be a second
  codebase, `NON-GOALS.md` would have to change in substance and not only in
  wording, and the reader's features would be owed twice. Do not go there on a
  guess.
- *Apple tightens its rule against wrapped web apps.* Then the web version stays
  the product, and a native app becomes the only way into the Store.
- *You only ever want it for yourself.* Then stop after Phase 2. TestFlight with
  a scheduled build is enough for one person, and Phases 3 and 4 are optional.
- *A developer joins Fair Copy.* The upkeep cost of native code falls, and the
  native ink layer or more could be taken on earlier.
- *Players on Android or Windows tablets matter.* The same wrapper builds for
  Android. Windows is the one case where Tauri would be looked at again.

## 9. Decisions made in this plan

So that nobody has to ask:

1. The standalone reader is this repository's code, built as one more org
   config. No Swift rewrite, no second repository.
2. The wrapper is Capacitor. Not Tauri, not Electron, not Mac Catalyst.
3. The Mac is served by the web address first and the iPad app second. No
   separate Mac build.
4. The Pencil test comes first and decides whether a native ink layer is built.
5. The reader has its own Firebase project and its own web address from the
   first day of Phase 1.
6. A personal library is separate from any orchestra. An orchestra's parts are
   never copied into it.
7. Personal sign-in is Google or email on the web, with Sign in with Apple added
   in the app.
8. The web files are packed inside the app. No live-update service.
9. Distribution is TestFlight first, then an unlisted App Store listing. A
   public listing is a later choice.
10. Enrol with Apple as an individual now; move to an organisation when Fair
    Copy is a legal entity.
11. The app is free. No payment code, no paid tier for individuals.
12. No sending of pieces between personal accounts, and no shared layers outside
    an orchestra.
13. The school's build gets nothing from this and stays byte-identical.
14. The wording of `NON-GOALS.md` and `VISION.md` changes with Phase 1's first
    pull request, not with this document.
15. The working name is Fair Copy Reader until the App Store record is created.

## 10. What only you can do

| When | What | Why it has to be you |
|---|---|---|
| Phase 0 | The Pencil test on your iPad, about an hour | No tool can judge how ink feels |
| Phase 1 | Put a card on the reader's Firebase project and set a budget alert | Money |
| Phase 1 | Buy the web address | Money, and the name is yours |
| Phase 1 | Approve the reader's privacy page | Your words, by the standing rule |
| Phase 2 | Enrol in the Apple Developer Program (99 USD a year) | Your Apple account, your legal name, money |
| Phase 2 | Accept Apple's agreements; create the app record; make the upload key | Apple requires the account holder, and a person on its website |
| Phase 2 | Install TestFlight; run the test in the app | Your devices, your hand |
| Phase 3 | Approve one sentence on AISO's privacy page; try it at a rehearsal | Your words; a real room |
| Phase 4 | Approve the Store listing; answer Apple's forms; read Apple's emails | Your name is on it |
| Every year | Renew the Apple membership | Money |

Everything else is built, tested, merged and deployed by sessions, as now.

## 11. The reader as it stands on Dec 20, 2026 (carry all of it in)

Grant, 2026-12-20: every reader should have the same possibilities, colours and
functions, for every login and every person, modelled on Newzik. That work landed
in AISO's Hub reader the same day (PRs #493 to #498). Nothing here is built for
the standalone app yet. When the standalone work moves forward, it must ship the
SAME reader, because the standalone build reuses `member/PartReader.tsx` (section
7: never a second app). So these come in by themselves, as long as nothing in the
standalone shell turns them off:

- **One reader behind every door** (#same-reader). Every way into a part gets the
  same tools: marks, colours, layers where they apply, Setlist, Score, Save and
  Print. Only the rules decide what differs (a view-only study score, hire parts).
  In the standalone app the doors are My library, setlists and scans.
- **Instant page turns** (#reader-instant). The opened page is drawn first, then
  the rest in the background, kept under a memory cap (about 40 million pixels).
  A turn swaps in a drawn page (about 10 ms in Chrome) with a 140 ms slide after
  it shows; none in concert mode or with reduced motion. Still to time on a real
  iPad.
- **Bars that hide** (#reader-autohide). Top and bottom bars hide 3 seconds after
  the last touch, and the page grows to the whole screen; a middle tap brings them
  back; side taps turn; page arrows stay. A slim bottom bar.
- **One miniatures strip** above the bottom bar: every page of what is open,
  piece starts and bookmarks marked; slide a finger for a large preview, lift to go.
- **Newzik's layout** (#reader-newzik). Top bar: Close, title, then icons only:
  pencil, bookmark, Save, Print (Grant kept those two at the top), "…". Bookmarks
  panel as Newzik's. The "…" menu: Performance mode, Edition (Crop), Interactivity
  (Jump), Piece details, Share and export (Export to PDF, own parts only, never the
  score unless conducting), Settings (Display, Annotations, Page turn, Bluetooth
  pedal). Settings per device in `member/readerSettings.ts`.

For the standalone app specifically:

- **Leave out what has no meaning without an orchestra**: Principal, Assign,
  Orchestra and Section layers, Turn together (section 6 already says nothing is
  shared there). Export to PDF is the owner's own file, so the "own parts only"
  rule reads as "your own library".
- **Settings stay on the device**, as in the Hub, unless the plan later syncs them
  with the account.
- **Not built in the Hub, so not promised here**: Rearrange, Smart buttons, Scroll
  mark, Hide the iOS status bar (a web app cannot), MIDI, and the Newzik items
  Grant excluded (Extract pages, Note Identifier, Smart Annotations, Share
  by link, MusicXML, shock detection, face gestures), nor page turns that follow a
  recording, which the Hub has since January 2027. The Hub's
  piano has no door in this build.
- **Metronome, tuner and recording** have no button in the Newzik layout. Their
  code is kept. Whether the standalone app brings them back is Grant's call.
- **A wrapped app may do more than the web app** (Phase 2 onward): hiding the
  status bar and pedal handling are worth trying again there.
- **Check first on a real iPad**: turn speed, the bars hiding, the strip and the
  pedal, before building the standalone app on top of them.

## Sources

Opened on 18 December 2026 unless marked. The pages were read through a tool
that summarises them, so wording here is paraphrase, not quotation.

**Apple**
- [A1] App Review Guidelines (4.2, 4.8, 3.1.1, 3.1.3, 5.1.1(v), 2.5.2): https://developer.apple.com/app-store/review/guidelines/
- [A2] Developer Program enrolment, price, individual and organisation: https://developer.apple.com/programs/enroll/
- [A3] What a free account can do (seven-day installs): https://developer.apple.com/support/compare-memberships/
- [A4] TestFlight (100 internal and 10,000 outside testers; builds last 90 days): https://developer.apple.com/testflight/ and https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview
- [A5] Testing iPhone and iPad apps on Macs with Apple chips: https://developer.apple.com/help/app-store-connect/test-a-beta-version/test-iphone-and-ipad-apps-on-macs-with-apple-silicon
- [A6] Unlisted app distribution: https://developer.apple.com/support/unlisted-app-distribution/
- [A7] Running iOS apps on a Mac: https://developer.apple.com/documentation/apple-silicon/running-your-ios-apps-in-macos
- [A8] Mac Catalyst: https://developer.apple.com/documentation/uikit/mac-catalyst
- [A9] App Review times: https://developer.apple.com/distribute/app-review/
- [A10] App Store Small Business Program: https://developer.apple.com/app-store/small-business-program/
- [A11] Upcoming requirements (Xcode 26 or later since 28 April 2026): https://developer.apple.com/news/upcoming-requirements/
- [A12] App Store Connect API, apps cannot be created through it: https://developer.apple.com/documentation/appstoreconnectapi/apps
- [A13] Document types an app can open: https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundledocumenttypes

**Apple, native Pencil**
- [N1] PencilKit canvas and its drawing policy: https://developer.apple.com/documentation/pencilkit/pkcanvasview
- [N2] Pencil double-tap and squeeze: https://developer.apple.com/documentation/uikit/uipencilinteraction
- [N3] Touch data at up to 240 a second, and predicted touches: https://developer.apple.com/documentation/uikit/uievent/coalescedtouches(for:) and https://developer.apple.com/documentation/uikit/uievent/predictedtouches(for:)

**WebKit and the web platform**
- [W1] Storage limits, eviction and persistent storage: https://webkit.org/blog/14403/updates-to-storage-policy/
- [W2] The seven-day rule and the Home Screen exemption: https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ and https://webkit.org/tracking-prevention/
- [W3] Screen wake lock fixed for Home Screen web apps in 18.4: https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes
- [W4] No background sync or background fetch in Safari: https://caniuse.com/background-sync and https://caniuse.com/mdn-api_backgroundfetchmanager
- [W5] Web Share Target not built in WebKit (bug still open): https://bugs.webkit.org/show_bug.cgi?id=194593 ; sharing files out is supported: https://caniuse.com/web-share
- [W6] Every site added to the Home Screen opens as a web app (iOS 26): https://webkit.org/blog/17333/webkit-features-in-safari-26-0/
- [W7] Fine and predicted pointer events in Safari 18.2: https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes
- [W8] Pencil hover and twist on the web: https://bugs.webkit.org/show_bug.cgi?id=296943
- [W9] iOS canvas limit raised to 8192 by 8192: https://bugs.webkit.org/show_bug.cgi?id=271002
- [W10] Service workers in an app's web view: https://developer.apple.com/forums/thread/773539
- [W11] Safari web apps in the Mac's Dock: https://support.apple.com/en-us/104996

**Capacitor**
- [C1] Version 9 and what it needs: https://capacitorjs.com/docs/updating/9-0 and https://github.com/ionic-team/capacitor/releases
- [C2] Configuration; a live web address is for development only: https://capacitorjs.com/docs/config
- [C3] Storage guide (web-view storage is temporary on iOS): https://capacitorjs.com/docs/guides/storage
- [C4] Filesystem plugin: https://capacitorjs.com/docs/apis/filesystem
- [C5] File Transfer plugin: https://capacitorjs.com/docs/apis/file-transfer
- [C6] App plugin (files opened in the app): https://capacitorjs.com/docs/apis/app
- [C7] Background Runner: https://capacitorjs.com/docs/apis/background-runner
- [C8] Keep-awake plugin, version 9.0.0 of 14 December 2026: https://github.com/capacitor-community/keep-awake
- [C9] Custom native iOS code: https://capacitorjs.com/docs/ios/custom-code (no PencilKit plugin for Capacitor was found by search)
- [C10] Community Electron platform, marked unmaintained: https://github.com/capacitor-community/electron
- [C11] Google's rule against sign-in inside embedded web views: https://developers.google.com/identity/protocols/oauth2/policies
- [C12] Firebase sign-in plugin for Capacitor (native Apple and Google): https://github.com/capawesome-team/capacitor-firebase/blob/main/packages/authentication/README.md

**Tauri**
- [T1] Version 2, platforms, web views, and the project's own words on mobile: https://v2.tauri.app/start/prerequisites/ , https://v2.tauri.app/reference/webview-versions/ and https://v2.tauri.app/blog/tauri-20/

**Firebase and GitHub**
- [F1] One app, more than one Firebase project: https://firebase.google.com/docs/projects/multiprojects
- [F2] Prices and free amounts; file storage needs the pay-as-you-go plan since 3 February 2026: https://firebase.google.com/pricing and https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
- [G1] Standard build machines are free for public repositories; an Xcode 27 image exists: https://docs.github.com/en/actions/reference/runners/github-hosted-runners and https://github.com/actions/runner-images

**Looked for and not confirmed**
- How many Pencil points a second a web page receives on an iPad. No source found. Phase 0 measures it.
- Whether a wrapped app's web view has the same memory limits as Safari, and the current limit on total canvas memory.
- An Apple statement that a Safari tab and a Home Screen web app keep separate storage on iOS. Apple says so for the Mac's Dock web apps [W11].
- A pedal maker's own page saying its pedal acts as a keyboard. The makers' pages would not open; manuals seen in search results say so.
- Whether the iPad app's mouse-wheel scrolling works on a Mac in a Capacitor app. One forum report says not.
- Whether an unlisted app can later be made public. Apple's page does not say.
- The price of a web address, Google's backup settings, the cost of an Android listing, and whether the name is free on the App Store.
- The last part of Apple's guidelines page (after 5.2.5) was not read.

