---
paths:
  - "src/director/member/PlaceMode.tsx"
  - "src/director/member/placeMode.css"
  - "src/director/member/SmartMode.tsx"
  - "src/director/member/MusicSpots.tsx"
  - "src/director/member/musicSpots.css"
  - "src/director/member/spots.ts"
  - "src/director/member/spots.selfcheck.ts"
  - "scripts/reader-jumps*"
---

# Spots on the music: jumps and smart buttons (#reader-jumps, AISO)

Grant, 2026-12-31: "the jump feature needs a whole interactive screen and everything with buttons to be able to drag
around."

- **One list, two kinds.** `PartPrefs.btn` (`spots.ts`) holds jumps and smart buttons together, per person
  per part. It is a list and never a map: prefs are saved by merge, and a map keeps its old keys. A screen that changes one
  kind hands the other back untouched (`swapSpots`). `readSpots` drops what it cannot read, one spot at a time.
- **A place is the part file's own page and the page's own points**, as marks are, so trimming, zoom, half turns, two
  pages at once and a concert book move nothing. Never a reader page, never a fraction of the screen.
- **Nothing is kept until the tick.** X and Escape drop everything since the screen opened, Delete all included. The tick
  refuses half a jump and says which spot is missing. The red x takes off the whole jump: half of one does nothing.
- **A finished jump moves by a drag alone.** A tap on empty music fills an empty side, or begins another jump: a stray tap
  once moved a finished spot with nothing to bring it back.
- **A spot on the music is a real button on its place in the page** (`MusicSpots.tsx`, `spotAt`). Its touch goes to the
  stage like any other, which remembers the spot (`spot` on the gesture, `ink.over` for the Pencil) and clicks it for a
  still tap: so a pinch, a swipe, a two-finger tap or a Pencil's line may begin on one. Kept from the stage, a pinch with
  one finger on a spot turned the page. The page takes the Pencil's touch on a spot
  as on the music (`touchstart`, #reader-fast-pen): no click of the browser's is needed there. Only a lift that was heard
  presses one. A tap beside it turns the page. No spot is printed or saved into a copy.
- **In the reader** `MusicSpots` is told what is on screen as each page is painted (`toSpots`), so a turn does not draw the
  reader again. A tap goes to the page and shows the landing (1.8 s, then a 0.9 s fade), brought to the middle once; any
  other turn, marking and going into concert mode take it away. Jump is offered only once the part's settings have come (`prefs.has`),
  and opens only once its list is in hand (`whenKnown` with `btn`, in `place`, the one door to both screens): with no signal an unread
  list looks empty, and one saved over it drops what it holds. Focus goes back to the reader, or a pedal's Space presses the spot again. No spot
  while marking (it would take the pen), nor in the standalone reader. A page arrow moves up from a spot it would cover.
- **Concert mode shows the jumps, and they press there as ever** (Grant, 2026-12-31: "The jump buttons should absolutely show
  in performance mode. That's part of the whole reason to have them."). The smart buttons stay out: the metronome is off
  there. Nothing is said there: a jump to a page this copy lacks does nothing.
- **The saved list is made at the tick**: the kind this screen holds as it was when the screen opened, with what was done there, and
  the other kind from the settings as they are then. So a jump another device saved while the screen was open is lost (a known gap). A refused save is said (`failed` in
  `writePrefs`): they placed it by hand.
- **Nothing on the screen may move the pictures while a finger is down.** The row of jumps and the line of words have
  their room from the start. A row that came with the first spot once moved the music under the finger.
- **A tap does nothing until the page it is meant for is drawn**, or the spot lands on music nobody saw.
  One that did not draw has Try again on it: a part of one page has no slider to move.
- **Whatever is dragged has `touch-action: none` of its own**, or an iPad takes the finger away part of the way. Never on
  `.dir-part-reader`. Try a drag by touch in the iPad Simulator: Chrome does not show this fault.
- **A smart button** (`SmartMode.tsx`, one page, the Jump screen's own `Picture` and slider) starts the metronome at its
  tempo, or only changes the tempo and never starts or stops it. Pressed again at the tempo it runs at, the first kind
  stops it; at another tempo it starts afresh from beat one. Its card is a layer of its own
  (`useModalA11y`), so Escape shuts the card and never the screen with all that is unsaved. It stays off the button it is
  for (in the other half of the screen, or at the right when the screen is wider than tall) and outside
  `.place-room`, whose container would trap a fixed box. A tap beside an open card only shuts it.
- **A jump may have a label** (Grant, 2026-12-31: "the jump buttons should have the possibility for labels. The label
  couldn't be too wide or any wider than the button itself, so it would have to automatically use a carriage return"). `n`
  on the jump, left out when there is none; 24 letters, three lines (`jumpLabel`). `fitLabel` lays it out: two lines if
  they can be read, else three, else smaller, and only then a word is broken, with a hyphen (a script with no spaces
  breaks anywhere, with none). Never cut, never a fourth line, never wider than the button. Its size is a share of the
  button (`cqw`), so no zoom breaks it another way: never give it a size in pixels. The letters are measured in the font
  `.spot-name` names; change the two together. A phone's button with a label is 36 px at least. Low on the page it stands
  over its button. Each label is a button of its own (`data-tag`), drawn before every spot, so a tap or a drag on it is
  its jump's and it never lies over another spot: inside its spot it did, and the wrong jump went. Both spots show it on
  the Jump screen, and so does the landing.
- **The label is typed in the row of jumps, at the top**: clear of an iPad's keyboard, and there from the start, so
  nothing moves: the box grows (#grow-boxes) over the page. It is the chosen jump's. The box keeps just what is typed, and is tidied when they leave it: tidied at
  each letter, it moved the caret and ended a Chinese word half made. With it open, a tap on the music only ends the
  typing, and Escape leaves the label and not the screen. An app from before labels reads the list as ever, and drops
  every label on the part when it saves one.
- After a change here run `node scripts/reader-jumps.browser-check.mjs` (about three minutes, by hand; `--only screen`,
  `labels`, `named`, `smart`, `reader` or `gestures` for a part of it).
