---
paths:
  - "src/director/personnel/RehearsalPanel.tsx"
  - "src/director/personnel/rehearsalPeople.ts"
  - "src/director/personnel/rehearsal.css"
  - "functions/src/officeCalls.ts"
---

# The Rehearsal panel in the reader (#rehearsal-panel, AISO)

Grant, 2027-01-02: "I need to have a special rehearsal mode for the conductor ... be able to see the rehearsal order and the
personnel easily, not always on the screen, but be able to quickly find it with a one-button push or two-button push."

- **One button, both lists.** The clipboard in the reader's top bar opens one panel with the rehearsal order and the
  players on it. The bars hide while reading, so it is a tap on the page and a tap on the clipboard. Never a switch or
  tabs between the two lists: that is a third push. Side by side from 700px, one above the other on a phone.
- **It opens on the rehearsal going on now** (`rehearsalNow()`), else the next. One that has ended stays an hour, since
  rehearsals run over, unless another that goes on later has started. One with no time gives way to one with a time. Rehearsals
  and sectionals only (`isRehearsal`): never a concert, never a cancelled call.
- **Who is there is Take Roll's own answer**, `peopleAt()` in `personnelOrder.ts`: the roll, this panel and the server
  all call it, with every concert, cancelled ones too: a contract that names one missing from the list calls nobody. The order is `rehearsalPieces()`; when it is a concert's program the panel says so. A piece opens through
  the reader's own Setlist row, and is lighter, with no arrow, when the reader has none for it.
- **Who has the button:** the office at every door to the reader (Player view, Music Library, Repertoire), and a person
  signed in as a player who conducts a coming rehearsal (`podium`). No other player has it.
- **Two sources.** A level that reads the pay tier uses the office's own lists, with Late, Absent and Excused from the
  roll. A Librarian (`memberLibrary` `rehearsal`) and a conductor signed in as a player (`memberPart` `rehearsal`) read
  neither roster nor contracts, so `rehearsalPlayers()` answers, by the allowlist `REHEARSAL_KEYS`: a name and a chair.
  Never a roll mark, a status, a fee or a contact there. A conductor is answered only for a rehearsal that their own
  podium contract covers, from today on, and a Draft calls nobody there, as on every player's page. The privacy page says
  what a conductor and the Librarian see: change one, change the other.
- **Other people's names are kept in memory only** (`rehearsalPeople.ts`), by account, and dropped when the Hub refuses.
  Never on the device. For a conductor signed in as a player they are asked for as a score opens, so the list is there when
  the hall has no signal; a Librarian's are asked for when the panel opens.
- **The panel never takes the score down.** Its file is fetched as the music opens, and `PanelGuard` in `PartReader.tsx`
  says so if it did not load.
- **Not in concert mode and not while marking**: neither has a top bar. The standalone reader and the school never load it.
