---
paths:
  - "src/shared/libraryAudio.ts"
  - "src/director/member/audioStore.ts"
  - "src/director/member/ReaderAudio.tsx"
  - "src/director/member/ReaderSounds.tsx"
  - "src/director/member/PlayerBar.tsx"
  - "src/director/member/soundRows.ts"
  - "src/director/member/readerSounds.css"
  - "functions/src/memberLibrary.ts"
  - "functions/src/recordingShare.ts"
  - "scripts/recording-share.emulator-check.mjs"
  - "scripts/library-audio.emulator-check.mjs"
  - "scripts/aiso-after-concert.mjs"
  - "scripts/gate-rules.mjs"
---

# Recordings with any piece (#reader-recordings, personnel orgs)

Spec: `docs/reader-longtail.md`, "Recordings with any piece". The data, the
server, the rules, the list and the player bar. Its button is in the reader's foot.
What changes a pitch (`assets/SignalsmithStretch-*`) is precached: never put it back in `globIgnores`.

- **A recording belongs to a piece, never to a file.** `pieceKeyOf(path)` in
  `src/shared/libraryAudio.ts` is the one answer. Never key one by a part's
  path: a replaced part, the score and the concert's book must all show it.
- **Private to its owner**, the office and the Hub's Owner included, unless
  its owner shared that one (#reader-share, below). Never add a staff read, and never send one along with a piece. A file is given
  out with `getBlob`; a download link is taken off (`plain`, `unlink`).
- **A microphone take never reaches the Hub.** The kinds are `file` and
  `youtube`; takes stay on the device. Never add the kind here.
- **Only `memberLibrary` makes or removes one** (`recBegin`, `recCommit`,
  `recDelete`). The row is the upload's ticket and its id is never used
  twice. The owner may change `name` and nothing else, and empty it only on a video.
- **One quota.** `space()` in `memberLibrary.ts` is the one sum of pieces,
  their audio and recordings. A step that takes room asks it, inside its
  transaction.
- **The sweep deletes sound no row names**, so a new place for sound, or a
  new kind of row, is taught to `sweepRecordings`, `sweepAll` and
  `aiso-after-concert.mjs` in the SAME change, or it deletes people's
  recordings. (A share is neither: it points at a row both already keep.) It lists the objects before it reads the rows: keep that order.
- **Its folder is `members/recordings/`, not `members/library-audio/`**, on
  purpose: the older sweep deletes what it does not know in the older folder.
  Never move them together.
- **The older route stays** (`audioBegin`, `audioCommit`, `audioDelete`, one
  recording on a library piece): the standalone reader uses it, and has no
  recordings of this kind.
- **A YouTube row keeps the video's id and the person's own name for it, which may be empty.**
  Never store a title, a picture or anything else YouTube gives: the list shows YouTube's title from
  `videoTitles.ts` (`called()` in `soundRows.ts`), and Rename never stores that title as a name.
- **No browser pop-up box** (#reader-no-popups): Rename and Delete ask in the row itself. Delete's keys start on
  Cancel (`data-keys`, which the card's `calm` leaves alone), so Escape shuts the question and not the part.
  The real Delete comes up under the finger, so a press within half a second is ignored. A name typed and left
  by Done, Close or another row is kept (`RenameRow`); Cancel and Escape drop it. An answer that arrives late
  shuts its own row only. A box to type in keeps the keys after a press, textareas too.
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
- **One player bar, one sound** (#reader-player-bar). `PlayerBar` drives any
  `Player` (`takePlayer.ts`): a recording, a take, a YouTube window. A new kind
  of sound gives it a `Player`; never a second bar or a second play row.
  Every Play goes through `sayPlaying()`, and one that must fetch its sound first calls
  `inTap()` before it waits: Safari refuses a sound first played seconds after the tap.
- **The bar is there from the start** (#reader-bar-start), as Newzik's: Play and Repeat pale until something is loaded, Record a red
  ring. So `ReaderSounds` is mounted with every open part: mounting it asks for nothing, listens to nothing and opens no
  microphone. What a first use brings (the metronome, YouTube's window) still waits for it (`soundsUsed`).
  The list is there first, so nothing in it waits for the window to be drawn (a row that came late took a tap with it): a tap on a video, or on Find, waits (`tube`).
- **A score to study has its piece's recordings** (`sounds` in `PartReader.tsx`), and no marks: the two are apart on purpose. It gives
  an owner, a path and the piece's name, and the key is the piece's, so the score and the player's own part show the same
  ones. Nothing of `viewOnly` is loosened by it. Not for those who only look on in the office: they have no space of their own.
- **`ReaderSounds` holds all of it**: what is loaded, the clock, the timeline, the
  upload. The reader holds one word (`show`) and gives a place in the foot
  (`bar`). `viewKept` lets a new time through once a second.
- **Every recording can be found and deleted from any page**, "On your other
  pieces" included, or a person whose space is full is stuck.
- **Rows wait for both answers** (the Hub and the device; 1.5 s at most, since takes
  play with no internet): a list that grew by a row under a finger played the wrong one.
- **An empty list from this device's own cache is no answer** (`watchRecordings`): it says
  `null`, or a person offline is told they have no recordings.
- **What stands on the foot reads `--foot-h`** (`measureFoot` in `PartReader.tsx`), never a height by screen width: the
  foot is one row or two, by width, text size and the player bar.
- **The timeline has room to be dragged** (#reader-sound-room). At 520 px and less it has the row above the buttons to itself (but for the tools' row, below),
  and every button is on one row: the bar's boxes are `display: contents` there, so they all sit in the foot. Where they do not
  fit beside a timeline (under 375 px, and 521 to 640), the arrows to the piece before and after give way: the Setlist beside them has both, and
  with no Setlist there is neither. **Where the bars stay, or the score is beside, that row takes the page strip's place and its
  exact height (51 px)**, or the page would jump as a recording begins (`plays` in the layout browser check). With no strip
  (switched off, or one page) the foot grows UPWARD over what is there, by a negative margin. Where the bars stay (and the screen
  is over 500 px high, as every phone this narrow is) that is the
  tools' own row (`aiso-reader-layout.md`), and the timeline shares it: 192 px kept for the tools, so a slider of 116 px at 320 wide, and no
  music covered. Beside a score with bars that hide it is the last lines of the part, until they hide; the tools go up with it.
  Beside a score the page number and the arrows always go up. Never a row kept empty for it. CSS only: nothing is mounted again, so what plays or uploads goes on.
- **In concert mode it stays mounted** (`concert`): no sound, nothing shown, and an upload goes on. Told of afterwards
  (`stages` in the browser check).
- **The keys stay in the card.** A button that goes when pressed, or is `disabled` while it
  works, drops them on the page, where Escape shuts the part: `aria-disabled`, never `disabled`.

- **A passage to repeat** (#reader-passage) is `ReaderSounds`'s, not the players': it reads what the player tells and moves it with
  `seek`, so a file, a take and a video all have it. `backIn()` in `soundRows.ts` decides, and times the last moment, since a player
  speaks four times a second. Start and End take `place`, never `view.at` (drawn once a second). Gone with the recording, stored nowhere.

## Shared with the orchestra (#reader-share, Dec 31, 2026)

Grant: "I need to be able to do that specifically and not automatically." An
Owner, Admin or Librarian presses Share on ONE of their own recordings and
picks all parts, or some. Server: `functions/src/recordingShare.ts`.

- **One sound, one row.** The choice is `share` on the recording's own row
  (`{ all: true }` or `{ parts: [labels] }`), which its owner reads.
  `recordingShares/{the recording's id}` only finds it by piece, and grants
  nothing: no rule matches it, and none may. Never copy the sound, never open
  the Storage folder or the owner's rows to members, never a link.
- **Everything is asked again at every list and every piece of sound**
  (`reaching()`): the row is there, ready and still says so; the player holds
  such a part NOW (`heldParts()` in `memberPart.ts`, the part guard's own
  reading, hire rights included); the sharer is still an Owner, Admin or
  Librarian on that sign-in account. So a share follows a part through a swap,
  a replaced file and the end of the concert, and nobody has to touch it.
- **By the part's name, never its path.** `all` is stored as `all`, so a part
  posted later has it too.
- **The score is nobody's part.** Every called player may read it (`study`),
  and that gives them nothing here: `heldParts()` leaves it out. So `all` is
  whoever holds a part, and a tick on the score is the conductor's alone.
- A principal, and the concertmaster for strings, also hold the books they
  bow, so they get what is shared with those. That is the part guard's answer.
- **A row's id names other people's shares too.** `dropRecording` and
  `recUnshare` touch a share only when the row is the caller's own.
- **A share ends with its recording, in the same transaction.** A new way to
  remove a recording goes through `dropRecording`.
- A player is told the id, name, kind, size and date (`SharedRecording`): never
  whose it is or who else has it. Another member of staff is told nothing.
- **Sound goes out in pieces of `SOUND_SLICE`** (8 MB; a function's answer
  holds 10, a recording 25), each asked in full.
- Read-only reader: hearing, listing and stopping still work; sharing does not.
- No email and no alert goes out with a share.
- **On screen** (`ShareWith.tsx`, in the Recordings card; `shareGroups` for its
  sections): offered under a recording's three dots to `writesOrchestraLayer`
  on a `staff:` owner, for a posted piece only, never a take. Nothing is
  ticked for them. `all` is sent only when its own box was ticked: every part
  by hand is those parts, not the ones posted later. A player's shared row (`Row.shared`) has no three dots. Edit opens nothing under it either.
  Shared rows stand under the player's own, and what is below waits for them.
- **On a player's device** (`sharedNow`, decided on purpose): a shared sound
  they play is kept at `members/recordings/shared/<id>` in the parts' store,
  with what the Hub said of it as its label. With no internet the kept copies
  ARE the list. Every time Recordings opens, on ANY page (one of their own
  library too), the Hub is asked about every piece a copy is kept for, and a
  copy it does not name is deleted (one piece at a time, behind the page's own;
  not again at a page turn): so whatever ended the share (stopped,
  deleted, the part given away, off the concert, the day after it), the copy
  is gone at the next Recordings opened with internet. The privacy page rests
  on that; never ask less often. Never because an answer failed: then the list says
  so, with a button to look again (a late row would move the others). Until then the copy stays,
  as a kept part does; sign-out deletes everything. A video keeps nothing, so
  with no internet it is not listed.
- The privacy page has the one exception to "only you", in words Grant
  approves: sharing with anyone else, or more roles that share, changes it.

Proved in `scripts/recording-share.emulator-check.mjs` and, on screen,
`scripts/reader-sounds.browser-check.mjs` (`--only shares`); pinned in
`libraryAudio.selfcheck.ts` and `soundRows.selfcheck.ts`.
