# How Newzik's reader is laid out, and what the Hub's reader takes from it

Grant, 2026-12-19: "the entire reader view is stark, hard to read, unintuitive,
and no color to help differentiate what is going on ... look at every page, and
more closely match it so all people will be able to use it out of the box."

`docs/reader-newzik-parity.md` compares the two readers feature by feature. This
file is about something else: where each control lives, how a person knows what
mode they are in, and why Newzik reads as obvious the first time. It was written
on 2026-12-19 from Newzik's web app (signed in to Grant's account and only
looked at: nothing was typed, changed or saved), its help centre articles and
their screenshots, its iOS release notes, and its App Store pictures. Everything
below is in our own words. No Newzik picture, icon or text is copied into the Hub.

## 1. The library

- **What it shows.** A list of pieces, newest first, each with its title,
  composer and a small picture of its first page. A search box at the top.
- **Where things are.** A sidebar on the left (on a phone, a menu) with Home,
  My library (Pieces, Setlists), Shared library (Projects), Inbox and Settings.
- **How a person knows where they are.** The sidebar row they are on is filled
  in the accent colour. The page title repeats it.
- **How they open a piece.** Tap the row. There is nothing else to learn.

## 2. Reading a piece

- **What it shows.** The page, as large as the screen allows, on a plain
  background. Nothing sits on the music.
- **The top bar.** Three places, always in the same order:
  - left: the way out. On the iPad an X; on the web a back arrow with the name
    of where you came from ("Pieces", or the setlist's name);
  - middle: the piece and part, as one pill with a small down-arrow. Tap it and
    the piece's other parts drop down, the open one ticked;
  - right: a few icons. A pencil (write on the music), a bookmark, and "..."
    (share, download, add to a setlist). On the web a display icon too, with
    single or double page, full width, full height and page-turn controls,
    each ticked in the accent colour when on.
- **The page number.** A small pill in the top right corner of the page, "1 / 2".
  Tap it to type a page.
- **Turning pages.** The screen is three bands: tap the left band to go back,
  the right band to go forward, and the middle to hide or show the bars. Arrow
  keys and pedals turn too. A strip of page pictures at the bottom jumps anywhere.
- **Why it reads as obvious.** One row of controls, the way out on the left,
  the name in the middle, the tools on the right. The page is never covered.
  Every icon has a tooltip on the web.

## 3. Bookmarks

- A bookmark icon in the top bar opens a small window: a "+" to add one (a name
  and a colour), and the list of bookmarks, each a tap away from its page.
- Bookmarks that start a piece in a setlist work as a table of contents.

## 4. Writing on the music (annotation mode)

- **How it starts.** Tap the pencil in the top bar. An Apple Pencil writes
  straight away, with no button; the first time, a short message says the
  Pencil writes and a finger now turns pages.
- **How a person knows they are in it.** Everything about the bar changes at
  once. On the web the whole top bar becomes a different bar: the layer being
  written on (its name) on the left, page arrows and Undo and Redo in the
  middle, and a large filled "Done" button on the right. On the iPad a
  floating tool card appears, in its own colour, with a grab handle.
- **What the tool card holds.** On the iPad, two rows:
  - first row: page arrows, the layer's name in the accent colour with a
    "Shared" chip when others see it, and an X to close the card;
  - second row: a red bin (clear the page), Undo, Redo, the saved pens as
    coloured dots, then the tools (lines and shapes, symbols, text, eraser,
    select, camera).
- **Which tool is in hand.** The chosen tool is underlined in a strong accent
  colour; on the web its tab is filled. You never have to guess.
- **Options for a tool.** Tap the tool again: a small window opens right under
  it with the colour, the size slider (with "1 pt" written beside it) and the
  opacity slider (with "100 %"). Close it and keep writing.
- **Layers.** Tap the layer's name: a window lists your layers, the one in use
  filled in the accent colour, each with an eye to hide it.
- **How it ends.** Tap Done (the web) or the X (the iPad card). The bar comes
  back as it was.

## 5. Setlists

- A setlist is a numbered list of pieces. Opening one opens its first piece,
  and the top bar's back arrow then says the setlist's name, so a player always
  knows they are inside it. The next piece follows the last page of this one.

## 6. Concert (performance) mode

- Chosen once, from the display settings. Everything but page turns is locked;
  bars stay hidden.

## Why Newzik reads as obvious

1. **One place for each thing.** The way out is always top left. The name is
   always in the middle. Writing is always the pencil, top right.
2. **The mode is the colour of the bar.** Reading is plain. Writing changes the
   whole bar and puts a large "Done" where the eye goes.
3. **What is chosen is filled.** The tool in hand, the layer in use, the
   setting that is on: each is filled or underlined in one accent colour.
4. **Options open next to the thing that owns them,** and say their values in
   words ("3 pt", "100 %").
5. **The page is never covered** while reading.

## Side by side: where the Hub's reader differs, and what changes

| | Newzik | Hub before | Hub after this change |
|---|---|---|---|
| Colour of the reader | Plain while reading; the bar changes while writing | Everything the same pale grey, in every mode | The top bar is plain paper while reading and turns the marking colour while writing, in light and dark: the palette's plum for your own copy (navy at AISO since Grant's navy and gold, 19 Dec; gold in dark), green for the Orchestra layer, violet for the Section layer. The tools strip is tinted the same colour and the page wears a frame in it |
| How you know you are writing | The bar becomes a writing bar with a big Done | Only the bottom strip changed | The bar says "Marking" with whose copy, and Done is large and filled; Mark itself is the one filled button while reading |
| The way out | X or back arrow, top left | An X with no word | An X with the word "Close" |
| The title | Piece and part in the middle | The book's name only; in a concert book nothing said which piece was on the page | Two lines: the book (or piece), then the piece and part on the page, with "2 of 5" in a book |
| The page number | A pill, top right, tap to type a page | Plain numbers in the foot | A filled pill in the foot, "3 / 12", tap to type a page |
| What is chosen | Filled or underlined in one accent colour | A thin grey ring | Filled navy with cream words (cream with navy words in dark): the open panel's button, the tool in hand, a setting that is on, the bookmark you are on |
| Something running | The control is lit | A small dot | The button turns gold while the metronome, automatic turns or turning together run |
| Panels | A window next to the control, with a title | A grey box | The same box, its headings in the accent |
| Word sizes | Readable | 11px words under icons | 13px on a tablet, title 18px |
| Bookmarks | A top-bar icon | In the foot | Stays in the foot this time: two other changes to the bookmarks panel land first, and the foot is a thumb's reach on a phone |
| Page pictures strip | At the bottom | Not built | Not in this change; a follow-up if players ask for it |
| Tap the middle to hide the bars | Yes | The middle does nothing | Not in this change: concert mode already clears the screen, and the bars are small |

Every promise in CLAUDE.md about the reader stays as it was: the part never
opens as a link, the screen lock, kept copies offline, the zoom and side-tap
rules, a Pencil always writes, TACET pages refuse marks, Send and Clear ask
first, hire material has no Save or Print, every control works from a keyboard
and a screen reader, and one Escape closes one thing.

## The colours

All from AISO's `hub2` palette (config/orgs/aiso.json), set once on the reader
as `--rd-*` custom properties in `src/director/member/member.css`, and measured
in both themes by `src/director/member/playerPage.selfcheck.ts`: every pair a
rule there writes as `background: var(--rd-a); color: var(--rd-b)` must read at
4.5:1 or better.

| Name | Light | Dark | Used for |
|---|---|---|---|
| `--rd-paper` / `--rd-ink` | cream, navy | deep navy, cream | the bars and panels while reading |
| `--rd-mark` / `--rd-mark-ink` | plum (navy at AISO), cream | gold, navy | marking: the top bar, Mark, the tool in hand, the frame |
| `--rd-on` / `--rd-on-ink` | navy, cream | cream, deep navy | what is chosen or open |
| `--rd-run` / `--rd-run-ink` | gold, navy | gold, navy | something running |
| `--rd-accent` | plum text (navy at AISO) | plum text (gold at AISO) | headings in panels, the piece line in the title |
| layer green and violet | `#15803d`, `#7e22ce` | the same | the shared layers, the colours their marks are drawn in |
