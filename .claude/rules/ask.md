---
paths:
  - "src/public/ask/**"
  - "src/shared/ask/**"
  - "src/director/ask/**"
  - "src/public/components/SearchOverlay.tsx"
  - "src/public/components/IsThisYou.tsx"
  - "src/public/studentMatch.ts"
---

# Ask: a typed question, a plain answer (Dec 2026, #ask)

A student types a question into the Hub's search and gets an answer above the
ordinary results. No AI model. Nothing typed is logged, stored or sent. Design:
section 3 of `docs/superpowers/specs/2026-11-11-hub2-integrated-design.md`.
School builds only; a personnel build's search is unchanged.

- **A wrong answer given with confidence is the worst outcome.** The parser
  (`src/shared/ask/parse.ts`) is sure, offers a guess, or says nothing, and
  only a sure reading is answered. A guess, even a single one, is drawn as
  "Did you mean this?" with chips. Never answer a guess.
- **Every answer is computed over lists the SERVER confirmed.**
  `useAskData.ts` listens with `includeMetadataChanges` and keeps a status for
  each list; `askReadiness()` lets `answerAsk()` run only when all of them are
  `server`. Do not swap in the page hooks (`useEvents`, `useStudentsPublic`):
  offline, Firestore hands them an empty list and they call it loaded, and Ask
  would say "Nothing is on your schedule". After 8 seconds "Looking" becomes
  "No connection".
- **"Nothing" is never said over days nobody loaded.** The live window is 7
  days back and 45 ahead. `askNeedsDays()` names the days an answer needs
  outside it, and they load before the answer is drawn. A new intent that
  reads rehearsals goes in its `DENSE` list.
- **"Nothing" and "not cancelled" are said only of what was looked at**
  (`answer.selfcheck.ts` sections 32 and 33; 33 asks every day question over
  every mixture of things a day can hold, so a new kind of event goes in its
  `KINDS`). "Is the concert cancelled" is about the
  next concert, never about today. "Is the next one still on" never skips a
  cancelled one. A student's lessons are part of every question about their
  day, so an answer never denies one, and a lesson that comes first is given
  with the rehearsal after it. A hall, a piece or a sectional that narrowed the
  question is named in the "no". Before any "No concert", look for one that is
  cancelled or that they attend (`theOne`).
- **One title, several records.** A concert's title covers all its dates still
  ahead (`nights`), and the student's own night answers before another
  group's (`own`, `plays`). "The winter concert" is one whose title says both
  words. Two groups, pieces, assignments or forms with one title are
  left out of `askNames()`: there is no telling which was meant.
- **Four states, four sentences**: looking, no connection, nothing posted, no
  answer. Never let one stand for another.
- **Public collections only**, listed in `askLogic.selfcheck.ts`. A new list
  is a public one, and is added there on purpose. No write, no fetch and no
  storage in `src/public/ask/`; who is saved goes through
  `src/shared/identity.ts`.
- **A chip, typed, is understood as itself**, in both languages. Change a
  label in `askStrings.ts` and the parser needs a template for it (the last
  block of `templates.ts`); the self-check says which.
- **Ask failing leaves the search working.** If its download fails, Enter opens
  the first result as it always did (`askFailed`); if a record breaks it, the
  `Guard` in `AskPanel.tsx` says "no answer" and the next question starts
  afresh.
- **The words are in `askStrings.ts`, not `translations.ts`**, and the panel is
  a lazy chunk behind `__ORG_PERSONNEL__ ? null : lazy(...)`. `ask.css` is
  imported by the panel alone.
- **A personnel build stays byte-identical**, so gate Ask by giving one JSX
  slot two branches, never with `&&` (that leaves an empty child in the
  bundle), and import no shared module from `studentMatch.ts` (it would move
  into every build's main file). Proof: build AISO from the branch and from
  `main` with one `GITHUB_SHA`, into the default `dist`, and `diff -rq`.
- **Home's Ask field sits below Announcements** (#announcements-first) and is
  a button that opens the one search. Never a second search box.
- **"Not you?" asks as somebody else once, in memory.** Only "Yes" with nobody
  saved writes the device's saved student, and only "Stop remembering" removes
  one. A saved student who is no longer active is asked who they are.
- **One name lookup.** My Schedule and Ask share `studentMatch.ts` (nicknames,
  accents) and the `IsThisYou` card.
- **The answer stands on its own surface.** Bare on the search panel's glass
  the words were 3.7:1 over Home's concert banner.
- Checks: `ask.selfcheck.ts` (the parser), `answer.selfcheck.ts` (the
  answers), `staffAsk.selfcheck.ts`, `askLogic.selfcheck.ts` (the screen).
