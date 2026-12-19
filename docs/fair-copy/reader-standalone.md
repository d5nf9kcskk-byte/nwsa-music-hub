# The standalone reader: how it is built

Started 2026-12-19. This is the working record of Phase 1 of
[standalone-app-plan.md](standalone-app-plan.md), "The reader at its own
address". The plan says why. This page says what is in the repo, what is still
a placeholder, and what only Grant can do. It is updated with each pull
request of the phase.

## What it is

Fair Copy Reader is the parts reader built by itself, for one person with no
orchestra: their own PDFs, their own marks, their own setlists.

It is **one more org build of this repository**, the same way the school's
site and AISO's Hub are. It is not a second app and no reader code is copied:

- Its settings are one file, `config/orgs/reader.json`.
- That file sets `features.standalone: true`. The code reads it as one build
  switch, `__ORG_STANDALONE__` (set in `vite.config.ts`). The switch is `false`
  in every other build, and the build tool then removes every line that sits
  behind it, so those builds come out exactly as before.
- In a standalone build `src/main.tsx` hands every address to one screen,
  `src/reader/ReaderApp.tsx`. That screen is only a frame (a header and a
  place for the library). The library inside it is the Hub's own
  (`src/director/member/Library.tsx`), and it opens pieces in the Hub's own
  reader (`PartReader.tsx`).
- None of an orchestra's screens are in the built reader: no staff app, no
  player page, no calendar, no public pages. The reader's main file is about
  320 KB; with the public pages left in by mistake it was 1.35 MB.

Build it: `VITE_ORG=reader npm run build`.

See it with sample data and no account: the `reader-fixtures` entry in
`.claude/launch.json` (`VITE_ORG=reader VITE_FIXTURES=1 npm run dev`). In that
preview the library lives in the page's memory and is gone on reload. Marks
stay in the browser.

## Rules that must hold

1. **The school's and AISO's builds do not change by one byte** because of the
   reader. Prove it by building `main` and the branch with one shared
   `GITHUB_SHA` and comparing the two `dist` folders, for the school (no
   `VITE_ORG`) and for `VITE_ORG=aiso`.
2. **Write the switch by its own name at each place it is used, as
   `__ORG_STANDALONE__ ? this : that`.** The build tool only removes the unused
   side when it sees the switch itself. Copied into a variable first, or joined
   to another value (`__ORG_STANDALONE__ && something ? ...`), the unused side
   stays: an orchestra's files change, or the Hub's pages ship in the reader.
3. **Every screen `main.tsx` loads on demand (`lazy(...)`) must sit behind the
   switch.** The build tool keeps such a line even when nothing uses it, so one
   left out puts the whole Hub inside the reader.
4. **The build tool is told that the files in `src/public/` do nothing just by
   being loaded** (one line in `vite.config.ts`, for this build only). Without
   it, odd lines of the school's pages stay in the reader, and with them the
   school's form signer.
5. **Every file of the reader's in `public/` is named `reader-*` and listed in
   `reader.json` under `assets`.** Every other build prunes what is on that
   list. A file left off would ship in the school's site.
6. **The reader's home is only a frame.** Nothing under `src/reader/` draws a
   page of music or reads the pen. That is `PartReader.tsx`, used as it is.
7. **No sending and nothing shared.** One person's library has no colleagues,
   so the library shows no offers and no Send form in this build.

Two checks fail a pull request that breaks these.
`src/reader/readerBuild.selfcheck.ts` reads the source for rules 2 to 7.
`scripts/csp.selfcheck.mjs` reads the built reader: it fails if a file of the
staff app, the player page or the Hub's sign-in is there, if any script
holds words only the Hub's public pages have, or if any script says "Hub".

## What is built so far

| Pull request | What it adds |
|---|---|
| 1 | The reader-only build, its icons, its home (the library first), the preview entry, the checks, and the new wording in `NON-GOALS.md` and `VISION.md` |
| 2 | The reader's own size limit (200 MB a piece, in `src/shared/readerLimits.ts`), its own words wherever the library, setlists, recordings and tools would have said "the Hub", Turn together hidden, the shared-layer listener off, and no office score books or orchestra shelf |
| 3 | The personal sign-in (`src/reader/ReaderSignIn.tsx`): Google, or a link sent by email, with no password. Only an account with a proven address gets a library, and the library's owner is the account itself. A device keeps a copy of its person's lists and marks so they open with no signal; when the account on it changes or signs out, everything kept for the last person is deleted. Sign out asks first |
| 4 | The reader project's own access rules (`firestore.reader.rules`, `storage.reader.rules`, deployed only with `firebase.reader.json` to the project named as the reader's): a person reaches their own marks, settings, library and setlists, and only with a proven address; a PDF of at most 200 MB and a recording of at most 25 MB go in only onto the server's ticket, never over a file already there; a picture on one's own marks is one JPEG of at most 2 MB, made once; nothing else is open. Proven in the emulator (`scripts/reader-rules.emulator-check.mjs`, 177 cases, in `rules-checks.yml`) and pinned as text (`src/reader/readerRules.selfcheck.ts`) |
| 5 | The reader's own server functions (`functions/src/readerIndex.ts`, built by `node functions/build-org.mjs reader`, which refuses a bundle exporting anything but its three functions; deployed only with `firebase.reader.json`): the library function `memberLibrary` (begin, upload, commit, delete, a recording, a picture; the room is counted in a transaction, 500 MB, or 20 GB for the one account named at deploy; a 200 MB file is read back as a stream), and two blocking functions that refuse every sign-in but Google and an email link. Uploads never checked in are swept on a clock (`scripts/reader-library-sweep.mjs`, `reader-library-sweep.yml`, inert until the project exists). Proven on the emulators (`scripts/reader-library.emulator-check.mjs`, 41 cases; `scripts/reader-signin.emulator-check.mjs`, 11 cases, the real built function over HTTP included; both in `rules-checks.yml`) and pinned by `functions/src/readerLibrary.selfcheck.ts` |
| 6 | Your account, below the library: **Export everything** (every piece, recording and picture, with a `library.json` listing pieces, setlists, marks and settings, as ZIP files of at most 250 MB, each made by one tap and saved by a second, one held in memory at a time; a phone that shares no ZIP downloads it), **What is kept, and where** (the privacy page at `/privacy`, a DRAFT until Grant approves its words: `PRIVACY_APPROVED` in `src/reader/readerPrivacy.ts`), and **Delete my account** (asks first; the server first leaves a marker the rules read (`deleted/{id}`) and signs the account out everywhere, so another device still signed in puts nothing back, then deletes everything of the caller's and their sign-in, only within ten minutes of signing in; `functions/src/readerDelete.ts`). Pinned by `src/reader/readerExport.selfcheck.ts` and the server self-check; deletion proven in `scripts/reader-library.emulator-check.mjs` |
| 7 | The publish workflow, `.github/workflows/deploy-reader.yml`, decided by `scripts/reader-ready.mjs`: until the reader's project, its key and Grant's steps are all done, a push to `main` publishes nothing and stays green, and a run by hand says what is missing and fails; it refuses a key for another project, any project this repository already publishes to, and a start from a branch. Then it proves the rules and functions on the emulators, runs every self-check, builds and checks the reader, and publishes the rules, the functions and the site (Firebase Hosting, `firebase.reader.json`) to the reader's own project only. The reader's service worker leaves Firebase's sign-in pages (`/__/`) to the server. Pinned by `node scripts/reader-ready.mjs --selfcheck` |

Phase 1 is built. What is left is Grant's (below), then the first publish and a try on a real iPhone and iPad.

**The "which shelf" decision (pull request 2).** The plan named a change that
tells the code which database ("shelf") the music is on. In Phase 1 the reader
talks to one database only, its own project, so the code that saves marks and
the library needs no shelf to choose from: the reader's build simply points at
the reader's project. The reader's server function keeps the name
`memberLibrary`, so the page calls it the same way in both builds. A real shelf
choice belongs to Phase 3, when one person's reader can open an orchestra's
parts beside their own.

A built reader with no Firebase settings says "not open for sign-in yet" and
does nothing else. With them, it opens on the sign-in.

**How the sign-in works (pull request 3).** Two ways, neither with a
password. "Sign in with Google" opens Google's own window (a Home Screen app
that blocks the window is sent to Google's page and back instead). "Email me
a link" sends a one-time link to the address; opening it on the same device
signs in with no typing. On an iPhone a link in Mail opens in Safari rather
than in the Home Screen app, so the sign-in screen also takes the link pasted
in. An account whose address is not proven (Google proves it; the link proves
it by arriving) gets no library and is told so, and the access rules (pull
request 4) refuse it every read. The preview has no accounts: add
`?signedout` to the preview's address to see the sign-in screen, whose
buttons say so.

What a device keeps follows the account on it. A signed-in device keeps a
copy of that person's lists and marks, so they open with no signal, and the
PDFs they opened. When the account on the device changes or signs out, the
copy is marked for deletion at the next opening, the PDFs are deleted (and
tried again at every sign-in until the browser confirms it), and the page
opens again, so nothing of the last person is open in it. The next person's
device keeps a copy only once the last person's is confirmed gone. (The
first draft let a new sign-in lift the deletion, as the Hub does for staff
who share one cache; the review caught it.)

**Passwords are switched off on purpose.** Firebase's email link sign-in
needs its Email/Password setting on, and that setting also lets anyone make a
password account for any address. Someone could make one for your address
before you ever sign in; when you then sign in by link, Firebase joins you to
that same account (checked in the emulator's own code: the password stays),
and their password would open your library. The access rules cannot tell the
two sign-ins apart. So the reader's server refuses every password sign-up and
sign-in before it happens (pull request 5, Firebase's "blocking functions"),
which needs Identity Platform switched on in the reader's project (a step
below; no cost at one person's size).

## Known gaps, on purpose

- **Sign-in has not run against a real project.** It is proven by its
  checks and the preview only. Two things need a real iPhone: Google's
  sign-in from the Home Screen app (it goes to Google's page and back, which
  works only while the sign-in helper is served from the reader's own
  address, so the reader is published on Firebase Hosting, pull request 7),
  and a sign-in link opened from Mail.
- **The rules lean on the sign-in guard** (pull request 5): without it, a
  password account someone made for your address before you signed in would
  be the account your email link opens. Never deploy these rules alone.
- **An upload carries Storage's own download link until it is checked in.**
  A file's link is taken off when the server checks it in (or when the
  sweep clears an upload never checked in); until then the uploader could
  hand it out. It reaches only their own file.
- **Anyone may sign up, so anyone may fill their own space.** The room caps
  files; marks, settings and setlists have no total count beyond each
  document's own limits. A budget alert on the project (Grant's step) is the
  brake on cost; nobody reaches anyone else's.
- **The rules have not been compiled by Google's own service.** The
  emulator runs them, but the service's compile limits are only met on a real
  project (the `rules-compile` job checks the school's and AISO's files
  that way). The reader's file is far smaller than either.
- **A library holds 500 pieces at most**, an orchestra's count
  (`MAX_FILES` in `src/shared/library.ts`), also for the owner's 20 GB.
  Raising it for the reader alone means a counting step of its own on the
  server (`reserve` in `functions/src/memberLibrary.ts` is shared, and AISO's
  function bundle must not change).
- **Pictures on marks are not counted in the room.** Each is one JPEG of
  at most 2 MB, made once, readable by its owner alone, as on AISO; their
  number is not limited. Sign-up is open too, with no limit on accounts. The
  budget alert (Grant's step 2) is the brake on cost; a count of pictures
  is for later, and needs a counting step of the reader's own.
- **A check-in reads the newest copy of the file**, as an orchestra's does:
  it does not pin the copy it measured. Storage refuses a second upload
  over the first (the rules allow none), so this is a note, not a hole.
- **Whose library has 20 GB** is named when the functions deploy
  (`READER_OWNER_EMAIL`, from a repository secret, never in the repo). The
  publish workflow (pull request 7) writes it.
- **Export reads from the account, online.** It does not use the copies
  kept on the device, and it holds one part in memory while it makes it. A
  marked copy of a piece is not in it: the reader's own Save makes one,
  piece by piece. The ZIP names its files in UTF-8; very old unzip tools
  show accented names oddly.
- **The privacy page's words are a draft** that nobody has approved, and
  where Google stores the data depends on the place picked when the project
  is made (Grant's step).
- **The Turns button's spoken name still says "together"** for a screen
  reader ("Turns: half-page, automatic, together"), though the Together tile
  is hidden. Fixing it is a second line inside `PartReader.tsx`, which other
  work is editing; pull request 2 made only the one change it was allowed (the
  tile). It is fixed when that work lands.
- **Recordings stay at 25 MB a file**, as in an orchestra's library. Only a
  piece's PDF gets the reader's 200 MB.
- **One sentence still names the Hub in the built reader**: the answer to a
  refused Section send. The reader never sends to a section (no shared
  layers), so nobody can meet it. The built-site check lets that one sentence
  through and fails on any other "Hub".
- **The colours are AISO's measured palette**, without AISO's wine background.
  Each colour pair in a palette is measured by the look's checks, so the
  reader starts from pairs that already pass. Its own colours can come later.
- **The icon is a first drawing** made for this build (a page of music with a
  pencil mark). It is easy to replace: nine files named `reader-*` in
  `public/`.

## Placeholders

These are stand-ins until Grant's steps below are done. Nothing is published
while they stand.

| Where | Placeholder | Becomes |
|---|---|---|
| `config/orgs/reader.json` `publicUrl`, `publicUrlDisplay` | `reader.fair-copy.example` | The reader's real web address |
| `config/orgs/reader.json` `contactEmail` | `support@fair-copy.example` | A real support address |
| `config/orgs/reader.json` `appName` and the logo | Fair Copy Reader | The final name, if it changes |
| Firebase project | none yet | The reader's own project id and the six settings a website needs to reach it (Firebase lists them when the project is made), stored as repository secrets |

## What only Grant can do

In order. None of it blocks the building: until it is done the reader is
proven in the preview and against the test copy of Firebase (the
emulators), and the publish workflow does nothing.

1. **Choose the web address and buy it** (any domain seller). Tell a Claude
   session the address and the support email you want; it puts them in
   `config/orgs/reader.json` (`publicUrl`, `contactEmail`) in place of the
   `.example` placeholders.
2. **Make the reader's own Firebase project.** At
   console.firebase.google.com, Add project, named for the reader. Leave
   Google Analytics off (the reader has none, and the privacy page says so).
   Upgrade it to the pay-as-you-go plan (Blaze) with a payment card: file
   storage and the server functions need it. Then, in the Google Cloud
   console, Billing, Budgets and alerts, set a monthly budget with an email
   alert (anyone may sign up, so the alert is the brake on cost).
3. **Make its database and file store.** Firebase console, Build,
   Firestore Database, Create database, production mode; then Build,
   Storage, Get started. Pick the same place for both (a United States
   place, to match the privacy page). The rules are published later by the
   workflow; nothing to type here.
4. **Switch on Google sign-in.** Build, Authentication, Get started,
   Sign-in method: turn on Google. Keep the setting "One account per email
   address" (the default). When Firebase offers to upgrade Authentication
   to Identity Platform (Authentication, Settings), accept: the reader's
   sign-in guard needs it, and it costs nothing at a small size. Under
   Settings, Authorized domains, add the web address. Leave Email/Password
   off for now (step 10 says why).
5. **Connect the web address to the site.** Build, Hosting, Get started,
   then Add custom domain with the address; copy the DNS records the
   console shows into the domain seller's settings, and wait until the
   console says Connected.
   Then let Google's sign-in come back to that address: in the Google Cloud
   console for the same project, APIs and Services, Credentials, open
   "Web client (auto created by Google Service)" and add
   `https://<the address>/__/auth/handler` under Authorized redirect URIs.
   Without it Google's sign-in stops with "redirect_uri_mismatch".
6. **Give the repository the project's settings.** Project settings,
   General, Your apps, Add app, Web. Copy its six values into the GitHub
   repository's secrets (Settings, Secrets and variables, Actions):
   `READER_FIREBASE_API_KEY`, `READER_FIREBASE_PROJECT_ID`,
   `READER_FIREBASE_STORAGE_BUCKET`, `READER_FIREBASE_MESSAGING_SENDER_ID`,
   `READER_FIREBASE_APP_ID`, and `READER_FIREBASE_AUTH_DOMAIN` set to **the
   web address itself** (for example `reader.example.com`, without
   `https://`), not the `firebaseapp.com` one the console shows: Google's
   sign-in from a Home Screen app needs the site's own address.
   Add `READER_OWNER_EMAIL`: the email you sign in to the reader with (that
   one account gets 20 GB; everyone else 500 MB).
7. **Give the repository a key to publish with.** Project settings, Service
   accounts, Generate new private key. Paste the whole file as the secret
   `READER_SERVICE_ACCOUNT_JSON`, then delete the file from your computer.
   In the Google Cloud console, IAM, give that account (its address ends
   in `iam.gserviceaccount.com`) these roles: Firebase Hosting Admin,
   Firebase Rules Admin, Cloud Datastore Index Admin, Cloud Functions
   Admin, Firebase Authentication Admin, Artifact Registry Repository
   Administrator, and Service Account User. In APIs and Services, Library,
   turn on the Cloud Functions, Cloud Build, Artifact Registry and Cloud
   Billing APIs. (A Claude session can check these with you if a publish is
   refused: the refusal names what is missing.)
8. **Approve the privacy page's words.** Open `/privacy` in the preview, or
   read `src/reader/readerPrivacy.ts`. Change them as you want, then set
   `PRIVACY_APPROVED` to `true` there (or tell a Claude session your
   changes and that you approve). The page says "Draft" until then, and the
   reader will not publish.
9. **Publish.** Tell a Claude session that the steps are done. It checks
   them and runs the publish:

   ```bash
   gh workflow run deploy-reader.yml --ref main
   ```

   (the same as the Actions tab, "Deploy the reader", Run workflow). Before
   it publishes, the run checks steps 1, 6, 7 and 8 and says in plain words
   what is still missing. Once the secrets are set, every change merged
   into `main` that touches the reader publishes it again by itself; until
   then such changes publish nothing and stay green.
10. **Then switch on sign-in by email link.** Only after the first publish
    has finished: Authentication, Sign-in method, turn on Email/Password
    and, inside it, "Email link (passwordless sign-in)". The publish put up
    the guard that refuses a password; switched on before it, anyone could
    make a password account for someone else's address in between.
11. **Try it on a real iPhone and iPad**: add it to the Home Screen, sign
    in with Google from the icon, sign in with a link from Mail, add a PDF,
    mark it, and use Export everything once.
