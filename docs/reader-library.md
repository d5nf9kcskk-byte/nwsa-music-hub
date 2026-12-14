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
           library/{owner}/setlists/{id}                { name, items: [..], at }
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
| One member's library | 500 MB and 500 files | the server, in a transaction, before an upload is let in and again when a sent piece is accepted |
| Title, composer, tag | 200, 120, 30 characters; 10 tags | Firestore rules and the server |
| Setlists | 100 items each (rules); 50 lists (the screen) | Firestore rules |
| Sending | 20 a day a sender; an offer waits 30 days | the server |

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
  `offers`: the recipient reads; nobody writes.
- Delete goes through the function: object, file doc, and that file's marks
  and settings, after the app's confirmation. Renaming and retagging are
  the client's own writes.
- Proved in `scripts/library.emulator-check.mjs` (another member cannot
  get, list or overwrite; over-size, over-quota and a non-PDF fail; an
  archived player is out), dry-run compiled against `aisymphony-hub`, and
  reviewed independently before merge.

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
  its call is over it opens only from the copy kept on the device.
- **Score view**: two pages side by side when the reader is wider than
  tall (a switch, remembered per file). The half-page turn stays for
  portrait.
- **Scan**: the camera input the browser offers, pages joined with
  `pdf-lib`, then the same begin, upload, commit.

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

## Not built

Import from another service's account, cloud-drive connectors, audio or a
metronome, optical music recognition, a paid tier or any payment code, a
public share link, folders (tags instead), sharing a setlist.

## Fair Copy documents

Neither `VISION.md` nor `NON-GOALS.md` forbids a member's own files. The
vision's v1 list did not name them, so this pull request adds one line
there; the non-goals are unchanged (this is not a general file drive, and
no personal-ops feature is added).
