---
paths:
  - "src/director/member/ReaderPiano.tsx"
  - "src/director/member/piano.ts"
  - "src/director/member/piano.selfcheck.ts"
  - "src/director/member/readerPiano.css"
---

# The reader's piano (#reader-piano)

A keyboard that lies over the music in the parts reader, as Newzik's does. The
pure parts and the sounds are `member/piano.ts`, the screen is
`member/ReaderPiano.tsx` with `readerPiano.css`, pinned by
`piano.selfcheck.ts`.

- **It moves nothing and marks nothing.** It is positioned over the page, stops
  its own pointer events, and never takes keyboard focus from the reader, so a
  pedal still turns. Arrow and page keys are left alone.
- **It is mounted only while open, and never in concert mode.** Unmounting stops
  every note and closes the audio. Hidden (app in the background), it cuts every
  note and suspends.
- **Its sound is made in code.** No sound file ships and nothing is fetched.
  Recorded notes go in `RECORDED` in `piano.ts` and nowhere else. A recording
  added there must also be in the offline precache, or it dies in a hall with no
  signal.
- **Offer only sounds there really are** in `INSTRUMENTS`.
- **One tuning.** The A comes from and is saved to `hub.partReader.a4`, the
  tuner's own key.
- **No motion**: it appears at once, so there is no reduced-motion case.
- Not in the standalone reader: the door that opens it is gated with
  `!__ORG_STANDALONE__`.
- **No `disabled` attribute**: a focused button that turns disabled drops focus
  to the page, and the next Escape shuts the whole part. Use `aria-disabled`.
- **The door that opens it must not hide the reader's bars**, and hiding them on
  a timer waits while it is open (`quiet` in `PartReader.tsx`): either one
  moves the music.
