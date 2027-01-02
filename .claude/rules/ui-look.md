---
paths:
  - "**/*.css"
  - "src/shared/hub2*.ts"
  - "src/shared/seasons.ts"
  - "src/public/look.ts"
  - "src/public/PublicLayout.tsx"
  - "src/director/DirectorApp.tsx"
  - "src/director/DirNavGroup.tsx"
  - "src/director/SeasonButton.tsx"
  - "vite.config.ts"
  - "index.html"
---

# The look: Hub 2.0, glass, colors and seasons

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## Colors & background (Sept 2026, #look)

Students pick a top-bar color, a menu color and a page background from the
Appearance (sun/moon) menu → "Colors & background…". Per device, in
`localStorage` (`pub.look`), like the Light/Dark choice — there are no student
accounts to hang it on. `src/public/look.ts` applies it; `look.css` is
everything it changes.

- **A curated palette, never a color picker.** The colors are org config
  (`personalize` in `config/orgs/*.json`); absent = the feature is off. What's
  stored is palette IDS, so a retired color reads as Default.
- **Readability is pinned, not hoped for** (`look.selfcheck.ts`, in the
  self-checks). Header colors must carry the header's white text. Menu text
  takes whichever of white/ink reads (`inkOn`), and every shade `look.css`
  derives from it must pass AA. A page tint may never read worse than the
  stock background, in either theme. Cards keep their own surface.
- **No personal photos** (director's call, Oct 2026). The feature was rolled
  back in late Sept and restored without "Use your own photo"; backgrounds
  are the palette tints plus the drawn `PATTERNS` (staff, dots, piano keys,
  eighth notes, sound waves, vinyl, equalizer) and nothing else. `initLook`
  deletes any leftover `pub.look.photo` from a device. Do not re-add an
  upload of any kind.
- **The menu color covers the rail AND the phone drawer** (#one-nav).
- **Seasonal looks (#seasons, Oct 2026)** — a matched top bar, menu, page tint
  and music-themed drawing for a stretch of the year (Autumn Leaves, Danse
  Macabre, Harvest Overture, Nutcracker, Auld Lang Syne, Love Song, Music In
  Our Schools Month, Rite of Spring, Jazz Appreciation Month, Finale, Steel
  Pan Summer). Director's calls, 2026-10-01: **seasons and secular
  celebrations only, never a religious holiday**; **ON for everyone by
  default**; one tap off (the sun/moon menu on the public site, the emoji
  button in every staff header); **when it ends or is turned off, the
  person's own setup comes back**; the staff side gets it too.
  - `personalize.seasons` in the org config holds the colors and dates; the
    LIST ORDER is the priority (first window holding today wins — short ones
    sit above long ones). Dates are `MM-DD`, `easter` or `thanksgiving`.
  - `src/shared/seasons.ts` decides; `src/shared/seasons.css` draws (and
    holds the staff-side rules, scoped to `.dir-app`). A season PAINTS ON TOP
    and never writes over a saved look — that is what makes "back the way it
    was" free. The only thing stored is the season INSTANCE someone turned
    off (`pub.season.off` / `dir.season.off` = `<id>:<start>`), so next year's
    comes back on. `?season=<id>` previews one out of its dates.
  - `seasons.selfcheck.ts` pins Easter/Thanksgiving, the calendar (every
    season must win days every year, so the order can't bury one), and
    readability on both sides in both themes — including every drawn mark,
    which dark mode lays twice. A new drawing keeps one color and one
    opacity per `<g>` so the check can read it.
  - The staff header keeps WHITE text in every season (no neon there), and
    the Director Panel banner (personnel builds only, #quiet-pages) is never recolored.
- **The staff shells get the same sheet** (#look-staff, Nov 2026, director's
  ask): the palette button beside the season button in all four staff
  headers (`LookButton` in `SeasonButton.tsx`). **Stored APART**, under
  `dir.look`, the way the season switch is already apart per side: a
  director checking the student site must see what students see, and a
  student's pick on a shared laptop must not restyle the director panel.
  `look.ts` is the ONE store for both sides; the staff side paints
  `data-dir-look-*` + `--dir-look-*`, which the staff rules in `seasons.css`
  read for a person's own colors AND the season (the season paints through
  the same values). A staff header keeps white text, neon swatch or not. The
  public tint rule stays scoped to `:has(.pub-app)`; the staff one to
  `.dir-app`. `look.selfcheck.ts` §4c pins staff readability. Known and not
  this feature's: the stock staff muted grey is 4.34:1 on its own page.

## Hub 2.0 look, behind the owner's preview (Nov 2026, #hub2-look)

The new look ("Studio Bright" everywhere, Concert Hall's serif on concert,
event and program titles, Spotlight on concert night) is built behind a
preview only the OWNER can turn on, on their own device. Nobody else sees
any change. Later sessions apply it page by page.

- **The switch** is `src/shared/hub2Preview.ts`, the ONE reader/writer of
  localStorage `hub2.preview`. index.html's boot script (the one that sets
  `data-pub-theme`) sets `data-hub2="on"` on `<html>` before first paint.
  The toggle (`Hub2PreviewToggle`) renders under `isOwner` in the rail AND
  the drawer. It covers the public pages on that device too (same origin).
  **No URL parameter, ever**: a preview must not be shareable.
- **For everyone is one word in the org config** (`hub2.forEveryone`, built
  Nov 2026, false until the director's date, Sun Dec 13, 2026, after the
  last concert). org-statics in `vite.config.ts` writes it into the boot
  script as a literal `true`/`false` (so it is on before first paint, and
  the CSP hashes the final script), `hub2PreviewOn()` answers true so tokens
  and fonts follow, and the owner's toggle hides itself. `hub2.selfcheck.ts`
  §1b pins every link. With it on, the look's fonts join the precache by
  themselves (`globIgnores`), so phones keep them offline at a venue. The
  flip commit also adds a What's New entry (audience `both`), per the What's
  New rule. Flip it on a non-concert day the director can check, and confirm
  the deployed `index.html` says `var hub2Everyone = true;`.
  `scripts/csp.selfcheck.mjs` recomputes every inline script's hash from the
  built page, so a boot-script edit the CSP did not see fails the build.
- **Colors are org config** (`hub2` in `config/orgs/*.json`), injected as
  `--hub2-*` custom properties by `hub2Tokens.ts`. `src/shared/hub2.css` maps
  the existing `--pub-*` / `--dir-*` tokens onto them and holds no color of
  its own. An org without `hub2` (ASYO) has the attribute taken back off, so
  its preview is the stock look.
- **Every rule is scoped under `[data-hub2="on"]`, and specificity is the
  contract** (the shells' CSS loads in different chunks, so file order is
  not). The selectors sit ABOVE the stock dark themes and BELOW a student's
  tint (#look) and a season (#seasons), which keep painting on top. The
  ladder is written out in hub2.css's header. Flag off must stay
  pixel-identical to main: check Home, My Schedule, an event, Calendar and
  director Today at 390px and 1024px, light and dark.
- **Fonts are self-hosted and never precached.** `hub2Fonts.ts` imports the
  @fontsource latin files and is loaded ONLY by dynamic import while the
  preview is on. `globIgnores` keeps `assets/*.woff2` out of the precache and
  one same-origin `runtimeCaching` rule caches them on first use, so a
  visitor without the preview downloads no font file. No Google Fonts (the
  CSP allows none, and the app works offline). Every build gives the
  latin-ext files a range (`fontRanges()` in `vite.config.ts`), so a page
  fetches one only for a letter it holds (Dvořák); without it every page
  fetched them all (70 to 84 kB).
- `hub2.selfcheck.ts` pins the switch, the scoping and the fonts; the
  palette's AA readability (both themes, under every tint and season) rides
  in `look.selfcheck.ts` and `seasons.selfcheck.ts`.
- **Themed so far: the public site** (`src/public/hub2Public.css`, Nov
  2026). Studio Bright everywhere (Plus Jakarta, big tabular times, 12px
  rows, plum selected states, sun "owed" chips); Concert Hall's Newsreader
  titles and gold hairlines on pages carrying `.pub-hall` (event, program,
  Concerts); Spotlight on the check-in pages (`.pub-checkin`,
  `.pub-checkins`) and the public Tonight banner, by re-pointing the
  `--pub-*` tokens inside the stage. Those page
  classes have NO stock CSS (the self-check fails if one gains any), which is
  what lets a component carry them with the preview off.
- **Motion: ONE liquid dissolve between pages, on one clock** (#hub2-motion).
  The look used to carry a per-panel page morph, an arrive stagger, a drill
  slide, a scroll reveal, a pop, a press ripple, a rolling count, a
  self-drawing check and a note burst, each on its own clock. After five rounds
  of tuning ("They don't move at the same rate") all of it was deleted
  (2026-11-10, `docs/design/liquid-dissolve-plan.md`), and the director picked
  the replacement from `docs/design/liquid-dissolve-sample.html` on 2026-11-11:
  "Liquid, slow, smooth". `src/shared/hub2Dissolve.ts` is the ONE mover:
  - **Two copies, an ordinary filter, no backdrop-filter.** The page being
    left is cloned into a `.hub2-ghost` placed BESIDE the live scroller (same
    parent, so every shell rule still styles it; z 39, under the header at
    50/100 and the tab bar at 60, so the bars stay sharp), and that copy melts
    with `filter: blur() saturate() brightness() contrast()`, the contrast
    pivoted on the page colour (`--hub2-bg`). The live page meanwhile hides
    with `visibility` alone while the new page renders into it. At the peak it
    HOLDS (bounded) if the new page still shows `.pub-skeleton-card` /
    `.dir-loading`; then the new page is cloned at the same melt under the
    old copy, the old copy fades while both are formless, the new copy
    clears, and over the last fifth the live page (real glass) is revealed
    under it as the copy fades. A second change mid-way retargets.
  - **Why not a lens.** The first build (PR #237) laid one fixed sheet over the
    page and animated its `backdrop-filter`. Chrome painted it; the director's
    iPhone computed it (32px at the peak) and never painted it, so every change
    was a quick fade. Do not go back to animating a backdrop-filter. Copies are
    `overflow: hidden`, not scrollers: an iPhone draws a scroller as its own
    native layer. Playwright's WebKit screenshots paint NO compositor effect
    (no backdrop-filter, no animated filter), so they cannot verify this;
    Chrome screenshots can, and WebKit can still verify the logic.
  - **Never an ancestor of live glass.** opacity, filter, mask, clip-path or
    mix-blend-mode on an ancestor flattens every card in it, silently. Filter
    and opacity go on the copies only (their glass is switched off: under a
    filter it would be flat anyway); the live page only ever changes
    `visibility`. And never
    the View Transitions API: Safari and Firefox switch `backdrop-filter` off
    for its whole duration (WebKit 302256).
  - **One clock, in the org config**: `hub2.glass.dissolveMs` (1600),
    `dissolveBlur` (32px), `dissolveHoldMs` (1200), emitted as
    `--hub2-dissolve-*`. The curve is the one `LAW` in the module.
    `dissolveMs: 0` turns it off.
  - **Wired in three ways only.** `router.subscribe` in `main.tsx`, registered
    BEFORE the app renders so it runs while the old page is still on screen
    (links, `navigate()`, Back and Forward alike; `changesPage()` keeps a filter
    tap or hash link still). `useDissolvedState()`, a `useState` whose setter
    dissolves, for a page swapped IN PLACE (director, 2026-11-11: "Yes, melt
    those too"): the three staff shells' tabs, Check-In's concert page,
    Schedule's day page (phone widths only), the assignment editor and grade
    sheet, and a form and its editor. A new list-to-page swap uses it too.
    And drawers (`OVERLAY` in the module: the editing drawers, sheets and
    pop-up forms, never a menu or search) melt BY THEMSELVES: a
    MutationObserver sees one arrive or leave after React's commit and before
    paint, so no drawer needs wiring. The page under a drawer stays put; the
    drawer forms out of the peak melt, and a closing one is put back where it
    was as its own copy and melts away. A drawer's copy sits over the REAL
    page, so its pane is the solid `--hub2-surface` (hub2Glass.css), or the
    page shows through it sharp with the form's words on top. On AISO the
    Player view and the Music Library are in `OVERLAY` too.
  - **One tap motion, on the AISO player page only** (#tap-feel; Grant,
    2026-12-06, picked "E, Liquid" from a tappable sample). A tapped button or
    link squishes and settles over 900ms (`member/liquidTap.ts`, imported by
    `MemberApp.tsx` alone, so the school never loads it). Transform only,
    nothing for reduced motion, nothing inside a dialog (the parts reader turns
    pages on taps). `hub2.selfcheck.ts` §7 pins all of it, and that it and the
    dissolve are the only Web Animations in `src/`.
  - **A drawer forming holds the page's taps.** Its copy takes no tap and the
    hidden drawer cannot, so `guardTap` in `hub2Dissolve.ts` drops taps on the
    page until the drawer shows. A focus asked for while hidden does not land;
    once the drawer shows, its `data-autofocus` control gets focus if nothing
    in it has. Pinned in `hub2.selfcheck.ts` §7. Staff drawers that focus
    their panel (`useModalA11y`) still lose that focus under the look; adding
    `data-autofocus` to a panel is the fix when wanted.
  - **Nothing at all** with the look off, reduced motion, reduced
    transparency, or a browser that cannot animate a backdrop filter: the page
    simply changes.
  - `hub2.selfcheck.ts` §7 pins all of it: no animation or transition in the
    look's sheets beyond the three ambient loops in `hub2Glass.css` and `none`,
    no script that animates except `hub2Dissolve.ts`, no literal duration in it,
    no backdrop-filter animated, only copies animated and the live page only
    revealed, copies beside the page, not scrollers and under the bars, the
    gate, and the wiring. A new motion goes on that list on purpose or not
    at all. Verify motion by pausing and seeking (headless Chrome reports
    reduced motion by default; override it and assert the override).
- **The public hub2 rules are `@media screen` only** (all of
  `hub2Public.css`, and the `--pub-*` block of `hub2.css`). Paper (program,
  season fridge copy, Start Guide, QR kit) prints identically with the
  preview on. Keep every new public rule inside that block; the self-check
  enforces it.
- **Teal text reads as text on the page, not only on a card.** Under the
  preview the accent must clear 4.5:1 on the page background, on every
  student tint and on every season's page (`look.selfcheck.ts`,
  `seasons.selfcheck.ts`). The light accent is #0E7585 for that reason
  (4.97:1 on the page, 5.4:1 under white), and it is the staff teal too.
  **The stock public site uses the same teal since Nov 2026** (#contrast,
  director's call): `--pub-accent` in `public.css` was #0d7e8e, 4.46:1 on the
  page. `look.selfcheck.ts` §4b pins the stock accent (with each org's
  `brand` overrides) as text on the page and a card, under white, and on
  every tint. The stock STAFF teal (`--dir-primary`, 4.36:1 on the staff
  page) is still #0d7e8e; the new look replaces it.
- **White on a teal fill takes `--pub-accent-fill` in dark, on the stock site
  and under the preview.** The dark accent is a light teal for TEXT and white
  on it is 2.8:1 ("Add to my calendar", the check-in strip, every Send). The
  stock dark theme (`uiUpdates.css`) re-points `--pub-accent` to
  `--pub-accent-fill` on every white-on-accent fill, inside a `:where()` so it
  adds no specificity and a plum selected state or the Spotlight gold still
  wins; `hub2.css` maps the fill to `--hub2-accent-fill`. An org that sets its
  own dark `--pub-accent` must set its own `--pub-accent-fill` in `brandDark`
  too (ASYO and AS use a purple), or its buttons borrow NWSA teal;
  `look.selfcheck.ts` fails otherwise. `hub2.selfcheck.ts` scans every rule in
  `src/public` and `src/shared` CSS that puts white text on a background using
  `--pub-accent` (solid, as a fallback, or in a gradient: the header, the
  concert-day "Check in") and fails until it is in that list. Inline styles in
  components are not scanned; none exist today. **The header is the one
  exception:** the Aa and sun/moon menus open inside it and show teal TEXT on
  a dark card, which the re-point would drop to 3:1, so a separate
  `:where(.pub-header)` dark rule redraws only its background (still below a
  student's header color and a season). The self-check accepts that rule and
  fails if the header ever joins the re-point list.
- **Staff screens are themed** (`src/director/hub2Staff.css`, imported by all
  four shells): Studio Bright soft cards, big times and numbers (Today, roll
  counts, Gradebook, Check-In), sun on waiting chips and nav badges; Concert
  Hall's Newsreader on a concert's title on Schedule, Today's coming-up list,
  the event drawer (Title field, gold hairline under its labels), the
  concert's roll and roster, and Check-In; Spotlight on Today's concert card
  and on Check-In's page for a concert held today. Components
  carry hooks for it (`data-event-type`, `data-hub2-spotlight`,
  `.dir-today-time`, `.dir-roll-concert`, `.dir-hall-title`) that NO other
  stylesheet may read, so flag off stays pixel-identical. **Prints never take
  the preview**: every staff rule, including the `--dir-*` mapping in
  hub2.css, is `@media screen`, and print gets the stock font back. The
  light `--dir-primary` is the plain accent (#0E7585, one teal for both
  sides), chosen to read as text on the page and under white. The ConcertDayBanner is untouched.
  `hub2.selfcheck.ts` §6 pins all of it.

### "The Higgsfield design", on every page, alive (Nov 2026, #hub2-alive)

When the director says "the Higgsfield design" he means the six mockups made
in his Higgsfield account on 2026-11-02 (Studio Bright, Concert Hall,
Spotlight; phone and laptop). They are not in this repo. On 2026-11-04 he said
the look above had misunderstood him: it took the mockups' colors and fonts
and restyled a handful of screens. He wants it on every page, with much more
motion, and approved a sketch of exactly that ("100 times yes"). The sketch is
the reference: `docs/hub2-alive/concept.html`; design and piece-by-piece plan
in `docs/superpowers/specs/2026-11-04-hub2-alive-design.md` and
`docs/superpowers/plans/2026-11-04-hub2-alive.md`. All of it ships with the
look on Dec 13 by the same one-word flip; nothing new to switch.

- **Parts, not pages.** The look attaches to the ~20 shared parts every screen
  is built from (`dir-btn`, `dir-label`, `dir-section-head`, drawers,
  `dir-ens-row`, segments, empty states; `pub-section-title`, `pub-card`,
  `pub-quick-btn`, `pub-event`, menu items, fields), so every screen changes
  at once, including screens built later. A new screen built from these parts
  needs nothing more. Do not go back to styling screens one by one: that is
  how the first pass stopped at five.
- **The eight motions of that sketch are gone** (2026-11-10): arrive, the
  page change, press, open, choose, count, finish and live. `hub2MotionOn()`,
  `hub2Celebrate()`, `Hub2Count` and their classes no longer exist. The page
  change came back as the one dissolve above; nothing else did. The parts
  stay. Take Roll still never moves on its own.
- **Proof is a contact sheet.** `scripts/hub2-contact-sheet.mjs` drives the
  system Chrome (no dependency) against the fixtures server and photographs
  every routed page, look on or off, at any widths. Run it before saying a
  piece reached every page; the Browser pane draws no frames while hidden.

### The glass (Nov 2026, #glass)

The look is glass: translucent panels that blur a slowly drifting colour
field behind them. The director chose it from `docs/design/glass-sample.html`
on 2026-11-07 (Full glass, Dissolved edges); `src/shared/hub2Glass.css` is all
of it, loaded last by `main.tsx`, and `docs/design/glass-redesign-plan.md` is
the design record.

- **It reaches every page by re-pointing tokens, not by styling pages.**
  `--pub-surface` / `--dir-surface` become a translucent tint, and
  `--pub-border` / `--dir-border` are the app's ONE hairline, `--glass-line`
  (ink 16%), declared on the root AND on `.dir-app` because each shell has its
  own theme switch. A box you type into takes `--glass-edge` (ink 58%, 3:1 or
  more measured from painted pixels) by re-pointing the tokens on itself, so
  state colours still win; a tick box has its own token (`.tick`, #tick-lists).
  Lines are back (#clear-lines, Grant 2026-12-19: the musician side and the
  admin side "should be consistent between both"): never set a border token to
  transparent, and never give a sheet its own hairline or field edge; a stage
  (Spotlight, the sign-in card, the parts reader) sets the same two tokens in
  its own ink. On AISO the one line is the gold rule: `personnelLook.css` sets
  `--glass-line: var(--aiso-rule)` on the root and the staff shell, so the
  office, the player page and the public site draw the same gold; never write
  `--dir-border` to a colour of its own there. Only the chrome (header, menu,
  rail, bars, heroes) is named by hand, because a blur has to sit on the
  element that has something behind it. A class in the glass lists must be one
  the app renders (§ "the list that rots" in `hub2.selfcheck.ts`).
  `hub2.selfcheck.ts` and `personnelStaffLook.selfcheck.ts` pin the lines.
- **A season, or a person's own colors, is IN the glass** (#season-glass,
  Grant 2026-12-22: the glassy look should "include the various season colors
  and backgrounds we created... while still keeping the new glassy look").
  Section 5b of `hub2Glass.css`, reading only values `look.ts` sets, each side
  its own (`--look-*` / `--dir-look-*`):
  - The field's two big lobes take their HUE from the top bar (its neon, when
    it has one) and the menu. Lightness and chroma stay the field's own
    measured numbers.
  - The season's drawing is a background of `body::after`, the field's 60%
    layer. That 60% is its wash (#clear-cards), so it is laid once, dark
    included. It drifts with that layer; it has no motion of its own.
  - The top bar is the same 92% glass in the season's color. The menu is a
    tinted pane, by `data-*-look-tone`: dark (72%, backdrop dimmed), neon
    (80%, dimmed more), or light (cream glass on a light page, a breath of its
    hue over the dark glass on a dark one).
  - Never paint a season on `.pub-app` / `.dir-content` under the look (it
    hides the field), and never give a season a stylesheet of its own: a new
    season is an org config entry plus its drawing in `seasons.css`.
  - `look.selfcheck.ts` §5c runs the real store for every season and both
    sides, fails if any part stops reaching the glass, and pins the words on
    every pane and bar at AA.
- **The backdrop-root trap, found in more than a dozen places:** opacity,
  filter, mask, clip-path or mix-blend-mode on an ANCESTOR of a glass element
  re-points its blur at that ancestor's own subtree, which paints nothing, so
  the glass goes flat with nothing thrown. Always reported as "it does not look
  glassy". On the element itself it is fine. Fade a copy, never a parent.
- **Two theme switches.** `data-pub-theme` on `<html>` (student site) and
  `data-dir-theme` on `.dir-app` (staff). Each glass palette block names both,
  the staff arm through `:is(:has(...))` on the root (a bare `:has()` in a
  comma list invalidates the whole rule on an engine without it).
- **Contrast is measured from painted pixels**, never reasoned: the teal
  accent used as text on the page sets the field's ceiling, and the floating
  tab bar's 70% tint is the one number that is not the sample's.
- **Three ways off, all landing on a solid panel:** blur radii of "0px" in
  `hub2.glass`, `prefers-reduced-transparency`, and no `backdrop-filter`.
- **Screen only and colours from the palette**: no colour literal but
  `white` / `black` / `transparent`, and paper prints as without the look.
- The only motion is the three ambient loops (drifting field, pane shine,
  living logo) and the page dissolve (#hub2-motion), which never animates a
  backdrop-filter.


## Small habits of every screen (Jan 2027, #hub-check)

From looking at every AISO screen, player, Player view and office, in one
sitting, and then every screen of the school's site. Each was wrong in several
places at once, so it is a rule here. Both sites keep them all, but the ones
marked AISO:

- **A time keeps its AM or PM.** `keepTimes()` in `src/director/utils.ts` puts
  a space that cannot break between them. Use it on typed words as they are
  DRAWN (notes, contract lines, History, alerts), never on words that are
  saved, mailed or put in a feed. It keeps the Spanish "p.m." too.
- **No long dash in words a person reads**, English or Spanish: a comma, a
  colon, a full stop or brackets. A lone dash for an empty cell in a table may
  stay. A name already stored with one (`Theory — 9th Grade`) is data: leave it.
- **AISO: one orchestra is not named.** While there is a single ensemble, no filter,
  chip, tag or heading says "Orchestra": each asks for two or more first.
- **A button as wide as its words brings its own side room**, 18 to 20px. The
  look's 10px (`hub2Staff.css`) is for buttons that stretch; on a short word it
  made "Open" and "Next" circles.
- **Red is for off or failed, amber for changed or waiting**, in words as in
  tags. `.dir-today-alert.changed` is the amber one.
- **AISO: a list, not a row of buttons, where one of several is chosen**: what a
  request is about, which player, which template, which device. A screen's
  rarely used actions go under its one More.
- **A form opened from another screen says so once.** `create` in `DirNavOpts`
  is never in the address or the history, so Back and reload do not open it
  again (`nav-intent.selfcheck.mjs`).
- **The menu leaves an open page cleanly.** `go()` in `DirectorApp.tsx`: the
  screen it is already on closes what is open on it, as Back does; any other
  takes the open page's history entry, so nothing bounces it back. The small
  shells' tabs ask about typed words the same way.
- **Every typed form asks before it goes**: ×, Cancel, Back, Escape, a click
  outside and the menu. A new staff form calls `useLeaveForm(fields, what it
  opened with)` (`src/director/useLeaveForm.ts`): put its `typed` on the root as
  `data-typed` and send every way out through `leave()`; a form that is a page
  adds `useBackCloses()`. A button elsewhere that would take a form away asks
  `mayLeave()` first. A save closes at once, and an untouched form asks nothing.
  A public form carries `data-asks` and a `key` on its root
  (`src/public/askBeforeLeaving.ts`, both sites). Pinned in
  `backdropClose.selfcheck.ts`.
- **Every question and notice is the Hub's own box** (#own-question, Jan 2027),
  never the browser's. After one press of Safari's Back on an iPhone (or its
  swipe), `confirm()`, `alert()`, `prompt()` and the page's own `print()` do
  nothing on that page, unseen, until it is loaded again: Delete and Sign out
  looked broken. (Not in the Home Screen app. A window of its own still prints,
  and Share still opens.) In `overlayBack.ts`: `ask(words, 'Delete')` is the
  question, its button named for what it does; `tell(words)` the notice, and
  `tell('Copy this:', text)` what the browser would not copy; `askText(words,
  'Decline')` a question that takes words, null when it is left. All three
  wait, so call `preventDefault()` before one and read `e.currentTarget` before
  it. Words up to the first question mark stand out (not one inside curly quotes
  or brackets, so quote a title with “ ”), the rest is read as words.
  Back and Escape answer no. The reader has its own (`ReaderAsk.tsx`).
  `mayLeave(go)` and `askToClose(changed, go)` run `go` at once, or after a yes.
  Pinned in `backdropClose.selfcheck.ts`, which fails on a browser box anywhere
  in `src/`.
- **Safari on an iPhone paints a button bright blue** when it has a background or
  a border of its own and no `color` (Jan 2027: Today's rows, the month's numbers,
  Approvals). Chrome draws it black, so no picture taken here shows it. `base.css`
  gives every button the colour of the words around it: `:where(button) { color:
  inherit; }`, weaker than any rule, so a button that wants another colour says
  so. The line above it does the same for the letters of every button, list and
  box, which were in Arial where no rule named a font. Pinned in
  `keyboardViewport.selfcheck.ts`.
- **A link inside an open window** leaves the window's own history entry under
  the new page: Back and Forward pass by it (`overlayBack.ts`), so such a window
  may use `closeOnBack`. A page that takes the window's entry for its own address
  (`leaving()` in `EventView.tsx`) takes `__nwsaOverlay` off it, or Back from the
  next page passes by that page too.
- **A page that scrolls inside `#main` keeps its place**
  (`src/shared/keepPlace.ts`): the office, and the public pages on a phone.
  Back returns to where it was; any other move starts at the top, or at its
  `#place`. The player page has its own (`noteLeftAt` in `MemberApp.tsx`).
- **A rehearsal or concert with no time set says "Time TBA"**, on every card,
  and "Next" is never a call that is off or over.
- **A shortened post ends on a whole line.** `ClampedText` measures the text as
  it looks when cut and sets `.clamped`, which gives every line one height and
  drops a typed blank line (`clampedText.css`). A new place that cuts text
  uses it.
- **A dot ends a line, never starts one.** Between two facts write
  `&nbsp;· ` (`\u00a0· ` in a string), or pass the whole line through
  `keepTimes()`. `button-fit.mjs` reports a line that starts with the dot, and
  a shortened post cut through a line.
- **A question beside a row takes a line of its own on a phone** (Remove an
  admin, Delete a person): `flexWrap: 'wrap'` on what holds it.
- **"Cancelled" is said once.** Beside the word itself a change note goes through
  `noteAlone()` or `noteAfterWord()`, not the bare `changeNoteFor()`.
- **An AISO build holds none of the school's staff shells**: `?role=` for one of
  them in the fixtures says "Nothing to open here."
- **A fault both sites show is fixed in `src/shared/bothSites.css`**, which
  `main.tsx` loads on every build. `personnelLook.css` is for what was chosen for
  AISO alone. A school-only fix goes in `quiet.css` or `quietPublic.css`.
- **An icon beside words stands on the middle of its capitals.** Those two
  sheets work it out from the icon's size; do not nudge one by hand.

## Staff screens load when they are opened (Jan 2027, #screens-apart)

Only Today, Take Roll and the calendar come with the director's shell. Every
other screen is `screen(() => import(...))` (`src/director/screen.ts`), and all
of them are fetched quietly two seconds after the first one is up, so a tap is
instant and the service worker already holds them offline. **Never a bare
`lazy()` for a screen**: it says "Loading…" for about 300 ms the first time even
when the file is here. A screen drawn inside another one has a `Suspense` of its
own, or the outer screen hides while it waits. A plain import of a screen
puts all of it back in everybody's first load. **A screen that uses another
screen's styles imports that sheet itself** (the `dir-loc-` rows are in
`locations/locations.css`): nothing else has loaded it. A file that is gone
after a deploy loads the page again, once (`src/shared/reloadOnce.ts`), and a
half-written form on the page is asked about first. That is for the screen
being opened only, never for another one's file. A style sheet that did not come
(the signal went) is asked for again whenever a screen opens (`styles()` in
`screen.ts`): Vite asks for each once only, so a screen would stay without it.
A level's whole page (teacher, assistant, classroom teacher, chaperone) is
`apart(() => import(...), <its loading line>)`, in plain state, not fetched
ahead. Pinned in `nav-intent.selfcheck.mjs` and, for the styles of every screen,
`screen-styles.selfcheck.mjs`.

## A file that does not come (Jan 2027, #first-files)

On Jan 2, 2027 GitHub refused one of the school page's first files (a 503, gone
a moment later) and the page stayed white, with nothing said. Safari keeps such a
refusal: the next visit in that tab, `location.reload()` and a second `import()`
all failed from memory. Only the file asked for afresh (`fetch`, `cache:
'reload'`) AND a new page brings it. So:

- **`index.html`'s first script** notes every file that is lost, asks for each
  afresh and loads the page again, once (`hub.again` in sessionStorage, cleared by
  a page whose files all came). A second time it says so, with Try again. It
  stands before the files' own tags: one refused from memory fails at once.
- **Never a bare `location.reload()` after a lost file**: `loadAgain()` in
  `src/shared/reloadOnce.ts` asks afresh first (the crash card, the reader's Try again).
- **What the first screens are made of takes `lazy` from `reloadOnce.ts`**, not
  from React: one second try each, under a mark of its own. One shared mark would
  be cleared by the file that came and go round for ever for the one that did not.
- `#opening` in `#root` says "Opening …" once a visit has taken a second. Its timer
  is in the script after it: the body waits for the styles, 5 seconds on a slow line.

Pinned in `nav-intent.selfcheck.mjs` (the script runs there) and
`csp.selfcheck.mjs`. Chrome never shows the fault: try it in the iPhone Simulator.
