---
paths:
  - "src/director/personnel/**"
  - "functions/src/sheet*.ts"
  - "functions/src/equipmentTally.ts"
  - "src/shared/sheetQuiet.ts"
  - "src/shared/memberView.ts"
  - "scripts/aiso-*.mjs"
  - "scripts/sheet-*.mjs"
  - "docs/aiso-sheet-sync.gs"
---

# AISO personnel, sheet sync and after-concert cleanup (2 of 2)

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## After a concert: save a copy, then clear (Dec 2026, #aiso-retention, personnel orgs)

Grant's call, 2026-12-06, changed 2026-12-11 for the 1099s ("Yes, keep
them"). `scripts/aiso-after-concert.mjs` (*AISO after-concert cleanup*
workflow, `--through <last concert date>`, optional `--1099s-filed <year>`)
is the ONE place player data leaves the Hub. Preview by default; `--apply`
saves the copy first and deletes only after reading it back.
`aisymphony-hub` only.

- **A player's own marks on parts are kept** (#reader-markings). The run
  deletes `markings/<player>/...` (marks, and settings for a part) only once that player's roster
  row is gone (removed by a run, or deleted in the app) AND the newest of them is over `KEEP_MARKS_DAYS` (400) old (#reader-retention): do not make it delete with the row again, and do not let a mark with no time on it count as old; `partFetches/<player>` goes with the row at once; staff marks (`staff:<uid>`) are never deleted here.
- **The copy lives in the project's own Storage** (`exports/`, which no rule
  matches, so only the console opens it): every contract and payment (kept
  four years for taxes), the roll, and the roster with email, phone, W-9
  status and union local. Never in this repo or an Actions artifact, and the
  log prints counts only (personnel ids can be name slugs).
- **Kept until the year's 1099s are filed.** AISO pays contractors and sends
  1099-NEC forms by Jan 31. A contract stays while any payment on it falls in
  a year not marked filed, or while it is not Void and not paid in full
  (payments reaching `contractTotalCents`, the sheet's and the Personnel
  card's own test, so part paid is kept); its payments stay with it. Such a
  contract on a finished concert holds that concert's tab open, and the run's
  log says how many, and to pay or void them. "Filed" is `--1099s-filed YYYY` (that year and every year
  before), given on a run after filing, NEVER guessed from the date; it is
  refused for this year or later. Anyone the Hub still holds a contract or a
  payment for keeps their roster row, email and mailing address. An Inactive
  player kept for a 1099 loses only their sign-in entry, account and
  emergency and pay fields.
- **A season contract with no end date (none, or blank) is never deleted**,
  nor its payments. "Done" for a season contract means a real end date on or
  before `--through`.
- **The date is bounded**: `--through` after today (Georgia) or more than 7
  days after the last concert on or before it is refused, so a typed year
  deletes nothing.
- **A concert's sheet tab is never emptied** (#aiso-personnel step 4 syncs it
  both ways). A finished concert stays open, its tab linked and its
  concertPersonnel and every contract that calls it kept, until all of those
  contracts can go. Then the cleanup deletes its `sheetLinks` entry FIRST,
  waits until no pass holds `signInLocks/sheet__<linkId>`, deletes its
  `sheetState`, and only then the rest. No pass writes that tab again. Proved
  in `sheet-push.emulator-proof.mjs` §14.
- **Deleted**: settled contracts and their payments; the roll of finished
  services; concertPersonnel of closed concerts; office messages, requests,
  broadcast records and finished mail up to the date; emergency contacts and
  pay method/handle of every kept player, and the address of anyone the Hub
  holds no contract or payment for; Inactive players whole when nothing is
  kept for them. An Inactive player still on a concert to come is held back
  whole. Also Contact form messages (`parentMessages`) up to the date,
  one-at-a-time sign-in claims (`signInLocks`) older than a day, and every
  kept player's `contacts.extra`. A player request still waiting, or about a
  service still to come, is kept. A removed player's sign-in account is
  deleted before their `passwordSetup`, `loginEvents`, `activityLog` and
  `directors` entry (`applyPlan`'s `deleteAccounts`), so a failed account
  delete keeps all of them for the next run; `auth/user-not-found` counts as
  deleted. Every Inactive player's `pushSubscriptions` records go when the
  run removes their sign-in (read by `personnelId`, deleted after the
  accounts and before the entries).
- **Kept**: Contracted and Sub list players and their sign-ins, music, parts,
  events, chat links. Its `--selfcheck` pins all of it.

