# AISO: a doubler's parts, and giving a part to a player (plan, 2026-11-29)

Status: BUILT 2026-11-30 (steps 1 to 3 on `claude/aiso`), not deployed.
Grant's answers to the questions at the end are folded in under "Grant's
answers". As built: the arithmetic module is `personnel/partAssignment.ts`
(not `partsView.ts`: macOS cannot hold it beside `PartsView.tsx`), and
`partsForPlayer(parts, seats, changes)` takes the piece's changes as
`{ label, mine }` rather than the raw holders.

Org: AISO (Atlanta International Symphony Orchestra), Firebase project
`aisymphony-hub`, work branch `claude/aiso`. Built on 8949413 (doubling and
cartage, live 2026-11-29).

## What Grant asked for

1. A player who doubles should see the parts for their second section on
   their own page. Today "My parts" shows only the parts that match their
   roster section.
2. Staff should be able to give a specific part to a specific player on each
   piece, for one concert. His examples: "On one piece first and second
   clarinet may switch, maybe on another piece the 3rd trumpet covers 1st."
3. Where it belongs: inside the Personnel screen, or a new area for the
   personnel manager and the conductor (seating, part assignment and so on).

## What is there today (read 2026-11-29)

- Parts are files at `members/parts/<pieceId>/<file>`, listed on the piece
  card as `RepertoirePiece.memberParts` (`{ label, role, path, sha256 }`,
  written by `scripts/ingest-bottega-set.mjs`). `storage.rules`: any member or
  staff may read any part; no client writes.
- Which parts are a player's is `partIsMine(part, me)` in
  `src/shared/memberView.ts` (word match of the part label against section,
  instrument and seat). Its own comment admits the ceiling: "Contrabassoon" vs
  "Bassoon 3" or "Cor anglais" vs "English horn" never match, "give those
  players their part by hand until a real alias list exists". There is no way
  to do that by hand yet. Item 2 is that way.
- The player's page (`src/director/member/MemberApp.tsx`) works out "My parts"
  in the BROWSER: pieces on their coming calls, filtered by
  `partIsMine(part, person)` with their roster row only. It cannot see
  doubles, because doubles live on `concertPersonnel/{eventId}` and that
  document is staff-only (`isStaff()` = owner or director). It also holds
  `saidYes` for everyone, so a member read on it is out.
- `memberHome` (`functions/src/personnelIndex.ts`) hands the player their own
  roster row, contracts and payments through the pinned allowlists in
  `memberView.ts`. It does not read `concertPersonnel` today.
- The staff player card's Parts tab already shows both sections: in
  `PersonnelManager.tsx` it runs `partsFor()` (`concertRoster.ts`) once for
  the roster seat and once per double. So the logic exists; it is just on the
  staff side only.
- The school's seating charts (`seatingCharts`, `src/director/seating/`,
  `src/shared/concertRosters.ts`) are keyed by STUDENT id and by ensemble, and
  their job is the printed program's roster page. They cannot be reused for
  AISO players (personnel ids, contracts decide who is on a concert). What
  carries over is the idea in `concertRosters.ts`: one answer for the whole
  concert, with a per-work exception stored only where it differs. And
  `scoreOrderRank()` for ordering parts and sections.

## Recommendation: where it goes

**Extend Personnel. Add a "Parts" view to the concert, beside the section
cards.** No new top-level area, for now.

Why:
- It is the same concert, the same people and the same document
  (`concertPersonnel`). Personnel already loads the concert, its contracts,
  its doubles, its pieces (`useRepertoire`) and its seat numbers. A second
  area would load all of that again behind a second concert picker.
- Seating already lives there: the seat numbers on the section cards ARE the
  seating, and "Also plays in" is already there.
- A new area means a new nav row in two hand-written navs (#one-nav) and a
  new role decision, for a screen two people use.
- The view is one toggle on the concert: "Players | Parts". The Parts view
  lists each piece on the concert in program order; under each piece, its
  parts in score order, each with who gets it. Tapping a part opens a short
  sheet: tick the players who get it on this piece. "Back to the usual"
  removes the change. That is the few-real-options bar (one decision per
  sheet).

Who gets it: Owner and Director, the people who already have Personnel.

The conductor: there is no conductor role. Roles are a closed set
(`isKnownRole()`, `honouredSignIn()` in three places, the member arm), and
the AISO Hub has only Owner, Director and member. Today a conductor who
needs this would be a Director, and a Director sees every fee on the Pay tab.
If the conductor must NOT see pay, that is a real new role (a "Library"
role: parts and seating, no pay tier) and a plan of its own: rules for each
collection it may touch, the `isKnownRole()` change, the emulator suites,
and a Parts screen that does not load contracts. That is the point at which a
separate "Seating & Parts" area makes sense, because it is the screen that
role would see. Not before. See question 2.

## The data model

### Seats (already stored, item 1)

`concertPersonnel.doubles` (`{ personnelId, n, section, seat? }`) plus the
roster row's own section and seat. Nothing new is stored for item 1.

### Part changes (new, item 2)

One new key on the same document:

```
concertPersonnel/{eventId}.partHolders?: {
  pieceId: string;
  label: string;          // the part's label, as on the piece card
  personnelIds: string[]; // who plays it on this piece at this concert; [] = nobody
}[]
```

Each entry says "on this concert, this piece's part goes to exactly these
people". It REPLACES the usual holders of that one part; every other part
keeps the usual answer. Absent key or no entry = today's behaviour, so every
concert that never uses this stays exactly as it is.

Why by PART and not by player:
- It is how the conductor says it: "who is on first clarinet in the
  Mozart". Clarinets switching is two entries (Clarinet 1 to B, Clarinet 2 to
  A). Third trumpet covering first is one entry (Trumpet 1 to the third
  player); the third player keeps Trumpet 3 as well unless Trumpet 3 also gets
  an entry, which is right for a cover where the 3rd still plays their own
  part elsewhere, and one more tap when it is not.
- It fixes the `partIsMine` ceiling for free: a Contrabassoon part nobody
  matches is given to the player who plays it.
- Shared parts (Horn 3-4) take two names. Reduced strings on one piece are a
  shorter list on the Violin 1 part. A player who sits a piece out simply
  holds no part on it.

Why `label` and not the file path: the label is what staff see and what the
Bottega manifest carries; a re-ingest that renames a file keeps the label.
If a part's label disappears from the card (the set was replaced), the entry
is shown on the Parts view as "a change for a part this piece no longer has"
with Remove, never silently applied to something else.

Who is ON the concert stays the contracts (`calledIds()`). An entry naming
someone with no live contract on this concert is ignored by the resolver and
shown on the Parts view as "not on this concert". Giving someone a part
never adds them to a concert and never writes a contract.

### The ONE answer: `partsForPlayer()`

A new pure function beside `partIsMine` in `src/shared/memberView.ts` (that
file stays zero-import, because the function bundle loads it):

```
partsForPlayer(parts, pieceId, seats, holders, personnelId) -> parts
  for each part of the piece (not the score):
    entry = holders for (pieceId, part.label)
    entry ? entry says me
          : partIsMine(part, seat) for ANY of my seats on this concert
```

`seats` = the roster seat plus this concert's doubles. Every caller uses it:
the player's page, the staff player card (replacing the two-pass `partsFor`
call in `PersonnelManager.tsx`), and the Parts view's "who gets it" column
(run once per player). One answer, so the card a staff member looks at and
the page the player opens cannot disagree.

## What players see

- **The projection stays an allowlist.** `memberView()` gains two lists,
  each with its own pinned key list in `memberView.ts`, and each filtered to
  `personnelId` AGAIN inside `memberView()` like every other list:
  - `seats`: `{ eventId, section, seat }`, from this player's own `doubles`
    entries only. `MEMBER_SEAT_KEYS`.
  - `partChanges`: `{ eventId, pieceId, label, mine }`, one per `partHolders`
    entry, where `mine` is a true/false the function works out. The other
    players' ids never leave the function. `MEMBER_PART_CHANGE_KEYS`.
  - `saidYes`, `sections`, other people's doubles: never projected.
- **`memberHome` reads `concertPersonnel`** with the Admin SDK and passes the
  docs to `memberView()`. ponytail: it reads the whole collection (an
  orchestra's season is a few dozen concert docs) and filters in the pure
  function; scope it by date if it ever grows past a few hundred.
- **Parts storage does not change.** Still `members/parts/...`, still any
  member or staff, still no client writes, still opened by `getBlob` into the
  in-app reader and kept in `hub-member-parts` until sign-out. A part given by
  hand opens exactly like a matched one.
- On the player's page, a part that is theirs only because of a change shows
  a small note ("Assigned for this concert"), and a doubled section's parts
  sit under a line naming that section. See question 4 for whether players
  are also told by email.

### Can the doubler fix ship first, alone? Yes.

Item 1 is: `seats` in the projection, `memberHome` reading
`concertPersonnel`, `partsForPlayer()` with no holders yet, and MemberApp
calling it. No rules change (the function reads with the Admin SDK; the
member still has no read on `concertPersonnel`). No new staff screen. It
needs a functions deploy and a site publish for AISO, each on Grant's yes.

## Rules changes and the checks to extend

Item 1: none.

Item 2: one clause, in the existing `/concertPersonnel/{eventId}` match in
`firestore.rules`:
- add `'partHolders'` to the `hasOnly([...])` key list;
- `partHolders is list && size() <= 600` (rules cannot reach inside a list's
  maps, the same limit `sections` and `doubles` live with; the app writes the
  shape and the function re-checks it before projecting);
- read stays `isStaff()`. No member read, no new collection.

Then, in the same change:
- `node scripts/gate-rules.mjs` to regenerate `firestore.aiso.rules`, and
  `node scripts/gate-rules.mjs --check` clean (otherwise AISO deploys the old
  rules);
- `scripts/personnel-rules.emulator-check.mjs`: staff saves `partHolders`;
  a member, an unlisted Google account and a signed-out visitor are refused
  read and write; a 601-entry list is refused; an unknown key is still
  refused;
- `scripts/rules-verdicts.emulator-check.mjs` record on main, compare on the
  branch: 0 verdicts moved for the school (`firestore.rules` is the school's
  file too and auto-deploys to `nwsa-hub` when it reaches `main`;
  `concertPersonnel` holds nothing at the school, so nothing should move);
- `scripts/member-sign-in.emulator-proof.mjs`: `memberHome` returns this
  player's seats and part changes, never another player's id, never
  `saidYes`.

## The Google Sheet

**Recommendation: Hub-only.** Do not sync part changes to the sheet.

- The sheet's tabs are one row per seat with pay and status. A part change
  is per PIECE, so it is a grid (players by pieces), a different shape from
  every tab the sync knows. It would be a new adapter kind, a new three-way
  base, and new refusal rules, for information the personnel manager does not
  keep in the sheet today (as far as this repo knows; see question 3).
- The sheet's job is booking and pay. Parts are the conductor's and
  librarian's, and they work in the Hub, where the player reads them.
- The doubles already sync both ways, so item 1 needs nothing on the sheet:
  a second seat typed in the sheet reaches `concertPersonnel.doubles` and
  from there the player's parts.

If Grant wants it in the sheet later, the cheap version is one-way and
read-only: a "Parts" tab the Hub writes and never reads.

## Constraints this plan keeps

- **The school's build and functions bundle stay byte-identical.**
  `memberView.ts` reaches only the personnel bundle (`personnelIndex.ts`) and
  two personnel-only client modules (`MemberApp`, `concertRoster`), both
  behind `__ORG_PERSONNEL__`. The Parts view lives inside the lazy
  `PersonnelManager` chunk. Each step: build NWSA twice with no `VITE_ORG`,
  same `[sw-precache]` hash as before the change, `grep -ri asyo dist/`
  empty; `npm run build` in `functions/` gives the same `lib/index.js`.
- **No real names, emails or fees** in code, fixtures, self-checks, docs or
  commits. Fixtures and checks use made-up players ("Pat Example", "Robin
  Sample") with `@example.org` addresses and round made-up fees.
- **Never read the real AISO workbook.** Nothing here touches the sheet. A
  live trial, if Grant wants one, uses a throwaway concert and made-up rows,
  as the doubling trial did, and cleans up after.
- **Who is on the concert = contracts.** Untouched.
- **AISO deploys only from a tree rebased on `origin/claude/aiso`**, with the
  AISO steps in `docs/aiso-setup.md`, never `firebase.json`. Each deploy and
  each site publish needs Grant's explicit yes.

## Steps, in shipping order

**Step 1. A doubler sees both sections' parts** (can ship alone).
- `partsForPlayer()` in `memberView.ts`; `MEMBER_SEAT_KEYS`; `seats` in
  `memberView()`; `memberHome` reads `concertPersonnel`; MemberApp uses
  `partsForPlayer()` with the player's seats for each call; a doubled
  section's parts under a line naming it. Staff card switches to the same
  function. Fixtures: the second flute also plays Piccolo on one fixture
  concert.
- Check: `memberView.selfcheck.ts` gains: a doubler gets both sections'
  parts; a non-doubler's result is exactly the old `partIsMine` answer on
  every fixture part (the old formula kept verbatim as the reference, the
  `studentDay` pattern); `seats` carries only this player's doubles and only
  the three keys; another player's double never appears. Break each one by
  hand once to see it fail. Then `member-sign-in.emulator-proof.mjs` for
  `memberHome`. NWSA byte-identical check.
- Ship: AISO functions deploy + site publish, on Grant's yes. Verify on a
  phone with a made-up doubler, then delete the made-up rows.

**Step 2. Part changes are stored and honoured** (no screen yet).
- `partHolders` type in `types.ts`, the rules clause, `gate-rules.mjs`,
  `partChanges` in the projection, `holders` in `partsForPlayer()`.
- Check: `memberView.selfcheck.ts`: clarinets switched (each gets the
  other's part only); 3rd covers 1st (3rd gets both, 1st gets neither unless
  listed); an entry for someone not on the concert does nothing; an entry
  for a vanished label does nothing; `[]` gives nobody the part; no other
  player's id in `partChanges`. Emulator: `personnel-rules` cases above,
  `rules-verdicts` compare 0 moved, `memberHome` proof.
- Ship: rules + functions together (the function reads a key the rules must
  allow staff to write), on Grant's yes.

**Step 3. The Parts view in Personnel.**
- "Players | Parts" on the concert; per piece, per part, who gets it; the
  tick-the-players sheet; "Back to the usual"; the two warnings (vanished
  label, not on this concert). Writes through the same hook that writes
  `doubles`, batched like the rest of `concertPersonnel`. In-memory edits in
  the fixture build through `fixtureWrites.ts` (inside the Personnel chunk,
  never the shared hooks: that moved the NWSA build once).
- Check: a `partsView` self-check for the screen's arithmetic (parts in score
  order, "usual" vs "changed", the warnings) and a look at 390px and at
  1024px+ in the fixture build, both themes (#one-nav). NWSA byte-identical.
- Ship: site publish, on Grant's yes. A What's New entry for AISO staff.

**Later, only if Grant says so:** a conductor role without pay (its own plan),
and a read-only Parts tab on the sheet.

## Questions for Grant (one round)

1. Where should this live: inside Personnel (a "Parts" view on each concert,
   recommended), or a new area of its own?
2. Who will hand out parts besides you and the personnel manager? If the
   conductor will, is it fine for them to see what players are paid?
3. Should part changes appear in the Google Sheet, or stay in the Hub only
   (recommended)?
4. When a player's part changes, should they be told by email as well, or is
   a note on their page enough (recommended)?

## Grant's answers

Asked 2026-11-29. All four went with the recommendation:

1. **Inside Personnel.** A "Parts" view on each concert. No new menu area.
2. **Just Grant and the personnel manager for now** (Owner and Director).
   No conductor role and no new kind of sign-in. A conductor without pay
   stays in "Later, only if Grant says so".
3. **Hub only.** Nothing about part changes goes to the Google Sheet.
4. **A note on the player's page** ("Assigned for this concert"). No email.

So the plan above stands as written: Step 1 (the doubler fix) can go first
on its own, then Step 2 (store and honour part changes), then Step 3 (the
Parts view). Each deploy and site publish still needs Grant's yes.
