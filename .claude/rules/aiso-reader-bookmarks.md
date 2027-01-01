---
paths:
  - "src/director/member/BookmarksPanel.tsx"
  - "src/director/member/SwipeDelete.tsx"
  - "src/director/member/typingUndo.ts"
  - "src/director/member/swipeDelete.css"
  - "src/director/member/bookmarks.ts"
  - "src/director/member/bookmarks.css"
  - "src/director/member/bookmarks.selfcheck.ts"
  - "src/director/member/pagePicture.ts"
  - "src/director/member/layers.ts"
  - "scripts/reader-bookmarks.browser-check.mjs"
---

# Bookmarks in the reader (#reader-bookmarks, AISO)

A list and a card, after Newzik: `BookmarksPanel.tsx` is the screen, `bookmarks.ts` says where each one lies and what
is saved, `PartReader.tsx` holds the marks and writes them.

- **Kept with the part, by that part file's own page**: `prefs.bm` on the settings doc, a LIST of `{p, n, c?}`, one a
  page, 30 a part. The screen works in the reader's pages; `placedBookmarks` and `putBookmark` are the one place the two
  meet, so a concert book saves under the right part. A number a person reads is the piece's own (`pieceOf`).
- **`c`, the colour, may be absent.** A bookmark made before colours keeps its name and page and shows red. Renaming one
  does not give it a colour. An open copy of the app older than colours drops `c` from a part it saves a bookmark on,
  and nothing else.
- **Never dropped without a word here.** Two devices still write one list whole: the last save wins. A full part is said (`withBookmark` would drop one by page order), and the card says it, since
  a note on the page lies under the panel. A save the store refuses shuts the panel and is said on the page. No `+` until
  the kept list is in hand (`whenKnown`): with no signal an unread list looks empty, and saving over it would lay
  one bookmark over all that are kept. A copy here counts only if it began as the Hub's own (`hub.settingsRead.…`, forgotten once no copy is
  found; at each visit, the app back in front counted, the player's page asks the Hub for the settings of every part that opens with no signal, `keepAhead`, or a copy from long ago would be saved over what another device added. Marks are read ahead once: what another device writes later shows when the part is opened with signal, and nothing of it is lost): "nothing unsent" proves nothing, as a setting sent from a device that never read the part leaves a copy with that one setting. And a part once known stays known while a
  copy of it is still on the device; until then the panel says so.
- **A save is made from the list last sent** (`listToBuildOn`, 5 s), so two quick changes do not undo each other.
- **One never moves to another part**, and the card says so.
- **The focus stays in the panel** when what had it goes (an effect in `BookmarksPanel`), or Escape shuts the part.
- **One card to an opening** (`key={card.nth}`): nothing typed or opened in the last one is left on it. The tick saves,
  X and Escape do not. It raises no keyboard by itself.
- **A name typed in the list (Edit) is kept as it is typed**: a tap on the page shuts the panel with no blur. An empty
  box puts the old name back.
- **The name boxes are `LineBox`** (#no-cut-words).
- **The pane behind is `inert` and see-through, never `visibility: hidden`**: a button only just made visible refuses the
  focus for a frame, the focus falls to the page, and Escape then shuts the whole part.
- **A row swiped shows Delete, and Delete has Undo** (#reader-swipe, `SwipeDelete.tsx`, the layers' card too): a native
  sideways scroll with a snap, no pointer code. Its button is out of the tab order (`tabIndex -1`): the keyboard's way is
  Edit. Delete never asks a box first, so every delete it does must be one Undo can put back whole (page, name, colour), the last
  one first, for as long as the panel is open. Never onto a page that has a bookmark again. The line is `sticky` at the foot
  of what shows (so `.rd-bm` clips with `clip`, never `hidden`). A name box keeps its own Cmd/Ctrl+Z (`typingUndo`):
  the reader would take a pen stroke off the page for it.
  Not yet: deleting the ONLY bookmark with no part on screen (a front or TACET page) shuts the panel, so there is no
  Undo. `PartReader` draws the panel only `if (onPart || bookmarks.length > 0)`; drop that condition.
- **A tap on a bookmark** goes there, shuts the panel, hides the bars (unless Settings keeps them) and gives the reader
  the keys, so a pedal turns the page.
- **The card's picture** is the page strip's: the part's own thumbnail, or `drawPicture` (`pagePicture.ts`), one drawing
  at a time, the page let go after.

Run `node scripts/reader-bookmarks.browser-check.mjs` after a change. Pinned in `bookmarks.selfcheck.ts` and
`playerPage.selfcheck.ts`.
