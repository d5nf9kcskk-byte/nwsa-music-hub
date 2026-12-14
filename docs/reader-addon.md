# The reader as a Fair Copy add-on (#reader-addon)

Phase 4 of the reader plan. Phases 1 to 3 built the reader for AISO
(`docs/reader-markings.md`, `docs/reader-layers.md`, `docs/reader-library.md`).
This packages it so an orchestra switches it on, keeps it read-only when it
lapses, or never ships it. No payment code, no prices in the app.

## How it works today (read 2026-12-14, `origin/main` at `cfdccca8`)

- An org is `config/orgs/<org>.json`. `vite.config.ts` injects the whole
  object as `__ORG_CONFIG__` and repeats the flags that must fold code out as
  **bare literals** (`__ORG_PERSONNEL__`, `__ORG_SERVER_FUNCTIONS__`): Rollup
  does not fold a member read off the config object. `scripts/vite-defines-shim.mjs`
  mirrors every define for the self-checks.
- The reader is the lazy `member/PartReader.tsx` chunk plus `markings.ts`,
  `layers.ts`, `markStore.ts`, `markedPdf.ts`, all behind `__ORG_PERSONNEL__`.
  Personnel orgs today: AISO (real) and AS (demo). NWSA and ASYO ship none of it.
- AISO's rules are generated: `scripts/gate-rules.mjs` turns `firestore.rules`
  and `storage.rules` into `firestore.aiso.rules` and `storage.aiso.rules`.
  The reader's rules are its substitution 10, AISO only. The marks' index
  exemption is `firestore.aiso.indexes.json`.
- Parts reach players only through the `memberPart` function; Storage
  `members/parts/**` takes no client write. Parts get there by the Bottega
  ingest (`scripts/ingest-bottega-set.mjs`, refuses `rental` and `cc-by-nc`
  always, anything but public domain or own without `--licensed`) or by
  Replace (`replacePart` function, Owner or Admin, an existing part only).
- Subs sign in like every player (Phase 2 check, 2026-12-13): a sub is a
  roster row with a contract for the call, and `memberPart` serves them their
  part. There is no guest link and none is needed.

## 1. The flag

`features.reader` in the org config: `"on"`, `"read-only"` or `"off"`.
Missing means `"off"`. It needs `features.personnel` (the reader lives on the
player page); a config with the reader on and personnel off fails the build.

- AISO: `"on"`. AS (demo): `"on"`, written out, which is what it builds today.
  NWSA and ASYO: no key, so off, and their builds do not change.
- Vite defines `__ORG_READER__` as the bare string. `reader` is left out of
  `__ORG_CONFIG__`, so adding the key changes no bundle by itself.
- **off**: no `PartReader` chunk, no marks, layers or marked-copy code, no
  pdf.js worker or decoders precached, no `worker-src`. A part still opens
  from the player page: a small panel with the part's name, Save and Print
  (`PartFile.tsx`), the Hub's base delivery. The staff Library's posted
  parts open in the same panel. Concert books are still built and handed
  over the same way.
- **read-only** (a lapsed orchestra): parts open in the reader, every kept
  mark and every sent layer shows, Save and Print with marks work, view
  settings change for the session only. No pen, stamps, text, white-out,
  eraser, Send, bookmark change or upload. The generated rules refuse every
  write to `markings/**` and `partLayers/**` (and the Phase 3 library's
  writes) for every account; `memberPart` refuses a Section grant; the
  upload path refuses. Reads are unchanged.
- **on**: as today.

Rules: `gate-rules.mjs` takes `--org <org>` (default `aiso`, same file
names) and reads the reader state from that org's config. Every write rule
in the reader's block starts with `readerOpen()`, a function that returns
`true` when on and `false` when read-only; off leaves the block out, so the
catch-all refuses. Phase 3's library writes use the same function.

Proof: build all three states (a temporary config for the ones no org uses)
and grep the dists; the NWSA dist stays byte-identical to main; the AISO
dist is compared before and after and every difference explained in the
pull request; an emulator proof runs the read-only rules.

## 2. Rights class

A part carries `rights` on its `memberParts` entry:

```
rights: { c: 'pd' | 'owned' | 'hire', holder: string, until?: 'YYYY-MM-DD', permit?: string }
```

- `pd` public domain; `owned` an in-copyright edition the orchestra bought
  (or the orchestra's own); `hire` hire or rental material.
- `holder`: who holds the rights (publisher, or "Public domain").
- `hire` is blocked from distribution (`memberPart` refuses it) and from
  export (the reader shows no Save or Print, the library cannot send it)
  unless `permit` records the publisher's permission, and then only until
  `until`. A hire part with no `until` is blocked.
- A part with no `rights` reads its piece's `partsLicence.status`
  (`public-domain` → pd, `own`/`purchased` → owned); with neither it is
  treated as today (served). Nothing already posted changes.
- One pure module, `src/shared/partRights.ts`, decides for the function, the
  ingest, the upload and the reader.
- The ingest writes `rights` on each part from the manifest's licence and
  still refuses `rental` and `cc-by-nc`, `--licensed` or not. Replace keeps a
  part's `rights` and refuses to replace a hire part that is blocked.
- Removal from a device that is offline cannot be promised: a kept copy of a
  blocked part is deleted the next time the player page sees the card.

## 3. Librarian upload

A Library piece gets **Add a part**: label, PDF, rights class, rights
holder, and for hire the permission note and its end date. An Owner, Admin
or Librarian sends it to the `replacePart` endpoint with `X-Part-Add` (no
new function, so no new public invoker to set). The server checks the role,
the reader state (`on` only), the rights (`hire` needs a permit and an end
date), the PDF (`%PDF-`, at most `MAX_PART_BYTES`), and that no file sits at
`members/parts/<pieceId>/<name>.pdf`; writes the file with the Admin SDK
and appends `{ label, role: 'part', path, sha256, rights }` to
`memberParts` in a transaction. The size budget (`partBudget.ts`, PR 352)
is said before sending, never refused. Storage rules do not change: still
no client write.

## 4. Subs

Nothing to build (see above).

## 5. Setup

`scripts/setup-new-org.mjs` gains a reader step, driven by the org's
`features.reader`: generate the org's rules (`gate-rules.mjs --org`), deploy
rules and the `strokes` index exemption, and print the one role the deploy
account needs: **Cloud Datastore Index Admin** (`roles/datastore.indexAdmin`).
Tested by `--dry-run` only; never against a real project.

## 6. Documents

`VISION.md` (reader in scope), `NON-GOALS.md` (selling to more than one
orchestra is now on purpose; the reader stays here), `COMPETITIVE.md`
(readers profiled, a reader row, the plan's price as a proposal Grant has
not decided), and `docs/reader-addon-runbook.md`: switch on, invoice by
hand, what a lapse does, switch back.

## Not built

Payment, checkout, invoices or subscriptions in code; reminders; a price or
sales page; any price in the app; a paid tier for individuals; a EUR price
list; anything for professional orchestras; a guest link.
