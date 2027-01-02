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

# AISO player page, reader and sign-in (2 of 3)

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## Players sign in by invitation (Nov 2026, #member-sign-in, personnel orgs) (part 2)

- **Parts open in the in-app reader, and a part a player has opened stays on
  the device until sign-out** (#parts-reader). `member/PartReader.tsx`
  (pdf.js legacy, tap zones 25/50/25 (`SIDE_ZONE`, #tap-zones) / swipe / arrow keys, wake lock taken while open
  and dropped on close, refusals swallowed). Never a link or `window.open` to
  the PDF: a Home Screen app on iPhone can lose its way back (WebKit 290847).
  The bytes (from `memberPart`) live ONLY in IndexedDB `hub-member-parts` (`member/partStore.ts`),
  keyed `<uid>|members/parts/...`; never Cache Storage, never the SW.
  `clearParts()` deletes the whole database on Sign out AND whenever auth
  goes null (AuthGate, personnel builds only). "Updated" = the kept copy's
  sha256 is not the card's `memberParts[].sha256`; online it refetches,
  offline it opens the kept copy and says so. Personnel builds PRECACHE
  everything the reader needs to open a saved part (Dec 2026): pdf.js's
  chunk, its `.mjs` worker, and its decoders
  `assets/pdfjs-wasm/{jbig2,openjpeg}.wasm`. A runtime cache missed a part
  saved in the first visit after install, which is never SW-controlled.
  Scanned parts (CCITT fax, JBIG2, JPEG 2000) draw only with those decoders
  (a white page with no error otherwise): `PartReader` passes `wasmUrl`,
  `pdfjsWasm` in `vite.config.ts` copies them from
  `node_modules/pdfjs-dist/wasm/`, and the `_nowasm_fallback.js` pair ships
  un-precached for phones with WebAssembly off. No CSP change for them: they
  compile in pdf.js's worker. `worker-src 'self'` is in the CSP for
  personnel builds only. All of it is conditional so the school's sw.js and
  index.html stay byte-identical. `partStore.selfcheck.ts` pins the key and
  the clear; `csp.selfcheck.mjs` pins worker-src, the decoders and the
  precache against the built dist, and that a school dist has none of it.
  An offline reopen before the device holds the player's own entry (the
  first session after a sign-in is memory-only) opens the player page from a
  device mark, `hub.memberUid` in localStorage (`rememberMember` in
  `partStore.ts`). AuthGate sets it at a member grant, drops it when the Hub
  answers with any other entry or none, and reads it ONLY in its 8-second
  no-answer timer, for that same account. It opens the page and grants
  nothing: the rules and the functions still judge every read and write, and
  the live watch refuses a removed player once the signal is back.
  `clearParts()` drops it. Pinned by `partStore.selfcheck.ts`.
  Fixtures: the Flute 2 sample is drawn by `hooks/fixturePartPdf.ts` (pdf-lib,
  deterministic, its sha256 is on the fixture card).
  **Visible page arrows** (#reader-arrows; Grant, 2026-12-19: "It's not
  obvious at all how to turn the page"). A `.dir-part-reader-arrow` at each
  side, in every view but concert mode (no button shows there), still shown
  when the bars hide; a click is one
  `step` (while marking a line may begin on one, #reader-fast-pen). Never remove them. Pinned in `playerPage.selfcheck.ts`.
  **Instant page turns** (#reader-instant; Grant, 2026-12-20: "absolutely
  instant... no delay whatsoever, with a slight bit of animation"). Each view
  (a page, with the half-turned next page or the page beside it in score view)
  is drawn ONCE off screen into a kept bitmap at the current fit
  (`viewCache`, keyed by page and half; the cache is dropped whole when the reader's
  own size, trim, width or score view change, never for the bars, marking or zoom
  (#reader-still, `aiso-reader-touch.md`), and the old page stays up until the
  new one is drawn). A turn paints a kept view in a layout effect, with no
  wait; the page in view is drawn first, then its neighbours both ways, then
  the rest of the piece, one at a time, until `VIEW_CACHE_PX` (40 million
  pixels; 10 million on a phone, #reader-phone-memory: a whole-concert score book crashed iPhone Safari) is kept, letting go of the farthest page. Marks' page references
  are looked up at paint (`KeptRegion.pn`), so marks and white-out stay with
  the page. pdf.js lets go of every page once drawn (`p.cleanup()`) except the one or two in view (`heldPages`, #reader-speed), and the page strip and snippets never clean up a held page (`letGoUnlessHeld` in `heldPages.ts`), so a redraw at a new size or zoom does not decode a scan again; a new area size stretches the page at once and is drawn sharp once it has held `SETTLE_MS` (150 ms); music draws pass `intent: 'display'` and `annotationMode: 0`. Record: `docs/fair-copy/reader-speed.md`. **Page pictures** (#reader-page-images): each posted part copy's pages as pictures at `members/part-pages/<sha256>/<size>.bin` (`src/shared/pageBundle.ts`), made by `ingest-bottega-set.mjs` and the *AISO part page pictures* workflow (`scripts/aiso-part-pages.mjs`, the backfill and the catch-up after `replacePart`), served only by `memberPart` `{ path, pages }` (`servePages`, the part's own guard), kept in `hub-member-parts` version 3 store `pages` (gone with `clearParts`), only for a part the device keeps, and painted by `paintPage` only when as sharp as the draw and the page's shape, mapped onto the page's points; otherwise pdf.js. A page waits `PICTURE_WAIT_MS` (3 s) for its picture, then pdf.js draws it from the part (`inTime`, #reader-slow-net: on a slow connection scores already on the device stayed blank); a phone waits it out. Grey PNGs; past the 9 MB cap, four greys, then black and white, never `pdftoppm -mono` (it dithers: a dot screen over whole scores, Dec 2026). A 1-bit bundle is that old kind (`isDithered`): the phone asks again, and the workflow remakes any object without `render` metadata. Pinned in `pageBundle.selfcheck.ts`, `partStore.selfcheck.ts`, `playerPage.selfcheck.ts` and `passwordSetup.selfcheck.ts`.
  The turn shows a page curl over the page already painted (#reader-curl,
  `aiso-reader-turning.md`); none in concert mode or for reduced motion. Measured in Chrome on a 16-page score:
  about 550 ms from tap to paint before, about 10 ms after. Pinned in
  `playerPage.selfcheck.ts`.
  **Bars hide by themselves; a page scrubber** (#reader-bars-auto, #reader-scrubber; Grant, 2026-12-20, after Newzik).
  `BARS_IDLE_MS` (4 s) after the last touch, key or turn, the top bar and foot hide (`data-bars="off"`; the page
  under them does not move, #reader-still); a tap on the middle brings them back, side taps still turn. Never while a pointer is down,
  marking, in finger mode, concert mode or with a panel open (`quiet` in PartReader). The foot has no padding beyond the
  safe area. With the bars, `PageScrubber.tsx`, the reader's ONE strip of pages (the old sheet behind the page number is
  gone; the page number types a page), shows every page as small pictures over the foot, piece starts and bookmarks
  marked: drawn lazily, one at a time, cached per document; a finger slides, a large picture of the page
  under it shows, and lifting goes there. Pinned in `playerPage.selfcheck.ts`.
  **Zoom, sideways, and the store** (#315, Dec 2026). The reader zooms
  (pinch, double-tap the middle, Out / In under View; up to 4.5x, `MAX_ZOOM`)
  and draws the page again at the zoomed size, cleaning each page up once
  drawn. While zoomed, side taps and swipes do not turn; keys read down the
  page, then turn. A phone sideways (reader wider than tall and under 500px
  tall, `SHORT_AREA`) fits the page width and scrolls. The stage captures
  each pointer (lift, cancel and lost hold all end it; a new primary pointer
  clears the rest), so side taps are read by position in `end`, and the side
  buttons' click turns only for a key or screen reader (`CLICK_AFTER_UP_MS`).
  pdf.js is imported INSIDE the reader: failing to load it (`failed ===
  'app'`) shows a message whose Try again reloads the app; failing to open
  the part (`'part'`) loads again. On a touch screen Save is the share sheet
  only: no share sheet for files, no Save, and `downloadPart` never runs
  (WebKit 290847). `csp.selfcheck.mjs` requires `pdf-*.js` and
  `pdf.worker.min-*.mjs`, the reader importing a built `pdf-*.js`, and all
  of them precached. `hub-member-parts` is version 2: a `meta` store (no
  bytes) beside `parts`, same keys, written and deleted in one transaction;
  `listParts` reads only `meta`, and a version 1 device is upgraded on open.
  Every connection closes on `versionchange`; a blocked open rejects (the
  caller downloads). `clearParts` resolves on success only, within
  `CLEAR_LIMIT_MS` (5 s). `readPart()` / `openingLabel()` are the one
  progress reader and label: a part button shows `openingLabel(progress)`
  from `readPart()` while it downloads (#323). A failed load of the reader's
  own file falls back to `ReaderUnavailable` in MemberApp (the reader's plain
  message, Try again reloads), never the crash screen. Pinned in
  `partStore.selfcheck.ts` and `playerPage.selfcheck.ts`.
  **A player's own marks on a part** (#reader-markings, Dec 2026; spec in
  `docs/reader-markings.md`). The reader takes `marks` (`ReaderMarks`: owner
  id + which part each reader page is); without it the reader is view-only,
  as before. Nothing to save, and NO TIMER in it but the 400 ms a closing two-finger tap waits and the half second new bars let a tap through: the tool strip
  (one bar floating over the page: pen, highlighter, eraser, stamps, text,
  white-out, and Color, whose panel holds the colours and line sizes;
  page arrows the Pencil can tap) stays until Done; the tool in hand,
  Undo, Redo and Done are always on it (#reader-two-rows). An
  Apple Pencil's first line starts marking
  (#reader-pencil). **Pen or finger is `pointerRole()` in `member/markings.ts`**
  (#pen-finger, Grant 2026-12-18; a player's finger did nothing on Mark
  because a stored Pencil flag said this device used one): with Mark on,
  one finger writes until a stylus has been on the page in THIS reading;
  from then on the stylus writes and the hand moves the page (one finger
  drags, swipes or taps to turn, two pinch). Two fingers always move, zoom
  or turn (a two-finger sideways swipe), and a finger's stroke is dropped
  when a second finger or the stylus lands. The stylus flag lives while the
  part is open and is NEVER stored on the device; there is no "Write with a
  finger" button. Do not bring either back. Once a stylus is seen a finger
  turns only on a CLEAN TAP, decided on the lift (`handTurns`, `TAP_MS`,
  `MOVED_PX`, `PALM_MS`, `SWIPE_MS`: a web page gets no palm rejection; the
  values are for the iPad test). Finger writing is the framed mode
  (`fingerMode`: a framed page and a large Done; Done or
  closing ends it, a turn does not, #reader-turn-marking). Pinned in `markings.selfcheck.ts`. THE
  TOOLS FLOAT, always (#reader-toolbar, #reader-throw, #reader-taps):
  `.claude/rules/aiso-reader-touch.md`. STAMPS
  (#reader-stamps, #reader-stamp-tray: 155 in `STAMPS`, `member/stamps.ts`,
  GENERATED by `scripts/gen-stamps.cjs` from Bravura's outlines, SIL OFL,
  licence `public/bravura-OFL.txt` in the personnel orgs' `assets` only) are
  entries in the same `strokes` map (`tool: 'st'`, `g`, ONE point): never a
  second collection or field, never rename or remove a stamp id (it is
  stored), a move writes only `strokes.<id>.pts` and a size only
  `strokes.<id>.w`. `stamps.ts` imports nothing, runs nothing and is
  literals; `markings.ts` imports only it. `STAMP_EM` and `emOf` keep the
  first 17 stamps within 15% of their old drawn size (pinned): do not
  change them without the same pin. SELECT (#reader-select) takes marks by
  a lasso or a tap and changes only the fields it changes (`pts`, `w`,
  `color`, `a`, `r`), one Undo per action; Delete is a tombstone; what is copied
  is in memory only (`clip`), never on the device. SHAPES (#reader-shapes)
  are pen strokes with `k: 1` (straight joins) and, when filled, `f: 1`; a
  pen or highlighter line held still `HOLD_MS` snaps straight. A new stroke
  field goes in `isStroke`, `ownStrokes` in `memberLibrary.ts` and
  `sameStroke` in `layers.ts` together, or a copy or a send drops it.
  SNIPPETS AND PICTURES (#reader-pictures, Dec 2026; docs/reader-markings.md)
  are one mark kind, `im`: `pts` is its box, `i` the 20-letter id of one JPEG
  (at most 2 MB, 1600px, made on the device) at Storage
  `members/markImages/<owner>/<id>` (`markImagePath`). Owner-only `get`, no
  list, no client update or delete, never a download link (`getBlob`; the
  upload's own link is taken off by `memberLibrary` op `picture`); the rule
  is in the last storage substitution of `gate-rules.mjs` and shuts with the
  reader. Kept on the device in the parts' store (`MARK_IMAGES`, label
  `waiting` until sent and unlinked; `sendWaiting` on reader or player page
  open and `online`; the player's Sign out names any still waiting; staff
  sign-out does not), never Cache Storage. The cleanup takes off any link
  left.
  The eraser takes one only by its edge (`rubsOut`). Drawn on the paper canvas (`onPaper`), never on a shared layer
  (`draftLive`, `sentLive` drop them); Save and Print draw them in and never
  keep a copy that lacks one. A library accept copies them as the
  recipient's own. The after-concert cleanup deletes a player's folder before
  their marks. Proved in `scripts/mark-images.emulator-check.mjs`. Strokes are
  vectors in PDF points of the page as shown at scale 1, top-left origin,
  0.1pt, thinned: `member/markings.ts` (pure, imports only `stamps.ts`, hands on
  `partPages.ts`, the helpers the player's page takes from there so that it
  shows without waiting for this file (#reader-first-page), and RUNS NOTHING at import, because the shared `RepertoireManager.tsx` imports it
  and a top-level statement lands in the school's dist). Firestore:
  `markings/{ownerId}/parts/{partKey}/pages/{page}` = `{ sha256, strokes: {
  [id]: {tool, color, w, pts, t, a?, x?} } }` (`color`: `k`, `r`, `b` or
  `#rrggbb`; `a`: opacity, only when not the tool's own; #reader-palette,
  each tool's colour, size and opacity kept per device), written ONLY through `pageWrite`
  with `setDoc(..., { merge: true })` so two devices merge by stroke id.
  Never send an empty `strokes` map (a merge would replace the whole map),
  never `deleteDoc`: erasing sets `x` (a tombstone), undo removes it. A page
  doc is capped (600 kB, 1,000 strokes: Firestore's per-document INDEX
  limit, 40,000 entries and 8 MiB, not the 1 MiB) and spills to `<page>b`;
  `strokes` is exempt from indexing in AISO's project
  (`firestore.aiso.indexes.json`, deployed last in `deploy-rules.yml`) and
  every new orchestra's project needs the same. A page doc also carries
  `path` and `part` (which piece and part, in words). `ownerId` is
  the `personnelId`, or `staff:<uid>` for staff marking a posted part in
  Repertoire. Rules are AISO ONLY, added by `scripts/gate-rules.mjs`
  substitution 10 (nothing in `firestore.rules`): owner-only read and write,
  no delete, key allowlist, 1,500 strokes; the staff space is for Owner,
  Admin, Personnel and Librarian, and a roster id starting `staff:` owns
  nothing. `markOwner` reads the roles ONCE: a chain of `hasRole()` calls
  ran past the 1000-expression limit of one request. Proven by `scripts/markings.emulator-check.mjs` (rules-checks.yml).
  A concert book maps each page back to (part, page) with `bookSpans` /
  `pageRef`; a TACET page takes no marks. A replaced part (card sha256 is
  not the marks' sha256) keeps its marks by page number and says "made on
  an older copy", with Keep and Clear this page. The half-page turn (Settings,
  Page turn, `hub.partReader.half`) lays the top of the next page over this one,
  down to a line the player can move (`aiso-reader-turning.md`). Marks are KEPT after a concert; the cleanup run
  deletes a player's only once their roster row is gone AND their newest
  mark is over 400 days old (`aiso-after-concert.mjs`, `KEEP_MARKS_DAYS`,
  the privacy page's own number). An Owner or Admin who gives
  themselves a player's sign-in sees that player's marks; no staff session
  does. **More tools and settings** (Dec 2026, `docs/reader-markings.md`
  and `docs/reader-layers.md`): breath mark and fingering stamps, typed
  text (`tx`, one point and `s`), and white-out (`wo`), which is drawn as
  paper white on ITS OWN canvas under every other mark, shared layers
  included: do not draw it on the ink canvas (that one is multiplied). On
  screen it is the page's own colour (`paperNow`: cream with Sepia on), white
  in every copy and print; never tint its canvas, pictures lie on it too. Per
  player per part, on the settings doc's `prefs`: trim margins, fit width,
  more contrast, zoom, bookmarks (`bm`, by the part file's own page),
  `bare`, and `two` (score view, #reader-score-view: on a wide area this page
  and the next side by side, each a `Region` with its own `x0`/`x1` columns
  and `PageRef`; turns move two, `turnLands`/`spreadPages`/`regionAt` in
  `markings.ts`; no half turn while two show). **Save and Print hand over a marked copy** (#reader-marked-pdf,
  `member/markedPdf.ts`, pdf-lib loaded only then): `drawMarks` draws both
  the screen and the copy, so do not give the copy its own drawing code; a
  part with no marks, or `bare`, goes as posted. A phone refuses a file made
  long after the tap, so the copy is kept for the next one; a copy that lacks
  a picture or the marks is kept for that one tap and the note says what it
  lacks. Saved while it opens, or where it will not open, it goes as posted, and
  the note says so; saved before every part's marks have come, the note says some may be missing. Personnel, Parts shows the
  OWNER who has their part (#reader-fetch-table) from `partFetches`, which
  the rules open to the Owner alone because the privacy page says so:
  change the two together or not at all. Not built: a
  block on hire parts, a desk layer, live notices, a history screen.
  **A batch of marked parts for the office** (#reader-batch-print, Dec
  2026; `functions/src/sectionPrint.ts`, `memberLibrary` op `print`,
  staff only): one PDF of a piece's ticked parts with what was SENT on
  their Orchestra and Section layers, drawn by `drawStroke` and
  `drawLayerTag` through `pdfPen`; do not give it its own drawing code.
  It refuses a piece with ANY hire part: keep that. It opens in the
  reader, so it raises no print dialog. Proof:
  `scripts/section-print.emulator-check.mjs`.
  **Before the first concert** (#reader-pilot, `docs/reader-pilot.md`):
  how the pilot runs, the fallback, what to watch, and the test before
  `scripts/newzik-sync.mjs` is retired (do not retire it before that
  test is signed off by Grant). One bound sign-in a roster row
  (`passwordSetupStore.ts` `bind`, in a transaction, with a
  `loginEvents` receipt): do not loosen it. No book is offered in a
  rehearsal's order (#concert-book).
  **My library** (#reader-library, Dec 2026; spec `docs/reader-library.md`,
  AISO's generated rules only): each player, and each Owner, Admin,
  Personnel Manager or Librarian, has their own PDFs at Storage
  `members/library/{owner}/{fileId}` and lists at Firestore
  `library/{owner}/{files,setlists,offers}`; `owner` is the marks' owner id.
  The limits (25 MB a file, 500 MB and 500 files a person,
  `src/shared/library.ts`) are enforced ONLY by the `memberLibrary` function
  and the rules: begin (quota counted in a transaction, a `pending` ticket)
  → upload straight to Storage (the rule reads that one ticket; a Storage
  rule may read two Firestore docs and `isMember()` uses both, so it cannot
  count) → commit (real size, `%PDF-`, sha256). Keep `resource == null` on
  the create rule: an upload over an existing object is a `create`. No
  client makes, replaces or deletes a file or its record. It opens in
  `PartReader` with the owner's own marks keyed by the file's path, and is
  kept on the device in the parts' store under `members/library/` (never in
  the player page's own lists: `listParts(uid, LIBRARY)`). Sending is by
  Hub email with one answer for every address, copied only on accept under
  the recipient's quota; never a received file, a hire-ticked file, or bytes
  equal to a part the Hub hands out. A file is deleted RECORD FIRST (`gone`
  in `memberLibrary.ts`: the record is the upload's ticket), and the library
  follows the reader add-on's state in all three places: rules
  (`readerOpen()`), Storage block and function (`libraryOp`). A setlist's id
  is a slot `00`-`49` and its items are JSON text, so the rules hold count
  and size. A setlist (`Setlists.tsx`) opens as ONE book through pdf-lib and
  `bookSpans`, like a concert book, so its marks are each piece's own marks;
  a player's setlist offers only their own parts, fetched through
  `memberPart`. Scan (`LibraryScan.tsx`) is the browser's camera input and
  pdf-lib, a page a photo, then the SAME import under the same limits: no
  `getUserMedia`, no recognition, no new dependency. The office's library is
  a header button
  (`LibraryButton`, a ternary on an existing child), not a tab: a tab would
  change the school's bundle. Back closes it, and a part open inside it closes first. The office's library also lists every posted
  part by piece (#library-shelf, `shelf` on `Library`, passed only by
  `LibrarySheet`): a list of Repertoire's parts, never copies, opened with
  the office's own marks keyed by the part's path. Do not pass `shelf` from
  the player page. Proof: `scripts/library.emulator-check.mjs`;
  pins: `src/shared/library.selfcheck.ts`. The shelf is in CONCERT order
  unless the person picks A to Z (Grant, 2026-12-31; remembered on the
  device): each coming concert's program, else the latest one's, numbered as
  a player's page numbers it (a `tacet` piece with a file keeps its place and has no
  number), then "Other music" A to Z
  (`member/shelfOrder.ts`, `concertPieces`: no second program-order rule).
  `shelf` itself stays A to Z (`hubParts` and the reader read it). The privacy page and
  `aiso-after-concert.mjs` (400 days, as marks) say and do the same.
  **Hidden from players since 2026-12-19** (Grant: "For now, hide my
  library from everyone's view. That's just confusing it all the more."):
  `LIBRARY_SHOWN = false` in `MemberApp.tsx` takes away the `m-library`
  menu row and the section, so the player page never loads the Library
  chunk. Nothing is deleted, and the office's Music Library button is
  unchanged. Showing it again is that one word, pinned in
  `library.selfcheck.ts`.
  **Crop** (#reader-crop): Edition > Crop, page by page, cut the way the margin trim is, so marks stay on the paper: `aiso-reader-crop.md`. Trim margins stays a separate switch.
  **The reader is Newzik's** (#reader-newzik; Grant, 2026-12-20: "Match
  Newzik exactly, but keep Save and Print at top"). This REPLACED the groups
  of #reader-groups (View, Turns, Practice at the foot) and the rule that
  every control is an icon with a word. Reading, the top bar is Close at the
  left, the title in the middle, and at the right ICONS ONLY: pencil (Mark),
  bookmark, Save, Print (Save and Print keep #reader-file-top's rules:
  `canSave()`, `sharesInstead()`, not `viewOnly`, not in concert mode or
  while marking), then "…". Each icon says its name in its label and
  tooltip. Marking, there is no top bar (#reader-two-rows). Bookmarks is
  Newzik's list and card (`aiso-reader-bookmarks.md`). "…" is Newzik's order: Performance mode (concert mode),
  Edition (Crop = trim margins), Interactivity (Jump and Smart buttons, #reader-jumps; a page is asked for at the page number), Piece
  details, Share and export (Export to PDF = Save with marks, only for a part
  the person was handed, never a view-only score), Settings (Display,
  Annotations, Page turn, Bluetooth pedal, each a page with a back arrow), Help.
  Piano stands above Piece details (#reader-piano).
  After them, the Hub's own rows: Score beside the part, Principal, Assign,
  Changes sent. Not built, on purpose: Extract pages, MIDI, Share by link,
  MusicXML, Note Identifier, Smart Annotations, Rearrange (no such feature), shock detection, face gestures,
  synchronization, and Hide the iOS status bar (a web app cannot: the status
  bar is the Home Screen icon's `apple-mobile-web-app-status-bar-style`).
  Settings live in `member/readerSettings.ts` and follow the account (#reader-setup; one localStorage
  key, `hub.partReader.settings`, zero imports): Sepia, "Pencil writes
  when it touches the page" (#reader-pencil), Turn pages with fingers, Next piece
  after last page, Show next piece title, and the pedal mode (`pedalBy`:
  arrows, Page Up/Down or both; one press is still one page), Show
  miniatures bar (the scrubber, `PageScrubber.tsx`, now the ONE strip of
  pages: the old `PageStrip` is gone and the page number asks for a page),
  Auto-dismiss menu bars (the 4 s hide of #reader-bars-auto, on by default),
  Animation (the page curl, #reader-curl, and a tall page's glide), Red mark after scrolling (#reader-scroll-first) and Close the toolbar after (3, 6 or 10
  s with nothing touched ends marking; Never, the default, keeps the tools
  until Done). The foot is Newzik's:
  previous and next piece (long arrows), the setlist, then recordings. The page number, the
  tuner and the metronome float over the page (#reader-pills). Automatic turns
  and Turn together have NO door (Newzik's menu as Grant took it has none);
  their code stays in the lazy `ReaderTools.tsx` chunk. Pinned in `playerPage.selfcheck.ts`. **The reader's Tools**
  (#reader-longtail, spec `docs/reader-longtail.md`) are that chunk. All of it is ONE lazy chunk
  (`ReaderTools.tsx`, with `practice.ts` its pure code and self-check):
  do not import it statically, or the school's bundle changes. Nothing in
  it shows in concert mode, and entering concert mode stops the metronome,
  the tuner and automatic turns: keep it so. The metronome and the pace
  are remembered in `localStorage` only. The tuner asks for the microphone
  ONLY when the player opens it, never with the reader, lets it go when it
  closes, and records and sends nothing; the privacy page says so, so do
  not add a recorder or an upload to it (a player's own takes have their
  own recorder, #reader-takes). Erased marks
  (`ReaderErased.tsx`, `erasedStrokes` in `markings.ts`) are the
  tombstones Phase 1 already keeps: Bring back removes the tombstone as
  Undo does, stores nothing new, and is offered only where the reader may
  write (`WRITES`). Face-gesture turns, a desk layer, "which pages
  differ", sending a recording made here, interactive scores, publisher rental
  delivery and a native wrapper are NOT built; the spec says why, so read
  it before proposing one again.
  **Turn together** (synced page turns, `ReaderTurns.tsx`, `turns.ts`):
  opt-in, one tap to leave. A leader writes ONE small doc (page, time,
  name) at `turns/{partKey}/leads/{leader}`, or `library/{owner}/turns/
  {file}` for a piece of one's own library; it goes when they stop or
  close, is offered to nobody after `LEAD_FRESH_MS` (two hours), and
  `aiso-after-concert.mjs` deletes what is left. Only those the server
  handed that part read it; nobody writes another's lead; who follows is
  written nowhere: do not add a followers list. It is the one tool that
  goes on in concert mode, unseen. Proof:
  `scripts/turns.emulator-check.mjs`.
  **A recording with a piece** (`ReaderAudio.tsx`, `audioStore.ts`,
  `src/shared/libraryAudio.ts`): one MP3, M4A or WAV beside a piece of
  the player's OWN library, at Storage `members/library-audio/{owner}/
  {fileId}`, inside the same quota, through `memberLibrary`'s
  `audioBegin` (a named ticket on the piece's record) → upload →
  `audioCommit` (must name that ticket; real size, own first bytes, label
  agrees). Only the owner reads it; the office's screens do not show it;
  a sent piece NEVER carries it (the privacy page says so). It goes with
  its piece (`remove()`, not `gone()`, which `library.selfcheck.ts`
  pins). A take made in the reader never goes this way: it stays on the
  device (#reader-takes, `aiso-reader-takes.md`). Proof: `scripts/library-audio.emulator-check.mjs`.
  **Shared layers on a part** (#reader-layers, Dec 2026; spec
  `docs/reader-layers.md`, AISO's generated rules only): a part's
  Orchestra layer (Owner, Admin or Librarian write, as `staff:<uid>`; the Hub
  has no conductor mark, so the conductor writes from one of those; Grant,
  2026-12-14: "Librarian and other admin roles should absolutely be able to
  edit public layers") and Section layer (the concert's principal on every
  part of the section they lead, `isSectionBook()`; or the concertmaster on a
  string book; office accounts have none) are drawn UNDER the player's own marks.
  Only the players handed a part (`partFetches`, `turnHanded()`) and the
  Owner, Admin and Librarian read its layer pages; a kept copy with no
  record asks `memberPart` `{ path, handed: true }` once. The choice of
  copy is offered wherever a writer opens a part, alone or in a book
  (Repertoire, the office "My library" via `LibrarySheet` `layerFor`, a
  player's "My library", the concert's part book, setlists, score books). A score book opens ONE score at a time (#reader-phone-memory; Grant, 2026-12-20: a whole concert in one book closed iPhone Safari); the reader's Setlist and foot arrows open the concert's others (`setlist` on the `Book`). Never build every score into one book again.
  The marking bar names the layer the pen is on, and its card is where it is
  chosen (#reader-layer-name, `aiso-reader-layers.md`); never a button that
  flips, and no row at the top of the page. The seat is the
  seat of the part ON THE PAGE (`ReaderMarks.layerFor(path)`; `layer` is the
  one-seat form Repertoire still passes, and `RepertoireManager.tsx` is in
  the school bundle, so leave it): turning to a part with no such seat puts
  the pen back on the writer's own copy and says so; Send covers only the
  part on the page ("Send this part" in a book, "N not sent" for the
  others), so another part's draft is never sent or dropped. On AISO's rules a player's sign-in in use
  (`googleSub` or `boundUid`) is the Owner's alone to delete. All of this is substitutions in
  `scripts/gate-rules.mjs`: the school's `firestore.rules` is untouched. See
  `docs/reader-layers.md`, 2026-12-14. Published, not live: a writer's marks are a private draft
  (`markKey(path + '#o' | '#s')`) until Send, which replaces their page docs
  whole at `partLayers/{partKey}/pages/{kind}{page}_{writer}` (page 0 is the
  writer's log). `strokes` and `sends` there are JSON TEXT, never maps: a
  map key one account picks (`constructor`, `toString`) latches the
  Firestore SDK of every account listening, so never store such a map in a
  doc another account listens to. Section write access is
  `partLayers/{partKey}.writers[personnelId]`, a time written only by the
  `memberPart` function (`{ path, grant: true }`, one day, asked before
  every Send) with plain values in a transaction: no `Timestamp`,
  `FieldValue` or `FieldPath` there (the rules proof installs two copies of
  the Admin SDK). The server also writes a Section writer's name on their
  log; the rules let a player only leave it. Never add a
  `/{path=**}/pages/{id}` rule: private marks and shared pages share the
  collection id `pages`. In concert mode an arriving send does not repaint
  the page on screen. `memberPart` records each fetch in
  `partFetches/{personnelId}`. Proven by `scripts/layers.emulator-check.mjs`
  (rules-checks.yml); pure code in `member/layers.ts`
  (`layers.selfcheck.ts`).
  Around it (2026-12-13, spec "Around the reader"): parts are **fetched ahead** (#parts-ahead) into IndexedDB only, one
  at a time with the count on the page, never in the Musician view or with
  data saving on; a part's chip reads "On this device" ONLY after its stored
  bytes hash to its sha256 (`listCheckedParts`; every tick on the page
  stands on it). **Concert mode** (#concert-mode, the reader's Concert
  button): page turns and the Pencil work; finger drawing, zoom, menus and
  prompts are off; one pedal press is one page (`e.repeat`, and `PEDAL_MS`
  for a second press the SAME way only; never delay the other way); a lock
  in plain sight, then Unlock (no hidden hold); neither Escape nor Back
  closes the part while it is on. Do not add a banner, prompt or button to
  the reader that shows in concert mode. The stage check (#stage-check) went
  with the concert-night card (2026-12-19): the page holds no wake lock of
  its own; the reader keeps the screen awake while a part is open.
  **Back where you were** (#reader-resume): the open part or book and its
  page are noted in `localStorage` while the reader is open
  (`rememberOpen`), dropped on close and at sign-out, and opened again by
  the next launch within `RESUME_MS`; iOS closes web apps mid-concert, so
  do not make the reader's close path skip `forgetOpen` or its page turns
  skip `onTurned`. The note names everything needed to open it again
  (`OpenWhat`) and the launch waits for nothing from the Hub: do not make
  the reopen wait on `memberHome` or look the part up in the page's lists
  (no internet in a hall; a call past its listed end lists no parts). **Download for this concert** (#concert-download): a
  foreground run with a count; its tick is `listCheckedParts`' answer,
  never the run's own.
  Pinned in
  `markings.selfcheck.ts` and `playerPage.selfcheck.ts`.
- **The pen test** (#pen-test, Dec 2026; `docs/fair-copy/pencil-test.md`):
  File, Pen test, office accounts only (a `staff:` owner). After each line it
  says what the page was sent (`penRate()` in `markings.ts`): pen points and
  events a second, ms from the Pencil to its ink (usual and longest), and what
  drawing cost. It sets state once a line, on the lift, never while the pen
  moves. It can switch off the line drawn ahead of the tip, to compare
  (everyone has that line now, #reader-pen-lag in `aiso-reader-touch.md`).
  Nothing of it shows in concert mode. Pinned in `markings.selfcheck.ts`.
- **The reader is a Fair Copy add-on** (#reader-addon, spec
  `docs/reader-addon.md`). `features.reader` in the org config: `"on"`,
  `"read-only"` or `"off"` (missing = off; needs `personnel`). The bundle
  reads it ONLY as the bare define `__ORG_READER__` (Vite leaves `reader`
  out of `__ORG_CONFIG__`, so the key alone changes no bundle; the shim
  mirrors it). Off: `MemberApp` and the Library's posted parts load
  `member/PartFile.tsx` (name, Save, Print) instead of `PartReader`, no
  marks are built or primed, nothing reopens at launch, and `vite.config.ts`
  ships no pdf.js worker, decoders or `worker-src` (`READER_BUILT`);
  `csp.selfcheck.mjs` pins one of PartReader or PartFile on every personnel
  dist. Read-only: `PartReader`'s `WRITES` is false (no Mark, Undo, Send,
  Keep, Clear or bookmark change; view settings for the sitting only), the
  `memberPart` grant answers no writer, and `gate-rules.mjs` writes
  `readerOpen()` false, which every reader write rule starts with (a new
  reader write rule must start with it too). `gate-rules.mjs --org <org>`
  generates another personnel org's rules; `--reader <state> --out <dir>`
  is for proofs only. Proven by `scripts/reader-addon.emulator-check.mjs`
  (all three states). Save and Print helpers live in `member/partHandOver.ts`.
