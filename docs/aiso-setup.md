# AISO — one-time setup

AISO (the Atlanta International Symphony Orchestra) is the fourth deployment
of this codebase: `VITE_ORG=aiso`, its own Firebase project, its own Pages
site at **https://app.aisymphonyorchestra.org/** (published from the
`aiso-music-hub` repo's `gh-pages`). The steps are
the ones in `docs/new-org-setup.md` (the script) and `docs/demo-as-setup.md`
(the same by hand). This page is only what is different.

## What is different from the AS demo

- **It is a real orchestra, not a demo.** No fictional people and no "reset
  the sandbox". `scripts/seed-aiso-org.mjs` writes three docs: the owner's
  sign-in entry, one ensemble ("Orchestra") and the New Year's Concert on
  2027-01-03. The concert has no time or venue yet: it is an all-day event
  whose note says they are to be announced, to be filled in from the Hub.
  Re-running is safe: an existing owner is left alone, an address listed
  with another role is promoted to owner in place (its name and roles kept),
  and the ensemble and the concert go only into a Hub that has neither.
- **The project id is `aisymphony-hub`**, not a `-demo` id. People see it, as
  `aisymphony-hub.firebaseapp.com` in Google's sign-in window and in account
  emails, and a project id can never be changed. It is pinned in
  `REAL_PROJECT_IDS` in `scripts/setup-new-org.mjs`, in the seeder, in
  `deploy-rules.yml` and as the `.firebaserc` alias `aiso`.
- **The owner email is required and has no default.** Staff sign in with
  Google (players sign in with a password, by invitation), and the owner is
  the only role that can add staff, so a wrong address locks everyone out.
  The fix is to run **Seed AISO** again with the right address. The wrong one
  stays listed as an owner: the Admins screen never removes an Owner, so
  delete its document by hand (Firebase console, Firestore, `directors`, that
  address). See also "If the Owner cannot get in" below.
- **The Hub 2.0 look is on for everyone** (`hub2.forEveryone: true` in
  `config/orgs/aiso.json`, which also holds its colors). Nobody sees the
  stock look on screen, and the owner has no preview toggle.
- Secrets are `AISO_*`; the workflows are **Deploy AISO** (hourly at :50) and
  **Seed AISO**. AISO publishes no calendar feeds (it is members-only, and a
  feed file on Pages is readable by anyone), so the seven `ics` strings in the
  config are unused. If a feed is ever added, they freeze the first time
  someone subscribes.

## Setup

```bash
node scripts/setup-new-org.mjs aiso --dry-run --owner-email <address>
node scripts/setup-new-org.mjs aiso --owner-email <address>
```

The script stops once for the console step (enable the Google provider),
then seeds and deploys. Afterwards run **Deploy Firestore & Storage rules**
once from the Actions tab: until its rules arrive the new database denies
everything, and `/director` says "Couldn't verify your access".

Until `AISO_DEPLOY_KEY` exists, the hourly **Deploy AISO** run skips itself
with a warning ("AISO is not provisioned yet"). A run started by hand (the
setup script's) still goes red at the publish step, on purpose.

## Before launch

- [x] **Contact email.** `contactEmail` in `config/orgs/aiso.json` is the
      office's own address; error messages, the invitations and the Start
      guide print it.
- [ ] **The owner's sign-in address**, one that can complete a Google
      sign-in, for `--owner-email`.
- [ ] **Final logo files.** The nine `public/aiso-*` files (logo, mark,
      favicon, icon.svg, icon-192, icon-512, icon-maskable-192,
      icon-maskable-512, apple-touch-icon) are placeholders: regenerate them
      under the same names. Keep the logo a PNG no taller than 1.43 times
      its width (a taller one fails `scripts/qrkit-flyer.selfcheck.mjs` in
      the school's deploy), and the maskable art in the middle two thirds.
- [ ] **Enable the Google provider** in the Firebase console
      (Authentication, Sign-in method). The script waits for this.
- [ ] **Player sign-in, uploads and Hub email need Blaze and three
      functions** (#member-sign-in in CLAUDE.md): a Storage bucket in
      `us-central1`; Email/Password on (email link off, enumeration
      protection on); App Check with its key in `AISO_RECAPTCHA_SITE_KEY`;
      the Trigger Email extension with an
      `extensions/firestore-send-email.env.aisymphony-hub` of AISO's own sender;
      then the functions (below, "Functions and rules"); then
      `features.googleConfirm: true` in `config/orgs/aiso.json` (done). Phone
      alerts on AISO are the players' own, turned on from their page; staff
      have none.
- [ ] **Someone reads `contactEmail`.** A player's message or request emails
      that inbox (no message text, only who wrote and a link to the Admin
      Panel), at most once every two hours per player, messages and requests
      together. It is the only signal the office gets outside the Hub. The
      last 25 of the Hub's 300 emails a day are kept for these alerts, so
      broadcasts cannot use them up. Gmail's own daily limit also counts the
      invitation emails, which the Hub counts separately, so on a heavy
      invitation day Gmail can still refuse one.

## Publishing the site by hand (Nov 2026; a fallback since Dec 2026)

Since 2026-12-03 the **Deploy AISO** workflow is on `main`. It builds `main`
hourly at :50, and on `gh workflow run deploy-aiso.yml --ref main`, into the
`aiso-music-hub` repo's `gh-pages` (`app.aisymphonyorchestra.org`). **Ship AISO
work by merging `claude/aiso` into `main`.** A publish by hand is overwritten
by `main`'s next run, so the steps below are only for a workflow that cannot
run, and only from a tree that has all of `origin/main`: a publish from an
older checkout silently rolls back everything after it.

The steps, checked by rebuilding the then-live commit (`ea7f4bd`) and matching
the published files byte for byte:

1. A clean worktree at the commit to publish, with all of `origin/main` in it.
2. Remove from `public/` the files a plain build would publish that AISO does
   not: the other orgs' icons and fonts (`asyo-*`, plain `icon-*`,
   `apple-touch-icon.png`, `favicon.svg`, `nwsa-*`) and the school's files
   (`campus-map.jpg`, the flyers and PDFs, `hub-launch-*`, `screenshots/`). Do
   NOT remove `manifest.json` or `404.html`: the build rewrites both for AISO.
   Removing them BEFORE the build is what keeps them out of `sw.js`'s precache.
3. Build with `VITE_ORG=aiso` and AISO's Firebase web config
   (`VITE_FIREBASE_*`, the six keys in `.env.local.template`, from
   `firebase apps:sdkconfig web --project aisymphony-hub`), plus
   `VITE_RECAPTCHA_SITE_KEY`. Build into the DEFAULT `dist/`: the org step that
   writes AISO's `manifest.json` and `404.html` writes there and nowhere else,
   so `--outDir` elsewhere ships the school's.
4. `node scripts/csp.selfcheck.mjs` against that `dist/`.
5. Replace the `gh-pages` checkout's files with `dist/`, keep `CNAME`
   (`app.aisymphonyorchestra.org`), commit "Deploy AISO from <sha> (...)",
   push, and wait until the live `index.html` names the new `assets/index-*.js`.

## Functions and rules

Functions ship with the **Deploy AISO functions** workflow
(`deploy-functions-aiso.yml`, started by hand from the Actions tab or with
`gh workflow run deploy-functions-aiso.yml --ref main`; it refuses to run
from any other branch). It runs the rules
checks and the functions self-checks, builds with
`node functions/build-org.mjs aiso`, and deploys with
`firebase deploy --config firebase.aiso.json --only functions` as the
`AISO_SERVICE_ACCOUNT_JSON` service account. That account needs the roles a
functions deploy needs (Cloud Functions Admin, and Service Account User on
the runtime account); if the run is refused for a permission, add the role it
names in the Google Cloud console and run it again.

By hand, the same thing is `firebase deploy --config firebase.aiso.json
--project aisymphony-hub --only functions` (or `--only firestore:rules`), never
the default `firebase.json`, whose predeploy builds the school's functions.
After any `firestore.rules` change, run `node scripts/gate-rules.mjs` first:
AISO deploys the generated `firestore.aiso.rules`.

The **Require Google ties** workflow (from `main` only) takes a project: pick `aisymphony-hub`
to switch AISO's requirement (it uses `AISO_SERVICE_ACCOUNT_JSON`). Only
staff entries count toward "everyone is confirmed": players sign in with a
password and are tied by their invitation.

## If the Owner cannot get in

The Admins screen never removes an Owner or resets the Owner's own Google
record, on purpose. Two cases:

- **The Owner's Google account changed** (or the Hub says a different Google
  account is on file): run **Require Google Ties** from the Actions tab, from
  `main`, with mode **clear-owner** and project **aisymphony-hub**. It clears
  the record on the Owner's entry and nothing else, works with the
  requirement on, and its log names nobody. The Owner then signs in and
  confirms again. More in `docs/google-binding.md`, "If someone is stuck".
- **The Owner's address is wrong** (the seed named the wrong one): run **Seed
  AISO** again with the right address, as above.

Never fix an Owner through *Fix One Field*: it refuses `directors`.

## The personnel sheet (once per workbook)

The Hub and the personnel manager's Google Sheet keep each other up to date
(#aiso-personnel in CLAUDE.md; the design and its limits are in
`docs/aiso-personnel-screen.md`, "Step 4").

1. Turn on the Google Sheets API for `aisymphony-hub` (Google Cloud console,
   one click). **AISO console settings** line 13 shows who can edit each
   linked workbook.
2. Share the workbook (Editor) with the Hub's service account,
   `aisymphony-hub@appspot.gserviceaccount.com`.
3. Link each concert's tab in the Hub: Admin Panel, Personnel, the concert,
   More, "Google Sheet" (paste the tab's address). Tabs are linked only here,
   never from the sheet.
4. In the workbook, signed in as the account that owns it: Extensions, Apps
   Script, replace what is there with `docs/aiso-sheet-sync.gs`, Save, reload
   the sheet, then AISO Hub, Turn on sync, and allow it. If Google says
   "unable to open the file", open the workbook in a browser window signed in
   to that one account only.
5. Whenever `docs/aiso-sheet-sync.gs` changes, paste the new file over the
   old one and run AISO Hub, Turn on sync, once more.

If the sheet stops syncing, the link's status line on Personnel says why
(the Sheets API off, the sheet not shared, no spreadsheet at that link).

## Posting and replacing parts

Parts are posted from a finished Bottega set (a folder of PDFs with its
`manifest.json`), never through the Hub's screens:

1. `node scripts/ingest-bottega-set.mjs "<piece>/final" --dry-run` checks the
   set offline: every file present and unchanged since the manifest, the
   licence, and every part at most 9 MB (the most a player can be sent; scan
   a bigger one smaller). Rental and cc-by-nc parts never upload. It also
   refuses a label that skips a chair: "Clarinet 1-3" is chairs 1 and 3 to the
   Hub, so with no "Clarinet 2" part that player gets nothing. Split the file
   when each player has their own page; write "1-2-3" when they share the staff.
2. The same command with `FIREBASE_SERVICE_ACCOUNT_JSON` set and no
   `--dry-run` posts it. It needs the card to exist already (Library,
   Repertoire, Add Piece) and to have no parts. It prints how many roster players each part
   reaches by their seat and refuses a part nobody gets: fix its label in the
   manifest to the instrument as the roster spells it, or run again with
   `--unmatched` and give the part out on Personnel, the concert, Parts.
3. `node scripts/member-parts.mjs check "<piece>/final"` reads it back.

To **replace** parts players already have, run `node scripts/member-parts.mjs
clear "<posted set folder>"` (it takes down exactly what that folder posted,
and Storage keeps a deleted file 7 days), then post the new set. Keep each
part's label; a new label is a new part to the player page and to
`newzik-sync`. `node scripts/newzik-sync.mjs <concert event id>` then brings
Newzik in line: it uploads missing parts, replaces any whose file changed,
and reads every file back.

**Heavy scans are flagged, not changed** (#part-budget). A scanned part that
is big turns slowly and can close the Hub on a phone or tablet on stage. The
ingest command (dry run and real) prints `HEAVY, posted as it is` for each
part over the budget, and "(replace)" beside a posted part says the same
after it replaces it. The budget is 500 KB a page, and 12 megapixels for
the largest page picture (a Letter or A4 page at 300 dpi is under 9). The
part is still posted exactly as it is: the Hub never shrinks or re-encodes a
part, because the file's `sha256` is what players' saved copies and marks
are matched to. To fix one, scan it again at 300 dpi in black and white (or
export it smaller) and post that. The 9 MB limit above is separate: over it
a part is refused.

## After a concert: the cleanup

**AISO after-concert cleanup** (Actions tab) deletes the player data the Hub
no longer needs (#aiso-retention in CLAUDE.md; the full list is at the top of
`scripts/aiso-after-concert.mjs`).

1. **Pay everyone first, or void what will not be paid.** A contract on a
   finished concert that is neither paid in full nor void is kept, and it
   holds that concert's sheet tab open. The run's log says how many.
2. Run it with **through** = the date of the last finished concert and
   "apply" unticked. That is a preview: it prints counts only and changes
   nothing.
3. Read the counts, then run it again with "apply" ticked. It first saves a
   copy of the contracts, payments, roll and roster in the project's own
   Storage, `exports/after-concert-<date>-<time>.json`, which only the
   Firebase console opens (Storage, `exports/`); it is kept four years, for
   taxes. Then it deletes.
4. **"1099s filed"** stays blank until that year's 1099 forms are filed.
   After filing, run it once more with that year: only then do that year's
   paid contracts, their payments and the payees' mailing addresses go.

**Players' own marks on their parts are kept.** No concert ending deletes a
mark a player drew in the reader. A player's marks go only after the player
is off the roster and has written no mark for 400 days, so someone who
comes back within that time can have them again (`docs/reader-markings.md`,
Retention).

**There is no undo.** The copy in `exports/` is the only record of what was
deleted, and nothing puts it back into the Hub. A finished concert's sheet
tab is unlinked when its concert closes; the tab itself is never emptied.

## Console settings (Dec 2026)

The **AISO console settings** workflow (`aiso-console-settings.yml`, from
`main` only, AISO's own key) reads the project's console settings and prints
their state: reCAPTCHA for email sign-in (1), email enumeration protection
(2), the password policy (3), whether the browser may make new accounts (4),
`localhost` in the authorized domains (5), App Check enforcement and the share
of verified requests (6), Owners, Editors and service-account keys (7), what
`AISO_DEPLOY_KEY` opens (8), TTL on `expireAt` (10), the 4-year rule on
Storage `exports/` (11), and who can edit each linked workbook (13). Leave
"apply" blank for that preview. To set some, list their numbers: only
`1 2 3 5 10 11` can be set, and 1 is set only on a project already on
Identity Platform, and 3 always writes "force change at sign-in" off and
refuses a live policy with any rule beyond a length. Names, addresses and key
ids go to `serverConfig/consoleSettings` (Firebase console, Firestore), which
only the Owner can read: a preview writes its field `preview` and an apply its
field `apply`. The log prints states and counts. A part the key may not read
says which role it needs, and fails the run when it holds a number asked
for. The numbers and the reasons 4 and 9 are never set here are at the top
of `scripts/aiso-console-settings.mjs`.

The SMTP login (9) cannot move into a secret: the Trigger Email extension
keeps it in `SMTP_CONNECTION_URI`, a plain setting, and only the password is a
secret (it already is). To keep it out of this repo from now on, AISO's
extension would have to be managed in the console only: delete the
`"extensions"` block from `firebase.aiso.json` and the file
`extensions/firestore-send-email.env.aisymphony-hub`, change the extension
only in the Firebase console (Extensions, Trigger Email from Firestore,
Manage, Reconfigure), and never run `firebase deploy --config
firebase.aiso.json` without `--only` (with no extensions listed, a full
deploy offers to delete the installed one). The login stays in this repo's
history either way, and without the SMTP key it sends nothing.
