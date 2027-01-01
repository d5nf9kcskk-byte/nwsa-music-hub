---
paths:
  - "src/director/member/halfSplit*"
  - "src/director/member/SplitLine.tsx"
  - "src/director/member/splitLine.css"
  - "src/director/member/scrollFirst*"
  - "src/director/member/ScrollMark.tsx"
  - "src/director/member/scrollMark.css"
  - "scripts/reader-turns*"
---

# How a page turns: the half turn's line, scroll first (AISO)

Turn together is another thing (`turns.ts`, `aiso-player-2.md`). After a change to any of these run
`node scripts/reader-turns-reader.browser-check.mjs` (the reader itself, about two minutes) and `node scripts/reader-turns.browser-check.mjs`
(the parts alone on a small page, `scripts/reader-turns-page`, in no build; `--serve 6789` gives it to the iPad Simulator).

- **The half turn's line** (#reader-half-split) is a list in the part's settings, `hs: { p, y }[]`: `p` the part file's page, 0 for every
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
- Up and Down on the dot move it, every other key is the reader's, so a pedal still turns. As the line goes, the keys go back to the reader.
- **Scroll first** (#reader-scroll-first): `scrollFirst()` counts a press from where an unfinished glide is GOING. Count from where the page
  is and the second of two quick pedal presses scrolls again in place of turning. A tap's landing does not stop a glide, for the same
  reason; a pen, a second finger, a finger that drags, a turn, and anything else that moves the page do.
- The glide is 300 ms, and instant in concert mode, with less motion and with Animation off. The red mark is where what they had in sight
  ended. Its switch hides the mark alone: a tall page always scrolls first, or its foot would never be read.
- **Measured** (real builds, a quarter of the processor's speed, `--only time`, five runs each turn about): a whole turn 32 ms and a half turn 53 ms
  from the press to the page, 31 and 51 before; the runs differ by more among themselves.
