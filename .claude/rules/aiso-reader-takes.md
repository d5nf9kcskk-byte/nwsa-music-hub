---
paths:
  - "src/director/member/take*.ts"
  - "src/director/member/useTakePlayer.ts"
  - "src/director/member/recorder.ts"
  - "src/director/member/RecorderCard.tsx"
  - "src/director/member/PitchCard.tsx"
  - "src/director/member/readerTakes.css"
  - "src/director/member/soundTest.ts"
  - "sound-test.html"
  - "scripts/reader-takes*"
---

# A player's own takes in the reader (#reader-takes)

Record, how to run the checks, and the iPad test: `docs/reader-takes.md`.

- **A take never leaves the device.** Nothing in these files may fetch, upload or name
  Firebase; `takes.selfcheck.ts` reads the source and fails. A player hands a take on
  only through the device's own share sheet.
- **Its own database, `hub-member-takes`.** Never the parts' store: `clearParts()` runs
  whenever a sign-in is lost, and nobody can download a take again. Only the
  player removes one: Delete, or their yes at sign-out.
- **Delete asks in the recorder's card** (#reader-no-popups), and the question stays up until the take is gone: the
  second tap of a double one must not find Redo or Save under it. The question's own Delete is not heard for half
  a second after it is asked.
- **Sign-out asks, then deletes, in that order** (`takesAtSignOut.ts`, called only by AuthGate's
  `handleSignOut`). Cancel changes nothing. They go only once the session has really ended, so a refused
  sign-out loses none, and only those the question counted. They go at that moment, before the cache is cleared:
  with another tab open that may never answer. A session lost by itself never deletes one.
- **One microphone, two tools.** The tuner and the recorder each say `sayMicTaken()` before they open it and
  let go on `onMicTaken`; a take going on then ends and is kept. Only the one that holds it may set the sound
  back to playback, or the recorder's own setting is lost. Between two requests of the recorder's, only the newest may.
- **`RecorderCard` records, and lists nothing.** The takes are rows in the reader's one list of recordings
  (`ReaderSounds.tsx`, `aiso-reader-sound.md`) and play in its one bar (`PlayerBar`). Never a second list or bar.
- **Record is in the bar and at the top of the list** (`onRecord`). It stays in a phone's bar too:
  the timeline has a row of its own there, or shares the tools' (#reader-sound-room). The card stands on the foot (`--foot-h`), and above the marking bar
  while they mark. Recording, it IS the foot, and a finished take stands in the middle of a dimmed page (#reader-rec-screen, `readerTakes.css`, by
  `data-phase`; never while they mark). The dim is under the YouTube window: nothing may lie over a video. `reader-takes.browser-check.mjs --reader` measures it.
- **Nothing on the screen ends a recording but Stop and Close** (`recording` in `PartReader.tsx`). A page with no music
  goes on with the piece it was begun on. The list and Speed and pitch do not open over Stop, Escape does nothing, Crop (three fingers too) and Jump do not open, and
  another part (which mounts the reader afresh), the tuner and the metronome's card wait, with a word on why. Closing the reader or concert mode ends it, kept.
  Play during a take is allowed where it can be reached (while they mark, a headphone's button): they play along. What sounds when it begins is stopped.
  The metronome goes on, so while it clicks its pill comes and goes with the bars (a tap on the middle brings it back): else only Stop would silence it.
- **Only a Record button opens the card**, since opening it asks for the microphone. Once a recording was begun it
  stays, whatever tool opens or shuts over it, until Close, Save or Delete (`onBegun`, `onClose`): how it ended is
  said there and nowhere else. So another part waits for it too (also where nothing was kept), and Escape presses its Close wherever the keys are.
  Save opens the list only while its piece is on the page; else it says where the recording is. A take, and a Redo of it, belong to the piece it was begun on.
- **Keyed by the address signed in with, and the piece** (`takesOwner`; `takesOf()` in the browser). Never the
  account's id: a new password, or tying Google, makes a new account, and every take would be lost. There is no "all takes".
- **Written every two seconds**, sound and row in ONE strict transaction, so a crash, a
  call or a flat battery costs about two seconds. Never hold a take in memory to write at the
  end. Writes go in order, one at a time, and are tried again: a full device ends the take at
  once, any other refusal (or a database that never answers) after about eight seconds.
- **`record()` runs inside the tap, with nothing awaited before it** (WebKit 325916 records
  silence otherwise). The microphone is opened first, on its own. The 3, 2, 1 is recorded
  too; `offsetMs` is where the music starts, and the player never plays before it.
- **A take with no sound is never shown as a good one.** Silent, or not known to have sound (`silent` true or null), is
  said in words on the card. "Could not tell" is never taken for "there is sound".
- **Every ending keeps what was played**: hidden, closed, a call, another app, a full
  device, a recorder that hands nothing over for seven seconds. The card says which.
- **Redo and Save delete nothing.** Redo records another take beside the first. Twice in
  review a rule for "the new one replaces it" threw away the good take (a silent or unreadable
  new one), and no program can tell which take is the good one.
- **Speed is the browser's; pitch is Signalsmith Stretch** (MIT, chosen by measurement).
  Never `preservesPitch` through Web Audio: Safari goes silent near 2x. The library is
  loaded only when a pitch is asked for, and the sound is streamed, never decoded whole.
  Its WebAssembly needs `'wasm-unsafe-eval'` in the policy, on builds with a reader only.
- **`sound-test.html` is the iPad test, in the AISO build only**, linked from nowhere. Delete it and
  `soundTest.ts` when the test is done; `vite.config.ts` and the policy check notice.
- **Kept for offline use** (`csp.selfcheck.mjs`): the card and `assets/SignalsmithStretch-*`. Nothing of it
  in concert mode, and none in the standalone reader. The privacy page's words on takes are Grant's, pinned.
- **It must not slow the pen or the page** (#reader-still). The recorder's clock is drawn once a second. A door mounts
  the card only while it is open (that is what closes the microphone, the player and its audio), beside the page as the
  other cards are, and keeps the clock, the place in the take and the slider's value out of the reader's state: each
  of them there would draw the whole reader several times a second.
