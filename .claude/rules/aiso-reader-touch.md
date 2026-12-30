---
paths:
  - "src/director/member/PartReader.tsx"
  - "src/director/member/glide.ts"
  - "src/director/member/markings.ts"
  - "src/director/member/member.css"
  - "src/director/member/readerMotion.css"
---

# The reader under the fingers: the still page, the floating tools, the throw, finger taps

New rules for how the part reader answers a hand go here. The rest of the reader is in `aiso-player-2.md`.
How each works, in full: `docs/reader-markings.md`, "Moving the tools" and "Two and three finger taps".

- **The page stays still; bars and marking draw nothing again** (#reader-still; Grant, 2026-12-30: "no lag whatsoever...
  they show exactly what page it is right away, no hesitation"). The stage lies across the whole reader UNDER the bars
  (`position: absolute; z-index: -1`, on screen only; beside a score it stands between them). Pages are drawn for
  `drawBox()`, the reader's own size, and laid out by CSS size in `roomOf()`. Never put the page area's size, the bars,
  `draw` or `zoom` into what throws `viewCache` away: that redrew 24 to 48 pages under the pen each time. Bars that
  come and go lie over the page and it does not move; it clears bars that stay (marking, concert mode, Auto-dismiss off)
  and notes. What is in sight is `.dir-part-reader-room`, the gap between the bars: `step` scrolls by it, the tools live
  in it. Zoomed in, a turn shows the kept page at once and the sharp one after.
- **Nothing heavy under the hand** (#reader-still). `ahead()` waits for `CALM_MS` after a mark, and ends when no more pages
  fit (`worth`; before, each turn of a long part drew every page past the memory cap again, without end). `off` counts a
  page behind as farther than one ahead, so where two pages fit (a phone on its side) the next one is there, and the
  half of another page as one farther still. A stroke is painted once a frame (`liveSoon`); a touch sets a ref, never
  state, so it does not render the reader. `idle` ends nothing (bars, marking) while a hand is down. The size watcher
  compares with the size last ASKED for, never the one last drawn, or a device turned and turned back at once stays
  drawn for the wrong size. Nothing may move the page as a stroke begins: the "You can write" note goes at its end.
- **No word of the reader can be selected** (#reader-still; Grant: "it highlights some of the text above... completely
  unacceptable"), on the whole `.dir-part-reader`, not the stage alone: an iPad picks up the nearest words it can. A box
  to type in keeps its text. The turn hints are not shown while marking.
- **The marking tools always float; there is no strip under the page while marking** (#reader-toolbar; Grant,
  2026-12-30: "It should not disappear and lock to the bottom taskbar. That shouldn't be there at all. There
  shouldn't be any space down there."). They and their panels live in `.dir-part-reader-kit` (`display: contents`), and
  while marking there is no foot. Never put them back in it. Print names the kit, since Select's bar holds a canvas.
  The page number is in the top bar while marking.
- **Up and down only, in the middle across**, as in Newzik. No side docks and no standing tools: do not bring them
  back. The place is one number, the share of the free height (`barPlace`, 0 top, 1 bottom, `hub.partReader.bar`,
  version 2), so an edge stays an edge when the device turns; a place this version did not write is `BAR_START`.
- **A throw carries on to the edge** (#reader-throw; Grant: "if I throw it or push it in one direction, it needs to
  keep going in that direction"). `BAR_THROW` (500 points a second over the last 100 ms) is the one line between a
  throw and a drag; `barLand` decides where, `glide.ts` slides it there. Slower, it stays exactly where it was let go.
- **All the reader's motion is `readerMotion.css`**: one transition, 350 ms on a measured curve, on for the length of a
  slide only (`data-glide`), and none for reduced motion. The tools rest at the end place from the first moment, so
  nothing depends on the slide finishing. The curve is Newzik's own, measured; change it only against a new
  measurement or Grant's word. No motion in `member.css`, no spring in code, no entrance for the tools. `glide.ts` has
  no imports and knows nothing about bars: use it for any other thing that is thrown. Every new way to move the tools
  ends a slide first (`barStill`).
- **The tools lie over the page arrows** and under the panels from the top. Both are `z-index: 1`, the tools later in
  the reader. An arrow must never cover the grip.
- **Finger taps** (#reader-taps): two fingers open and shut the marking tools, two twice while marking is Undo, three
  open Crop. `tapped()` is the one place. Each does what its button does, for whoever has that button, and nothing in
  concert mode. A tap is all fingers down and up within `TAP_MS`, none moved, no zoom, no Pencil just before. Opening is
  at once. Shutting waits `TWO_TAP_MS` for the second tap that means Undo, and any touch or key calls it off: a new way
  to act must clear `tapTimer` too. A touch that shuts a panel is hushed until the next first finger, its other fingers and its
  click on a page arrow included (`hushed`). Help
  says both taps; no pop-up does.
- **Marking opens with the pen or the highlighter**, whichever was last in hand (`wrote`), and never another tool: with
  Direct Annotation Mode on, the Pencil writes with the tools shut and must not erase or take hold of marks.

Pinned in `markings.selfcheck.ts`, `playerPage.selfcheck.ts` and `hub2.selfcheck.ts`.
