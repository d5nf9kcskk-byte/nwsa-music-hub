---
paths:
  - "src/director/member/BookmarksPanel.tsx"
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
- **Never a silent loss.** A full part is said (`withBookmark` would drop one by page order), and the card says it, since
  a note on the page lies under the panel. A save the store refuses is said on the page. No `+` until the part's settings
  have been read (`prefs.has`): a list saved before then would lay one bookmark over all that are kept.
- **One card to an opening** (`key={card.nth}`): nothing typed or opened in the last one is left on it. The tick saves,
  X and Escape do not. It raises no keyboard by itself.
- **A name typed in the list (Edit) is kept as it is typed**: a tap on the page shuts the panel with no blur. An empty
  box keeps the old name.
- **The name boxes are `LineBox`** (#no-cut-words).
- **The pane behind is `inert` and see-through, never `visibility: hidden`**: a button only just made visible refuses the
  focus for a frame, the focus falls to the page, and Escape then shuts the whole part.
- **A tap on a bookmark** goes there, shuts the panel, hides the bars (unless Settings keeps them) and gives the reader
  the keys, so a pedal turns the page.
- **The card's picture** is the page strip's: the part's own thumbnail, or `drawPicture` (`pagePicture.ts`), one drawing
  at a time, the page let go after.

Run `node scripts/reader-bookmarks.browser-check.mjs` after a change. Pinned in `bookmarks.selfcheck.ts` and
`playerPage.selfcheck.ts`.
