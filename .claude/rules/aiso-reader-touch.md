---
paths:
  - "src/director/member/PartReader.tsx"
  - "src/director/member/glide.ts"
  - "src/director/member/markings.ts"
  - "src/director/member/member.css"
  - "src/director/member/readerMotion.css"
---

# The reader under the fingers: the floating tools, the throw, finger taps

New rules for how the part reader answers a hand go here. The rest of the reader is in `aiso-player-2.md`.
How each works, in full: `docs/reader-markings.md`, "Moving the tools" and "Two and three finger taps".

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
