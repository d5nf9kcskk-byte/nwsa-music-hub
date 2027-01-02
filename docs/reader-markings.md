# Markings on parts (#reader-markings, personnel orgs)

Phase 1 of the reader plan: a player writes on their own part in the Hub's
reader and finds the same marks on every device and every later visit, with or
without signal. AISO only. The school's build and rules do not change.

## What a mark is

A stroke: the tool, a colour, a width, and its points. Points are **PDF points
on the page as the reader shows it at scale 1** (pdf.js's viewport: the page's
own crop and rotation applied, origin at the top-left). Never screen pixels.
Zoom, the sideways fit and the device's size never move a mark. This is the
rule `PdfSigner.tsx` and `pdfStamp.ts` already use.

A pen or highlighter line drawn by hand is cleaned once, as it is kept (Clean
lines, below). Everything else is thinned (Ramer-Douglas-Peucker). Points are
stored to a tenth of a point, six characters each, in one string per stroke.

**Clean lines** (#reader-smooth, 31 Dec 2026; Grant: "They should be smoothed
out... it needs to correct for some of the handwriting, very, very slightly").
An iPad gives the pen's place in steps of half a CSS pixel, about 0.37 pt on a
whole page, so a slow curve arrived as stairs; thinning then left points far
apart, which drew as flats. `smooth()` in `markings.ts` moves each point to a
parabola through its neighbours: up to 20 pt each way on a gentle curve, less
in a small letter, never across a sharp corner. No point moves more than
`SMOOTH_MOST` (0.4 pt; a highlighter's 0.8), and the ends and corners do not
move. `spaced()` then picks the points to store along the drawn line, at most
5 pt apart. The line in hand goes through the same `smooth()`, so nothing jumps
as the pen lifts. Not smoothed: a line held into a clean shape, Shapes,
white-out, and what the precise eraser leaves of a line. Marks kept before this
are not touched: `drawStroke` is as it was, so they are exactly where they were.

**Colour, size and opacity** (#reader-palette, #reader-opacity, 19 Dec 2026;
Grant: "all the main colors available on any marking either normal or
highlight, opacity leveling on any of the lines"). `color` is one of the three
letters every mark was kept with before (`k`, `r`, `b`: the pen's black, red
and blue, the highlighter's yellow, pink and blue) or the paint itself,
`#rrggbb`. The Color panel offers `PALETTE` (eleven main colours, each with an
ink and a lighter highlighter shade; no white, which multiplies to nothing) and
Custom, the device's own colour picker. `w` is any width inside the tool's
`WIDTH_RANGE` (a slider; a stamp's and text's size too). `a` is the opacity,
0.05 to 1, stored only when it is not the tool's own (`ALPHA`: the highlighter
0.45, everything else 1), so an ordinary mark is as small as before. White-out
is always solid. Each tool keeps its own colour, size and opacity on the
device (`hub.partReader.style`). Black, red and blue (a highlighter's yellow,
pink and blue) are always kept as their letters (`keptColor`), so those marks
read the same on a build from before the palette. A mark in another colour is
skipped by such a build (`isStroke`), never drawn wrong; a mark with an
opacity is drawn there at the tool's own opacity. A mark on a shared layer is
kept in black, since a layer draws in its own colour, so every device and the
office's batch print still read it.

## How a player marks (changed twice on 2026-12-13: the competitor research, then its challenge round)

Nothing to save or cancel: every stroke is saved as it is made.

- **Pen or finger (#pen-finger, Grant 2026-12-18).** AISO's concertmaster
  tapped Mark and his finger did nothing until Grant found a hand button at
  the foot: the device had once had a Pencil, and the reader remembered it.
  Grant's rule, now `pointerRole` and `handTurns` in `member/markings.ts`,
  pinned in `markings.selfcheck.ts`:
  1. A stylus and a finger both write, with no button but Mark.
  2. Once a stylus has been on the page, it writes and the hand moves the
     page: one finger drags or scrolls, a swipe or a side tap turns, two
     fingers pinch. A resting palm never draws and never turns.
  3. With no stylus seen, one finger writes. Two fingers down at once move,
     zoom or turn (a two-finger sideways swipe, not zoomed), and the stroke
     the first finger began is dropped, with no dot or line left.
  4. The stylus landing drops a finger's stroke too (it was a palm), and
     rule 2 then holds until the part is closed. It is never kept on the
     device, so a finger always writes again on the next opening. There is
     no "Write with a finger" button any more.
- **With an Apple Pencil.** The Pencil draws the moment it touches the page,
  and when it lifts from that first line the marking tools are there
  (#reader-pencil, below). It can be switched off.
- **A finger turns the page only on a clean tap**, where a Pencil is used. A
  web page is told nothing about palms, so a hand that lands and rests must
  not read as a tap: the touch must be short (`TAP_MS`, 250 ms), nearly
  still (`MOVED_PX`, 10 px) and not within `PALM_MS` (500 ms) of the Pencil
  being on the glass. It is decided when the finger lifts. A swipe that
  turns is over inside `SWIPE_MS` (600 ms). These are starting values for
  the iPad test. On a device with no Pencil, taps are as they always were.
- **Until a Pencil is seen, finger drawing is an explicit mode.** One tap on the
  Mark button: the page wears a coloured frame, the button becomes a large
  Done, one finger draws and two fingers move or zoom the page. It ends on
  Done or closing the part. Since January 2027 a pedal press or a page arrow
  turns the page and leaves the tools open with the same one in hand, as
  Newzik does (#reader-turn-marking). There is no timer. A stroke is kept only when the finger lifts, so a second finger
  landing leaves no dot.
- **Always in the header, in one place:** the tool in hand (its icon; a
  tap opens the tools) and Undo.
- **The tool strip** is one bar floating over the page (#reader-toolbar): pen, highlighter, eraser,
  redo, three colour dots, and page arrows the Pencil can tap. It stays
  until Done; it does not fade or put itself away, and it moves only when
  the player moves it (Moving the tools, below).
- **Strokes** are a fixed width, cleaned very slightly (Clean lines, above). Nothing reads pressure,
  which can be zero in a Home Screen web app.
- The eraser end, or eraser button, of an Android or Windows pen rubs out,
  whatever tool is picked.
- Each ink layer holds at most about a screenful of pixels however far the
  page is zoomed. When a zoomed page is still, the ink lies over the part on
  screen alone, as sharp as the screen (#reader-ink-sharp). While the page
  moves it covers all of the page, a little softer, so no mark is missing from
  what comes into sight.

## Stamps (added 2026-12-13, Grant's request; the tray of 155 on 2026-12-18)

Grant, 2026-12-18: "more stamps in a larger menu area, more that would be
useful for musicians. Also the stamps need to be sizeable." 155 stamps in
`STAMPS` (`stamps.ts`), on twelve pages of the tray (`STAMP_CATS`):
Dynamics (pp to fff, fp, sf, sfz, sffz, sfp, fz, rf, rfz, niente, and the
words cresc., dim., decresc., sub., poco, molto, espr., dolce),
Articulation (accent, staccato, tenuto, marcato, staccatissimo, portato,
stress, the fermatas), Strings (down-bow, up-bow, harmonic, thumb, snap and
left-hand pizzicato, pizz., arco, col legno, sul pont., sul tasto, ord.,
div., unis., con and senza sord., spicc., trem., gliss., I to IV),
Fingering (0 to 5, thumb), Breath (breath marks, caesuras), Accidentals,
Clefs, Ornaments (trill, turns, mordents, tremolo strokes), Tempo (rit.,
rall., accel., a tempo, Tempo I, in 1 to in 6, note values, common and cut
time), Repeats (segno, coda, repeat bars, 8va, 8vb, 15ma, D.S., D.C., To
Coda, Fine, V.S., attacca, segue, a slash), Cues (glasses, watch, look up,
listen, cue, solo, tutti, a2, 1., 2., play, tacet, !, ?), Guitar (added
2026-12-19, #reader-guitar: chord boxes for six strings, up the neck and
four strings, a finger dot, x and o to fill them, string numbers 1 to 6,
strums, tapping, volume swell, a tab clef, P.M., let ring, capo, H, P, sl.,
barré, N.H., A.H., rasg., vib.; 184 stamps, thirteen pages) and More (brass
stopped and open, pedal, an x notehead, mute, l.v., damp, flz., muta). The
first seventeen are the ones stored before the tray grew; every id is kept.
No custom stamps (Newzik has none either), no rotation.

- **One Stamps button** on the tool strip opens the tray: Recent (the last
  sixteen put down), Starred, then the twelve pages. It floats over the foot
  of the page, so opening it moves nothing. A pick shuts it, so the next
  touch puts the stamp down; the Stamps button opens it again.
- **Sizes.** Each stamp keeps its own size for new ones (the tray's foot,
  "New mezzo forte", or the Color panel's Size slider; `hub.partReader.stampSize`), from 6 to 40 points. A stamp on the page is sized after it
  is put down: put down, moved or tapped, it is CHOSEN (a dashed box with a
  round handle off its corner); drag the handle, or use the tray's "This
  mezzo forte" slider. The new size is written as one field
  (`strokes.<id>.w`), with its Undo, and changes nothing else (new ones keep
  the size their own slider says). The tray's foot also stars the stamp in
  hand, or erases the chosen one.
- **Putting one down.** Pick a stamp, then tap the page; or press on the page,
  slide, and let go where it should sit; or drag it out of the tray and drop
  it on the page. Let go over the tray or the bars and nothing is placed.
- **Moving one.** With Stamps in hand, press on a stamp already on the page
  and drag it. Pressing anywhere else puts down a new one.
- **Erasing.** The eraser takes a stamp as it takes a stroke. Undo and Redo
  cover placing, moving and erasing.
- **Pencil and finger** follow the rules above: the Pencil always can; a
  finger can in the explicit finger mode, and not once a Pencil has been on
  the page (then its tap on the tray only picks the stamp). A second finger
  drops the stamp being placed or moved.
- In the stamps' colour and opacity (the Color panel), like every tool.
- Concert mode puts the stamps away: the Pencil writes with the pen there.

**Storage.** A stamp is one entry in the page's `strokes` map, written by the
same merge: `{ tool: 'st', g, color, w, pts, t }`, where `g` is which stamp
and `pts` is ONE point, its centre, in the same page points as a stroke. So
sync, offline, concert books, a replaced part, the caps and the index limits
are those of strokes, and the rules needed no change (they bound the map and
do not look inside a stroke). A move writes only `strokes.<id>.pts`; an erase
only `strokes.<id>.x`. A move on one device and an erase on another both
land: the stamp is erased, and Undo brings it back where it was moved to.
Two moves of one stamp: the later write stands; a size is written the same
way, as `strokes.<id>.w`. A build that does not know a stamp id (one of the
stamps added on 2026-12-18, on a device not yet refreshed) skips the entry;
it never draws it wrong. The ids are stored, so they are never renamed.

**The drawings.** Every musical sign is the outline of its glyph in the
Bravura font (Steinberg's SMuFL font, SIL Open Font License 1.1; the
licence ships with personnel builds as `bravura-OFL.txt`), kept as a path in
`stamps.ts` and filled by `drawGlyph` with moveTo, lineTo and the two
curves. No font file is loaded, so a stamp looks the same on every device and
the office's batch print draws the same path in PDF operators. A stamp's em
is `STAMP_EM` (1.7) times its size, with Bravura's proportions between signs.
That number keeps the first 17 stamps, which were drawn by hand before, within
15% of the height they had, so marks already on parts did not shrink or grow
(the dynamics are now Bravura's engraved letters, wider than the device's
italic was, and the up-bow is narrower). At the starting size a sign is about
40% larger than an engraver would set it, as the hand drawings were;
`emOf` corrects the four that the hand drawings drew far from an engraver's
proportions (fingerings, the staccato dot, the breath mark, the up-bow), and
`markings.selfcheck.ts` pins all 17. A stamp is found under a fingertip
however small, as `hitsStroke` gives every stamp a quarter of its size each
way. Words are the device's italic serif (Times
New Roman, then Times, Georgia), and Times italic in the batch print. The
glasses are drawn by hand in the generator. `scripts/gen-stamps.cjs`
writes `stamps.ts` from the Bravura release and checks each glyph's box
against SMuFL's metadata; it is run only to add a stamp.

## Text and white-out (Phase 2, #reader-tools)

Two more tools on the strip, each one entry in the page's `strokes` map like
every other mark, so the merge, the eraser, Undo, Redo, the size cap and the
shared layers treat them as they treat a stroke.

- **Text** (`{ tool: 'tx', s, color, w, pts, t }`): pick it, tap the page,
  and type there ("Words typed on the page", below). 500 characters at
  most, upright, its lines broken by `\n`, 1.2 times its size apart; the point
  is the left end of the first line, half-way up. A build from before 2027
  skips one of more than 80 characters (`isStroke`). A tab left open since 1
  January 2027 draws it on one line and, when it is opened with Text and shut
  there, keeps 80 characters of it; Undo there brings it back.
- **White-out** (`{ tool: 'wo', color, w, pts, t }`): a broad stroke of
  paper white that covers what is printed. It is drawn on its own canvas
  UNDER all ink, the player's and every shared layer's, and that canvas is
  not multiplied over the page (the ink canvases are, which is why a
  highlighter never hides a note; white multiplied over a page is nothing).
  It is the page's colour whatever colour is picked, and on a shared layer
  too: white, or cream with Sepia on (`paperNow` reads the page's own
  background, and the switch draws the marks again at once). Nothing of that
  is stored, and it is for the screen alone: Save, Print and the marked copy
  are white, as are Crop and the Jump screens, which show no Sepia. The
  eraser takes it off and the print is back: the file is never changed.

A build that does not know `tx` or `wo` skips the entry (`isStroke`).

## Select (#reader-select, 18 Dec 2026, Grant: "Everything that is in Newzik needs to be available in this app")

Select is the lasso on the marking bar. With it in hand a player draws round
marks, or taps one (the top mark under the tap). The marks held show a dashed
box whose dashes move (not for reduced motion), a round handle (one shape
alone has handles of its own: "The 13 shapes"), and since 31 Dec 2026 a small
blue menu beside them, as in Newzik. Then:

- **Move**: drag inside the box. The marks are drawn in hand while they move
  (left off the kept ink, `liftedMany`), the box goes with them, the menu is
  away until they are let go, and each mark's `pts` are written.
- **Size**: drag the handle away from or toward the box's middle (0.2 to 5
  times). Every point scales about the middle and each mark's width with it
  (`moved` in `markings.ts`, widths clamped to the tool's range).
- **Two fingers** (#reader-twist): both landing in the box move, size and
  turn the marks at once. Anywhere else they zoom the page, as ever. Lines
  and shapes turn their points; a picture turns by its `r` (degrees); a stamp
  and typed words change size and place and stay upright. Turning starts past
  4 degrees (`TURN_FROM`), so a plain spread tilts nothing. What is held is
  kept whole where it can be seen (`heldTo`: inside trimmed margins, and on the
  half in sight in a half turn). A finger that had begun to move the marks is
  joined by the second where it is. One Undo takes back all of it.
- **The menu** (`SelectMenu.tsx`): Copy, Cut, Color, Delete, and More, which
  holds Duplicate and Opacity. It stands over the marks, else under them, and
  always on the screen and clear of the marking bar (`menuPlace`, `clearOf`).
  A highlight takes the highlighter's lighter shade; white-out keeps its paper
  white and no opacity; marks on a shared layer's draft keep the layer's
  colour; a picture has no colour, so there is no Color for it.
- **Paste where you touch** (#reader-paste-here): with something copied, a tap
  on bare music offers "Paste" and an X there. What is pasted lies round the
  touch, kept on the page, and is held. Copy says "Copied" for a moment. What
  is copied stays in memory, never on the device, so it can be pasted again
  and again, on any page of this part or another.
- On a keyboard: Delete, and Cmd or Ctrl with C, X, V, D. A paste by key on
  the page it came from lands 12 points lower right.

The lasso (#reader-lasso) is drawn with running dashes, and the line stays
round the marks it took: a drag begun anywhere inside it moves them, and it
moves and grows with them. Turned with two fingers, they get the plain box. The
marks taken are drawn over themselves, so each shows in a darker shade of its
own colour until let go; nothing is written for it. A shape taken alone keeps
its handles and its frame instead of the line.

A lasso takes a mark when the loop encloses or touches any part of it, and
then the whole mark (#reader-select-part, Grant, 2 Jan 2027). A line or a shape
by its ink as drawn, width and curves counted; a stamp and typed words by their
box; a picture as it lies. A loop in the empty middle of a drawn circle touches
no ink and takes nothing; inside a filled shape or a picture it does. A quick
slash takes what it crosses. One mark is one thing: strokes are never grouped
by guessing (`lassoed`). Every change writes only the fields it changes, merged by stroke
id like any other write, with ONE Undo that puts back what each mark had
(`change` in `PartReader.tsx`); Delete is the eraser's tombstone; Paste and
Duplicate place new marks with room (`placeStroke`), with one Undo. The
handle follows the stamp handle's rules: a palm where a Pencil is used is the
page's, never a scale; the scale kept is the one the drag reached; marks held
follow their page through a half turn, trimmed margins or score view, or are
let go.

## Shapes and straight lines (#reader-shapes, 18 Dec 2026, the same request)

**Straight lines.** A pen or highlighter line held still for a moment
(`HOLD_MS`, 600 ms, and at least three fingertips from where it began)
snaps straight, from where it began to where it stopped, and from then on
follows the pointer as a straight line until it is lifted. A line that never
stops is kept as drawn. The kept mark is an ordinary stroke of two points.

**Shapes** is a tool of its own, after Text: the 13 in "The 13 shapes" below. Pick one in its card (the last one picked is remembered on
the device), then drag it out on the page: it follows the pointer and is kept
on the lift. A shape takes the shapes' own colour, width and opacity (#reader-shape-look), and on
a shared layer's draft the layer's colour. 
A shape is a pen stroke with two optional fields: `k: 1` joins its points
with straight lines (a line, an arrow, a hairpin, a box, a circle drawn as 48
sides), and `f: 1` fills it (the filled box and circle). A slur is a plain
stroke of 25 points, so older builds draw it as it is. An older build draws a
`k` shape through the same points with softer corners, and a filled one as
its outline. The eraser takes a filled shape
anywhere inside it. Select moves, sizes, recolours, copies and deletes shapes
like any other mark. `newShape` (`shapes.ts`) is pure and tested in
`shapes.selfcheck.ts`; the batch print draws them through the same
`drawStroke` (`section-print.emulator-check.mjs` prints every shape).

## Clear, tool keys and the Undo tap (#reader-trash, 18 Dec 2026, the same request)

- **Clear page** and **Clear part** are in File while a part is open to mark
  on. They erase every mark the pen writes on (one's own marks, or a shared
  layer's draft when the pen is on one) on this page, or on every page of the
  part on the page (in a book, that part's pages only). The reader asks first
  with the count; the marks become tombstones, as the eraser's do, and ONE
  Undo brings them all back (`clearMarks`). On a layer's draft that Undo
  lasts while the pen stays on the layer (the Undo list starts afresh when
  it leaves), and the question says so. Marks made on an older copy stay
  marked so. A part twice in one book is cleared once.
- **One key a tool**, while marking: P pen, H highlighter, E eraser, S stamps,
  T text, L shapes, W white-out, V select (`KEY_TOOL`). Never with Cmd, Ctrl
  or Alt, never while typing in a box, never in concert mode (whose keys only
  turn). A letter of another script (Cyrillic, Greek) goes by the key's
  place (`KeyP` and so on); punctuation and Latin letters with marks never
  pick a tool, so Dvorak, Colemak and BÉPO keep their keys.
- **Two fingers tapped twice** while marking is Undo (once closes the tools, #reader-taps): in each tap both fingers
  land within `TAP_MS` of each other and lift soon after, still, no zoom, and
  no Pencil just before (`PALM_MS`, a palm); judged when the last finger
  lifts; the two taps within `TWO_TAP_MS` (400 ms). A resting thumb is no
  tap. A finger's erase a second finger joins within `TAP_MS` was the first
  finger of such a tap: what it took is put back and nothing is kept for Undo.

## Saved pens and recent colours (#reader-pens, 18 Dec 2026, the same request)

- **Saved pens**: on the marking bar, as in Newzik (since 30 Dec 2026; before,
  in Color). One tap takes a pen up (the tool, its colour, thickness and
  opacity); a second tap opens its settings. What is changed there is that
  pen, where it stands, as in Newzik (#reader-pen-copy, 1 Jan 2027; for two
  days before, a change made another pen). What it drew stays as it was. Plus
  puts a black pen at the end, in hand. Duplicate puts a second one beside the
  pen in hand, and its settings stay open on the copy. Delete pen takes the one
  in hand off. A colour tapped with the eraser in hand repaints no pen: it takes
  up the pen like that, or makes one. Nothing needs plus to be kept. Up to 24
  (`hub.partReader.pens`), the same on every device and behind every door:
  see "The same reader everywhere" below. Five stand there
  from the start (black, red, blue, green, a yellow highlighter); they are
  written only once a pen is added or removed.
- **Their order** (#reader-pen-order, 31 Dec 2026): hold a pen and drag it
  along the row, or Move left and Move right in its settings. The
  highlighter can be first. The order follows the account with the pens.
- **Recent colours**: the last 6 custom colours picked, after Custom
  (`hub.partReader.recentColors`). Safari tells the page of every
  colour chosen during a drag, so colours chosen less than `COLOR_MERGE_MS`
  (1.5 s) apart are one choice, the newest kept. A palette colour never
  joins them (it has its own swatch).
- **Shapes keep a colour, size and opacity of their own** (#reader-shape-look,
  1 Jan 2027), set in the Shapes card: the next shape starts like the last. No
  pen changes with them, and no shape with a pen. They start black, at the pen's
  size, and follow the account (`style.sh`).
- A pen line or a shape's can be 10 points thick, and a shape or a mark held with
  Select as faint as 5%, as in Newzik (#reader-pen-range, 1 Jan 2027). An older copy
  of the Hub does not draw a mark fainter than 10%, and a send drops it: the
  functions go live before the site. **A pen on the bar stops at 10% for now**
  (`PEN_ALPHA`): a device not refreshed yet drops a fainter one as it reads the
  list, and sends the list without it, so it would be gone on every device.

## The same reader everywhere (#reader-setup, 31 Dec 2026)

Grant: "how I set it up under my account should always show up the same for
every single view." The pens and their order, each tool's colour, thickness
and opacity, the recent colours, the eraser's way, the last shape, the
stamps' sizes, stars and recents, and the reader's Settings follow the
sign-in account, in one doc: `readerSetup/{account id}`. The device keeps a
copy to draw from at once and with no signal.

- Two devices that change different things keep both. The later change of
  one thing stands. Pens made on both are all kept, and a pen taken off on
  one is gone from the other.
- A pen thicker than 8 points is thinned to 8 on every device when a tab open
  since before January 2, 2027 changes its pens. Accepted.
- A device that had pens of its own the first time it meets the account adds
  them to the list.
- What came from another device waits until the hand is off the page, and
  until concert mode is over.
- Another person who signs in on the same device sees none of it.
- On each device, on purpose: where the tools sit, half-page turns, the
  automatic turn's seconds, hints already seen, the part left open, and the
  metronome, tuner and piano.

`readerSetup.ts`, pinned by `readerSetup.selfcheck.ts`. The rules must be live
before the site: until they are, each device keeps its own setup, as before.

## Words typed on the page (#reader-page-text, 31 Dec 2026; #reader-text-edit before)

With Text in hand a tap opens a box on the page itself (`PageText.tsx`), in
the size and colour the words will have, and the keyboard with it. The box's
letters are never under 16 pixels (an iPhone zooms the page for less) and are
drawn down to the true size. A tap on words already there (one's own, or the
layer draft the pen is on) opens them to be changed.

Since 1 Jan 2027 they can be more than one line, as in Newzik. Return begins a
line, and a line too long for the page goes on below (`wrapWords` in
`words.ts` breaks the kept words where the box broke them on screen). Over the
words, or under them near the top, a small blue bar holds their size, their
colours (the recent ones first) and Done. A touch on it leaves the keyboard up.
What is picked there is the next new words' too; for words that were there it
is theirs alone. On a shared layer there are no colours. While words are typed
the page lies over its two arrows. Not copied: Newzik's handles at the sides of
the box, which make it wider or narrower. Here the edge of the page does that.

However the typing ends, the words are kept: Done, Cmd or Ctrl with Return, a touch beside them, a
turn, another tool, Done, the part closed, the Hub put away. Only Escape drops
them. The touch that ends the typing does nothing else. Blank or unchanged
changes nothing. New words are then held, with the menu and the handle, so
they can be moved, sized and coloured with Text still in hand. A change writes
only what differs (`s`, `w`, `color`, and `pts` when longer words had to come
back into sight); one Undo each.

## The precise eraser and a longer Undo (#reader-eraser, 19 Dec 2026, the same request)

- **Color, Eraser** (with the Eraser in hand): Whole marks (as before) or
  Part of a line (`hub.partReader.erase`). Part of a
  line rubs out only what it passes over: a pen or highlighter line it
  crosses is cut exactly at the eraser's circle (`cutLine` in markings.ts)
  and what is left becomes new marks, one per piece, like the line (tool,
  colour, width, opacity, time); a filled shape, words, a stamp or
  white-out still go whole (`cutsPart`). Circles are laid every half radius
  along the way since the last sample, so a quick stroke leaves no gaps.
  ONE Undo brings the lines back and takes the pieces away; Redo does it
  again (`eraseUndo`). No room on the page for the pieces: the line goes
  whole and the page-full note shows.
- **Undo** reaches 1,000 steps while a part is open (`UNDO_STEPS`, was 50).

## Hold still to snap a drawn shape (#reader-snap, 19 Dec 2026, the same request)

- A pen or highlighter line held still for `HOLD_MS` is made clean
  (`snapDrawn` in markings.ts, pure). Closed: the nearest point to the
  start in the second half is within a quarter of the loop's size (a
  circle gone round a little short, a little past or twice counts); the
  loop is cut there. A loop with a tail reaching more than a quarter of
  its size outside its own box stays as drawn, so neither is lost.
  A box: the loop fills 88% to 110% of the box of its own slant (the
  length-weighted mean of four times each side's angle; the outermost
  2% of points left out, so jitter does not swell it), so rounded
  corners and long thin boxes count, and a loop drawn round twice (which
  fills more) does not; upright within 8 degrees,
  else clean at its slant. A circle fills at most about 79% of any box,
  a triangle about half. A triangle: three corners that hold the loop's
  area. Else a loop that keeps near the ellipse of its own area, centre
  and spread (second moments) is a circle or ellipse at its own slant,
  upright within 8 degrees. A thin hairpin ends near its start too but
  fills half its box and thins to three points, so it is read as open.
  Open: one corner sharper than 75 degrees with the shorter arm at least
  0.6 of the longer is a hairpin or an accent, made even; between 0.35
  and 0.6 (a check mark, a lopsided hairpin) it stays as drawn; below,
  or a line drawn back on itself, it goes on to the next tests. Bowed one
  way with no sharp corner, a slur, made even. Anything else straightens
  as before (only when it reaches `3 * MOVED_PX` from the start) and
  follows the pointer until it lifts. A shape stays put until the pointer
  lifts; a closed line that is none of those stays as drawn. Known: a
  line with one gentle bend (120 to 140 degrees) reads as a slur.
- Kept as a pen or highlighter line like any other, its corners joined
  straight (`k`) but a slur's. No new stroke field.

## Staves, tuplet brackets and a line's ends (#reader-line-ends, 19 Dec 2026, the same request)

- **Shapes** adds Staff (five lines evenly spaced and a barline at each
  end, filling the box dragged, kept as ONE line so each part is drawn
  once at any opacity) and Tuplet bracket (a hook at each end, an
  eighth of its length, 3 to 6 points; its number
  from the Fingering stamps or Text). `shapePts` in markings.ts. Shape ids
  are not stored: a shape is a pen line like any other. Known: the
  precise eraser cuts a staff into separate lines, and where two pieces
  both hold a retraced part (the top line, a barline) that part draws
  darker below full opacity.
- A held line's end handles are now part of every shape's own handles: see
  "Its own handles" in "The 13 shapes".

## The magnifier (#reader-loupe, 19 Dec 2026, the same request)

- A finger or a Pencil putting a stamp down, moving one, drawing a shape (at
  the end being placed) or dragging the end of a held shape gets a rounded
  square of glass (`LOUPE_PX`, 200px, less on a phone on its side) above the
  fingertip, `LOUPE_GAP` clear of it, showing the page under it `LOUPE_ZOOM`
  (2) times larger, so about 100 points of the music, with the stamp
  or shape in hand and a ring where it lands (`placedAt`: a circle's corner,
  a hairpin's own tip or open end). Below the finger near the top of the
  screen; never off the side. Never for a mouse (the pointer hides
  nothing), never in concert mode.
- Drawn from the reader's own canvases (`showLoupe`), each as the screen
  shows it: the marks multiplied, white-out over the page. Nothing is
  stored; it hides when the hand lifts, or when the Pencil or
  another finger comes down (`noLoupe`). There is one glass: a new
  thing that is placed by hand uses it, never a second one.

## Snippets and pictures (#reader-pictures, 19 Dec 2026, the same request)

Newzik's page snippet and Insert picture, the last two Missing marking rows
in `docs/reader-newzik-parity.md`.

- **Snippet** on the tool strip: drag a box round printed bars. The box's
  part of the PRINTED page (never the marks on it) is drawn afresh from the
  PDF at up to `PICTURE_EDGE` (1600) pixels on its long side, kept as a
  picture, and put on the Copy clipboard. Paste puts it on any page of this
  part or another, as Copy and Paste do (#reader-select); the clipboard is in
  memory only.
- **Picture** on the tool strip: the device's own file input
  (`accept="image/*"`), so the camera, the photo library or files. Made
  smaller on the device first (`toJpeg` in `member/markImages.ts`: on white,
  1600 pixels on the long side, JPEG, under `MAX_PICTURE_BYTES`, 2 MB).
  Then it waits on the Copy clipboard, a line over the page says so, and
  Paste puts it where the music is tapped, on any page (#reader-photo-place).
  Done tapped while it was being made small: it goes on the page at once, in
  the middle, since nothing else would keep it.
- Both are ONE new kind of mark, `im`, in the same `strokes` map: `{ tool:
  'im', color: 'k', w: 1, pts: <the box, top left then bottom right>, i:
  <the image's 20-letter id>, t, a?, r?, x? }` (`makePicture`). `r` is how far
  it is turned, in degrees, about its middle (#reader-twist). With `r`, `pts`
  is its top left and bottom right corners as drawn, turned: points are 0 or
  more, and the upright box of a wide picture on its side near the edge would
  hang off the page (`upright` gives the box back). A device on a
  build from before `r` leaves such a picture out, or, turned only a little,
  draws it upright, until it is refreshed. An Undo there after a turn on a new
  device leaves the old points under the new turn, and the picture looks
  squashed, until both are refreshed.
  So Select moves,
  sizes (keeping its shape), changes its opacity, copies, cuts, duplicates
  and deletes it; Undo, Redo, Erased and Bring back work as for any mark.
  The eraser takes a picture only by its EDGE (`rubsOut`: its full reach
  outside the box, a quarter of it inside), so ink written on a snippet is
  rubbed out without the snippet; a Select tap takes ink before the picture
  under it. It has no colour. An older build that does not
  know `im` leaves it out. A snippet and a picture are the same kind: no
  field says which.
- A picture is drawn as an image, never a live link to the page it came
  from. It lies on the paper canvas with white-out (`onPaper`), under the
  ink, so the player can write on it. While its image loads, a grey frame
  with a cross shows where it is.
- **Own copy only.** A shared layer (#reader-layers) carries no pictures:
  the bytes are in the writer's own space, which nobody else reads. Snippet
  and Picture say so on a layer; a paste onto a layer drops pictures with a
  note; a layer's draft and its published pages leave any picture out
  (`draftLive`, `sentLive`), so the office's batch print has none either.
- **Where the bytes live.** One JPEG a picture at Storage
  `members/markImages/<owner>/<id>` (`markImagePath`; the owner is the
  marks' owner). AISO's storage rules (`scripts/gate-rules.mjs`, the last
  storage substitution): only its owner gets it (`libraryOwner`); nobody
  lists, replaces or deletes one; a create is a 20-letter id, `image/jpeg`,
  at most 2 MB, no download name or encoding of the uploader's choosing.
  Read-only reader: read, none added; no reader: none served. The app never
  asks for a download link; it reads with `getBlob`. Storage gives every
  upload a link that needs no sign-in, so the device then asks the
  `memberLibrary` function (`picture` op, `pictureCommit`) to take it off, as
  a library file's is at commit, with any link the owner made since on their
  other pictures; the caller's own space only. Allowed when the reader is
  read-only too (it only shuts a door). The after-concert cleanup takes off
  any link left, on anyone's picture.
- **Offline.** Each picture is kept on the device first, in the parts'
  IndexedDB store under `members/markImages/` (`MARK_IMAGES` in
  `partStore.ts`), labelled `waiting` until Storage has it and its link is
  off, and sent again when the reader or the player page opens and when the
  signal comes back (`sendWaiting`). A picture fetched from Storage is kept
  there too. Never Cache Storage or the service worker. Sign-out deletes the
  whole store (`clearParts`), so the player page tries the waiting ones once
  more first and its question says how many would be lost
  (`signOutQuestion`), on the player page and on the public menu's Sign out
  row. Staff sign out through AuthGate, which does not ask: a staff
  account's waiting pictures are sent when their reader opens. Bytes are
  sent only if Storage does not have them yet. With no signal a picture not
  on the device is not waited for, and Storage is given 20 seconds
  (`READ_MS`), once for all the pictures of a Save or Print.
- Decoded pictures are kept within a budget of pixels; one drawn in the last
  two seconds is never let go to make room, and all go when the reader
  closes (`clearPictures`).
- **Save and Print** draw every picture into the paper layer of the marked
  copy (`markedPdf`), loaded afresh for it. A copy that lacks one (no signal,
  not yet sent from another device) is handed over without it and with a
  note, and never kept for the next tap.
- **Sending a piece with its marks** (#reader-library): `memberLibrary`'s
  accept copies each picture on them into the recipient's own space under a
  new id, with its link and name taken off, at most `SENT_PICTURES` (40) an
  accept; a mark whose picture could not be copied is left behind.
- Not built: no per-person count or total for pictures (a Storage rule
  cannot count; each is 2 MB at most). An erased picture's bytes, those on
  a deleted library piece's marks, and a snippet never pasted, stay in
  Storage until the player's marks are deleted (Retention). A picture that
  A photo is decoded whole before it is made smaller
  (a 48 MP photo briefly holds about 190 MB). A picture the browser cannot decode (a
  HEIC file on desktop Chrome, say) is refused with "That picture could not
  be used"; an iPhone or iPad hands the page a JPEG from the photo library.

## Where marks live

```
markings/{ownerId}/parts/{partKey}/pages/{pageId}
  { sha256, strokes: { [strokeId]: { tool, color, w, pts, t, x? } } }
```

- `ownerId`: a player's `personnelId`; for staff, `staff:<account uid>`.
- `partKey`: the first 40 hex characters of the sha256 of the part's Storage
  path (the idea of `partLockKey` in `functions/src/partReplace.ts`). The path
  names the part; a replaced file keeps its path, so it keeps its marks.
- `pageId`: the page number in the part, from 1. A page whose doc is full
  spills into a second doc, `<page>b`.
- `sha256`: the copy of the part the page's marks were last made or kept on.
- A stroke: `tool` (`pen`, `hi`), `color` (`k`, `r`, `b`), `w` (width in
  points), `pts` (the points), `t` (made at, ms). `x` (erased at, ms) is the
  tombstone.

## Merge rule

Every write is a merge at a field path: `strokes.<id>` for a new stroke,
`strokes.<id>.x` to erase one or bring it back. Two devices that add different
strokes never touch the same field, so both strokes stay, in any order, online
or not. The only shared field is one stroke's `x`: there the last write wins.

Erasing never deletes a stroke. It sets `x`, so Undo can clear it and nothing
merges destructively. Erased strokes older than a week are dropped only when a
page's doc needs the room.

Firestore's own offline queue carries the writes. A player's phone keeps
Firestore on the device from the second visit after a sign-in (CLAUDE.md,
"Firestore local cache"), so marks made with no signal upload when it comes
back. In the first session after a sign-in the queue is memory only: marks made
offline there are lost if the app is closed before the signal returns.

## Marks made fast (#reader-fast-pen, 31 Dec 2026)

Grant, on his iPad: some quick marks were missed, and "I should be able to
mark as quickly as possible, and it should be able to catch everything."

**Kept marks left the screen.** Every write was kept. But the listener tells
the reader of a write only once the device's own store has answered it, and
each answer is the whole page, so the reader wiped the page and drew it
without the marks made since. The faster the marks came, the longer the queue.
`watchMarks` now lays the writes not yet settled over what the listener says, in
order, each until the Hub has kept or refused it. (Not until the listener shows
the value: an older answer can look like it, and ink just rubbed out came back
for a moment.) A refused mark comes off the page. Nothing stored changed. One
limit: with no signal and the same part open in two tabs, a mark changed in both
shows this tab's change until the signal is back.

**Lines that were lost or changed**, each found by scripted pen events:

- A Pencil landing before the last lift was heard threw the held line away. It
  is kept now, with its own Undo. A finger's is still dropped.
- A dot (a tap) could be kept and never drawn in Safari: the page heard the pen
  at one spot more than once, which made a line of no length. It is a dot now,
  and dots kept before show too.
- Of a flick the page may hear only where it began and ended: it was kept as a
  dot. Where the pen lifts is now part of the line.
- A palm on the marking bar's grip stopped the Pencil. The palm gives way.
- With marking opened by its button, a pen or highlighter line that began on a
  page arrow was lost. It is a line now; a tap still turns the page, right
  after a mark too (it left a dot when the Pencil had opened marking). With the
  tools shut, or another tool in hand, an arrow is only a button, as before.
- After a moment in which the page was busy, "hold still to straighten" could
  run before the moves that were waiting, and bend a line that never stopped.
  It now waits `LATE_MS` (50 ms) more for them, and again if the page was busy
  through that wait too. (A line whose lift never comes at
  all still looks held, and may be kept straight.)

Counted with 400 marks on the page and a real Firestore cache, off the network.
Safari 27.2 is the iPad mini Simulator; the Mac was busy (load 280 to 1,000), so
these are counts, not speeds.

| what was sent | before | now |
|---|---|---|
| Safari: 60 short lines, no gap: off the screen 1.5 s later | 39 | 0 |
| Safari: the same, 4.5 s later | 19 | 0 |
| Safari: 240 lines, 0 to 30 ms apart: gone from the screen at some time | 208 | 0 |
| 40 lines, each begun before the last lift is heard: kept (Safari and Chrome) | 1 | 40 |
| 40 flicks: kept as lines | 0 | 40 |
| 10 lines while a palm holds the grip: kept | 0 | 10 |
| 2 lines begun on a page arrow: kept | 0 | 2 |
| 5 waves, the page busy for 700 ms in each: bent | 5 | 0 |

Not the cause, and left alone: drawing the line in hand. A line of 4,000 points
is drawn whole each frame and still ran at 60 frames a second in Safari.

**Scribble.** An iPad with Scribble on holds back a Pencil's touches to see
whether they are handwriting, and developers have reported quick strokes that
never reach the page (https://developer.apple.com/forums/thread/662874). The
known cure is for the page to take the touch for itself, so the reader does
(`touchstart` and `touchmove`, a stylus on the page only, never on a button).
Neither the Simulator nor Chrome has a Pencil: this one is not proven.

## The ink keeps up with the pen (#reader-pen-lag, 31 Dec 2026)

Grant, after the change above: "Writing fast is much better and a little
smoother, but it's still a little laggy."

**Where the time went.** Drawing the line in hand was never it: under 1 ms a
frame. After each stroke the device's own store answers that the mark is kept,
about 30 ms later, as the next letter begins, and the reader painted every mark
on the page again for that answer, though it held nothing new. With
300 marks the commands take about 2 ms and the drawing of them about 12 ms more,
on a fast Mac. A frame is 16.7 ms, so the first
frames of the next line often came late.

**What changed.**

- `watchMarks` compares each answer with what it has already said. The same:
  nothing is painted (`same`). A change from another device, a refused mark, an
  Undo or an erase is painted as before. The list of erased marks and the count
  of what is not sent still follow every answer.
- So the line `keepMark` draws on the lift is the line that stays, and it is
  drawn as a full paint would draw it, a shared layer's sign included. If the
  page was turned under the pen, the page is painted instead. If a layer lies
  above the one being written on, the line is over it until the hand has rested
  for a moment (`inkDue`), then the page is painted once. It is also painted
  once when the Hub comes back in sight, since a device may let go of what a
  canvas held, and the next line no longer brings it back.
- Only the page docs that changed are read from the store (`docChanges`), not
  the whole part each time.
- **The line is drawn a little ahead of the tip** (`aheadOf`), to where the
  browser says the Pencil goes next. What is on a screen is always a moment old,
  so without this the ink trails. It was in the staff pen test only. Now it is
  everyone's, for the plain pen and the highlighter, and held short: no farther
  than the pen has just come, nor than 12 pixels (2 mm), less as it slows or
  turns, nothing at a sharp turn. It is gone at the lift, or after 34 ms with no
  word of the pen. It is never kept, and never drawn in concert mode. On made-up
  lines (small round letters, a zigzag, a stroke that slows to its end) its end
  is never 2 pixels off the way the pen then goes. Checked in Chrome too: a
  zigzag that slows into its corners, as a hand does, shows nothing past them; a
  scripted pen that turns at full speed shows up to 7 pixels for one frame.
- **A palm's points are kept out of the Pencil's line.** WebKit's own code says
  that the samples it hands with an event are those of the first touch of
  several (FIXME 284852 in `WKTouchEventsGestureRecognizer.mm`). With a hand on
  the page that can be the hand. Samples that do not end where the event is are
  not used. Shown with scripted events; not seen on a real iPad.

**Measured** in WebKit, the engine Safari is made of, on the Mac in a window the
size of an iPad (834 by 1194, two pixels a point), 36 letters with 75 ms between
strokes, `main` and this change turn about, while the Mac was busy.

| part of the way, page with 300 marks | before | now |
|---|---|---|
| whole page painted again, for each stroke | once | never |
| marks drawn for each stroke | 321 | 1 |
| one such painting: commands, then the drawing (median) | 2 ms, 12 ms | none |
| the same, zoomed in twice | 2 ms, 8 ms | none |
| the same, a page with 20 marks | 0.4 ms, 2 ms | none |
| the line in hand, drawn each frame | 0.8 ms | 0.7 ms |
| pen down; the moves of a frame; the lift | 1.0; 0.3; 1.0 ms | 1.0; 0.3; 1.0 ms |
| a line of 1,400 points: each frame; the lift | 1.1; 9 ms | 1.1; 11 ms |

Late frames (over 25 ms) in Safari 27.2, the iPad Pro 11-inch Simulator, the same
page, four pairs turn about, each run started with the Mac's one-minute load
under 25 (it rose past that during four of the eight):

| | before | now |
|---|---|---|
| handwriting | 160 of 1,728 | 67 of 1,728 |
| dots and ticks | 127 of 576 | 20 of 576 |
| one long line | 16 of 1,412 | 1 of 1,412 |

In the four runs that also ended under 25 (two of each), handwriting had 75 of 864
before and 23 now. The line in hand costs the same as before, about 0.4 ms a frame.
How much an iPad gains depends on the iPad and on how many marks the page holds.

Drawn by touch in the same Simulator: no line was cancelled, corners stayed sharp
and each line ended where the finger left. Safari's own guesses ran up to 56 pixels
ahead; the 12 pixel limit is what keeps them out of sight.

**Looked at and left alone.**

- `desynchronized` canvases: Safari accepts the word and does nothing with it.
- 120 frames a second: Safari holds web pages near 60 by its own setting.
- Drawing only the new end of the line in hand: the whole line costs about 1 ms at
  1,400 points, and a highlighter drawn in pieces shows dark joins.
- A smaller canvas for the line in hand: its drawing is a small part of a frame, and it has to
  cover the page.

**The pen test** (File, Pen test, office only) now says how long after the Pencil
moved its ink was drawn, the usual and the longest (`docs/fair-copy/pencil-test.md`).
No real Pencil has been measured: those two numbers from a real iPad are what would
tell.

## Size

A page doc takes at most 600,000 bytes of strokes and 1,000 strokes (Firestore
allows 1 MiB a doc; the rules allow 1,500 strokes). Past either, new strokes go
to the page's second doc. With both full, the reader says the page is full.

Firestore has a second limit, on a document's index entries: 40,000 of them
and 8 MiB in all. A stroke's points are one packed string, not an array, so a
stroke costs about 14 entries, not hundreds; even so the 8 MiB runs out near
2,000 strokes on a page. Two guards (2026-12-13): the `strokes` field is
exempt from indexing in AISO's project (`firestore.aiso.indexes.json`,
deployed by `deploy-rules.yml`; nothing ever queries it), and the 1,000-stroke
cap keeps a page doc inside the limit in a project that has no exemption.
Each new orchestra's project needs the same exemption.

An erased stroke is kept 30 days before a full page may drop it.

A page doc also says which piece and part it is on, in the clear: `path`,
the part's Storage path (`members/parts/{pieceId}/{file}.pdf`), written by
the reader with every stroke that sets `sha256`. The doc's address is only a
hash of the path, so this is what lets marks be matched again when a file is
replaced under another name. Pages written before this (13 Dec 2026) have no
`path` and gain it at their next stroke; nothing reads it yet.

Beside it goes `part`, the music in words: the piece, then the part
("Overture to Die Fledermaus: Flute 2", `partWords`), written by the same
strokes, from a single part and from a concert book alike (#marks-part-name,
13 Dec 2026). A path names a file under one piece's card; when the piece is
programmed again on a new card, the path is new and only the words still
match. Nothing reads `part` yet either: bringing marks back onto a
re-programmed piece is Phase 2, and these two fields are what it will stand
on. At most 200 characters; pages written before this gain it at their next
stroke. Staff's own marks (the Library reader) do not write it.

## Rules

Added to AISO's generated rules only, by `scripts/gate-rules.mjs`
(`firestore.aiso.rules`); the school's `firestore.rules` is untouched and
refuses the path through its catch-all.

- Read, create and update: the owner only. A player is the owner of
  `markings/<their personnelId>` (`isMemberOf`: an honoured sign-in whose roster
  row is active); an Owner, Admin, Personnel or Librarian account of
  `markings/staff:<its uid>`. No staff session reads a player's marks. A roster
  id that starts with `staff:` owns nothing.
- What the rules do not stop: an Owner or Admin decides who signs in as a
  player, so one who invites a second address onto a player's roster row
  signs in as that player and sees that player's marks, as with every other
  player record. Marks are private from colleagues, not from whoever runs
  the orchestra's Hub.
- An owner can write as many pages as they like in their own space (each at
  most 1 MiB, Firestore's own limit). The rules do not count pages.
- A page doc holds exactly `sha256` (a string of at most 64 characters) and
  `strokes` (a map of at most 1,500 entries), and optionally `path` and `part` (short strings). `partKey` is 40 hex characters;
  `pageId` is a number from 1 to 9999, with an optional `b`.
- No client delete.
- The rules do not check each stroke's shape (rules cannot loop a map). Only
  the owner reads the doc, and the reader ignores any stroke it cannot parse.

Proved in `scripts/markings.emulator-check.mjs`.

## Concert books

A concert book is several parts joined into one PDF, with a TACET page for a
piece the orchestra does not play. The reader is given, for each part in the
book, its path, sha256, first book page and page count (`bookSpans`), and maps
a book page back to (part, page) (`pageRef`). Marks made in a book and in the
single part are the same docs. A TACET page maps to nothing and takes no marks.

## A replaced part

Marks are kept by page number. When the page's `sha256` is not the open copy's,
the reader shows the marks and says they were made on an older copy, with
**Keep** (sets `sha256` to the open copy) and **Clear this page** (erases every
mark on it; Undo brings them back). Drawing on the page also keeps them.

## Retention

Marks are private to their owner and stay after the concert. Signing out
does not touch them. A player on the roster keeps every mark, however old.

When a player leaves the roster (#reader-retention, 2026-12-13):
`scripts/aiso-after-concert.mjs` deletes that player's marks, layer drafts
and settings for their parts only once BOTH are true: the roster row is gone
(removed by a run, or deleted in the app), and the newest of those docs was
last written more than 400 days ago (`KEEP_MARKS_DAYS`: a season and a
month). Until then they stay where they are. This softens the first rule,
which deleted them in the run that removed the row.

- The clock is the last write of a mark or a setting, not the last call: by
  the time the row is gone, so are the contracts that named the calls. A
  player marks parts in the weeks of a call, so the two are close.
- The marks stay under the old roster id. A player who is added again gets a
  new id and does not see them by themselves: someone with the Firebase
  console must move `markings/<old id>` to the new id. There is no button
  for it. A player kept on the roster (a sub on the Sub list) needs none of
  this.
- A mark with no time on it is never counted as old.
- The record of which parts a player's device fetched (`partFetches`) goes
  with the roster row at once.
- What a player SENT to a shared layer stays with the part: it is the
  section's now. An Owner, Admin or Librarian can delete a shared page.
- Staff marks are never deleted by the script.
- The pictures on a player's marks (#reader-pictures) go with the marks:
  their folder `members/markImages/<player>/` is deleted first, then the
  marks. The run lists the folders in Storage, so one whose marks are
  already gone (a snippet never pasted) goes by the same rule, and a
  picture's upload time counts as a mark's.

### Taking marked parts away

A player takes their marked parts with them from the reader: open the
concert's parts ("Open my parts", all of them as one book) and Save. The
file is the whole book with their marks and the shared layers on it
(`docs/reader-layers.md`, A marked copy). Only parts the Hub still serves
them can be opened, so this is done before or soon after the concert, not
a year later. There is no separate export screen.

## Around the reader (added 2026-12-13, from the competitor research)

Four small things on the player's page and in the reader. None of them
writes anything to the Hub.

- **Open my part.** The Next call card has one button that opens that call's
  parts in program order: one part alone, or several as a book. A rehearsal
  with no program of its own opens the next concert's book. Concert day
  keeps its own Part book button.
- **Parts come ahead.** Once the page knows a player's parts, each one this
  device does not hold (or holds an older copy of) is fetched, one at a
  time, into IndexedDB only, while the page says how far it has got. It
  runs only while the Hub is open and in front: a phone stops a web page's
  downloads otherwise. Not in the Musician view, and not when the browser
  asks to save data. A part's chip reads "On this device" only after its
  stored bytes have been read back and hashed to the part's `sha256`, each
  time the page loads its list; a part that fails is fetched again.
- **Concert mode** (revised 2026-12-13 after the research's challenge
  round). One button in the reader. Page turns and the Pencil keep working;
  finger drawing, zoom, Save, Print, notes, hints and questions are off. A
  tap on the left 35% of the page goes back; anywhere else goes on. Pedals:
  a held pedal's repeats are ignored, and so is a second press the same way
  inside 150 ms (`PEDAL_MS`); a press the other way is never held back. A
  lock shows in the corner: tap it, then Unlock (no hidden hold). Neither
  Escape nor the browser's Back (an edge swipe on an iPad) closes the part
  while it is on. There is no next-piece switcher to keep: a concert book
  is one run of pages, so the next piece is the next page.
- **Stage check** (cut down the same day). No screen of its own. The
  concert-day card already says when every part for tonight is on this
  device; that now stands on the byte check above. On concert day the page
  also keeps the screen awake itself and says whether it is, asking again
  each time the Hub comes back to the front. Do Not Disturb, Auto-Lock and
  the battery cannot be read by a web app, so the card says them once, with
  "Got it".
- **Back where you were** (#reader-resume, added 2026-12-13). An iPhone or
  iPad closes a web app when it wants the memory, mid-concert too, and
  starts it again at its front page. While the reader is open, the device
  notes what is open (one part, a concert's book, or the Next call card's
  book), whose marks are on it, and the page; every page turn renews the
  note. Closing the reader drops it. A launch that finds a note no older
  than six hours (`RESUME_MS`) opens the same thing at the same page, at
  once. It waits for nothing from the Hub: the note names the part, or
  every part and TACET page of the book in order, so the copies stored on
  the device open with no internet, and after the call's listed end (the
  page then lists no parts for it, and a concert runs past its end). A
  part the device does not hold is asked for as usual, and the Hub still
  decides whose it is. The launch drops the note before it opens and the
  reader writes it again, so a part that will not open is not tried at
  every launch. A part replaced by a shorter one opens on its last page.
  Zoom, the half-page turn and concert mode are not brought back: the
  reader opens unlocked. The note is in `localStorage`, holds names and
  paths and no music, never opens for another sign-in, and goes at
  sign-out.
- **Download for this concert** (#concert-download, added 2026-12-13). A
  button on the Next call card, the concert-day card and each coming
  concert's row in My parts, shown while any of that concert's parts is
  missing from the device or older than the posted copy. It fetches them
  one at a time while the player watches ("Downloading part 2 of 5"), and
  says what stopped it: the part the Hub refused, how many are left when
  the internet drops, or that the device could not store it. Tapping again
  carries on from there. The quiet fetch-ahead stands down while it runs
  and takes up whatever is left when it ends. The tick ("All 5 parts are on this device") is
  never the run's own word: it comes from the checked list, which reads
  each stored part back and hashes it against the posted `sha256`. A part
  that does not come back whole is said so. After the parts, the player's
  marks on them are read once, so the Hub's own offline copy has them
  where the browser keeps one; that step is best effort and no tick stands
  on it. Storing a part already asks the browser to keep the Hub's storage
  (`navigator.storage.persist()`, in `putPart`). A web app cannot download
  in the background: the run stops when the Hub leaves the front, and the
  page says to keep it open. On an iPhone or iPad in a browser tab the
  card asks for the Home Screen first, because parts stored in a Safari
  tab are not in the Home Screen app. The quiet fetch-ahead above stands
  down while a download the player asked for runs.

Not covered: a notification from another app can still show over the Hub;
only Do Not Disturb stops that. A new version of the Hub is never applied
by itself: it waits for a tap on Refresh, and that notice sits under an
open part.

## The Menu, and a word on every button (#reader-menu, 14 Dec 2026, Grant's request; the Menu itself is replaced by the groups, below)

Grant, from his iPad: the icons at the foot were good but it was not obvious
what they meant or why they were in that order, and nothing said the lock
was concert mode, least of all on a phone.

- **While reading, the foot is zoom out, the page number, zoom in, and one
  button that says Menu.** The Menu is one list in words over the foot of
  the page. Its groups: Turning pages (half-page turns, automatic turns,
  turn together), How the page looks (trim margins, fit width, two pages,
  more contrast), Layers (a switch a shared layer), Bookmarks, Practice
  (metronome, tuner, recording), Marks (erased marks, marks in Save and
  Print), and The buttons at the top (a sentence each on Concert, Mark and
  Undo, Send, Save and Print). Every line has its name and, under it, what
  it does; a switch says On or Off in words. It scrolls on a small screen
  and has its own Close. The view, bookmark and tools icons are gone from
  the foot: they were the three trays this list replaces.
- **No top button is a bare icon.** Concert, Mark, Undo, Send, Changes, Save
  and Print each show their word. Under 480 px the title takes the first row
  beside the close button and the buttons a row of their own. In concert
  mode the lock says "Concert mode" and the bar stays one row.
- **Room in each top button** (#reader-top-room, 14 Dec 2026, Grant: "the
  text and icons in the bubbles at the top ... don't have enough margin
  around them"). The icon is 16 px (was 18). From 1100 px up the word is
  beside the icon at 13 px (was 15), 8 px from it (was 6), with 16 px
  either side (was 12). Under 1100 px, a phone and most iPads either way
  up, the word is under the icon at 11 px, 3 px from it (was 1 on a phone),
  with 10 px either side (8 under 480 px; was 6) and 7 px above and below.
  That is narrow enough for all seven buttons to stay on the title's row
  from 744 px up, so the page does not move when Send appears at the first
  mark. The buttons are one group (`.dir-part-reader-acts`): when they do
  not fit beside the title they all go to a row below it, and the title is
  never squeezed away (at 768 px with seven buttons it used to be, and the
  icons with it). At 375 px six fit on one row and a seventh starts
  another. The count of new changes sits in its button's corner. Every button is still at least 44 by 44.
- **Each marking tool is an icon** (since 30 Dec 2026, as in Newzik) and says
  its name in its tooltip and to VoiceOver. The
  layer the pen writes on is the one button with a name on the bar; a tap on it
  opens the layers to choose from (`docs/reader-layers.md`, "Which copy the pen
  is on, and books").
- The first-open hint ends by pointing at the Menu.

The font sizes and corners are the page's own scale (`--m-11`, `--m-box`);
`playerPage.selfcheck.ts` pins the one Menu, the words, and that
`.dir-part-reader-word` is never hidden.

## The groups (#reader-groups, 18 Dec 2026, Grant's request)

Grant, after the concertmaster found the marking view confusing: "The music
marking view needs a major overhaul. Reevaluate where everything is and how
a human would want to easily interact with it." And: "the mark up menu is
too wordy, it should have icons and minimal words explaining what it is.
also there should be sub categories. metronome and half page turns don't
belong right next to each other." This replaces the one Menu above.

Sorted by how often a player reaches for each thing, with an instrument in
hand, the way forScore, Newzik and MobileSheets sort the same things:

- **Every reach, one tap.** Page turns (the sides of the page, a swipe, a
  pedal, the arrows while marking), Mark / Done, Undo (and Redo beside it
  while marking), and in the marking strip Pen, Highlight and Erase, in
  that order, then Stamps, Text and White-out.
- **Occasional, one tap down.** The marking strip's last button, Color
  (Size for white-out), shows the colour in hand and opens a panel of the
  colours, a size slider and an opacity slider (#reader-palette); a colour
  pick shuts it, so the next touch writes. With the eraser in hand a colour picks the pen again.
- **While reading, the foot is three groups and the page number:** View,
  Turns, the page number (tap: type a page) and Practice (Bookmarks
  moved to the top bar, #reader-top-bar below). Each
  is an icon with one word under it and opens its own panel over the foot
  of the page:
  - View: Zoom (Out, In); Page (Trim, Fit width, Two pages, Contrast);
    Layers (one switch a shared layer, with its shape).
  - Turns: Half page, Automatic, Together.
  - Bookmarks: the list and its card (see "Bookmarks" below).
  - Practice: Metronome, Tuner, and Recording beside a piece of one's own.
- **The file is at the top: More** (it was File; #reader-top-bar) opens Copy
  (Save, Print or Share, With marks), Your marks (Erased, Clear page, Clear
  part), what was sent (Changes) and Concert mode.
- **Minimal words.** Every control is an icon with a word or two; what it
  does is its tooltip and is read out after its name. A switch that is on
  is ringed and ticked, never colour alone. A group with something running
  (the metronome, automatic or shared turns) carries a dot.
- **One panel at a time**, and nothing more than one level down. A tap on
  the page while a panel is open shuts it and does nothing else; Escape
  shuts it and puts focus back on its button.
- The first-open hint is two short sentences and points at the buttons at
  the bottom.

`playerPage.selfcheck.ts` pins the three groups and More, the icon and word
on every button and tile, that half-page turns and the metronome are in
different groups, and the tap that shuts a panel.

## The top bar, the marking bar, hidden bars and the page strip (#reader-top-bar, 19 Dec 2026)

Grant, 2026-12-19: match Newzik's workflow, "so all people will be able to
use it out of the box". `docs/reader-newzik-workflow.md` says where Newzik
keeps each control and why it reads as obvious; this is what the Hub's reader
does about it. Colours are #reader-colors (the same file).

- **The top bar, reading.** Always in this order: the way out on the left
  (Close; in a book or a setlist its name with a back arrow; a phone shows
  the X or arrow alone); the piece and part on the page in the middle (a grey
  button when there is somewhere else to go, #reader-title: it lists the
  person's own parts of this piece, then the program, and a tap opens one. A part
  that has to be fetched says "Opening ..." there, never comes in over a take or
  marking begun meanwhile, and says in the reader why it did not come);
  Mark, Bookmarks, Score, Save, Print (Share on a phone) and More on the right
  (Save and Print came out of More on 2026-12-19, #reader-file-top). Undo and Send appear
  there when they have something to do (Undo once there is a mark to undo:
  a Pencil writes in concert mode too). Bookmarks, Save, Print and More are plain
  line icons with no box; the one whose panel is open is filled. A panel grows out
  of its own button in a fifth of a second and points at it (#reader-cards), here
  and on the marking bar, where it stands by its button and goes back into it when
  it shuts (#reader-bar-points); with reduced motion it is just there. Concert mode shows the title and the lock
  and nothing else, as before.
- **The marking bar** (#reader-two-rows, 30 Dec 2026). While marking there is no
  top bar. One floating bar, the whole width, holds everything, in Newzik's two
  rows. The top row: the page arrows, the layer the pen is on (a button: it
  opens the layers' card, `docs/reader-layers.md`), the page number, the grip in the
  middle, then Hide the score, Send when there is something to send, and Done.
  The bottom row: Clear page (it asks first, and one Undo brings the marks
  back), Undo, Redo, the pens and plus, then the tools.
  - Where the bar is under 700 points wide (a phone, or a part beside a score)
    the pens and tools are one strip that scrolls sideways. At 375 wide the
    five pens, plus and the eraser show at once.
  - On a phone on its side the bar is one row, 50 points tall (two rows beside a
    score, where one row would push Done off the end).
  - The rows follow the bar's own width, so turning the device or opening a
    score needs no code.
  - The layer the pen is on is said by name on the bar at every width
    (#reader-layer-name): beside its sign from 700 wide, under it on a narrower
    bar, and in place however the row is scrolled. Nothing about it stands at
    the top of the page.
- **Options next to the tool.** Tap the tool in hand again (Pen, Highlight,
  Erase, Text, White-out): its colour, size and opacity open beside the bar, "1.4 pt"
  and "100 %" beside the sliders. The Color button still opens the same
  panel. Stamps opens its tray and Shapes its card on the second tap.
- **Tap the middle to hide the bars** (`barsOff`, `data-bars="off"`). One tap
  on the middle half of the page (#tap-zones: a quarter each side turns) hides the top bar and the foot; one more brings them
  back. They lie over the page, which does not move or change size (#reader-still). It waits `DOUBLE_TAP_MS` first, so a
  double tap still zooms and is not mistaken for it. Never while marking,
  zoomed (a tap does nothing there, as before) or in concert mode; entering
  Mark or concert mode brings the bars back, and a pending hide is cleared.
  Tab shows them for a keyboard, and a transparent middle button named "Hide
  the buttons" / "Show the buttons" is there for a screen reader. The side
  quarters turn.
- **The strip of pages** (`PageScrubber.tsx`, #reader-scrubber, one strip
  since 2026-12-20). A row of small pictures of every page sits over the foot
  whenever the bars show: the pages on screen are outlined, a bookmark and
  the start of each piece are marked. Slide a finger along it for a large
  picture of the page under it; lift to go there. Pictures are drawn lazily,
  one at a time, and kept for the document. Left and Right, Home and End move
  along it without turning the page. The page number types a page number.
- **The page number and the tools float over the page** (#reader-pills, since
  2026-12-30, as Newzik's). The number is at the top right, under the top bar;
  the tuner, the metronome's tempo and its switch are one pill at the bottom
  right, above the strip. They come and go with the bars. With the bars hidden,
  each turn shows its number at the top right for six tenths of a second. The
  tuner's and the metronome's cards stand on the pill. With Auto-dismiss off the
  bars stay for good, so there the page ends above the tools.

## Moving the tools (#reader-toolbar)

Newzik's toolbar can be dragged out of the way; so can the Hub's (Grant,
2026-12-19). Since 2026-12-30 it always floats, on every screen and either way
up. It never docks into a strip under the page, and while marking there is no
such strip: the page has that room, and the page number is on the bar.

- **The whole bar is the handle (#reader-bar-grab).** Grant, 2027-01-01:
  "grabbing any part of the marking bar in between the page numbers and the
  Done button (anywhere at the top, or anywhere else where there isn't another
  button to grab) should be the grab area." Press any part of it, with a finger
  or the Pencil, and move up or down: the bar comes along. Let go slowly, or
  hold still first, and it stays exactly there, unless an edge is near. It
  goes up and down only, as Newzik's does. (Until 2026-12-30 it could also
  stand on the left or right side.)
- **A button is a handle too, once the press moves.** Held still, or slipping
  less than 10 points up or down (`MOVED_PX`), a press is the button's. Farther,
  it drags the bar and the button is not pressed. An empty part and Move follow
  from 6 points (`BAR_LIFT`). Where the pens and tools scroll, sideways scrolls
  them and up or down drags the bar. A pen held for a third of a second is
  moved along the row, as before. A tap on an empty part does nothing.
- **What shows it.** The grey handle, Move, in the middle of the top row, and
  faint dots on both sides of it, in the empty room between the page number and
  the buttons at the right. They take only what is left over, so no button
  moves for them, and where there is no room there are none. A mouse shows a
  hand.
- **An edge takes hold of it (#reader-bar-edge, 1 Jan 2027).** Moved slowly to
  within 90 points of the top or bottom (`BAR_PULL`), the bar is on that edge,
  the finger still down; pulled away, it holds for 12 points more and is then under
  the finger again, so a hand that trembles on the line does not throw it back and
  forth. On a small screen each edge has a quarter of the way at most, a third to
  hold, so there is always a middle. Moving as fast as a throw it is never held
  (`barHeld`), so the throw is as it was, but that one thrown off an edge can
  stay on it for the first few hundredths of a second, until it is going that
  fast; pulled off an edge, it is held again only below half that speed. Picked
  up or caught beside an edge, it stays under the finger and where it is let go
  (`barLoose`), until it has been on the edge or clear of it. The arrow keys stop
  anywhere.
- **The throw (#reader-throw).** Let go while moving, with a finger or the
  Pencil, and the bar carries on in that direction all the way to the top or the
  bottom (Grant: "It should slide all the way down there in a very Apple way").
  The line between the two is 500 points a second over the last tenth of a
  second (`BAR_THROW`; in the recordings Newzik threw at 1,440 and not at 120).
  Catch it in mid-slide and it stops under the finger. A finger that slides off
  the screen, or that the system takes, has let go like any other. With reduced
  motion it is at the edge at once.
- **How the slide moves.** A third of a second whatever the distance and however
  hard the throw: half way in 0.064 seconds, nine tenths in 0.148, with no
  bounce. Measured frame by frame from five throws of Newzik's own toolbar (183
  to 1,215 points), twice over. It is one CSS transition in `readerMotion.css`,
  the reader's one motion sheet. `glide.ts` starts and stops it, knows nothing
  about the bar, and can move any other thing on the page.
- **A tap on Move** (or Enter or Space) opens its menu: Top and Bottom. The up
  and down keys on Move move it 16 points (Shift: 64), never the page; left and
  right still turn the page. Escape shuts the menu and puts the focus back on
  Move. A tap, a drag or a choice tapped in the menu never leaves the focus on
  Move, so a page-turn pedal (which may send the arrow keys) always turns the
  page.
- **Only the tools move.** A pen or a finger on Move never draws, turns or moves
  the page. One pointer moves the bar; while it does,
  another on the bar moves and presses nothing. Of two fingers at rest
  there, the one that moves has it, whichever came first. When Done (or concert mode) ends marking in the middle of a drag,
  the place is not kept. A touch while the Pencil writes, or while it rests on the
  bar, neither moves the bar nor presses a button on it. Just after it (`PALM_MS`)
  a touch does not move the bar, but a tap presses its button, unless the bar the
  Pencil threw is still on its way. A stamp let go on
  the bar is not put on the page under it.
  While it is being moved, another touch on the page does nothing. While it
  slides, a finger that reached for it and missed leaves no mark; the Pencil
  still writes.
- **Always on screen.** The bar stays wholly inside the gap the bars leave, clear of
  the notch and the home bar (`env(safe-area-inset-*)`), and is as wide as the
  room. Its place is kept as a share of the free room, so a bar
  on an edge is on that edge after the device turns. An arrow key, a turned
  device or a new grab ends a slide first; a device turned under the finger
  keeps the bar in the room there is now. It lies over the page arrows, so an
  arrow never covers Move, and under the panels that hang from the top (File,
  Changes, the practice tools).
- **Panels open on the roomier side.** Color, the stamps, Shapes, Select's
  actions and Move's menu open above or below the bar, and are out of sight
  while it moves. A panel taller than its room
  scrolls. On a short screen (a phone on its side) the stamps open whole at the
  bottom of the screen, over the bar; picking one shuts them. Color and Move's
  menu open there too, and the first-time help is out of sight while marking.
- **Kept on this device**, in one key (`hub.partReader.bar`, version 2). Any
  other version, the docked places of version 1 included, is read as the
  bottom, where the bar starts. Nothing goes to the Hub.

The arithmetic is `barArea`, `barAt`, `barLand`, `barPlace`, `barRoom` and
`barPlaceOf` in `markings.ts`; `placeTools` in `PartReader.tsx` writes the
place straight onto the page, so a drag never renders the reader again.
`markings.selfcheck.ts` pins both, and `hub2.selfcheck.ts` pins the slide.

## The Pencil starts marking (#reader-pencil, 30 Dec 2026, Grant's request)

Grant: "once someone puts the pencil on the screen and it starts marking, after
they lift it up the first time, the marking bar should show up on the screen."

- **On** (Settings, Annotations, "Pencil writes when it touches the page"; the
  default). The first line is written as before. When the Pencil lifts, the line
  is kept, then marking is on, exactly as if Mark had been tapped. Undo takes the
  line back.
- **Off.** Outside marking the Pencil never writes. It drags, swipes and taps to
  turn, and taps twice to zoom, as a finger does; the hand that holds it does
  nothing meanwhile. While marking it writes as always.
- **A two-finger tap, once or twice, begins marking** either way. A second tap
  that begins within 800 ms (`OPEN_TWICE_MS`) of the one that opened the tools is
  the same wish: it undoes nothing and shuts nothing. Later than that, or once a
  line was made, two taps are Undo and one tap is Done, as before.
- **The page does not move as the tools come.** Marking begun with Mark lays the
  page clear of the bars. Begun by the Pencil, the page is held where it was
  (`still`), from the moment the Pencil lands, because the next line is already
  on its way. A bar may then lie over the top of the music, as it does while
  reading. A finger that drags the page up or down, a turn or half turn, a zoom,
  Done, the score coming or going, or a turned device lets it go, and it is laid
  out clear of the bars. Two fingers of a resting hand do not: they change no
  zoom. Beside a score the two panes are held too.
- **A line that lands where a bar just came is a line on the page** (`onBar`), for
  2 seconds after the last one on a note over the page (`WRITING_MS`) and half a second
  on the tools and the page arrows. A Pencil's tap there presses the button, at
  once and once, with no dot left; only a dot within 400 ms and 200 points of the
  last mark is the next dot (a row of staccato). The bars take no pan of
  the browser's while marking (`touch-action: none`), or an iPad would cancel the
  line as it begins; the tools only from 700 px, where they need no scrolling. The
  reader's own box takes no touch at all (#reader-ink-ipad): the page is painted under
  it, and an iPad asks the box on top. A second
  tap on the same spot takes that dot back and presses the button. A hand that was
  resting as the tools came, or lands on them in the next half second, presses
  nothing, whenever it lifts. After those 2 seconds a bar is
  a bar: the player has seen it.
- **The tip that offers the Pencil lets touches through** to the page, all but its
  button. It lay over the music and took the very line it asked for.
- **The pen or the highlighter is always in hand outside marking**, on the
  player's own copy, however marking ended: by itself after a few seconds with
  the eraser in hand, a Pencil would have rubbed out unseen, and with a shared
  layer chosen, the first line would have lost its Undo.
- Nothing changes in concert mode: the Pencil writes there and no bar comes. A
  pen's eraser end opens nothing. A page with no more room opens nothing and
  says so. Not in the standalone reader while its launch is on hold.
- **Not yet tried on a real iPad with a real Pencil.**

## Two and three finger taps (#reader-taps, 30 Dec 2026)

- **Two fingers** tapped anywhere on the music open the marking tools, as Mark
  does and for whoever has Mark. The same tap closes them, as Done does.
  They open with the tool last in hand in this reading (#reader-last-tool); once a
  Pencil has been on the page, with the pen or highlighter, since two touches can
  then be a resting hand.
- **Closing waits 400 ms** (`TWO_TAP_MS`), because two such taps while marking
  are Undo (once the tools have been open 800 ms, #reader-pencil). The second tap counts if it begins in that time. Any other touch, a
  key or a pedal in that time calls the closing off: the player is still at work.
  With a panel open (Color, the stamps), a touch on the page shuts the panel and
  does nothing else, however many fingers it has: tapping a page arrow then shuts
  the panel and turns no page. The next two-finger tap puts
  the tools away.
- **Three fingers** tapped open Crop, wherever its row in the menu is offered
  (Grant: "a tap of three fingers on the screen should bring up the crop
  feature"). While marking, the tools are put away first. Escape leaves Crop and
  stays in the part. Crop itself: `.claude/rules/aiso-reader-crop.md`.
- **One finger on the page, one on the tools or the bars** is no dot: the first
  finger's mark is let go when both come down within `TAP_MS`.
- **What counts as a tap:** all fingers down within `TAP_MS` of each other and
  up again within `TAP_MS`, none moved, no zoom, and no Pencil just before
  (`PALM_MS`). A pinch, a scroll, a resting hand or a finger the system takes
  is not one. In concert mode neither tap does anything. With "Turn pages with
  fingers" off and a Pencil in use, fingers outside Mark do nothing at all, as
  before, so neither do these.
- **What iPadOS does with three fingers.** Its own editing gestures (the small
  Undo, Cut, Copy, Paste bar) act on text boxes, and a web page cannot turn them
  off (WebKit bug 250792). The page has no text box under the music, does not
  let its text be selected, and takes its own touches (`touch-action: none`).
  VoiceOver and Zoom take three-finger taps for themselves; Crop's row in the
  menu and the Mark button work there. If iPadOS takes the touches away, the tap
  does nothing. **Not yet tried on a real iPad.**
- Not in the standalone reader while its launch is on hold.

## Colour for the mode and the state (#reader-colors, 19 Dec 2026, Grant's request)

Grant: "the entire reader view is stark, hard to read, unintuitive, and no
color to help differentiate what is going on." The layout follows Newzik's
(`docs/reader-newzik-workflow.md`, screen by screen), and colour now says
what is going on, one colour a meaning, from the org's hub2 palette:

- **Reading:** the top bar and the foot are plain paper. Mark is the one
  filled button, in the marking colour. The way out is top left, an X with
  the word Close (the X alone on a phone). The title is the book or part;
  in a book a second line names the piece and part on the page, or says the
  page is a tacet.
- **Marking:** the top bar goes and the marking bar comes, tinted and edged in
  the marking colour. Done and the tool in hand are filled with it, and the
  page wears a frame in it. The marking colour is the palette's plum on one's own
  copy (navy at AISO; gold in dark, where navy would not show), and a
  shared layer's own green or violet while the pen is on that layer.
- **Chosen or open:** filled navy with cream words (cream with navy in dark, so it never looks like running):
  the group or File whose panel is open, a setting that is on (with its
  tick), the bookmark you are on, Color while its panel is open. A
  panel's headings are in the accent.
- **Running:** gold. The Turns or Practice group while automatic turns, the
  metronome or turning together run, and the Start or Listen button in the
  tool's box.
- **The page number** is a pill over the page, tap to go to a page.

The colours are `--rd-*` custom properties on `.dir-part-reader`
(member.css), each a hub2 palette token with AISO's own value as its
fallback, so a reader opened from `<body>` (Repertoire, a library) has them
too; the `--dir-*` the reader's rules use point at them. On the player page
the reader follows that page's light or dark; opened from `<body>` it follows
the page-wide theme switch (`data-pub-theme`), the only one it can read there,
which is the device's own unless someone set the two apart. `playerPage.selfcheck.ts`
measures every `background: var(--rd-a); color: var(--rd-b)` pair and every
word on a ground, light and dark, on one's own copy and each shared layer.

## Bookmarks (#reader-bookmarks, 1 Jan 2027)

The button at the top right opens the list: each bookmark's colour, name, piece
and page, and an **i** to change it. **+** makes one. The card opens on the page
you are on, with the name Bookmark 1 (then 2, 3), the colour you used last, and
a picture of the page with arrows to pick another. The tick saves; X does not.
A page holds one bookmark, and the card says when the tick will replace it.

Search finds a name. When two colours or more are in use, the funnel shows one
colour's. **Edit** gives each row a red minus and lets a name be typed over.
Tapping a bookmark goes to it and the bars get out of the way.

A bookmark is kept with its part, so the same one shows in the concert book and
in the part opened alone. Bookmarks are the player's own: nobody else sees them.

## Not in Phase 1

Custom stamps, hairpins (a shapes tool), pressure-sensitive width. Every gap against Newzik is listed in `docs/reader-newzik-parity.md`. (Phase 2 added shared layers, `docs/reader-layers.md`, and
text, fingerings, a breath mark and white-out, above.) Ink feel with a real Apple Pencil is Grant's test on his iPad.

## The 13 shapes (#reader-shapes, 31 Dec 2026)

Newzik's shapes in Newzik's order (`SHAPE_LIST` in `shapes.ts`): slur up, slur
down, bracket with hooks down, bracket with hooks up, crescendo, diminuendo,
line, arrow, staff, box, filled box, circle, filled circle.

- **Up is up whichever way the hand goes.** Slur down and hooks up used to be
  made only by dragging right to left; now each is a shape of its own, and the
  direction of the drag changes neither.
- **A hairpin is level.** It opens as far as the finger goes up or down from
  where it began, and at least 3 points each side, so it is never a flat line.
  A crescendo grows to the right, a diminuendo fades to the right. At the top
  of the page it opens no farther than the room above it, so it stays level.
- **An arrow's head is solid.** It is one line that fills the head with smaller
  and smaller triangles, so there is no fill flag, a see-through arrow is no
  darker anywhere, and print and the shared layers need nothing new.
- **Nothing says which shape a mark is.** It is an ordinary pen line, as before.
  `shapePts` in `markings.ts` is how the marks already on pages were drawn. It
  must not change, or they will not be recognised. Old marks keep their points
  and look the same.
- **Made larger with Select, an arrow is made again** at its new ends and width
  (`scaled`), so its head stays solid. Known: the precise eraser cuts a solid
  head into several short lines, as it does a staff. The plain eraser takes the
  arrow whole.
- **One card** (`ShapesCard.tsx`) holds the drawings, the colours, Size and
  Opacity. It grows from its button and stays open while they change. The first
  touch on the page shuts it: a drag draws at once, a tap only shuts it. So do
  its button and Escape. What it changes is the shapes' own colour, size and
  opacity (#reader-shape-look). On a shared layer it has no colours, since the layer has its own. On
  a small phone it lies over most of the page, so its button is the way out.
  It goes with marking, however marking ends. The custom colour keeps the
  keyboard, or an iPad shuts its picker after one colour.
- **A shape stays held after it is drawn**, with its box and handles. The card
  changes it as well as the next one: seen while the slider moves, kept once
  when it is let go, so one drag is one Undo. An arrow is made again at its new
  size (`resized`). A tap on the page lets it go and draws nothing; a tap that
  shuts the card does only that. A drag draws the next shape, and that one is
  held. A drag that starts on one of its handles
  pulls that handle, as in Select, so tap the page first to begin a new shape
  there. Another tool, another layer, Done and Escape let it go too, and so does the Undo that
  takes it away. Delete, Copy, Cut, Paste and Duplicate on a keyboard work as in
  Select. The arrow keys still turn the page, since a pedal sends those.
- **Its own handles**, as in Newzik, on one held shape, with Shapes or Select in
  hand. A line, arrow, bracket or slur has a hollow square on each end: drag
  one and the other end stays, under the magnifier, the squares out of sight.
  A hairpin, staff, box or circle has up to eight solid squares on its frame: a
  side changes the width or the height alone, a corner both, and the opposite
  side stays (`pullEnd`, `pullSide`). The line keeps its thickness. A small
  shape shows fewer (`gripsOf`), and an end shape under `END_GAP_PX` (24px)
  none. One drag is one Undo; a tap or a jitter under `MOVED_PX` moves nothing.
- **Most shapes drawn before have them too** (not a slanted hairpin), and so does a pen line held still to
  straighten: `findShape` knows a mark by making it again. An arrow from before
  keeps its open head. A mark it does not know (handwriting, a slanted hairpin),
  a group, or a shape too small keeps the one round handle that sizes the whole.
  It never guesses.
- Each square has 44px to touch and the nearest is taken. With Select they reach
  less far on a small shape, so the shape can still be dragged from between them.
  With one finger on the page, a second on a square zooms, as anywhere; with one
  pulling a square, a second on the page ends the pull and turns nothing. An Undo or another device changing the
  shape mid-pull ends the pull.
- A shape held with Select stays held when Shapes is tapped, so its size can be
  changed in the card, which shows the held shape's own size, color and opacity.
- The button on the bar is drawn as the shape picked last, and says its name.

## Half turns where you want them, and tall pages that scroll first (#reader-half-split, #reader-scroll-first, 1 Jan 2027)

- **The half turn's line moves.** With Half-page turn on, a turn lays the top of the next page over this one, and the line between them
  has a dot. Drag it up or down: both pages follow. It is kept for that page. "On every page", beside the dot, sets the whole part. At the
  very bottom that page has no half turn; Settings, Page turn, "Half turn on this page" brings it back. The line stays between the same
  two staves when the page is cropped. Your marks go with their own page.
- While you mark and in concert mode there is the line and no dot, so nothing can be moved by accident.
- **A page taller than the screen scrolls before it turns**, in 0.3 seconds. A red mark at the left edge shows where you were. At
  the bottom, the next press turns the page. Going back lands at the bottom of the page before. Two quick presses of a pedal are never one too many scrolls.
- "Red mark after scrolling" in Settings, Page turn, takes the mark off.
- **A turn shows the back of a page passing over the music** (#reader-curl), the way the page goes, in 0.16 seconds. The new page is there
  under it at once. Settings, Page turn, Animation takes it off; so do less motion, concert mode, the metronome and automatic turns.

Rules: `.claude/rules/aiso-reader-turning.md`. Not tried on a real iPad.
