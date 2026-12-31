# My library and setlists (#reader-library, personnel orgs)

Phase 3 of the reader plan. Phases 1 and 2 (`docs/reader-markings.md`,
`docs/reader-layers.md`) put marks and shared layers on the parts the
orchestra hands out. This lets a signed-in member keep **their own PDFs** in
the Hub, read them in the same reader with the same marks, and line them up
with their Hub parts in a setlist. AISO only. The school's build and rules do
not change. No second reader is built: a personal file is one more path the
existing reader, mark store and part store are given.

## Who has a library

The owner ids are the marks' own (`markOwner`): a player's `personnelId`, or
`staff:<account uid>` for an Owner, Admin, Personnel or Librarian account.
An archived player (#roster-ended) has none, as with everything else.

## Where it lives

```
Storage    members/library/{owner}/{fileId}             the PDF, nothing else
Firestore  library/{owner}                              { sentDay, sentCount, quota? }  server only
           library/{owner}/files/{fileId}               one per file
             { state: 'pending'|'copying'|'ready', uid, size, sha256, title, composer,
               tags: [..], hire, from?: { name }, at, exp? }
           library/{owner}/recordings/{id}              recordings with any piece (docs/reader-longtail.md)
           library/{owner}/setlists/{id}                { name, items: '<JSON text>', at }   id "00" to "49"
           library/{owner}/offers/{id}                  a piece someone sent, waiting
             { from, fromName, fileId, title, composer, size, marks, at, exp }
```

- `fileId` is 20 letters and digits the server picks. The file doc's id is
  the object's name, so a Storage rule finds it with one read.
- A setlist item is `{ k: 'lib', id }` (a library file) or
  `{ k: 'part', path, label, piece }` (a part the Hub gave this member).
- Marks need nothing new: they are the Phase 1 private layer at
  `markings/{owner}/parts/{markKey(path)}`, where `path` is the file's
  Storage path. View settings and bookmarks are that part's settings doc.
- Bytes on a device are the part store's (`hub-member-parts`, IndexedDB,
  keyed `uid|path`, wiped at sign-out). "On this device" stands on the same
  read-back-and-hash check, against the file doc's `sha256`.

## Limits (named, and where each is enforced)

| Limit | Value | Enforced by |
|---|---|---|
| One file | 25 MB, `application/pdf`, starts with `%PDF-` | Storage rule (size, type), then the server at commit (real size, first bytes) |
| One member's library | 500 MB and 500 files; audio and recordings (500 of them) count in the same 500 MB | the server, in a transaction, before an upload is let in and again when a sent piece is accepted |
| Title, composer, tag | 200, 120, 30 characters; 10 tags | Firestore rules and the server |
| Setlists | 50 lists (the id is one of fifty slots); 100 items each, stored as JSON text of at most 100,000 characters | Firestore rules (count and size); the app (100 items, known shapes, on write and on read) |
| Sending | 20 a day a sender; an offer waits 30 days | the server |
| Waiting offers | 30 a player, 5 of them from one sender | the server |

`library/{owner}.quota` (bytes) raises one member's total; only the console
writes it. Nothing is enforced only in the app.

## How a file gets in (and why this way)

A Storage rule may read two Firestore documents, and telling an active
player already takes both, so a rule cannot also count a quota. And a 1st
gen function body is capped at 10 MB, too small for a conductor's score. So:

1. The app asks the `memberLibrary` function to **begin** (size, title,
   composer, tags). The server checks the sign-in as every member function
   does, sums the member's files (ready and pending) in a transaction,
   refuses over the limits, and writes the file doc as `pending`, naming
   the account and ten minutes.
2. The app uploads straight to Storage. The create rule reads that one doc:
   pending, this account, not expired, no larger than declared, a PDF by
   type, and no object there yet. Nothing else can be written, and nothing
   is ever overwritten.
3. The app asks to **commit**. The server reads the object: real size, the
   `%PDF-` start, its sha256. It marks the doc `ready`, or deletes object
   and doc and says why.

A pending doc counts against the quota. One left behind is swept (object
and doc) by the member's next begin once it has expired.

## Rules (AISO's generated files only, added by `scripts/gate-rules.mjs`)

- **Storage** `members/library/{owner}/{file}`: `get` for the owner alone
  (an active player whose entry names that roster id, or the staff account
  itself); `list` for nobody; `create` as step 2; no update, no delete.
- **Firestore** `library/{owner}`: the owner reads; nobody writes.
  `files`: the owner reads; the owner may change only `title`, `composer`,
  `tags` and `hire` on a `ready` doc; no client create or delete.
  `setlists`: the owner reads, writes and deletes, keys and sizes held.
  The id is a slot, `00` to `49`, so the rules hold the count; `items` is
  JSON text of a held length, because rules cannot look inside a list.
  `offers`: the recipient reads; nobody writes.
- Delete goes through the function, after the app's confirmation: the file
  doc first (it is the upload's ticket, so nothing can land behind it),
  then the object, that file's marks and settings, and the object again. Renaming and retagging are
  the client's own writes.
- Proved in `scripts/library.emulator-check.mjs` (another member cannot
  get, list or overwrite; over-size, over-quota and a non-PDF fail; an
  archived player is out), dry-run compiled against `aisymphony-hub`, and
  reviewed independently before merge.

## The reader add-on (#reader-addon)

The library is the reader's. Its Firestore rules sit in the reader's block
and every write there starts with `readerOpen()`; its Storage block and the
`memberLibrary` function follow the same state (`libraryOp`).

- **on**: everything here.
- **read-only**: pieces and setlists list, open and keep on the device. A
  person may still delete a piece and decline an offer (both through the
  function), so what they uploaded is always theirs to take away. Nothing
  is added, renamed, retagged, sent or accepted; setlists do not change;
  the Storage rule takes no upload.
- **off**: no rules for `library/**` or `members/library/**` (the
  catch-alls refuse), the function answers 404, and neither page loads the
  library's code.

## What the security review found (2026-12-14), and what was done

An independent review found no way for anyone but the owner to read,
overwrite or delete a file. It found these, each shut and proved in
`scripts/library.emulator-check.mjs`:

- An upload could land as its record was deleted, leaving bytes nothing
  counted. Now the record goes first, the object is deleted twice, and
  every `begin` and `accept` removes bytes with no record.
- Deleting a piece while it was still arriving from a send left a record
  with no size. `accept` now finishes in a transaction and removes the copy
  when the record is gone.
- An upload could carry its own download filename or a gzip marking. The
  Storage rule refuses both, and the server never unpacks what it reads
  (see the live test below for what the rule takes as unset).
- Setlists were bounded in items but not in size or number. See Limits.
- Offers past their time filled a recipient's thirty for good. They are
  deleted at the next send and never counted.
- A send to a roster address took a little longer than one to a stranger.
  Every send now takes at least 1.5 seconds.
- An accepted piece took the sender's current title; it takes the offer's.
- The marks that travel with a piece were read all at once; they are read
  a page at a time, up to 300 pages and 8 MB.
- The Storage rule's player was any entry that says `member`; it is now
  exactly a player's entry, as Firestore's rule and the function ask.
- The after-concert cleanup could reach a staff library through a roster
  row named `staff:...`; it never reads one now.

Known and left as they are: bytes uploaded on a ticket and never checked
in are readable by their uploader, counted, until that person's next
import or the ticket's sweep; the sending guards (no received piece, no
hire piece, no Hub part) stop honest mistakes, not someone who downloads a
file and imports it again; an Admin can give a roster row a second sign-in
and so read that player's page, library included, which leaves an invite
and a sign-in receipt (true of the player page before this, and worth its
own decision).

Update, 2026-12-14: on AISO's rules a player's sign-in entry that is in use
(it has `googleSub` or `boundUid`) is deleted by the Owner alone, so an Admin
can no longer delete it first. An Admin can still invite their own address to
a roster row with no sign-in in use yet (`docs/reader-layers.md`, 2026-12-14).

### The second pass, on the fixes (2026-12-14)

A second reviewer read only the fix commit. Nothing lets one player read,
overwrite or delete another's files. What it found, and what was done:

- The upload rule asked for no download filename and no encoding by
  testing each against `null`. The emulator reports an unset one as
  `null`; nothing published says the live store does. If it reports `''`,
  `inline` or `identity`, every real import would be refused. The rule now
  takes any of those as unset, and `commit` clears the headers, the cache
  words, the language and every custom key on the object itself (`plain`),
  as `accept` does on a copy. **The first real import on the live project
  (2026-12-14, a staff account) was refused with 403 at this rule**, while
  `begin` answered 200 and wrote the ticket. With the two header lines out
  (#377) the same import went through: upload, check-in, the list, the
  bytes fetched back after the device's copy was removed, the reader, and
  a delete. The live store's answer showed why: it fills unset in before
  the rule reads it, the encoding as `identity` and the filename as
  `inline; filename*=utf-8''<the object's id>`, and it hands the uploader
  a link token. The rule now takes unset (the emulator's `null`) or
  exactly those two values, and refuses anything else, so no filename or
  gzip marking of the uploader's choosing is ever on an object, checked in
  or not. Not seen on the live bucket: that `commit` cleared the token.
- A reviewer of #377 noted that an upload never checked in stays, readable
  by its owner alone but with that link token, until the same player's
  next import or accept sweeps it. It can be 25 MB of anything typed as a
  PDF, inside that player's own 500 MB. Now a job on a clock
  (`.github/workflows/aiso-library-sweep.yml`, running the
  function's own `sweepAll`) removes it, bytes and record,
  once its ten-minute ticket has been out for a minute, whether or not
  its owner ever comes back. How soon: the workflow asks GitHub for every
  hour, but GitHub runs this repository's hourly crons about twice a day
  (measured 2026-12-14 on the hourly AISO deploy), so the workflow also
  runs after every merge to main. Count on "within about a day", not
  seventy minutes; `gh workflow run aiso-library-sweep.yml --ref main`
  runs it now. The same run removes bytes that have no record. It is a workflow
  and not a scheduled function because a scheduled function needs Cloud
  Scheduler switched on in the project, and the deploying account may not
  do that (the functions deploy of 2026-12-14 was refused there).
- One offer accepted on two devices at once left two copies (both
  counted). The finishing transaction now reads the offer, and the second
  copy is removed.
- A sender's marks could still stop an accept: a page that no longer fits
  once rebuilt under the new ids, erased ink that was read but not
  charged, or thousands of pages written one at a time. Ink is charged as
  it is read, erased or not; a page that will not store is left behind;
  300 pages at most travel, every layer counted together.
- A commit right at the ten-minute edge could return a piece that the
  sweep then deleted. A ticket past its time is never checked in.
- The cleanup's marks loop could still reach a `staff:` id through a
  roster row named that way. It never reads one now.
- The cleanup deleted only files that have records. It now also empties
  the folder of each library it removes.

Not shown anywhere but the live store: whether the create rule runs when
the last chunk of a resumable upload lands (the emulator checks then). If
the live store checks only when the upload starts, bytes could land behind
a delete, or a second upload on one ticket could replace bytes already
checked in. Bytes with no record are removed at that person's next import
or accept, by the sweep on a clock, and when their library is cleaned up. One upload begun before a
delete and finished after it, on the live project, settles it.

## Sending a piece to another member

- Only a file the sender **imported**: a file that arrived by a send
  (`from`), a file marked **hire or rental** (`hire`), and a file whose
  sha256 is a part the Hub posts are refused by the server. Hub parts are
  not in the library at all, so they cannot be picked.
- The sender types the colleague's **Hub email**. Players do not see the
  roster, so there is no list of names, and the answer is the same whether
  or not the address is a player's ("If that address is on the roster,
  they will see it").
- The recipient sees the offer (title, sender's name from the roster,
  size) and **accepts** or declines. Only on accept does the server copy
  the bytes into the recipient's library, under the recipient's quota. The
  recipient's new file is `copying`, and counted, until the bytes land.
- The sender's marks do not travel unless they tick "Send my marks too":
  then the server copies them into the recipient's own private marks,
  where the recipient can erase them.
- The Hub never makes or shows a link to a file, and takes the upload's
  own link token off the file when it checks it in. (Someone with
  developer tools can still mint a link to a file they may read, as with
  any file in Storage; it shares only what is theirs.) A staff account that is not on the
  roster can send but cannot be sent to.

## Reading

- **Search** is on the device: title, composer and tags of the synced list.
- **A setlist** opens as one book through the concert book's own join and
  page map, so marks made in a setlist and in the single file are the same
  marks. A Hub part in a setlist is served by `memberPart` as ever: once
  its call is over it opens only from the copy kept on the device. Hire
  material with no publisher permission in date (#reader-addon,
  `partRights`) is held back here as in the part book: not offered, not
  fetched, and not read from a kept copy.
- **Score view**: two pages side by side when the reader is wider than
  tall (a switch, remembered per file). The half-page turn stays for
  portrait.
- **Scan**: the camera input the browser offers, pages joined with
  `pdf-lib`, then the same begin, upload, commit.
- **The orchestra's parts** (#library-shelf, 14 Dec 2026): the office's
  library, and only the office's, lists every part posted in the Hub, by
  piece, under its own PDFs. Nothing is copied into the library and nothing
  counts against its quota: the list is the Repertoire's posted parts, read
  as the office already may. A part opens in the one reader with that
  person's own marks (`staff:<uid>`), keyed by the part's path, so they are
  the same marks in a setlist and in Repertoire's reader. The device keeps
  a copy once a part is opened, and uses it unless a newer one is posted or
  there is no signal. Search takes a piece's title or composer, or a part's
  name. A player's library has no such list: their parts are on their page.
  An Owner, Admin or Librarian also writes the part's Orchestra layer from
  here, as in Repertoire's reader (`layerFor` on `LibrarySheet`, 14 Dec
  2026; who writes which layer is in `docs/reader-layers.md`). A PDF of one's own never has shared layers: nobody else has it.
  Not built: grouping by concert, a hire-material block for the office
  (Repertoire has none).

## How long it is kept, and what the privacy page will say

Files follow the marks' rule: kept while the member is on the roster, then
400 days after the roster record is deleted (`aiso-after-concert.mjs`),
then deleted. A file the member deletes goes at once, with its marks.

The privacy page changes in the same pull request as the library (repo
rule #player-privacy; **Grant approves the words before that merge**):

> What it keeps: The music you add to your own library, with the title,
> composer and tags you give it, and the setlists you make. Add only music
> you may keep a copy of.
>
> Who sees it: Your library is shown only to you. The office's screens do
> not show it. If you send a piece to another player, they get a copy with
> your name on it, and your marks only if you choose to send them.
>
> How long: Your library stays while you are on the roster. A piece you
> delete is deleted at once, with your marks on it. After your roster
> record is deleted, what is left is kept for up to 400 days and then
> deleted.

As with marks, the app shows a library to nobody else, but the orchestra
owns its database: do not promise "hidden from the Hub's owner".

## What the review of 2026-12-14 (Phase 6) changed

Each is proved in `scripts/library.emulator-check.mjs` and pinned in
`src/shared/library.selfcheck.ts`.

- A send is counted against the day's 20 before anything else is read, and a
  send refused because the piece is one of the Hub's parts costs a send.
- One sender holds 5 of a colleague's 30 waiting places at most.
- An offer from a player who has since left the roster cannot be accepted
  (410). An offer from the office carries "(office)" after the name, or
  "The office" when the account has no name (`officeName`).
- Every sweep takes a download link off a piece or a recording
  (`unlink`). The live store mints no link by itself; this is for one made
  by hand in the console.
- A delete marks the record `gone` first and removes it last, so a delete
  that dies half way is finished by the next sweep, and no marks page is
  left without its piece. A sweep works 25 tickets at once: 500 stale
  tickets go in under a second on the emulator.
- A second sign-in entry for a roster row cannot set a password while the
  first is bound (`passwordSetupStore.ts` `bind`), so an Admin cannot open a
  player's library by inviting their own address to that row. Each password
  set leaves a receipt in Sign-in history. Still open: an Admin can delete
  the player's entry first; that is visible and receipted
  (`docs/reader-pilot.md`, section 6). Update, 2026-12-14: closed on AISO's
  rules for a sign-in in use; only the Owner deletes it
  (`scripts/gate-rules.mjs`, proved in
  `scripts/member-sign-in.emulator-proof.mjs`).
- `memberPart` refuses an id that starts `staff:`.
- Known and left: an office account's own reader space is keyed
  `staff:<uid>`, so an Owner reset of that sign-in orphans it.

## Not built

Import from another service's account, cloud-drive connectors, audio or a
metronome, optical music recognition, a paid tier or any payment code, a
public share link, folders (tags instead), sharing a setlist.

## Fair Copy documents

Neither `VISION.md` nor `NON-GOALS.md` forbids a member's own files. The
vision's v1 list did not name them, so this pull request adds one line
there; the non-goals are unchanged (this is not a general file drive, and
no personal-ops feature is added).
