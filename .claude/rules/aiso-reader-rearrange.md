---
paths:
  - "src/director/member/RearrangeMode.tsx"
  - "src/director/member/RearrangeMode.css"
  - "src/director/member/pageOrder.ts"
  - "src/director/member/pageOrder.selfcheck.ts"
  - "src/director/member/orderedDoc.ts"
  - "src/director/member/arrangedPdf.ts"
  - "src/director/member/arrangedPdf.selfcheck.ts"
  - "scripts/reader-rearrange*"
---

# A player's own order of the pages (#reader-rearrange, AISO)

"…", Edition, Rearrange: move, turn, copy, add a blank page, take out, bring back, put back as posted.

- **It is a list laid over the posted file, and nothing else.** The file never changes and nobody else sees the order.
  Marks, bookmarks, jumps, crops, straightening and half turn lines stay kept by the page of the POSTED file, so no order
  can move or lose one. A page taken out keeps all of them. A page shown twice is one page with one set of marks.
- **Kept as `prefs.ord`**: `[{n: 12, of: "<sha256>"}, {p: 3}, {p: 0}, {p: 1, q: 90}]`. First which copy it was made for, then the pages:
  `p` the posted page (0 is a blank one), `q` a quarter turn, the same for every copy of a page. `[]` is as posted. A list,
  never a map: a save merges, and a map would keep a page that was taken out. Read through `readOrder`, written through `packOrder`.
- **In the reader there are two of each thing.** `posted`, `postedMarks`, `postedPieces` are the file as it is. `doc`, `marks`,
  `pieces` are the same in the player's order, and the very same objects where there is no order, so a part never rearranged
  takes the old path. What turns, draws or counts goes by the second. What is KEPT, sent, or said to another device goes by
  the posted page: `pageRef` gives it from either, `rawOf` and `placeOf` go there and back. The listeners, Turn together,
  the score beside the part and the marked copy use the posted ones. A new thing that stores a page number does too.
- **The parts are cut into runs** (`PartSpan.first`), so one path can have several. Never look for a part's page count or
  first page on a run: `countOf` and `spanOf` ask the posted parts.
- **A page on its side is a cut with a large `r`** (`quarterCut`): `pagePoints.ts` does the rest, as for Straighten. How many
  quarters are in it is said beside it (`q`), never worked out from `r`: 90 and 45 more is 180 and 45 less. A new stamp or
  word is turned the other way (`stands`) and so stands upright for the eye; nothing kept is ever rewritten. A screen that
  shows a picture of a page and asks nothing of its points uses `eyeDoc`.
- **An order is used only on the copy it was made for**, by its sha256 (`orderFor`), as marks are told apart. The office can post
  a corrected copy with as many pages, where the page they took out because it was blank has music. On any other copy, and where
  the order does not say its copy, the part is shown as posted, a note says so (on Save, Print and "Save all my parts" too, for any part
  of a book), and Rearrange offers the old order again (`fittedOrder`): new pages at the end, gone ones out. No music is ever missing without a word.
- **Undo changes nothing on a page that is out** (`lastShown`): the step stays in the list, and works again once the page is back. Steps before it
  that reached the same page wait with it, or they would be undone the wrong way round. One
  that also reached a page in sight ("Clear every page") is taken whole.
- **A half turn line is used only with the page turned as it was then** (`halfSplit.ts`: each way up keeps its own), or it lies in other music. Else the part's own line, or the middle.
- **What was sent to a page that is out** is told in Changes by its number in the posted part: it has none in their order.
- **Nothing is saved before Done, nor before this part's own list has come** (`whenKnown` with `ord`), or a list saved over one
  not read yet would put it out. Two devices: the last save wins whole, as for bookmarks.
- **An order from another device waits while a hand is on the music** (`calm`), and the page on screen stays the same page
  (`follow`), or the nearest one on where that page is out.
- **A spot on a page that is out is set aside** while Jump or Smart buttons are open, and put back with the save
  (`spotsShown`, `spotsKept`). Dropped there, the next save would lose it.
- **A blank page takes nothing**: no mark, no bookmark and no spot (`onPart` is undefined there), and says so. Its settings, recording and menu are its part's
  (`partHere`), or a blank put in to pair two pages would show alone.
- **Opened afresh, a part shows the first page of their order**, whatever page that is (`fresh`). Once the orders are in hand, one that comes later moves nobody.
- **Done with nothing changed saves nothing**: the screen shows a replaced part as posted, and a look must not put out the order kept for the old copy.
- **The page noted for a reload** is the posted page and the place (`OpenPlace.place`), or a part left on the second copy opens on the first.
- **Save and Print hand over the pages as the player has them** (`arrangedPdf.ts`): cropped and straightened by hand, in their
  order, the marks laid on first. Trim margins is not in it: that is worked out from the screen's own drawing. `prefs.asis`, a row under
  "Save and Print with marks", sends the pages as posted. A copy that could not be made so is the one as posted, says so,
  and is kept only until it is handed over. It is a PDF page still, never a picture of one.
- **"Save all my parts" goes by the POSTED document** (`posted`, `postedMarks`), never by `doc` or `marks`: those are new each
  time the order changes, and it would save the book again by itself, or not wait for a part with every page taken out. A Save
  pressed before the order and the crops of every part are known (`ordKnown`, `cropsKnown`) says so (`MARKS_LATE`): `prefs` has
  an entry before the Hub has answered.
- **What holds page numbers while it is open is named in `calm`** (the Bookmarks card, Crop, Jump): an order that came in under
  it would put a bookmark on another page. Until the page it opens on is settled (`opening`), what is noted is where it was.
- **Not in the standalone reader** (`__ORG_STANDALONE__`): no row, and its saved copy is as it was.
- **Left out**: a page taken out and brought back stands as posted, not turned as it was; Newzik's Renumber and Uncount, and pages from another part. On the Jump and Smart buttons screens a page on its
  side is shown as it was posted.

After a change run the two self-checks and `node scripts/reader-rearrange.browser-check.mjs`. The section print
(`functions/src/sectionPrint.ts`) draws turned stamps and words with the same `markings.ts`, so a change there deploys the functions first.
