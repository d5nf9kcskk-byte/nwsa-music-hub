# Parts reader: instant page turns at full resolution

Grant, 2026-12-20: "page turns and resizing need to be much much faster. the
whole piece needs to load as soon as possible, and page selection at the bottom
needs to respond quicker." Then: "it has to be full resolution and faster than
even that. no drag whatsoever."

**The goal.** Every page turn, page jump, rotation, resize and zoom step shows a
sharp, full-resolution page within one frame. The player never sees a blur, a
blank page or a wait.

## Why it drags today (`src/director/member/PartReader.tsx`)

- The draw effect (around line 1540) rasterizes the page with pdf.js only AFTER
  the turn, at `scale * devicePixelRatio`. No page is drawn ahead of time.
- `p.cleanup()` runs after every draw. That throws away the decoded images,
  so the next draw of the same page decodes the whole scan again. Scanned parts
  (CCITT, JBIG2, JPEG 2000 through wasm) suffer most.
- The `ResizeObserver` (around line 1008) sets `box` on every tick. Each tick
  cancels the draw in progress and starts a new full one. Zoom does the same.
- `marks` is in the draw's dependency list, so a change to marks redraws the
  music too, though marks have their own canvas.
- The page strip waits for that same slow draw.

No pdf.js setting makes an on-demand rasterize instant. The fix is for every
page to be finished BEFORE it is shown.

## Research findings

Sources are at the end. Items marked [unverified] must be checked against
`node_modules/pdfjs-dist/types/src/display/api.d.ts` (pdfjs-dist ^6.3.289) or
measured.

1. **Make the images at ingest; do the least work on the device.** Dedicated
   apps (forScore, MobileSheets, Newzik) draw the neighbouring pages in the
   background and keep a cache, so a turn is only a swap. The strongest web
   version renders each page ONCE when the part is posted, to a lossless image:
   1-bit or grayscale PNG, or lossless WebP. Make it at about 2732 px on the
   long edge, plus about 1366 px for phones, plus a thumbnail of about 400 px
   for the page strip. The browser's own image decoder (`img.decode()`) is far
   faster than pdf.js rendering a scan [estimate; measure it]. A scanned page as
   a 1-bit PNG is about 100 to 300 KB.
2. **iOS limits.** One canvas may hold at most 16,777,216 px. All canvases on a
   page together may use about 384 MB on iOS 15 and later. Apple does not
   publish this, and it varies by device. One iPad Pro page is about 22 MB.
   Memory is freed only when a canvas is set to 1×1. An `<img>` does not count
   toward the canvas limit, and WebKit may evict and re-decode it. So cache
   pages as `<img>` elements (or a few `ImageBitmap`s, closed with `.close()`),
   never as many canvases.
3. **pdf.js options for the fallback path.** Keep the `PDFPageProxy` objects for
   the whole sitting, calling `cleanup()` only when the part closes. Use
   `annotationMode: DISABLE`, `intent: 'display'`, `enableHWA: false` and
   `maxCanvasPixels: 16777216` [unverified names]. Keep one long-lived worker
   (`GlobalWorkerOptions.workerPort`). Do not try rendering in the worker: pdf.js
   does not support it (issue 10319).
4. **Resize, rotate and zoom without a redraw.** Apply a CSS `transform` to the
   page already on screen right away. Draw a sharp copy once the size has been
   still for about 150 ms, into a scratch surface that replaces the old page
   only when finished. A pre-made image at 1.5× the device's pixels covers
   moderate zoom with no draw at all. Above that zoom, draw a full-resolution
   tile of the visible part only (pdf.js 5's "detail view", PR 19128) over the
   scaled page.
5. **Jumping to any page.** Thumbnails made at ingest show at once; the
   full-resolution image is already decoded for the page in view and the two on
   each side, and is decoded with `img.decode()` (well under a frame from cache)
   for any other page.

## What was built (2026-12-20) and what was measured

Most of "why it drags" was already gone: #reader-instant draws every view once
into a kept bitmap, so a turn or a jump to a drawn page is a blit, and a marks
change hits that cache (a 3 ms blit, no pdf.js draw). What still dragged was a
change of size or zoom, which drops the cache and redraws the page in view.

Measured in desktop Chrome on an 8-page CCITT G4 scan at 400 dpi (made from
the Mazas duet with `pdftoppm -mono` and `tiff2pdf`), page drawn 2048 px tall:

| step | ms |
|---|---|
| first draw of page 1 (pdf.js, includes worker start) | 123 |
| first draw of page 2 | 52 |
| redraw after `cleanup()` (what a resize or zoom paid) | 58 |
| redraw of a kept page (no `cleanup()`) | 8 |
| PNG of the same page: `createImageBitmap` / `img.decode()` | 5 / 6 |
| blit of a decoded bitmap to a canvas | 3 |

In the reader itself (Fair Copy fixtures, the same scan, Browser pane),
the sharp redraw after a window resize took 1002 ms before and 3 to 5 ms
after. The 1002 ms was not only `cleanup()` in the draw: the page strip
(`PageScrubber.tsx`) also cleaned up every page after drawing its thumbnail,
the page in view included.

Built in `PartReader.tsx`:

- The page or two in view keep their decoded images (`heldPages`); every
  other page is cleaned up once drawn, a turn lets go of the last ones, and a
  new part lets go of all. A redraw at a new size is now about 8 ms, not 58.
  The page strip and a snippet ask `letGoUnlessHeld()` (`heldPages.ts`), so
  they never clean up a page the reader holds.
  At most two pages stay decoded: a 400 dpi A4 scan decodes to about 60 MB of
  RGBA, so keeping every page (the doc's first idea) would break iOS memory.
- A new area size (rotation, window drag) stretches the page on screen at once
  and draws sharp only after the size has held 150 ms (`SETTLE_MS`). Zoom
  already worked this way (`lay`).
- Music draws pass `intent: 'display'` and `annotationMode: 0` (DISABLE).
- Option names checked in `pdfjs-dist` 6.3 types: `enableHWA` (getDocument),
  `intent` and `annotationMode` (render), `GlobalWorkerOptions.workerPort`
  exist. `maxCanvasPixels` does NOT exist in the display API (it is a viewer
  option); the reader caps with its own `MAX_CANVAS_EDGE`.

**Page images at ingest: built 2026-12-20** (Grant: "build the page images at
ingest too"). See "Page pictures" below. The paragraph that follows was the
first call, kept for the record.

**Not built at first: page images at ingest (steps 1, 2 and 6 below).** The numbers
say a PNG saves about 45 ms on each page's FIRST draw (52 against 6) and
nothing on a turn, which is already a blit. The cost is new Storage objects
per part, a `memberPart` image route under `partAllowed()`, store version 3,
the reader taking images beside bytes for every door, and a backfill over
every posted part. Build it only if an iPad measurement of the first page
after opening a part is still too slow; that is the one wait left.

## Page pictures (#reader-page-images, built 2026-12-20)

- **Format**: `src/shared/pageBundle.ts`. One file per part copy and size,
  every page in it, at `members/part-pages/<sha256>/<full|phone|thumb>.bin`
  (long edge 2732, 1366, 400 px). Grey PNG; a size over 9 MB is made in black
  and white, and skipped if it still does not fit. No client Storage rule
  matches the path.
- **Made** by `scripts/lib/partPages.mjs` (poppler's `pdftoppm -cropbox`):
  by `ingest-bottega-set.mjs` right after it posts a set, and by
  `scripts/aiso-part-pages.mjs` (*AISO part page pictures* workflow, on every
  merge to main, on GitHub's clock and by hand) for every posted part that has
  none: the backfill, and the catch-up for a part replaced from the Hub
  (`replacePart` runs in a function, which has no pdftoppm). `newzik-sync`
  posts nothing to the Hub (it copies the Hub's parts to Newzik), so it has no
  hook. Measured locally: 5 to 6 s for a 6-page part.
- **Served** by `memberPart` `{ path, pages: size }` (`servePages`): the same
  `partAccess` guard and hire-rights refusal as the part, the card's current
  sha256, the size from metadata before the download. Never a link.
- **Kept** in `hub-member-parts` version 3, store `pages`, keyed account,
  sha256 and size (`getPages`/`putPages`), deleted with the database by
  `clearParts`. Only for a part the device keeps: a view-only study score is
  given none.
- **Painted**: `paintPage` in `PartReader.tsx` paints a page from its picture
  when the picture is at least 90% as sharp as the draw and the page's shape,
  mapped onto the page's points (the whole page at the draw's scale, its corner
  at the trim offset), so trim, crop, score view, the half turn and every mark
  line up. Otherwise pdf.js draws it, as before: a part with no pictures yet,
  zoom past the picture's sharpness, the Library, setlists and the office's
  doors (they open parts from Storage, not through `memberPart`). The page
  strip takes the thumbnails. In the fixtures the picture painted the page in
  7 ms against 30 ms with pdf.js, and staff lines sat within 1 px of where
  pdf.js draws them.

## Recommended architecture, in build order

1. **Pre-rendered pages at ingest.** Wherever a part's PDF is posted or replaced
   (`scripts/ingest-bottega-set.mjs`, `functions/src/partReplace.ts`,
   `scripts/newzik-sync.mjs`), render every page to lossless images at the two
   widths plus a thumbnail. Choose pdfium or mupdf; pdf.js through node-canvas is
   the fallback. Store the images beside the part under a key tied to the part's
   `sha256`.
   - Serve them through `memberPart` with the same guard (`partAllowed()`),
     never as a download link.
   - On the device, keep them in the `hub-member-parts` store with the part's
     bytes, cleared with it (`clearParts()`), never in Cache Storage. This is
     a new store version: upgrade it the way version 2 added `meta`.
   - The posted PDF is NEVER changed (#part-budget): marks, Save and Print stay
     on the PDF.
2. **Reader shows images, not live renders.** The page in view, ±2 neighbours
   and all thumbnails are decoded as soon as the part opens (`img.decode()`).
   A turn swaps the element in the same frame. Marks keep their own canvas,
   positioned in the PDF page's points, as now (`pageSize`, trim boxes, two-page
   spreads, the half-page turn). The image layer maps onto those points. It is
   NOT a new coordinate system, so stored strokes never move.
3. **Fallback for a part with no images yet** (older parts, the Library,
   setlists, books built with pdf-lib): render with pdf.js in the background
   into one reused scratch canvas, ±2 ahead and then the whole part, and save
   each page to a blob shown in an `<img>`. Keep the `PDFPageProxy` objects, and
   release every canvas to 1×1.
4. **Resize and zoom:** a CSS transform at once, one sharp swap after the size
   settles, and a detail tile above 1.5×. Never one draw per ResizeObserver tick.
5. Take `marks` out of the music draw's dependencies.
6. A backfill run makes images for every part already posted.

## The still page (2026-12-30, #reader-still)

Grant, on his iPad: marking, turning and "everything else" very slow, and words
above the page lit up while he drew. "They show exactly what page it is right
away, no hesitation."

The pen's own code was fast (1.5 to 1.9 ms a frame at any length of line). What
was slow ran under it: each time the bars or the marking tools came or went,
the page area changed size, so every kept page was thrown away and drawn again,
for seconds, on the thread the pen uses. Leaving marking did it twice.

And it never ended on a long part. Drawing ahead stopped only when one page alone
was over the memory cap, so each turn of a 40-page part drew all the pages that
do not fit again, one after another, for as long as the part was open: 73 to 79
drawings in the 4 seconds after a turn (Chrome, 834 x 1194). Now it is 2
(`worth`, `keep`), and where few pages fit the next page is always one of them.

What changed:

- The page lies across the whole reader, under the bars. Pages are drawn for the
  reader's own size (`drawBox`) and laid out by style in the room there is
  (`roomOf`), so bars, marking, concert mode and zoom draw nothing again. Only a
  new size of the reader itself (rotation, a window drag), trim, crop, fit width
  or two pages do.
- Zoomed in, a turn shows the kept page at once and the sharp one after it.
- Nothing is drawn ahead with a hand on the page, or for `CALM_MS` after a mark.
- The stroke in hand is painted once a frame; a touch no longer renders the
  whole reader twice.
- The strip of small page pictures is one layer (`will-change`). Each picture was
  put over the page again at every frame of a line drawn while the bars were up.
- No word of the reader can be selected, which is what lit up under the pen.

A second review, by four reviewers who had only the diff, tried marks in every
layout (trim, crop, two pages, half turns, a score beside, a book of several
parts, zoomed, turned, a stroke in hand while the bars came and went): none
landed, moved or was saved in the wrong place. It found these, all mended
(before, now):

- A device turned and turned back at once stayed drawn for the wrong size: 7 of 12, now 0
  (React held back 40 ms, as on a busy iPad).
- The same part opened again while zoomed showed an empty page for a moment: 16 of 20, now 0
  (the PDF worker held back 60 ms).
- *Close the toolbar after* could end marking under a finger or a writing pen.
- A turn back on a large phone with half turns waited 60 to 66 ms (at a quarter of the speed), now 0.
- The browser's own Print put a page on 2 or 3 sheets, now 1.
- Older faults: a pedal pressed while a part opens again sent the player to page 1; the first
  pencil stroke on a device could get a kink where the note above it makes room; quick
  turns were lost where a scroll bar takes room.

Left alone: with a finger resting on the page nothing is drawn ahead, so a pedal
may wait for one page to be drawn. With half turns and room for two views only (a phone
about 540 points wide or more), each whole page after a half is drawn at the turn. In the Music Library the browser's own Print
still prints the library; the reader's Print button is right.

Measured in Safari 27.2 in the iPad Simulator (834 x 1078, a 12-page scan), the
same page before and after:

| step | pages drawn again | work goes on for | late frames |
|---|---|---|---|
| marking starts | 24, now 0 | 1,827 ms, now 20 | 22, now 0 |
| marking ends | 48, now 0 | 5,056 ms, now 30 | 46, now 0 |
| bars come back | 24, now 0 | 2,399 ms, now 327 | 23, now 0 |
| a long line (400 frames) | | | 7, now 0 |
| a line drawn at once after Done (40 frames) | | | 23 to 26, now 0 or 1 |

The highlight was made to happen in the same Simulator on the old build (a hold
and a slide by the line above the page) and does not happen on the new one. Not
measured on a real iPad. While marking on an iPad held sideways, and in concert
mode there, the kept page is shown a little smaller by the browser rather than
drawn again.

## The newer tools beside the still page (2026-12-30, #reader-still)

The question: does the marking bar, the metronome, the tuner, the piano, the
recorder, playback or the recordings list bring the slowness back? None of them
draws a page again, changes the page's size, or slows a turn. Four did work the
pen's thread did not need, and that is gone.

Measured with each one open or running, and again after it was shut: Safari 27.2
in the iPad Simulator (834 x 1078) and headless Chrome 159 (834 x 1194), a 12-page
scan, and the piano and the tuner on a 40-page one. The piano, the recorder and
the list have no button yet, so a local page put them over the real reader. In
every case: 0 pages drawn again when marking starts or ends, when the bars come
back, and in the 4 seconds after a turn; first ink in 32 ms; the turned page
painted in 1 to 3 ms. In a line of 240 frames in the Simulator at most 1 frame was
late (28 to 37 ms), with a tool open and with none, on the final base (PR 528 in,
the Mac's load under 25).

| tool | before | now |
|---|---|---|
| Tuner listening, while a Pencil writes: its timers (Simulator) | 30 to 33 ms a second | 0.2 to 2.0 |
| the same: all scripts (Chrome; 10 with no tool open) | 51 ms a second | 15 |
| Piano played while a Pencil writes: all scripts (Chrome; 10 with no tool open) | 27 ms a second | 14 |
| Tempo slider, 100 steps: the whole reader drawn | 100 times | 0 |
| Metronome stopped: its audio | went on running | closed |
| Recorder's card while recording: drawn | 10 times a second | once |
| Beat frame, marking bar moved or thrown, playback, speed and pitch, recordings list | no cost to the pen or the page | not changed |

Speed and pitch keep their audio open while paused, on the browser's own audio
thread; shutting the card closes it. Not measured on a real iPad, which is slower
than the Mac under the Simulator. The rules a later button must keep are in
`.claude/rules/aiso-reader-practice.md`, `-piano.md`, `-takes.md` and `-sound.md`.

Marks made fast (2026-12-31, #reader-fast-pen) are in `docs/reader-markings.md`,
"Marks made fast": what lost them was not drawing cost. What made the pen lag
behind (#reader-pen-lag) is there too, "The ink keeps up with the pen".

## What must not break (CLAUDE.md #parts-reader, #reader-markings, #parts-guard)

- Concert mode: a pedal press is one page; nothing new is shown in concert mode.
- Offline: a part opened once must open with no signal. The images ride with the
  part's bytes and are precached nowhere else.
- The school's dist stays byte-identical (`[sw-precache]` hash); everything is
  personnel-only.
- Each `csp.selfcheck.mjs`, `partStore.selfcheck.ts`, `markings.selfcheck.ts`
  and `playerPage.selfcheck.ts` passes, with new pins for the cache.

## Proof before shipping

Measure on a real iPad and a real iPhone (Home Screen app), using the Tico
Flute 1 scan and a 30-page book: the time from a tap to a sharp page, for a
turn, a jump, a rotation and a zoom step. Target: under 16 ms for a turn and a
jump, with no blank or blurry frame ever. Screenshots in the Simulator do not
show draw cost.

## Sources

- https://www.pqina.nl/blog/total-canvas-memory-use-exceeds-the-maximum-limit/
- https://pqina.nl/blog/canvas-area-exceeds-the-maximum-limit/
- https://developer.apple.com/forums/thread/687866
- https://bugs.webkit.org/show_bug.cgi?id=195325
- https://github.com/mozilla/pdf.js/pull/19128 (detail view)
- https://bugzilla.mozilla.org/show_bug.cgi?id=1943094
- https://bugzilla.mozilla.org/show_bug.cgi?id=1763330
- https://bugzilla.mozilla.org/show_bug.cgi?id=1819982
- https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html
- https://github.com/mozilla/pdf.js/issues/10319
- https://dev.to/komopdf/why-rapid-zoom-breaks-a-pdfjs-canvas-render-525p

## Prompt for the new session

> Read `docs/fair-copy/reader-speed.md` end to end, then CLAUDE.md sections
> #parts-reader, #reader-markings, #parts-guard and #part-budget. Work in your
> own worktree (`EnterWorktree`). Build the architecture in that file, in its
> order: images made at ingest and served through `memberPart`, a reader that
> swaps pre-decoded images, the pdf.js background fallback, resize and zoom by
> transform plus one settled redraw, and marks out of the music draw. First,
> check the [unverified] pdf.js option names in the installed types. Measure the
> scan decode before and after. Keep the school build byte-identical and every
> self-check green. Open one PR, review and fix it yourself, and never ask Grant:
> decide, and the parent merges and deploys.
