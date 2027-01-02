---
paths:
  - "src/director/personnel/**"
  - "functions/src/sheet*.ts"
  - "functions/src/equipmentTally.ts"
  - "functions/src/partRename.ts"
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

## Personnel's one row of controls (Dec 31, 2026, #personnel-view)

Grant asked for a much cleaner Personnel screen: the filters in one menu, and
what can be put away put in menus. "Clarity and similarity of look are
paramount."

- **One row**: the concert, a search, View, Export, More (someone who only
  looks has What the words mean in place of More). A new tool is a line
  in More; a new way to narrow the list is a tick in View. Never a new button,
  chip, tile or side panel on the page.
- **The player card closes on Back** and saves the box being typed in first.
  A contract or form opened over it closes first, then the card, then Back
  leaves Personnel. Pinned in `concertRoster.selfcheck.ts`.
- **Take Roll opens the call it was asked for**, however far off: Today and
  Who's Out hand over its day too (`date`), and the list reaches back or ahead
  to it. The other days are in the fold Other dates.
- **One menu** (`PersonnelMenu.tsx`): a small card under its own button, never
  a sheet from the side. Escape, a tap outside or Tab past the end closes it,
  and Escape gives focus back to the button. A tick keeps it open; a round mark
  or an action closes it.
- **The rules of View are in `concertRoster.ts`** (`PersonnelView`,
  `inView()`): any of the ticks in one group, and every group that has one.
  Who a tick finds is `playerIs()`; which cards stay is `shownSections()` (a
  section with nobody in it stays until a "Show only" is ticked). People are
  counted once, though a player who doubles has two rows (`countPeople()`).
  Open chairs counts sections. Another concert starts with everyone shown.
- **What View hides is always said**: the number on View, and "Showing 5 of 27:
  ..." with "Show everyone" above the players (`viewLine()`). A search with no
  tick is said by its own box.
- **A problem is on the page, never only in a menu**: a sheet problem, emails
  to confirm (until all of those players are what is shown), a load error. With
  its box shut, `SheetLink` draws only `sheetSays()`: a problem, a sheet gone
  quiet, notes on its rows, and everything a good pass's note says after its
  counts (a voided contract, rows put back). The counts end with "on the tab.",
  in `sheetNotes.ts` too; keep them so.
- **A button that goes away when pressed hands the focus on** (`focusOn()`).
  iPhone Safari gives a tapped button no focus, so the menu's wrapper has
  `tabIndex={-1}`: without it every tick closed the menu and was lost.
- **The sign-in choices and the invite number are the Owner's and Admin's**
  (`showChoices(concert, office)`), and so is the Google Sheet in More. The
  Personnel role sees no empty heading.
- **"+ Add player" goes away only when a section is known to be full**; the
  count at the right of the heading opens the chairs needed, with "Add player"
  beside it.
- **An empty section comes off a concert with "Take off this concert"** on its
  card (#empty-section, Jan 2027; `comesOff()`): nobody seated, no chair count
  typed, and never the last section. It writes `sections` alone, and "Put it
  back", where the card stood, undoes it. On a sheet tab laid out in blocks
  (AISO's is the merged layout, which has none) a count still in the block's
  heading brings the section back at the next pass: clear it there too.

Pinned in `concertRoster.selfcheck.ts` 4a to 4c and `directorRoles.selfcheck.ts`.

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

## Select all, and ways to arrange people (Dec 31, 2026, #select-all)

Grant: "when selecting in any view you should be able to select all", and
grouped by section with "an alphabetical sorting option".

- **Ticks are people, never rows.** `ticks.ts` works on ids, so a player who
  doubles counts once and is emailed, invited or marked once. The bar is handed
  `chosen`, never the rows. Two people with one address get one invitation and
  the second is named (`sameAddress`).
- **One `TickAll`** for the screen, a card's heading and `ChairRow`. Part ticked
  is the box's own `indeterminate`, so VoiceOver reads it. It ticks who is
  SHOWN, and its words say so.
- **Nobody is acted on out of sight without it being said**: ticks outlive a
  search and a filter, the bar says how many are "not on screen", and each
  question says how many it is for and names everyone left out and why. Invite
  and Mark as sent, which the Hub does itself, name everyone in it too. Another
  concert clears the ticks. A new action on the bar asks the same way.
- **`arranged()` is the one answer for order.** It is a view: it writes no
  chair. A new word in `rowStatus()` goes in `CONTRACT_ORDER` or `PAY_ORDER`, or
  its people vanish from that arrangement (the self-check fails first).
- **The bar never scrolls and is not `overflow: hidden`**: More's card opens up
  over it, and iPhone Safari crops a card to a parent that scrolls. A long
  question scrolls inside `.pers-ask-words`.
- **Marking many as sent goes in batches of `SENT_BATCH` (15)**, a contract and
  its thread line together. The rules look up every player a line is written to,
  and Firestore allows 20 lookups to a batch: 20 players at once were refused
  whole. Asked of the real rules in `messages-rules.emulator-check.mjs`.
- **A run of invitations judges each person when their turn comes** (`latest`), so
  an email from the sheet that arrives halfway is not invited. One run at a time,
  even after leaving the screen (`inviteRunning`).
- **"Every call in these dates" stores no list** (`eventIds: []`). Storing
  today's calls would miss one added later. It is drawn only on a contract with
  an ensemble: without one, no calls ticked means none.

Pinned in `concertRoster.selfcheck.ts` 4d, `personnelStaffLook.selfcheck.ts` and
`directorRoles.selfcheck.ts`.

## First name and last name (Dec 31, 2026, #two-names)

Grant: "for name, it should be first name and last name so that we can sort it
by either or search by either."

- **Two boxes, one stored name.** `personnel.name` stays "Last, First":
  contracts, the sheet sync, the functions and the player page read it. Never
  store the halves. `parseName()` fills the boxes and `joinName()`
  (`importPlan.ts`) is the one way back; a new place to type a person's name
  uses both, and asks `nameRefusal()` before it saves.
- **One name only is the last name.** A last name of two words with no first
  name is refused: the stored name could not say where it starts.
- **The add row's list is "Last, First"**, and only a value with a comma counts
  as picked, so typing a first name never fills both boxes by itself.
- **The same person is the same displayed name** (`nameKey` in
  `PersonnelManager.tsx`), however it is stored.
- **Search is `nameFound()`**: every word typed, in any order, accents aside.

Pinned in `concertRoster.selfcheck.ts` 4e.

## Instruments are picked from a list (Dec 31, 2026, #instrument-list)

Grant: "the instrument name should be a dropdown list of all the instruments,
not just an open blank ... where something can be spelled incorrectly."

- **The list is `INSTRUMENTS` plus every instrument and double on the roster**
  (`instrumentChoices()` in `personnel/instruments.ts`). Nothing is stored for
  it, so there are no rules: an added name lasts while someone on the roster
  has it. Instrument and Doubles share it (`InstrumentFields.tsx`).
- **A built-in name must rank and match right** by `scoreOrderRank` and
  `partIsMine`, which the self-check asks of each. Do not add a name that
  fails; fix the table first (`scoreOrder.ts` is in the school's bundle).
- **What a person already holds is in their own list exactly as stored**, and
  saving something else never changes it. The import and the sheet still bring
  in any name.
- **A new name goes through `newInstrument()`**: a repeat picks the one there,
  a near one is asked about, a tax id, a number or two names at once are
  refused. Save is refused while a typed new one is not added yet.
- A section ("Violin I") is not an instrument: Section stays its own box.
- **On a phone the keyboard covers what is under the box**: Add is beside it,
  and "Did you mean" takes the focus, which puts the keyboard away.

Pinned in `concertRoster.selfcheck.ts` 4f.

## Every button holds its words (Dec 30, 2026, #button-fit)

Grant: "If a button has to be used it should change size based on the text."

- **One rule** in `personnelLook.css`, AISO only: on the staff side and the
  sign-in screen a button is as wide as its words, never wider than its row,
  and wraps between words. A height on a button is a least height
  (`min-height`), never a fixed one. Do not add `white-space: nowrap` or an
  ellipsis to a button. A new pill or tag joins that file's list of pills.
- **A plain picker cannot wrap**, so its options are short words; names go in
  `Pick` (#no-cut-words in `ui-conventions.md`, which holds for every word).
- **The office says "Signed by both"** (`contractPill`, `ROW_CONTRACT`). The
  stored value, the Google Sheet's words, the Countersign button and the
  printed signature lines stay "Countersigned".
- **A message preview** may end in "…", after two lines.
- **A `.dir-btn` told not to stretch** (`flex: 0 0 auto`) brings its own room
  at the sides, in a rule heavier than the look's own 10px (`hub2Staff.css`),
  or it looks like a ball.
- **Check with `node scripts/button-fit.mjs`** (six widths, every screen;
  `--dark`, `--long`, `--self-test`). By hand, not in CI.

## Phone numbers look one way (Dec 31, 2026, #phone-format)

Grant: "it should automatically format it once it's inputted so that all of
the phone numbers look the same."

- **`formatPhone()` in `personnel/phoneFormat.ts` is the one format**,
  "(404) 555-0101", an extension as "ext. 12". Zero imports. What is not surely
  one US number stays as typed: never drop or guess a digit.
- **Every save goes through `withPhones()`**: `savePersonnelContact` (folded out
  of the school's build), the fixtures' twin, and the importer's plan. A new way
  to write `phone` or `emergencyPhone` does too. Never `payHandle`.
- **The sheet**: a typed Phone is formatted on both sides in the same pass. Two
  ways of writing one number are equal, never a clash. A number both sides hold
  letter for letter is left alone, so nothing is rewritten in bulk by a deploy.
- **Dial and text with `withoutExt()`**, or the extension joins the number.

Pinned in `importPlan.selfcheck.ts`, `sheetPlan.selfcheck.ts` 6b and
`sheetTable.selfcheck.ts` 3b.

## The Executive Director looks and changes nothing (Jan 1, 2027, #executive-view)

Grant: "see a lot of the information, but ... can't edit any of the artistic
operations." A third scoped role beside Personnel and Librarian: stored
`executive`, on AISO's generated rules only (the school's files do not know it).

- **It reads** the seven paid-roster collections (`SEES_PAY` in
  `scripts/gate-rules.mjs`, and `concertPersonnel`) and every posted part
  (`readsParts()` in Storage). Never messages, requests, private marks, who
  fetched which part, the sheet link or the contract templates.
- **It writes nothing but its own sign-in receipt.** Never add it to
  `isPayroll()`. What any signed-in person may create (forms, messages, their
  reader's pens) is refused by `NOT_VIEW_ONLY`, and so is its own entry, name
  included: a new create open to every sign-in needs that clause.
- **`seesPayroll()` is who may look, `editsPayroll()` who may change** (and
  `assignsParts()` for parts). A new control on Personnel asks the second. A
  screen passes `edits`, and what cannot be changed is words, never a
  disabled box. An automatic write asks `looksOnly()` first.
- **A Cloud Function that takes staff names the levels it takes.** The one
  that takes anyone listed (`memberCalendar`, which makes a link) refuses
  `viewOnlyEntry()` before it does anything.
- **Its music opens view only** (`viewOnly`, the same as a player's study
  score): no Mark, Save, Print, Assign or layers; the reader's settings stay on
  the device.
- **Held with a level that writes, it has that level's powers.** The Admins
  screen never offers the two together.

Proved in `aiso-roles.emulator-check.mjs`, which sweeps every collection and
Storage path in the two rules files, so a new one is asked about by itself; a
create any sign-in may make is also read for the clause, since the sweep's small
record can be refused for its shape alone.
Pinned in `scopedRoles.selfcheck.ts`, `memberFeed.selfcheck.ts`,
`contractSheet.selfcheck.tsx` and `playerPage.selfcheck.ts`. Preview:
`/director?role=executive` in the AISO fixtures.

## A posted part is renamed by the server (Jan 2027, #part-rename, personnel orgs)

Grant, 2027-01-02: "There should be a way for me to change a part name, in
repertoire and from within my parts with the correct clearance." (A "Trumpet 2"
was really "Trumpet 2 & 3".)

- **Who**: an Owner, Admin or Librarian, the same people who may add a part
  (`writesOrchestraLayer()` in the app, the same check in the function). Two
  places: Repertoire, and My parts in Player view. Never on a player's own page,
  and never for the view-only level.
- **Only the name changes.** The file, its path and its `sha256` stay, because
  marks, layers and saved copies are kept by path. Never rename by re-posting
  under a new path.
- **The name decides who gets the part** (`partChairs()`), and two more records
  hold it: a concert's `partHolders`, and the share on a recording
  (`library/{owner}/recordings` and its `recordingShares` pointer, which no
  client can read). `renamePart()` in `functions/src/partRename.ts` moves all of
  them in ONE transaction, which is why this is a function (`replacePart` with
  the `X-Part-Rename` header) and not a write from the app. A new record that
  keeps a part by its name must be moved there too.
- The app sends the name it was showing (`was`). A part someone else renamed
  first is refused, and so is a name another part of the piece has.
- **A re-post keeps the Hub's name**: `ingest-bottega-set.mjs` and
  `member-parts.mjs` match a part by path and leave a name given in the Hub.
- Left as they are: a setlist keeps the name it was saved with, and
  `newzik-sync.mjs` matches by name, so a renamed part goes up to Newzik as a
  second file.

Proved in `recording-share.emulator-check.mjs`; pinned in
`passwordSetup.selfcheck.ts` and `playerPage.selfcheck.ts`.
