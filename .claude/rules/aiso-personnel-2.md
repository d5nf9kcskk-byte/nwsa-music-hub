---
paths:
  - "src/director/personnel/**"
  - "functions/src/sheet*.ts"
  - "functions/src/equipmentTally.ts"
  - "src/shared/sheetQuiet.ts"
  - "src/shared/memberView.ts"
  - "scripts/aiso-*.mjs"
  - "scripts/sheet-*.mjs"
  - "docs/aiso-sheet-sync.gs"
---

# AISO personnel, sheet sync and after-concert cleanup (2 of 2)

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## After a concert: save a copy, then clear (Dec 2026, #aiso-retention, personnel orgs)

Grant's call, 2026-12-06, changed 2026-12-11 for the 1099s ("Yes, keep
them"). `scripts/aiso-after-concert.mjs` (*AISO after-concert cleanup*
workflow, `--through <last concert date>`, optional `--1099s-filed <year>`)
is the ONE place player data leaves the Hub. Preview by default; `--apply`
saves the copy first and deletes only after reading it back.
`aisymphony-hub` only.

- **A player's own marks on parts are kept** (#reader-markings). The run
  deletes `markings/<player>/...` (marks, and settings for a part) only once that player's roster
  row is gone (removed by a run, or deleted in the app) AND the newest of them is over `KEEP_MARKS_DAYS` (400) old (#reader-retention): do not make it delete with the row again, and do not let a mark with no time on it count as old; `partFetches/<player>` goes with the row at once; staff marks (`staff:<uid>`) are never deleted here.
- **The copy lives in the project's own Storage** (`exports/`, which no rule
  matches, so only the console opens it): every contract and payment (kept
  four years for taxes), the roll, and the roster with email, phone, W-9
  status and union local. Never in this repo or an Actions artifact, and the
  log prints counts only (personnel ids can be name slugs).
- **Kept until the year's 1099s are filed.** AISO pays contractors and sends
  1099-NEC forms by Jan 31. A contract stays while any payment on it falls in
  a year not marked filed, or while it is not Void and not paid in full
  (payments reaching `contractTotalCents`, the sheet's and the Personnel
  card's own test, so part paid is kept); its payments stay with it. Such a
  contract on a finished concert holds that concert's tab open, and the run's
  log says how many, and to pay or void them. "Filed" is `--1099s-filed YYYY` (that year and every year
  before), given on a run after filing, NEVER guessed from the date; it is
  refused for this year or later. Anyone the Hub still holds a contract or a
  payment for keeps their roster row, email and mailing address. An Inactive
  player kept for a 1099 loses only their sign-in entry, account and
  emergency and pay fields.
- **A season contract with no end date (none, or blank) is never deleted**,
  nor its payments. "Done" for a season contract means a real end date on or
  before `--through`.
- **The date is bounded**: `--through` after today (Georgia) or more than 7
  days after the last concert on or before it is refused, so a typed year
  deletes nothing.
- **A concert's sheet tab is never emptied** (#aiso-personnel step 4 syncs it
  both ways). A finished concert stays open, its tab linked and its
  concertPersonnel and every contract that calls it kept, until all of those
  contracts can go. Then the cleanup deletes its `sheetLinks` entry FIRST,
  waits until no pass holds `signInLocks/sheet__<linkId>`, deletes its
  `sheetState`, and only then the rest. No pass writes that tab again. Proved
  in `sheet-push.emulator-proof.mjs` §14.
- **Deleted**: settled contracts and their payments; the roll of finished
  services; concertPersonnel of closed concerts; office messages, requests,
  broadcast records and finished mail up to the date; emergency contacts and
  pay method/handle of every kept player, and the address of anyone the Hub
  holds no contract or payment for; Inactive players whole when nothing is
  kept for them. An Inactive player still on a concert to come is held back
  whole. Also Contact form messages (`parentMessages`) up to the date,
  one-at-a-time sign-in claims (`signInLocks`) older than a day, and every
  kept player's `contacts.extra`. A player request still waiting, or about a
  service still to come, is kept. A removed player's sign-in account is
  deleted before their `passwordSetup`, `loginEvents`, `activityLog` and
  `directors` entry (`applyPlan`'s `deleteAccounts`), so a failed account
  delete keeps all of them for the next run; `auth/user-not-found` counts as
  deleted. Every Inactive player's `pushSubscriptions` records go when the
  run removes their sign-in (read by `personnelId`, deleted after the
  accounts and before the entries).
- **Kept**: Contracted and Sub list players and their sign-ins, music, parts,
  events, chat links. Its `--selfcheck` pins all of it.

## The office on a phone (Dec 30, 2026, #phone-office, #one-chair-editor)

Grant sent the Assign sheet cut off at the left of his iPhone, page arrows
over it and Save out of reach: "the admin view is not as clean as the
musician view. Any ux/ui improvements or changes to one part should show up
for all!"

- **One chair editor** (#one-chair-editor): `ChairRow.tsx` (its rules in
  `chairRow.css`) is the row and the editor under it, for a principal
  (`SectionChairs`), the reader's Assign (`OfficeParts`) and Personnel's Parts
  tab (`PartsView`). It opens in the list, never as a sheet over it.
- **Never open a `position: fixed` sheet inside a small scroller that has a
  position or a z-index.** iPhone Safari paints it cropped to that scroller;
  Chrome draws it whole, so only the iOS Simulator shows it. The parts reader
  opens from `<body>` where the page itself sits in a scroller: the Music
  Library, Repertoire, and the player page in Player view (`overPage`).
- **The reader's page arrows are `z-index: 1`**: over the page, under every
  box that opens from the foot. A new box there is never below 1.
- **A post has one mark and one body** (`src/shared/PostText.tsx`): the player
  page, the office's Today and Announcements all draw it.
- **AISO's phone rules live in `personnelLook.css`, by part and not by
  screen**: a box to type in is 16px on a touch screen (a smaller one makes an
  iPhone zoom the page), what is tapped is 44px, a bar that stays while the
  page scrolls under it is solid (`--hub2-surface` or `--hub2-bg`, never
  `--dir-surface`, which is glass). A new kind of box, button or bar joins
  those lists.
- **On a phone the whole player card scrolls**; its tabs and its close button
  stay. Do not put anything else above the tabs outside the scroll.
- **`.dir-content` has no bottom padding.** The last 8px is its `::after`:
  padding lifts every bar pinned to the bottom and the page shows beneath.
- **At 375 to 480px "Player view" stands on two lines** beside the page name,
  and the player page drops its logo and stacks "Sign out", so names read
  whole.

Pinned in `personnelStaffLook.selfcheck.ts`, `partAssignment.selfcheck.ts`
9c and `playerPage.selfcheck.ts`.

## Lists and export (Dec 31, 2026, #personnel-lists)

Grant: "list of all personnel and their promised payment. This should be one
of many possible sorting and export options." `personnel/personnelLists.ts`
(pure) says what every list holds; `PersonnelReports.tsx` shows it in the place
of the cards; `listPdf.ts` makes the PDF and loads only when wanted.

- **A new list is one entry in `LISTS`.** The page, the PDF, the CSV, Copy,
  Share and Print all come from the one `buildList()` answer. Never build a
  way out by hand.
- **Promised pay never shows one mixed total.** Agreed and signed, sent and
  not signed, and not sent are three subtotals. A contract that covers more
  than one concert keeps its full amount, says what it covers and has its own
  subtotals: the Hub holds no split, so never work one out. "No total yet" is
  words and a count of people, never $0. "Left" is blank until
  `takesPayment()`.
- **Each contract that is not Void counts once**, by id. On the whole roster
  the list says it is what the Hub still holds, since the cleanup deletes.
- **No money owed is ever hidden.** On a concert a person's row is
  `contractFor`, and any other SIGNED contract for that concert has a row too.
  Someone archived or gone from the roster who holds a contract is listed and
  counted in the heading. Money paid on a void contract is said in Notes.
- **It is a page, not a drawer, so the menu works over it.** Leaving by the
  menu calls `leaveOverlays()`; the plain unregister would pop the new page.
- **Who it is about**: the ticked players, else everyone on the screen. It
  says so on the page and in every file.
- **A list with pay, phones, addresses or attendance is `private: true`**,
  which puts "Keep this private" on the page and in the file. The bookkeeper's
  file and the roster file keep their exact old columns (`plainFile`).
- **Every cell that leaves goes through `csvValueEscape`** or its twin for
  Copy. Never log a cell.
- **A name Helvetica cannot write is drawn as a picture** from the device's
  own fonts, with hidden plain words under it so it can be searched. Never
  `drawableText` alone: it drops letters.
- On a phone the columns marked `under` stand below the name, so an amount is
  never off the edge.

Pinned in `personnelLists.selfcheck.ts`.
