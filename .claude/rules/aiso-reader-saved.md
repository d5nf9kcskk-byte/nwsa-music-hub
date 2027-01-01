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
- **Five states**: Saved, Saving…, Waiting for a signal, Not saved yet (online, nothing heard for `SLOW_MS`), and "Some of it was
  not saved", a button that stays until it is read (`forgetLost`). A field is lost only when the Hub still lacks it a second later, the
  store being empty; in a memory tab it is never called lost. A newer write here to the same field takes an older note's place.
- A write takes the place of older notes of the same field, of what is inside it and of what it is inside (`overlaps`): a mark made and
  rubbed out offline leaves one thing to look for. Never from a memory tab: the older write may yet be sent over it.
- Known limit: what was taken while our note was still here, and changed on ANOTHER device before this one looked, reads as
  lost (a mark moved there, a list saved there). That says "look", which is the safe side.
- **It is there with the bars only**: in the top holder (`data-at="top"`), so not while marking, not in concert mode, and nothing listens
  for it under the pen. With the score above the part (portrait) the holder is away, and so is the sign. It takes no touch but
  for its button, moves nothing, and has no motion. The standalone reader has none and keeps no notes.

Pinned in `saved.selfcheck.ts` (each state, each guard broken once). After a change run `node scripts/reader-saved.browser-check.mjs`:
the real store over the emulator, and the sign at five sizes.
