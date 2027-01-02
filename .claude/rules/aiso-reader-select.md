---
paths:
  - "src/director/member/SelectMenu.tsx"
  - "src/director/member/selectMenu.css"
  - "src/director/member/PageText.tsx"
  - "src/director/member/selectPlace.ts"
  - "src/director/member/selectPlace.selfcheck.ts"
  - "src/director/member/markings.ts"
  - "scripts/reader-select*"
---

# Select in the reader: the menu, two fingers, Paste, words on the page

How each works, in full: `docs/reader-markings.md`, "Select", "Words typed on the page" and "Snippets and pictures".

- **Any part of a mark takes all of it** (#reader-select-part). `lassoed` asks the ink as `drawStroke` draws it, so a
  new way of drawing a line needs nothing more, and the eraser is not the same question (`rubsOut`).
- **The menu stands beside the marks** (#reader-select-menu, 2026-12-31, after Newzik). `SelectMenu.tsx` places itself
  on the element; `menuPlace` and `clearOf` say where: on the screen, clear of the marks, of the room two fingers need
  (`TWIST_ROOM`) and of the marking bar. It is
  away while the marks move (`carried`, `twistNow`), so no finger is ever over it. Nothing it opens may move the page.
  Everything over the page stops its own `pointerdown`, or the touch also draws under it.
  And what comes up under a finger must not take that same tap's click (`useOwn`): an iPad sends it after the lift, and
  one tap pasted unasked. Chrome's scripted touches send no such click, so look in the iPad Simulator.
- **Two fingers on the marks held size and turn them; anywhere else they zoom** (#reader-twist). Both must land in the
  held box (`inHeld`), and the gesture stays a `pinch` with `hold`, so two-finger taps are still Undo. It is kept once,
  on the lift of a finger, and only for the marks it began on (`heldKeyOf`). A cancel, a palm where a Pencil is used, or
  the Pencil landing drops it whole: `putDown()` is the one place that lets go of a move, a size or a turn. A new early
  return in `move` or `end` calls it, or the outline stays where the finger was.
- **A picture's turn is `r`, in degrees** (`keptTurn`), on pictures only. A new stroke field goes in four places:
  `isStroke`, `StrokePatch`, `sameStroke` and the function's `ownStrokes`, and **the function goes live before the site**,
  or a piece sent in between loses it, and a turned picture whole. With `r`, `pts` is two opposite corners AS DRAWN, since points
  cannot be less than 0 and the upright box of a wide picture on its side hangs off the page. So never read a picture's `pts`
  as its box: `upright` gives the box, `reaches` its corners. A write of a picture's `pts`
  carries its `r`, changed or not (`pairOf`, in `change`), or two devices leave the points of one under the turn of the other.
  It is never made smaller than `MIN_PICTURE`, or it is gone. Lines and shapes turn their points; stamps and words stay upright.
- **What is turned, sized or pasted stays whole where it can be seen** (`heldTo` with `roomsOf`): inside trimmed margins,
  and on the half in sight in a half turn. It takes stamps and words by their middle (`partOf`): they stay upright.
- **A twist that is over stays over** (`hold.key = 'gone'`): fingers still down must not zoom the page with what is left.
  A second finger that joins a one-finger move carries the move on (`hold.from`).
- **Paste is offered where a tap lands on bare music** (#reader-paste-here), with Select in hand and something copied.
  The clipboard stays full, in memory only. A turn of the page takes the offer away.
- **A new mark is held only once its part's marks have loaded** (`holdable`): what is held is drawn from the store, so
  before then a drag put it out of sight. Do not make the store guess instead: marks not read yet are never guessed at.
- **A photo is kept as things stand when it is ready** (`keepNow`), not as they stood when it was picked: the layer may
  have been hidden in between, and then it is shown again with a note.
- **Words are typed on the page** (#reader-page-text), never in `window.prompt`. `typeEnd` is the one end, and it KEEPS
  them for every way out but Escape. A new way to leave the page or the tool goes through its effect (`typeEnds`). The
  tap's own mouse press comes after the box is up, and the stage stops it, or the box would shut. The
  box opens inside the tap (`flushSync`), or an iPhone shows no keyboard. Its letters are 16px or more, scaled down.
- **No Duplicate for a pen**: a changed pen is already a second one, and `samePen` counts two alike as one.

Run `node scripts/reader-select.browser-check.mjs` after a change to any of this, and look at the files it saves. Pinned in
`selectPlace.selfcheck.ts`, `markings.selfcheck.ts`, `playerPage.selfcheck.ts` and `library.selfcheck.ts`.

## What a mark may hold is live before it can be made (Jan 1, 2027, #reader-wider-marks)

- `isStroke` takes words of up to `MAX_TEXT` letters, on any number of lines, and an opacity down to `LEAST_ALPHA`. That is more than the reader makes. The function that sends a copy of a part asks the same `isStroke`, and it drops a mark it does not know.
- So a wider mark goes out in two steps: `isStroke` and the AISO functions first, and the reader that makes such a mark after them.
