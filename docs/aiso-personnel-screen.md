# AISO Personnel: the concert screen and the sheet link (steps 1 to 4)

Approved by Grant on 2026-11-25 (option A, all six default answers). The plan
and its clickable mockup live outside the repo, in Grant's Hub App plan folder
(`2026-11-25_personnel-sheet-sync.html`). This file is the part of it that is
built here: the screen and the concert link. Steps 3 to 5 (the link to the
personnel manager's Google Sheet) came later; that they "come later and
need Grant" is history. Steps 3 and 4 are below, and setting up a workbook
is in `docs/aiso-setup.md`, "The personnel sheet".

Nothing about a real player is in this repo. The sheet's real names, emails
and fees stay in the sheet. Fixtures are invented people.

## The decisions this builds on

1. A player sees only their own fee and paid status. `memberView` is unchanged.
2. "Confirmed: Y" on the sheet is a BOOKING flag: they said yes to the date.
   It is separate from signing the contract, which stays the player's own act.
3. One sheet tab is one concert.
4. The sheet belongs to the AISO Google account, which is Grant's own. In
   step 5 Grant turns on sync while signed in as that account, so the sheet's
   installable trigger runs under the AISO account, not anyone's personal one.
   No one needs to grant him edit rights first. (Corrected 2026-11-25: an
   earlier "view-only" finding came from a browser signed in to a different
   Google account.)
5. The personnel manager gets the Director role. No new role, no rules change.
6. Taking a player off a concert voids that concert's contract (a draft is
   deleted). They stay on the roster.

## Step 2: the concert link

A concert is a `CalendarEvent` of type Concert. Who plays it is decided by
contracts, through `calledIds()` in `personnelOrder.ts`, the same answer the
service roll already uses. There is no second membership list.

What a concert needs that a contract cannot hold lives in ONE staff-only doc,
`concertPersonnel/{eventId}` (`ConcertPersonnel` in `types.ts`):

- `sections`: `{ name, needed? }[]` in the sheet's order. `needed` is the
  number the personnel manager types after the slash in "Violin 1 · 12/12". The seated number
  is counted, never stored. A section with no `needed` reads "chairs needed
  not set" (the sheet's Flute header has none).
- `saidYes`: personnel ids who said yes to this concert (decision 2).
- the usual `updatedAt` / `updatedBy` / `updatedByRole`.

The doc id must be a real event. Owner/Director only, exact key allowlist, no
public mirror, no member read (the same tier as every #personnel collection).
`scripts/personnel-rules.emulator-check.mjs` asks the real rules for every
field.

A concert with no doc still works: its sections are the sections of the
people it calls, then the rest of the roster's sections, in score order.

## Step 1: the screen

Personnel opens on the next concert. A picker switches concerts, or to the
whole roster. One row of controls (#personnel-view, 2026-12-31): the concert, a
search, View, Export and More.

- **Section cards** in the concert's section order, each with "seated/needed".
  Rows show seat, name, "no email" or "email to confirm" when it applies, and
  one line of words: contract, pay, said yes. Bold and in color means there is
  something to do.
- **View** is one menu of ticks. Show only: contract not signed; signed, still
  to pay; has not said yes; no email we can use; email to confirm; open chairs;
  and, for the Owner and Admin, not invited and invited, not signed in. Then the
  part of the orchestra. On the whole roster, which list: everyone, sub list or
  archived. On a concert, look at: players or parts. Any tick in a group counts,
  and every group with a tick must agree. A line above the players says what is
  being shown, with "Show everyone".
- **One line of numbers**: players, said yes, still to pay, and, only when they
  apply, not signed yet and contracts with no total.
- **On the page itself, never only in a menu**: a problem with the Google Sheet,
  the sheet gone quiet, a contract it voided, notes on its rows, and emails to
  confirm.
- **Add in place**: "+ Add player" under a section opens one row. Name, Tab,
  Email, Tab, Fee, Enter. The player is saved and the row stays open, empty,
  for the next one. A name that is already on the roster, once and only once,
  reuses that person (a sub joining this concert) rather than making a twin.
- **Player card** slides in from the side. Name, section and seat sit at the
  top. Tabs:
  - Info: email, phone, how we pay them, pay handle, said yes, Hub sign-in,
    and "More details" for the rest of the roster record.
  - Pay (staff only; the whole screen is): this concert's fee, the contract's
    extras and status, Mark paid / Undo.
  - Parts: the parts of this concert's pieces that `partIsMine()` gives them.
    Change section or seat and the list changes.
  - History: what the records already say happened (contract drafted, sent,
    signed, countersigned, voided; payments; last roster change).
    Field-by-field history, both sides of a clash, arrives with the sheet
    link (step 4), which is what writes it.
  Every field saves itself on Enter or when focus leaves it. Escape puts the
  old value back.
- Typed values go through the importer's guard (`refusedCell()` in
  `importPlan.ts`): a value shaped like a Social Security or employer id is
  refused and never stored.

The tools are in More: Take Roll, Add a person, Contract templates, Google
Sheet, Import a spreadsheet, and What the words mean. Lists and
export opens from Export.

### Arrange, and selecting many people (#select-all)

- **Arrange**, first in View: By section, A to Z by last name, A to Z by first
  name, By contract, By pay (the last two on a concert only). A to Z is one card
  of everyone; by first name it also writes the first name first. By section
  keeps chair order; By contract and By pay go by last name. In every
  arrangement but By section a player is one row, with each section and chair
  after the name. It changes the order on the screen and never a chair.
- **Select all** stands above the cards, and each card's heading has a tick for
  its own people. Both follow what is on the screen: "Select all 5 shown". Some
  ticked is a dash.
- **The bar over ticked people**: how many, Clear, Email, Text, Export, and More
  for Copy emails, Invite and Mark contracts as sent. Each asks first, and says
  how many it is for and who is left out and why. Invite and Mark as sent name
  everyone in it. Ticks stay through a search
  or a filter, and the bar says "6 selected (2 not on screen)". Another concert
  clears them.
- **Not invited, and named**: someone who signs in already, a contract still a
  Draft, an email from the sheet to confirm, no email, an address another player
  has, someone archived.
- On a contract with an ensemble, "Every call in these dates" is ticked while no
  single call is. It stores no list, so calls added later count.

### Lists and export (#personnel-lists)

It takes the place of the player cards; "Personnel" is the way back. Pick a
list, pick an order, look at it, send it: Share (plain words), PDF, CSV, Copy
(a table for an email or a spreadsheet) or Print. It is about the ticked
players when any are ticked, else everyone on the screen, and says which.

- Pay: Promised pay (opens first), Still to pay, Checks to write, Cost by
  section, Payroll for the bookkeeper (the old file, same columns).
- Concert day: Sign-in sheet, Seating list, Day-of call list, Attendance.
- People: Contact list, Names for the program, Sub list, Roster (the old
  file).
- To chase: Still waiting on, Open chairs, No W-9 on file.
- Year end: 1099s (Owner and Admin).

What changed from Reports: the payroll and roster files now follow the ticked
or filtered players, as every list does, and the page says so. A sub is marked
on the sign-in sheet, the day-of list and the sub list, not on the seating
list. An empty list cannot be sent.

A list with nothing to say here is left out. A new one is one entry in
`LISTS` in `src/director/personnel/personnelLists.ts`.

## Step 3: the Hub writes the sheet

**A registry of tabs, one engine, one adapter per kind** (Grant, 2026-11-25:
"each new tab syncs a new area of the back end"). `sheetLinks/{kind__concertId}`
(`SheetLink` in types.ts) says which tab feeds which part of the Hub:
`spreadsheetId`, `sheetId` (the tab's gid), `kind`, `concertId`, and the
function's status line `sync`. Only a registered tab syncs. A tab is bound by
its gid, never its name or position, so renaming a tab is harmless and moving
to the personnel manager's new tab is a change to one record ("Change tab" on
the Personnel screen: paste the tab's address, which ends in `#gid=`).

`functions/src/sheetPush.ts` is the shared ENGINE: find the tab by gid, read
it, ask the adapter for a plan, let the adapter save what the tab knew first,
send the edits in one batchUpdate, write the status. `ADAPTERS` holds one
kind, `concertRoster` (planner: `sheetPlan.ts`). No other kind is built; Grant
is choosing which areas come next (plan file §8). A new kind is an adapter
plus its name in the `/sheetLinks` rule.

Any write to the paid roster re-plans every registered tab; a registry write
re-plans its own tab, unless it only stamped the status line.

- **Two layouts**, columns found by heading words, never by letter (`fieldOf`,
  the importer's `fieldFor()` approach): section BLOCKS (Sheet1, checked
  against the copy, structure only: headings Part/Seat, Name, Email, Phone,
  Confirmed, Payment, Extra, Paid, Email 1, Category 2, then a header row per
  section with the section in column A and "seated/needed" under Part/Seat),
  or a FLAT table with a Section column. A tab with neither is refused, not
  guessed. Columns with headings the Hub does not know are never written.
- **Hub ID** goes in the first free column after the headings (L), hidden,
  with a warning-only protection. A row carrying one follows the Hub.
- **First meeting**: a row with no Hub ID is matched once, inside its own
  section, by email or name. The sheet fills what the Hub does not hold yet
  (email as typed, phone, seat, said yes), then the ID is written. A row the
  Hub cannot match is never touched.
- Written per player: seat, name (only when it is a different name, not just
  "Last, First" against "First Last"), email, phone, Confirmed (Y), Payment
  (the contract's total in dollars), Paid (the date, once fully paid). Extra,
  Email 1 and Category 2 of an existing row stay the sheet's.
- A player taken off the concert loses their row; a new one gets a row at the
  end of their section's block; a section with no block gets one at the end.
- Paid is now read from the sheet too: see step 4.
- Access: the sheet is shared (Editor) with the functions' service account,
  which takes a spreadsheets-scoped token from the metadata server. The status
  line on the link says what the last pass did, in counts only; nothing
  logs the sheet id or a cell.
- Proof: `functions/src/sheetPlan.selfcheck.ts` (both layouts; "a second pass
  is empty") and `scripts/sheet-push.emulator-proof.mjs` (the real engine
  against the Firestore emulator and a fake two-tab spreadsheet: bound by gid,
  a renamed tab still syncs, the unregistered tab is never touched). Rules
  cases for the registry in `personnel-rules.emulator-check.mjs`.

## Step 4: two-way sync, one document shown two ways (2026-11-26)

Grant, 2026-11-26: "an easy two-way sync, one updating the other on all
things, not just a few things, all things, and immediately." Built as below.

### What was wrong first

Linking the test copy said "The Hub cannot open the sheet" because the
**Google Sheets API was switched off** on the `aisymphony-hub` project, so
Google refused every request. The message hid that: it was printed for any
refusal. `sheetsError()` now names the cause: Sheets switched off (with the
link to turn it on), the sheet not shared (with the address to share it
with), no spreadsheet at that link, or too many requests. Google's docs
confirm 1st gen functions honour `?scopes=` on the metadata token, so the
token itself was fine.

### The ways it could be done, and the one chosen

From Google's own docs (Nov 2026):

| Way | How soon | What it sees | What it costs / needs | Verdict |
|---|---|---|---|---|
| Apps Script in the workbook, installable `onEdit` + `onChange` triggers, ringing a Hub function | seconds | typing and pastes (`onEdit`); rows and columns added or removed, sorts, new tabs (`onChange`: EDIT, INSERT_ROW, REMOVE_ROW, INSERT_COLUMN, REMOVE_COLUMN, INSERT_GRID, REMOVE_GRID, FORMAT, OTHER). NOT edits made by the API or another script ("Script executions and API requests don't cause triggers to run") | free; a gmail account gets 90 min of trigger time and 20,000 URL calls a day, 20 triggers per script. Paste once, press Connect once | **chosen** |
| Drive `files.watch` push notifications | not documented | only "the file changed": an empty body, no cells | a channel lasts one day at most, so a renewal job | no: no faster, more parts |
| Apps Script writing Firestore itself over REST | seconds | same as above | Hub credentials or rules for the script; the merge logic written twice, in two languages | no |
| Polling the sheet | as often as you poll | everything | Sheets allows 60 reads a minute per account | only as a 5-minute safety net |
| AppSheet / Connected Sheets | | | AppSheet has no Firestore connector; Connected Sheets is BigQuery only, read-only | not possible |

### How it works

- **A pass compares state, not events.** Every pass reads the tab, the Hub,
  and `base`: what both sides held after the last pass (`sheetState/{linkId}`,
  matched by no rule, so server only). For each cell, whichever side moved
  away from `base` made the edit; the other side is updated. So it does not
  matter what woke the pass or whether a doorbell was missed: the next pass
  sees every difference. Planner: `planSheetSync()` in `sheetPlan.ts`.
- **What wakes a pass**: any Hub write to the paid roster (the existing
  triggers), and the workbook's doorbell. The script
  (`docs/aiso-sheet-sync.gs`) posts to `sheetEdited` on every edit, paste,
  row insert or delete, and once every five minutes. It sends which workbook
  and which tab, and nothing else: no cell values, no ids, no times. The ring
  carries no sign-in (2026-12-10): all it can do is ask for a pass on tabs the
  Hub already registered for that workbook id. A workbook id no `sheetLinks`
  record names gets nothing done and nothing written, anything else a ring
  asks for is refused, and every ring gets the same answer at once, linked or
  not, and so does a ring the Hub could not record. The pass itself runs in
  the background (`sheetRingPass`, a trigger on `sheetRingQueue/`, five
  minutes at most), one at a time per lane, and each booked pass runs once.
  A ring for one tab: at most one pass every five seconds, a ring while one is
  booked or running only says one more is owed, and at most 500 a day per
  workbook (`sheetRingDays/`). The five-minute heartbeat rings for the whole
  workbook: its own lane, at most one pass every four minutes, never counted
  against the 500, so however the day's passes go, the sync never falls
  behind the five-minute rhythm. A row added or removed, or a sort, rings for
  the tab in front. Each stamp (`sheetRings/`) is a fixed handful of fields,
  so rings cannot make it grow. None of the three is matched by any rule.
  Logic: `functions/src/sheetDoorbell.ts`.
- **No echo.** The Hub's writes to the sheet go through the Sheets API, which
  never fires the workbook's triggers. The sheet's writes to the Hub do fire
  the Firestore triggers, so a pass records the commit time of each document
  it wrote and the trigger for exactly that write is skipped. Even an
  unskipped echo plans nothing, since both sides already agree.
- **Rows** are tied by the hidden Hub ID column. Moving a row inside its
  section changes nothing; moving it into another section's block changes
  their section.
- **Every synced column goes both ways**: Seat, Name, Email, Phone,
  Confirmed (said yes), Payment (this concert's fee), Paid, the section, and
  the "/needed" in a section's header row. Paid records a payment of what is
  still owed from two things only (Grant's call, 2026-12-11): a date in the
  last 12 months, up to today (no year means this year; a day after today is
  refused, never moved to another year), or yes, y, paid, x or a check mark,
  which mean today. Any other word is refused and the Hub's value put back.
  Clearing Paid is refused too: the sheet never deletes a payment, so a
  payment is undone in the Hub. A season contract's Paid is never paid or
  cleared from a concert's tab, and neither is the Paid of a contract that
  names another concert too (its own rehearsals do not count): one tab's
  Paid would pay the whole contract, so those are recorded in the Hub.
  Such a contract's Payment and Cartage are fixed on every tab too, since
  they are the whole contract's: change them in the Hub. Paid is read only from a row both sides have
  already agreed on: on a newly linked tab (often a copy of last concert's,
  carrying last concert's payments), a row matched for the first time, or a
  row typed or pasted in, Paid is put back and a typed-in player starts
  unpaid. Type it again once the row is tied to record a payment. On the
  first link of a tab that already carries Hub IDs (copied from another
  concert's tab), the Hub reads no status from it: a yes (Confirmed, or the
  green color) and a Declined row are that concert's answers. They are put
  back, nobody is booked or taken off, and the office sets them again to
  keep them. A copied Declined player keeps their row, repainted, even when it
  sits in another section (the Hub then asks for it to be moved, so the tab
  never lists them twice); a name on the said-no list, which is not a
  roster row, comes off the list and they get a new row in their section. A tab the
  office made by hand (no Hub IDs) is read on its first link, and once a
  tab is linked every row is read.
- **A row typed into the tab** is a player on the concert: someone on the
  roster with exactly that name joins (a sub), anyone else is a new roster
  player; either way with a Draft contract for this concert at the typed fee.
  A copied row gets its own Hub ID. A new section block becomes a section.
- **A row deleted from the tab** takes that player off the concert (a draft
  is deleted, anything else voided), never off the roster (decision 6).

### In the workbook: the menu, and the Hub tab (2026-11-26, changed 2026-12-10)

Grant's "Step 4 in the sheet" (below, Tab-per-area decisions), built:

- **Tabs are linked in the Hub, never from the sheet** (2026-12-10). The
  first build had an "AISO Hub, Connect this tab" window that asked the Hub
  through `sheetEdited` with the clicker's Google token. That is gone: the
  doorbell now carries no sign-in and only asks for a pass on tabs already
  registered. The menu's "Link a tab in the Hub" opens Admin Panel,
  Personnel, where "Link the personnel sheet" writes the
  `sheetLinks/{kind__concertId}` record by the tab's gid. The script declares
  `@OnlyCurrentDoc`, so it can open only the workbook it lives in, and the
  standalone mode (a `WORKBOOK` address) is gone with it.
- **What the app can link today**: a concert's players (`concertRoster`).
  The Musicians and Schedule kinds are allowed by the rules and synced by
  the engine, but no screen creates them yet, so a workbook that needs them
  has to wait for a Personnel screen that offers them.
- **Putting the script inside the workbook when Extensions → Apps Script
  fails** (the same several-accounts bug, "Page Not Found"): with the AISO
  account's Apps Script API setting on, a standalone helper can create the
  attached project through the Apps Script API (`projects.create` with
  `parentId`, then `updateContent`), sending `x-goog-user-project:
  aisymphony-hub` because a script's own default cloud project cannot have
  that API switched on. Done this way on the test copy, 2026-11-26.
- **The "Hub" tab.** After every pass the Hub rewrites one tab of the
  workbook: each connected tab, its concert, its last sync, what happened,
  and under it one line per row to look at ("Row 12: Seat takes a chair
  number, so the Hub put its value back"), numbered as the sheet reads after
  that pass. Never a cell's value. The rows come from the planner
  (`SheetEdits.problems`: refused values, clashes, a row it cannot place) and
  ride on the link's status as `sync.problems`. The tab is locked (only the
  workbook's owner can type in it) and found by a marker
  (`aisoHubStatus` developer metadata), never by its name: a person's own tab
  called "Hub" is never written over (ours is then "Hub status"), and ours
  may be renamed. API writes fire no trigger, so it never rings the doorbell.
- **Moving a link to another tab forgets the old agreement.** `linkChanged`
  (the registry trigger) deletes `sheetState` when a link's tab changes or
  the link goes. Before, Personnel's "Change tab" kept it, and the first pass
  on the new tab would have read every player missing from it as deleted
  there and taken them off the concert.
- **A first link keeps every row.** A row carrying the Hub ID of a roster
  player who is not on the concert now joins them when there is no agreement
  yet (a tab copied from last concert's), instead of being deleted from the
  sheet. Only a row both sides had agreed on, and the Hub then took off, is
  removed.

### Its real limits, in plain words

- **"Immediately" means a few seconds** each way: the script wakes, the Hub
  reads the tab and writes. Two people typing in the same cell within those
  seconds is a clash: **the later edit wins** (the sheet's time is the server's
  time of that tab's latest ring, one time for the whole tab; the Hub's comes
  from its records; a tie, or a tab that never rang, is the Hub's). Accepted:
  a ring at the moment of a genuine two-sided edit gives that clash to the
  sheet. The status
  line counts clashes.
- **Refused, and put back**: anything shaped like a tax ID, a word in Seat, a
  fee on a signed, void or season contract, and deleting the row of a player
  a season contract calls (take them off in the Hub).
- **Accidents are undone**: more than 5 rows vanishing at once come back,
  and a sort that throws players into other sections' blocks does not change
  anyone's section (their rows go back).
- **Extra, Email 1 and Category 2** are the sheet's own: the Hub has no place
  for them, so they are never read and never overwritten (a moved row carries
  them along).
- **The script runs as the account that turned on sync** (the AISO
  account), for everyone's edits. If that account loses access, or someone
  deletes the script, the sheet's edits wait until the next Hub change or
  until sync is turned on again. The Hub's edits keep reaching the sheet regardless.
- A gmail account's 90 minutes a day of trigger time is roughly 1,500 to
  3,000 edits a day.

### Setting it up (once per workbook)

1. Turn on the Google Sheets API for `aisymphony-hub` (one click in the
   Google Cloud console).
2. Share the workbook (Editor) with the Hub's service account
   (`aisymphony-hub@appspot.gserviceaccount.com`).
3. Link each concert's tab in the Hub: Admin Panel, Personnel, the concert,
   "Link the personnel sheet" (paste the tab's address).
4. In the workbook: Extensions → Apps Script, paste
   `docs/aiso-sheet-sync.gs`, Save, reload the sheet, then AISO Hub → Turn
   on sync, signed in as the AISO account, and allow it. When Google says
   "unable to open the file" (its bug when several Google accounts are signed
   in to one browser), open the workbook in a browser window signed in to the
   AISO account only. The script must live inside the workbook: it declares
   `@OnlyCurrentDoc`, so a standalone project cannot reach the sheet.
5. After the 2026-12-10 update, paste the new `docs/aiso-sheet-sync.gs` over
   the old one and run AISO Hub → Turn on sync once more. Until then the old
   script keeps sending its sign-in with every ring; the Hub ignores it.

Proven live on 2026-11-26 on Grant's test copy (a "Sync test" tab of three
made-up players, linked to a throwaway past-dated concert): an email typed
in the sheet was on the player's Hub card within seconds, a phone typed in
the Hub was in the sheet within seconds, and a tax-ID-shaped number typed
in the sheet was wiped and never stored.

Proof: `functions/src/sheetPlan.selfcheck.ts` (every rule above, and "after
any pass, a second pass changes nothing on either side") and
`scripts/sheet-push.emulator-proof.mjs` (the real engine against the
Firestore emulator and a fake Sheets server: both directions, echo skip, the
doorbell doing nothing for a workbook the Hub never registered, forty rings
leaving every document the same size, a clash won each way by the later edit,
refusals, row deletes, Google's refusals in words).
`functions/src/sheetDoorbell.selfcheck.ts` pins the doorbell: an unregistered
workbook or tab gets no pass and no write, every ring gets the same answer, a
ring that asks for anything else is refused, nothing a ring sends is stored,
one pass at a time per lane, each booked pass run once, the gap, the daily
ceiling, and the heartbeat's own uncounted lane.

## Doubling and cartage (2026-11-29, #doubling)

Grant, 2026-11-29: "there needs to be the possibility of have someone in 2
different sections ... [a piccolo player] is listed as Piccolo but she will
also double on flute for some pieces ... doubling can incur more fee. Also
cartage is another expense, like for harp, percussion ... Make sure it also
goes both ways." His answers on how the sheet shows it: a second row in the
other section; the doubling extra on that second row's Pay; a new Cartage
column; the doubling fee typed each time (no usual amount).

**In the Hub.** A player's roster section stays their first seat. On the
player card, "Also plays in" adds a seat in another section for THIS concert,
with its own seat number; the section card then lists them too, marked
"doubling", and the seat counts toward that section's chairs. They are still
one person in the totals at the top. The Pay tab has "Doubling on <section>"
per extra seat and "Cartage" for the concert; both are ordinary contract line
items (Doubling `double-<n>`, Cartage), so "still to pay" and the player's own
contract total already include them. Like the fee, they can be changed only
while the contract is a Draft or Sent. Taking a player off the concert takes
their extra seats too.

**Where it is stored.** `concertPersonnel.doubles`, one
`{ personnelId, n, section, seat? }` per extra seat (`n` = 2, 3, ..., never
reused while the seat exists). `src/director/personnel/doubling.ts` is the ONE
set of answers both the screen and the sheet function use.

**On the sheet.** The extra seat is its own row in that section; its Hub ID is
`<personnelId>#<n>` (a first row keeps the plain id, so every ID already on a
tab keeps working). Pay on that row is the doubling fee; Pay on the first row
is the playing fee (the contract total less the doubling fees and, when the
tab has a Cartage column, less cartage). Rules, pinned by
`sheetPlan.selfcheck.ts` §15 and the emulator proof (8b):
- Typing a name into a section where that person (already on this concert)
  does not sit makes a second seat, at the Pay typed on that row; never a
  second person. Their name twice in the SAME section is left alone. Someone
  new typed into two sections at once is one new player plus a second seat.
- Name, email, phone, status (color) and Paid belong on the first row. Typed on
  the extra row they are put back; changed on the first row they reach the
  extra row in the same pass.
- Declined (peach) on the extra row takes off only that seat. Declined on the
  first row, or the first row deleted, takes the player off with every seat.
- Deleting the extra row (block layouts) takes off only that seat and its
  doubling fee.
- **Cartage needs a column headed "Cartage".** Insert it right of Pay (Insert
  1 column right), so the chairs table beside the roster moves with it; a
  header typed into an empty column over the chairs table would read that
  table as cartage. Until the tab has one, cartage stays inside Pay, as before.

Found and fixed on the way: a player the Hub put back on a concert while their
row on a merged tab was still peach came straight off again; now the Hub
repaints that row (or, if it is in another section, clears its Hub ID and
gives them a new row). And a player's row pasted twice into one section used
to create a second person; it is now left alone with a note.

**The player's own parts** (2026-11-30, plan
`docs/superpowers/plans/2026-11-29-aiso-part-assignment.md` step 1). A
doubler's page now shows the second section's parts too, under "Also on
<section>", for that concert's pieces and at its rehearsals. `memberHome`
reads `concertPersonnel` with the Admin SDK and projects only the player's
own extra seats (`seats`: `eventId`, `section`, `seat`), never `saidYes`,
`sections` or anyone else's seat; the member still has no read on
`concertPersonnel`. `partsForPlayer()` in `src/shared/memberView.ts` is the
ONE answer for the player page and the staff card. An extra seat carries no
instrument, so a flutist doubling Piccolo seat 1 is not handed Flute 1 (the
staff card used to do that). Pinned in `memberView.selfcheck.ts`.

**Who plays which part** (2026-11-30, the same plan's steps 2 and 3).
Personnel → a concert → "Players | Parts". The Parts view lists each piece on
the concert, its parts in score order (no score), and who plays each one. Tap
a part to tick who plays it on that piece at that concert; "Back to the usual"
removes the change, and ticking exactly the usual players stores nothing.
- Stored as `concertPersonnel.partHolders`: `{ pieceId, label, personnelIds }`
  per changed part, keyed by the part's label. Each entry REPLACES the usual
  holders of that one part (`[]` = nobody). Owner/Director only; the rules
  allow the key as a list of at most 600 (rules cannot look inside the list).
- A change never adds anyone to the concert (contracts still decide). An
  entry naming someone with no contract on the concert is ignored and shown
  as "not on this concert"; a change for a label the piece no longer has is
  never applied and is offered for removal.
- The player is told only what touches them: `memberHome` projects
  `partChanges` (`eventId`, `pieceId`, `label`, `mine`) for changes that give
  them a part or take away one of their usual parts. Never anyone else's id.
  A part they hold only by a change shows "Assigned for this concert". No
  email (Grant's call).
- Not in the Google Sheet (Grant's call): the sheet sync never reads or
  writes `partHolders`.
- `partsForPlayer()` decides for the player page, the staff card and the
  Parts view alike; `personnel/partAssignment.ts` is the view's arithmetic,
  pinned by `partAssignment.selfcheck.ts`, which also checks the view and the
  card agree for every player.

## Musicians and Schedule tabs (2026-11-26)

Grant asked on 2026-11-26 to start the next two areas, and decided how they
behave the same day. Both are a FLAT tab: one row per Hub record, one column
per field, the same hidden Hub ID column and the same three-way rule as the
concert roster (whichever side moved away from what both last agreed made
the edit; both moved = the later edit wins). Planner:
`functions/src/sheetTable.ts` (pure, both tabs' columns as `TableSpec`s);
Hub side: `functions/src/sheetAreas.ts`; engine: `sheetPush.ts`, unchanged
in shape (`ADAPTERS` became `areaFor()` beside the concert roster).

- **Musicians** (`sheetLinks/musicians__roster`, one tab for the
  orchestra): every person on the roster, Contracted, Sub list and Inactive.
  Columns, found by their heading words: Name, Instrument, Section, Seat,
  Status, Email, Phone. Nothing from the pay tier (notes, how they are paid,
  the pay handle) is ever read or written. **A deleted row comes back**
  (Grant): a player leaves by setting Status to Inactive, never by losing
  their row, because their contracts point at them. A row typed in is a new
  player, Contracted unless the row says otherwise, on the orchestra.
- **Schedule** (`sheetLinks/schedule__2026-27`, one tab per season). **A
  season is Aug 1 to Jul 31** (Grant), named like "2026-27". **Every event**
  dated in it is on the tab (Grant): concerts, rehearsals, sectionals and
  the rest. Columns: Date, Start, End, Title, Type, Location, Status. Dates
  and times are written as real Sheets dates and times ("Sun, Dec 13, 2026",
  "7:30 PM"), so the tab sorts; typed "Dec 13", "12/13", "7pm" are read, and
  a date with no year takes the season's. **A deleted row makes the event
  Cancelled** (Grant), and the row comes back reading Cancelled; typing
  Scheduled into Status brings it back. Every sheet edit that moves a date,
  time, room or status leaves the app's own change receipt
  (`changeReceipt()`, imported from `changePlan.ts`), which keeps what the
  event said before. (Written when "Back to normal" was planned here; AISO
  has no Change a Day, so no screen offers it.) A row typed in is a new event (Rehearsal and Scheduled unless
  the row says otherwise) on the orchestra. An event deleted in the Hub
  loses its row; one moved into another season moves to that season's tab.
- **Both**: an EMPTY tab is filled by the Hub, headings first. A row
  without a Hub ID is matched once (by name; by date, start and title); a
  row matching two records, or repeating one already on the tab, is left
  alone and listed. Refused and put back: a tax ID's shape, a word in Seat,
  a status or type the Hub does not have, a date outside the season, a time
  it cannot read. More than 5 rows vanishing at once is an accident: they
  come back and nothing changes in the Hub. Columns the Hub does not know
  are never read or written.
- **What wakes a pass**: the same doorbell, and any Hub write to the roster
  (Musicians) or to `events` (Schedule; a new trigger, `sheetPushEvents`).
- **The sheet's Connect window** (removed 2026-12-10, see "In the workbook")
  asked what the tab is (a concert's players, Musicians, a season's
  Schedule); a concert asked which concert, a Schedule which season, and
  Musicians nothing. No Hub screen offers Musicians or Schedule yet. The Hub
  tab names each ("Musicians: the roster and sub
  list", "Schedule: the 2026-27 season (Aug 1, 2026 to Jul 31, 2027)").
- **Rules**: `/sheetLinks` takes one shape per kind (the doc id must be
  `concertRoster__<event>`, `musicians__roster` or `schedule__<season>`);
  `firestore.aiso.rules` regenerated. Cases in
  `personnel-rules.emulator-check.mjs`.
- **The AISO functions build now defines the org config** (`build-org.mjs`):
  `changePlan.ts`'s imports read it at load. Moving the receipt into its own
  module instead would have changed the school's site bytes, so it was not
  done. The school's functions bundle is untouched (it never imports
  `sheetAreas.ts`).

Proof: `functions/src/sheetTable.selfcheck.ts` (both tabs: first pass, a
second pass changes nothing, one edit each way, a clash, rows added and
deleted, refusals, a mass delete, an empty tab) and
`scripts/sheet-tabs.emulator-proof.mjs` (the real engine, emulator, fake
Sheets: links written as the Personnel screen writes them, first passes, both directions, the change receipt, echo
skip, rows, refusals, the Hub tab, Sheet1 untouched). Both emulator proofs
now run under `npx tsx --import ./scripts/vite-defines-shim.mjs`.

History (Nov 2026): "not live yet, waiting for Grant's yes" was true when
this was written. The functions and the rules have since been deployed to
`aisymphony-hub`, and the workbook script was proven live on a test copy
(above). Setting up a workbook is in `docs/aiso-setup.md`, "The personnel
sheet".

## Tab-per-area decisions (Grant, 2026-11-25: "Yes, A + defaults")

- **A**: tabs are linked through the `sheetLinks` registry, by tab id, with
  one engine and one adapter per area (built in step 3).
- **Next areas**, after the concert roster is live (steps 4 and 5) and nothing
  else until Grant asks: Musicians (master roster and sub list, one tab for
  the orchestra) and Schedule (calendar, one tab per season). Both built
  2026-11-26 (above, "Musicians and Schedule tabs").
- **Who may connect a tab**: anyone who can edit the workbook.
- **Payments** are added through the roster's Paid column and undone only in
  the Hub. A Payments ledger tab, if one is ever built, is Hub → sheet only.
- **"Sheet1"** stays unconnected and ignored (the registry already does this).
- **Step 4 in the sheet**: an "AISO Hub → Connect this tab…" menu with two
  dropdowns (what the tab is; which concert or season), and a locked "Hub"
  status tab listing each connected tab, its last sync, and rows with
  problems. "Change tab" in Personnel stays as the staff-side way to connect.
  Built 2026-11-26. Changed 2026-12-10: the Connect window is gone and a tab
  is registered only from the Personnel screen, by an Owner or Director (so
  not "anyone who can edit the workbook"). The menu now opens that screen.

## Not here, on purpose

A players-see-"said yes" change (decision 1 keeps `memberView` as it is),
field-level history (the status line counts clashes; the losing value is not
kept), unlinking from the sheet (Personnel's Unlink does it), and a grid view
(the sheet is the grid).
