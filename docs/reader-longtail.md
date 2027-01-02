# The reader's long tail (#reader-longtail, personnel orgs)

Phase 5 of the reader plan, the last one. Phases 1 to 4 are
`docs/reader-markings.md`, `docs/reader-layers.md`, `docs/reader-library.md`
and `docs/reader-addon.md`. This page says what each Phase 5 item does, what
data it adds, and which items are left out and why. AISO only. The school's
build and rules do not change.

The tools here are one chunk, loaded only when a player first uses it. The
recordings and their bar are another, loaded with every open part. The
metronome and the tuner have their own buttons over the page, at the lower right, and
the metronome a switch beside its button (#reader-foot-tools). It follows the
reader add-on's state (`features.reader`): `off` has no reader and none of
this; `read-only` has the metronome, the tuner, automatic turns and audio
playback, and nothing that writes (no leading turns, no bringing a mark back,
no attaching audio). Nothing here shows in concert mode, and entering concert
mode stops the metronome, the tuner and automatic turns.

## What is built

| Item | Where it runs | What it stores |
|---|---|---|
| Metronome | the device | tempo and beats, on the device |
| Tuner | the device, with its microphone | the A it tunes to, on the device |
| Automatic page turns | the device | the pace, on the device |
| Synced page turns | Firestore | one small doc while a player leads |
| Erased marks | the marks already kept | nothing new |
| Audio with a piece | the player's own library | one audio file a piece |
| Recordings with any piece | the player's own list | as many as they like, inside the library's quota |

### Metronome

A card that grows from its button and closes back into it. 5 to 360 beats a
minute (typed, stepped by 1 or 10, slid or tapped), 1 to 16 beats in a bar
with the first one marked and accented, up to four clicks inside a beat,
volume, and seven sounds made in code. A switch starts and stops it, and it
keeps going with the card shut (a tap outside shuts it). Clicks are scheduled
on the Web Audio clock, a little ahead, so they do not drift when the page is
busy. Every tempo can be tapped, down to 5 (12 seconds a tap). Taps more than
15 seconds apart start over. Where one gap is over 2 seconds and 1.4 times the
one beside it, it is a stop or a new tempo and is left out. A double touch
(under 0.06 s) is one tap.

**The beat you can see**: Audible, Visible or Both, Audible to start. A green
frame 10 px thick with square corners round the screen, cut on and off with no
fade, for 0.14 s or half a beat where that is shorter. One frame for every
beat. It sits beside the tools' box, not in it, so it shows with the card
shut. Nothing of it shows in concert mode or in print, and it goes with the
click when the reader closes or the Hub goes to the background.

The tempo, beats, sound, volume and the choice above are remembered on the
device (`localStorage`) and follow the player's sign-in with the rest of the
reader's setup (#reader-tool-settings).

**Count-in** (#reader-count-in; 1 to 4 bars, off by default, on the same
card, remembered with the rest). With it on, each Play of a recording or a
take starts the metronome first: a dot a beat and a row a bar stand over the
music and fill as it clicks, and the recording starts on the next beat. It is
the metronome's own click, so its tempo, beats, sound, accent, volume and
Visible count too. A tap anywhere stops it, and so do Pause, another sound,
the microphone, a phone call, concert mode and the background. Repeat going round does not count
again. No count before a YouTube video (an iPad lets one start only in the
tap itself), nor during a take (it would be recorded). The recorder keeps its own 3, 2, 1.

**Metronome during playback** (#reader-metro-along; off by default, same
card). The click starts with a recording, a take or a video, once it is heard, on the first beat
of the bar, and stops when it does. After a count-in it runs straight on. Where
the music goes back to its start (Repeat, the timeline), the bar begins again
too. It clicks at the metronome's tempo and knows nothing of the recording's. The
switch in the reader's corner stops it for the rest of that playing. A
metronome started by hand goes on after the recording, as before. Brought back
from the background, it clicks again at the next Play.

**What the reader can ask of it** (`Cue`): start or stop (`go`), a tempo
(`bpm`), or both. A tempo with no `go` leaves the click as it is.

### Tuner

A card with two tabs and a settings page.

- **Tuner**: the note, its hertz and a cents ruler, green when in tune and red
  when not, always with the words beside the colour. Listening starts with the
  tab. The Listen button stays for a device that left the sound asleep.
  It names notes down to -54 dB, since its microphone runs with gain control
  off. A microphone that sends nothing but zeros is said in words.
- **Pitch Pipe**: a wheel of notes, an octave down or up (2 to 6), play and
  stop. The tone goes on with the card shut, so the player reads over a drone,
  and is stopped by its own button. It also stops when the reader closes, in
  concert mode, when the Hub goes to the background, when the Tuner tab opens
  and when a take begins. While it sounds, its button and the tuner's button over the page wear
  a green glowing ring; with the bars away, or while marking, a ringed tuning
  fork stays low on the screen, and a tap opens the tuner on the pipe. A tap
  outside the card shuts it, and on the page does nothing else.
- **Settings**: the standard pitch, typed from 300 to 600 Hz with 415, 432,
  440 and 442 as buttons (one saved A for the whole reader, `A4_KEY`);
  transposition, by key and instrument (`member/tunerKeys.ts`; every step from
  an octave down to an octave up stays in the list); in tune within 2, 5 or 10
  cents (5 to start); the pipe's tone, one of four waves.

The pitch is found on the device from the microphone (autocorrelation, through a
Fourier transform so that it does not hold up the pen, in `member/practice.ts`,
pure code with a self-check). The microphone is asked
for **only when the player opens the tuner**, never with the reader, and it is
let go when the tab, the card or the reader closes, or the Hub goes to the
background. The sound is not recorded, kept or sent anywhere: it never leaves
the page's memory. The tuner says so under its button. A refusal shows how to
allow it and leaves the pitch pipe working.

### Automatic page turns

The player sets a pace, in seconds a page (5 to 600), and starts it. A page
that fits the screen turns when its time is up; a page read by scrolling
(fit width, or a phone sideways) scrolls down evenly and turns at the end.
With half-page turns on, the half turn comes at the midpoint. Any turn the
player makes by hand, a tap on the page, or Pause stops it; it never runs in
concert mode. The pace is remembered on the device.

**Face-gesture turns are left out.** Safari on iPad has no built-in face
detection for web pages (the Shape Detection API is not shipped there), so
it would need a machine-learning library and model of several megabytes, a
camera prompt, and the camera running through a whole rehearsal. That is a
heavy new dependency for one gesture. A pedal already turns pages hands-free.

### Synced page turns

A player reading a part can **lead** its page turns, and anyone else reading
the same file can choose to **follow**. This is for stand partners on one
part, and for one person's second device on the same score.

- Leading and following are both off until chosen. Following is one tap to
  start (on the leader's name) and one tap to leave. A follower can still
  turn by hand; the leader's next turn brings them back.
- In concert mode a follower keeps following and a leader keeps leading
  (that is when a desk needs it); the reader shows nothing new there, and
  the way out is Unlock, then Stop.
- It needs a signal on both devices. A web app has no device-to-device
  link, so in a hall with no internet it does nothing, and says so.
- **Parts do not follow the conductor's score.** A score page and a part
  page do not line up without a bar map for each part, which nobody has
  made. Out of scope.

Data, one doc while a player leads:

```
Firestore  turns/{partKey}/leads/{leader}     { page, at, name }    a posted part
           library/{owner}/turns/{fileId}     { page, at, name }    a piece of one's own library
```

`partKey` is the marks' key for the file (`markKey`), `leader` is the marks'
owner id, `page` is the file's own page, `at` is the time of the turn and
`name` is the leader's name as the Hub has it. The leader's device writes it
at each turn and deletes it at Stop or when the part closes. A lead with no
turn for two hours is not offered to anyone. The after-concert cleanup
deletes any lead not written for a day. In a concert book the lead moves
with the leader from one part's file to the next.

Nothing is listened to until a player opens **Turn together** in Tools, and
the choice is not kept: each time a part opens, leading and following are
off. Leading and following are one or the other on a device, never both.

Rules (AISO's generated rules only, in the reader's block):

- **Write**: the leader's own doc only (`markOwner(leader)`), with the reader
  open for writing (`readerOpen()`), on a file they may open: a part the
  server has handed them (`partFetches/{leader}.parts[partKey]`, written
  only by `memberPart`), or any posted part for Owner, Admin and Librarian
  accounts (the ones Storage lets open a posted part; not Personnel).
  `name` must equal the name on the caller's own Hub entry and is at most
  120 letters. A player cannot change that entry, so no player leads under
  another name. An office account can rename itself, so the app shows an
  office lead as "(office)". `at` is not in the future.
- **Read and list**: the same test for the reader (handed that part, office
  staff, or the leader's own doc). A player who was never handed the file
  reads nothing.
- **A piece of one's own library** keeps its lead inside that library, under
  the file's own id, where only its owner reads and writes (their second
  device): not another player, and not the office. It was first drawn under
  `turns/` with the others, and moved: office accounts may read every lead
  there, and a player's library is theirs alone.
- In the read-only state every write here is refused (a lead cannot be
  started, turned or taken away); following still works, since it writes
  nothing. Off, the block is gone.
- "Handed" means the server once served that file to that player, and it
  lasts while they are on the roster (the cleanup removes the record with
  the roster row). So a player moved to another part can still follow the
  old one. What that shows is a name, a page number and the time of the
  turn.

Proved in `scripts/turns.emulator-check.mjs`, and for the three add-on
states in `scripts/reader-addon.emulator-check.mjs`.

### Erased marks

A list, from Tools, of the marks on the page in view that the player erased
in the last 30 days, each drawn small with when it went, and **Bring back**.
These are the tombstones Phase 1 already keeps (`x` on a stroke, at least 30
days); bringing one back removes the tombstone, exactly as Undo does, and is
itself undone by Undo. The player's own marks only. Nothing new is stored
and no rule changes. Nothing like it existed before.

The newest 50 are shown (a cleared page can hold two thousand). With two
pages side by side the list is the left page's. A mark goes back to the
page it was listed from. A mark erased from an older copy of a part comes
back where it was drawn, and the music under it may have moved since: the
player sees it at once and Undo takes it away again.

### Audio with a piece

A player attaches **one audio file they already have** to a piece in their
own library and plays it while reading: play, pause, seek, and half or
three-quarter speed. It uses the library's own upload (begin, upload,
commit) and the same quota; there is no second upload path. MP3, M4A and
WAV, 25 MB at most, checked by the server after upload. The audio is stored
beside the piece, kept on the device like the piece, deleted with it, and
never goes along when a piece is sent to another player.

It is in the reader's Tools, as **Recording**, when the page in view is a
piece of the player's own library. The browser's own player does play,
pause and seek (and the lock screen's controls); the reader adds the three
speeds. It plays on with its box shut, and stops when the reader closes or
concert mode takes the tools away.

```
library/{owner}/files/{fileId}.audio         { state, size, type, at }   written only by memberLibrary
members/library-audio/{owner}/{fileId}       the bytes: one a piece, named by the piece's id
```

- `memberLibrary` has three more ops: `audioBegin` (the quota is summed
  over pieces and audio in one transaction, and a pending `audio` is the
  ticket; it answers with the ticket's name), `audioCommit` (it must name
  that ticket, so a tab whose ticket was replaced checks in nothing; then
  the real size, an MP3's, MP4's or WAV's own first bytes, and that the
  object is labelled as what it is) and `audioDelete`. The sweep deletes
  audio bytes no record names only once they are older than any ticket. Replacing gives the old audio's room back
  first. Deleting the piece deletes its audio. `accept` builds the
  recipient's record from named fields, so audio never goes along.
- No Firestore rule changes: a client may change only a piece's title,
  composer, tags and hire tick, so it cannot write `audio`. One Storage
  rule is added, the same shape as the piece's: the owner gets; nobody
  lists, changes or deletes; a create only onto the ticket, of the three
  audio types, 25 MB at most.
- Read-only add-on state: the recording plays and can be taken off; none
  can be added or replaced (the function refuses, and the generated rule's
  create is `false`). Off: no rule, no function.
- The library screen's "used" figure counts audio. Deleting a piece, or
  removing it from the device, takes its audio off the device too.

**Recording a rehearsal from the reader is left out.** A recording made in
a rehearsal holds every other musician's playing and talk, and would put it
on the Hub's servers without their knowledge. That is new privacy exposure
for people who did not choose it. A player who has a recording they may
keep can attach the file.

**Changed on 2026-12-30: a player may record their own playing** (Grant asked
for it). The reason above was the server: a take would sit on the Hub's
servers. A take now never leaves the device that made it. It is kept in a
database of its own on the device, under the account that made it, and nothing
in the reader can send it. The privacy page must say so, and ask for
your own playing only, before a button appears. So a recording still never reaches the Hub, and that is the part
of this decision that stands. See `docs/reader-takes.md`.

### Recordings with any piece (#reader-recordings)

The data, the server, the rules and the screen are built, and the screen's
button is in the reader's foot. "Audio with a piece" above stays as it is: the
standalone reader and the reader's Recording box use it.

One private list a person. A row names its **piece**, never its file, so the
concert's book, a single part, the score and Repertoire all find the same
rows, and a replaced part keeps them.

```
library/{owner}/recordings/{id}      { piece, title, kind, name, video?, state, size, type?, at }
members/recordings/{owner}/{id}      a file's sound; a YouTube row has none
```

- `piece` is `pieceKeyOf(path)` in `src/shared/libraryAudio.ts`:
  `part/<repertoire card id>` for a posted part or score, `lib/<file id>` for
  a piece of one's own library, and '' for a TACET page, which takes none.
- `kind` is `file` or `youtube`. A take a person records with the microphone
  is not here: it stays on their device and never reaches the Hub, and the
  server refuses that kind. `name` is what the person typed or
  confirmed; a video's may be empty. A title YouTube gives is never stored; the
  row holds the video's id. `title` is the piece's own, for the list of recordings on other pieces.
- `memberLibrary` has three ops. `recBegin` counts the quota in one
  transaction over pieces, their audio and recordings, and writes a pending
  row, which is the upload's ticket (a YouTube row is ready at once, and a video
  the piece already has is answered with its own row, `had`).
  `recCommit` looks at the uploaded bytes as `audioCommit` does. `recDelete`
  takes the row and the sound at once. An id is never used twice, so the id
  is the ticket's name.
- Limits: 25 MB a file, 500 recordings a person, and the library's 500 MB
  for everything together.
- The owner reads their rows and may change `name`, nothing else. Nobody
  else reads them, the Owner included. Sound: the owner gets, nobody lists,
  changes or deletes, and a create lands only on its own pending row.
- Deleting a piece of one's own library deletes the recordings kept with it.
  They go before the piece's own record does, so a delete that dies half way is
  finished by the next sweep, and a piece being deleted takes no new one.
  A sent piece never carries any. A repertoire card made again is a new
  piece, and starts with none.
- Someone who is both staff and a player has two lists, as they have two
  libraries.
- Read-only add-on state: they play and can be deleted; none is added or
  renamed. Off: no rule.
- The sweep keeps what a row names and takes sound that no row names. The
  sound has a folder of its own, so a sweep from before this change (an old
  functions bundle, or a rollback) never looks at it.
- The after-concert cleanup deletes them with the rest of the library.
- The client half is in `member/audioStore.ts` (`watchRecordings`,
  `addRecording`, `addVideo`, `fetchRecording`, `renameRecording`,
  `deleteRecording`). A copy is kept on the device under
  `members/recordings/` in the parts' store and goes at sign-out.
- The privacy page says what is kept, who can play it and how long. The library
  screen's "used" figure counts recordings, and its question before a piece is
  deleted says how many recordings go too.

**Shared with the orchestra** (#reader-share, 2026-12-31;
`functions/src/recordingShare.ts`). An Owner, Admin or Librarian may share one
of their own recordings of a posted piece with every part of it, or with some.
Every part means whoever holds one: a called player whose chair has no posted
part may read the score and gets nothing.
It is always a press on one recording, never a side effect of adding one.

```
library/{owner}/recordings/{id}      ... share: { all: true } | { parts: ["Flute 1", ...] } | null
recordingShares/{id}                 { owner, piece, at }   server only; finds the row by piece
```

- `memberLibrary` has four more ops. `recShare` `{ id, all: true }` or
  `{ id, parts }` shares, or changes the whole choice. `recUnshare` `{ id }`
  stops. `shared` `{ piece }` answers a player's list for that piece.
  `sharedSound` `{ id, from }` answers the sound from that byte on, 8 MB at
  most; the device asks again until it has the size the list gave.
- Why pieces and not a link: a link works for anybody who has it until it
  runs out, and needs a signing permission the functions' account does not
  have. A piece is asked for like a part: sign-in, part and share, each time.
- Who gets it is `heldParts()`, the part guard's own reading, asked at every
  list and every piece. A player moved to another part gains or loses it by
  themselves; so does one taken off the concert, and everyone once the last
  call for the piece is over. The share itself stays until it is stopped, so a
  piece played again next season has it again.
- It stops by itself when the person who shared it is no longer an Owner,
  Admin or Librarian: nobody else could stop it. Given that role back on the
  same account, it is heard again. Whoever still has a library here can stop
  their own at any time, in a read-only reader too.
- Nothing is copied: the quota, the sweep and the after-concert cleanup see
  the one row and the one sound they already keep. Deleting the recording
  removes its share in the same transaction.
- On screen: the three dots beside one of the office's own recordings, then
  Share with the orchestra (`member/ShareWith.tsx`). The card takes the list's
  place: All parts, each section, each part, and one button that counts them.
  The row then says who has it, and the same card changes or stops it.
- A player finds it under their own recordings, marked "From the orchestra",
  to play and nothing else. A sound they play is kept on the device until
  sign-out, or until the Hub no longer lists it for them (`sharedNow` in
  `member/soundRows.ts`); with no internet the kept ones are the list.

**The list and the player bar** (#reader-recordings-list,
#reader-player-bar; `member/ReaderSounds.tsx`, `member/PlayerBar.tsx`,
`member/soundRows.ts`), after Newzik's:

- The list shows this piece's recordings, YouTube videos and the player's own
  takes on this device, newest first. A tap on a row plays it and a second tap
  pauses. The three dots open Rename and Delete (which asks first); Edit at the top
  opens them under every row at once, and Done shuts them (#reader-list-details). A
  take has Share on its row, a small picture says what each one is (a file, a take, a
  video), and the one that is loaded has a green tick. + adds MP3, M4A or WAV files, several at once, one after another. A file
  that is refused is named, and the others go on.
- "On your other pieces" holds the rest, so a person whose space is full can
  find and delete all of them from any page. A TACET page has only that.
- The bar is in the reader's foot: speed and pitch, the time so far, a timeline
  to drag (on a phone a row of its own), the whole length, play, repeat. The timeline moves the sound once,
  when it is let go. It drives anything with the `Player` shape in
  `takePlayer.ts`, so a YouTube window can use it too.
- **A passage to repeat** (#reader-passage): the button before the time opens
  "Speed, pitch and passage" ("Repeat a passage" for a video, whose speed is in
  its own window). Start here and End here take the place the music is at, and
  minus and plus move each by a second. Repeat goes on by itself, and while it is on
  only that passage plays; a gold bar under the timeline shows where it is. Switched off, the
  recording plays through. Clear, or another recording, ends it. It is not kept:
  the next time the recording is opened it has none.
- One sound at a time. It plays on with the list shut, while marking and over
  page turns, and stops when the reader closes or concert mode begins.
- Rows wait for the Hub and the device both (1.5 seconds at most), so no row
  moves under a finger.
- To see it without the reader: `scripts/reader-sounds-harness.html` on the
  AISO fixtures server. Check: `scripts/reader-sounds.browser-check.mjs`.

**Order for landing it:** merge; deploy the AISO functions; let the rules
deploy; only then publish a site that can upload. Proof:
`scripts/library-audio.emulator-check.mjs`.

## YouTube in the reader (#reader-youtube, AISO only)

A player finds a video of the piece and plays it in a small window beside the
music. It opens from "Find on YouTube" in the piece's recordings. Rules:
`.claude/rules/aiso-reader-youtube.md`.

- **The window** (`ReaderYouTube.tsx`, `youtubePlayer.ts`): 400 points
  wide until someone sizes it, in a corner, with a strip above it that holds the grip, YouTube's
  mark, Minimize, Larger and Close. Thrown, it slides to a corner; a tap on the grip takes it to the next.
  Pushed off a side it pauses and leaves a tab that brings it back. Larger, it
  spans the top of the page and a handle sets its height; the reader is told
  how much room it takes (`onRoom`). It begins at the lower right, on a phone at
  the upper right, since the recordings open over the foot there. It stays put
  when the bars hide.
- **Its size** (#reader-tube-size) is anything from 202 by 230 points, a video of 200 by 200, which is the least YouTube
  allows, with a thin strip, to the width of the page, and past that the large one. Two fingers do it: one on the strip or on the
  gold edge (the smallest has no edge), the other anywhere, the picture too. An iPad hands a pinch that begins on the picture to
  YouTube, and nothing can be done about that from outside: the finger on the strip or the edge goes down first. One finger drags the gold edge, arrow keys move it,
  and the button goes small, middle, large. The size is kept on the device. Where it has no place, it is
  drawn smaller for as long as that lasts. On an 11-inch iPad (834 by 1194) the smallest covers about 4.7 percent of
  the screen; 400 points wide covers about 10.
- **A line** (#reader-tube-line): Play, the video's name and Close, 46 points tall and at most 360 wide. Two fingers
  closing once more on the smallest make it, or Minimize, or an arrow key at the smallest. The video pauses, because YouTube
  allows no sound without its picture. Play, or two fingers apart, brings the window back at its size and corner.
- **What opens beside it** is never under it (`lay()`, `standsAt()`). It moves to
  the nearest free corner for a menu or a card, and a tool's card is made shorter
  under a window at the top. With no free place it steps aside and pauses, and
  goes on when that closes. It keeps off the marking tools and the piano wherever
  they are dragged. Beside a score it is the small one only.
- **The reader opens it through a ref** (`YouTubeDoor`): `search()` opens the
  sheet, `open(video, tell, name)` puts a kept video in the window and gives back the
  same `Player` a take has, so one bar drives both. It answers `null` when the
  person has not agreed to YouTube, never plays by itself, and says `closed`
  when its own Close was pressed. It plays eight speeds and has no pitch.
- **The search** (`functions/src/youtubeSearch.ts`): `search` with words or
  `video` with one id, for active players and the office. Up to 25 rows, with
  videos made for children and those that may not be shown elsewhere left out.
- **A tap on a result plays it and adds it to the piece** (Grant, 2026-12-31).
  No name is asked for. The strip says "Added to this piece" with Undo for eight
  seconds; if adding failed it plays all the same and offers Try again. One that is not
  added once its window or the search is closed is told of in the list. The plus
  adds without playing, and is a tick for a video the piece has. With no piece (a
  TACET page) a tap only plays.
- **The list shows YouTube's title** unless the person gave a name of their own
  (three dots, Rename; emptied, the title is back). A shared video shows the
  sharer's name or else the title. YouTube lets a title be kept 30 days at most,
  so it is not in the recording. A shared video's title is asked for only once the
  person has agreed to YouTube (or has a video of their own). `youtubeSearch` `{ op: 'titles', videos }` gives
  up to 50 for one unit of the day's 10,000 (60 questions a person a day), and
  the device keeps them a week at most (`member/videoTitles.ts`). With no title
  known the row says "YouTube video" and the day it was added. A removed or
  private one says so and keeps its row.
- **Order for landing a change to both halves**: the AISO functions first (they
  take an empty name and answer `titles`), then the rules, then the site. An app
  still open from before sends a name, which still works.
- **What goes wrong is said in words** above the video: the owner does not
  allow it, removed or private, offline, did not load. YouTube gives a removed
  video the same number as a refused one, so those words cover both. Every one
  but "offline" links to YouTube.
- **To YouTube and back** (#tube-link, 2027-01-01). The strip has YouTube's
  mark: a real link to the same video at the same second, which pauses the
  window. It must stay a link. YouTube's own "Watch on YouTube" opens a window
  by script, and in a Home Screen app iPadOS hands the address to the YouTube
  app and leaves that window blank over the reader (WebKit bug 199029, open
  since 2019). The X at its top left closes it, and the reader is under it as
  it was. Shown on an iPad Simulator with Maps in YouTube's place: a link came
  back clean, `window.open` came back blank from the page and from a frame,
  with `noopener` and with a sandbox too. The Hub cannot close YouTube's window:
  only who opened it has hold of it, and YouTube's own buttons stay on the
  video.
- **Only an iPad can show** whether its sound mixes with the metronome, and how
  a page-turn pedal does after a touch on the video.

## Looked at again, and not built

- **A desk layer for stand partners.** The research's objection stands: a
  desk is not a fixed thing. Keyed by the two players, the layer vanishes
  when one of them moves; keyed by the desk number, the next pair inherits
  two strangers' private reminders. No design answers both, the Section
  layer already carries bowings, and nobody has asked.
- **"Which pages differ" on a replaced part.** A comparison that works needs
  the old copy's pages fingerprinted before the new one replaces it, and it
  can only tell engraved PDFs apart; a rescan differs on every page, and
  most orchestra parts are scans. For those it could only say "cannot tell",
  which is what the reader says today.

## Left out of Phase 5

- **Interactive scores from PDFs** (recognition, playback, transposition,
  MusicXML). It collides with `docs/fair-copy/NON-GOALS.md` (no in-app AI on
  the owner's tokens for other directors) and needs metering per orchestra,
  which is payment work.
- **Publisher rental delivery.** It needs contracts with publishers, not code.
- **A native iOS wrapper with a PencilKit bridge.** Its condition is not met:
  the Pencil test on a real iPad has not been done, and it needs an Apple
  Developer account.
- No payment code, no paid tier, no public share link, no import from
  another service's account.

## Privacy page

Synced turns (who sees that you lead) and audio (what the Hub keeps) change
`src/public/PlayerPrivacy.tsx`, whose words are the owner's to approve
(#player-privacy). Each of those two ships in the pull request that carries
its sentences. The metronome, the tuner and automatic turns keep nothing
about a player on the Hub.
