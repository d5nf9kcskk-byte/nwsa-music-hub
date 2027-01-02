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
- **The keyboard appears at once. Its two cards grow out of their button** and the instrument lists slide
  (#reader-piano-cards, in `readerPiano.css`), none with reduced motion. Shut, a card shrinks back into it: it stays in
  the page as `data-off` and `inert`, and `up` (the card that counts for Escape, `aria-expanded` and the styles) is none. The card scrolls, so its point is drawn on the piano.
  The settings point is drawn on the gear itself. Under 23.5em the header is two rows: the sounds card below starts
  under both, and one above has no point (it would sit on the padlock).
- Not in the standalone reader: the door that opens it is gated with
  `!__ORG_STANDALONE__`.
- **No `disabled` attribute**: a focused button that turns disabled drops focus
  to the page, and the next Escape shuts the whole part. Use `aria-disabled`.
- **The door that opens it leaves the reader's bars as they are**, and hiding
  them on a timer waits while it is open (`quiet` in `PartReader.tsx`).
- **It must not slow the pen or the page** (#reader-still). A finger that moves on one key draws no key (`show`). What
  is playing stays in the piano: a door keeps only "open or shut" in the reader's state, never a key or a note.
