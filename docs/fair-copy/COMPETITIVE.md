# Fair Copy — Competitive map (vs OPAS)

*Named "Opus OS" until 2026-08-22. "Fair Copy" is a working title.*

OPAS (Orchestra Planning & Administration System) is the incumbent many top-tier orchestras use. Fair Copy aims at that **class** of product, grown from this Hub — not a greenfield rewrite.

| OPAS-class capability | Hub today (NWSA) | Fair Copy next (directional) |
|----------------------|------------------|----------------------------|
| Calendar / services / events | Unified calendar, ICS feeds, import | Multi-org calendars; richer service types |
| Personnel / roster / assignments | Ensembles, roster, overrides, attendance | Contracts-aware assignments; extras workflow |
| Repertoire / library | Repertoire library, parts URLs, programs | Deeper library ops; rental/catalog hooks later |
| Contracts (extras, soloists, guest) | Not core | Explicit module when selling to pros |
| Musician portal | Public site + student lookup | Full musician portal parity |
| Touring / venues | Events + venues as needed | Touring packs when demanded |
| Reporting / history | Attendance charts, programs | Season history, export, board packs |
| APIs / integrations | Firebase; GitHub Actions | Public API when second customer needs it |
| Parts reader (players read, mark and keep their parts) | AISO: in the Hub, per player per concert, shared section and orchestra layers, offline copies (`docs/reader-addon.md`) | A Fair Copy add-on per orchestra: on, read-only or off; rights class per part |

## Sheet-music readers (added 2026-12-14)

From the reader research of 13 Dec 2026 (`~/Documents/Claude/reader-competitive.md`, Parts A and B; vendor pages unless marked). "n/f" means the research did not find it.

| Product | Kind | Ensemble distribution | Shared marks | Price (as published) |
|---|---|---|---|---|
| forScore | Solo reader, Apple only | None | No (files only) | USD 24.99 once; Pro USD 14.99 a year |
| Newzik | Reader with ensemble plan | Yes, built on the web | Private, public and shared layers; section groups | EUR 49.99 a year per player; ensemble by quote |
| MobileSheets | Solo reader, cross-platform | None | Between linked tablets | USD 15.99 once per platform |
| Piascore | Solo reader, Apple | None | No | Free; USD 5.99 upgrade |
| nkoda | Catalogue plus reader | None | User to user | USD 149.99 a year |
| Henle Library, Enote, Tomplay, Musicnotes | Catalogue apps | None | Limited or none | Per piece or by subscription |
| Sostenutoo | Hub plus reader | Yes, by instrument | Section layer plus personal (claimed) | EUR 142.80 a year per orchestra, incl. VAT |
| Notavus | Hub plus reader | Yes, desk parts from file names; guest pass | One shared layer (owner, librarians) plus personal (claimed) | Seats from USD 2.99 a month |
| Maestro Amadeus | Hub plus reader | Yes | Conductor and editors to every part (claimed) | EUR 390 a year per ensemble, incl. VAT |
| Scoremusic, Scora | Orchestra readers | Yes (claimed) | Leader's marks (claimed) | Unpublished |
| dimusco | Orchestra reader (looks stalled) | Yes, browser | Group layers (claimed) | EUR 0.75 to 3.75 per member a month |
| Marschpat | Band reader | Yes, by instrument | Shared, master, private (claimed) | About USD 93 a year (2022 retailer listing) |
| A shared folder plus each player's reader | What most orchestras do | By hand | No | USD 0 to the orchestra |

**What is left for Fair Copy, and it can be copied:**
- Parts are assigned per person per concert from the Hub's own call list. Rivals assign by instrument or file name.
- Write permission follows the seat: the roster's principal writes the section layer.
- Nothing to install.
- It is already in use at AISO.

None of the hub-plus-reader rivals has an independent review or a documented stage-grade reader, and neither does Fair Copy yet. Two research ideas are built into the add-on: idea 19 (a rights class per part, with a hire expiry) and idea 22's read-only state on lapse. Idea 18, guest access for subs, is not needed: subs already sign in like every player.

## Pricing / positioning

**A proposal Grant has not decided.** Every number below is the research's judgement (section 5), not tested on any buyer. Nothing here is a price list, and no price appears in the app.

| Offer | Proposed | Terms |
|---|---|---|
| Founding orchestras (the first ten) | USD 240 a year | Hub and reader together, locked for three years; the orchestra is a named reference |
| List, any orchestra of unpaid players | USD 480 a year, flat | Hub and reader together, any roster size |
| Setup | USD 200, one time | Project set up and the first concert loaded with the librarian |
| Reader as an add-on to a paid hub | USD 240 a year | Only once a hub price is published beside it |
| Trial | Free through the first concert, at most 120 days | |
| Lapse | The reader goes read-only; marks stay readable and printable | `features.reader: "read-only"` |
| Professional orchestras | Not offered | |
| Individuals | No paid tier | Members of a paying orchestra get a capped personal library |
| EUR | No price list | |

**Caveats.**
- The price competes with free: a shared folder and each player's own reader cost an orchestra nothing. The case rests on librarian time saved and shared bowings, and neither is measured.
- No treasurer or board was heard. The AISO pilot cannot test willingness to pay, because AISO's conductor is the vendor.
- The cost to serve an orchestra (its own Firebase project, hosting, support around concerts, invoicing by hand) has not been measured.
- No EUR price until a VAT route and a data-processing agreement exist. Whether a seller outside the EU owes VAT from the first sale is a question for an accountant, not this document.
- Billing is by hand: a yearly invoice, with no payment, checkout, subscription or automatic-reminder code (`docs/reader-addon-runbook.md`).
- Grant decides the price, the publisher agreements and any tax advice. None of them is decided here.

## Related experiments (parked)

- `~/orchestration_hub` — Django rental catalog; possible later library/rental module. Not merged yet.
- Stale Hub clones under `Documents/GitHub/nwsa-music-hub`, `Documents/Maestro` — **non-canonical**. Live code is this repo only.
