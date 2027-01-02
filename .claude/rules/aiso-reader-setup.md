---
paths:
  - "src/director/member/readerSetup.ts"
  - "src/director/member/readerSetup.selfcheck.ts"
  - "src/director/member/readerSettings.ts"
  - "src/director/member/useKeptAgain.ts"
  - "src/director/member/PartReader.tsx"
  - "src/director/member/penDrag.ts"
  - "scripts/reader-pens.browser-check.mjs"
---

# The reader's setup follows the account (#reader-setup)

Grant, 2026-12-31: "When I open the reader, it's the same reader every single time, no matter if I'm looking in the
repertoire, part by part, or the score, or in the music library... how I set it up under my account should always show up
the same for every single view."

- **One doc an account**, `readerSetup/{sign-in account id}`, never the marks' owner id (`staff:<uid>` in the office,
  the roster id on the player page). Every door opens the one `PartReader`, which reads and writes it by itself: a door
  passes nothing, and a new door needs nothing.
- **A new `hub.partReader.*` key is sorted when it is made**: `SETUP_KEYS` in `readerSettings.ts` (it follows the
  account; `split` for a key whose parts change on their own) or `DEVICE` in `readerSetup.selfcheck.ts` (it stays, on
  purpose). The self-check fails on a key in neither. On the device today: where the tools sit, half-page turns, the
  automatic turn's seconds, one-time hints, the open part, the piano, the YouTube window's size.
- **The metronome, the tuner and the tuner's A follow the account** (#reader-tool-settings), `metro` and `tuner` one
  field at a time. A card keeps only what was chosen (`keepChosen`) and says so (`keptWritten`), so it is sent, and an
  untouched setting never takes a time. It reads again what another device sent (`useKeptAgain`, on `CAME_EVENT` only,
  never on a card's or Settings' own write, or a failed write would put a running tempo back). They joined after
  records were kept: once per record (`v: 2`) the metro, tuner and A times are forgotten (an older app noted another
  device's without putting it here) and what the device holds counts as the oldest. An older app kept a whole card
  when one thing was touched, so a metro or tuner value still at its start (`PLAIN`) is older still and covers
  nothing. The pitch pipe's wheel moves to a note chosen elsewhere, or a nudge would write the old one back.
- **The pens' order in the list is the bar's order**, and it is synced. To reorder is to `keepPens` the same pens in a new
  order. When only one device moved a pen since the two agreed, its order stands and what the other added goes at the end;
  when both did, the account's stands (`mergePens`).
- **Any pen can go in any place** (#reader-pen-order; Grant, 2026-12-31: "If I want the highlighter to be first, I should be
  able to"). Hold a pen, then drag it along the row (`penDrag.ts`), or Move left and Move right in its settings, which is
  the way for a keyboard and a screen reader: keep both. The drag moves transforms only, saves once at the drop through `movePen`,
  and never changes the pen in hand. A tap, a second tap and a swipe stay what they were; a palm lifts nothing; a cancel
  puts the pen back. Nothing from the account comes in while a pen is held (`setupBusy`). A pen shown but not saved is
  saved where it is dropped; on a full bar it cannot be moved. After a change, run
  `scripts/reader-pens.browser-check.mjs` and drag one by touch in the iPad Simulator: Safari says `lostpointercapture` as the
  button takes the finger over from its picture, which is not a cancel.
- localStorage stays what the reader draws from. The later change of one item stands. The pens are merged as a list
  against what the two last agreed on (`base`), so both devices' new pens stay and a removed pen does not come back.
- **This device's own save, coming back, is not news** (`own`, `agreed`): it moves `base` and nothing else. Without that, a
  pen removed while the save was on its way came back.
- **A pen changes where it stands** (#reader-pen-copy, 2027-01-01, as Newzik: `tune`, `changedPen`), written or not, and is kept as it
  changes, with no tap on plus. Two pens may be alike (Duplicate), so never look one up by its looks alone: `penPick` is the
  place last taken up and `penIn` says which is in hand; a new way to move, add or take off a pen sets it. With another tool in
  hand a colour repaints no pen. Shapes have a look of their own (`style.sh`, #reader-shape-look): never `tune` a pen from the card. A full bar says so (`BAR_FULL`), and the row scrolls to the pen in
  hand (`inRow`).
- **A new setting is nobody's choice until someone changes it** (`noted`): at its default, in a record that never had it, it takes time 0, or the
  first change of any other setting sent it as new over an Off from another device. One that an older app dropped is put back (`openSetup`).
- Nothing is sent before the Hub has answered, and nothing on screen changes while a stroke is in hand or in concert mode.
- **A shared device**: `claimSetup` takes the last person's setup off when another account signs in (AuthGate) or opens a
  reader. The device keeps no address, only a number made from it.
- The doc is one JSON text (`v`), so no rule ever meets a key a person chose. The rule is the account's own, in
  `gate-rules.mjs`; a cleanup after a concert deletes one whose sign-in is gone.
- The standalone reader does not sync (`__ORG_STANDALONE__`): its privacy page says the pens stay on the device. To turn it
  on there, change that page, `firestore.reader.rules` and `readerDelete.ts` with it.
