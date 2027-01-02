# Shared layers on parts (#reader-layers, personnel orgs)

Phase 2 of the reader plan. Phase 1 (`docs/reader-markings.md`) gave each
player private marks on their own parts. This adds two layers that other
people see, and a per-part settings doc. AISO only. The school's build and
rules do not change. Nothing in Phase 1's data is moved or rewritten.

## The three layers

| Layer | Who writes | Who sees | Colour and second cue |
|---|---|---|---|
| **Orchestra** | Owner, Admin, Librarian, on any part; the conductor writes from one of these accounts (2026-12-14, below) | the players who have been given that part, and the Owner, Admin and Librarian accounts | green, a small square by each mark |
| **Section** | the section's principal on a called concert, for every part of the section they lead; the concertmaster, for every string book on their calls | the players who have been given that part, and the Owner, Admin and Librarian accounts | purple, a small triangle by each mark |
| **Mine** | the player (Phase 1, unchanged) | only the player | the three pen colours |

- A layer belongs to **one part file** (its Storage path), not to a piece or a
  concert. A conductor's marks on a score never appear on the parts: the
  files differ and a PDF holds no bar data. A correction or a cut is drawn on
  each part's Orchestra layer.
- **Draw order**, bottom to top: white-out of every layer, Orchestra,
  Section, Mine. A player's own marks are never hidden by a shared one.
- Each layer has a **visible switch** in the reader's Menu, under "Layers"
  (its shape and its name, shown only when that layer has marks on this part
  or this person writes it). Off hides it on this part for this player; it
  is remembered (the settings doc below). A writer's line also says how to
  write on it: Mark, the layer's name on the bar, choose the layer, write, then
  Send.
- A shared mark is drawn in its layer's colour whatever pen made it, with the
  layer's shape beside it, so colour is never the only cue.
- A player's eraser, Undo and "Clear this page" touch only the layer they are
  writing on. Nobody erases another writer's marks.

## Published, not live

A writer taps Mark, taps the layer's name on the marking bar, chooses the
Orchestra or Section layer (see "Which copy the pen is on", below) and draws. That is a **draft**: it is stored in the
writer's own private marks space and nobody else sees it. **Send to section**
(or **Send to orchestra**) publishes: every page that differs is replaced in
the shared layer, and one line is added to the layer's log (who, when, which
pages, an optional typed note). Until the next Send, later edits stay a draft.

The seat is decided **part by part**, in a book as in a single part. A
principal who also fills a second seat (flute and piccolo) leads nothing on
the second seat: in the concert's whole book they write for everyone on the
flute parts and only for themselves on the piccolo part. They write every
part of the section they lead (2026-12-14, below), not only the one they hold.

Readers get a **Changes** button with a count of sends they have not looked
at. It lists who, when, which pages (tap one to go there) and the note. A
published change is read when the part opens and when it arrives; **in
concert mode the page on screen is never repainted** by one (it shows from
the next page turn). No notices, no pulsing marks, nothing over the music.

Two writers on one layer (two librarians; the concertmaster and a section
principal) each publish their own docs. Neither overwrites the other, and
both draw.

## Where it lives

```
partLayers/{partKey}                          written only by the server
  { path, writers: { [personnelId]: <until, a timestamp> } }
partLayers/{partKey}/pages/{kind}{page}_{writer}
  { kind: 'o'|'s', by, page, sha256, strokes: '<JSON text>', path?, at }   a published page
  { kind, by, page: 0, name, sends: '<JSON text of [{ at, pages, note }]>' }   that writer's log
markings/{ownerId}/parts/{draftKey}/pages/{page}                   a draft (Phase 1's shape and rules)
markings/{ownerId}/parts/{partKey}                                 the player's settings for one part
  { path, prefs: { ... } }
```

- `partKey` is Phase 1's: 40 hex of the sha256 of the part's Storage path. A
  replaced file keeps its path, so **every layer is carried forward by page**.
- `draftKey` is the same hash over `<path>#o` or `<path>#s`. A draft is an
  ordinary private marks space, so it needs no new rule, syncs and works with
  no signal exactly as private marks do, and is never readable by anyone else.
- `writer` (`by`) is a player's `personnelId`, or `staff:<uid>` for staff.
  The doc id is built from the doc's own `kind`, `page` and `by`, and the
  rules check that, so a writer can only ever write docs that carry their id.
- A published page holds only live strokes (no tombstones), at most 1,500; a
  Send replaces the doc whole. Pages run from 1 to 200.
- **`strokes` and `sends` are JSON text, never Firestore maps or lists.** A
  map key that another account chose (`constructor`, `toString`) breaks the
  Firestore SDK of everyone listening to that part: its compare reads the
  key off `Object.prototype`, and the client is dead until the page reloads
  (security review, 2026-12-13). Text has no keys, and a size the rules cap
  (250,000 characters of strokes, 40,000 of sends). Private marks keep their
  maps: only their own author listens to those.
- The log keeps the last 30 sends. A Section writer's `name` on it is the
  roster's, written by the server with each grant; the rules let a player
  only leave it as it is. Staff sign the Orchestra log themselves.
- A writer's id (`by`) is in the doc and its id, so a reader of a part can
  see the roster id of that part's Section writers and the account id of
  its Orchestra writers, beside their names. Those ids open nothing: every
  rule compares an id with the caller's own.

## Rules (AISO's generated file only, by `scripts/gate-rules.mjs`)

- **Read** `partLayers/{partKey}/pages`: `turnHanded(part)`, the test page
  turns use (2026-12-14; before, any honoured sign-in). A player whose
  `partFetches/{personnelId}.parts` has that part's key (the server writes it
  when it hands them the part), or an Owner, Admin or Librarian account (they
  open every posted part). A player of another section, the Personnel Manager
  role, a visitor and a stranger read none.
- **Write an Orchestra page**: `by` is `staff:<own uid>` and the entry's
  roles include owner, director (Admin) or librarian (`layerStaff()`). Not
  Personnel.
- **Write a Section page**: `by` is the caller's own `personnelId`
  (`isMemberOf`), `partLayers/{partKey}.writers[by]` is later than now, and
  `name` is what the doc already holds (none on a new doc).
- **Any page**: `at` is a whole number, not more than five minutes ahead of
  the server's clock, and a log (a doc with `sends`) must carry it. The reader
  reads no send as later than its log's `at`, so a send dated in the future
  cannot stay "new" for ever.
- **Delete a page**: no writer takes a page back (a Send of an empty page
  clears it). An Owner, Admin or Librarian may delete any shared page of
  marks, another staff member's included: the way out if a writer fills a
  part with junk. It is permanent and leaves no record, and the reader has
  no button for it (the Firebase console does it). A log (page 0) is never
  deleted. Nobody else deletes. Marks past page 200 of a part stay in the
  writer's draft: a Send leaves them out.
- **The writers list** is filled by the `memberPart` function, never by a
  client: asked with `{ path, grant: true }` (the reader asks before every
  Send), it checks with the same code that serves the part (`partAllowed`,
  then `sectionWriterUntil`) that the caller holds it on a called concert and
  is that concert's principal of a section the part is a book of (a part some
  chair of that section reads as its own, `isSectionBook()` in
  `src/shared/memberView.ts`; so the principal flute writes Flute 1 and Flute
  2, not Piccolo, not Oboe, never a score; a second seat they only fill leads
  nothing), or is the concertmaster on a string
  book, and writes `writers[personnelId] = <one day from now, and
  never later than two days after the last such call>`. Asked by someone who
  is not (or no longer) a writer, it takes them off the list. A part
  that is no longer posted answers 404 and takes them off too. So write
  permission follows the seat, ends by itself within a day of the mark
  coming off, and the rules stay one `get()`.
- No client writes or deletes `partLayers/{partKey}` itself.
- **Settings doc** `markings/{owner}/parts/{partKey}`: the owner only
  (Phase 1's `markOwner`), keys `path` and `prefs` (a map of at most 20
  entries).
- What the rules do not check: the inside of `strokes`, `sends` and `prefs`
  (rules cannot loop). The reader parses the text inside a try, skips what
  it cannot read (a stroke of more than 10,000 points too), reads a send
  dated in the future as now, draws a doc only when its layer matches its
  kind of writer (staff ids on Orchestra, roster ids on Section), and prints
  names and notes as text, cut to length.
- A Send goes as batches of at most six writes (the rules read three docs
  for a Section write, and a batch may read twenty). The batches are sent
  together, not one after another, so they also queue together with no
  signal. Each is all or nothing; if one is refused the reader may show a
  log line over older pages, or new pages with no log line, and says "Not
  sent". The honest Send is the only thing that stops at 1,500 marks a page;
  the reader also draws no more than that from any one doc, and lists no
  more than a log's last 30 sends, so a writer who bypasses the app cannot
  slow a section's readers with volume beyond 200 pages of 250,000
  characters.

Proved in `scripts/layers.emulator-check.mjs`; the rules change gets the
dry-run compile against `aisymphony-hub` (the `rules-compile` job) and an
independent security review before it merges.

## Who writes and who reads, as decided 2026-12-14

Grant, 2026-12-14: "The shared layers should only be for the principal of the
section and the conductor. the principal of each section should only have
access to the parts of that section alone, with the exception of the
concertmaster, who should have access to all of the string parts. And of
course, the conductor should have access to a layer that would apply to any
part or all parts." And: "The shared layers should only be editable by the
principals, the concert master, and the conductor as stated. But everyone in
that section should be able to access the shared layers." And, later the
same day: "Librarian and other admin roles should absolutely be able to edit
public layers. We are a small operation, this could all be the same person
doing this job."

How his words map onto the Hub's data (the reading of the session that built
this, not Grant's):

- **conductor** has no mark on a sign-in in the Hub. The conductor writes the
  Orchestra layer from an office account (Owner, Admin or Librarian).
- **"other admin roles"** is read as Owner, Admin and Librarian, the accounts
  that wrote the Orchestra layer before. The Personnel Manager role does not
  write it.
- **concertmaster** is the standing mark on the roster row,
  `personnel.concertmaster === true`.
- **principal** is a concert's principal of a section,
  `concertPersonnel/{eventId}.principals` (`{section, personnelId}`), on calls
  of that concert.

What changed (AISO only; `firestore.rules` is untouched, each change is a
substitution in `scripts/gate-rules.mjs` that lands in `firestore.aiso.rules`):

- Orchestra layer: Owner, Admin and Librarian write it, on any part
  (`layerStaff()`, unchanged; `writesOrchestraLayer()` in
  `src/director/scopedRoles.ts`). Office accounts have no Section layer: a
  mark for everyone on a part goes on its Orchestra layer, which the same
  people read.
- The choice is offered wherever a writer opens a part, alone or in a book.
  Office: Repertoire and "My library" (the office shelf of every posted part,
  its setlists and its score books; `layerFor` on `LibrarySheet` in
  `src/director/member/Library.tsx`). Player: the concert parts, the concert's
  part book and a part opened from the player's "My library" (`sectionLayer`
  in `MemberApp.tsx`), with the hand-over callback. How it reads is in "Which
  copy the pen is on", below. The reader's first hint ends, for a writer: "To
  write for everyone with this part, tap Mark, tap the layer's name on the
  marking bar, then choose the Orchestra or Section layer." The Menu's line for that layer says the same.
- Section layer: a principal writes every part of the section they lead, not
  only a part they hold. The concertmaster writes every string part, as before.
  `sectionWriterUntil()` and `grantSectionWriter()` still put a writer on the
  part's `writers` list at each Send; a grant lasts a day.
- Because a principal must open a part to mark it, the server also hands a
  principal the other parts of the section they lead (`pieceParts` and
  `partsForPlayer` take the led seats, `ledSeats()`). The player page lists
  them with the chip "For your section" (a concertmaster's string books keep
  "For bowing"). They are left out of the concert's part book like bowing
  parts. The staff player card lists them as "(to mark for the section, as
  principal)".
- Reading is limited to those handed the part (Rules, above). A device that
  kept a copy of a part from before the Hub recorded hand-overs has no record,
  so its layer read is refused. The reader then calls `memberPart` with
  `{ path, handed: true }` once (`noteHanded()` in
  `functions/src/memberPart.ts`). The server runs the same test as serving the
  part (`partAccess`), writes the `partFetches` entry with no `sha256` (it sent
  no copy), and the reader listens again. It notes nothing for a part the Hub
  would not serve. The Parts view reads such an entry as an older copy.
- Marks already sent stay where they are and still draw; only who may write
  changed. Old `writers` entries run out within a day, and every Send asks
  again, so nothing needs refilling by hand.
- Owner, Admin and Librarian may delete a shared page a writer filled with
  junk, as before.

Known limits:

- A `partFetches` entry is not removed when a player moves to another section
  or the principal mark moves, so a player once handed a part can still read
  its shared layers until they are archived. The same is true of page turns.
- One drawn mark cannot be put on every part at once: each part is a different
  PDF, so the conductor writes each part's Orchestra layer in turn. The typed
  note on a Send is what reaches readers of that part. Nothing more is built
  for "all parts".
- "Everyone in that section" is read as: every player of the section sees the
  shared layers on the part they hold. A second flute sees the marks on Flute
  2, not the marks on Flute 1, because marks are drawn on a part's own pages
  and the second flute is not handed Flute 1. Reading another part's layer
  pages with no part to draw them on is not built.
- A part that belongs to no section (a single harp, a piano): its shared
  layers are read by whoever is handed it, and by the Owner, Admin and
  Librarian. Its Orchestra layer is written from an office account. Its Section layer has a
  writer only if the concert names a principal for that seat's section.
- The privacy page now has two sentences, the first new: "Only these people
  can send marks to a part for others to see: the office staff who can open
  the parts, the conductor among them, to any part; a section's principal, to
  the parts of their own section; and the concertmaster, to every string
  part." and "If you lead a section and send marks to one of its parts, those
  marks are shown, with your name and when you sent them, to everyone in the
  section who has that part and to the office staff who can open it. On a
  string part the concertmaster sees them too. Other players do not see them.
  The office can remove them."
- A conductor needs an office account (Owner, Admin or Librarian) to write the
  Orchestra layer.
- Proofs: `scripts/layers.emulator-check.mjs` (who writes, who reads, the
  principal's section, the hand-over note, a hire part),
  `scripts/member-sign-in.emulator-proof.mjs` (the Owner alone removes a
  sign-in in use, on AISO's rules; one sign-in a roster row by password and by
  Google); `scripts/turns.emulator-check.mjs` unchanged. Generated
  `firestore.aiso.rules` is 157,466 bytes.

### Security review of this change (2026-12-14)

An independent reviewer read the change before it merged and ran probes
against the real functions. What it found, and what was done:

- **High, shut.** An Admin could take a player's row with no delete at all:
  write a second member entry for the row at a Google address of their own,
  then confirm it through `bindGoogle`. Only the password step held a row to
  one sign-in. Now the Google step does too (`rowTaken()` in
  `functions/src/passwordSetupStore.ts`, called by `bind` and by `tie` in
  `functions/src/googleBindingStore.ts`). A staff entry has no row and ties as
  before.
- **Shut.** `isSectionBook()` passed the roster row's instrument along with
  the section it leads, so a violinist marked principal viola for a concert
  was named on the violin books. It now matches by the section alone where the
  seat has one.
- **Shut.** A principal given another section's part by a part change could
  write its Section layer. A part change says who plays a part; the Section
  layer follows the section led, and nothing else.
- **Shut.** The hand-over note (`{ path, handed: true }`) did not run the
  hire-rights test that serving a part runs. It does now, so a hire part the
  Hub will not send is never noted as handed.
- **Shut.** An Admin's "Invite this address instead" on a row whose sign-in is
  in use wrote the new entry and sent a link that could not work. The hook now
  stops first: "<name> signs in as <address>. Only the Owner can replace a
  sign-in that is in use. Nothing was changed."
- **Shut, from the reviewer's second pass.** A principal whose roster row
  names their book by instrument and the section by another word (Percussion
  and Timpani) had lost the Section layer of their own book. `sectionWriterUntil`
  gives it back: the part of the seat they lead, when that seat is their
  roster seat. `grantSectionWriter` now runs the hire-rights test too. And an
  entry already in use confirms its Google account again even on a row that
  had two sign-ins before this change; refusing it would have left it dead.
- **Shut, by Grant's decision (2026-12-14).** A roster row whose sign-in the
  Owner had removed could be taken by an Admin who added an entry of their
  own for the row and set it up first. Grant was asked whether only the Owner
  should invite a player whose row once had a sign-in. He first answered
  "Stay as is for now." (2026-12-14, 4:26 PM Eastern), then "Owner only"
  (the same day, 10:58 PM). Built:
  the server marks a row once it has had a sign-in (`memberRows/<personnelId>`,
  `functions/src/memberRows.ts`), and AISO's rules let a staff member who is
  not the Owner add a member entry only for a row with no mark
  (`scripts/gate-rules.mjs`, 9c). Invite says so before writing anything:
  "<name> has signed in to the Hub before. Only the Owner can invite them at
  another address. Nothing was changed." "Invite again" at the address
  already on file still works for an Admin.
  - The password step marks the row in its own transaction. A Google sign-in
    is marked on the player's first call to the member functions (their first
    page load), because `bindGoogle` is the school's own function and its
    bundle stays unchanged.
  - At a row's first mark, the row's other member entries that are not in use
    are deleted: they were made before anyone signed in on the row, and one
    left standing could be set up the day the player's sign-in is removed.
    Later marks delete nothing; by then only the Owner adds entries there.
  - Rows set up before this were marked once by the workflow "AISO mark
    member rows" (`scripts/aiso-mark-member-rows.mjs`): every row with a
    sign-in in use, and every roster id that shows one was used once (a
    record of parts handed, marks or a library of the player's own), even
    when the roster row itself is already deleted. It
    deletes nothing. It prints how many rows it marked, how many have two
    sign-ins in use, and how many have an invitation nobody used beside a
    sign-in in use; the Owner sees which on the player's card.
  - A mark holds nothing and is never removed, not even with the roster row:
    a roster id can be made again, and the player's marks and library outlive
    the row by up to 400 days.
  - Left, named: if the Owner invites a player at a new address while the
    player's old, never-used invitation is being set up in the same seconds,
    the row's first mark can delete the Owner's new entry. Nothing leaks; the
    Owner invites again.
  - Left, named: between the Google step and the player's first page load
    (normally seconds) the row has no mark. If the Owner removes that sign-in
    inside the window, the row stays unmarked. Shutting it would need a new
    Firestore trigger function on AISO; not built.
- **Left, named.** A row that has never had a sign-in (a player never invited,
  or a first link not yet opened) can still be taken by an Admin who adds an
  entry of their own and sets it up first, by a password link or, with no
  email, through Google. The real player is then refused, and the row is
  marked, so only the Owner can put it right. The Owner sees the extra entry
  on the player's card and a line in Sign-in history.
- **Left, named.** A principal's section is matched by the words in a part's
  label. A piccolo book is not a "Flute" book, so a principal flute does not
  write it unless it is their own; a section named for a family ("Low Brass")
  matches no book but the principal's own.
- **Left, named, older than this change.** A player chaired into another
  section for one concert keeps their roster instrument, so they are still
  served that instrument's book and now read its shared layers. They do not
  write it.
- **Left, named.** The Personnel Manager role can make a batch print of a
  piece's parts with the sent layers drawn on (Phase 6), though it cannot open
  a part in the reader and reads no layer page through the rules.
- **Left, named.** The label matcher lets a horn principal match a part named
  "Flugelhorn" (`namesInstrument` accepts a name that ends a longer word). It
  is the same matcher that decides whose part a file is.

## Privacy wording

"The Hub never shows your own marks to another player." Never "hidden from
admins": the orchestra owns its database, and whoever runs the Hub decides
who signs in as whom (`docs/reader-markings.md`, Rules).

## Layers of your own (2026-12-31, #reader-own-layers)

A player adds, names, orders, hides and deletes layers of their own on a part, as in Newzik. Nobody else sees them.
`member/ownLayers.ts` is the model, `member/LayersCard.tsx` the card.

- **Where.** Each layer is a private marks space of its own: `markings/{owner}/parts/{markKey(ownPath(path, id))}/pages`.
  The first, "My marks", is the part's own path, so marks from before are the first layer, untouched. The rules for
  private marks cover the others as they stand.
- **The list** is `prefs.own` on the part's settings doc: `{ [id]: { n: name, o: order, h: hidden, x: deleted } }`, a
  map so that a merge keeps what two devices each added. Eight in use at most, 200 ever.
- **Delete** sets `x`. The marks stay stored and unseen, as an erased mark does; Edit lists what was deleted, with Put
  back. The first layer cannot be deleted; Clear part takes its marks off.
- **In the reader** (`PartReader.tsx`). `owns` is each part's list, `ownAt` the layer the pen was last on, by part, for as
  long as the music is open. A page's reference is turned into the layer's own (`penRef`) as the pen goes down, and Undo, Redo,
  Erased, Clear, Select, stamps and text all follow it. Undo starts afresh when the pen changes layer. Each layer in use
  is listened to, hidden ones too, until the music closes: a change to the list stops no listener, for with no signal a new one is empty. One more layer is one more listener, never a canvas. The list counts only once every layer in it has its key.
- **Duplicate and copy** (2027-01-01, #reader-layer-copy, `member/layerCopy.ts`). On a layer's page, Duplicate makes a new
  layer "<name> copy" with the same marks, page for page, and puts the pen on it. Copy for another piece keeps the layer
  in memory until the app closes; Paste then stands under the layers of any part, and makes a layer there with the same
  marks on the same page numbers. A snapshot: marks made on the first one later are not in it. Erased marks are not copied.
  A shorter part leaves out the pages past its end and says how many. Deleting the new layer is the way to undo either. Newzik also takes a choice of pages; Select's
  Copy does that here, a page at a time. Only the player's own layers: a shared one is its writers' to send.
- **Hidden.** Nothing on a hidden layer is drawn, rubbed out, picked or cleared. A line written on it shows it again, all
  of it, and the reader says so. The pen goes to a layer that shows, if there is one, unless the player hid the one it is on with the tools open.
  A line written before the list has come goes on the first layer, which then shows if the list says hidden. Undo skips a deleted layer.
- **Marking opens** on the layer the player was last on, or one that shows if that one is hidden, never on a shared one. In a concert book each part has its own.
- **Deleted on another device** while the pen is on it: the pen goes to a layer that shows and the reader says so. While they write on a shared layer, nothing is said and that draft keeps its Undo. What was
  written meanwhile is on the deleted layer and comes back with it.
- **Outside marking** the switches are in More, Settings, Display, once there is more than one layer.
- **Marks from an older copy of a part**: Keep and Clear this page act on every layer that shows. A hidden one asks when it shows.
- **Sending a piece with marks** copies each layer the sender showed when they sent it and shows still; 300 pages at most,
  every layer together, and the lowest eight layers where two devices made a ninth. Hidden and deleted ones stay behind, and so does one made or shown since. The names do too:
  the recipient gets "My marks", "Layer 2", "Layer 3".
- **Deleting a piece** deletes the marks on every layer of it, then the list. A run that dies between finds them again.
- **Kept for offline** (`primeMarks`): the list, then the marks on every layer in use.
- **The office's batch print** draws what was sent on the shared layers only, so none of these.
- **The standalone reader** has no layers yet. Before it does, its export (`src/reader/readerExport.ts`) must ask for
  every layer: today it reads the first only.
- **After a player leaves**, the clean-up lists every marks space under their name, so these are in it.

## The layers' card, and the gray while marking

The layer's name on the marking bar opens a card (`LayersCard.tsx`, #reader-own-layers). It took the place of
the panel with Write on, Showing and This page.

- **A row is a layer**: the player's own marks, then the Orchestra and Section layers of this part, for whoever
  has them. The row the pen is on is blue. A tap on a row puts the pen on it; a shared layer takes the pen only from
  someone who may write on it. The gear says who writes there and who sees it, and renames or deletes one of the player's own. The eye shows or hides a layer.
- **The plus** opens a page for the name; Add puts the pen on the new layer. **Edit** renames in the row, moves, deletes and puts back.
- **Swiped**, a row of one of the player's own layers shows Delete. A delete asks nothing first and shows Undo, which brings the layer, its marks and the pen back.
- **This page** (Erased, Clear page, Clear part) is under the rows. Under each name is who sees that layer.
- **It grows out of the name** in a quarter of a second and goes back in 0.15 s. A finger on the page shuts it and
  leaves no mark; the Pencil shuts it and writes.
- **While marking, every layer but the pen's is gray and see-through**, at once, and in its own colours again when marking
  ends. `drawMarks` is told which layer stays bright by the screen alone (`paintInk`), only while marking. Save, Print,
  reading and concert mode never are, and the browser's own Print lifts the gray for as long as it prints.
  White-out and pictures stay as they are, or what they cover would show.
- Turning the gray on or off draws the marks again, never the page. After a Pencil's first line it comes once that line is kept, and
  a new mark counts as kept from the lift, before the Hub answers.

Checked in Chrome by `scripts/reader-layers.browser-check.mjs`.

## Settings per player per part

`prefs` in the settings doc, the same on every device: which shared layers
are hidden, the last send looked at, margin trim, landscape fit, remembered
zoom, the contrast boost, bookmarks. Written with a merge; read through a
parser that ignores anything it does not know.

The View button at the foot of the reader (#reader-view) holds these:

- **Trim margins** (`trim`): the reader finds the printed part of each page
  on a small drawing of it (a row or column counts once it has two dark
  dots, so a speck of scanner dust does not hold a margin open) and fills
  the screen with that. Marks are stored in the paper's own points, so a
  mark stays where it was written with trim on or off. A mark written in a
  margin that is trimmed away is not shown until trim is off again.
- **Fit width** (`wide`), offered when the screen is wider than tall: the
  page fills the width and scrolls down, as it already does on a phone held
  sideways.
- **More contrast** (`boost`): a darker, harder drawing of the page for a
  faint scan. It changes the page only, not the marks.
- **Two pages** (`two`, score view, #reader-score-view), offered when the
  screen is wider than tall: the page on screen on the left and the next
  one on the right, at one height, the pair fitted to the screen (zoom,
  trim and fit width act on the pair). A turn moves two pages, never past
  either end; a last odd page shows alone on the left. Pairs follow the
  page you are on (going to page 5 shows 5 and 6), not a fixed left/right
  layout, so a score whose first page is a right-hand page simply starts on
  the left. Each page is its own region with its own marks: every tool,
  Undo, the shared layers, the older-copy notice and Clear act on the page
  under the pen. The half-page turn is off while two pages show, and in
  portrait, or with the switch off, the reader is one page as before.
  Bookmarks, the layer switches and the view settings belong to the left
  page's part. The page `onTurned` notes (#reader-resume) is the left one.

The zoom a player leaves a part at (`zoom`, 1 to 3) comes back with the
part. Concert mode still opens on the whole page, and does not forget it.

**Bookmarks** (`bm`, #reader-bookmarks): a list of `{ p, n }`, a page of the
part file and the player's name for it, one a page, at most 30. The Bookmarks
button at the foot lists them and jumps; "Bookmark this page" asks for a
name. A bookmark belongs to its part file, by that file's own page number,
so in a concert book (several parts run on) it shows at the page where that
part's page now sits, and it is there whichever concert the part is opened
for. A replaced part keeps its bookmarks only if it keeps its Storage path.

### A marked copy (#reader-marked-pdf)

Save and Print hand over the part with the marks on it: the player's own,
and each shared layer they have switched on, on every page of what is open
(a concert book included). The copy is made on the device when asked, with
`pdf-lib` (loaded only then): each marked page gets one picture of its
white-out, drawn as plain paint, and one of everything else, multiplied
onto the page as on screen, by the same drawing code the screen uses. The
posted file is never changed, and nothing is uploaded. The file is named
"... (marked).pdf".

- "Marks in Save and Print" in the View tray turns it off for a part
  (`prefs.bare`): that part's pages then go as posted.
- A book with no marks goes as posted, untouched.
- If the copy cannot be made (a file `pdf-lib` cannot open), the player gets
  the plain part and is told the marks were left out.
- On a phone or tablet the share sheet must open from a tap. When making
  the copy takes longer than the tap allows, the copy is kept and the
  reader says "Your marked copy is ready. Tap once more."; the next tap hands it over at once.
- Pictures are 2.5 dots a point (180 to the inch), fewer on a very large
  page. A page turned in the file (a scan stored sideways) is placed by
  `overlayPlace`, whose corners the self-check holds; no turned scan has
  been seen through it on a real device yet.
- Not built: any block on hire parts in a player's own Save or Print (no
  hire part is posted: the ingest refuses them).

### A batch of marked parts, for the office (#reader-batch-print)

For paper players and subs. On the shelf of posted parts in "My library"
(Owner, Admin, Personnel Manager, Librarian), a piece has "Print a section's
marked parts": tick the parts, "Open N to print". `memberLibrary`'s `print`
op (`functions/src/sectionPrint.ts`) answers with ONE PDF: the ticked parts
in the piece's own order, each page with what was SENT on its Orchestra and
Section layers drawn on, then the layer's tag. It opens in the reader as a
plain file, and Print or Save there hands it over, so no print dialog opens
by itself.

- It draws with the reader's own code: `drawStroke` and `drawLayerTag`
  through a small adapter (`pdfPen`) that writes PDF operators, placed by
  `overlayPlace` on the box `shownBox` gives (the crop box inside the media
  box, as pdf.js shows it; `markedPdf.ts` uses the same). Do not give it
  drawing code of its own. The marks stay vectors: nothing is rasterised.
  White-out is laid first, as it is; ink is multiplied over the notes.
- Typed words and letter stamps are set in the PDF's standard fonts. A sign
  those fonts lack prints as "?".
- Nobody's own marks are in it, and no draft: it reads `partLayers` only.
- **Never for a hire-flagged work.** If any part of the piece is hire
  (`partRights(m, partsLicence)?.c === 'hire'`, permission on file or not, or
  rights that cannot be read), the whole piece is refused (403) and the
  shelf says "Hire material: its parts are not printed in a batch."
- Staff only (403 for a player). 9 MB of parts a batch (413): a 1st-gen HTTP
  function answers with 10 MB at most. Allowed with the reader on or
  read-only (`libraryOp`), not when it is off.
- Proof: `scripts/section-print.emulator-check.mjs` (in `rules-checks.yml`):
  every tool and every stamp, a page turned a quarter and cropped, the hire
  refusals, the size and input refusals. Not seen on the live site yet: a
  fixture office account cannot call a function.

## Who has their part (#reader-fetch-table)

Personnel, a concert, Parts: beside each player on each part the list says
"has it", "has an older copy" or "not yet", and each piece's heading counts
them ("12 of 15 have it").

- It reads `partFetches/{personnelId}`, which only the `memberPart`
  function writes, each time it hands a part's file to a player's device:
  the path, the time, and the posted copy's `sha256`. "Has it" is that hash
  equal to the copy posted now (a part posted with no hash counts by its
  path). "Has an older copy" is a record with another hash: the part was
  replaced since.
- Rule: read by the Owner alone, and the column shows only for the Owner.
  The players' privacy page says "Only the Hub's owner sees ... the record
  of parts opened", and this is such a record. To show it to an Admin, the
  Personnel role or a Librarian, change that sentence and the rule together
  (the Librarian role reads no roster, so it would see ids, not names). No
  client writes it. A player reads none, their own included.
- What it cannot say. It is a record of the Hub handing the file over, not
  of a player looking at it. A device that saved the part before this was
  switched on (December 2026) says "not yet" until the part is opened
  again with a connection. A player who printed a marked copy from another
  player's device is not known to it.
- The record goes with the roster row (`scripts/aiso-after-concert.mjs`).

## Which copy the pen is on, and books (2026-12-14)

Grant, 2026-12-14: "It's very hard to tell whether you're writing on your own
part or the orchestra's part. [...] Which one are you marking to? [...]
Especially for someone that doesn't normally use digital parts? Also, the
marking function being able to write to layers should also be available in
the book that is created."

**The control** (since Jan 1, 2027, #reader-layer-name; Grant: "the layer thing
that opens at the top of the page when in marking mode is no longer needed. It's
on the marking bar, and it also just takes more room away from the screen").
The marking bar names the layer the pen is on, at every width: "My marks", a
layer of their own, "Orchestra layer" or "Section layer". A tap on the name
opens the layers, each with who sees it under its name, and a tap on one puts
the pen there. On a shared layer the button has the layer's shape and is filled
with its colour, and the 4 px frame in that colour is round the page. VoiceOver
says the layer, and who sees it, as marking opens and at each change. From Dec
14 to Jan 1 this was a row at the top of the page with two choices, "Only me"
and "Everyone with this part", and a line under them.

What that line also said is said only when it matters, over the page and
without moving it, until the next touch: that the pen is back on their own
copy, that a mark was made, changed or taken on another part (two pages up, or half of
the next) where the pen is on another layer, and
that a Tacet or front page takes no marks (once they try). Pages not sent are
the number on Send.

- Mark always opens on the writer's own marks. Closing the tools (Done) puts the pen
  back there too, so an Apple Pencil with the tools shut writes on the
  writer's own copy.
- The swatches (pen colours) show only on the writer's own layers: a shared mark is always
  its layer's colour.

**In a book** (the concert's part book, a setlist, a score book) the seat is
the seat of the part on the page: `ReaderMarks.layerFor(path)`, answered by
the same functions as a single part (`sectionLayer` in `MemberApp.tsx`,
`layerFor` on `LibrarySheet`; a piece of one's own library never has one).
The client never grants a layer: `memberPart` and the rules still decide at
each Send.

- Turning to a part the writer may not write for everyone (or whose layer is
  a different one) puts the pen back on their own marks, says so ("The pen is
  back on your own copy. Only you see what you write on this part."), and
  stays there until they choose again. On a part with no seat the card
  offers no shared layer to write on, and says "You cannot write for everyone on
  this part."
- A stroke in flight is kept in the space it started in, on the part it
  started on, whatever the page does under it.
- A draft belongs to its part. **Send covers only the part on the page**: in
  a book the button reads "Send this part", and the prompt names the part
  and says how many other parts of the book have marks that are not sent
  with it. Other parts' drafts are kept as drafts, never sent with it and
  never dropped. When the part on the page has nothing to send but another
  does, the top bar (the marking bar while marking) shows "N not sent", which turns to the next such part.
- The Menu's Layers switches, the Changes list (the part on the page first)
  and the hand-over check all follow the part on the page; the listeners
  were already per part.

Not changed: who may write or read, the rules, `memberPart`, what is stored.
The conductor's own player sign-in still has no seat on a score (the
Orchestra layer is written from an office account, and the Section layer
never covers a score).

## What the Hub already holds (checked 2026-12-13), and what that changes

| Asked | Found | Effect |
|---|---|---|
| Principal flag | `concertPersonnel/{eventId}.principals` (per concert, #section-principal); `personnel.concertmaster` (standing, #concertmaster, PR 350, already serves every string book "for bowing") | Section writers come from both (a principal for every part of their section since 2026-12-14). `personnel.sectionLeader` is not used: nothing shows it to a player. |
| Paper-player flag | none | No paper list. Any player prints their own marked part. Batch printing waits, as planned. |
| How subs sign in | as every player (status `SubList`) | No guest link needed. Subs get the layers like anyone. |
| Rehearsal order | `events/{id}.pieceIds`, in order | Not offered as a book (Grant, 2026-12-19): the order is on the calendar and from the podium; players open the concert's whole book or one piece. |
| Record of part downloads | none on the server; `activityLog` `part.open` is Owner-only and names no path | `memberPart` records each fetch itself: `partFetches/{personnelId}` = `{ parts: { [partKey]: { path, at, sha256? } } }` (Admin SDK; no client writes it, and only the Owner reads it). No player write is widened. |
| Work and part identity | `repertoire/{pieceId}.memberParts[]` `{ label, role, path, sha256 }`; marks carry `path` | Enough. Layers key on the path. |
| Rights flag | `repertoire/{pieceId}.partsLicence.status`; the ingest refuses rental and non-commercial sets | No hire part is ever posted, so there is nothing to block yet. |

A player's client cannot see who else holds a part (by design, #parts-guard),
so "everyone holding that part" is reached by keying the layer to the part
file, not by a list of readers.

## Not built

A desk layer; live notices or pulsing marks; a history screen; automatic
page-difference detection on a replaced part; any promise that a conductor's
marks on a score appear on parts; anything for hire-flagged works.

Guest access for subs is not built because it is not needed: a sub is an
ordinary roster row (status `SubList`) and signs in as every player does (see
above, and `docs/reader-pilot.md` section 6).
