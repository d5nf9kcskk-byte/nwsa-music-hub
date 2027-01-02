---
paths:
  - "src/director/member/PartReader.tsx"
  - "src/director/member/PageScrubber.tsx"
  - "src/director/member/readerMotion.css"
  - "src/director/member/barsLeave.ts"
  - "src/director/member/ReaderAsk.tsx"
  - "src/director/member/readerAsk.css"
  - "scripts/reader-layout.browser-check.mjs"
---

# The reader's layout (#reader-layout, AISO)

Where the reader's bars, notes, cards and buttons are. The still page and the marking bar are in `aiso-reader-touch.md`.

- **Run `node scripts/reader-layout.browser-check.mjs`** after any change to a bar, a card or a note. At six sizes it
  compares the page's box and pixels, and counts every drawing, before and after each thing opens. Opening, shutting or
  hiding anything moves the page not at all and draws nothing. (With Auto-dismiss off the page makes room for a note, as
  #reader-still has it: no drawing even then.) "You are recording" lies over the page
  (`.dir-part-reader-over`, no height), in every layout, so a take never moves it.
- **The bars slide** (#reader-bars-slide): the top bar up, the strip and the foot down together, 200 ms, in
  `readerMotion.css` alone. CSS does all of it: `data-bars` "off" ends in `display: none` (so nothing hidden is pressed or
  reached, and no `inert` is needed), "on" is set only once they have been away, so nothing slides as the reader opens.
  The strip stays mounted. `barsStay` (what the page makes room for) is marking, concert mode and Auto-dismiss off: never
  a card, or the page moves as one opens. `quiet` is what keeps the bars from hiding: name a new thing that opens there.
  They do hide during a recording (its card keeps Stop on screen), so the bars never cover music for a whole take.
  Anything that takes a bar's place needs its own `key`: a box reused for the other changes `display` half way.
- **Mark sends the strip and the foot down too** (`barsLeave.ts`). React has taken them off by then, so the same two boxes are
  put back for 200 ms in `.dir-part-reader-leaving`: `inert`, no touch, gone after, and not made at all for reduced motion. The
  Pencil's next line goes through it. Never keep them mounted while marking instead: there is no foot then (#reader-toolbar).
- **How long the bars stay** (#reader-bars-auto): `BARS_IDLE_MS` (4 s) after a touch or a key, `BARS_TURNED_MS` (1 s) after a page or a
  half turned by hand on the page itself (an arrow, a side tap, a swipe, a pedal), as Newzik's. `turn` says so (`byHand`) and the next touch
  or key ends it; a lift does not. A page reached any other way (the strip, a card, a jump, another player's turn) keeps the four: a hand,
  or VoiceOver, may not be done there. A new way to turn on the page goes through `turn`; a new way to go to a page calls `turnTo`.
- **Notes give way, bars never do.** The top bar and the foot are `flex: none`; a note may shrink, and
  one that is cut (`data-more`) takes the finger and scrolls, its Got it in sight. A whole one lets every touch through. At the largest text on a 320 px phone the notes once pushed the whole foot away.
  Only one of the two first-time notes shows at a time: how to turn, then that the pen is there.
- **Help is in the "…" menu**, not in the foot: the foot has no room for it on a phone. It stays (the bars wait) until
  Got it, a turned page or a tap on the middle.
- **The page number and the tools float over the page** (#reader-pills): `.dir-part-reader-float`, one holder under the top bar
  and one over the strip, each `height: 0`, so nothing is measured and the page keeps its room. Their one exception is `data-stay`
  (Auto-dismiss off) over 500px of height: there the tools take a row, or they lie on the last stave for good. The holders
  take no touch, only the pills do. With the score over the part (upright screen) the number is at the lower left, since under
  the top bar is the score. A cut note, or any note at 500px of height or less, hides both. They are the reader's own children,
  so they fade with the bars; name them wherever the bars are named. The tuner and the metronome's cards stand on the tools'
  pill (`--rd-strip-h`), on a phone the recorder and the list of recordings too (the click must stay in reach during a take), and at 500px of height or less on the foot, over it, with no tip. The number a turn shows with the bars
  away is `.dir-part-reader-flash`: a new element each turn (`key`), moved by `readerMotion.css` alone, no timer, no touch.
- **The title opens where else they can go** (#reader-title): a grey button (`.dir-part-reader-now`) once there is another part
  or piece, plain words otherwise. "Parts of this piece" is this person's own parts and no other (`parts`: the rows of My parts
  for that concert, or the office's shelf), then the program (`setlist` or `pieces`). A row says `STOP_FIRST` while recording.
  The lit row opens nothing. **A part may have to be fetched, and it never comes in over what they began meanwhile**: `open`
  (`SetlistRow`) is given `still`, asks it just before the new part goes up, and drops the part on a no. A take, its open card, marking,
  cropping, concert mode, another choice, a tap on the lit row and closing all say no (`busy`: as each begins, not as it ends). It answers with what went wrong and the reader says it, since the page that
  used to is covered. `STOP_FIRST`, and what is said of a player's own layer (`liesOver`), lies over the page (`.dir-part-reader-over`, no height), so taps go
  through it, and the next turn, half turn, pedal scroll or touch puts it away (`stopFirstOff`): a touch only if it BEGAN with the note
  up (`offAtLift`), or the tap or the two fingers that raise it on the last page take it away too. A new way to open a part from inside the reader takes `still` too
  (Repertoire's does not yet: it shuts the reader first).
- **The icons at the top right are plain lines** with no box; the ink is their edge. Mark is the one filled button (Grant's
  colours, #reader-colors). They are not `dir-tool-btn`: AISO's office look would box them and draw them in gold.
- **The way out of a book is its whole name** (#button-fit; Grant, 2026-12-31): `.dir-part-reader-close[data-book]` wraps,
  never cuts. Two lines fit the bar as it is, and the page does not move for more. Under 480px it is the arrow alone.
- **A panel grows out of its own button** (#reader-cards): 200 ms, `scale` and opacity, in `readerMotion.css`. `aimAt` measures
  the button as the panel opens, and again when the reader's size changes: `--rd-sheet-aim` for a panel, `--rd-tool-aim` for the tuner, metronome and recorder (two
  names, since a take's card stays up while a panel opens), `--rd-sheet-top` for how tall it may be. `scale`, never `transform`:
  the marking tools' panels are placed by `transform`. Its point is on the holder, since the panel scrolls and would cut it off.
  Shutting, each goes back into it (`shrinkBack.ts` puts back what React took away for 180 ms, as `data-open="off"` and
  inert): the cards under the bars and the Setlist by their holder, set back after what it stood behind (the holder is placed
  by what is before it), with `data-closing` so that nothing reads it as open; the marking bar's trays, Color and Shapes by
  themselves (#reader-bar-points), so look for a panel there with `:not([data-open="off"])`. Those stand by
  their button (`--back`, a clamp of the panel's own width) and the kit draws their point. A group in the "…" menu is a `Sub`, one box inside a grid row that opens over 300 ms.
  A card put back keeps its own aim (`openSheet` writes it on the holder before the next one is measured), keeps an open
  group open, and is not shown at all once marking has begun (the top bar it hung from is gone).
- **The tuner is there at every width.**
- **The reader asks in its own box** (#reader-ask, `ReaderAsk.tsx`), never `window.prompt` or `window.confirm`: go to page, the
  note on Send, the clear questions, removing a recording. A native modal: no key or touch in it reaches the reader, so a
  pedal turns nothing behind it; the second tap of a double tap (500 ms, from the
  box or its words) answers nothing; on a phone held sideways the optional note raises no keyboard (Cancel has the keys),
  and a keyboard under a box leaves the page as it is (measured by the reader's width); a box that asks for typing is shown
  with `flushSync` in the tap that asked, or an iPhone raises no keyboard. A question belongs to the page or part it was asked
  of and goes when that does (an automatic turn, another player's). A Send or a Clear answers for the words and the layer
  asked of: anything changed since, and it is asked again. Nothing on a timer runs under a question (`idleMs`). No
  `defaultValue` on the page number, or iOS types after it. The box sits in `--vv-top`/`--vv-h` (an iPhone keyboard); an
  Android one shrinks the page, which is not measured again while a question takes typing and the room is only shorter
  (a turn still fits). Over a sideways iPhone keyboard the field and its two buttons stand in one row (`readerAsk.css`).
  `reader-layout.browser-check.mjs --only ask`.
- **One switch, one knob**: `.dir-part-reader-switch` is one set of rules with one `<i>`. Never a second set, never an
  `::after`: two sets once drew two knobs.
- **Every page number a person reads is the piece's own**: the page number, a bookmark's card, a bookmark's row (with
  the piece under it in a book), the page strip and its large picture. The Setlist shows none, since every piece begins on its own page 1.
- **What goes hands its focus to the reader** (a bar that hides, the page strip, a note's Got it), or Tab no longer brings
  the bars back and Escape shuts the part.
- **The piano's door is the "…" menu** (#reader-piano): its row shuts the menu and any card, and clears the bars off the music at
  once, as Newzik does (unless Auto-dismiss is off).
  While marking it is away, or its keys lie over the tools; Done brings it back.
- **Concert mode keeps `ReaderSounds` mounted** (`concert`): silent, nothing shown, and a file being added goes on. When it
  ends, the list opens only if a file is still going up, went in or was refused meanwhile, and says which.
- **A phone on its side has its camera at one end** (#reader-notch): the bars, the notes, the strip and the page arrows keep
  clear of it (`--rd-l`, `--rd-r`: the safe area, never `env()` again); so do the cards, marking's layer bar and Crop. The page
  runs under it. It is a transparent BORDER on the bars, in one rule,
  since each bar sets its own padding: a new bar joins that rule. What is placed inside a bar by the reader's own x (the foot's
  panels, the strip's large picture) takes the inset off again. Beside a score the part begins mid-screen: its back arrow has none.
  On a phone the page number waits while the first-time note is up,
  or it lies on the page arrow. `notch` in the browser check sets the insets itself.
- **The Setlist has a search box** (title, part or composer, accents or not; a piece keeps its program number; only the
  rows scroll, and on a phone held sideways Previous and Next give the keyboard their room). The panel hangs at the foot, so
  with an iPhone keyboard up it stands `fixed` inside `--vv-top`/`--vv-h` (member.css).
