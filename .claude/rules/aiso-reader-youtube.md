---
paths:
  - "src/director/member/ReaderYouTube.tsx"
  - "src/director/member/readerYouTube.css"
  - "src/director/member/youtubePlayer.ts"
  - "src/director/member/youtubePlayer.selfcheck.ts"
  - "src/shared/youtube.ts"
  - "functions/src/youtubeSearch.ts"
  - "functions/src/youtubeSearch.selfcheck.ts"
  - "scripts/youtube-search.emulator-check.mjs"
  - "src/director/member/videoTitles.ts"
  - "src/director/member/videoTitles.selfcheck.ts"
---

# YouTube in the reader (#reader-youtube, AISO only)

Search and a small video window in the parts reader. Spec:
`docs/reader-longtail.md`, "YouTube in the reader". A kept video is one more
row in the piece's recordings (#reader-recordings).

- **YouTube's rules shape the window, and they are not ours to bend.** At
  least 200 by 200 points, nothing drawn over the video (errors, the grip and
  the buttons sit above it), and no sound while it is out of sight. Never a
  sliver that plays on, a hidden player, sound alone, or Picture in Picture.
- **Pushed off the side it pauses; pulled back it goes on** if it was playing
  (Grant chose this). Pushed is decided by where it is let go (`PUSHED`),
  never by speed: a hard throw at a corner lands in the corner (`landing()`).
- **Any size from 202 to all the width there is, and then the large one** (#reader-tube-size; Grant, 2027-01-01: "a very, very small
  size so we can stay out of the way, or pinch and zoom in so that it can get bigger"). Every width is the WHOLE
  window's; `highOf` gives the video's height and is the one place that holds it to 200. 202 is 200 and its line, 230
  tall, and it cannot go lower (Grant, 2027-01-02: "Make even smaller possible size, make text size down if needed"). From 222 down
  the video stays 200 wide, the edge narrows to nothing and the strip thins from 44 to 28 (`stripOf`): never use `STRIP` for a small one's height. Never a CSS `scale` or `zoom` to get under it: YouTube counts what is seen.
  - **An iPad gives a whole pinch to the page under its FIRST finger** (measured in the Simulator, iOS 27.2). Begun on the picture it is
    YouTube's and nothing of it is heard here, and no layer may be laid over the picture to hear it. Begun on the strip or the
    gold edge, both fingers come here, wherever the second is. So the edge stays, toward the middle of the page, 20 points wide
    from 222 up, and the pinch begins there or on the strip; on the smallest, on the strip alone.
  - **A finger on the page just before the one on the window** (120 ms, 100 points) joins it: `setPointerCapture`
    takes it from the page, whose `end` drops a finger's line or turn at a lost hold. The page strip and the piano hear no such thing: they are told it was cancelled. Two in one and the same instant come as one on each, in
    either order (Chrome hides a break there: only the iPad Simulator showed it). With one on the picture in that instant the iPad may give both to YouTube. Two fingers on the page are the page's. A new first finger clears what was heard before.
  - **The next finger on the page is heard on `window`, never by a layer over the page**: with one, a hand that rested on the window took the
    Pencil's lines, and nothing said so. While a Pencil writes, and `PALM_MS` after, no finger moves, sizes or presses anything
    (`writes`), and what one had begun is let go (`wrote`) and counted no more, also where the Pencil is on the window: a new handle asks the same,
    after `preventDefault()`, or a palm gives it the keys and a pedal sizes the window. A third finger is never put in `fingers`: its lift
    would not be heard, and every touch after it would be the window's.
  - **One width is kept, the one asked for** (`size`, `hub.partReader.tube`, this device only). What is drawn (`room.wide`) is
    the widest up to it with a free corner (`widest`), so a menu or a turn makes it smaller for a while and it comes back. Never
    write `room.wide` back into `size` but from a hand, a key or the button, and asked for larger it never ends smaller than it was
    (`asks`). The large one's height is kept the same way (`asksTall`): a lower screen draws it shorter and keeps what was asked. 0 is never set, and only the handle, its keys or a pinch sets it: until then it goes with the page's width (`fullTall`).
    What went wrong, said above the video, is measured at each width tried (`more`): at today's, the window went to and fro without end.
  - **Nothing is laid out under a hand** that moves it, has the gold edge, or pinches (`lay()` leaves at once): the page under a large one moves at the lift. (Its handle moves the page as it is pulled.) So every such lift ends in `layNow` (in `rest`, before it slides), or what opened meanwhile lies under the video.
  - The narrowest strip holds the grip, YouTube's mark, Minimize, Larger and Close, each 44 wide at least (40 under 222), and 28 tall on the smallest. While something was just said, Minimize
    and Larger are away, button or no button, or the words do not fit.
  - After a change here: `node scripts/reader-sounds.browser-check.mjs --only sizes`, and two fingers in the iPad Simulator.
- **Smaller than the smallest it is a line, and silent** (#reader-tube-line; Grant, 2027-01-02: "shrink to the size of a simple
  audio line player, essentially minimized, just showing the title"). Play, YouTube's mark, the whole name, Close. YouTube
  allows no sound without its picture, so it pauses BEFORE it is drawn (`toLine`), and Play brings the window back and goes on
  (`fromAway`). Never let it play on as a line.
  - It is one more value of `away`, and the SAME box: its frame stays where it is in the page, only `visibility: hidden`. So the drag, the
    corners, the menus and Close are the window's own. The push off a side still leaves its tab: Grant chose that.
  - **Hard to do by accident** (`asksLine`): only a pinch that BEGAN at the smallest makes it; one that brings a larger window down stops at
    the smallest. The strip turns gold when letting go would do it. A key does it at the smallest, not held down. Minimize does it at any size.
  - Its size and corner are not touched: neither `size` nor `big` is written. Its name is on screen only, never stored.
  - It stands clear of notes, the floating pills, the page number with the saved sign (as tall as it is) and a low phone's page strip. With
    too little room it gives them up in that order, one by one: over a pill is better than gone. Never over an arrow: on a phone it stands between them (`--line-in`).
  - **Nothing ends with nothing on the screen**: with no room for the window every Play (its own, the bar's, a row's) leaves
    the line, or the side's tab. Another video chosen from the list leaves the line too, but NOT the tab: with the window off the side and
    no room, nothing shows, and it starts once there is room (`start()` drops the tab). With no room for the line Minimize leaves the window. The strip says "No room for it now" over what is
    there (`full`), and what went wrong or Undo comes back after. The tap's play is forgotten, or the video would start by itself later.
  - The bar keeps an old `play`: it asks `playNow` for today's, and the keys stay on the bar.
  - A key held down does one thing: its repeats on the strip's buttons are swallowed (`onKeyDown`), or they would press what takes the keys next.
  - A new name given in the list reaches it through `named`.
- **The frame is never moved in the page tree.** Moved, a frame loads again
  and stops. Another video goes into the same frame.
- **The way to YouTube is a real link, never `window.open`** (#tube-link). In
  a Home Screen app a window opened by script stays blank over the reader once
  the YouTube app has the video (WebKit 199029). YouTube's own "Watch on
  YouTube" does that and we cannot close its window: the X at its top left
  does. Test a way out of the Hub as an installed app, never in a Safari tab.
- **No script of YouTube's runs in the Hub's page.** `steer()` sends the
  frame messages. They are not documented, so YouTube's own buttons stay on
  the video. Only `https://www.youtube-nocookie.com` is written to or heard.
- **`pause()` counts as paused at once.** Told "still playing" after a pause,
  the window would pause it again without end while it is pushed off.
- **A player page says hello once, and the page before it may answer first**:
  `steer()` knocks until the new one has loaded, tells it everything again at
  each hello, and never loads a second page while one is on its way. Errors
  are asked for (`addEventListener`), or only the first video's is told; one
  names no video, so a late one is cleared by "cued" or "playing".
- **Out of sight is one thing** (`hidden`): concert mode, a sheet over it,
  closed with its frame kept, or pushed off. A new way to hide it goes there,
  or something plays unseen. After concert mode it waits for a tap.
- **One thing sounds at a time** (`soundsNow` in `takePlayer.ts`): the window
  takes its turn there, also when YouTube's own button starts it, and stops
  when the microphone opens.
- **A video found by search has the player bar too** (#reader-found-video): `found` hands it to `ReaderSounds`, which
  opens it with nothing awaited before `play()`, since this is still the tap. Adding it comes after, as before. It is known
  there by the video (`isIt`), so the row it becomes is shown as the one that is loaded. Its title is only shown, never stored.
- **It stands clear of what the reader has at the foot** (the foot, the page
  strip, the piano, and the floating pills where the reader is 900 points
  tall), read by class name from the reader's own children. Rename one and it
  covers it. While the bars are away (`data-bars="off"`) it stays where it
  was: a large one that moved would move the page (#reader-still). At the
  sides it uses `--rd-l` and `--rd-r` (#reader-notch).
- **It never covers what is open** (`lay()` measures, `standsAt()` decides):
  menus, cards, the marking tools and their trays, the row over them, the
  piano and its cards, notes with their buttons, and Crop, which has the whole
  screen. Its tab, when it is put away, keeps off menus too. It takes a free corner, or with none it is out of sight and paused.
  A tool's card (`data-tool`) under it is made shorter (`--tube-cap`), no
  shorter than `CARD_LEAST`. Not a finished take's, which stands in the middle (#reader-rec-screen):
  the window steps aside for that one. A new thing that opens over the page is one
  of those class names, or it is added to `lay()`.
  A note alone never keeps a video away: with no room clear of it, the
  window lies over the note. (Under the row over the marking tools on a
  phone held sideways there may be no room for either, and then it goes.)
- **Its grip and its pull handle have `touch-action: none` of their own**, or
  an iPad ends the drag part way (#reader-ink-ipad). The list of videos has
  none, so a finger scrolls it. Chrome shows neither: check in the iPad
  Simulator, where the window works though YouTube plays nothing.
- **A sheet slides up as it opens** (#reader-search-slide; 330 ms, none with reduced motion), and goes at once. The layer is
  `overflow: clip`, never only `hidden`: the keys go into the sheet while it is still below the screen, and that would scroll it.
- **On a phone the list of recordings goes when a video is asked to play**
  (`clearTheWay()`): the timeline, the page strip and the list leave the window
  no corner, so it would be hidden and paused with nothing said. In the same
  tap, before `play()`, or YouTube may refuse to start. "Bring the video back"
  does the same. A phone on its side counts between its notches. A tablet keeps
  the list where the window has a place, and a large one on its side has none (the list needs `CARD_LEAST`): then it goes too, also as Larger is pressed or a
  large one is made taller (`setTall`).
- **Put away it is never large** (`&& !away`, drawn and measured alike): the
  score beside it may go meanwhile, and a large window has no way back in.
- **A large window's room (`onRoom`) changes only when its own size does**: not
  for a sheet, a card, or marking, or the page jumps (#reader-still). It has no
  large size beside a score, and the metronome's green frame starts under it.
- **The keys go somewhere** after Close and "Bring the video back": never left
  on the page's body, where a pedal does nothing.
- **Asked once before anything reaches YouTube**, for each person on a device
  (`hub.youtubeAgreed` holds the owner's id, and `clearParts()` drops it at
  sign-out). Its words and the privacy
  page's are the ones Grant approved (2026-12-31), pinned word for word in
  `youtubePlayer.selfcheck.ts`. A change to them, or to what the code keeps or
  sends, goes to him first.
- **The page policy names two addresses and AISO's build alone has them**:
  the player's `/embed/` and `https://i.ytimg.com` for the pictures.
  `csp.selfcheck.mjs` fails AISO without them and any other build with them.
- **The key never leaves the server** (`YOUTUBE_API_KEY`, a function secret).
  With the secret missing the deploy fails for EVERY AISO function, so it is
  stored first.
- **100 searches a day is Google's limit for the whole orchestra**: 10 a
  person, and an answer is shared for a day. A pasted link costs no search
  and has its own limit. A question Google never counted (no connection, a
  refused key) gives its place back. Search runs on Search, never while typing.
- **What is kept**: the answer under a scrambled key with no words and no
  person, and the day's counts. Both are deleted within about a week, under
  YouTube's 30 days. Never store a title, a picture or a channel with a
  recording: its `name` is the person's own, and empty until they give one.
- **One tap on a result plays it AND adds it to the piece** (Grant,
  2026-12-31: "just tapping on the title or the picture ... should add it to
  the list permanently"). Nothing asks for a name. Play comes first, inside
  the tap; adding follows and may fail, and then the strip says so. The plus
  adds without playing. One that is not added once its window or its sheet is
  gone is told of in the list (`missed`). `recBegin` adds no video twice to a piece (`had`), so
  two taps or two devices cannot either. What is said of it stands in the
  strip, in the grip's own place: a line more would make the window taller, and
  a phone may have no corner for it then.
- **YouTube's title is borrowed, never kept with the recording.** YouTube's
  rules (III.E.4.d) let it be kept 30 days at most. The list asks the function
  (`titles`, up to 50 ids, one unit, no search used) and keeps the answer in
  `hub.youtubeTitles` on the device: asked again after three days, never shown
  or kept past a week (`videoTitles.ts`; AuthGate drops old ones at each start,
  sign-out all of them). The server keeps none. An id the answer leaves out was
  removed or made private: the row stays and says so. The question names nobody
  and goes out from our server, and still none is asked about a video shared with
  a person who has not agreed (`agreed()`, or a video of their own): the privacy
  page says nothing goes to YouTube before. Such a row is "YouTube video" and its
  date. The list shows no picture: a picture comes from YouTube itself.
- A refusal is a 4xx: `call()` shows the words of those and no others.
- Nothing of it shows in concert mode (`aside`), and the keys come back to the
  reader after a touch on the video, or a page-turn pedal would stop working.

Pinned in `youtubePlayer.selfcheck.ts`, `youtubeSearch.selfcheck.ts`,
`passwordSetup.selfcheck.ts` and `csp.selfcheck.mjs`; the limits and refusals
proved in `scripts/youtube-search.emulator-check.mjs`. To see it: `VITE_ORG=aiso
VITE_FIXTURES=1`, open a part, the note sign, "Find on YouTube".
