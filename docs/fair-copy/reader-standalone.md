# The standalone reader: how it is built

Started 2026-12-19. This is the working record of Phase 1 of
[standalone-app-plan.md](standalone-app-plan.md), "The reader at its own
address". The plan says why. This page says what is in the repo, what is still
a placeholder, and what only Grant can do. It is updated with each pull
request of the phase.

## What it is

Fair Copy Reader is the parts reader built by itself, for one person with no
orchestra: their own PDFs, their own marks, their own setlists.

It is **one more org build of this repository**, the same way the school's
site and AISO's Hub are. It is not a second app and no reader code is copied:

- Its settings are one file, `config/orgs/reader.json`.
- That file sets `features.standalone: true`. The build reads it as the bare
  word `__ORG_STANDALONE__` (`vite.config.ts`), which is `false` in every other
  build and folds away there.
- In a standalone build `src/main.tsx` hands every address to one screen,
  `src/reader/ReaderApp.tsx`. That screen is a shell around the Hub's own
  library (`src/director/member/Library.tsx`), which opens pieces in the Hub's
  own reader (`PartReader.tsx`).
- None of an orchestra's screens are in the build: no staff app, no player
  page, no calendar.

Build it: `VITE_ORG=reader npm run build`.

See it with sample data and no account: the `reader-fixtures` entry in
`.claude/launch.json` (`VITE_ORG=reader VITE_FIXTURES=1 npm run dev`). In that
preview the library lives in the page's memory and is gone on reload. Marks
stay in the browser.

## Rules that must hold

1. **The school's and AISO's builds do not change by one byte** because of the
   reader. Prove it by building `main` and the branch with one shared
   `GITHUB_SHA` and comparing the two `dist` folders, for the school (no
   `VITE_ORG`) and for `VITE_ORG=aiso`.
2. **Read `__ORG_STANDALONE__` bare, in a ternary, at each use.** Through a
   variable it may not fold, and then an orchestra's bundle changes.
3. **A new lazy screen in `main.tsx` must fold on `__ORG_STANDALONE__`.** The
   bundler keeps a top-level `lazy()` even when nothing uses it, so one left
   unfolded ships the whole Hub inside the reader.
4. **Every file of the reader's in `public/` is named `reader-*` and listed in
   `reader.json` under `assets`.** Every other build prunes what is on that
   list. A file left off would ship in the school's site.
5. **The reader's home is a shell.** Nothing under `src/reader/` draws a page
   or reads the pen. That is `PartReader.tsx`, used as it is.
6. **No sending and nothing shared.** One person's library has no colleagues,
   so the library shows no offers and no Send form in this build.

`src/reader/readerBuild.selfcheck.ts` pins rules 2 to 6 from the source, and
`scripts/csp.selfcheck.mjs` pins what the built site ships. Both run on every
pull request.

## What is built so far

| Pull request | What it adds |
|---|---|
| 1 | The reader-only build, its icons, its home (the library first), the preview entry, the checks, and the new wording in `NON-GOALS.md` and `VISION.md` |

Still to come in Phase 1, in order: the "which shelf" seam in the mark store
and the library store; the personal sign-in; the new project's rules with
their emulator proof; the library's server function for personal accounts;
the privacy page, account deletion and "Export everything"; the workflow that
publishes it.

Until the sign-in lands, a built reader with no sample data says "not open
for sign-in yet" and does nothing else.

## Known gaps, on purpose

- **Turn together still shows** in the reader's Turns panel. It belongs to an
  orchestra and will be hidden in this build. That is one small change inside
  `PartReader.tsx`, which other work is editing now, so it waits for a later
  pull request of this phase.
- **Some words still say "the Hub"** (for example when a piece will not
  open). They are reworded with the stores' seam.
- **The colours are AISO's measured palette**, without AISO's wine background.
  Each colour pair in a palette is measured by the look's checks, so the
  reader starts from pairs that already pass. Its own colours can come later.
- **The icon is a first drawing** made for this build (a page of music with a
  pencil mark). It is easy to replace: nine files named `reader-*` in
  `public/`.

## Placeholders

These are stand-ins until Grant's steps below are done. Nothing is published
while they stand.

| Where | Placeholder | Becomes |
|---|---|---|
| `config/orgs/reader.json` `publicUrl`, `publicUrlDisplay` | `reader.fair-copy.example` | The reader's real web address |
| `config/orgs/reader.json` `contactEmail` | `support@fair-copy.example` | A real support address |
| `config/orgs/reader.json` `appName` and the logo | Fair Copy Reader | The final name, if it changes |
| Firebase project | none yet | The reader's own project id and its six web keys, stored as repository secrets |

## What only Grant can do

In order. None of it blocks the building: until it is done the reader is
proven in the preview and the emulators.

1. Choose the web address and buy it.
2. Create the reader's own Firebase project, put a payment card on it, and
   set a budget alert. File storage needs Google's pay-as-you-go plan.
3. Approve the words of the reader's privacy page (a draft comes with a later
   pull request, marked as a draft).

The exact clicks for steps 1 and 2 are written out with the publish workflow.
