---
paths:
  - "src/director/member/**"
  - "src/reader/**"
  - "src/shared/memberView.ts"
  - "src/shared/library.ts"
  - "src/shared/libraryAudio.ts"
  - "src/shared/readerLimits.ts"
  - "src/shared/playerLinks.ts"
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

# AISO player page, reader and sign-in (1 of 3)

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## Players sign in by invitation (Nov 2026, #member-sign-in, personnel orgs)

AISO's players (not staff) sign in with their own email and password; staff
keep Google. PR #244's staff password work, ported to MEMBERS only.

- **A player is a Directors entry `{ roles: ['member'], personnelId }`**, the
  chaperone pattern: a closed role NOT in `isKnownRole()`, so a member reads
  their own entry and nothing else in firestore.rules. `roles` is exactly
  `['member']` (`isMemberEntry()`), so a member entry can carry no staff role.
  Staff (Owner/Director) create one from Personnel (`memberEntryOk()`: that
  shape only, tied to a `personnel` row that exists, no binding keys), list
  member entries only (`where('roles','==',['member'])`, query and rule agree),
  and delete them. A member edits nothing on their own entry.
- **The password arm of `honouredSignIn()` is for member entries only**, in
  firestore.rules, storage.rules and `functions/src/memberToken.ts`: the bound
  account, `passwordSet === true` (only the personnel org's passwordSetup
  writes it). A password on a staff entry is refused everywhere. The school
  has no member entries, so its verdicts do not move (proved with
  `rules-verdicts.emulator-check.mjs` record/compare: 5,445 verdicts, 0 moved).
  `functions/src/staffToken.ts` is NOT changed: staff functions never honour
  a member, and the school's functions bundle stays byte-identical.
- **Members get NO read on the pay tier.** `personnel.notes`, `contracts.notes`
  ("never shown to the signer") and `payments.note` are the personnel
  manager's, and a rule cannot hide a field. A player's own row, contracts and
  payments come from the `memberHome` function through ONE projection,
  `src/shared/memberView.ts` (allowlists pinned by its self-check). Never
  loosen a pay-tier read rule for members.
- **Parts are staff-only Storage; a player's own parts come from a function**
  (#parts-guard, Dec 2026). `members/parts/<pieceId>/<file>` (the path
  `scripts/ingest-bottega-set.mjs` writes) is `allow read: if isStaff()`, no
  client writes. A member rule cannot be per chair (two-document limit, label
  matching is word work) and Storage `read` includes LIST, so the old
  member-read rule let any player list and download every rental part. The
  `memberPart` function (personnelIndex.ts → `functions/src/memberPart.ts`)
  takes `{ path }` with the member's Bearer token, asks `partAllowed()` in
  `src/shared/memberView.ts` (the path must be one of the piece's posted
  parts under `members/parts/<pieceId>/`), and answers the PDF bytes
  (refused over 9 MB: a 1st gen response is capped at 10 MB). The ingest and
  `member-parts check` refuse a part over `MAX_PART_BYTES`; the ingest
  accepts any Firestore card id and refuses a part no roster seat reaches
  unless `--unmatched`; `newzik-sync` replaces a Newzik part whose sha256
  changed, keeping each remaining page's id by page number. Never a
  download URL. Staff, including the Musician view preview, keep reading
  Storage directly. Pinned by `memberView.selfcheck.ts`,
  `passwordSetup.selfcheck.ts` and the member-sign-in emulator proof. Deploy
  order: functions FIRST, then storage rules, or players lose their parts in
  between.
  **Only the concerts a player is CALLED to** (Dec 2026). `partAllowed()` is
  `pieceParts()`, the SAME function MemberApp's "My parts" and each
  concert's part book call, so the page never lists a part the guard refuses
  and the guard never serves one the page does not list. Calls are
  `calledIds(contracts, service, events)` over the player's contracts as
  `memberView` reads them (Draft and Void call nobody), for events from today
  to `callsUntil(today)`, less any that is over (`isOver`). Page and function
  share ONE clock, `orgClock(ORG.timezone)`, never the device's. A piece is
  on a call when either side links them (its `eventIds` or the call's
  `pieceIds`). Each called concert is asked on its own, with its own seats,
  principals and part changes; a part is theirs if it is theirs on any, so a
  part change governs its own concert only. Rehearsals count only for a
  piece on no called concert, by the roster seat. No call, no part: there is
  no roster-seat fallback. `servePart` reads `concertPersonnel` for the
  called services only (`getAll`).
  **Every called player may read the score, view only** (#study-scores;
  Grant, 2026-12-19). `pieceParts()` gives a player who does not conduct the
  call every score of a piece on their calls, marked `study`, so `partAllowed()`
  serves it on the same calls and window as their parts (a live contract that
  calls them, until the last such call is over) and refuses it after. A study
  score is never in My parts' list, a part book, the offline download, a
  setlist or the Library: `partsOn` drops it and `studyScores` lists it apart,
  only where the in-app reader is (`READS`). `openScore` asks the Hub at every
  open and never calls `putPart` or `rememberOpen`; `memberPart` answers
  `Cache-Control: private, no-store`. The reader's `viewOnly` hides the File
  group (Save, Print, Share), makes Cmd/Ctrl+P do nothing and blocks the
  right-click menu, and member.css prints a blank page and blocks the iPhone
  long-press save. The piece's own recordings are in its foot all the same
  (`sounds`, `aiso-reader-sound.md`). "Score + <part>" opens `StudyView.tsx`: the score and the
  player's own part in two panes (columns when wider than tall, rows when
  taller), each with its own page turn and zoom, view only the same way. A
  screenshot cannot be stopped, and the bytes reach the browser, so this keeps
  honest players honest; it is not DRM. Hire material is still refused
  (`rightsBlock`). Pinned in `memberView.selfcheck.ts`,
  `passwordSetup.selfcheck.ts`, `playerPage.selfcheck.ts` and
  `member-sign-in.emulator-proof.mjs`.
  **Every program piece has a row in My parts** (#324, Dec 2026).
  `pieceState()` in `member/playerPage.ts` is the one answer: parts (from
  `pieceParts`), "Parts not posted yet" (no file with role `part`; a score
  alone is not posted), or "No part for your chair" with a link to Messages.
  Never "tacet". A piece's folded row in My parts says it in a word
  (`PIECE_MARK`), and the staff card's Parts tab uses the same answer. There
  is no Program card (folded into My parts, Dec 19). An open piece shows only
  what a player plays from: its parts, the score, "Also on", the state line
  and a principal's `SectionChairs`; no notes and no Share (Grant,
  2026-12-19: "No one needs to know any of that stuff"). The contract card's pay breakdown is the staff `CompensationTable`
  with `player`, drawn from the `memberHome` projection alone (pinned field by
  field in `contractSheet.selfcheck.tsx`); there "Total" vs "Estimated total"
  is `isFlatFee()`. Without `player` (the printed agreement, the staff sheet)
  the table's words never change: it is the signed document, pinned byte for
  byte. Messages shows a chat for every section in `playerSections()` (roster
  section, concert-only chair, doubling seats on live calls). Pinned in
  `playerPage.selfcheck.ts`.
  **The whole book is "All my music"** (#concert-book; Grant, 2026-12-19: a
  "Part book" button told nobody it held every piece). `bookWords()` in
  `member/playerPage.ts` is the one set of words (a conductor's is "All my
  scores"), used by My parts and the reader's title. `member/ConcertBooks.tsx` draws it: `BookButton` (the same
  everywhere). No page count: no part records one.
  **Its first page is the concert** (#concert-front; Grant, 2026-12-31: "a full information sheet
  for the concert and have all of the pieces listed on that page"). `concertSheet()` in
  `member/playerPage.ts` says what is on it and `member/frontPage.ts` draws it: always ONE Letter
  page, whatever fails (no logo, a script Helvetica lacks), because every page after it is counted
  from it. It lists the whole program, and the book has the player's parts plus a TACET page for each
  piece the sheet calls TACET (Grant, 2027-01-02: the book takes the sheet's own answer, so a piece whose
  parts are not posted yet gets no page); the parts at the
  right are the book's own answer (`mineOf`). A piece has ONE number, its
  place in My parts, on the sheet, there and in the Setlist (`numbered()`); a TACET placeholder,
  which My parts leaves out, has none. An intermission ("~Intermission~" too, even with a filler
  page posted to every chair) keeps its number and its title as typed, with nothing at the right. TACET is the word on this sheet for a piece they have
  no part on, and only here and on a TACET page. In the book it is `{ pages: 1 }` with no path and
  no piece, so it takes no marks and starts no piece. The reopening note carries the sheet
  (`front`): a note from before it has none, and that book is built without one so its page still
  holds. An office score book has no sheet: it opens one score at a time, and a `tacet` piece with no
  score posted keeps its place with a TACET page. A TACET page posted AS that piece's score changes nothing for
  players: no row, no score to study, still TACET on the conductor's sheet. Pinned in
  `playerPage.selfcheck.ts` and `markings.selfcheck.ts`.
  **The reader's Setlist** (#reader-setlist; Grant, 2026-12-19: "a setlist view that will
  show the entire setlist in the order of the program"). A top-bar button (icon and word)
  whenever more than one piece is reachable, never in concert mode or while marking. In a
  book (`pieces`) it lists each piece at its first page, TACET said; for a single part
  opened from a concert's row in My parts, `setOf()` in `MemberApp.tsx` hands the reader
  the concert's program (`setlist`), and a tap opens that piece's first part through the
  same `openPart`, carrying the program again. Previous and Next step one piece. The
  same list is under the title too (#reader-title), and nowhere else; Bookmarks is the player's own. Nothing stored.
  Pinned in `playerPage.selfcheck.ts`.
  **My parts is ONE list per concert** (Grant, 2026-12-19: "This is way too
  confusing. All of this should be within one source"). `music` in
  `MemberApp.tsx`: each coming concert in date order, its book button at the
  TOP with "Download for this concert" under it, then every program piece in
  concert order, numbered, one `pieceRow()` each (a `<details>`: folded, the
  piece's mark from `pieceState()` and, when every part of theirs is a
  checked current copy from `listCheckedParts`, "On this device"; open, the
  player's parts for THAT concert, a study score, a "For bowing" or section
  book, the notes for players). There is no book in a rehearsal's order,
  anywhere (Grant, 2026-12-19: "Putting more than one of these is very
  confusing"; the order is on the calendar and from the podium): one book per
  concert, and pieces one by one. The Next call card of a rehearsal opens the
  next concert's whole book (`openNext`). Music on no coming concert's program goes
  under "Other music". A piece's address
  (`pieceRowId`) is on its first row only, and `showRow` opens it. Kept
  copies no coming call lists fold at the foot ("Older parts kept on this
  device"). Never bring back a second list of the same pieces ("One piece at a
  time", a Program card, "Your part is up" chips). No `OnePieceFold`, no
  `BookPreview`. Parts open ONLY from My parts (and a part request's row):
  the Next rehearsal names its music as words and opens nothing. Pinned in
  `playerPage.selfcheck.ts`.
  **"Save all my parts as one PDF"** (#save-all, Jan 2027) is under the book button, where a concert
  has two parts or more and the device can save a file. It is the same book with `saveAll` on it: the
  reader opens, asks the Hub for the marks on every part (`marksAsked` in `markStore.ts`: the player's,
  what others sent, a writer's draft, because this device's own copy answers first and lacks what was
  added elsewhere since), waits until they are in and have stopped coming, and hands over its own
  marked copy. A part never given a setting, and shared layers this person may not have, hold nothing
  up. After eight seconds, or with no signal, it says some marks may be missing and the copy goes only
  on a tap. One file, not one a part: a share
  sheet takes few files at once, and a computer would ask for each. A phone nearly always wants a
  fresh tap for its sheet by then, so the note says the copy is ready with "Save or share" on it (any
  Save or Print whose tap ran out says the same). The flag is never in the note that reopens a book.
  Never a second way to draw the marks. Pinned in `playerPage.selfcheck.ts`.
  **Under any Announcements, the top of the page is the Next rehearsal** (#next-rehearsal; Grant,
  2026-12-19: "The next call card button or area is way too confusing. It
  confuses it with the parts area. Just get rid of it altogether." And: "We
  don't really call it a next call. We just call it a rehearsal... don't make
  any of that link to viewing the parts. Make that only in the parts
  section."). A plain section, `m-next`, headed "Next rehearsal": the first
  live call that is not a concert (`callPlan()` in `member/playerPage.ts`,
  `rehearsal`), its day, call and start times with the zone, the place with
  Open in Maps, dress, and its music as a numbered list of words
  (`rehearsalPieces()`: its own program in rehearsal order, else the program
  of the first live concert on or after its day). Then Ask for time off, its
  notes (two lines, then More), the day-of phone line, and Details. A
  cancelled call before it is shown above it, struck through. No book
  button, no Open my part, no piece rows, no "On this device" tick, no
  download, and nothing that opens the reader: `playerPage.selfcheck.ts`
  fails the section if any of them comes back. There is no Next call card,
  no concert-night stage card and no stage check any more; Coming up lists
  every coming call, starting with the Next rehearsal's own and concerts
  included (five, then "Show N more"), so a concert before the rehearsal is
  never lost and the rehearsal is never missing from the list. The words "Next call" reach
  no player.
  **Links to the player page** (#player-links; Grant, 2026-12-20). An
  office post links a player to a section of their own page at
  `/director#<menu id>` (`src/shared/playerLinks.ts`, zero imports): the
  LinkPicker's "Player page" group (personnel only, `if (__ORG_PERSONNEL__)`).
  MemberApp goes there once its menu is ready (a piece row `m-piece-<id>`
  opens through `showRow`), then drops the hash with `replace`, so Back stays
  Back. MembersGate sends a player whose entry is exactly `['member']`, and a
  signed-out visitor, on `/repertoire` or `/piece/<id>` to My parts and that
  piece's row (`playerLinkFor`), so links posted before work too; staff stay
  on the public page. A menu id that changes must change `PLAYER_LINKS` too.
  Pinned in `playerPage.selfcheck.ts`.
  **Search on a personnel build** also reads event notes, dress, venue
  address, call time and announcement text; an announcement hit opens
  `/announcements#ann-<id>` (#326). Every change in the shared
  `SearchOverlay.tsx` / `PubAnnouncements.tsx` is an `__ORG_PERSONNEL__`
  ternary or gated spread, so the school's dist is byte-identical. Pinned in
  `playerPage.selfcheck.ts`.
  **Back shows the page as it was left** (Jan 2027): this visit's last answer, and the section on
  screen with its height there, are kept in memory only (`last`, `leftAt` in `MemberApp.tsx`), while
  a fresh answer is asked for. A section, never a distance: what stood above it can be gone. Never on
  the device, or the privacy page has to say so. What comes late holds its place with the one
  placeholder, `dir-member-skel`. Pinned in `playerPage.selfcheck.ts`.
  **Two dates on a part** (#part-dates; Grant, 2026-12-30: "shows the players the last time the
  part was updated and also the last time they downloaded or viewed their part ... without making
  it too complicated"). In My parts, `partDates()` in `member/playerPage.ts` is the one answer:
  "Updated Dec 12 · Opened Dec 28" in plain words, and a mark only when the part changed after the
  copy they last opened. "Updated" is `memberParts[].changedAt`, the day that part's OWN bytes
  changed: every writer sets it (`ingest-bottega-set.mjs` `dated()`, `partReplace.ts`,
  `partAdd.ts`), and `member-parts.mjs clear` leaves `partsWere` on the card so a re-posted set
  keeps the day of every unchanged part. A new writer of `memberParts` does the same. No known day,
  none shown: never guess one. "Opened" is `hub.partsOpened` on this device only, noted from
  `onTurned` with the sha256 on screen, never sent, never shown to the office (the privacy page
  says so), dropped by `clearParts`. A copy kept before the device began to note says nothing,
  never "Not opened yet". The mark compares the OPENED copy, not the kept one: the page fetches new
  copies by itself, so comparing the kept one clears the mark unseen. "On this device" beside a
  part shows only while some of that concert's parts are missing here. Pinned in
  `playerPage.selfcheck.ts`, `partStore.selfcheck.ts`, `passwordSetup.selfcheck.ts` and the two
  scripts' `--selfcheck`.
