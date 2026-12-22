---
paths:
  - "src/director/quiet/**"
  - "src/director/setup/**"
  - "src/director/DirectorApp.tsx"
  - "src/director/*/*View.tsx"
  - "src/director/*/*App.tsx"
  - "src/director/attendance/**"
  - "src/director/schedule/**"
  - "scripts/quiet-pages.selfcheck.mjs"
---

# Quiet pages (Dec 2026, #quiet-pages)

Grant, 2026-11-10: "I can barely understand what all of these buttons are for."
The approved design is `docs/superpowers/specs/2026-11-11-hub2-integrated-design.md`,
section 4. School builds only.

A page gets loud one button and one paragraph at a time. So:

- **One title, at most one main button, and the rest under More.**
  `DirPageHead` (`src/director/quiet/`) takes one `main` and a `more` list. A
  new action on a page goes in More unless it is the reason people open that
  page.
- **What a page is for goes in `TAB_HINTS`**, which the shell draws as a tip
  that "Hide tips" takes away on that device (`hub.tipsHidden`). "Show tips"
  in the Display menu brings them back, in every shell. Never a paragraph
  that cannot be hidden, and no tip on Today (#announcements-first).
- **`Fold` is the browser's own `<details>`.** The arrow is on the left, and
  nothing moves when it opens. Its children are always mounted, so a field in
  a closed fold still saves. A closed fold says what is set inside it (`says`)
  and shows its badge. It opens itself when a field inside is refused, or when
  the screen passes `open` (an error, the current page, a choice that needs
  it). It never closes itself.
- **Never inside a fold:** a cancellation or change strip, the concert
  check-in window, forms owed, a consent box, "Not you?" and Forget, the
  control that turns phone alerts off, the group picker, and any error.
- **Once-a-year tools live on Setup and tools** (`/director/setup`), not on a
  toolbar: the season, the school calendar, class and choir sessions, class
  groups, master classes, the college program, and the roster, calendar and
  contacts files.
- **No dark banner.** The gold chip says which side of the Hub this is, in the
  header on a phone and in the side menu on a computer. A small shell
  (teacher, classroom, assistant, chaperone) has one line under its tabs that
  says what it covers (`.dir-scope`).
- **Personnel builds keep their own.** AISO still has the banner and the plain
  hint line. `quietPages()` in `vite.config.ts` empties `quiet.css` there, and
  a shared screen gates the change with `__ORG_PERSONNEL__`. Never put these
  styles in `director.css`, `dirShell.css`, `uiUpdates.css` or
  `hub2Staff.css`: the reader ships those files.

`scripts/quiet-pages.selfcheck.mjs` pins all of it.
`scripts/hub2-contact-sheet.mjs --dist <new build> --before <old run>` counts
the buttons on every page before and after, and lists any that is gone.
