---
paths:
  - "src/director/member/PartReader.tsx"
  - "src/director/member/PageScrubber.tsx"
  - "src/director/member/readerMotion.css"
  - "scripts/reader-layout.browser-check.mjs"
---

# The reader's layout (#reader-layout, AISO)

Where the reader's bars, notes, cards and buttons are. The still page and the marking bar are in `aiso-reader-touch.md`.

- **Run `node scripts/reader-layout.browser-check.mjs`** after any change to a bar, a card or a note. At six sizes it
  compares the page's box and pixels, and counts every drawing, before and after each thing opens. Opening, shutting or
  hiding anything moves the page not at all and draws nothing. (With Auto-dismiss off the page makes room for a note, as
  #reader-still has it: no drawing even then.)
- **Notes give way, bars never do.** The top bar and the foot are `flex: none`; a note may shrink, and
  one that is cut (`data-more`) takes the finger and scrolls, its Got it in sight. A whole one lets every touch through. At the largest text on a 320 px phone the notes once pushed the whole foot away.
  Only one of the two first-time notes shows at a time: how to turn, then that the pen is there.
- **Help is in the "…" menu**, not in the foot: the foot has no room for it on a phone. It stays (the bars wait) until
  Got it, a turned page or a tap on the middle.
- **The tuner is in the foot at every width.** It costs a phone no row, since Help left.
- **One switch, one knob**: `.dir-part-reader-switch` is one set of rules with one `<i>`. Never a second set, never an
  `::after`: two sets once drew two knobs.
- **Every page number a person reads is the piece's own**: the page number, a new bookmark's name, a bookmark's row (with
  the piece under it in a book). The Setlist shows none, since every piece begins on its own page 1.
- **What goes hands its focus to the reader** (a bar that hides, the page strip, a note's Got it), or Tab no longer brings
  the bars back and Escape shuts the part.
- **The piano's door is the "…" menu** (#reader-piano): its row shuts the menu and any card, and leaves the bars alone.
  While marking it is away, or its keys lie over the tools; Done brings it back.
- **Concert mode keeps `ReaderSounds` mounted** (`concert`): silent, nothing shown, and a file being added goes on. When it
  ends, the list opens only if a file is still going up, went in or was refused meanwhile, and says which.
