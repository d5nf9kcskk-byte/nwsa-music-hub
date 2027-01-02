# The reader against Newzik, feature by feature (#reader-newzik-parity)

Grant, 2026-12-18: everything that is in Newzik needs to be available in this
app. This is the checklist for that. It compares FEATURES only. Newzik's art,
screens, words and code are not wanted and are not described here.

Written 2026-12-19. Each Newzik row comes from Newzik's own help centre
(support.newzik.com) and its iOS release notes up to 7.14.2, gathered on
2026-12-18. A row marked "(marketing only)" rests on a newzik.com marketing
page and is not in the help centre; treat it as weaker. Where Newzik's pages
say nothing about a thing, it is not a row here (a note under the table says
so when the Hub has it anyway).

The Hub side was read from the code and the reader docs
(`docs/reader-markings.md`, `docs/reader-layers.md`, `docs/reader-library.md`,
`docs/reader-longtail.md`, `docs/reader-addon.md`), at `main` 9152143c plus
PR #403 (eleven colours and a custom colour picker, a Thickness or Size
slider, an Opacity slider, each tool's style remembered). The session that
builds the marking tools updates the four marking tables as each piece lands
(the stamp tray, #reader-stamp-tray, 2026-12-19).

Status words:

- **Have**: the Hub does it.
- **Partial**: the Hub does some of it. The Where column says what is missing.
- **Missing**: the Hub does not do it.
- **Not applicable**: a web app cannot do it, or it is a Newzik business
  detail (plans, prices, licences). The Where column says why.

## 1. Annotation tools

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Mark on a PDF part | Have | `src/director/member/PartReader.tsx`, Mark: pen, highlighter, stamps, text, white-out, eraser. PDF only; MusicXML has its own table. | https://support.newzik.com/en/support/solutions/articles/77000152034-opening-and-closing-the-annotation-toolbar |
| Open the tools by icon, by drawing with a stylus, or by a two-finger tap | Have | Mark opens the bar; an Apple Pencil's first line on the music opens it on the lift, unless switched off in Settings (#reader-pencil); a two-finger tap on the music opens the tools and closes them (#reader-taps). Mark and the two-finger tap bring back the tool last in hand (#reader-last-tool); the Pencil's own first line opens them on the pen it wrote with. | https://support.newzik.com/en/support/solutions/articles/77000152034-opening-and-closing-the-annotation-toolbar |
| No save step | Have | Each mark is written as it is made (`pageWrite`, merged by stroke id); offline marks are sent later. | https://support.newzik.com/en/support/solutions/articles/77000152034-opening-and-closing-the-annotation-toolbar |
| Toolbar can be dragged up or down | Have | Any part of the bar drags it up and down over the page, a button too once the press moves (#reader-bar-grab); a grey handle and faint dots show it; thrown, it slides on to the top or bottom at Newzik's own measured pace (#reader-throw). Its menu puts it at either; the up and down keys move it; it stays on screen and remembers its place on the device (#reader-toolbar). | https://support.newzik.com/en/support/solutions/articles/77000152049-dragging-the-annotation-toolbar |
| Toolbar at the bottom of the screen | Have | The bar starts along the bottom, floating over the page: no strip is kept for it. | https://support.newzik.com/en/support/solutions/articles/77000544511-newzik-ios-7-2-5-release-notes |
| Toolbar closes by itself after 3, 6 or 10 seconds | Missing | No timer in the reader, on purpose: the strip stays until Done (`docs/reader-markings.md`). | https://support.newzik.com/en/support/solutions/articles/77000153287-annotation-bar-timeout |
| Turn pages while marking (toolbar arrows, finger taps beside a stylus, pedal) | Have | Page arrows in the strip, pedal keys, and a clean finger tap turns once a stylus has been seen (`handTurns` in `markings.ts`). | https://support.newzik.com/en/support/solutions/articles/77000152050-turning-pages-in-annotation-mode |
| Annotation settings (stylus marks directly on or off, finger turns while marking on or off, show Insert picture) | Missing | The pointer rules are fixed (`pointerRole`, #pen-finger; Grant ruled out a switch on 2026-12-18). Picture is always on the tool strip (#reader-pictures), so there is nothing to show or hide. | https://support.newzik.com/en/support/solutions/articles/77000152050-turning-pages-in-annotation-mode |
| Unlimited saved pens, each with colour, opacity and size; duplicate, delete | Have | On the marking bar (#reader-pens, #reader-two-rows): plus puts a black pen at the end, in hand, up to 24; a tap takes one up, a second opens its settings, which change that pen where it stands (#reader-pen-copy), with Duplicate and Delete pen there. Each tool's own colour, size and opacity is remembered too (`hub.partReader.style`). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Highlighter | Have | Highlight tool, with its own shade of each colour (`PALETTE` in `markings.ts`). | https://newzik.com/en/app |
| Colour choice | Have | Eleven colours, 26 more under More colors (37, as Newzik has, #reader-more-colours), and a custom colour picker; the same in the menu beside marks held. | https://support.newzik.com/en/support/solutions/articles/77000506316-annotations-on-newzik-web |
| 12 colours, 6 favourite colours, width 0.5 to 8 pt, opacity 10 to 100%, zoom to 300% (marketing only; about 430% in the app) | Have | 37 ready colours (#reader-more-colours) plus any custom colour, and the last 6 custom colours picked (Recent, #reader-pens); pen and shapes 0.4 to 10 pt, highlighter 3 to 30 pt (`WIDTH_RANGE`); opacity 5 to 100% (`MIN_ALPHA`); zoom to 4.5 times (`MAX_ZOOM`, #reader-zoom-far), and a page pinched smaller than it fits springs back (#reader-pinch-small). | https://newzik.com/en/resources-sheet-music-app/how-to-annotate-sheet-music-ipad |
| Width and opacity per pen | Have | Thickness and Opacity sliders in the Color panel (PR #403). | https://support.newzik.com/en/support/solutions/articles/77000506316-annotations-on-newzik-web |
| White pencil to cover printed text | Have | White-out tool (`wo`), drawn on its own canvas under every other mark. | https://en.blog.newzik.com/blog/annotations-newzikweb |
| Straight lines: hold still to snap a stroke straight (also hairpins, squares, triangles) | Have | A pen or highlighter line held still for a moment is made clean (#reader-snap, `snapDrawn` in markings.ts): a box, a circle or a triangle (closed, told apart by how much of their box they fill), a hairpin or an accent (one sharp corner, made even), a slur (bowed one way, made even), or else a straight line from where it began that follows the pointer until it is lifted (#reader-shapes). A closed line that is none of those stays as drawn. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Handles to drag and resize a straightened line | Have | One held line, arrow, bracket or slur has a handle on each end; a hairpin, staff, box or circle has up to eight round it: drag one, the opposite end or side stays; one Undo (#reader-shapes). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Shapes: slur, hairpin, staff, line, tuplet, arrow, rectangle, ellipse | Have | Shapes (#reader-shapes): the 13 of Newzik in its order: slur up and down, bracket with its hooks down or up (its number from Fingering stamps or Text), crescendo and diminuendo (level, open as far as the finger goes up or down), line, arrow with a solid head, staff (five lines and both barlines), box, filled box, circle, filled circle. Dragged out on the page in their own colour, width and opacity, kept apart from the pens'. The bar's button shows the one picked last. | https://support.newzik.com/en/support/solutions/articles/77000592596-newzik-ios-7-11-0-release-notes |
| Change a shape's colour, size and opacity afterwards | Have | A shape is an ordinary mark: Select changes its colour, size and opacity, moves, copies or deletes it. New ones start like the last shape, apart from the pens (#reader-shape-look). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Text box with size and colour | Have | Text tool (`tx`): up to 500 characters on as many lines as wanted, size and colour beside the words while typing (#reader-page-text). The box has no side handles: a line breaks at the page's edge. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Move, resize, edit or delete a text box | Have | Select on the tool strip (#reader-select): draw round marks or tap one, then drag them to move, drag the handle to size, or Delete; the eraser and Undo too. With Text in hand a tap on your words changes them (#reader-text-edit). | https://support.newzik.com/en/support/solutions/articles/77000594752-newzik-ios-7-11-1-release-notes |
| Copy and cut text marks | Have | Select on the tool strip (#reader-select): draw round marks or tap one, then Copy or Cut, and Paste on any page or part (in memory, never stored on the device). | https://support.newzik.com/en/support/solutions/articles/77000580016-newzik-ios-7-7-1-release-notes |
| Object eraser (a touch takes the whole mark, active layer only) | Have | Erase takes every mark it touches whole (`hitsStroke`), on the copy being written; a pen's eraser end erases too. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Precise or area eraser (marketing only) | Have | Color, Eraser (#reader-eraser): Whole marks, or Part of a line, which rubs out only what it passes over and keeps the rest of the line. An area: Select round it, then Delete (#reader-select). | https://newzik.com/en/resources-sheet-music-app/how-to-annotate-sheet-music-ipad |
| Selection tool (lasso or rectangle): move, enlarge, copy, paste, cut, delete, recolour | Have | Select on the tool strip (#reader-select): draw round marks (the dashes run, the line stays round them and they turn darker, #reader-lasso) or tap one, then move, size and turn with two fingers or size by the handle; a small menu beside them has Copy, Cut, Color, Delete, Duplicate and Opacity; a tap on bare music offers Paste there. Each is one Undo. A lasso, not a rectangle (a lasso drawn square is one). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Page snippet: copy part of the printed page and paste it | Have | Snippet on the tool strip (#reader-pictures): drag a box round printed bars, then Paste them on any page of this part or another. The snippet is the printed page only, drawn afresh from the PDF at up to 1600 pixels, kept as a picture (a JPEG under 2 MB), and an image, not a live link. Moved, sized and deleted with Select; undo, redo, erase and bring back as any mark. On one's own copy only, never a shared layer. | https://support.newzik.com/en/support/solutions/articles/77000578346-newzik-ios-7-7-0-release-notes |
| Insert a picture from the camera or photos | Have | Picture on the tool strip (#reader-pictures): the device's own camera, photo library or files. Made smaller on the device first (1600 pixels on its long side, a JPEG under 2 MB), then put where the music is tapped (#reader-photo-place), and moved, sized and deleted with Select like a snippet. On one's own copy only. | https://support.newzik.com/en/support/solutions/articles/77000596011-newzik-ios-7-12-1-release-notes |
| Trash: every mark on this page or on all pages | Have | File, Clear page and Clear part (#reader-trash): every mark the pen writes on (one's own, or a shared layer's draft), on this page or every page of the part, asked first with the count, and back with one Undo. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Undo and redo | Have | Undo and Redo on the marking bar, and Undo in the top bar while reading, 50 steps (`UNDO_STEPS`), Ctrl or Cmd+Z (Shift to redo). Not limited to one marking session. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Unlimited undo and a two-finger double tap for Undo (marketing only) | Have | While marking, two fingers tapped twice is Undo (#reader-trash). Undo reaches 1,000 steps while a part is open (#reader-eraser). | https://newzik.com/en/resources-sheet-music-app/how-to-annotate-sheet-music-ipad |
| Apple Pencil with palm rejection | Partial | A stylus writes (outside Mark too, unless switched off, #reader-pencil) and the hand moves the page (`pointerRole`, `handTurns`). A web page gets no system palm rejection; timing rules (`PALM_MS`, `TAP_MS`) stand in and are still to be tested on an iPad. | https://support.newzik.com/en/support/solutions/articles/77000153285-compatibility-with-the-apple-pencil |
| Finger stops drawing once the Pencil is used | Have | Same rule, for as long as the part is open; never stored on the device (`pointerRole`). | https://support.newzik.com/en/support/solutions/articles/77000153285-compatibility-with-the-apple-pencil |
| Pencil double tap or squeeze to switch tools | Not applicable | Safari gives a web page no event for a Pencil double tap, squeeze or barrel roll. | https://support.newzik.com/en/support/solutions/articles/77000153285-compatibility-with-the-apple-pencil |
| Finger scrolls, Pencil draws (marketing only) | Have | Once a stylus is seen, one finger drags, swipes or taps to turn and two fingers pinch. | https://newzik.com/en/resources-sheet-music-app/how-to-annotate-sheet-music-ipad |
| Smart Annotations: dynamics, articulations and accidentals highlighted automatically | Missing | Needs music recognition (LiveScore), which the Hub does not have. | https://support.newzik.com/en/support/solutions/articles/77000595613-automatically-highlight-score-elements-with-smart-annotations |
| One-key tool shortcuts on Web (A, S, T, P, L) | Have | While marking: P pen, H highlighter, E eraser, S stamps, T text, L shapes, W white-out, V select (#reader-trash); never with a modifier or while typing. Also Ctrl or Cmd+Z, Ctrl or Cmd+P, arrows, Page Up and Down, Space, Home and End. | https://support.newzik.com/en/support/solutions/articles/77000506316-annotations-on-newzik-web |
| Mark on a touchscreen laptop in a browser | Have | The reader takes pen, touch and mouse in any browser (pointer events). | https://en.blog.newzik.com/blog/annotations-newzikweb |

Not rows, because Newzik's pages do not mention them: pressure-sensitive ink
(the Hub has none either) and a choice of font for text (the Hub has none).
Newzik's symbols panel is in the Stamps table.

## 2. Stamps

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Symbols panel: pick size and colour, then a symbol, then tap the page | Have | Stamps tray: tap a stamp then the page, or drag it from the tray onto the page; size and colour from the Color panel (PR #403). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Magnifying glass while placing | Have | A finger or a Pencil putting a stamp down or moving one gets a round glass above the fingertip, 2.5 times larger, with a ring where it lands (#reader-loupe). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Favourite symbols (iOS) and recently used symbols (Web) | Have | The tray opens on Recent (the last sixteen put down) and Starred (the Star in the tray's foot), kept on the device (`hub.partReader.stampRecent`, `stampFav`). | https://support.newzik.com/en/support/solutions/articles/77000506316-annotations-on-newzik-web |
| A set of ready-made symbols | Have | 155 stamps on twelve pages of the tray (`STAMPS` in `stamps.ts`, `STAMP_CATS`): dynamics, articulation and fermatas, strings, fingering, breath and caesura, accidentals, clefs, ornaments, tempo, repeats and navigation, cues (glasses, watch, solo, tutti), brass, keyboard and percussion. The signs are Bravura's outlines. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Percussion and guitar symbols | Have | Percussion clef, an x notehead, l.v., damp, pedal marks; a Guitar group (#reader-guitar): chord boxes (six strings, up the neck, four strings) with a finger dot, x and o to fill them, string numbers 1 to 6, strums, tapping, volume swell, a tab clef, and P.M., let ring, capo, H, P, sl., barré, N.H., A.H., rasg., vib. | https://support.newzik.com/en/support/solutions/articles/77000544511-newzik-ios-7-2-5-release-notes |
| Slash notehead symbols | Have | A slash stamp (Repeats page). | https://support.newzik.com/en/support/solutions/articles/77000573482-newzik-ios-7-6-3-release-notes |
| Accidentals (the panel's flat and sharp icon; not confirmed as a category) | Have | Flat, natural, sharp, double sharp, double flat (Accidentals page). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Fingerings, bowings and dynamics (marketing only) | Have | Fingerings 0 to 4, down-bow and up-bow, six dynamics. | https://newzik.com/en/resources-sheet-music-app/ensemble-sheet-music-sharing |
| A drawn slur, hairpin or accent made clean (marketing only) | Have | Held still, a drawn slur, hairpin or accent is made clean (#reader-snap), as are boxes, circles and triangles; Shapes and stamps put them down clean too. | https://newzik.com/en/resources-sheet-music-app/how-to-annotate-sheet-music-ipad |
| Size chosen before placing | Have | Each stamp keeps its own size for new ones: the tray's "New mezzo forte" slider, or Size in the Color panel (`hub.partReader.stampSize`). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Colour chosen before placing | Have | The Color panel's colours and custom colour (PR #403). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Recolour a stamp after placing | Have | Select on the tool strip (#reader-select): draw round marks or tap one, then a colour from the Color panel, or any colour from the device's picker. | https://support.newzik.com/en/support/solutions/articles/77000581332-newzik-ios-7-8-0-release-notes |
| Resize a stamp after placing | Have | A stamp put down, moved or tapped is chosen: drag its round handle, or use "This mezzo forte" in the tray. Written as `strokes.<id>.w`, with its Undo. | https://support.newzik.com/en/support/solutions/articles/77000506316-annotations-on-newzik-web |
| Move a stamp after placing | Have | With Stamps in hand, press a stamp on the page and drag it (`grab` in `PartReader.tsx`); only its position is written. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |

Not rows, because Newzik's pages do not mention them: rotating a stamp and
stamps a player makes (the Hub has neither).

## 3. Editing marks after placing

Selecting marks is the selection tool row in table 1. Undo and redo are in
table 1 too.

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Move a mark | Have | Any mark: Select, then drag inside its box. A stamp also moves by pressing and dragging it with Stamps in hand (table 2). | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Resize a mark (pinch, handles, size control) | Have | Select, then drag the round handle on the box (lines grow thicker with their shape). A stamp also has its own handle and slider (table 2). Missing: a pinch on a selection (two fingers move the page). | https://support.newzik.com/en/support/solutions/articles/77000506316-annotations-on-newzik-web |
| Copy and paste marks | Have | Select on the tool strip (#reader-select): draw round marks or tap one, then Copy, then Paste: on the same page each paste lands a little lower right; on another page or part, where it was. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Cut marks | Have | Select, then Cut: copied and taken off, with Undo. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Duplicate a mark (Web) | Have | Select, then Duplicate: a copy a little lower right, with Undo. | https://support.newzik.com/en/support/solutions/articles/77000506316-annotations-on-newzik-web |
| Delete a mark | Have | The eraser takes a mark whole; Undo takes back the last one. | https://support.newzik.com/en/support/solutions/articles/77000153270-deleting-annotations |
| Recolour marks | Have | Select, then Color: every main colour or any other; a highlight takes the highlighter's lighter shade; white-out and a shared layer keep their own. | https://support.newzik.com/en/support/solutions/articles/77000581332-newzik-ios-7-8-0-release-notes |
| Change the width or opacity of a placed mark | Have | Select, then Opacity for its opacity; its handle scales size and width together. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |

Not a row, because Newzik's pages do not mention it: bringing back erased
marks. The Hub has it (File, Erased, 30 days, `ReaderErased.tsx`).

## 4. Layers

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Several layers per part, made with "+", one active | Have | Up to eight of a player's own on a part, beside the Orchestra and Section layers, chosen from the layer's name on the marking bar (#reader-own-layers, `docs/reader-layers.md`). | https://support.newzik.com/en/support/solutions/articles/77000152066-using-annotation-layers |
| Hide or show a layer | Have | View group, a switch per shared layer, kept per part (`prefs.hide`). | https://support.newzik.com/en/support/solutions/articles/77000152066-using-annotation-layers |
| Rename, delete or duplicate a layer | Have | On the layer's own page in the Layers card; a deleted one can be put back. The shared layers are fixed. | https://support.newzik.com/en/support/solutions/articles/77000152066-using-annotation-layers |
| Copy layers into another piece | Have | Copy for another piece on the layer's page, then Paste under the layers of the other part (#reader-layer-copy). Whole layers only. | https://support.newzik.com/en/support/solutions/articles/77000573482-newzik-ios-7-6-3-release-notes |
| A personal layer made for each user | Have | Every person's own marks (`markings/{ownerId}`), with no setup. | https://support.newzik.com/en/support/solutions/articles/77000187258-using-layers-in-projects |
| Private, Public and Shared layers; the organisation picks the default | Partial | The player's own layer is private; Orchestra and Section are seen by everyone handed the part and written only by the office or the section's principal or concertmaster (like Public). Missing: a layer every member may write (Shared), and a default chosen by an admin. | https://support.newzik.com/en/support/solutions/articles/77000500446-rights-and-restrictions-in-organization-projects |
| Tools act on the active layer only | Have | The pen, eraser and Undo work on the copy chosen: the player's own, or the layer's draft. | https://support.newzik.com/en/support/solutions/articles/77000152681-annotation-tools-in-newzik |
| Conductor or librarian markings shared read-only, section markings, each player's own layer (marketing only) | Have | Orchestra layer (Owner, Admin, Librarian) and Section layer (principal, concertmaster), drawn under each player's own marks and published by Send. | https://newzik.com/en/resources-sheet-music-app/ensemble-sheet-music-sharing |
| Export leaves out marks on hidden layers | Have | Save and Print draw only the layers switched on (`markedCopy` in `PartReader.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000153535-exporting-backing-up-my-library |

Not a row, because Newzik's pages do not mention it: a colour per layer. The
Hub tags each shared layer by colour and shape.

## 5. Library

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| A piece holds several parts plus audio and video | Partial | A piece in My library is one PDF with at most one recording (`docs/reader-library.md`); the orchestra's pieces hold many parts. Missing: several files in one library piece, and video. | https://support.newzik.com/en/support/solutions/articles/77000138432-organizing-your-digital-music-library-in-newzik |
| Parts menu: switch, reorder, delete, duplicate a part | Partial | A concert's part book, a setlist and a score book open several parts as one book, in order. Missing: a parts menu in the reader, and reordering or duplicating parts. | https://support.newzik.com/en/support/solutions/articles/77000152003-accessing-the-different-parts-of-a-piece |
| My library apart from shared music | Have | "My library" beside the orchestra's parts on the player page; the office's library also lists every posted part (`src/director/member/Library.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000151819-my-library-vs-shared-library |
| Sort by name, composer, date added or favourites | Missing | My library is newest first only (`searchLibrary` in `src/shared/library.ts`); setlists are A to Z. | https://support.newzik.com/en/support/solutions/articles/77000568343-newzik-ios-7-5-4-release-notes |
| Piece details: title, composer, tags, share, delete | Have | Details: title, composer, tags, the hire tick, Send, Remove from this device, Delete (`Library.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000151848-editing-the-piece-details |
| Edit several pieces at once | Missing | One piece at a time. | https://support.newzik.com/en/support/solutions/articles/77000151848-editing-the-piece-details |
| Tags with colour and emoji, assigned in bulk, filtered by several tags | Partial | Up to 10 typed tags a piece; search finds every typed word in title, composer or tags, accents aside. Missing: tag colours, tagging in bulk, a tag filter. | https://support.newzik.com/en/support/solutions/articles/77000511416-using-tags-to-organize-your-pieces |
| Favourite pieces | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000151854-adding-a-piece-to-your-favorites |
| Duplicate a piece | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000151851-duplicating-a-piece- |
| Search pieces, setlists, projects and folders | Partial | Searches My library (title, composer, tag) and, for the office, every posted part. Missing: setlists in the search. | https://support.newzik.com/en/support/solutions/articles/77000601332-search-your-entire-library |
| Search the piece list inside the reader | Have | A search box in the Setlist panel: title, or composer where the list names one, each piece under its program number. | https://support.newzik.com/en/support/solutions/articles/77000572851-newzik-ios-7-6-2-release-notes |
| Pin setlists, projects and pieces | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000571108-newzik-ios-7-6-0-release-notes |
| Folders for setlists and projects; archive a folder | Missing | Not built; tags instead (`docs/reader-library.md`). | https://support.newzik.com/en/support/solutions/articles/77000601325-organizing-your-setlists-with-folders-app- |
| Recently Deleted bin, 30 days | Missing | Deleting a library piece or a setlist is final (`Library.tsx`, `Setlists.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000594748--recently-deleted-section-temporary-bin- |
| Take a piece off the device and keep it in the cloud | Have | "Remove from this device" keeps it in the Hub; sign-out removes every copy. | https://support.newzik.com/en/support/solutions/articles/77000558975-offloading-a-piece-a-setlist-or-a-project |
| Downloads stop when the device is full | Have | Storing stops and says the device could not store more (`Library.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000547321-newzik-ios-7-3-1-release-notes |
| Tuner, pitch pipe and metronome on the home screen | Have | Metronome and tuner have their own buttons over the page, at the lower right (`ReaderTools.tsx`), and open from the home page with no part open (`HomeTools.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000151789-the-home-screen |
| One Add button (file, scanner, template) | Have | Add (several PDFs at once) and Scan in My library. Templates are the next row. | https://support.newzik.com/en/support/solutions/articles/77000549826-newzik-ios-7-3-2-release-notes |
| Blank page templates | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000544511-newzik-ios-7-2-5-release-notes |
| A sign on the page that your marks are saved | Have | At the top left with the bars (#reader-saved): Saved only when every mark, picture, bookmark, crop, jump and layer is on the Hub, else Saving, Waiting for a signal, or that something was not saved. It names no minutes: Newzik's do not mean the last save. | https://support.newzik.com/en/support/solutions/articles/77000588150-newzik-ios-7-9-3-release-notes |
| Sync dashboard with errors per piece | Partial | Each piece and part says "On this device" only once its stored copy checks out, and a failed fetch says so on the page. Missing: one list of what has not synced and why. | https://support.newzik.com/en/support/solutions/articles/77000588150-newzik-ios-7-9-3-release-notes |
| Drag-and-drop import, merging parts into one document, versions (marketing only) | Partial | A setlist or part book reads several files as one; a replaced part keeps each player's marks and says when they were made on an older copy. Missing: dropping a file onto the page, saving merged parts as one file, a version list. | https://newzik.com/en/web |

## 6. Setlists

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Create, rename, reorder, add, remove, delete | Have | `src/director/member/Setlists.tsx`: up to 50 lists of 100 items, arrows to reorder. | https://support.newzik.com/en/support/solutions/folders/77000104117 |
| Add files to a setlist straight from drives, photos or templates | Partial | Adds pieces from My library and the orchestra's parts. Missing: importing straight into a setlist. | https://support.newzik.com/en/support/solutions/articles/77000151874-adding-pieces-or-files-to-a-setlist |
| Copy pieces to another setlist, turn a setlist into a project, duplicate a setlist | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000596011-newzik-ios-7-12-1-release-notes |
| Share, export or print a setlist | Partial | A setlist opens as one book, and Save and Print hand over the whole book with marks. Missing: sending a setlist to someone (not built, `docs/reader-library.md`). | https://support.newzik.com/en/support/solutions/folders/77000104117 |
| Offer "add to setlist" on every import | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000151874-adding-pieces-or-files-to-a-setlist |
| Previous and next piece, and a list of the setlist's pieces in the reader | Partial | A setlist is one book, so turning runs from piece to piece. Missing: a list of its pieces in the reader. | https://support.newzik.com/en/support/solutions/articles/77000152007-quickly-switching-between-pieces |
| Next piece after the last page | Have | One book (`buildBook` in `Setlists.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000152031-next-piece-after-last-page-in-setlist-or-project- |
| Show the next piece's title after a turn | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000582601-newzik-ios-7-8-2-release-notes |

## 7. Sharing, collaboration, organisations

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Send a piece or setlist by link; the recipient gets their own copy | Partial | A library piece goes to a colleague by Hub email and is copied only when they accept, marks optional (`LibrarySend.tsx`). Missing: a link, and sending a setlist. | https://support.newzik.com/en/support/solutions/articles/77000153534-sending-a-piece-or-setlist-to-another-newzik-user |
| Projects: shared setlists with invited members | Have | The orchestra hands each player the parts of the calls they are contracted for (`memberPart`, `pieceParts`); players are invited by email (`memberInvite.ts`). | https://support.newzik.com/en/support/solutions/articles/77000480848-projects-on-newzik-web |
| Marks and edits reach every member | Partial | A person's own marks sync live across their devices; Orchestra and Section layers reach everyone with the part when the writer taps Send. Missing: other people's marks arriving while they draw (published, not live, on purpose: `docs/reader-layers.md`). | https://support.newzik.com/en/support/solutions/articles/77000187257-sharing-annotations-and-edits-with-members-of-the-project |
| Shared music downloads while the app is open | Have | Parts are fetched ahead one at a time while the page is open, and "Download for this concert" fetches a concert's parts (`MemberApp.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000187251-conditions-for-using-projects |
| Copy pieces from a project into your own library | Partial | A player's setlists can hold the orchestra's parts. Missing: copying a part into My library (parts stay members-only on purpose). | https://support.newzik.com/en/support/solutions/folders/77000127083 |
| Organisations with Owner, Admin and Member roles | Have | Owner, Admin, Personnel, Librarian and player; the office invites players from Personnel. | https://support.newzik.com/en/support/solutions/articles/77000500413-organizations-concept-and-creation |
| Admin switches per project: printing, crop, bookmarks, media, jumps, layer visibility | Partial | Hire material gets no Save, Print or sending (`src/shared/partRights.ts`); the reader can be set read-only for an orchestra (`features.reader`). Missing: per-project switches for printing, crop, bookmarks, media and layer visibility. | https://support.newzik.com/en/support/solutions/articles/77000500446-rights-and-restrictions-in-organization-projects |
| Only admins reorder an organisation's music | Have | Players cannot change the orchestra's program or its order; the office sets it. | https://support.newzik.com/en/support/solutions/articles/77000586298-newzik-ios-7-9-1-release-notes |
| Comments on a project and private notes (marketing only) | Partial | Messages with the office, section chat links, and a note on each layer Send (Changes). Missing: comments attached to a piece. | https://newzik.com/en/web |
| Teachers see students' recordings (marketing only) | Have | The school build: playing-exam videos sent to an assignment and graded on one page (`src/director/assignments/GradeRow.tsx`). | https://newzik.com/en/education |
| Publisher inbox: rented music, contract end date, licence count, watermark | Partial | A hire part carries the publisher's permission and its end date and is refused after it (`partRights.ts`, `docs/reader-addon.md`). Missing: delivery from publishers, licence counts, a watermark. | https://support.newzik.com/en/support/solutions/articles/77000153614-how-to-retrieve-music-rented-from-publishers |
| Buy sheet music from partner publishers | Not applicable | A store built on Newzik's publisher deals. | https://support.newzik.com/en/support/solutions/articles/77000148726-buy-sheet-music-from-our-partner-music-publishers |

## 8. Audio, video and practice tools

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Media formats (MP3, AAC, MIDI, WAV, M4A, AIFF, FLAC, MOV, MP4, M4V) | Partial | MP3, M4A and WAV (`ReaderAudio.tsx`). Missing: MIDI, AIFF, FLAC and every video format. | https://support.newzik.com/en/support/solutions/articles/77000153302-accepted-media-file-formats |
| Audio and video attached to a piece; rename, delete, share | Partial | The music note at the foot of the reader, with play and repeat beside it from the start, opens a list for every piece, the orchestra's parts and scores included, to add several files, play, rename and delete, with Edit and a tick at the one that is loaded (`ReaderSounds.tsx`). Missing: video files, sharing a file (on purpose) | https://support.newzik.com/en/support/solutions/folders/77000104826 |
| YouTube videos with a piece | Have | "Find on YouTube" in the piece's recordings: a search, a window beside the music that two fingers make smaller or larger, and videos kept with the piece. One just found has the timeline, play and repeat at once. `ReaderYouTube.tsx`, `functions/src/youtubeSearch.ts` (#reader-youtube) | https://support.newzik.com/en/support/solutions/articles/77000153327-adding-a-youtube-video-to-a-piece |
| Record audio inside a piece | Partial | A red Record in the player bar from the start, on a score to study too, and at the top of the list of recordings (`RecorderCard.tsx`). A large count, a red clock and Stop at the foot, and the take on a dimmed page after. A take is in the list, to play, name, share and delete. It stays on the device that made it (`docs/reader-takes.md`). Two taps to begin: an iPad needs its microphone open first | https://support.newzik.com/en/support/solutions/articles/77000153342-recording-audio |
| Web recorder with count-in and metronome | Partial | A count of 3, 2, 1 before each take. "Metronome during playback" clicks along with a recording that plays (`ReaderTools.tsx`). No click under a take: the microphone would record it (`docs/reader-takes.md`) | https://support.newzik.com/en/support/solutions/articles/77000275101-the-score-view-on-newzik-web |
| Playback speed (25 to 200%) and pitch | Partial | A card behind the player bar (`PitchCard.tsx`). The older Recording box has half, three-quarter and full speed. | https://support.newzik.com/en/support/solutions/articles/77000153373-adjusting-playback-speed-and-pitch-of-audio-files |
| MIDI mixer | Missing | No MIDI playback. | https://support.newzik.com/en/support/solutions/articles/77000153388-midi-playback-mixer |
| Count-in before playback | Have | "Count in" in the metronome: 1 to 4 bars of its own beat before a recording plays, dots over the music and a click, a tap stops it. Off to start with (`beat` in `practice.ts`, `ReaderTools.tsx`). Not before a YouTube video: an iPad starts one only inside the tap | https://support.newzik.com/en/support/solutions/articles/77000600607-start-midi-and-media-playback-with-a-count-in |
| Metronome (5 to 360 BPM, tap tempo, five sounds, 1 to 16 beats, volume, sound or light, synced across devices) | Partial | 5 to 360 BPM, 1 to 16 beats, accent, tap tempo, a choice of sounds, volume, clicks inside the beat, and Audible, Visible or Both (a green frame round the screen), kept on the device and following the account, as the tuner's settings do (`practice.ts`, `ReaderTools.tsx`, `readerSetup.ts`). | https://support.newzik.com/en/support/solutions/articles/77000152009-using-the-metronome |
| Tuner | Have | Note, hertz and cents ruler; A from 300 to 600 Hz, transposition by key and instrument name, 2, 5 or 10 cents; listens only while its tab is open (`ReaderTools.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000151789-the-home-screen |
| Pitch pipe | Have | A wheel of twelve notes in octaves 2 to 6, four tones (`ReaderTools.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000151789-the-home-screen |
| Piano keyboard | Partial | In the "…" menu (`ReaderPiano.tsx`): a keyboard over the music with several fingers, sliding, sustain, octaves, key size, touch, the tuner's A and six sounds: the Grand Piano is a recording, kept on the device once the piano has opened with signal, and the other five are made in code. Its two cards grow out of their button, and each family has an icon. Opening it puts the bars away. Missing: recordings of the other five. | https://support.newzik.com/en/support/solutions/articles/77000569068-using-the-piano-keyboard |
| Note Identifier | Missing | Needs music recognition (LiveScore). | https://support.newzik.com/en/support/solutions/articles/77000595614-identify-notes-and-chords-on-your-score-with-the-note-identifier |
| Wood block, low and high | Have | Two metronome sounds, made in code rather than recorded (`SOUNDS` in `practice.ts`). | https://support.newzik.com/en/support/solutions/articles/77000152009-using-the-metronome |
| Loop chosen bars | Partial | A passage of a recording, a take or a video is marked by its start and end and goes round (`ReaderSounds.tsx`). By time, not by bars | https://support.newzik.com/en/support/solutions/articles/77000574498-newzik-ios-7-6-4-release-notes |
| Start and stop playback with Space or Return | Missing | Space turns pages in the reader; the recording has its own buttons. | https://support.newzik.com/en/support/solutions/articles/77000571108-newzik-ios-7-6-0-release-notes |
| Make a MIDI file from MusicXML | Missing | No MusicXML. | https://support.newzik.com/en/support/solutions/articles/77000153442-generating-a-midi-file-from-a-musicxml-file |

## 9. Page turns and navigation

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Tap zones: left third back, right third on, middle shows or hides the bars | Partial | Left and right thirds turn; a double tap in the middle zooms. Missing: a middle tap that hides the bars (they stay on screen). | https://support.newzik.com/en/support/solutions/articles/77000152001-page-screen-division |
| Swipe to turn; scroll down the page in landscape | Have | Swipe turns; a phone held sideways fits the page width and scrolls, then turns. | https://support.newzik.com/en/support/solutions/articles/77000152010-turning-pages-manually |
| Bluetooth pedals, arrow keys, Page Up and Down | Have | Any pedal that sends keys; one press is one page (`PEDAL_MS`). | https://support.newzik.com/en/support/solutions/articles/77000152012-turning-pages-with-a-bluetooth-foot-pedal |
| Half-page turns, with a split you can move per page | Have | Settings, Page turn, Half-page turn. Drag the dot on the line up or down for that page; "On every page" sets the whole part; at the very bottom that page turns whole. Kept with the part. | https://support.newzik.com/en/support/solutions/articles/77000152013-using-half-page-turns-for-difficult-turns |
| Turn with face gestures | Missing | Not built, decided out (`docs/reader-longtail.md`). | https://support.newzik.com/en/support/solutions/articles/77000572319-turning-pages-with-face-gestures |
| Turn by knocking on the stand | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000152032-page-turning-with-shock-detection |
| Slow Scroll | Have | Settings, Page turn, Slow scroll: a page taller than the screen goes down in a little over a second in place of a third (`SLOW_MS`, #reader-scroll-first). | https://support.newzik.com/en/support/solutions/articles/77000152014-slow-scroll |
| Scroll Mark after a turn | Have | On a page taller than the screen a turn scrolls first, and a red mark at the left edge shows where you were. Settings, Page turn, Red mark after scrolling switches the mark off. | https://support.newzik.com/en/support/solutions/articles/77000152029-scroll-mark |
| Scroll by line (MusicXML, Lyrics & Chords) | Missing | No reflowing pieces. | https://support.newzik.com/en/support/solutions/articles/77000152030-scrolling-by-line |
| Auto-scroll for Lyrics & Chords | Missing | No Lyrics & Chords pieces. | https://support.newzik.com/en/support/solutions/articles/77000586260-newzik-ios-7-9-0-release-notes |
| Page turns synced to a recording | Partial | In a recording's Speed and pitch card, Remember my page turns: play it and turn the pages, and next time they turn by themselves, at any speed. Lines on the timeline, each moved or deleted; a turn by hand always wins; in the player's own page order too (`follow.ts`, `useFollow.ts`). For a sound file and one's own take. Missing: for a YouTube video (built, and switched off until the privacy page says so). | https://support.newzik.com/en/support/solutions/articles/77000153425-synchronizing-page-turns-with-a-media-file |
| Follow the player through the microphone (marketing only) | Missing | None. | https://newzik.com/en/resources-sheet-music-app/best-sheet-music-app-ai-features |
| Jumps for repeats, D.S. and coda | Have | "…", Interactivity, Jump: From and To pages side by side, spots placed by a tap and dragged; a tap on a spot goes there, and each may have a label under its button (`PlaceMode.tsx`, `MusicSpots.tsx`), in concert mode too. | https://support.newzik.com/en/support/solutions/articles/77000153409-using-jumps-to-create-shortcuts-in-your-piece-for-repeat-signs-coda-signs-etc- |
| Bookmarks with name and colour, listed, edited | Have | A list with search, a filter by colour and Edit (take off, rename), a row swiped to Delete with an Undo, and a card with the name, page, colour and a picture of the page. One a page, 30 a part, kept with the person's marks on every device (`bookmarks.ts`). Left out: Newzik's 26 colours. | https://support.newzik.com/en/support/solutions/articles/77000153404-adding-and-managing-bookmarks |
| Go to a page | Have | Tap the page number, typed in the reader's own box (`ReaderAsk.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000152008-navigating-quickly-through-a-piece |
| Page thumbnails | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153582-showing-or-hiding-the-page-thumbnails |
| Smart Buttons on the page | Partial | "…", Interactivity, Smart buttons: start the metronome at a tempo, or change its tempo only; a label, moved by a drag (`SmartMode.tsx`). Missing: buttons for a recording. Not shown in concert mode. | https://support.newzik.com/en/support/solutions/articles/77000596852-using-smart-buttons-to-add-interactive-controls-directly-on-your-score |
| Page turns shared across devices (Band Mode, retired in 2021; a marketing page claims a lead device) | Have | Turn together: anyone may lead a part and others may follow, over the internet (`ReaderTurns.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000153578-synchronizing-page-turns-across-devices-with-band-mode |
| Web: side arrows, progress slider, keys, pedal | Partial | Side buttons, keys, pedal. Missing: a progress slider. | https://support.newzik.com/en/support/solutions/articles/77000506327-turning-pages-on-newzik-web |

## 10. Display

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Crop margins by hand, per page or for all, odd or even pages | Have | "…", Edition, Crop, or a tap of three fingers: the music moves in a still frame, for one page, all pages, the odd or the even ones, with Reset for a page or for all (`CropMode.tsx`, #reader-crop). Trim margins still cuts the white margins by itself. | https://support.newzik.com/en/support/solutions/articles/77000153403-cropping-and-rotating-pages |
| Straighten a page with a rotation slider | Have | Above the page in Crop: up to 45 degrees each way, finer near straight, with a grid while it is moved, or while two fingers size or move the page, and a tap on the number for straight (#reader-straighten). Marks are never rewritten: they turn with the page. | https://support.newzik.com/en/support/solutions/articles/77000153403-cropping-and-rotating-pages |
| Rearrange pages: reorder, rotate, duplicate, renumber, insert, delete | Partial | "…", Edition, Rearrange: move, turn, copy, add a blank page, take out, bring back, and Put back as posted (`RearrangeMode.tsx`, #reader-rearrange). It is the player's own view: the posted part and everybody else's stay as they are, and marks stay with their page. Save and Print hand over that order, cropped and straightened. Missing: renumber, and pages from another part. | https://support.newzik.com/en/support/solutions/articles/77000153407-reorder-rotate-your-pages-and-more-with-the-rearrange-feature |
| Extract pages into a new part or piece | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000537835-extract-pages-of-a-part-to-create-another-part |
| Two pages side by side; turn one page at a time | Have | Two pages (score view) on a screen wider than tall, turning two at a time, or one with Settings, Page turn, One page at a time (#reader-single). | https://support.newzik.com/en/support/solutions/articles/77000153405-landscape-mode-double-page |
| Sepia page | Missing | None. The reader has More contrast instead, which Newzik's pages do not list. | https://support.newzik.com/en/support/solutions/articles/77000153580-sepia-effect |
| Dark background (Lyrics & Chords only) | Missing | No Lyrics & Chords pieces, and no dark page in the reader. | https://support.newzik.com/en/support/solutions/articles/77000153503-using-a-dark-background-in-lyrics-chords |
| Performance Mode | Have | Concert mode: page turns, jumps and the Pencil only, locked until Unlock (`PartReader.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000152004-activating-performance-mode |
| Show or hide the iOS status bar | Not applicable | A web page cannot switch the iPhone or iPad status bar on and off. | https://support.newzik.com/en/support/solutions/articles/77000153584-showing-or-hiding-the-ios-status-bar |
| Bars hide by themselves | Have | About a second after a page is turned, four seconds after anything else; a tap in the middle brings them back (#reader-bars-auto). The strip and the foot slide away as marking opens and back after. | https://support.newzik.com/en/support/solutions/articles/77000542931-newzik-ios-7-2-3-release-notes |
| External screen: mirror, or a layout of its own | Missing | The device can mirror any page; the Hub has no layout for a second screen. | https://support.newzik.com/en/support/solutions/articles/77000467387-using-an-external-screen |
| Smoother text in PDFs | Have | pdf.js draws the page at the screen's resolution, and again when zoomed. | https://support.newzik.com/en/support/solutions/articles/77000592596-newzik-ios-7-11-0-release-notes |
| Zoom kept from page to page (marketing only) | Have | Zoom stays on a turn, and the zoom a part opens at is kept per part (`prefs.zoom`). | https://newzik.com/en/resources-sheet-music-app/sheet-music-app-conductors |
| Web: one or two pages, fit height or width, full screen | Partial | One or two pages, fit the page or fit the width (`prefs.wide`). Missing: a full-screen button in a browser tab (the Home Screen app already fills the screen). | https://support.newzik.com/en/support/solutions/articles/77000506328-adjusting-the-score-view-display-on-newzik-web |
| iPad windows (Stage Manager) | Have | A web page; the reader redraws for any window size (`ResizeObserver` in `PartReader.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000598019-newzik-ios-7-13-0-release-notes |

## 11. Ensemble and conductor

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Central admin of accounts and rights, library, distribution, replacing a score for everyone | Have | Personnel (players, invitations, contracts), posted parts in Repertoire, `memberPart` hands each player their parts, Replace part keeps each player's marks by page (`replacePart`). | https://newzik.com/ensemble |
| Number of Premium licences; onboarding support | Not applicable | Newzik's licensing and service. | https://newzik.com/ensemble |
| Conductor's markings shared through Public or Shared layers | Have | Orchestra layer (table 4). | https://support.newzik.com/en/support/solutions/articles/77000187258-using-layers-in-projects |
| Page turns led by the conductor | Partial | Turn together lets one device lead others on the same part. Missing: a conductor's score leading the players' parts. | https://support.newzik.com/en/support/solutions/articles/77000153578-synchronizing-page-turns-across-devices-with-band-mode |
| Two pages or a large screen for conductors | Have | Two pages (score view), and score books: every posted score of a concert in program order (`ScoreBooks.tsx`). | https://support.newzik.com/en/support/solutions/articles/77000433966-i-need-to-see-two-pages-at-once |
| Education offer: class projects, read-only option, licences, one invoice, custom price | Not applicable | Pricing and invoicing are Newzik business details. The reader's read-only state exists (`features.reader`). | https://newzik.com/en/education |

## 12. Import

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| PDF | Have | Add in My library (several at once, 25 MB each); the office posts parts in Repertoire. | https://support.newzik.com/en/support/solutions/articles/77000138464-accepted-formats |
| JPEG images | Partial | Scan turns photos into one PDF (`LibraryScan.tsx`). Missing: importing an image file as it is. | https://support.newzik.com/en/support/solutions/articles/77000138464-accepted-formats |
| MusicXML, XML, MXL | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000138464-accepted-formats |
| TXT, LYRICS, ChordPro | Missing | No Lyrics & Chords. | https://support.newzik.com/en/support/solutions/articles/77000601807-newzik-ios-7-14-2-release-notes |
| MIDI files | Missing | None. | https://newzik.com/en/app |
| Password-protected PDFs | Missing | The reader does not ask for a PDF's password. | https://support.newzik.com/en/support/solutions/articles/77000594752-newzik-ios-7-11-1-release-notes |
| Files, iCloud, Dropbox, Drive, Box, OneDrive, SMB; several files as parts of one piece | Partial | The browser's file picker reaches whatever the device's Files holds; several PDFs at once, each its own piece. Missing: direct cloud connections (not built), SMB, several files as parts of one piece. | https://support.newzik.com/en/support/solutions/articles/77000138480-connecting-file-sharing-services-files-dropbox-google-drive-etc- |
| "Open in" from the share sheet; drag and drop | Missing | The Hub is not a share target, and My library takes no dropped file. | https://support.newzik.com/en/support/solutions/articles/77000568676-newzik-ios-7-5-5-release-notes |
| Camera scanner: edge detection, automatic shutter, filters, rotate | Partial | Camera photos, up to 40 pages, into one PDF (`LibraryScan.tsx`). Missing: edge detection, straightening, automatic shutter, filters. | https://support.newzik.com/en/support/solutions/articles/77000138481-scanning-your-sheet-music |
| Public domain browser (IMSLP, CPDL) | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000539489-browsing-and-importing-public-domain-scores-imslp-cpdl- |
| Lyrics & Chords from Ultimate Guitar and e-chords | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000600573-newzik-ios-7-14-0-release-notes |
| Import from Newzik's dynamic links | Not applicable | A Newzik link format. The Hub's sends arrive in the recipient's library to accept. | https://support.newzik.com/en/support/solutions/articles/77000542931-newzik-ios-7-2-3-release-notes |
| A demo piece on first use | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000599052-newzik-ios-7-13-3-release-notes |

## 13. Export, print, backup

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Export to PDF: one file or a ZIP, with or without marks and crop, chosen parts, hidden layers left out | Partial | Save hands over what is open (a part, a concert's part book, a setlist) with the marks shown or as posted ("With marks"), hidden layers left out (`markedPdf.ts`). Missing: a ZIP of separate files, choosing parts for one export, the trim applied to the copy. | https://support.newzik.com/en/support/solutions/articles/77000153535-exporting-backing-up-my-library |
| Send by email | Have | Phones and tablets hand the file to the share sheet, Mail included (`partHandOver.ts`); My library sends a piece to a colleague. | https://support.newzik.com/en/support/solutions/articles/77000151870-sharing-exporting-and-or-printing-a-piece |
| Print, except protected publisher music | Have | Print, and Ctrl or Cmd+P; hire material has no Save or Print (`partRights.ts`); the office prints a batch of marked parts (`functions/src/sectionPrint.ts`). | https://support.newzik.com/en/support/solutions/articles/77000537506-i-cannot-print-my-sheet-music-why- |
| MusicXML and MIDI export | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000539552-newzik-ios-7-2-0-release-notes |
| Lyrics & Chords to PDF with marks | Missing | No Lyrics & Chords. | https://support.newzik.com/en/support/solutions/articles/77000596011-newzik-ios-7-12-1-release-notes |
| Web: the edited PDF (visible layers, crop, page order) or the source PDF | Partial | "With marks" gives the marked copy or the part as posted. Missing: the trim applied to the copy, and page order (no rearranging). | https://support.newzik.com/en/support/solutions/articles/77000506329-exporting-sheet-music-to-pdf-on-newzik-web |
| The cloud account is the backup | Have | My library, marks, setlists and bookmarks live in the Hub and open on any device the person signs in on. | https://support.newzik.com/en/support/solutions/articles/77000153535-exporting-backing-up-my-library |

## 14. LiveScore, music recognition, transposition

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| LiveScore: a PDF made playable, with cursor, accompaniment, mixer, loop | Missing | No music recognition; left out on purpose (`docs/reader-longtail.md`). | https://support.newzik.com/en/support/solutions/articles/77000495892-what-are-livescores- |
| Free pages, Premium limits, conversions at a time | Not applicable | Newzik plan limits. | https://support.newzik.com/en/support/solutions/articles/77000495893-frequently-asked-questions-livescores |
| Transpose a PDF or scan into a new part | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000552658-transposition-of-a-score-scan-or-pdf- |
| Recognition API for professionals | Not applicable | A Newzik product. | https://newzik.com/en/ai |

## 15. MusicXML pieces

The Hub has no MusicXML pieces; `docs/reader-longtail.md` leaves them out.

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Parts taken out of a full score automatically | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153443-automatic-extraction-of-parts |
| Music that reflows as you zoom | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153444-smart-zooming-in-musicxml |
| Transpose a MusicXML part | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153445-transposing-a-musicxml-part |
| Several parts shown at once | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153447-displaying-several-individual-parts-at-a-time |
| Score or chord-chart display | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153463-score-vs-chart-display |
| Repeats written out in playing order | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153464-linearizing-repeat-signs-with-score-contraction- |
| Cursor synced to a recording | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153465-synchronizing-musicxml-parts-with-a-media-file |

## 16. Lyrics & Chords

The Hub has no Lyrics & Chords pieces. Their auto-scroll, dark background,
import and export are rows in tables 9, 10, 12 and 13.

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Lyrics & Chords pieces: reflowing text, text size, font weight, made in the app or from a text file | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153481-what-are-lyrics-chords-pieces-in-newzik- |
| Transpose the chords, synced across devices | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000586298-newzik-ios-7-9-1-release-notes |
| Chord diagrams on a keyboard or fretboard | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153502-displaying-chords-on-a-keyboard-or-fretboard |
| Lyrics synced to a recording or YouTube | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000153518-synchronizing-lyrics-with-an-audio-or-video-file |
| Marks on Lyrics & Chords songs | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000590680-annotate-your-lyrics-chords-songs |

## 17. MIDI

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| MIDI commands sent when a score opens, or a score opened by a MIDI message | Missing | None. | https://support.newzik.com/en/support/solutions/articles/77000596870-using-midi-commands-to-automate-your-scores-with-midi |
| MIDI playback to outside instruments | Missing | No MIDI playback. | https://support.newzik.com/en/support/solutions/articles/77000599052-newzik-ios-7-13-3-release-notes |
| MIDI page-turn pedals | Missing | Pedals that send keys work (table 9); MIDI pedals do not. | https://support.newzik.com/en/support/solutions/articles/77000152012-turning-pages-with-a-bluetooth-foot-pedal |

## 18. Offline, platforms, accounts, plans

| Newzik feature | Status | Where in the Hub | Source |
|---|---|---|---|
| Reading works offline | Have | Parts and library pieces opened or fetched ahead stay on the device (IndexedDB `hub-member-parts`) and open with no signal; marks made offline are sent later; the reader reopens where it was (`rememberOpen`). | https://support.newzik.com/en/support/solutions/articles/77000537540-can-i-use-newzik-offline- |
| Platforms: iPhone, iPad, Vision Pro, a browser; no Android | Have | A web app in any current browser: iPhone, iPad, Android, Mac and Windows, and it can be added to the Home Screen. Not tested on Vision Pro. | https://support.newzik.com/en/support/solutions/articles/77000537500-is-newzik-available-for-android- |
| Accounts: email, Apple ID, Facebook | Partial | Players sign in with email and password by invitation; staff with Google. Missing: Apple and Facebook sign-in. | https://support.newzik.com/en/support/solutions/articles/77000137914-creating-a-newzik-account |
| Plans and prices | Not applicable | Newzik's plans. The reader is an add-on switched on per orchestra (`docs/reader-addon.md`). | https://newzik.com/en/pricing |
| English, French, German, Japanese | Missing | The player page and the reader are English only. | https://support.newzik.com/en/support/solutions/articles/77000152049-dragging-the-annotation-toolbar |

## Counts

Have 103, Partial 36, Missing 61, Not applicable 9 (209 rows). Updated with the marking tools of January 2027, jumps and smart buttons (#reader-jumps), the two-finger tap (#reader-taps), the pitch pipe (#reader-longtail) and the piano.

## Marking gaps

Every Partial or Missing row in tables 1 to 4.

- Toolbar closes by itself after 3, 6 or 10 seconds (Missing)
- Annotation settings (Missing)
- Apple Pencil with palm rejection (Partial)
- Smart Annotations (Missing)
- Private, Public and Shared layers (Partial)

## Other gaps

Every Partial or Missing row in tables 5 to 18.

- A piece holds several parts plus audio and video (Partial)
- Parts menu (Partial)
- Sort by name, composer, date added or favourites (Missing)
- Edit several pieces at once (Missing)
- Tags with colour and emoji, in bulk, filtered (Partial)
- Favourite pieces (Missing)
- Duplicate a piece (Missing)
- Search pieces, setlists, projects and folders (Partial)
- Search the piece list inside the reader (Missing)
- Pin setlists, projects and pieces (Missing)
- Folders (Missing)
- Recently Deleted bin (Missing)
- Tuner, pitch pipe and metronome on the home screen (Partial)
- Blank page templates (Missing)
- Sync dashboard with errors per piece (Partial)
- Drag-and-drop import, merged parts, versions (Partial)
- Add files to a setlist straight from drives, photos or templates (Partial)
- Copy pieces to another setlist, setlist to project, duplicate a setlist (Missing)
- Share, export or print a setlist (Partial)
- Offer "add to setlist" on every import (Missing)
- Previous and next piece, and a list of the setlist's pieces (Partial)
- Show the next piece's title after a turn (Missing)
- Send a piece or setlist by link (Partial)
- Marks and edits reach every member (Partial)
- Copy pieces from a project into your own library (Partial)
- Admin switches per project (Partial)
- Comments on a project and private notes (Partial)
- Publisher inbox (Partial)
- Media formats (Partial)
- Audio and video attached to a piece (Partial)
- Record audio inside a piece (Partial)
- Web recorder with count-in and metronome (Partial)
- Playback speed and pitch (Partial)
- MIDI mixer (Missing)
- Metronome (Partial)
- Piano keyboard (Partial)
- Note Identifier (Missing)
- Loop chosen bars (Partial)
- Start and stop playback with Space or Return (Missing)
- Make a MIDI file from MusicXML (Missing)
- Tap zones (Partial)
- Turn with face gestures (Missing)
- Turn by knocking on the stand (Missing)
- Scroll by line (Missing)
- Auto-scroll for Lyrics & Chords (Missing)
- Page turns synced to a recording (Missing)
- Follow the player through the microphone (Missing)
- Page thumbnails (Missing)
- Smart Buttons on the page (Partial)
- Web progress slider (Partial)
- Straighten a page with a rotation slider (Missing)
- Rearrange pages (Partial)
- Extract pages into a new part or piece (Missing)
- Sepia page (Missing)
- Dark background (Missing)
- External screen (Missing)
- Web full screen (Partial)
- Page turns led by the conductor (Partial)
- JPEG images (Partial)
- MusicXML import (Missing)
- TXT, LYRICS, ChordPro import (Missing)
- MIDI file import (Missing)
- Password-protected PDFs (Missing)
- Cloud services and several files as parts of one piece (Partial)
- "Open in" from the share sheet; drag and drop (Missing)
- Camera scanner (Partial)
- Public domain browser (Missing)
- Lyrics & Chords from Ultimate Guitar and e-chords (Missing)
- A demo piece on first use (Missing)
- Export to PDF (Partial)
- MusicXML and MIDI export (Missing)
- Lyrics & Chords to PDF with marks (Missing)
- Web: the edited PDF or the source PDF (Partial)
- LiveScore (Missing)
- Transpose a PDF or scan (Missing)
- Parts taken out of a full score automatically (Missing)
- Music that reflows as you zoom (Missing)
- Transpose a MusicXML part (Missing)
- Several parts shown at once (Missing)
- Score or chord-chart display (Missing)
- Repeats written out in playing order (Missing)
- Cursor synced to a recording (Missing)
- Lyrics & Chords pieces (Missing)
- Transpose the chords (Missing)
- Chord diagrams (Missing)
- Lyrics synced to a recording or YouTube (Missing)
- Marks on Lyrics & Chords songs (Missing)
- MIDI commands (Missing)
- MIDI playback to outside instruments (Missing)
- MIDI page-turn pedals (Missing)
- Accounts: Apple and Facebook sign-in (Partial)
- Languages beyond English (Missing)
