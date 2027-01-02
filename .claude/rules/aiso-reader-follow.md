---
paths:
  - "src/director/member/follow.ts"
  - "src/director/member/follow.selfcheck.ts"
  - "src/director/member/useFollow.ts"
  - "src/director/member/TurnsCard.tsx"
  - "src/director/member/TurnLines.tsx"
  - "src/director/member/turnsCard.css"
  - "scripts/reader-follow*"
---

# Page turns that follow a recording (#reader-follow, AISO)

After Newzik's synchronization. It was once on a list of things left out; Grant asked for the missing Newzik features on
2027-01-01, and that is the newer word. The player plays a recording, turns the pages as they listen, and the reader
remembers. Next time the pages turn by themselves.

- **Kept with the part's own settings**: `prefs.fol`, a LIST of `{ r, of, l: [{ s, p, c }] }`, never a map (settings are saved by
  merge). `r` is the recording's key in the reader's list (`soundRows.ts`), `s` the recording's own seconds, so it is right at
  every speed, `p` the page of the posted file, as marks are, and `c` which copy of it (below). Nobody else sees it: no new rule and no new privacy words.
  (`prefs` may hold 20 settings by the rules, and has 18.) Read it through `readFollowed` always. 300 lines an entry, 30 entries a part (each
  recording on each copy is one), an old copy's going first and then the one saved longest ago, so the stored list has an end (under 300 KB, and a document may hold 1 MiB).
- **The player's own order of the pages (#reader-rearrange)**: a line names the posted page, so a page that is moved needs
  nothing. A page shown twice has its copies counted (`c`, none for the first: `nthCopy`, `copyAt`); with fewer copies now, the
  last one. A page taken out turns NOTHING, never the page next to it. A blank page makes no line and ends nothing.
- **Turns hold only on the copy of the part they were made on** (`of`, its sha256), as the order of the pages does. On a copy
  the office posts later they turn nothing, a note says so as the recording is loaded, and the card offers them (`useOther`)
  or to remember them again. They are never dropped, nor used unasked: page 5 may be other music there. Each copy has an entry of
  its own (`entryOf`), so remembering on the new one puts out nothing of the old; deleting all
  of a recording's turns deletes every copy's, or the old ones would be offered for ever. Undo brings back that
  recording and what had to make room (`undone`), never an older list whole: another device may have saved others since. The note gives way to any other.
- **A take's turns are kept with the take, on this device** (`turns` on its row, `takeStore.ts`), never in `prefs`: a take's key
  holds the moment it was made, and the privacy page says a take stays on the device.
- **A video's turns are switched off** (`VIDEO_TURNS` in `ReaderSounds.tsx`), and work: the privacy page says the Hub keeps
  "only" which video it is and its name. Switch it on in the same change as those words, which Grant approves first. Its key
  is `y:` and the video, for a video found by search has no row yet.
- **Nothing turns under a hand**: while they write, crop, place or arrange, in concert mode, or with a finger on the page
  (`turnWith` in `PartReader.tsx` says no) the turn waits and comes when they are done, unless they turned by hand meanwhile.
  With two pages up, a line for either turns nothing.
- **A turn by hand or pedal wins.** A page is turned only where a line is crossed (`pageFor`), never because the page is not
  the one the lines say. Do not "correct" the page at each word of the player: that undoes the player's own turn.
- **Nothing turns while the recording stands.** One that ends goes back to its start, and the page stays on the last one.
- **Remembering again replaces only the stretch that was played** (`Run`): from where it began to where the sound has come.
  It is saved at every turn, so a closed app loses nothing. It ends by itself when the recording ends or jumps back, and when
  another part comes on the page. A passage that begins again ends it too, or a second time through would put out the first.
- **The player is heard in full** (`hear`, four times a second), not through the view the screen keeps, which changes once a
  second. Nothing of it is state of the reader: a draw four times a second slows the pen (#reader-still).
- **The turns hear of a move BEFORE the player does** (`PlayerBar`, `back()` in `ReaderSounds.tsx`): a player says its new place
  at once, and the stretch between would be taken for played and its lines deleted. A jump ON nobody told of (the lock screen)
  is a move too (`SKIP_S`); one BACK ends the remembering, for it looks like a repeat. So does a place outside a repeating passage.
- **Remember comes a moment after Play**, so begun in the first ten seconds of the music the first line is where it begins (`EARLY`), or a repeat
  leaves the last page up. While it remembers the bars stay, with the button that ends it.
- **After a move of the timeline the player may still say the old place** for a moment (`SETTLE_MS`): it is not listened to.
- **Never saved over a list that has not been read** (`known`): with no signal an unread list looks empty.
- **The lines lie over the slider and take no touch** unless the card is open; then the top half has their knobs, and what is
  dragged has `touch-action: none` of its own. Knobs and label stand out of the foot, so with the card open the foot
  lies over the page strip, and the lines' box over the card (`z-index` in `turnsCard.css`): without it a finger on a knob moved the strip.
  The foot is not raised where there is no strip (it would hide the metronome's row), and stays under a count before a recording. The card has the same moves as buttons, for a keyboard and a screen reader.
- **Two devices**: the last save of the list wins, as with bookmarks (a known gap).

Run `node scripts/reader-follow.browser-check.mjs` after a change (seconds, by hand). No screenshot in the middle of a drag
there: Chrome halves the finger's place. Pinned in `follow.selfcheck.ts`.
