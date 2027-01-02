# A player's own takes in the reader

Stage 1, 2026-12-30: the store, the recorder, speed and pitch, the two cards. Stage 2, the same
day: naming, sharing, deleting, sign-out, the takes in the reader's one list of recordings, and its
Record button. The rules to keep are in `.claude/rules/aiso-reader-takes.md`.

Record is the red ring in the player bar, there from the start as in Newzik, and at the top of the list.

## The parts

| File (in `src/director/member/`) | What it does |
| --- | --- |
| `takeStore.ts` | Takes on this device, by the address signed in with and by piece |
| `recorder.ts` | The microphone, the count, the recording, and every way it can end |
| `takePlayer.ts`, `useTakePlayer.ts` | Playing at another speed and another pitch |
| `RecorderCard.tsx`, `PitchCard.tsx` | Recording one take and naming it; the speed and pitch sliders. `ReaderTools` shows it as the tool `takes` |
| `ReaderSounds.tsx`, `PlayerBar.tsx` | Not of this feature: the list of recordings and the player bar, which hold the takes too |
| `takesAtSignOut.ts` | The question at sign-out, and the deleting after it |

## Which pitch library

Two were measured on 2026-12-30 in Chrome 159, on a held chord made by a program and on a
short piece of a real orchestra (kept on the computer that ran it, not here). Numbers only:
nobody has listened yet.

Sound between the notes of the held chord, in decibels. Lower is cleaner.

| Speed and half steps | Signalsmith Stretch (MIT, 114 kB) | SoundTouch (MPL-2.0, 73 kB) |
| --- | --- | --- |
| 1x, 3 up | -32.6 | -10.1 |
| 1x, 3 down | -25.5 | -19.6 |
| 0.75x | -29.2 | -6.4 |
| 0.5x | -27.7 | -3.1 |
| 0.5x, 3 up | -28.4 | -2.7 |
| 0.25x, 3 down / 0 / 3 up | -26.9 / -27.8 / -28.6 | -0.4 / +0.5 / +1.2 |
| 2x, 3 up / 3 down / 0 | -27.1 / -25.9 / -24.6 | -8.3 / -6.3 / -9.4 |

On the orchestra, Signalsmith was closer to the original from 0.75x to 2x (2.2 to 3.5 dB
off, against 3.6 to 4.4), the same at 0.5x, and further off at 0.25x (6.3 to 10.3, against
3.9 to 4.3): short, sharp notes go soft there. It used less of the processor in every case
(569 ms against 3,007 ms for 64 seconds of sound). Signalsmith was chosen. Its window grows
as the speed drops (`blockMs`); a fixed 120 ms window was noisy when slowed.

Speed with no pitch change does not use it: the browser's own is good and costs nothing.

## Checks

- `node --experimental-strip-types src/director/member/takes.selfcheck.ts`: the sums, the
  store and every ending, with a made-up recorder. Runs in the self-checks.
- `node scripts/reader-takes.browser-check.mjs`: a real Chrome with a made-up microphone,
  a few minutes, by hand (`--reader` for the reader itself at five sizes, `--signout` for Sign out). It kills the browser in the middle of a take, hides the app,
  takes the microphone away, fills the disk, signs in as somebody else, and measures the
  pitch that comes out.
- `scripts/reader-takes-harness.html`: Record in the player bar, the recorder and the list, on the AISO
  fixtures server, at `/scripts/reader-takes-harness.html?tools` (`?open` for the recorder alone, `?hum`
  for a made-up microphone where the browser has none).

In the iPad simulator (iOS 27.2, Safari, a made-up microphone) the test page recorded,
played at every speed and pitch, recorded again after listening, kept the take when the app
was left, and kept 8 seconds of it when Safari was closed in the middle.

In the iPhone simulator (iOS 27.2, Safari, `?hum`) an earlier drawing of the card recorded, kept a
take over a reload, renamed it above the keyboard and opened the share sheet. The card as it is now
was seen in Chrome only.

## The iPad test (five minutes)

Only a real iPad can say how it sounds, what a phone call does, and whether the Home Screen
app may use the microphone.

1. After this is on the AISO site, open `https://app.aisymphonyorchestra.org/sound-test.html`
   in Safari on the iPad. No sign-in.
2. Share, then Add to Home Screen. Open it from the new icon.
3. Go down the page. Each step says what to tap.
4. At the end, tap "Send what happened". It is text only: no sound is sent.
5. Tap "Delete the test recordings" and take the icon off.

It also tries what the YouTube box needs: whether our own Play button starts a video, and
whether its sound goes on when the box moves. In Chrome both worked. In the simulator the
video took the tap and never finished loading, so the iPad has to answer.

To take the page away again: delete `sound-test.html` and `src/director/member/soundTest.ts`.

## The recording screen (#reader-rec-screen)

After Newzik's. 3, 2, 1 stands large over the music. While a take goes on the top bar and the pills are
away (but the metronome's switch, while it clicks: it hides with the bars, and a tap on the middle of the page brings it back), the strip of pages stays, and the foot is a red clock, REC and Stop. Ended, the page is dimmed and
the take is in the middle: its player, Delete, Redo and Save. It is all in `readerTakes.css`, by the
card's `data-phase`. Two taps still begin a take, where Newzik has one: an iPad records silence unless the
microphone was open before the tap. While they mark, the card stays the small card it was.

## Not done

- No level meter. A microphone that sends nothing at all is noticed and said, during the take
  and after it. Where a device cannot read the take's beginning, a take of three minutes or less is read whole; where
  it can read neither, the card says so, and to listen before keeping it.
- Safari can clear a site not opened for a week when it is used in a tab, not from the Home
  Screen. Not tested here.
- iOS may clear a site's storage under pressure. The recorder asks it not to.
