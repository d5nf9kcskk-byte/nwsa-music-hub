---
paths:
  - "src/shared/history*.ts"
  - "src/director/history*.ts"
  - "src/director/history/**"
  - "functions/src/history*.ts"
  - "functions/src/personnelIndex.ts"
  - "src/director/hooks/useActivityLog.ts"
  - "scripts/history.emulator-check.mjs"
---

# AISO history: who did what, and what it said before (#history)

Grant, 2027-01-01: "make sure that every tap (including taking a role and
creating contracts, etc.), anything that's done, especially on the admin side,
is tracked: who is doing it and when, so that we can always trace back to where
a problem may have started." A roll mark made by one tap and later cleared had
left no trace. Personnel builds only; the school has none of it.

- **Every change is recorded by the server**, not by the screens: two 1st gen
  triggers (`functions/src/historyTriggers.ts`) see every document one or two
  collections deep and write one `history` row: what it said before and after,
  deletes included. A new screen needs nothing. Do not "add a history call" to
  a save.
- **Who did it is a signed note in the SAME commit.** A trigger is not told who
  saved. In the browser, `vite.config.ts` gives every `firebase/firestore`
  import `src/director/historyStamp.ts` in its place, which adds a `historyWho`
  note to each save; the rules let an account sign only as itself, now. In the
  functions, `stampWrites` does the same from `as()` / `actingAs()`. Never
  import `@firebase/firestore` or `firebase/firestore/lite` anywhere else, and
  never use a bulk writer. A function that finds out who is asking calls
  `actingAs(email)`.
- **The note never costs the save.** A refused note is dropped and the save
  sent again; its row says "No name came with this". A note no row answered
  becomes a row that says the details did not arrive (`sweep`), but only when
  the record still stands as of that commit: a save that changed nothing is no
  loss. A batch of more than 18 documents that each cost the rules a lookup
  can have its note refused; the app sends 15 at a time.
- **The name on a line is the Hub's own** (`directors/<email>`), never the one
  the browser sent, and a player's line never lands in another record's
  history. Keep both: anybody signed in may add an `activityLog` line.
- **The view-only level (`executive`) signs no note** and its `activityLog`
  line says only what it can do (opened, printed, saved a file, copied, shared,
  mail, sign out). A new word it needs is named `<thing>.open` or added in
  `scripts/gate-rules.mjs`.
- **The Hub, the sheet and the cleanup are never a person**: `by` is `hub`,
  `sheet`, `cleanup`, or `unknown` (the Firebase console, a script).
- **A Send of shared marks is one row** (the writer's own log,
  `partLayers/<part>/pages/[os]0_<writer>`), never its pages.
- **A card that prints in plain Node** (`PlayerCard`, `ContractSheet`) takes
  its history as the `history` prop and is said to be opened by `RecordOpened`
  beside it: importing either there breaks `contractSheet.selfcheck.tsx`.
- **A new collection is decided in `src/shared/history.ts`**: `RECORDED` (its
  kind, its words, its player), or `IGNORED` with the reason. Until then it is
  recorded by field names with no values, and the self-check fails.
- **Never kept**: passwords, tokens, links that let somebody in, the words of a
  message or a request, addresses, emergency contacts, pay handles (`only`,
  `hush`, `SECRET`). A new private field on a recorded collection goes there in
  the same change.
- **Nobody writes, changes or deletes a row from the app**, the Owner included,
  and only the Owner reads them. Never loosen either rule.
- **No flood**: pen strokes, page turns, read stamps, counters and the sheet's
  heartbeat are `IGNORED` or `quiet`. A stamp the Hub moves by itself on a
  recorded record goes in that record's `quiet`. What is recorded and still
  says nothing is left out as it is drawn: a device's alerts record, renewed
  each time the Hub opens, is a pair `withoutRenewals` drops, and the same act
  over and over by one person is one line with a count (`folded`).
- **What changes no record is caught at the browser** (`historyOut.ts`): print,
  share, copy, download, mail link. A print from a window or frame dispatches
  `hub:print` beside it. A screen is said by `ScreenOpened`, a card by
  `useOpened`. On a player's own page the name of what was printed or saved is
  not kept: their library is theirs alone. The sentence still says what was
  done (`DID_OWN`).
- **The screen asks by one field** (`t.<tag>`, each row's time under each tag),
  so there is no index to deploy. Two fields would need one.
- **The sentence says it; the lines under it say only what it did not**
  (`worthALine`): no hushed field on a new or deleted record, no stamp of the
  Hub's own. A list field is words a person would use (a posted part by its
  name), never the stored keys; `partsSaid` reads the rows kept before that.
- **400 days** (`KEEP_DAYS`): `expireAt` with a TTL policy, and the
  after-concert cleanup deletes what is older either way. The privacy page says
  the same number and what is kept: change them together.

Pinned in `src/shared/history.selfcheck.ts`; proved on the real rules and
functions in `scripts/history.emulator-check.mjs` (rules-checks.yml).
