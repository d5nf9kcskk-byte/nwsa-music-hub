---
paths:
  - "src/director/member/PartReader.tsx"
  - "src/director/member/glide.ts"
  - "src/director/member/markings.ts"
  - "src/director/member/markStore.ts"
  - "src/director/member/member.css"
  - "src/director/member/readerMotion.css"
  - "src/director/member/shapes.ts"
  - "src/director/member/ShapesCard.tsx"
  - "src/director/member/shapesCard.css"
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
  and notes. What is in sight is `.dir-part-reader-room`, the gap between the bars: `step` scrolls by it (less what a recording's timeline covers), the tools live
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
  The page number is on the bar.
- **The bar is two rows, the whole width, as in Newzik** (#reader-two-rows), and while marking there is NO top bar: `barOn`
  draws one or the other. All the top bar held then is on the marking bar: the page arrows, the layer (its panel lives in the
  kit), Send, Hide the score, Done. Row one: arrows, layer, page number, grip, Send, Done. Under 500px the page number goes, and at 330px or less the arrows too: nothing there is cut. Row two: the bin, Undo, Redo, the
  pens, the tools. The rows follow the BAR's width (`@container`), never the screen's: beside a score it is as narrow as a
  phone's. Under 700px the pens and tools are one strip that scrolls; at 500px of screen height or less all is one row, so a phone
  on its side loses no more music (two again beside a score, where one would cut Done off). The grip, the bin, Undo, Redo and Done never scroll
  away. Icons only, so each button needs an `aria-label` and a `title`. The layer's button is the one place that says whose copy
  the pen is on (`aiso-reader-layers.md`).
- **The pens are on the bar** (#reader-pens): one tap takes one up, a second opens its settings, Delete pen (in those
  settings) takes it off. A change alters that pen where it stands, and nobody has to know about plus (`aiso-reader-setup.md`). `FIRST_PENS` show until the first add or removal and are never written before
  it. A pen in hand that is not on the bar (24 are) shows last with a broken edge. On a shared layer the pens are not drawn, since a layer
  has one colour: the plain Pen and Highlighter stand there.
- **Up and down only**, as in Newzik. No side docks and no standing tools: do not bring them
  back. The place is one number, the share of the free height (`barPlace`, 0 top, 1 bottom, `hub.partReader.bar`,
  version 2), so an edge stays an edge when the device turns; a place this version did not write is `BAR_START`.
- **The whole bar is the handle** (#reader-bar-grab; Grant, 2027-01-01: "make it all movable if you're moving your finger or pencil
  as you touch the marking bar"). `gripDown`, `gripMove` and `gripUp` are on the bar itself, never on the grip again. A press on a
  button is the button's until it has gone `MOVED_PX` up or down; then the bar moves and `swallow` eats the click. Empty parts and
  the grip go from `BAR_LIFT`. On a row that scrolls (`data-more`) sideways is the row's, and a pen held is moved
  along it. A press that slid off its button is no press. Until it is a drag the BUTTON holds the pointer, or its click would go to the bar. The hands on the bar are `barHands`:
  the Pencil's landing makes them `palms`, which press nothing, and so is any touch during its line, or while it rests on
  the bar. Within `PALM_MS` after it a touch moves nothing, but a still tap presses its button (a wrong line, and the other hand on Undo at once), unless the bar the Pencil threw is still on its way. Of the hands at rest on the bar the one that MOVES has it (`barHands` keeps each press), whichever came
  first; `restHands` forgets the presses when a drag begins, the page is touched or the bar is moved another way (`putBar`). The two that hold one pointer ask each other: `dragPens` lets a pen
  go once the bar moves, and the bar gives way only to a pen held by ITS pointer (`data-held`, never the row's `data-moving`). A new button on
  the bar needs nothing; one that does its work on `pointerdown` would break this. The dots (`::after` of the nav, `::before` of the
  way out) are `flex: 1 1 0` with no gap of their own: never give them a width. Run `node scripts/reader-bar-grab.browser-check.mjs`
  after a change to any of it, and try the row that scrolls in the iPad Simulator.
- **A throw carries on to the edge** (#reader-throw; Grant: "if I throw it or push it in one direction, it needs to
  keep going in that direction"). `BAR_THROW` (500 points a second over the last 100 ms) is the one line between a
  throw and a drag; `barLand` decides where, `glide.ts` slides it there. Slower, it stays exactly where it was let go, or takes an edge within
  `BAR_PULL` (#reader-bar-edge, `barHeld`), but not when picked up or caught beside one (`barLoose`). Nothing that holds the tools may be asked at a throw's speed,
  and once pulled off an edge they are held again only at half of it, and an edge lets go 12 points later than it takes hold: else a hand that shakes throws them about. With less motion asked
  for, every style change is a transition of no length, so the bar's `onTransitionEnd` does nothing while a finger has it.
- **All the reader's motion is `readerMotion.css`**: one transition, 350 ms on a measured curve, on for the length of a
  slide only (`data-glide`), and none for reduced motion. The tools rest at the end place from the first moment, so
  nothing depends on the slide finishing. The curve is Newzik's own, measured; change it only against a new
  measurement or Grant's word. No motion in `member.css`, no spring in code, no entrance for the tools. `glide.ts` has
  no imports and knows nothing about bars: use it for any other thing that is thrown. Every new way to move the tools
  ends a slide first (`barStill`).
- **The tools lie over the page arrows** and under the panels from the top. Both are `z-index: 1`, the tools later in
  the reader. An arrow must never cover the grip.
- **Finger taps** (#reader-taps): two fingers open and shut the marking tools, two twice once marking is Undo, three
  open Crop. `tapped()` is the one place. Each does what its button does, for whoever has that button, and nothing in
  concert mode. A tap is all fingers down and up within `TAP_MS`, none moved, no zoom, no Pencil just before. Opening is
  at once. Shutting waits `TWO_TAP_MS` for the second tap that means Undo, and any touch or key calls it off: a new way
  to act must clear `tapTimer` too. A touch that shuts a panel is hushed until the next first finger, its other fingers and its
  click on a page arrow included (`hushed`). Help
  says both taps; no pop-up does.
- **Mark brings back the tool last in hand** (#reader-last-tool, 2027-01-01, as Newzik: `inHandLast`, for this reading only, never
  stored). It counts for the Mark button, the two-finger tap and the keys. Two things stay the pen's or the highlighter's, whichever
  wrote last (`wrote`): what the PENCIL opens by writing, or two fingers once it has been on the page (a resting hand) (`toggleMark(true)`), and the tool outside marking, since the
  Pencil writes with the tools shut and must not erase or take hold of marks. So outside marking the tool is ALWAYS
  `wrote.current` and `target` is 'mine': `stopDraw`, `toggleDraw` and `enterConcert` each see to it. Any new way out of
  marking goes through one of them.
- **The Pencil starts marking** (#reader-pencil; Grant, 2026-12-30: "after they lift it up the first time, the marking bar
  should show up"). The line is kept FIRST (`commit` says whether it was), then `toggleMark`. The one switch is
  `rs.direct`, "Pencil writes when it touches the page"; off, the Pencil outside marking is a finger and never writes
  (`inks`). Never add a second switch, and nothing of this in concert mode.
- **Fast marks are never lost** (#reader-fast-pen, 2026-12-31; Grant: "I should be able to mark as quickly as possible, and it
  should be able to catch everything"). The listener answers a write late (in Safari up to seconds, when marks come fast),
  and each answer is the whole page: `watchMarks` lays the writes not yet settled over it (`unheard` in `markStore.ts`),
  so never draw or read marks from a listener of your own. `store.current` has a new mark the moment `send` returns. A new
  line has drawn itself, so its own write paints nothing (`drawn`, in `keepMark` alone); every other write paints at once, once for all one touch wrote (`onOwn`). A Pencil's line is never dropped: the next one landing keeps it (`end`, not
  `letGo`), where it lifted is part of it, a palm on the grip gives way to it, and a pen or highlighter line begun on a page
  arrow while marking is a line (its tap presses the arrow; with the tools shut an arrow is only a button). A new early return in `down` lets the Pencil past. Hold to straighten waits `LATE_MS` more, or
  a busy moment bends a line that never stopped. The page takes a stylus's touch for itself (Scribble): not provable off an
  iPad. Run `node scripts/reader-fast-pen.browser-check.mjs` after a change to `down`, `move`, `end`, `onBar` or `holdWatch`.
- **Nothing is painted under the next line** (#reader-pen-lag, 2026-12-31; Grant: "still a little laggy"). The store answers each line
  about when the next one begins, and the whole page was painted for it. `watchMarks` says when an answer holds nothing new
  (`same`) and then nothing is painted, so **what `keepMark` draws is what stays**: it must be what a full paint would show (a
  shared layer's sign too), only where its page still is, and with a layer above the pen's `inkDue` paints once the hand rests.
  A new way to draw a mark goes in both. Anything else that needs the store's answer (the erased list, a draft's count) still
  gets it. The marks are painted once when the Hub comes back in sight: a device may have let go of the canvas. `watch` reads only the docs that changed (`docChanges`).
- **The line is drawn a little ahead of the pen, for everyone** (`aheadOf`, `ink.guess`; pen and highlighter, never in concert mode):
  never farther than the pen has just come or `AHEAD_PX`, less as it slows or turns, nothing at a sharp turn, back at the tip after
  `AHEAD_MS` with no word of the pen. The real line is smoothed without it. Never keep it, and never lengthen it without a real iPad.
- **The Pencil's event can carry a palm's samples** (WebKit takes coalesced and predicted events from the first touch of the set).
  Those that do not end where the event is (`STRAY_PX`) are not used. A new reader of `getCoalescedEvents` does the same.
- **Nothing moves under the hand as the tools come** (#reader-pencil). `still` holds the page (and the panes beside a
  score) from the Pencil's landing; `letSettle` lets go: a turn, a half turn, a REAL change of zoom, a finger's drag,
  marking's end, the score, a new reader size, a line not kept. Never as a pen lands, and never for two fingers at rest
  (a palm): the next mark would go on another stave. A new thing that needs the page laid out afresh while marking calls
  it. `onBar` gives the page a Pencil's line that lands on a bar while the player is still writing, and the bar its taps:
  without it a mark is lost.
  Every bar it covers is `touch-action: none` while marking, or an iPad cancels the line; mouse-event tests cannot see that.
  Only a row of the marking bar that holds more than fits (`data-more`, set by `placeTools`) is `pan-x`, so a finger can scroll it.
  A finger already down as the bars come (`palms`) presses nothing when it lifts, or a resting hand picks up the Eraser. The Mark button and the two-finger tap lay the page clear of the bars at once.
- **The reader's own box takes no touch** (#reader-ink-ipad, 2026-12-31): `pointer-events: none` while it holds a page,
  `auto` on its children. The page lies under that box (`z-index: -1` on the stage), and an iPad takes `touch-action` from
  what is on top: left at auto, it cancelled every line after two points and scrolled the page behind, with `none` on the
  stage, the area and the canvas. Never `touch-action: none` on the box: it passes down to the bars, and a page zoomed
  before the part was opened cannot be zoomed back out. A box that scrolls starts again at auto, so lists need nothing.
  Chrome and scripted pointer events show none of this. After any change to how the reader's layers stack or to
  `touch-action`, draw a line up the page in the iPad Simulator and look for a `pointercancel`.
- **A double two-finger tap from outside marking only opens it** (`openTap`, `OPEN_TWICE_MS`): no Undo, no shutting,
  until a line is made. `passThrough` lets that second tap through the bars.
- **A hand's line is cleaned once** (#reader-smooth; Grant, 2026-12-31: "It needs to look clean, and it needs to correct for
  some of the handwriting, very, very slightly"). `smooth()` in `markings.ts` cleans the line in hand and the line kept, so
  nothing jumps on the lift. No point moves more than `SMOOTH_MOST` (0.4pt; a highlighter's twice that); ends and sharp
  corners never. Only `commit` asks for it (`hand` on `makeStroke`), and never for a snapped line. Never smooth a stored
  line: an eraser's piece would creep each time it is cut. `drawStroke` is not the place for it either: every old mark, Save,
  Print and the section print would move.
- **Zoomed ink is as sharp as the screen** (#reader-ink-sharp). An ink canvas never holds more than a screenful, so on a still
  zoomed page it lies over the visible part only (`inkOn`), and the moment the page moves over all of it (`inkMoves`). Draw on
  one through `inRegion`, never by its own width and height as the page's. A new way to move the page calls `inkMoves`. The browser's Print puts it over
  the whole page first (`beforeprint`), or only the marks in sight are printed; never clear a canvas there that already
  covers the page, or Chrome prints a hole in the music.
- **Two fingers go to 4.5 times** (`MAX_ZOOM` in `layers.ts`, #reader-zoom-far; Newzik's is about 4.3). The page's canvas stops at
  `MAX_CANVAS_EDGE` (4,096 pixels), at about 1.9 on an iPad, and ink holds a screenful, so all the canvases hold 64 million pixels at 2 and
  at 4.5 alike there (834 by 1194), 10 and 20 on a phone. The price: at 4.5 one pixel of the page covers about 2.4 of the screen's (1.6 at the
  old 3); the marks stay sharp. Counted in Chrome: what Safari keeps besides, and More contrast on a page that large, were not. A new canvas
  the size of the zoomed page breaks this: run the turns check, `--only pinch`.
- **A page pinched under its full size gives a little and springs back** (#reader-pinch-small): `shrink` and `springBack`, a transform on the
  page's box through `glide.ts`, never a layout. `lay` stays at 1, so no mark and no size is ever worked out from the small page, and any
  new touch on the page stops it (the stage's own listener, before a handle or a button hears of it; `down` too, for a line that lands on a
  bar), or a line would go beside the pen. None for reduced motion, in performance mode (no pinch there) or with Animation off.
- **Shapes** (#reader-shapes): what is drawn now is `shapes.ts`; `shapePts` in `markings.ts` is how marks from before were
  drawn, and never changes, since `findShape` knows a mark by making it again. No stored field says which shape a mark is.
  The card (`ShapesCard.tsx`) stays open while things change and shuts at a touch on the page (`shutCard`); a control in it
  hands the keyboard back to the reader (`giveBack`), or a pedal would press it. Not the custom colour: an iPad shuts its
  picker when the keyboard goes, so `onKey` lets a pedal's keys past it. A shape just drawn stays held (`held`, as Select's
  marks are) and the card changes it live (`lookHeld`): one drag, one write, one Undo. Arrow keys never move it.
  Its own handles (`grips`, `.dir-part-reader-pulls`) come from the STORED mark, never the one being pulled, or a handle goes
  from under the finger; they stay in place, unseen, while an end is dragged. No match in `findShape`, the round handle: never guess.
  A handle is held to the fast pen's rule: what the Pencil was last doing, a line or a drag of any handle, is kept when it
  lands again (`endLine`, `endDrag`), the lift is a move first, and a write made here refreshes what is held at once (`follow`,
  called for `own`), or the next drag starts from the old shape. A handle taken after such a line or drag does nothing more:
  what it is on may have changed. `hub.fixture.late` makes the fixture's store answer late, as the Hub's does.
  Run `node scripts/reader-shapes.browser-check.mjs` after a change to them.

Pinned in `shapes.selfcheck.ts`, `markings.selfcheck.ts`, `markStore.selfcheck.ts`, `playerPage.selfcheck.ts` and `hub2.selfcheck.ts`.
