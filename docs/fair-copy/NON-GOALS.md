# Fair Copy — Non-goals

*Named "Opus OS" until 2026-08-22. "Fair Copy" is a working title.*

This product lineage is **not**:

- Grant’s personal email triage, tax spreadsheet, or Reminders
- Career applications, agency outreach, or Longitude Podium campaigns
- Bottega engraving / Copista numbering / PENDENZE
- The NWSA or MMP markdown season vaults (those stay personal planning brains)
- A place to store MMP as a Hub tenant until multi-tenant Fair Copy exists **on purpose**
- A second codebase beside this repo. The parts reader is not one. It is built from this repo three ways: inside an orchestra's Hub (the add-on, `docs/reader-addon.md`), on its own for one person (the standalone reader, `docs/fair-copy/standalone-app-plan.md`), and, later, inside an app wrapper for iPad and iPhone (Phase 2 of that plan; not built yet). A reader rewritten in another language, or kept in another repository, is a second codebase and stays out.
- In-app AI that burns Grant’s tokens for other directors (enrichment stays owner/Cursor workflows)

When a request smells like personal ops, route to `~/Documents/Bottega/Archivio/MAP.md` instead of adding Hub features.

**Changed 2026-12-14 (#reader-addon).** Selling to more than one orchestra is now on purpose: each orchestra is its own org config and its own Firebase project, and the reader add-on is switched on per orchestra. Still out of scope: payment, checkout or subscription code; automatic billing reminders; a public price or sales page; prices anywhere in the app; a paid tier for individuals; a EUR price list; anything for professional orchestras.

**Changed 2026-12-19 (standalone reader, Phase 1).** The line about a second app now says "a second codebase", in the wording `docs/fair-copy/standalone-app-plan.md` section 7 set, because the old line was once read as "no app other than the Hub". The standalone reader is one more org build of this repo (`config/orgs/reader.json`, `docs/fair-copy/reader-standalone.md`). Still out of scope: a paid tier for individuals, and payment code. The standalone reader is free.
