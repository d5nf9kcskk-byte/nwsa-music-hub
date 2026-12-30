---
paths:
  - "src/director/member/PartReader.tsx"
  - "src/director/member/glide.ts"
  - "src/director/member/markings.ts"
  - "src/director/member/member.css"
---

# The reader under the fingers: the floating tools, the throw, finger taps

New rules for how the part reader answers a hand go here. The rest of the reader is in `aiso-player-2.md`.
How each works, in full: `docs/reader-markings.md`, "Moving the tools" and "Two and three finger taps".

- **The marking tools always float; there is no strip under the page while marking** (#reader-toolbar; Grant,
  2026-12-30: "It should not disappear and lock to the bottom taskbar. That shouldn't be there at all. There
  shouldn't be any space down there."). The foot is `display: contents` while marking, on screen only (on paper it
  must stay a box the print rule can hide). Never dock the tools into it again. The page number is in the top bar
  while marking. A place is a share of the free room (`BarSpot`, version 2, `hub.partReader.bar`), so an edge stays
  an edge when the device turns; any other version is `BAR_START`.
- **A throw carries on to the edge** (#reader-throw; Grant: "if I throw it or push it in one direction, it needs to
  keep going in that direction"). `barLand` in `markings.ts` decides where, `glide.ts` how: speed over the last
  100 ms, one spring, one `element.animate()` of the transform. The tools rest at the end place from the first
  moment, so nothing depends on the slide finishing. `GLIDE` is measured from Newzik's own toolbar; change it only
  against a new measurement or Grant's word. `glide.ts` has no imports and knows nothing about bars: use it for any
  other thing that is thrown. Every new way to move the tools ends a slide first (`stopGlide`).
- **The tools lie over the page arrows** and under the panels from the top. Both are `z-index: 1`, the tools later in
  the reader. An arrow must never cover the grip.
- **Finger taps** (#reader-taps): two fingers open and shut the marking tools, two twice while marking is Undo, three
  open Crop. `tapped()` is the one place. Each does what its button does, for whoever has that button, and nothing in
  concert mode. A tap is all fingers down and up within `TAP_MS`, none moved, no zoom, no Pencil just before. Help
  says both; no pop-up does.

Pinned in `markings.selfcheck.ts`, `playerPage.selfcheck.ts` and `hub2.selfcheck.ts`.
