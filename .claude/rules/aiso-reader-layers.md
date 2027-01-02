---
paths:
  - "src/director/member/ownLayers.ts"
  - "src/director/member/ownLayers.selfcheck.ts"
  - "src/director/member/LayersCard.tsx"
  - "src/director/member/layerCopy.ts"
  - "src/director/member/layersCard.css"
  - "src/director/member/SwipeDelete.tsx"
  - "src/director/member/typingUndo.ts"
  - "src/director/member/layers.ts"
  - "src/director/member/markStore.ts"
  - "scripts/reader-layers.browser-check.mjs"
---

# A player's own layers on a part (#reader-own-layers)

Grant, 2026-12-31: "what happened to layers and the way that the layers show under marking?" Newzik's layers,
for the player's own marks. The shared Section and Orchestra layers are `aiso-player-2.md` and
`docs/reader-layers.md`. How it works in full: that file, "Layers of your own".

- **The marking bar alone says which layer the pen is on** (#reader-layer-name; Grant, 2027-01-01: "Only have it show in the
  marking bar ... not in that top bar at the top"). No row and no standing line over the page, for anyone. What keeps people
  from writing on everyone's copy by mistake, so none of it may go: marking always opens on their own marks; the name is on
  the bar at every width, never cut (it wraps between words; only a word wider than the button breaks), and is `sticky`, so it never scrolls away; a shared layer has its shape, fills the button and
  frames the page in its colour; each row of the card says who sees it (`sees`); and a screen reader hears each change.
- **What is said about it lies over the page** until the next touch, in a place of its own (`otherPart`, `nowhere`), never in
  `inkNote`, where it would wipe a warning that marks were not saved or sent; and only when it matters: the pen put back on
  their own (`OWN_AGAIN`), a mark made, changed or taken on another part than the bar names, where the pen is on another layer
  (`sayElsewhere`, every time, from `remember`, which every change to a mark but Undo and Redo goes through),
  a page that takes no marks once they try (`nowhere`). Pages not sent are the number on Send.
- **The first layer is the marks a player always had**, on the part's own path (`ownPath(path, 'my')` is `path`). It is
  never moved, rewritten or deleted. Every other layer is one more private marks space at
  `markKey(ownPath(path, id))`, as a draft is, so the rules needed no change. Never give a layer the id `o` or `s`.
- **The list is a MAP by id** on the part's settings doc (`prefs.own`), saved by `writeOwn` alone, as patches with a merge. Never save it whole
  and never as a list: two devices that each added a layer with no signal would lose one, and the marks on it with it.
  Never save an empty patch (a merge of an empty map replaces the list).
- **Delete sets `x`; the marks are not touched** and Put back returns them. Anything that takes a part's marks away for
  good reads the list FIRST and the settings doc goes LAST (`gone()` in `memberLibrary.ts`), or a layer is left behind
  that nothing names.
- **Anything new that reads or copies a part's marks asks for every layer**, not the part's path alone. The
  standalone reader's export does not yet: it gets no layers before it does.
- **Names are the player's own words.** They never leave their settings: a sent piece carries the layers they show
  as "Layer 2", never a hidden or a deleted one, nor one made or shown after the Send (the offer names them by id).
- **Every write goes through `send`**, which shows a hidden layer again, and every read of a page's marks through
  `strokesOn`, which finds nothing on a hidden one. So no tool ever works on a mark nobody sees. Keep both that way.
- **The pen's space comes from `penRef`** and is held by the stroke from the moment it goes down. Never write to `ref.path`
  of a page straight. `pen === 'mine'` means any of the player's own layers; `ownIdOn` says which.
- **`takeOwn` sets a list only when every layer in it has its key**, or the pen could be on a layer with nowhere to write.
- **A listener on an own layer stops only when the music closes** (`ownOffs`). Compare a page with the part's path through `homeOf`,
  never with `on.ref.path`, which is the layer's.
- **Gray is for the screen while marking only** (`grayed`, `GRAY_INK`): never in reading, concert mode, Save or Print, the
  browser's own Print included (`onSheet`: painted again in full colour as the print begins, one row of pixels taller, for Chrome prints a hole where a canvas is cleared at its own size). Only `paintInk` names the bright layer to `drawMarks`. Run
  `node scripts/reader-layers.browser-check.mjs` after a change to the card or the gray.
- **A copied layer is in memory only** (`layerCopy.ts`, #reader-layer-copy), for the person who copied it: never on the
  device, never sent. `fillOwn` gives the new layer its key BEFORE it writes, since `send` keeps nothing without one, and
  the card offers a copy only once that layer's marks have loaded, or half a layer would be kept as the whole. Its marks get
  new ids (`anew`): the screen lifts a mark by its id on every layer, so one dragged on the copy hid the first. A part
  opened by itself has an endless `count`, so the file's pages say what is past its end.
- **`MAX_OWN` (8) limits adding, never showing.** One too many from a second device is still drawn.
- **No browser box in the card** (#reader-swipe): a new layer's name has a page of its own, Edit renames in the row, and
  a delete is done at once with Undo (it only sets `x`). The pen goes back to a layer put back only once the list in hand
  says it is there: moved sooner, the reader takes it for one deleted on another device and moves the pen off it again.
  Undo leaves a hidden layer hidden (`putBackOwn(…, true)`); Edit's Put back shows it. A name box keeps its own
  Cmd/Ctrl+Z (`typingUndo.ts`), or the reader takes a pen stroke off the page for it.
- **The card saves nothing itself** and its motion is in `layersCard.css`, with none for reduced motion.

Pinned in `ownLayers.selfcheck.ts`; the data is proved in `scripts/layers.emulator-check.mjs` and
`scripts/library.emulator-check.mjs`.
