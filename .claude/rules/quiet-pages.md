---
paths:
  - "src/director/quiet/**"
  - "src/director/setup/**"
  - "src/director/DirectorApp.tsx"
  - "src/director/*/*View.tsx"
  - "src/director/*/*App.tsx"
  - "src/director/attendance/**"
  - "src/director/schedule/**"
  - "src/director/roster/**"
  - "src/director/requests/**"
  - "src/director/schedule-changes/**"
  - "src/director/grades/**"
  - "src/director/signups/**"
  - "src/public/quietPublic.css"
  - "src/public/PublicHome.tsx"
  - "src/public/PublicSchedule.tsx"
  - "src/public/PublicLayout.tsx"
  - "src/public/components/PubFold.tsx"
  - "src/public/components/HomeNow.tsx"
  - "src/public/components/NowNext.tsx"
  - "src/shared/nowNext.ts"
  - "scripts/quiet-pages.selfcheck.mjs"
---

# Quiet pages (Dec 2026, #quiet-pages)

Grant, 2026-11-10: "I can barely understand what all of these buttons are for."
The approved design is `docs/superpowers/specs/2026-11-11-hub2-integrated-design.md`,
section 4. School builds only, except that AISO draws `Fold` too: on Take Roll
(Other dates) and on History (Filter). `quiet.css` is empty there, so each is
styled in its screen's own sheet (`personnel.css`, `history.css`).

A page gets loud one button and one paragraph at a time. So:

- **One title, at most one main button, and the rest under More.**
  `DirPageHead` (`src/director/quiet/`) takes one `main` and a `more` list. A
  new action on a page goes in More unless it is the reason people open that
  page.
- **The group picker or the search box goes in `lead`**, on More's own line.
  It has to stay one line high, because More's list opens right under it. A
  page has a `lead` or a `main`, not both.
- **A fold over filters is called Filter or View and always has `says`**, so
  nobody reads half a list without knowing why. Requests says "My groups, All"
  from the start, because that hides other people's requests.
- **A row that opens a panel shows it right there**, under the row
  (`.dir-more-wide`), not further down the page.
- **An empty day on Take Roll puts "any ensemble" on the page.** It is under
  More only when the day has something to take roll for.
- **The event form keeps its fields in their old order**, each group inside a
  fold (#quiet-forms). Title, date, times, location, the group picker, the save
  error and Delete stay outside. A new field goes in the fold it belongs to,
  and that fold's line in `says` names it. Status opens itself when the event
  is not Scheduled, was changed, has a note, or asks about the urgent post. The
  check-in's settings are in Audience and credit, which is open while the
  check-in is on; "the check-in window" below is the strip on the day itself. AISO's form
  keeps every field in the open: `SchoolFold` is only its children there. A
  form with every fold closed must save what it saved with them open.
- **Change a Day opens on a day**, not on the month. Quick options is open when
  somebody is closing a day, when a school calendar says the day is closed, or
  when the day already has changes.
- **What a page is for goes in `TAB_HINTS`**, which the shell draws as a tip
  that "Hide tips" takes away on that device (`hub.tipsHidden`). "Show tips"
  in the Display menu brings them back, in every shell that has tips. Never a
  paragraph that cannot be hidden, and no tip on Today (#announcements-first).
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
  contacts files. Each row says what is already there and what a second run
  would undo. **Whole season runs on an empty calendar only**: `seedCalendar()`
  asks the server first, because a list that failed to load looks empty too.
  **Choir and class sessions writes over what is there** (`seedExtraSchedule()`
  has no "only what is missing" yet), so it warns before it runs.
- **The director's menu is one component, `quiet/DirMenu.tsx`**, drawn by the
  side menu and the phone menu (#one-nav). Seven rows on top, then People,
  Library, Groups and Setup as folds. A new page goes in `NAV_GROUPS` or a
  fold, never an eighth row on top. A closed fold shows the sum of the counts
  inside it, opens for the page you are on, and is lit if you close it there.
  View public site and Phone alerts stay outside the folds: Phone alerts is
  also how a person turns alerts off. `scripts/one-nav.selfcheck.mjs` pins the rows line by line, so
  a change to the menu changes that list too.
- **No dark banner.** The gold chip says which side of the Hub this is, in the
  header on a phone and in the side menu on a computer. A small shell
  (teacher, classroom, assistant, chaperone) has one line under its tabs that
  says what it covers (`.dir-scope`).
- **Personnel builds keep their own.** AISO still has the banner. Its tips are
  the same `Tip`, with Hide tips and Show tips (Dec 30, #phone-office; two
  lines of style in `personnelLook.css`). `quietPages()` in `vite.config.ts` empties `quiet.css` and
  `quietPublic.css` there, and
  a shared screen gates the change with `__ORG_PERSONNEL__`. Never put these
  styles in `director.css`, `dirShell.css`, `uiUpdates.css` or
  `hub2Staff.css`: the reader ships those files.

- **At 1024px and up `.dir-app` is a grid.** Whatever a small shell puts
  between its header and `<main>` needs a grid row of its own, or it takes row
  1 and pushes the header down. Look at the small shells at 1280, not only on
  a phone.

## The public side

- **Home**: announcements, Ask, the alert strips and forms owed, then one card
  per saved student with what is on now and next (`HomeNow`), or today's list
  when nobody is saved; always the next concert; then the folds Coming up,
  Ensembles and classes, More. When no card has anything to say (the record is
  gone, not Active, or did not load), today's list is back in the open.
- **The card reads one student and their own pull-outs** (`useOneStudent`),
  never the roster, and answers through `studentDay()` and `nowNext()`
  (`src/shared/nowNext.ts`), as the student's own page does. A lesson or
  booked time wins over a rehearsal it overlaps, whichever starts first, and the
  rest of that rehearsal is next. A booked master class time is an item of its
  own, with the class's name and room. An event with no end time is on until
  something else starts, and not again after that.
- **"None posted" and "nothing coming up" are said only from a list the server
  confirmed** (`known` in `usePublicEvents`). With no signal Firestore hands over
  an empty list and calls it loaded; Home says it could not load instead.
- **`PubFold` is the public fold**, a `<details>` like the staff's. `says` is
  the first thing inside. A link to `#id` opens it: Next due, Ask
  (`ASK_ROUTES.student(id, fold)`) and the check-in page use that, so renaming
  an id means changing them. Coming back finds each fold as the person left
  it, open or closed, until the Hub is closed.
- **Never inside one:** the list above, plus future changes to a student's own
  schedule (`sched.changes`) and the times they booked. A fold with nothing in
  it is not drawn.
- **AISO draws the same `PublicHome` and `PublicLayout`** in its own order,
  with nothing folded, and no tile or button that repeats the tab bar or the
  menu, but for My page, Home's one main button. (Our ensemble is in neither.)
  `quietPublic.css` is empty there, so new public styles
  go in it and never in `public.css`, `hub2Public.css`, `pubShell.css` or
  `nowNext.css`.

`scripts/quiet-pages.selfcheck.mjs` pins the parts and what each screen may not
bring back. It reads source text, so it cannot see a crowded page: count the
buttons.
`scripts/hub2-contact-sheet.mjs --dist <new build> --before <old run>` counts
the buttons on every page before and after, and lists any that is gone.
