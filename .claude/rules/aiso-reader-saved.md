---
paths:
  - "src/director/member/saved*"
  - "src/director/member/SavedSign.tsx"
  - "src/director/member/markStore.ts"
  - "scripts/reader-saved*"
---

# The saved sign in the reader (#reader-saved, AISO)

Newzik's sign at the top left of the page: whether what a person wrote is on the Hub. **It never says "Saved" when
something is not.** When in doubt it says less, never more. `saved.ts` decides, `SavedSign.tsx` shows it.

- **It answers for everything this person has waiting on this device**, not the part on the page alone: marks, pictures,
  bookmarks, crops, jumps, smart buttons, half turn lines, their own layers and drafts. What is sent to others (`sendLayers`)
  says so itself, and the pens are not a part's.
- **Every write of these goes through `track`** (`writeMarks` and `writePrefs` in `markStore.ts`). A new write that does
  not is one the sign knows nothing of. A new setting a person places by hand joins `PLACED` in `markStore.ts`; the rest
  of `prefs` (a zoom, a switch) only makes it wait.
- **Firestore's own queue is asked first** (`waitForPendingWrites`): it knows every tab and every earlier visit. It does
  not say that a write was REFUSED, and a tab that lives in memory (`firestoreCache.ts`) cannot see it. So each write not
  settled within a second is noted in `localStorage` (`hub.unsent.<tab>`: where, and a short number for each value, never
  the mark or the words), and what another tab or visit left is read on the Hub itself (`getDocFromServer`) before
  "Saved". Do not count writes in the page instead: that forgets at a reload.
- **Six states**: Saved, Saving…, Waiting for a signal, Not saved yet (online, nothing heard for `SLOW_MS`), the same with "Close the Hub and
  open it again" (`shut`: a tab in memory that has sent all of its own, pictures too, and can never send what the device's store holds), and "Some of it was
  not saved", a button that stays until it is read (`forgetLost`). A field is lost only when the Hub still lacks it a second later, the
  store being empty; in a memory tab it is never called lost. A newer write here to the same field takes an older note's place.
- A write takes the place of older notes of the same field, of what is inside it and of what it is inside (`overlap`): a mark made and
  rubbed out offline leaves one thing to look for. A whole that was refused stays said, though a piece of it was written after (`part`).
  What another tab took out of this tab's note stays out (`kept`), or an old list comes back as lost.
- **A tab in memory takes no note away**, not even one that matches the Hub: what the device's store holds may yet be sent over it.
  What it had taken over such a note is put aside (`hub.unsent.<tab>.`), for the next visit to look for once the older has landed.
- **Only the newest round of questions reads the Hub** (`n !== round`), never one of a sign taken down since (`off`: marking takes it down), one at a time (`busy`), and it is asked again at its end if something
  was written meanwhile. An older round has not waited for the last write, and two that overtake each other never end: the sign stood on
  "Not saved yet" for good, in the real store only. One with no answer for half a minute is not waited for. Something lost and not
  read yet is asked for every half minute, not every three seconds, once nothing else is in doubt.
- **Signing out takes the notes away only when the person agreed to lose what waits**, and the store was really cleared (`forgetUnsent` in `partStore.ts`, called in `AuthGate.tsx`, which may use no localStorage itself). After
  any other sign-out they stay: the note of a refused write is the only word of it. A tab in memory asks that question whenever there is a note, for it cannot see the device's store, which the sign-out empties. A picture that did not go is tried again every half minute while the part is open (`sendWaiting`).
- On a device two people share, one of them agreeing to lose what waits takes the other's notes too (the store that held it is emptied for both).
- Known limits, all but the last on the safe side: where the device's picture list cannot be read at all (its store broken) the sign never gets to Saved; what was taken while our note was still here, and changed on ANOTHER device before this
  one looked, reads as lost; so may a list written in a tab in memory and then again elsewhere. And two tabs in memory, or one and another
  tab, that save the same list in the same moment are as two devices: the last one wins, and neither says so.
- **It is there with the bars only**: in the top holder (`data-at="top"`), so not while marking, not in concert mode, and nothing listens
  for it under the pen. With the score above the part (portrait) the holder is away, and so is the sign. It takes no touch but
  for its button, moves nothing, and has no motion. The standalone reader has none and keeps no notes.

Pinned in `saved.selfcheck.ts` (each state, each guard broken once). After a change run `node scripts/reader-saved.browser-check.mjs`:
the real store over the emulator, and the sign at five sizes.
