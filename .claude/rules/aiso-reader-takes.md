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
  player removes one: Delete, or their yes at sign-out (`clearTakes(uid)`,
  after the recorder is closed and its `done` has settled).
- **Keyed by account and piece.** Every read takes the `uid`; there is no "all takes".
- **Written every two seconds**, sound and row in ONE strict transaction, so a crash, a
  call or a flat battery costs about two seconds. Never hold a take in memory to write at the
  end. Writes go in order, one at a time, and are tried again: a full device ends the take at
  once, any other refusal (or a database that never answers) after about eight seconds.
- **`record()` runs inside the tap, with nothing awaited before it** (WebKit 325916 records
  silence otherwise). The microphone is opened first, on its own. The 3, 2, 1 is recorded
  too; `offsetMs` is where the music starts, and the player never plays before it.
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
- **When the reader gets its button**: take `assets/SignalsmithStretch-*` out of
  `globIgnores`, or pitch fails with no internet; nothing of it in concert mode; ask
  before sign-out deletes takes; the privacy page changes in the same pull request.
- **It must not slow the pen or the page** (#reader-still). The recorder's clock is drawn once a second. A door mounts
  the card only while it is open (that is what closes the microphone, the player and its audio), beside the page as the
  other cards are, and keeps the clock, the place in the take and the slider's value out of the reader's state: each
  of them there would draw the whole reader several times a second.
