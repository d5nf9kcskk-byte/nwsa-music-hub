---
paths:
  - "src/shared/*.tsx"
  - "src/shared/backdropClose.ts"
  - "src/shared/overlayBack.ts"
  - "src/shared/autoGrow.ts"
  - "src/shared/emailWrap.ts"
  - "src/shared/keyboardViewport.ts"
  - "src/shared/whenPick.ts"
  - "src/shared/useModalA11y.ts"
  - "src/director/components/**"
  - "src/director/announcements/**"
  - "src/director/drafts.ts"
  - "src/director/groupBuckets.ts"
  - "src/public/**/*.tsx"
  - "src/director/*.tsx"
---

# UI conventions and shared fixes

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## One nav, every width (Sept 2026, #one-nav)

**A change to what a person SEES is not shipped until it is visible at every
width.** Not the width you happened to check — every one.

This app has no responsive JavaScript: nothing branches on viewport size, so
"phone" and "desktop" are the same React tree with different CSS. Except in the
two shells, which write their nav out TWICE by hand — `PublicLayout.tsx` as the
phone drawer (`.pub-menu-panel`) and the desktop rail (`.pub-sidebar`, hidden
below 1024px by `pubShell.css`), and `DirectorApp.tsx` as `.dir-menu-panel` and
`.dir-rail`. Two hand-written trees over the same arrays is the whole trap, and
it has now bitten twice:

- `t('nav.college')` existed in the public rail ALONE, so the word "College"
  was invisible on every phone in the school. It shipped, and nobody noticed
  for weeks, because everybody who looked was on a laptop.
- `InstallAppButton` and `AppVersionRow` were in the director DRAWER alone —
  and `dirShell.css` hides the hamburger that opens it at ≥1024px. A director
  on a laptop could not install the app and could not see which build they were
  running, which is the one question those rows exist to answer.

Both fixed here; the rules that keep them fixed:

- **A destination goes in ONE list, mapped by both surfaces.** `NAV_TOP` and
  `RESOURCES` have never drifted. Everything typed out twice has. When a row
  legitimately needs a different skin per surface, that is a prop on ONE
  component (`<AppVersionRow rail />`), never a second copy.
- **The public menu's groups are ONE component too**, `NavGroup` in
  `PublicLayout.tsx` (Dec 2026, #quiet-pages): Ensembles, Classes, College,
  Resources and Help open the same way on the drawer and the rail. Resources
  says what is inside it while it is closed.
- **The director's Ensembles / Classes / College accordions are ONE component**
  — `src/director/DirNavGroup.tsx`, rendered by the rail and the drawer over
  the single `groupAccordions` spec in `DirectorApp.tsx`. Written twice, they
  had already drifted: the drawer's "All Classes" wore College's GraduationCap
  while the rail's wore BookOpen, and only the rail lit its Ensembles heading
  on the All-Ensembles tab. What differs per surface is class names and icon
  sizes, and that lives in the `RAIL` / `DRAWER` skins — **never a class name
  written into the markup**, which would hand one surface the other's styling
  with nobody able to see it. Since Dec 2026 the school's whole menu is one
  component, `quiet/DirMenu.tsx`, with People, Library, Groups and Setup as
  folds (#quiet-pages); what follows about Library is the personnel builds'.
  Library is always expanded on BOTH surfaces
  (Oct 2026): the rail used to fold it shut while the phone kept it open, and
  a director moving between iPad and phone had to relearn where every
  Library screen lived. Same list, same order, same open/closed state — the
  only difference by width is whether the menu is always showing.
- **`scripts/one-nav.selfcheck.mjs` pins both shells** in the deploy workflow.
  Public: every `t('…')` key in one tree must be in the other, with **no
  exemption list on purpose** — the sets are exactly equal today, and an
  exemption list is how a check like this rots into a formality. Director:
  `DirectorApp.tsx` may not write a group-row class (`dir-rail-dot`,
  `dir-menu-dot`, `dir-menu-subitem`), and `DirNavGroup.tsx` must keep exactly
  three `<button>`s and name no surface class outside its skins. That last one
  exists because it was found by deliberately breaking it: a hardcoded
  `dir-menu-dot` on the ensemble row passes every other check, looks right in
  the drawer, and silently gives the rail the wrong dot. A genuine one-sided
  row means writing the reason in that file's header, not adding a name to an
  array.
- **Nothing here renders a component in CI** — no vitest, jest, jsdom or
  playwright, and adding one for this is not worth it. So the check covers the
  public nav's labels and NOTHING else. Everything past that is a person
  looking at 375×812 and again at ≥1024px. `preview_start` ignores worktrees,
  so look at the landed or deployed tree, not a local preview.
- **Still written twice, currently in agreement, so watch it**: the event
  page's address + Get Directions block (`PublicEvent.tsx` ~164-181 in the
  desktop-only side panel, ~275-314 in the main flow). Change one, change the
  other in the same commit.

## Overlays, and the editor that is a page (Sept 2026, #backdrop-drag / #assignment-page)

**`src/shared/backdropClose.ts` is the ONE spelling of click-outside-to-close.**
Never write `onClick={e => e.target === e.currentTarget && onClose()}` on a
backdrop again — that shipped in 49 places and threw work away. A `click` fires
on the nearest COMMON ancestor of press and release, so a drag-select that
starts in a textarea and releases past the panel edge arrives as a click ON the
backdrop and the test passes. The helper closes only when both ends of the
gesture were the backdrop. Its remembered target is MODULE state, not a closure
(handlers are rebuilt between `pointerdown` and `click` whenever a controlled
input re-renders), and it listens on `pointerdown` so mouse, touch and pen are
one path. `backdropClose.selfcheck.ts` rebuilds the handlers mid-gesture to pin
exactly that, and runs in the deploy workflow.

**The assignment editor is a PAGE, not a drawer**, with no focus trap and no
Escape — an assignment is written while looking things up in the Hub, so the
shell's nav has to stay reachable. Its draft lives in `localStorage`
(`assignments/assignmentDraft.ts`), keyed per assignment, cleared only once a
save is QUEUED; Cancel keeps it and only "Start over" discards. Deliberately
not Firestore: `assignments` is world-readable, so a half-written exam there is
a published exam. `attachments`, `publishAt` and `rubric` stay OUT of the draft
— the last two carry a meaningful "not set" that JSON cannot tell from absent
(the CLEAR-sentinel trap), and guessing wrong changes when an exam posts or how
it is scored.

**Overlays opened from inside a drawer portal to `<body>`** (Oct 2026,
#link-picker). `LinkPicker`'s fixed overlay, rendered inside the announcement
form, resolved against the drawer and the phone header hid its search row.
It now uses `createPortal(..., document.body)`; do the same for any new
full-screen overlay. Record: `docs/session-notes-2026-10-18-link-picker-search.md`.

## Picking groups (Sept 2026, #group-picker)

`GroupPicker` + `src/director/groupBuckets.ts` are how every screen that picks
ensembles/classes does it: Events (×2), Students, Repertoire, Documents,
Personnel, Directors (×2). Not Sign-ups (uses `FilterMenu`), and not the
STUDENT pickers in My Lessons / Directors.

- **`groupBuckets()` buckets exactly what it is handed and FILTERS NOTHING.**
  Load-bearing: the Event form deliberately offers Dance, Theater and Visual
  Arts because the calendar covers every division, while the roster and
  repertoire forms hand over `musicEnsembles(...)`. A picker that decided for
  itself would drop three divisions off the Event form in silence — nothing
  throws, the group is just un-pickable. Anything matching no named section
  comes out in a trailing bucket. Deciding WHICH groups a screen offers stays
  with the screen. `groupBuckets.selfcheck.ts` pins losslessness.
- **`FilterMenu` is not a substitute** — there empty means ALL, which in an
  editor field reads as "every group" when the director meant school-wide.
- **`EventForm` has no `toggleEnsemble`, and must not get one back.** Picking
  the FIRST group pre-fills a blank location and start/end time from that
  group's defaults; `setEnsembleIds` keeps that by reading the newly-ticked id
  as the one in the new list that was not in the old.
- **`assignedEnsembleIds` is ONE field edited by TWO pickers** on the Directors
  screen, each blind to the other's kind of group. The merge is
  `directors/assignedSlices.ts` — used by both pickers AND the assistant
  `FilterMenu` branch — with a third slice for ids belonging to neither (a
  group renamed or deleted) that is CARRIED, never cleaned up. That field is
  the one answer to "whose group is this" (#my-calendar), so a lost id is not a
  display bug. `assignedSlices.selfcheck.ts` pins it.

## Clear cards, and a page per concert (Oct 2026, #clear-cards)

Director, 2026-10-27, on an iPhone: Check-In "all blurs together and looks like
a 1990s website". Tapping a concert revealed its scans BELOW the fold with no
sign anything happened, and `.dir-card` (used only there) had no style at all,
so every section was bare text on the season's bats. Rules for every screen:

- **Anything that holds content is a surface with a visible edge.**
  `.dir-card` (director.css) is the generic one; the named card classes share
  `--dir-card-shadow`; public cards use `--pub-shadow-1`. Never ship a class
  that only LOOKS like it should be a card, and never sit a section's content
  straight on the page background.
- **Every card, row and field has a visible line under the look** (#clear-lines,
  2026-12-19). The accent stripes stay a glow; everything else that draws a
  border draws `--glass-line`.
- **The season drawing is texture.** `seasons.css` lays a `--season-wash` of
  the page's own tint OVER the pattern on both sides. Do not remove the wash
  to make a season "pop"; that is what made the page unreadable.
- **On a phone, a drill-down is its own page, not a reveal below.**
  `CheckinView` swaps the list for one concert's page (back button, top of
  page, and the phone's Back gesture via `registerOverlayClose`). Do the same
  for any list → detail screen.
- Check it at 390px wide before shipping (#one-nav). Part 2 (same day) walked
  every screen in all four staff shells plus the public site with a probe
  listing visible text that has no surface behind it, and fixed the shared
  pieces it found once in `director.css` / `public.css`: empty states
  (`.dir-empty`, `.dir-empty-inline`, `.dir-loc-empty`) are dashed panels; the
  "Coming up" lists (`.dir-up-row`, `.pub-upcoming`) are stacked panels; month
  calendars, Gradebook notes and the Read-Aloud header are cards; and the
  roots that had no side gutter (`.dir-ra`, `.dir-signups`, `.dir-messages`,
  `.dir-gradebook`) have 16px. **Never cancel a card from inline style**
  (`background: 'inherit' | 'transparent'`, `border: 'none'` on a `*-row` /
  `*-card` element). That is how Who's Out and My Lessons lost theirs.
- **Schedule on a phone opens a tapped date as its own page** (below 1100px:
  `.day-open` hides the grid, a "‹ Month" row and day arrows appear, and Back
  returns). At 1100px+ the two-pane split is unchanged.
- **Purple TEXT is `--dir-blue-text`, never `--dir-blue`** (Oct 2026). The
  logo purple was unreadable as text in dark mode ("Open roll", the section
  labels). `--dir-blue-text` equals `--dir-blue` in light and is a lighter tint
  in dark; fills with white text keep `--dir-blue`. The exception is a rule
  that also hardcodes a LIGHT background (the active menu item, note
  category chips): those keep `--dir-blue`, since their background is light
  in both themes.
- **A page-level `.dir-btn` is `flex: 0 0 auto`.** The class is shaped for
  drawer footers (`flex: 1`), and in a column-stacked page that collapsed it to
  a sliver (Juries' New Jury).
- **A student's schedule page leads with Announcements, then TODAY**
  (`PublicSchedule.tsx`, iPhone check 2026-10-27; announcements moved first
  2026-12-19, #announcements-first). On a real student it started five
  screens down, under the concert-count form, the subscribe/absence buttons
  and every announcement printed in full. Order now (#quiet-pages): the
  student's name, announcements (urgent first, `collapseAfter={2}`, as Home),
  check-in, forms owed, Now/Next, Today, changes ahead, booked times, then the
  folds: Lessons, Assignments, Practice and parts, Coming up, Concert count,
  More (report an absence, subscribe). Keep the day above the tools.
- **Announcements come first on every first screen** (#announcements-first;
  Grant, 2026-12-19: "announcements should show up at the very top of the
  page for every single person in the organization"). Staff Today, the
  public Home, a student's page and the player page: nothing but the page's
  title above them, headed "Announcements", urgent first
  (`homeAnnouncementOrder`), an urgent or important post marked as such
  (Today's rows too), nothing drawn when none are live. The shells' own strips above a page (the concert-day banner, the
  urgent banners and check-in strip on Home) are not page content and stay.
  Pinned in `playerPage.selfcheck.ts`.
- **Greet a person with `firstName()`** (`src/shared/personName.ts`), never
  `name.split(' ')[0]`, which said "Tous,'s calendar" for every student
  stored "Last, First".
- **Fixtures can show every shell**: a `VITE_FIXTURES=1` build takes
  `?role=teacher|classroom|assistant` (AuthGate, fixtures only), so a layout
  change can be looked at as each kind of user without signing in. An AISO
  build holds none of those school shells: it says Nothing to open here.

## Fixes on both sites (Dec 2026, #shared-fixes)

These change the school site and AISO alike, on purpose.

- **Stored links render through `safeHref()`** on the public site, not only
  on the way in. It allows web, `mailto:` (with a query), `tel:`, `sms:`,
  `webcal://`, `/x`, `./x` and `#x`, and refuses `//`, `/\` and whitespace in
  an in-app path. A stored link takes `href`, `target` and `rel` from
  `linkAttrs()`, which opens only a web link in a new tab
  (`opensInNewTab()`). `richText.selfcheck.ts` reads every `href={...}` under
  `src/public`, allows `safeHref(...)`, `linkAttrs(...)` or a short list of
  addresses the page builds itself, and fails a stored address forced into a
  new tab.
- **A drawer's focus under the look**: `focusAfterForming()` moves focus only
  when it is on the body or nowhere: to the drawer's `data-autofocus`
  control, else its `[role="dialog"][tabindex="-1"]` panel; only a drawer
  with no dialog falls back to a `[tabindex="-1"]` element. Pinned in
  `hub2.selfcheck.ts` §7.
- **Drawers never start under the chrome**: a phone sheet is capped at
  `100dvh - 104px`; at 1024px and up the pane starts at `--dir-bar-h` (the
  black bar, a fixed 31px plus the notch). A school build has no bar since
  #quiet-pages: 73px, and the notch alone (`quiet.css`). Pinned in `hub2.selfcheck.ts` §8.
- **Solid floating panels** (`solidFloats()` in `hub2Tokens.ts`) are written
  with the tokens only for an org whose `hub2.glass.panelBlur` is 0.
  `hub2Glass.css` carries no copy, so an org whose panels blur cannot change.
  Pinned in `hub2.selfcheck.ts` §5.
- **Filter menus are solid for every org** (#fm-solid, Dec 2026):
  `.pub-fm-panel`, `.dir-fm-panel` (the venue suggestions too) and `.gb-tip`
  take `--hub2-surface` in `hub2Glass.css`, never a blur: inside a glass card
  (a backdrop root) the blur goes flat. The ticked staff option reads
  `--hub2-accent`, and a `.pub-card` holding an open menu rises one step
  (`z-index: 1`) above the cards after it. Pinned in `hub2.selfcheck.ts` §9.
- **`/director` is `dist/director/index.html`**, a byte copy of `index.html`
  written by `org-statics`, in `globIgnores`. Pinned in `hub2.selfcheck.ts` §4.
- **`changeNoteBesideStatus()`** is the reader where a note sits beside the
  status (on a personnel build through `noteAlone()` or `noteAfterWord()`, so
  "Cancelled" is said once); everywhere else stays `changeNoteFor()`. Google Calendar's notes use
  `changeNoteFor(e, formatLang())` and are cut without splitting an emoji; the
  .ics stays English (`calendarText.ts`).
- **The update notice** has Later and Refresh, takes `ORG.hub2.dark` colours,
  sits at `--nwsa-bottom-chrome` and at `--z-toast`, below the parts reader.
  On personnel builds Refresh asks first while a dialog, drawer, editor page
  or typed-in field is on screen. `--nwsa-bottom-chrome` is 12px where nothing
  is docked, 76px under `:has(.pub-tabbar)` below 1024px (88px under the
  look), 76px in every staff shell at every width
  (`:has(.dir-app:not(.dir-member))`), and 12px on the player page.
- **Imports**: `parseDelimited()` picks tab, `;` or `,` with `delimiterOf()`,
  which reads the heading line only, counts outside quoted cells, and counts
  every separator when that line has an odd number of quote marks. Every row
  is numbered by its file line; messages use `cells.line`.
- **Announcement edits online are checked or refused, never queued**
  (`saveAnnouncementEdit()` in `hooks/announcementSave.ts`): the transaction
  compares `updatedAt` with the copy the form opened on; a failure or no
  answer within `CHECK_MS` (10 s) refuses with `CHECK_FAILED`, never followed
  by a plain update. Only `navigator.onLine === false` saves the plain, queued
  update. The form waits `CHECK_MS + 2500` for a checked edit, so it stays
  open on a refusal.
- **Sign-out** goes through `signOutSteps()` and reports each failed step by
  cause (`signOutMessage()`); a kept copy only when removing it was tried and
  failed.
- **Today and now on the public calendar and a student's schedule** come from
  `orgClock(ORG.timezone)` (`usePastDimming()`) everywhere on
  those pages, never the device clock.
- **A print window that is blocked says so** (`print.blocked`) on every build,
  and never prints the screen behind it.

- **A piece taken off any event loses its own link too** (#piece-unlink, Grant
  2027-01-01: "every time I save it, it goes back"). Every reader takes the
  union of `event.pieceIds` and `piece.eventIds`, so `pieceLinkWrites()` in
  `formGuards.ts` clears the piece's side on a rehearsal as on a concert. Only a
  concert or event is ever added to a piece, and `programmedFor()` keeps the
  piece form from saving a rehearsal onto it. Pinned in
  `scripts/schedule-day-plan.selfcheck.mjs`.
- **#office-guards and #uncancel are both orgs' now** for Edit Event, and the
  announcement form asks "Discard changes?" too. On AISO every typed form does
  (#hub-check, `ui-look.md`). `askToClose` lives in
  `src/shared/overlayBack.ts`. `cancelPostId(event, posts, events)` never
  offers a post another event also records. The post comes down only after
  the save resolves. Pinned in `schedule-day-plan.selfcheck.mjs` and
  `backdropClose.selfcheck.ts`.
- **A form write that may become a Student Assistant's request never carries
  `deleteField()`**: the request is JSON (`encodeProposalData`). Edit Event's
  put-back-on clears the receipt with `null` there and writes no post link
  (`shouldProposeWrites()`).
- **Public dates and times never use the device's own locale**: no
  `toLocaleDateString` / `toLocaleTimeString` with `undefined` or `[]`, and no
  `toLocaleString` on a date that way, in `src/public` or `src/shared`
  (`dateLang.selfcheck.ts` §5b; a number's `toLocaleString` is fine).
- **The crash screen on a staff page** reads `data-dir-theme`, then the
  stored `dir.theme`.
- **The keyboard values never outlive the keyboard** (#keyboard-stuck, Grant
  2026-12-20: a player card ended mid-screen over a blank band every time he
  came back to the Home Screen app). `--vv-top`, `--vv-h`, `--vv-pad` and
  `data-keyboard` (`src/shared/keyboardViewport.ts`) hold only while
  `keyboardUp()` says so: a field that takes typing has focus, the page is
  showing, and the visual viewport is shorter at scale 1. iOS can put the
  keyboard away while the app is in the background and send no
  visualViewport event on return, so the box is also measured again on
  `visibilitychange`, `pageshow`, `focusin`/`focusout` and window `resize`.
  Never set those values from anywhere else. Pinned in
  `keyboardViewport.selfcheck.ts`.
- **The page fills the screen, keyboard or not** (#page-fills, Grant
  2026-12-21 on an iPhone, 2026-12-31 on an iPad: Messages ended a third of
  the way down, Personnel above an empty band). `.dir-app`,
  `.pub-app`, the public menu, the wide public layout and the sign-in screen
  take `var(--app-h, 100dvh)`, never `100dvh` alone. The same module writes `--app-h`, the larger
  of the visible height and `clientHeight`, and never asks whether a keyboard
  is up. Neither of the others will do alone: iOS can leave `100dvh`
  keyboard-sized on return to a Home Screen app, and the visible height is
  short with no field in focus while a keyboard slides away, leaves its small
  bar, or is Safari's own. `clientHeight` stayed right in every step logged
  (iOS 27.2 Simulators, iPad and iPhone). **iOS 27.3 obeys
  `interactive-widget=resizes-content`**, which 27.2 ignored: the page then
  ends above the keyboard or an iPad's small bar, at the last place iPadOS
  reported (his iPad, 2027-01-01: 932 of 1000 with the bar). So
  `initKeyboardViewport` turns it into `resizes-visual` on iOS only; no page
  may set it there again. iOS also scrolls the WINDOW to lift a
  low field over the keyboard, and leaves it lifted when the keyboard's own
  hide key is used (the field keeps focus, a small bar stays). 400 ms and
  1200 ms after focus leaves, the app comes back or more of the page is in
  view, a page with nothing to scroll is put back to the top: never pinched,
  never for a field tapped since, and with a field in focus only when no
  keyboard covers the page, or on return to the app if the field is in view
  without the lift. The small bar is no keyboard: `coversPage` tells them apart
  in pixels (a share of the page could fail on a smaller iPad), and `reveal` in
  `autoGrow.ts` asks it too before it moves the page. On paper
  `--app-h` is `auto` and the shells stop clipping, for both orgs (`base.css`),
  or a printout stops at the window's height. Large text ZOOMS `.pub-app`, and
  zoom enlarges these numbers too: inside it every `dvh`, `--app-h`, `--vv-h`
  and `--vv-top` is divided by `--pub-zoom` (`TextSize.tsx`), or the tab bar
  and the menu's foot are off the screen. Over the small bar a drawer stops at
  the bar (`drawerHeight`), not at the larger height iOS says is covered. A
  page just shown asks for a scroll of 1 that moves nothing: a Home Screen app
  loaded again with its keyboard up leaves the header undrawn until then. The sequences are replayed in `keyboardViewport.selfcheck.ts`.
- **Never `blur()` a text box because the app went away or came back**
  (#keyboard-return, Grant 2026-12-31: back on his iPad, no keyboard, only
  iPadOS's small bar, whose menu said "Hide Keyboard"). Tried on iPadOS 27.2
  in the Simulator, in Safari and as a Home Screen app; that exact menu was
  never seen there and nothing is confirmed on his iPad. What was seen:
  - Left with the keyboard up, for seconds or minutes, and opened again:
    iPadOS puts the keyboard away and brings it back within about a second,
    because the box still has focus. A blur would end that.
  - The bar alone shows when iPadOS has a hardware keyboard and "Show
    Keyboard" is not chosen in the bar. It also shows when a hardware
    keyboard connects while the app is away or has just come back. A bare
    page with none of our code does the same. A blur and a fresh tap then
    gave the bar again, not the keyboard.
  - No listener of ours on the return focuses, blurs or replaces a box, but
    for the one-shot stuck-cache reload (`firebase.ts`).
  - A keyboard from another maker (a test one, Jan 2027) came back too: after
    it opened its own app, was put away, crashed, was frozen or was killed
    while the Hub was away. `clientHeight` stayed right every time.
  A fix for this needs a stuck state on a real iPad that it is shown to free:
  the screen test (#screen-test, `aiso-messages.md`) is there to catch one.
- **Nothing paints under a header on an iPhone** (#header-bleed, Grant
  2026-12-19: "nothing should go behind the header and then be seen above
  it"). `-webkit-overflow-scrolling: touch` makes its scroller a stacking
  context in iOS WebKit only, so a drawer inside `.dir-content` or
  `.pub-content` sat under the sticky header whatever its z-index, and Chrome
  never showed it. Never set it (momentum scrolling is the default since
  iOS 13). Every overlay in `OVERLAY` (`hub2Dissolve.ts`) takes a z-index above
  its shell's header (`.dir-header` 100, `.pub-header` 50); a new modal uses
  `var(--z-modal)`. Check a stacking bug on the iOS Simulator, not in Chrome.
  Pinned in `hub2.selfcheck.ts` §8b.
- **A staff page name never runs under the header buttons**
  (#header-title-fit, Grant 2026-12-19). The name is one line that ends in
  "..." (uiUpdates.css), its column shrinks, and `.dir-header` keeps 8px
  before the first button (4px at 359px and under). AISO's phones take 15px up
  to 480px and 14px up to 400px (personnelLook.css); the school keeps 18px. No
  stylesheet may let a staff page name wrap or overflow, stop its column
  shrinking, or set another header gap. Pinned in `hub2.selfcheck.ts` 8c. The
  same one-line rule reaches the player page's name above 480px; on an AISO
  phone it wraps and is read whole. On AISO's office the name had only "..." at 320px and
  nothing at 280px, so below 375px Player view is its eye alone, from 375 to
  480px its words stand on two lines, the logo yields up to 480px, and on a phone the Display menu hangs from the header's
  right edge (personnelLook.css). A player's name on Personnel and Messages
  wraps by words and is never cut. Pinned in `personnelStaffLook.selfcheck.ts`.
  AISO's public pages follow the same rule (#public-fit, personnelLook.css):
  the header measures its own room (`container: pubhead`), so the orchestra's
  name takes two lines, then the logo and at the narrowest Share step aside
  before anything is squeezed, and on a phone the Display menu hangs from its
  right edge; Home's tiles, Coming up rows, page titles, an event's date and
  Sync to my calendar wrap by words; the month grid's columns may shrink; the tab bar's
  words get smaller only on the narrowest bar. Pinned in the same self-check.

## Tick lists: one box, one row (Dec 2026, #tick-lists)

Grant, 2026-12-19, on AISO's Program order: "There is no checkbox, there's no
division, and there's no clarity of lines." The empty box was drawn with
`--dir-border`, which the glass look had made transparent.

- `src/shared/tick.css` is the ONE checkbox: every `<input type="checkbox">`
  in `src` carries `className="tick"`, and a drawn box (a row that is a
  button) is `<span className={`tick${on ? ' on' : ''}`} aria-hidden />`.
  Never style a checkbox on one screen, and never give a box a class of its
  own again.
- The box's edge is `--tick-line` (muted text colour), never `--dir-border`
  or `--pub-border`. Ticked is filled with a drawn check, so the state is not
  colour alone.
- A multi-select list's row is `tick-row` (a hairline between rows, 44px);
  items of a list whose row holds other controls take `tick-lines` on the
  list. A long list scrolls in `tick-list`.
- `tick.selfcheck.ts` pins every checkbox, the rows of each list, and the
  3:1 colour pairs for every org; a new checkbox without `tick` fails it.

## Keyboard access and readable marks (Dec 2026, #keyboard-marks)

- **Status marks are measured** (#status-marks):
  `src/director/statusMarks.selfcheck.ts` reads `director.css`,
  `uiUpdates.css` and `personnel/personnel.css` and requires every
  `.dir-status-badge`, `.dir-event-status` and active roll button to clear
  4.5:1 in light and dark. Amber and green fills take `--dir-mark-ink`; red,
  teal and violet use the deeper `--dir-*-fill` tokens with white. A new mark
  gets a pair there, or the check fails.
- **A clickable row needs a keyboard way in** (#keyboard-rows): a `div` with
  `onClick` gets a real `<button className="dir-open-title">` on its title,
  whose click bubbles to the row. Never a component declared inside another
  component (Schedule's `eventCard()` is a function for this reason): it
  remounts on every render and drops focus.
- **One Escape closes one overlay** (#overlay-stack): `useModalA11y` keeps a
  module-level stack of open overlays; only the top one answers Escape and
  traps Tab, and a key press one overlay answered is never taken by the one
  under it. Pinned by `src/shared/useModalA11y.selfcheck.ts`. Open order
  decides the top, so an overlay that mounts already holding an open child
  would land under it; nothing opens that way today.
- **Skip link** (#skip-link): `SkipToMain` (`src/shared/SkipToMain.tsx`,
  styled in `base.css`) is the first child of every shell, outside its nav
  (#one-nav), and points at that shell's `<main id="main" tabIndex={-1}>`.
  One `id="main"` per page: the AISO player page has none because the Player
  view nests it in the Admin Panel. A new shell gets both.

## Drafts: unsent writing is never lost (Dec 2026, #drafts)

Grant, 2026-12-19: an AISO announcement he had typed for seven minutes in the
Chrome app vanished; the only copy left was Chrome's own session file. The
announcement form (both orgs) and Write to players (personnel) now keep every
change in localStorage as it is typed. `src/director/drafts.ts` is the ONE
store: one key per draft, `hub.draft.<kind>.<email>.<id>`, so two windows
never write over each other and another staff member on the same browser sees
none of yours. Not Firestore: an `announcements` doc is a published post.

- **A draft is removed only when its post or message is sent** (Post queued,
  Delete, a broadcast `ok`), or when the form is put back to the post as saved.
  Leaving the announcement form keeps the draft and asks nothing; it asks
  "Discard changes?" only with no signed-in address to keep it under.
- Changes to a posted announcement are one draft per post (`edit-<id>`), and
  Edit carries on from it. A post saved after the draft began shows a warning,
  and Post replaces that newer copy (the draft's `baseUpdatedAt`).
- Kept through sign-out on purpose (keyed by person). The office's per-player
  thread drafts (`hub.officeDraft.*`) are still cleared at sign-out.
- A lost form's text can sometimes be dug out of Chrome's
  `Default/Sessions/Apps_*` or `Session_*` files: a `<textarea>` or `<input>`
  value is saved there as UTF-16 whenever the page pushes a history entry.
- `drafts.selfcheck.ts` pins the store and both screens.

## Post later and expire (Dec 2026, #send-later)

Grant, 2026-12-19: announcements and messages to players can be set to send
later, and announcements to expire after a set time or at a date and time.
"The post time and expire time should be in the same block." ONE block
(`src/director/components/WhenFields.tsx`, a fieldset of tick rows): "Post
now" (ticked) or "Post later" with a date and a time, then "Expire post",
unticked, with a date and a time when ticked and "Up for 1 day / 3 days /
1 week" quick fills. One plain sentence under it. Write to players uses the
same rows ("Send now", "Send later"). Do not split it into two sections
again. On personnel builds "Also email everyone" (#announce-email) is the
block's third row, a child of `WhenCard`, unticked at every open and in no
draft (#email-opt-in); another option joins the same way.
`src/shared/whenPick.ts` is the one reading of the times, pinned with the
block's shape by `whenPick.selfcheck.ts`.

- **Typed times are the ORG's clock** (`ORG.timezone`, through `zonedEpoch`),
  never the device's; a device elsewhere sees the zone named. This changed
  "Send later" on announcements, which read the device's clock before.
- **Expire post is `Announcement.expiresAt`, an exact moment** (epoch ms). An
  "Up for" fill counts from when the post goes up. The older
  date-only `expiresOn` is still read and still written by Change a Day's
  banners and the Hub tools. `isExpired()` is the ONE test, either field takes
  a post down, and every reader goes through it (`visibleAnnouncements`, the
  read-aloud board, the urgent relay's stale check). A form whose expiry was
  not touched writes neither field; one that was writes `expiresAt` and clears
  `expiresOn`. A rewritten change banner clears `expiresAt` (its day is its one
  take-down), in `announceChange` and `hub-calendar.mjs` alike.
- **Write to players sends later from the server, never a browser.** The
  request carries `sendAt` (rules: an int, at most 366 days ahead);
  `memberMailSend` leaves it alone; `memberMailScheduled` (pubsub, every
  minute, one instance) runs `sendDue`, which claims each due request in a
  transaction (no `status` to `'sending'`) and sends it through the one
  `deliver()`. The day's count is taken THEN: no room, nothing is sent and Sent
  shows the refusal. Cancel deletes the request, which the rules allow only
  while it has no `status`, so a message is cancelled or sent, never both. A
  request more than `SEND_LATE_LIMIT_MS` (a day) past its time is never sent,
  and Sent reads it as Not sent. Pinned in `memberMail.selfcheck.ts`,
  `officeCore.selfcheck.ts`, `messages-rules.emulator-check.mjs` and
  `member-messages.emulator-proof.mjs`.
- **Only where `features.sendLater` is on** (org config; ON for AISO since
  2026-12-20, Grant's call: Cloud Scheduler API enabled on `aisymphony-hub`
  and `firebase-adminsdk-fbsvc`, the deploy account, given
  `roles/cloudscheduler.admin`). A scheduled function in a deploy fails
  EVERY function when the project has no Cloud Scheduler or the deploying
  account may not use it (#385, 2026-12-14). Off, `memberMailScheduled` is
  `undefined` (the loader skips it) and Write to players shows no Later.
  Turning it on: enable the Cloud Scheduler API on the project, give the
  deploy account Cloud Scheduler Admin, set the flag, deploy functions, then
  the site. Announcements go up without any of this, but the phone alert for
  one set to go up later needs it (#announce-push).

## Text boxes grow (Dec 2026, #grow-boxes)

Grant, 2026-12-19: every text box can be dragged taller at its bottom-right
corner, grows with its text until it is 75% of the visible screen and then
scrolls, and while an on-screen keyboard is up fits the part above it.

- **Every textarea is `<GrowTextarea>`** (`src/shared/GrowTextarea.tsx`), a
  real `<textarea>` (Chrome's session restore keeps its text) sized on every
  new value. Never write a bare `<textarea>` in `src/`.
- `src/shared/autoGrow.ts` is the rule: `nextHeight` (pure) and `GROW_CAP`
  (0.75). "Visible" is `visualViewport.height`: iOS never shrinks the layout
  viewport for the keyboard. The box is measured in one hidden textarea,
  never by collapsing the real one (the page under it would jump), and
  brought above the keyboard by scrolling its own scrollers, never
  `scrollIntoView` (an iPhone measures that against the layout viewport).
- A size dragged by hand stays until the text grows past it; `max-height`
  stops the drag at the same 75%. An iPhone or iPad draws no corner for CSS
  `resize`, so on a touch screen `grip()` draws one (an inline
  `background-image`) and drags it with pointer events, after stopping the
  touch's default so the page does not scroll. That also stops the tap, so a
  finger that did not drag (`isDrag`) focuses the box itself.
- `textarea { resize: vertical }` is in `base.css`. No stylesheet may set
  `resize: none`, `both` or `horizontal`, or `field-sizing` (it would make a
  restored draft's length the box's starting size).
- `growBox.selfcheck.ts` pins all of it; `index.html` keeps
  `interactive-widget=resizes-content` for Android, and only there
  (#page-fills).

## No cut-off words, anywhere (Dec 31, 2026, #no-cut-words)

Grant: "Every single cut-off text or button that the text doesn't fit inside of,
everything needs to be fixed... this should never be a problem."

- **Words are whole at every width and text size.** A button, tab, pill, name,
  title, date, amount, label or field value wraps between words or its box
  grows. No "…", no split word, nothing past an edge.
- **Only a preview may be cut**: the start of a longer text that opens in full
  with one tap. Each is named, with its reason, in `scripts/cut-words.mjs`. A
  title or a person's name is never one.
- **`scripts/cut-words.selfcheck.mjs` (CI)** fails on an ellipsis, a line clamp
  or one-line text with hidden overflow that is not on that list.
- **Use the two parts**: `Pick` (`src/shared/Pick.tsx`) for a picker whose
  choices are names, since a browser cuts a plain `<select>`; `LineBox`
  (`src/shared/LineBox.tsx`) for a one-line box that can hold a long name,
  title, address or link. A hint in a box is short enough to fit it.
  They are a `<span class="pick">` and a `<textarea>`: a style that names `input`
  or `select` stops reaching the box, so change that rule in the same commit.
- **Wrap with `overflow-wrap: break-word`**, and `min-width: min-content` where a
  row could squeeze a name. `anywhere` splits names: it is for links.
- **An email on screen goes in `EmailText`** (`src/shared/`): it turns after
  the `@` or a dot, and copies plain. A box for one is `LineBox` with
  `inputMode="email"` (`emailWrap.ts`), except a sign-in box (autofill).
- **The save tray sits over the update toast** (`writeTray.css`): never both.
- **Measure with `node scripts/button-fit.mjs`**, by hand, not in CI (`--org
  nwsa`, `--names`, `--text 130`, `--dark`; `--notes` draws each error,
  banner and question, and lists what it could not).
- **A caught error is shown through `plainError`** (`src/shared/`).
