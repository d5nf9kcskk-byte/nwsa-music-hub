---
paths:
  - "src/director/member/halfSplit*"
  - "src/director/member/SplitLine.tsx"
  - "src/director/member/splitLine.css"
  - "src/director/member/scrollFirst*"
  - "src/director/member/ScrollMark.tsx"
  - "src/director/member/scrollMark.css"
  - "src/director/member/pageCurl*"
  - "scripts/reader-turns*"
---

# How a page turns: the half turn's line, scroll first, the curl (AISO)

Turn together is another thing (`turns.ts`, `aiso-player-2.md`). After a change to any of these run
`node scripts/reader-turns-reader.browser-check.mjs` (the reader itself, about two minutes) and `node scripts/reader-turns.browser-check.mjs`
(the parts alone on a small page, `scripts/reader-turns-page`, in no build; `--serve 6789` gives it to the iPad Simulator).

- **The half turn's line** (#reader-half-split) is a list in the part's settings, `hs: { p, y }[]`: `p` the part file's page (1000 more for each degree it is turned, #reader-rearrange), 0 for every
  page; `y` a share of the PAPER's height, so a crop moves nothing; 1 is off for that page; no entry is the middle. `SplitLine` knows only
  shares of what shows; `splitOn` and `splitAt` turn one into the other.
- **The line is still drawn into the half view, in blue**, so concert mode, marking, and a page of no part look as they did. `SplitLine`
  lies over it and brings the dot. Red is the scroll mark's alone.
- **The kept half view has the line in its name** (`keyOf`), and the marks' regions come from `halfRegions`, in the draw and in the drag
  alike. While it is dragged nothing is read from the file: `lineMoves` lays the two pages kept whole over each other, so `ahead` keeps
  both while a half turn shows. `lineDrops` draws it again when it is let go, a cancel included.
- **The line is moved only over a list in hand** (`mayLine`, `whenKnown(..., 'hs')`): one saved over a list not read yet loses the rest.
- **The dot lies under the reader's own side and middle areas** unless the page area is raised (`splitLine.css`, as for the jump spots):
  without it no finger reached the dot, and only the real reader showed it.
- **The page hears every touch on the dot first** (`down`, `gesture.line`): it lies in the middle of the music. Only one finger that goes up
  or down has the line (`SplitGrip`). A Pencil writes from it, and a tap, a swipe, a second finger and a palm are what they are anywhere
  else. Never a `stopPropagation` on the dot: with one, a Pencil's line from there was lost and moved the line.
- **One half view a page is kept** (`keep`). With each place the line had been kept too, the sixth move pushed out the next page, the drag
  showed nothing, and the next turn waited.
- **Low on the page (`data-low`) the words and "On every page" stand 160 px over the line**, clear of the bars that lie over the page's foot.
  Taken away while it is held (marking begins), the line goes back to where it was (`onDrop` as it unmounts).
- **Not mended:** with the line low, marks pasted by the keys that are taller than what is left of this page lie under the next one. They fit
  nowhere below the line without running off the paper, where they could never be picked up again. They show once the page has turned.
- **Two devices write the `hs` list whole: the last save wins**, as for bookmarks.
- Up and Down on the dot move it, every other key is the reader's, so a pedal still turns. As the line goes, the keys go back to the reader.
- **Scroll first** (#reader-scroll-first): `scrollFirst()` counts a press from where an unfinished glide is GOING. Count from where the page
  is and the second of two quick pedal presses scrolls again in place of turning. A tap's landing does not stop a glide, for the same
  reason; a pen, a second finger, a finger that drags, a turn, and anything else that moves the page do. With nowhere to turn (the last page)
  the glide goes on: stopped by the press, the foot never came. What would leave under 40 px goes along in the same press.
  While marking, what lies under tools that go across the page is not in sight: a press goes on by the larger side of them (`step`).
  The last of a page (the first, with the tools at the top) can still lie under them as the next press turns it: no room is added for them, or the page would move.
- **Slow scroll** (Settings, Page turn; `slow`, off) is the same glide in `SLOW_MS` in place of `GLIDE_MS`, and nothing else: a second
  press still counts from where it is going, so nobody waits for it. With Animation off a press jumps, and the row cannot be tapped.
- **One page at a time** (#reader-single; `single`, off) is for two pages side by side alone. `turnLands` is the one place: the right page
  becomes the left one, no page shows alone that had a neighbour, a piece still begins at the left, and back takes the same steps as
  forward. What is drawn ahead follows it (`ahead`).
- **The red mark goes when the page fits again**, is cut another way, or has another page beside it or over it: `lies` says when. A press
  that came before a turned page was drawn leaves nothing on it (`landed`).
- The glide is 300 ms, and instant in concert mode, with less motion and with Animation off. The red mark is where what they had in sight
  ended. Its switch hides the mark alone: a tall page always scrolls first, or its foot would never be read.
- **Measured** (real builds, a quarter of the processor's speed, `--only time`, five runs each turn about): a whole turn 32 ms and a half turn 53 ms
  from the press to the page, 31 and 51 before; the runs differ by more among themselves.
- **The page curl** (#reader-curl, `pageCurl.ts`) is one white box, the back of a page, that CSS moves over the new page in 160 ms: left going
  on, right going back, and over its own side of the line for a half turn. The new page is drawn first and never waits. Instant with
  Animation off, less motion, concert mode, the metronome or automatic turns running, and for a turn within 300 ms of the last.
- **It has no picture of the old page, on purpose.** Measured in the reader in Safari, iPad Simulator, 32 turns a run, each turn about, the
  longest frame of a turn: a fold that carried the old page and its marks was about 3 ms longer than the slide it was to replace. This one
  is shorter than the slide in 41 of 42 pairs of runs, over its last three versions (the one: a plain page, 35 ms against 32). Of the last, plain pages, the middle of eight pairs: 37 ms
  (slide 46). One pair each: with marks 36 (47), half turns 37 (46), cut pages 36 (45), turned pages 33 (50). Nothing of a page is copied, so no mark can be lost.
- **It curls for a turn alone** (`turning`, set by `turnTo` and `turn`), never because the page is drawn another way: two pages side by side,
  the iPad turned, the half turn switched off or its line dropped at the foot. Over its own side of the line only where the page stayed put.
- Crop and the Jump screens open over a still page (`stillPage`): no curl over it, no glide under it.
