---
paths:
  - "src/director/member/ReaderTools.tsx"
  - "src/director/member/HomeTools.tsx"
  - "src/director/member/useAwake.ts"
  - "src/director/member/practice*.ts"
  - "src/director/member/readerTools.css"
  - "src/director/member/tunerKeys*.ts"
---

# The reader's metronome and tuner (#reader-practice)

AISO only. What they do: `docs/reader-longtail.md`. These are the rules that
must not regress.

- **One lazy chunk.** All of it stays in `ReaderTools.tsx`, with `practice.ts`
  as its pure code (imports nothing, runs nothing at import, so another lazy
  file may use `keptA4` or `beat`).
- **One saved A** (`A4_KEY`, read with `keptA4()`). Anything new in the reader
  that sounds or names a note reads it; do not add a second.
- **The beat frame** is one element BESIDE the tools' hidden box, so it shows
  with the card shut. It is switched by the `data-on` attribute, with no
  transition: `ReaderTools` may not call `.animate(`. It is not rendered in
  concert mode, is `display: none` in print and on the reader's closing copy
  (`.hub2-ghost`), takes no tap, and every path that stops the click also
  darkens it.
- **A cue is acted on once** (`spent`). The reader keeps its last one and the
  metronome mounts afresh after concert mode, which once started the click
  again by itself.
- **The count before a recording is the metronome's** (#reader-count-in), never a second clock. `beat.now` in `practice.ts`
  is the one door between the two lazy files: `ReaderSounds` asks, `Metronome` answers, and with no metronome mounted the
  recording plays at once. `warm()` goes in the tap, before the sound is fetched, or an iPhone keeps the clicks silent.
  Every way a count ends calls `then` or `off` once, and a stopped audio clock plays the recording after a second.
  A call (`interrupted`) calls it off instead, and out of sight there is none.
  Its sheet lies over the reader and under a video's window, and takes no focus: a pedal still turns. The reader is not
  told of a count (`quiet`). None during a take, and none before a video.
- **Metronome during playback follows the sound, not the button** (#reader-metro-along): `beat.now.music()` is told from the
  player's own answers (`tell` in `ReaderSounds`), so headphones, a call, the end and a video's own buttons stop it too. What
  the music started it ends (`mine`); what was started by hand it leaves. After a count it is never started again (`flows`).
  A pause rests the audio clock and keeps it (`rest`): one made outside a tap is silent on an iPad, and one that stays silent
  turns the switch off. A video asked to play and not heard yet says `waits`; its Repeat never tells of a stop.
- **Pedals keep turning after a finger used the card.** A pointer press gives
  focus back to the card, never leaves it on a button, slider or radio (Space
  and arrows would press it). A select keeps it until chosen, and a pedal's
  key pressed on one a finger opened is sent on as the card's (`PEDAL_KEYS`),
  since the reader leaves a list its own keys. A box to type in keeps them.
  The note wheel keeps its arrow keys to itself.
- **A control about to go hands the card the keys first** (`toCard`): with
  them on the page, Escape shuts the part.
- **The click count is `practice.ts`'s** (`takeClick`, `retime`): a change
  that is not of tempo moves no click, and new clicks a beat wait for the next
  beat. Recomputing `next` from "now" on every change doubled clicks.
- **A tap outside the metronome's or the tuner's card shuts it** (Grant, Dec
  31). On the page, the score beside it and the strip of pages that tap does
  nothing else: no turn, no mark, no bars. The pills over the page keep their
  own doing. The click goes on.
- **The pipe's tone goes on with the card shut** (Grant, Dec 31), and is turned
  off only in the tuner: so the Tuner stays mounted, like the Metronome, and
  draws nothing while shut. It still stops when the reader closes, in concert
  mode, when the Hub goes to the background and on the Tuner tab. A take stops it
  too: the microphone would record it.
- **A tone that sounds is seen and said**: a green glowing ring on its button in
  the pipe and on the tuner's button over the page; with the bars away, or
  while marking, one ringed tuning fork low on the screen
  (`.dir-part-reader-drone`). It opens the tuner on the pipe.
- **Tapping reaches `BPM_MIN`** (#tap-slow). `TAP_GAP_MS` is worked out from
  it. Past 2 s a gap far off the one before is a new tempo (`tapTempo`):
  raising the limit alone would average a stop into the next tempo. Keep
  shorter gaps averaged: throwing away rough ones broke fast tapping.
- **The microphone only while the Tuner tab shows.** It is let go when the tab,
  the card or the reader closes and when the Hub goes to the background.
  Anything that starts a sound says so through
  `sayPlaying()`, never `session('playback')`: that would silence an iPhone's
  microphone while the tuner listens. The tuner says it when it lets go. Nothing is recorded or sent: the privacy page
  says so.
- **The tuner's gate is -54 dB** (`QUIET`). Its microphone runs with gain control off, so an iPad's numbers are tiny;
  a gate of -40 dB drops a quiet note,
  and -60 dB lets room hum name notes. A note shows only when two readings agree within a semitone. All zeros is never a quiet room: after `DEAF_READINGS` of them it makes its audio afresh
  once, then says the microphone is sending no sound.
- **Lists and boxes on the cards are styled once** (`readerTools.css`, `.dir-reader-line`): one width, `appearance: none`,
  words centred. The tempo box is sized in `em`, never `ch` (too narrow for three digits). Check a change in iOS Safari
  too, which draws lists and number boxes its own way.
- **A phone on its side has about 280px of page** (Safari with its tabs showing). There the tuner and pitch pipe stand in
  two columns by grid areas (`readerTools.css`, `max-height` with `landscape`): a new child of either tool needs a place.
- **Transposing instruments are `tunerKeys.ts`** (#reader-tuner-keys): the key is worked out from the shift, only the
  names are typed, and every shift `clampTranspose` allows stays in the list, so a kept one always shows. A tenor
  saxophone or bass clarinet takes B♭: the note's name is right and the octave reads one low, since the range stops at
  12. The list is a `Pick` (#no-cut-words).
- **Colour never alone**: in tune and out of tune are always said in words too.
- **A closing card stays 180 ms** (`CLOSE_MS`, `rd-tool-shrink`), takes no tap
  and is gone at once with reduced motion.
- **The card stands over its pill** (#reader-pills), and on a phone's side on the foot. With a recording loaded a phone's
  foot is two rows: it stands above both.
- **Nothing here slows the pen** (#reader-still). All of it runs on the thread the pen writes on. The tuner's sums go
  through a Fourier transform (`detectPitch`: adding every pair took 4 ms a reading on a fast Mac, eleven times a
  second). The tempo is told to the reader once the slider rests (`FOOT_MS`), since telling it draws the whole reader.
  A beat or a reading sets state in its own card or an attribute, never in the reader. Stop closes the click's audio.
- **From the home page** (#reader-home-tools, `HomeTools.tsx`): the same cards over the player's page, in a holder that
  takes no touch. It keeps the account's settings as the reader does (`keepSetup`), and it is unmounted when the card
  shuts or a part opens, so nothing clicks or listens unseen.
  Escape and Back shut the card alone (`useModalA11y`), the screen stays awake (`useAwake`), and what the reader's own
  class brings that covers a page (Player view's bar put away, Print showing the part alone) must leave `.dir-home-tools` out.
  The card shuts when MemberApp's own reader opens; My library's reader (`LIBRARY_SHOWN` is false) would not shut it.
