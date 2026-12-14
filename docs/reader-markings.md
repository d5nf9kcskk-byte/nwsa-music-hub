# Markings on parts (#reader-markings, personnel orgs)

Phase 1 of the reader plan: a player writes on their own part in the Hub's
reader and finds the same marks on every device and every later visit, with or
without signal. AISO only. The school's build and rules do not change.

## What a mark is

A stroke: the tool, a colour, a width, and its points. Points are **PDF points
on the page as the reader shows it at scale 1** (pdf.js's viewport: the page's
own crop and rotation applied, origin at the top-left). Never screen pixels.
Zoom, the sideways fit and the device's size never move a mark. This is the
rule `PdfSigner.tsx` and `pdfStamp.ts` already use.

Points are thinned (Ramer-Douglas-Peucker) and stored to a tenth of a point,
six characters each, in one string per stroke.

## How a player marks (changed 2026-12-13, from the competitor research)

There is no marking mode to leave, and nothing to save or cancel: every
stroke is saved as it is made.

- **With an Apple Pencil.** The Pencil draws the moment it touches the page.
  A finger turns, zooms and presses buttons, and never draws while this
  device uses a Pencil, so a resting palm leaves no mark. Nothing needs a
  finger while the Pencil is down: the tool strip has page arrows the Pencil
  can tap.
- **Without one.** One tap on the pencil button, then one finger draws and
  two fingers move or zoom the page. Drawing ends by itself 7 seconds after
  the last mark or tool press (`DRAW_IDLE_MS`), or on Done.
- **The tool strip** is one row with every control in view: pen, highlighter,
  eraser, undo, redo, three colour dots. It shows while marking and puts
  itself away with the pause above. Undo and redo cover a stroke, an erase
  and a cleared page.
- **Strokes** are a fixed width, lightly smoothed. Nothing reads pressure,
  which can be zero in a Home Screen web app.

Kept from the first design: the Mark / Done button in the header (it is the
pencil button, and for a Pencil user it only shows the strip), and "Write with
a finger" for a device that has seen a Pencil whose owner left it at home.

## Where marks live

```
markings/{ownerId}/parts/{partKey}/pages/{pageId}
  { sha256, strokes: { [strokeId]: { tool, color, w, pts, t, x? } } }
```

- `ownerId`: a player's `personnelId`; for staff, `staff:<account uid>`.
- `partKey`: the first 40 hex characters of the sha256 of the part's Storage
  path (the idea of `partLockKey` in `functions/src/partReplace.ts`). The path
  names the part; a replaced file keeps its path, so it keeps its marks.
- `pageId`: the page number in the part, from 1. A page whose doc is full
  spills into a second doc, `<page>b`.
- `sha256`: the copy of the part the page's marks were last made or kept on.
- A stroke: `tool` (`pen`, `hi`), `color` (`k`, `r`, `b`), `w` (width in
  points), `pts` (the points), `t` (made at, ms). `x` (erased at, ms) is the
  tombstone.

## Merge rule

Every write is a merge at a field path: `strokes.<id>` for a new stroke,
`strokes.<id>.x` to erase one or bring it back. Two devices that add different
strokes never touch the same field, so both strokes stay, in any order, online
or not. The only shared field is one stroke's `x`: there the last write wins.

Erasing never deletes a stroke. It sets `x`, so Undo can clear it and nothing
merges destructively. Erased strokes older than a week are dropped only when a
page's doc needs the room.

Firestore's own offline queue carries the writes. A player's phone keeps
Firestore on the device from the second visit after a sign-in (CLAUDE.md,
"Firestore local cache"), so marks made with no signal upload when it comes
back. In the first session after a sign-in the queue is memory only: marks made
offline there are lost if the app is closed before the signal returns.

## Size

A page doc takes at most 600,000 bytes of strokes and 1,000 strokes (Firestore
allows 1 MiB a doc; the rules allow 1,500 strokes). Past either, new strokes go
to the page's second doc. With both full, the reader says the page is full.

Firestore has a second limit, on a document's index entries: 40,000 of them
and 8 MiB in all. A stroke's points are one packed string, not an array, so a
stroke costs about 14 entries, not hundreds; even so the 8 MiB runs out near
2,000 strokes on a page. Two guards (2026-12-13): the `strokes` field is
exempt from indexing in AISO's project (`firestore.aiso.indexes.json`,
deployed by `deploy-rules.yml`; nothing ever queries it), and the 1,000-stroke
cap keeps a page doc inside the limit in a project that has no exemption.
Each new orchestra's project needs the same exemption.

An erased stroke is kept 30 days before a full page may drop it.

A page doc also says which piece and part it is on, in words: `path` (the
part's Storage path, which holds the piece id) and `part` (its label). The
doc's address is only a hash of the path, so these are what let marks be
matched again when a file is replaced under another name.

## Rules

Added to AISO's generated rules only, by `scripts/gate-rules.mjs`
(`firestore.aiso.rules`); the school's `firestore.rules` is untouched and
refuses the path through its catch-all.

- Read, create and update: the owner only. A player is the owner of
  `markings/<their personnelId>` (`isMemberOf`: an honoured sign-in whose roster
  row is active); an Owner, Admin, Personnel or Librarian account of
  `markings/staff:<its uid>`. No staff session reads a player's marks. A roster
  id that starts with `staff:` owns nothing.
- What the rules do not stop: an Owner or Admin decides who signs in as a
  player, so one who invites a second address onto a player's roster row
  signs in as that player and sees that player's marks, as with every other
  player record. Marks are private from colleagues, not from whoever runs
  the orchestra's Hub.
- An owner can write as many pages as they like in their own space (each at
  most 1 MiB, Firestore's own limit). The rules do not count pages.
- A page doc holds exactly `sha256` (a string of at most 64 characters) and
  `strokes` (a map of at most 1,500 entries), and optionally `path` and `part` (short strings). `partKey` is 40 hex characters;
  `pageId` is a number from 1 to 9999, with an optional `b`.
- No client delete.
- The rules do not check each stroke's shape (rules cannot loop a map). Only
  the owner reads the doc, and the reader ignores any stroke it cannot parse.

Proved in `scripts/markings.emulator-check.mjs`.

## Concert books

A concert book is several parts joined into one PDF, with a TACET page for a
piece the orchestra does not play. The reader is given, for each part in the
book, its path, sha256, first book page and page count (`bookSpans`), and maps
a book page back to (part, page) (`pageRef`). Marks made in a book and in the
single part are the same docs. A TACET page maps to nothing and takes no marks.

## A replaced part

Marks are kept by page number. When the page's `sha256` is not the open copy's,
the reader shows the marks and says they were made on an older copy, with
**Keep** (sets `sha256` to the open copy) and **Clear this page** (erases every
mark on it; Undo brings them back). Drawing on the page also keeps them.

## Retention

Marks are private to their owner and stay after the concert.
`scripts/aiso-after-concert.mjs` deletes a player's marks only in the run that
removes the player's roster row, or in the first run after the row was
deleted in the app. Signing out does not touch them. Staff marks are never
deleted by the script.

## Around the reader (added 2026-12-13, from the competitor research)

Four small things on the player's page and in the reader. None of them
writes anything to the Hub.

- **Open my part.** The Next call card has one button that opens that call's
  parts in program order: one part alone, or several as a book. A rehearsal
  with no program of its own opens the next concert's book. Concert day
  keeps its own Part book button.
- **Parts come ahead.** Once the page knows a player's parts, each one this
  device does not hold (or holds an older copy of) is fetched, one at a
  time, into IndexedDB only, while the page says how far it has got. It
  runs only while the Hub is open and in front: a phone stops a web page's
  downloads otherwise. Not in the Musician view, and not when the browser
  asks to save data. A part's chip reads "On this device" only after its
  stored bytes have been read back and hashed to the part's `sha256`, each
  time the page loads its list; a part that fails is fetched again.
- **Concert mode** (revised 2026-12-13 after the research's challenge
  round). One button in the reader. Page turns and the Pencil keep working;
  finger drawing, zoom, Save, Print, notes, hints and questions are off. A
  tap on the left 35% of the page goes back; anywhere else goes on. Pedals:
  a held pedal's repeats are ignored, and so is a second press the same way
  inside 150 ms (`PEDAL_MS`); a press the other way is never held back. A
  lock shows in the corner: tap it, then Unlock (no hidden hold). Neither
  Escape nor the browser's Back (an edge swipe on an iPad) closes the part
  while it is on. There is no next-piece switcher to keep: a concert book
  is one run of pages, so the next piece is the next page.
- **Stage check** (cut down the same day). No screen of its own. The
  concert-day card already says when every part for tonight is on this
  device; that now stands on the byte check above. On concert day the page
  also keeps the screen awake itself and says whether it is, asking again
  each time the Hub comes back to the front. Do Not Disturb, Auto-Lock and
  the battery cannot be read by a web app, so the card says them once, with
  "Got it".

Not covered: a notification from another app can still show over the Hub;
only Do Not Disturb stops that. A new version of the Hub is never applied
by itself: it waits for a tap on Refresh, and that notice sits under an
open part.

## Not in Phase 1

Shared layers, stamps and text, marks in Save and Print, pressure-sensitive
width, a white-out pen, a strip the player can drag. Ink feel with a real Apple Pencil is Grant's test on his iPad.
