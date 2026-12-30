---
paths:
  - "src/shared/libraryAudio.ts"
  - "src/director/member/audioStore.ts"
  - "src/director/member/ReaderAudio.tsx"
  - "functions/src/memberLibrary.ts"
  - "scripts/library-audio.emulator-check.mjs"
  - "scripts/aiso-after-concert.mjs"
  - "scripts/gate-rules.mjs"
---

# Recordings with any piece (#reader-recordings, personnel orgs)

Spec: `docs/reader-longtail.md`, "Recordings with any piece". The data, the
server and the rules; no screen yet.

- **A recording belongs to a piece, never to a file.** `pieceKeyOf(path)` in
  `src/shared/libraryAudio.ts` is the one answer. Never key one by a part's
  path: a replaced part, the score and the concert's book must all show it.
- **Private to its owner**, the office and the Hub's Owner included. Never
  add a staff read, and never send one along with a piece. A file is given
  out with `getBlob`; a download link is taken off (`plain`, `unlink`).
- **A microphone take never reaches the Hub.** The kinds are `file` and
  `youtube`; takes stay on the device. Never add the kind here.
- **Only `memberLibrary` makes or removes one** (`recBegin`, `recCommit`,
  `recDelete`). The row is the upload's ticket and its id is never used
  twice. The owner may change `name` and nothing else.
- **One quota.** `space()` in `memberLibrary.ts` is the one sum of pieces,
  their audio and recordings. A step that takes room asks it, inside its
  transaction.
- **The sweep deletes sound no row names**, so a new place for sound, or a
  new kind of row, is taught to `sweepRecordings`, `sweepAll` and
  `aiso-after-concert.mjs` in the SAME change, or it deletes people's
  recordings. It lists the objects before it reads the rows: keep that order.
- **Its folder is `members/recordings/`, not `members/library-audio/`**, on
  purpose: the older sweep deletes what it does not know in the older folder.
  Never move them together.
- **The older route stays** (`audioBegin`, `audioCommit`, `audioDelete`, one
  recording on a library piece): the standalone reader uses it, and has no
  recordings of this kind.
- **A YouTube row keeps the video's id and the person's own name for it.**
  Never store a title, a picture or anything else YouTube gives.
- **Landing order** for any change here: merge, deploy the AISO functions,
  let the rules deploy, and only then a site that can upload.
- The privacy page must say what is kept before players get a screen that
  adds one (#player-privacy).
- **Listen only while the list is on screen** (#reader-still): call `watchRecordings` in the list itself, not in the
  reader. Every answer is a new array, so rows held in the reader's state draw the whole reader each time.

Pinned in `libraryAudio.selfcheck.ts`, `library.selfcheck.ts`,
`aiso-after-concert.mjs --selfcheck`; proved in
`scripts/library-audio.emulator-check.mjs` and
`scripts/reader-addon.emulator-check.mjs`.
