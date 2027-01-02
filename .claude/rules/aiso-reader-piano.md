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
- **Its sounds are made in code, but for the Grand Piano** (#reader-piano-grand; Grant, 2027-01-01, said yes to these
  30 files and no others: the organ, strings, reed, electric and honky-tonk stay made in code, and another recording
  needs his yes). Salamander grand by Alexander Holm, CC BY 3.0, unchanged in `public/piano/` with `CREDIT.txt`; the
  credit also shows under the piano list. `piano` is in AISO's `buildOnlyAssets`, so no other build ships it, and `features.recordedPiano` is what makes a
  build ask for the files and name them.
  - **Never in the precache** (1.9 MB to every player). `loadGrand` fetches them when the piano opens and keeps them
    in its own cache, `piano-grand-v1`, for a hall with no signal. Each is kept as it comes (a piano shut part way still
    has them for the hall), only with an audio content type. Changed files take a new cache name.
  - **Until all thirty are in, and whenever one fails, the made grand plays.** A file that does not decode is thrown out.
  - **The corrections are in `GRAND`, measured, not heard:** the cents each file is off its note (a piano's stretched
    tuning, so the reader's keys agree with the tuner) and the decibels that bring each note 2 dB under the made grand.
    `ready` also cuts the silence before a note, keeps one channel at 32 kHz and ten seconds (about 33 MB in memory),
    and `dropGrand` lets it go when the piano shuts.
  - Recorded notes go in `RECORDED` in `piano.ts` and nowhere else.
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
- **Opening it puts the reader's bars away** (Newzik's), unless Auto-dismiss is off, and they hide on their timer
  with it open as at any time (`quiet` in `PartReader.tsx`). A tap on the middle of the page brings them back.
- **It must not slow the pen or the page** (#reader-still). A finger that moves on one key draws no key (`show`). What
  is playing stays in the piano: a door keeps only "open or shut" in the reader's state, never a key or a note.
