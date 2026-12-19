# Fair Copy — Vision

*Named "Opus OS" until 2026-08-22. "Fair Copy" is a working title.*

**Fair Copy** is Grant Gilman’s independent business: an OPAS-class platform for orchestra planning and administration (season/calendar, personnel, library, contracts, musician portal, reporting).

**Product rule (locked 2026-08-12):** This repository — **NWSA Music Hub** — is the codebase that **becomes** Fair Copy. NWSA is customer zero. One product lineage. Do not stand up a parallel app.

## Who buys (eventually)

Professional and institutional ensembles that today buy or envy OPAS: connected calendars/services, rosters and assignments, repertoire and library, contracts for extras/soloists, musician-facing access, history and reports.

## What “done for v1” means (directional)

Not full OPAS parity. A credible core that NWSA already runs in production, generalized enough that a second organization is not a rewrite:

- Multi-ensemble schedule + roster + attendance (shipped for NWSA)
- Repertoire library with parts links (Bottega/Editore channel)
- Public + director surfaces
- A reader for the parts an orchestra hands out, and beside it each member's own capped library of PDFs and setlists (`docs/reader-library.md`; added 2026-12-14)
- The reader is in scope as a **Fair Copy add-on** an orchestra switches on, read-only or off (`features.reader`, `docs/reader-addon.md`; added 2026-12-14). It is built here, in this repo, not as a separate app. AISO runs it; NWSA does not, and its build carries none of it
- The reader also stands on its own: the same code, built with its own name, address and database, for a person with no orchestra. (`docs/fair-copy/standalone-app-plan.md`, `docs/fair-copy/reader-standalone.md`; added 2026-12-19)
- Clear path to multi-tenant / second org without painting into single-school corners when cheap to stay general

## Relationship to personal ops

Grant’s season markdown vaults (NWSA, MMP), Bottega craft, Career/Longitude, and email are **not** Fair Copy. They are personal ops. See `~/Documents/Bottega/Archivio/MAP.md`.

## Status

Live product name today: **NWSA Music Hub**. Destination brand: **Fair Copy** (working title, adopted 2026-08-22, replacing "Opus OS"). Rename the shipped product when ready to sell — not a prerequisite for shipping NWSA features.
