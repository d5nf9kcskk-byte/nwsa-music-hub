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

# AISO personnel, sheet sync and after-concert cleanup (1 of 2)

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## Personnel by concert (Nov 2026, #aiso-personnel, personnel orgs)

Steps 1 and 2 of the plan to keep AISO's Personnel in step with the
personnel manager's Google Sheet: `docs/aiso-personnel-screen.md`. The sheet
link itself is steps 3 and 4 below; step 5 is not built.

- **Who is on a concert is the contracts that call them** (`calledIds()` in
  `personnel/personnelOrder.ts`, the service roll's own answer). Taking a
  player off voids that contract (a Draft is deleted); the roster keeps them.
  **Given the events** (`calledIds(contracts, service, events)`, as the roll
  and the player page call it), a contract naming only concerts also calls
  the player to each such concert's rehearsals and dress: services of the
  rehearsal's own ensembles after the previous concert, no earlier than the
  contract's `startDate` when that is before the concert, else 8 weeks
  before. A contract naming any rehearsal is taken exactly as written.
  Without the events (concert rosters, the sheet) contracts are taken as
  written. Pay never reads this. The importer drafts each fee for the concert
  picked on its screen, never an open-ended season contract.
- **`concertPersonnel/{eventId}` holds only what a contract cannot**: the
  sections in the sheet's order with the chairs each needs, and `saidYes` (a
  booking flag, never a signature). Owner/Director only, exact key list, the
  event must exist; `personnel-rules.emulator-check.mjs` asks every field.
  Seated counts are always counted, never stored.
- `personnel/concertRoster.ts` is the screen's arithmetic (section order,
  chairs, this concert's contract, parts by `partIsMine`), pinned by its
  self-check. Typed values pass `refusedCell()` from `importPlan.ts`, the
  importer's own tax-id guard. `refusedHeader()` there refuses tax-id and
  bank headings (Account/Acct/Acc, Banking, Direct deposit, Checking,
  Savings, ABA, ACH, SWIFT, Transit, Wire, Beneficiary, Sort code), letting
  payment-handle columns through; outside a phone or handle column any 8 to
  17 digit value refuses the file.
- **Step 3, the Hub writes the sheet** (`functions/src/sheetPush.ts`, pure
  planner `sheetPlan.ts`). Only tabs registered in `sheetLinks` sync, each
  bound by its GID (never a tab name or the first tab), with a `kind` that
  picks ONE adapter behind a shared engine; `concertRoster` is the only kind.
  Columns are found by heading words; block or flat (Section column) layouts.
  Any paid-roster write re-plans each registered tab and sends only differing
  cells. A row without a Hub ID is matched once and FILLS the Hub before its
  ID is written, so the Hub never blanks what it had not heard; an unmatched
  row is never touched. Never log the sheet id or a cell (the sheet holds
  pay). `firestore.aiso.rules` is GENERATED: after any `firestore.rules`
  change run `node scripts/gate-rules.mjs`, or AISO deploys the old rules.
  The sheet-link help names the account to share the sheet with from org
  config `sheetShareWith` (AISO: its functions runtime account), with a Copy
  button. Pinned in `concertRoster.selfcheck.ts`. The sheet link's Open sheet
  button (#334) opens
  `docs.google.com/spreadsheets/d/<spreadsheetId>/edit#gid=<sheetId>` from the
  `sheetLinks` doc, in a new tab with `rel="noopener noreferrer"`, beside
  Change tab and Unlink (office only). Pinned in `concertRoster.selfcheck.ts`.
- **Step 4, two-way: one document shown two ways** (Nov 2026, Grant: "all
  things, and immediately"). `planSheetSync()` is a THREE-WAY comparison per
  cell: the sheet, the Hub, and `base` (what both held after the last pass,
  in `sheetState/{linkId}`, matched by no rule). Whichever side moved is the
  edit; both moved = the later edit wins (doorbell time vs the Hub's
  updatedAt; a tie is the Hub's). A pass compares STATE, so a missed wake-up
  loses nothing. The sheet wakes it through the workbook script
  `docs/aiso-sheet-sync.gs` (installable onEdit/onChange, a FORMAT change
  included, + every 5 min) →
  `sheetEdited`, a DOORBELL (`functions/src/sheetDoorbell.ts`, Dec 2026). A
  ring carries only a workbook id and a tab id; it sends no cells and no
  identity, and the pass re-reads the tab. Tabs are linked in the Hub only,
  never from the sheet. Every well-formed ring gets the same answer; a
  workbook no `sheetLinks` doc names gets nothing. Passes run in the
  background (`sheetRingPass`), one at a time per lane: a tab lane at most
  one per 5 s and 500 a day per workbook, the whole-workbook heartbeat lane
  at most one per 4 minutes and never counted, so the sync never falls
  behind its five-minute rhythm. The ring's server time is the sheet's side
  of a clash. Pinned by `sheetDoorbell.selfcheck.ts`. No echo: Sheets API writes never
  fire the workbook's triggers, and the Hub's own writes are skipped by
  commit time (`sheetState.echo`). Typed rows become players (roster name
  once = join) with a Draft contract; a deleted row voids (draft: deletes);
  Paid records what is owed only from a date in the last 12 months, up to
  today (no year = this year; after today is refused, never moved to another
  year), or a word from `PAID_YES` (yes, y, paid, x, a check mark = today)
  (Grant's call, 2026-12-11). Any other word is refused and put back, and so
  is a cleared Paid: the sheet never deletes a payment (undo it in the Hub),
  and `writeHub` has no delete path for Paid. A season contract's Paid is
  fixed (`SEASON_PAID`, set in `concertModel`). Pinned in
  `sheetPlan.selfcheck.ts` 7b and the sheet-push emulator proof 6b.
  Paid is read only from a row both sides already agreed on: on a first
  link, a row matched for the first time, or a row typed or pasted in, it is
  put back (`NEW_ROW_PAID`) and a typed-in player starts unpaid, because a
  copied tab carries last concert's payments. A `new` change carries no
  `paidOn`. Said-yes is not read on a first link from a row that already
  carries a Hub ID (`COPIED_YES`); a hand-made tab and a linked tab's
  typed-in rows keep theirs.
  Refused and put back: tax-id shapes, words in Seat, a fee on a non-flat,
  signed or season contract, a season player's row; >5 rows gone at once or a
  sort across sections is undone. A contract naming another concert too (its
  own rehearsals do not count) is paid and priced in the Hub: its Paid is
  fixed on every tab (`MULTI_PAID`) and its Pay, Cartage and doubling fees
  are locked, since one tab's edit would change the whole contract. On a
  copied tab's first link a Declined roster row stays that player's one row
  in any section; only a said-no-list name gets a new row. Never "simplify"
  the base away: without it a pass cannot tell which side changed. Spec:
  docs/aiso-personnel-screen.md "Step 4".
  **Roster seats and rows left alone** (#316, Dec 2026). The sync never
  rewrites a roster player's standing section or seat: a typed row that
  joins a roster player takes the roster's section and chair, and the row
  moves (or its cells are written back), listed with why. Every row the sync
  leaves alone or creates is listed on the Hub tab: an unknown Hub ID (read
  by name, never "taken off"), a name on the roster twice, an email with no
  name, a new player. Names match without accents (`personKey`), on the
  concert tabs and the Musicians tab alike; a name CHANGE is still
  accent-sensitive. A typed row with no usable Payment is never a $0 Draft:
  it waits, listed (`NO_FEE`), until a fee is typed; a typed 0 is a no-fee
  Draft on purpose. A join that would move a row counts toward
  `MAX_SHEET_MOVES`; past it, no such join is taken (`SORTED_WHY`). Money in
  the sheet goes through `moneyText()`: "1,200.00" and "1.200,00" are 1200,
  an ambiguous form is refused, and a blank Payment is put back. A Musicians
  pass that would change more than `MAX_SHEET_GONE` players' Status is put
  back whole, like mass vanishing. The status line's words live in
  `functions/src/sheetNotes.ts`, pinned in `sheetPlan.selfcheck.ts` (which
  also runs `sheetTable.selfcheck.ts`); they say when the workbook script has
  not rung for `QUIET_MS` (30 minutes).
- **An email from the sheet waits for staff** (#sheet-email, Grant
  2026-12-11). A new or changed Email from the sheet, and a typed-in row's
  first one, is stored as `personnelContacts.emailFromSheet` (+
  `emailFromSheetAt`), never as `email`. Invitations, broadcasts and nudges
  read `email` only; a player with an address waiting is not invited
  (`invitable()` in `concertRoster.ts`). The sync's view is `emailFromSheet ||
  email` (`sheetEmail()`), so the sheet keeps what was typed and nothing
  loops; Use it copies it into `email`, Keep removes it and the next pass
  writes the Hub's address back. A Hub-typed email settles any proposal.
  `src/director/personnel/emailFromSheet.ts` is the one definition. Only the
  functions write the proposal; a client may keep or remove it. Pinned in
  `sheetPlan.selfcheck.ts` §15, both sheet emulator proofs and
  `personnel-rules.emulator-check.mjs`.
- **Only a signed contract takes a payment** (#mark-paid, Dec 2026).
  `takesPayment()` in `src/director/personnel/contractMoney.ts` (Signed or
  Countersigned) is the one answer, asked by the card's Pay tab, the
  contract sheet and the manager's guard behind both. Mark paid asks first
  (`markPaidQuestion()`: amount, name first name first, method, day) and
  writes only on Record it; every payment delete asks first
  (`removePaymentQuestion()`) and deletes only on Remove it. The sheet asks
  the same predicate: `concertModel()` locks Paid with `UNSIGNED_PAID` on a
  contract that does not take payment, and `pay()` in `writeHub` refuses one
  again. On the player page the pay words follow the payments whatever the
  status, through `payState()`, the one total test. Pinned by
  `contractSheet.selfcheck.tsx`, `playerPage.selfcheck.ts`,
  `sheetPlan.selfcheck.ts` §7b and the sheet-push emulator proof 6b.
- **A concert row says its status in words** (#row-status; Grant,
  2026-12-20: the Sent pill, check and dollar had no key, and signed players
  showed nothing). Under each name, ONE LINE of words (Grant's choice,
  2026-12-31, in place of the three labelled boxes) from `rowStatus()` in
  `concertRoster.ts`: contract (No contract, Not sent, Sent, Signed, Signed by
  both, Void), pay (Not due until `takesPayment`, then `payState`: Unpaid, Part
  paid, Paid, or No total) and Said yes or Has not said yes. Only a word with
  something to do about it (`rowNeeds()`) is bold and in color. Contract opens
  the card on History, pay on Pay, yes on Info; each is its own named button.
  What the words mean is in More; for someone who only looks, whose More would hold that line alone, it is the button itself. This concert's contract is `contractFor`, sorted by `byAgreement`
  (`personnelOrder.ts`): most agreed first, then newest, so a newer Draft
  never hides a signed contract (`officeCalls` sorts the same way). Never
  bring back an unlabelled icon on a row. Pinned in
  `concertRoster.selfcheck.ts` 4a.
- **A contract moves one way** (#contract-steps, Dec 2026). `contractStepOk()`,
  declared inside `match /contracts`, is the one answer, in two parts:
  `contractStampsOk()` (Draft to Sent carries `sentAt` number and `sentBy`
  text up to 254; a void carries `voidedAt`/`voidedBy` the same; no other step
  writes either pair) and `contractMoveOk()` (born Draft or Sent with no step
  records; Sent never back to Draft, so never deletable; Signed only with
  `signature`, `signedAt` and `recordedBy` equal to the signer-in's own
  address; Countersigned never back, `countersignedBy`/`At` written once; Void
  from any state, then note only). The hooks stamp `createdBy`,
  `sentAt`/`sentBy`, `recordedBy`, `voidedAt`/`voidedBy` (personnel builds
  only, in ternaries); History and the contract sheet read them. A new
  contract key goes in `contractShapeOk()` AND, if a step writes it,
  `contractStepOk()`. `mailQuietAt` is free on Draft and Sent (a quiet void
  carries its stamp) and refused on Signed, Countersigned and Void, because
  their `changed.hasOnly` lists leave it out. Mark sent's batch in
  `PersonnelManager.tsx` stamps a Draft it sends. A contract write the rules
  refuse says "reload", never Retry (`trackWrite(..., REFUSED_RELOADS)` in
  `useContracts.ts`, and Mark sent's `trackWrite(..., true)`, pinned in
  `contractMoney.selfcheck.ts`). Pinned in `personnel-rules.emulator-check.mjs`
  and `aiso-roles.emulator-check.mjs`.
- **A payment needs a signed contract, in the rules too.** Payment create and
  update `get` the contract and require Signed or Countersigned; delete does
  not, so taking a payment back always works. $0.01 to $100,000, and `paidOn`
  passes `calendarDate()` (declared inside `match /payments`) and `paidOnOk()`
  (screen); `contractMoney.selfcheck.ts` checks the two agree on every day of
  two years.
- **Log entries are bounded, and the writers clip** (the bounds are written
  out in each rule; `clipLogText()` in `src/director/logText.ts`):
  `loginEvents.name` and `activityLog.name` 300, `activityLog.action` 1 to
  100, `activityLog.detail` 500. The activity rule picks ONE test by the
  claimed role (`member` asks `isMember()`; anything else must be one of
  `isKnownRole()`'s five roles and asks `hasRole(<that label>)`): asking
  several role helpers runs a player's write past the per-request expression
  budget, and a refusal at the step limit fails
  `member-sign-in.emulator-proof.mjs`. `staffToken.selfcheck.ts` keeps the
  rule's five labels equal to `isKnownRole()`'s. Pinned in
  `directorRoles.selfcheck.ts`, `members-gate.emulator-check.mjs` and
  `staffToken.selfcheck.ts`.
- **A new rules helper goes inside the match block that uses it.** The
  database scope of `firestore.rules` is at the compiler's per-scope function
  limit (the ASYO demo project refused it once), and the emulator does not
  check that limit. `contractMoney.selfcheck.ts` keeps the contract and
  payment helpers inside their blocks.
- **Requests are sheet music and app issues; no time off** (#app-issue; Grant,
  2026-12-19: "time off is not relevant here"). The form offers "Sheet music"
  (stored kind `part`, live docs carry it), "Issues with the app"
  (`appIssue`) and "Something else" (`other`: its box is required, no other
  key), and since 2026-12-31 "I am sick" (`sick`, #sick-notice in
  `aiso-messages.md`: a notice to the office, not a request for time off). An app issue: a page from `ISSUE_PAGES`, a required description, an
  optional screenshot (PNG, JPEG or WebP under 10 MB), optional `blocking`
  (yes/no; a waiting yes is first in the office's list, "Stopping them",
  `isBlocking()`), `happenedAt` (datetime-local text on the org's clock,
  filled with now) and `often` (once/always), and the device facts the page
  adds itself (`deviceFacts()`: build id, user agent, screen size, Home
  Screen app or not). Sheet music and app issues take an optional `more`
  ("Anything else?", 1000). `memberRequestOk()` takes one shape per kind and
  refuses a new `timeOff`; older `timeOff` docs still show, answer (the
  Excused mark path stays) and withdraw. An app issue names the sender's
  `uid`, and the screenshot at `memberRequestShots/<id>/shot` (storage.rules)
  is created only by that account, only for a waiting app issue with `shot:
  true`, written after the report, create-only; staff read it with getBlob.
  The cleanup deletes an answered report's screenshot before the report. A
  call shows only the roll's "Excused" (memberHome `excused`); no "Ask for
  time off". Pinned in `playerPage.selfcheck.ts`, `officeCore.selfcheck.ts`,
  `messages-rules.emulator-check.mjs` and `members-gate.emulator-check.mjs`.
- **A player may withdraw their own request while it waits** (#member-requests,
  Dec 2026). `memberRequests` delete: `resource.data.status == 'pending' &&
  (isStaff() || isMemberOf(resource.data.personnelId))`; an answered request
  is still deleted by nobody. The page (`MemberRequests.tsx`) offers Withdraw
  on a waiting request only, never in the Player view, and asks first;
  `withdraw()` in `useMyRequests` refuses an answered one. A second request
  for a call or piece with one waiting is refused on the page (`askedAlready()`
  in `office/officeCore.ts`); there is no rules guard for it, on purpose (a
  call-derived doc id would stop a re-ask after a No). A waiting time-off
  request whose call is over or cancelled reads `lapsedWord()`, decided by
  reading that one call. Pinned in `officeCore.selfcheck.ts` and
  `messages-rules.emulator-check.mjs`.
- **A contract's `baseRateCents` is never below zero**, in `contractShapeOk()`
  and in the contract form. Pinned in `contractMoney.selfcheck.ts` and
  `personnel-rules.emulator-check.mjs`.
- **Invite is `inviteMember()` in `src/director/hooks/memberInvite.ts`**, which
  imports only `firebase/firestore` so `member-sign-in.emulator-proof.mjs` runs
  it against the real rules. Change Invite there, not in `useMemberEntries`. A
  non-Owner's one-address lookup (`where(documentId(), '==', email)` over
  member entries) is REFUSED, not empty, when the address holds no member
  entry, so `entryAt()` reads that refusal as "no entry"; the rules still
  judge the write. Pinned in `passwordSetup.selfcheck.ts` and the proof.
- **AISO takes no coursework uploads** (`submissions/`, `submissions-parts/`):
  gate-rules storage substitution makes both creates `if false`. A Storage
  rule cannot add a sign-in test there (two-document limit). The upload code
  never ships on a personnel site (`csp.selfcheck.mjs`). Pinned in
  `members-gate.emulator-check.mjs`.
- **A call that reaches no player says so** (#reach, Dec 2026).
  `contractReachNote()` / `serviceReachNote()` in `personnel/concertRoster.ts`
  ask `calledIds()` given the events, never a second answer, and both read a
  cancelled service as calling nobody. Shown on the contract form, the
  player card's contract list and the event form: a warning, never a block.
  Pinned in `concertRoster.selfcheck.ts`.
- **Who plays which part** (#part-assignment, Nov 2026): Personnel → a
  concert → Parts. `concertPersonnel.partHolders` (`{ pieceId, label,
  personnelIds }`) REPLACES the usual holders of one part on one piece at
  that concert; it never adds anyone to the concert. `partsForPlayer()` in
  `src/shared/memberView.ts` is the ONE answer for the player page, the staff
  card and the Parts view. Players get only `seats` (their own doubles) and
  `partChanges` (`mine` true/false, never another id) from `memberHome`.
  Hub only, not the sheet. Spec: docs/aiso-personnel-screen.md. On AISO a
  Librarian may change `partHolders` and nothing else on the record
  (#office-assign).
  **Per chair** (#parts-per-chair, Grant 2026-12-08: "assignments are to the
  notes that they are playing"): a file printed for several chairs ("Flute
  1-2") is one row per chair (`partChairs()`), a change is stored under the
  CHAIR label in the same `PartHolder` shape (no rules change), and each
  chair's holder gets the whole file. A change stored under the file's own
  label (before chairs) still governs every chair without its own and is
  shown with a Remove. `memberPart` reads `partAllowed()`, so deploy the
  personnel functions with the site or a player given a chair is refused the
  file the page lists.
  **A part change saves ONE chair** (#326): `savePartHolder(eventId, {
  pieceId, label, ids, usualIds })` in `useConcertPersonnel.ts` reads the
  stored record in a transaction and replaces only that entry
  (`applyPartChange` in `partAssignment.ts`), so two editors keep both
  changes. `savePartChange` is the policy: only a device that says it is
  offline queues a merge from the screen; online, any failure or no answer in
  `PART_SAVE_MS` (10 s) is refused with `PART_NOT_SAVED` and never followed
  by the whole-list write. Pinned in `partAssignment.selfcheck.ts` §8 and §8b
  and the pay-tier emulator check (a create on a concert with no record yet
  included).
- **A section's principal is per concert** (#section-principal, Grant
  2026-12-08): `concertPersonnel.principals` (`{ section, personnelId }`, one
  per section), ticked on the player's card. Not the roster
  (`sectionLeader` is standing) and not the contract: no pay moves. The
  principal takes chair 1 and the usual chair 1 takes their seat, on that
  concert only. `withPrincipals()` in `src/shared/memberView.ts` is the ONE
  answer, applied to the section cards, the Parts tab, the staff card and
  (through `memberHome`'s `chairs`) the player's own page and `memberPart`.
  `principalRows()` in `functions/src/memberPart.ts` is the ONE read of the
  principals' roster rows; `memberHome` and `memberPart` (`servePart`) both
  call it, so the page and the part guard seat a player the same way.
  Pinned in `passwordSetup.selfcheck.ts` and
  `member-sign-in.emulator-proof.mjs`. Rehearsals carry no mark, so the player page reads seats from concerts
  only. The roster's own seat is never written. The sheet is not told.
- **A principal chooses who plays their section's parts** (#principal-assign,
  Grant 2026-12-19). Seeing them was already there: `partsForPlayer` hands a
  concert's principal every book of the section they lead, `bowing`, shown as
  "For your section" and kept out of their concert book. Assigning is
  `src/shared/sectionLead.ts`: `sectionDesks` is what `memberHome` adds as
  `view.sections` (keys pinned in `memberView.selfcheck.ts`), only for a
  principal, only for the section they lead on a concert still to come that
  calls them: the section's called players (id, first name first, chair) and
  that concert's part changes on the section's books, where a player from
  another section is a count, never an id. `memberView` never adds it, so the
  staff Player view has none. A change goes through `memberPart` `{ assign }`
  (`assignChair` in `functions/src/memberPart.ts`): `sectionChange` checks
  the chair is a book of their section on a piece of that concert and every
  name is a section player there, on the server's own read; then ONE chair
  is saved with `applyPartChange` in a transaction, as the office's #326
  save. No rules change: players still have no write on `concertPersonnel`.
  The players' privacy page says a principal sees their section's names and
  chairs. Pinned in `memberView.selfcheck.ts`, `passwordSetup.selfcheck.ts`,
  `partAssignment.selfcheck.ts`, `playerPage.selfcheck.ts` and
  `member-sign-in.emulator-proof.mjs`.
  **The reader has a Principal button** (#principal-reader, Grant 2026-12-19): for that principal only, on a part or
  book of a concert they lead (never the Player view, concert mode, marking or a view-only score), a panel that is the
  same `SectionChairs` with the same `assignChair` save, for the piece on the page or any other on the concert
  (`PrincipalPanel`, `principalOptions` in MemberApp). Pinned in `playerPage.selfcheck.ts`.
  **The office has an Assign button** (#office-assign, Grant 2026-12-19): in the reader opened from Repertoire's posted
  parts or the office's Music Library (never the player page, concert mode, marking or a view-only score), for
  `assignsParts()` only (Owner, Admin, Personnel, Librarian; Grant: "conductor, personnel and librarian ... just as
  if they were principal"; the conductor writes from one of those). Its panel (`personnel/OfficeParts.tsx`, lazy) is
  Personnel → a concert → Parts itself (`PartsView`, `savePartHolder`), for any concert the piece is on, the piece on
  the page open first. A Librarian reads neither the roster nor contracts (pay tier): the panel asks `memberLibrary`
  op `calls` (`functions/src/officeCalls.ts`: the concert's called players, `OFFICE_CALL_KEYS` only, never a fee,
  note, contact or contract id) and reads `concertPersonnel` itself. AISO's generated rules (`OFFICE_ASSIGN` in
  `scripts/gate-rules.mjs`, nothing in `firestore.rules`) let `concertDesk()` read `concertPersonnel`, and let a
  Librarian write `partHolders` and the three stamps only (`librarianPartsOk`; delete stays `isPayroll()`). Roles are
  read ONCE (`deskRoles()`): `isPayroll() || isLibrarianRole()` ran a player's read past the 1000-expression budget.
  A Librarian's save is never queued (`savePartHolder(..., fresh)`). Personnel passes `assignsParts` but cannot open
  posted parts (Storage `members/parts` is staff and Librarian), so it assigns on Personnel → Parts; Storage was not
  widened. Proven in `aiso-roles.emulator-check.mjs`; pinned in `playerPage.selfcheck.ts`,
  `passwordSetup.selfcheck.ts` and `library.selfcheck.ts`. Deploy the AISO functions with the site.
  **Every door hands the reader the same tools** (#same-reader; Grant, 2026-12-20: "the same functions... for all
  logins"). The player page, the office's Music Library (shelf, setlists, score books) and Repertoire all open
  `PartReader` with marks, layers, the setlist or book pieces, and the Score button (`scoreFor`: the office's comes from
  `LibrarySheet`, every posted score). Only these differ, by the rules: Principal (a concert's principal), Assign
  (`assignsParts()`), and view-only study scores for a player. A new door passes the same props.
  Repertoire's posted part gets both from `repertoire/postedPartsReader.ts` (personnel only, called behind
  `__ORG_PERSONNEL__`): the Setlist is the next coming concert's program with this piece (else the last), a tap opens
  the same part name on that piece, else its score; Score is the piece's posted score.
- **The concertmaster bows every string book** (#concertmaster, Grant
  2026-12-13). `personnel.concertmaster` is STANDING (true or absent, never
  false; rules refuse anything else), at most one, set by the office
  (`runsTheOffice()`) on the player card's Info tab, which clears any other
  first. Not on the contract: no pay moves. `partsForPlayer(..., concertmaster)`
  adds every `isStringBook()` (violin, viola, cello, bass, through
  `partIsMine`, so Bass Trombone, Bass Clarinet, Contrabassoon, Bass Drum and
  a solo violin are not string books) of every piece on their calls, marked
  `bowing`. `pieceParts()` carries it, so My parts, the part guard
  (`memberPart`) and the staff card agree. A part change never takes a
  bowing book away. Bowing books are listed with "For bowing" but stay out of
  the concert's part book, a rehearsal's own order and the parts kept ahead:
  the player still performs from their own chair. The key is in
  `MEMBER_PERSON_KEYS`. The sheet never names it (pinned). Pinned in
  `memberView.selfcheck.ts`, `passwordSetup.selfcheck.ts`,
  `personnel-rules.emulator-check.mjs` and `member-sign-in.emulator-proof.mjs`.
- **A chair for one concert only** (#concert-chair, #320, Dec 2026).
  `concertPersonnel.chairs` (`{ personnelId, section, seat? }`) seats a
  roster player in a section and chair on that concert only; the roster's own
  section and seat are never written. `withConcertChairs()` in
  `src/shared/memberView.ts` is the ONE reader, applied before
  `withPrincipals()` by the Personnel screen, `memberView()` (memberHome,
  servePart) and `sheetPush.ts`. The sheet IS told (unlike principals): its
  tab shows the concert chair, and a Section or Seat edit on such a row moves
  the chair, not the roster. With a concert chair set, the player card's
  Section and Chair edit that chair, labelled "on this concert".
  Rules: each element a write ADDS to `chairs` or `principals` is checked
  (`seatListOk`, exact keys, bounded strings, `seat` int), one at a time or
  copied from the concert named in `copiedFrom`, because checking every
  element blows the 1000-expression limit. The write rule tests the role as a
  ternary (`isStaff() ? (...) : false`), never as the first term of an `&&`:
  after a refused role, `&&` terms still count toward the budget and a
  player's write ended at the step limit instead of a plain refusal. Pinned in
  `memberView.selfcheck.ts`, `passwordSetup.selfcheck.ts`,
  `personnel-rules.emulator-check.mjs`, `member-sign-in.emulator-proof.mjs`
  and `sheet-push.emulator-proof.mjs` 5c.
- **The office's Event form and piece form guard their records**
  (#office-guards, #330, Dec 2026, personnel builds).
  `src/director/schedule/formGuards.ts` holds the pure answers:
  `formChanged`/`formBase` (blank equals absent), `contractsNaming` (Void
  included), `callsUsingPiece` (either side of the link), `deleteCallVerdict`
  (Confirm only after a server read that succeeded and found no contract),
  `uncancelledReceipt` and `cancelPostId`. Escape, Back, the close button, a
  click outside and Cancel go through `closeOrAsk` and ask "Discard
  changes?"; a no re-arms Back with `registerOverlayClose(() => {})()`.
  Delete on a call a contract names is refused with "Cancel the call
  instead" (`DeleteCall` reads contracts from the server only after Delete is
  pressed, and fails closed). The form's cancel records its post in
  `changeAnnouncementId`; un-cancelling clears the cancel's note, drops the
  cancel from `changeFrom` (keeping any move) and takes down that post only.
  A piece on any call cannot be deleted; deleting one removes its
  `partHolders` in the same batch and never its Storage files, and a role
  that cannot write `concertPersonnel` is refused a piece with posted parts.
  No Part books, no seating roster and no new part links on personnel builds:
  parts reach players through Posted parts only, and staff open them in
  `PartReader`. Existing part links on pieces stay readable until the office
  clears them. Uploads (`FileUpload.tsx`) keep download URLs on purpose.
  Pinned in `playerPage.selfcheck.ts`.
- **Seats on a concert are the concert's** (#331, Dec 2026).
  `nextSeat(seated, needed, roster)` counts only the players ON the concert;
  the roster only says whether the section uses seats. A new player's standing
  seat is `rosterSeat()`, from the roster's own seats, and a different concert
  chair is stored as a concert-only chair. Joining a concert keeps a player's
  own chair while it is free (`joinSeat()`), else the section's next free
  chair, stored as that concert's chair; the chair is saved before the
  contract (no contract without it), and one add runs at a time per section.
  A typed concert chair another player holds is refused (`chairTakenLine()`).
  `setConcertChair` changes one player's entry in a transaction, is never
  queued (refused offline) and returns whether it saved. A save with no answer
  in 10 s never says "not saved" (`confirmedSave` in `partAssignment.ts`, for
  chairs and part changes): it says "Could not confirm the save. Check it
  before trying again.", since the transaction may still land. Pinned in
  `concertRoster.selfcheck.ts` and `partAssignment.selfcheck.ts`.
- **Delete person is refused while any contract names the person**, asked of
  the server at delete time (`limit(1)`), and refused when it cannot be asked.
  Then `personnel` and `personnelContacts` go in one batch
  (`usePersonnel.deletePersonnel`), and only then the sign-in (Retry in the
  tray if it fails). Offered to `runsTheOffice()` only. Undo restores the card
  and `undoContact()`'s fields; no Undo at all when the card holds
  `emailFromSheet` (a restore without it would make the next sheet pass write
  the Hub's old or blank email over the sheet's). Pinned in
  `concertRoster.selfcheck.ts`.
- **The roster import names what differs** (`differsFrom()` in
  `importPlan.ts`, filled cells only) and leaves those players alone. An
  Instrument cell joins a section of the same `scoreOrderRank` that
  `namesInstrument()` agrees is the same instrument (either way round, plurals
  read as singular) before a new one is made (`sectionForInstrument()`).
  Pinned in `importPlan.selfcheck.ts`.
- **The sheet's quiet words are `src/shared/sheetQuiet.ts`** (zero imports),
  used by `functions/src/sheetNotes.ts` and the Personnel screen, which shows
  them from `status.at` even when no pass ran. A part request opens
  `/director/personnel?event=<id>&parts=1` (`partRequestConcert()`), that
  concert's Parts tab.
- **Copy from last concert** copies sections, chairs needed, principals,
  concert chairs and part assignments for pieces on the new program
  (`copiedSetup()` in `concertRoster.ts`), never contracts, said-yes or
  payments. It writes `copiedFrom`, which is what lets the rules accept many
  seats in one write.
- **Reports** (#320; now Lists and export, #personnel-lists): the day-of call list (`dayOfCalls()`, asks
  `calledIds()` given the events) and the 1099 file (`form1099Csv()` in
  `personnelCsv.ts`: payments by `paidOn` year, Owners and Admins only, no tax
  number, which the Hub never holds).
- **Roll taken on a personnel service** is the school's `rollTaken` receipt,
  stamped for every ensemble on the call, or `_call` (`ROLL_CALL_KEY`) for a
  call with none (`withRollStamp()` in `personnelOrder.ts`). The stamp is
  `at`, `by`, `byRole` only, never an absent count: players read events on
  AISO. Finish roll is `runsTheOffice()` only, since Personnel cannot write
  events.
- **Saved venues** are `locations` docs with an optional `address`; no rules
  change.
- **Replace a part** goes through the personnel function `replacePart`
  (`functions/src/partReplace.ts`): staff only, the path must already be a
  part on the card, PDF only, at most `MAX_PART_BYTES`, an oversized
  `content-length` refused before reading, a claim on the part (`entryLock`,
  `part__<hash>`) while it saves the file and sets the card's `sha256`, on
  `capped` instances. `ReplacePart` and `SavedVenues` are lazy and null on the
  school build. Storage keeps no client writes under `members/parts/`.
- **A heavy scanned part is flagged, never changed** (#part-budget,
  `personnel/partBudget.ts`): over 500 KB a page, or a largest picture over
  12 megapixels, `ingest-bottega-set.mjs` prints `HEAVY, posted as it is` and
  `ReplacePart` says so after it replaces. Do not make it refuse (the 9 MB
  limit already does that) and do not downsample: a part's `sha256` is what
  saved copies and marks are matched to. The module imports nothing at load
  (pdf-lib comes in when a part is measured). Pinned in
  `partBudget.selfcheck.ts`.
- **Personnel on a phone**: the concert, the search, then View, Export and More
  on one line, at 320px too (#personnel-view). Section cards, rows, the player card body and the
  concert picker use `minmax(0, 1fr)` columns, so nothing slides sideways at
  320px.
- `personnel/fixtureWrites.ts` makes the fixture build's edits stick in
  memory. It lives in the screen's chunk ON PURPOSE: the shared paid-roster
  hooks are also in the school's bundle (staff search), and putting it there
  moved the NWSA build.
- **Every payment write leaves a record** (#payment-log, Dec 2026).
  `paymentLog/{id}` is written in the SAME batch as the payment
  (`paymentRecord()` in `contractMoney.ts`; delete records are
  `del_<paymentId>_<logId>`, `deleteRecordId()`). `firestore.rules` refuses a
  payment create, change or delete without its matching record, a change
  record must show a change, and no client updates or deletes a record. A new
  payment write path must write the record too: a function (Admin SDK,
  unchecked by rules) does it itself, as `sheetPush.ts` does. A payment is
  more than $0 (`payableCents()`, rules `amountCents > 0`). The cleanup keeps
  records with their payments and deletes ones whose contract is gone.
- **Pay methods offered are org config** (`payMethods`; AISO: check only).
  Screens read `payMethodChoices()`; a stored method not offered still shows.
  The rules' allowlist stays wider.
- **The after-concert cleanup** also keeps pay method and handle while money
  is owed, and deletes a removed player's `loginEvents` and `activityLog`.

