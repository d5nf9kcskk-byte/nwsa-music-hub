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
- That file sets `features.standalone: true`. The code reads it as one build
  switch, `__ORG_STANDALONE__` (set in `vite.config.ts`). The switch is `false`
  in every other build, and the build tool then removes every line that sits
  behind it, so those builds come out exactly as before.
- In a standalone build `src/main.tsx` hands every address to one screen,
  `src/reader/ReaderApp.tsx`. That screen is only a frame (a header and a
  place for the library). The library inside it is the Hub's own
  (`src/director/member/Library.tsx`), and it opens pieces in the Hub's own
  reader (`PartReader.tsx`).
- None of an orchestra's screens are in the built reader: no staff app, no
  player page, no calendar, no public pages. The reader's main file is about
  320 KB; with the public pages left in by mistake it was 1.35 MB.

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
2. **Write the switch by its own name at each place it is used, as
   `__ORG_STANDALONE__ ? this : that`.** The build tool only removes the unused
   side when it sees the switch itself. Copied into a variable first, or joined
   to another value (`__ORG_STANDALONE__ && something ? ...`), the unused side
   stays: an orchestra's files change, or the Hub's pages ship in the reader.
3. **Every screen `main.tsx` loads on demand (`lazy(...)`) must sit behind the
   switch.** The build tool keeps such a line even when nothing uses it, so one
   left out puts the whole Hub inside the reader.
4. **The build tool is told that the files in `src/public/` do nothing just by
   being loaded** (one line in `vite.config.ts`, for this build only). Without
   it, odd lines of the school's pages stay in the reader, and with them the
   school's form signer.
5. **Every file of the reader's in `public/` is named `reader-*` and listed in
   `reader.json` under `assets`.** Every other build prunes what is on that
   list. A file left off would ship in the school's site.
6. **The reader's home is only a frame.** Nothing under `src/reader/` draws a
   page of music or reads the pen. That is `PartReader.tsx`, used as it is.
7. **No sending and nothing shared.** One person's library has no colleagues,
   so the library shows no offers and no Send form in this build.

Two checks fail a pull request that breaks these.
`src/reader/readerBuild.selfcheck.ts` reads the source for rules 2 to 7.
`scripts/csp.selfcheck.mjs` reads the built reader: it fails if a file of the
staff app, the player page or the Hub's sign-in is there, or if any script
holds words only the Hub's public pages have.

## What is built so far

| Pull request | What it adds |
|---|---|
| 1 | The reader-only build, its icons, its home (the library first), the preview entry, the checks, and the new wording in `NON-GOALS.md` and `VISION.md` |

Still to come in Phase 1, in order:

1. The "which shelf" change in the code that saves marks and the code that
   saves the library. Today both assume the one database of an orchestra's
   Hub. They are told which place ("shelf") the music lives in, so the
   reader's own database works now and an orchestra's can sit beside it later.
2. The personal sign-in.
3. The new project's access rules, proven against a copy of Firebase that
   runs on the test machine (Google calls it the emulator).
4. The library's server function for personal accounts.
5. The privacy page (a draft), account deletion and "Export everything".
6. The workflow that publishes it.

Until the sign-in lands, a built reader with no sample data says "not open
for sign-in yet" and does nothing else.

## Known gaps, on purpose

- **Turn together still shows** in the reader's Turns panel. It belongs to an
  orchestra and will be hidden in this build. That is one small change inside
  `PartReader.tsx`, which other work is editing now, so it waits for a later
  pull request of this phase.
- **Some words still say "the Hub"** (for example when a piece will not
  open). They are reworded in the next pull request.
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
| Firebase project | none yet | The reader's own project id and the six settings a website needs to reach it (Firebase lists them when the project is made), stored as repository secrets |

## What only Grant can do

In order. None of it blocks the building: until it is done the reader is
proven in the preview and against the test copy of Firebase.

1. Choose the web address and buy it.
2. Create the reader's own Firebase project, put a payment card on it, and
   set a budget alert. File storage needs Google's pay-as-you-go plan.
3. Approve the words of the reader's privacy page (a draft comes with a later
   pull request, marked as a draft).

The exact clicks for steps 1 and 2 are written out with the publish workflow.
