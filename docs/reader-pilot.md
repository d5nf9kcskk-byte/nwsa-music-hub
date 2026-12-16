# The reader pilot (#reader-pilot, AISO)

How the first AISO concert cycle runs on the reader. The reader is live on
app.aisymphonyorchestra.org. The first service is not before 2027-01-02
(rehearsals), then the concert on 2027-01-03. This page says who does what,
what a player does once, what to do if the reader fails on the night, what to
watch afterwards, and the test that must pass before `scripts/newzik-sync.mjs`
is retired. For how each part of the reader works, see
`docs/reader-markings.md`, `docs/reader-layers.md`, `docs/reader-library.md`,
`docs/reader-longtail.md`. For switching it on or off, see
`docs/reader-addon-runbook.md`.

Text in quotation marks is what the app shows, word for word.

## 1. Who does what, and when

| Who | Does |
|---|---|
| Librarian (or Owner, Admin) | Posts the parts. Marks the Orchestra layer: cuts and corrections for everyone who holds that part. The conductor does this from one of these accounts. |
| Principals | Mark the Section layer for every part of their section, on a concert they are called to. The concertmaster writes every string book. |
| Players | Open their parts in the reader, mark them, and get the parts onto their device before the concert. |
| Grant (Owner) | Runs the Newzik sync. Watches who has their part. Decides on the fallback. |

### Before the first rehearsal

1. Librarian posts the parts: the Bottega ingest, or "Add a part" on a Library
   piece. Librarian checks each part opens for a player whose chair it is.
2. Grant runs `node scripts/newzik-sync.mjs <concert event id>`. The Newzik
   copy is the paper fallback in section 3. Run it again whenever a part is
   replaced.
3. Players put the Hub on their Home Screen (section 2).

### Between rehearsals

4. The Librarian (or Owner, Admin, or the conductor from one of those
   accounts) opens a part, from Repertoire or "My library", taps the pencil
   ("Mark this part"), then "Orchestra", and writes cuts and corrections. "Send
   to orchestra" in the top bar, with a short note, publishes them. Nothing
   shows to players until the Send. A mark goes on one part, not on all: do it
   for each part, and put what everyone needs in the note.
5. Principals do the same with "Section" and tap "Send to section". A
   principal sees the section's other parts listed with "For your section" and
   can Send to them too.
6. Players open their parts: "Open my part" on the Next call card, or "Open in
   order" on a coming rehearsal that has its own program. Players read what
   was sent under "Changes", then mark their own copy.
7. Send changes before the day of the concert where you can. In concert mode a
   Send that arrives does not repaint the page on screen. It shows from the
   next page turn.
8. Grant opens Personnel, the concert, Parts. Beside each player it says "has
   it", "has an older copy" or "not yet", and each piece's heading counts them
   ("12 of 15 have it"). It records that the Hub handed the file over, not that
   a player looked at it. Grant or the Librarian chases the "not yet" players.

### The day before the concert

9. Every called player taps "Download for this concert". It is on the Next call
   card, and on the concert's row in My parts. It fetches the parts one at a
   time ("Downloading part 2 of 5. Keep the Hub open and in front.") and
   stops with a reason if the internet drops. Tapping again carries on. The
   button goes away once every stored part has been read back and checked
   against the posted copy. The concert's row in My parts then shows "All 5
   parts are on this device".
10. On an iPhone or iPad, do this in the Home Screen app. Parts stored in a
    Safari tab are not in the Home Screen app.
11. Players who see "Updated" on a part have an older copy: tap the download
    again.
12. Grant checks Parts again. Anyone still "not yet" gets a message tonight.

### Concert day

13. The Next call card reads "Concert today". It shows the Part book (all the
    player's parts in program order), a list headed "Ready for tonight",
    "Screen kept awake" or the line telling the player to set Auto-Lock to
    Never, and the one-time guide in section 2.
14. On stage, players open the Part book (or one part) and tap Concert. Page
    turns and the Pencil work. Finger drawing, zoom, Save, Print and notes are
    off. To leave: tap the lock, then Unlock (it stays for about 4 seconds).
15. If the Hub is closed by the phone, the next launch opens the same piece at
    the same page, from the copy on the device, if it was closed in the last
    six hours.

### After the concert

16. Grant does section 4. The after-concert cleanup keeps a departed player's
    marks 400 days.

### Paper players and subs: a batch of marked parts

17. The Librarian (or Owner, Admin, Personnel Manager) opens "My library",
    opens the piece on the shelf of posted parts, and taps "Print a section's
    marked parts". They tick the parts and tap "Open N to print". The Hub
    makes one PDF of those parts, in score order, with what was sent on their
    Orchestra and Section layers drawn on, and opens it in the reader. Print
    or Save there. Nobody's own marks are in it, and nothing unsent is in it.
18. A piece with any hire part shows "Hire material: its parts are not
    printed in a batch." and the Hub refuses it as well. One batch holds 9 MB
    of parts: pick fewer and print in two goes. It works with the reader on
    or read-only.

## 2. What each player does once

Every player does these four things once, on the phone or tablet they will
read from. The app shows all four in one box, in a browser tab, before the
player has the Home Screen app. It says the last three again on concert day.

| Item | Does the app show it | Where, in the app's words |
|---|---|---|
| Add to Home Screen | Yes | Home page, under the Next call card, a box headed "Put the Hub on your Home Screen". On iPhone and iPad it says: "Open this page in Safari." "Tap Share (the square with the arrow). No square? Tap the menu button (three lines) first, then Share." "Tap Add to Home Screen. Not in the list? Tap View More first. Then tap Add." "Open the Hub from the new icon and sign in once more." It shows only in a browser tab, not in the installed app. "Hide these steps" hides it, and the page's footer button "Put the Hub on your Home Screen" brings it back. "Show me how" under "Download for this concert" opens it too. |
| Battery, Do Not Disturb, Auto-Lock | Yes, in the same box (since 2026-12-14), and again on concert day | In the Home Screen box: "Before your first concert on this device, once: learn where Do Not Disturb is, set Auto-Lock to Never for the concert, and have the battery above half. The Hub cannot check these for you. It reminds you on the day." On the concert-day card (headed "Concert today"): "Before you go on: turn on Do Not Disturb, set Auto-Lock to Never, and have the battery above half. The Hub cannot check these for you." Button "Got it". |
| Auto-Lock, on the day | Yes | A line in the "Ready for tonight" list: "Screen kept awake" when the page holds the screen on, or "The screen may dim or lock here: set Auto-Lock to Never" when it cannot. The reader itself also asks the device to keep the screen awake while a part is open. |

The box shows in a browser tab only. A player who already has the Home Screen
app sees the three lines on concert day, not before: tell those players the
same words (the Librarian or Grant, by email).

What a player does, in order:

1. Open the Hub in Safari, add it to the Home Screen, open it from the icon,
   and sign in once more.
2. In the Home Screen app, tap "Download for this concert" (section 1, step 9).
3. Turn on Do Not Disturb, set Auto-Lock to Never, and keep the battery above
   half. A notification from another app can still show over the Hub unless
   Do Not Disturb is on.
4. Open a part once while online. Do this before the concert, not at the hall.

## 3. If the reader fails on the night

Take the first step that works. Each step is less disruptive than the next.

1. **Reopen from the copy on the device.** Close the Hub and open it from the
   Home Screen icon. It reopens the same piece at the same page, with no
   internet, if it was open in the last six hours. A part the player stored
   with "Download for this concert" opens with no internet. The player decides
   and does it in seconds.
2. **Airplane mode.** If the page hangs waiting for the network, turn on
   airplane mode and open the part again. Stored parts and the player's own
   marks already on the device open. Marks made offline are saved on the
   device and upload when the signal returns. In the first session after a
   fresh sign-in the queue is memory only, so marks made offline there are
   lost if the Hub is closed before the signal returns. The player decides.
3. **Switch the orchestra to read-only or off.** Grant decides. In
   `config/orgs/aiso.json` set `features.reader` to `"read-only"` or `"off"`,
   run `node scripts/gate-rules.mjs --org aiso`, open a PR, merge when its
   checks are green, then deploy the site and the functions (steps in
   `docs/reader-addon-runbook.md`). The docs give no total time. Live pages are
   cached for 10 minutes after a deploy. The runbook says not to change how
   the reader behaves inside a call window, so this is for between
   rehearsals, not for the middle of a concert. Read-only keeps every part
   and every mark readable and takes away new marks and sends. Off hands each
   part over as a file to save or print, with no reader.
4. **Paper, and the Newzik copy.** Players play from paper, or from the Newzik
   copy that `scripts/newzik-sync.mjs` keeps in Grant's Newzik (setlist
   "AISO New Year's Concert" and the year). It exists only if the sync ran and
   its read-back passed. Marked copies: "Save" and "Print" in the reader
   hand over the part with the player's marks on it (all of a concert at once
   from the Part book).
   The sync puts the parts in Grant's own Newzik and nowhere else (its
   header says so). How a player gets one from there is Grant's to settle
   before the first rehearsal: it is check 32 on his test page. Until it is
   settled, the fallback a player can count on is paper: the batch in
   section 1, step 17, printed before the concert.

Grant writes down which step was used, and after the concert reads section 4.

## 4. What to watch afterwards

| What | Where | What to look for |
|---|---|---|
| Sign-in history | Owner only: the page that lists staff sign-ins (Directors), button "Sign-in history" | Who signed in, and every password set (one line each). A roster row takes one password sign-in at a time. A second entry for the same row cannot set a password while the first is bound. A line for a row you did not expect is the thing to chase. |
| The library sweep | GitHub, Actions, workflow "AISO library sweep" (after every merge to main, on GitHub's clock about twice a day though it asks for hourly, and by hand: `gh workflow run aiso-library-sweep.yml --ref main`) | Every run green. The log prints one count (for example "Swept 1 library."). It clears expired upload tickets and any download link on a library piece or recording. A delete that dies half way is finished by the next run. A red run is a problem to tell Claude about. |
| Firestore and Storage use | Firebase console, project `aisymphony-hub`: Usage, and Billing | Reads, writes and stored bytes after the concert week. Marks have no storage cap beyond per-page limits. The billing alert is Grant's to set, and is not set yet. |
| Player reports | Whoever players write to (the Librarian, or Grant) | Part would not open, part showed white pages, marks missing, screen locked, the Hub closed itself. Record the device, the iOS version and what step of section 3 they used. |
| Erased marks | In the reader: Tools, "Erased marks" (the player's own) | A player who says marks vanished can bring back marks erased in the last 30 days. Tell them. Nobody else can see or return another player's marks. |
| Changes list | In the reader: "Changes" (any player on that part) | Who sent what, when, which pages, the note. Check the Librarian's and the principals' Sends reached the parts. |
| Who has their part | Personnel, the concert, Parts (Owner only) | Every called player "has it". |

## 5. The test before `scripts/newzik-sync.mjs` is retired

`scripts/newzik-sync.mjs` stays. It is the fallback in section 3. It is not
retired, and its Newzik copy is kept up to date, until the test below passes.
Nobody retires it on their own say. Grant signs it off.

**The test is one full concert cycle**, the 2027-01-03 concert or the first
one after it. It passes only if every line holds:

1. Every called player had their parts "on this device" before the concert day
   (Parts shows "has it" for each, and the concert's row in My parts shows "All N
   parts are on this device").
2. Every called player opened their parts in the reader at a rehearsal or the
   concert. The Hub cannot show this: the Parts record means only that the
   file was handed over. Ask each section's principal and count.
3. Concert mode was used on stage by at least N players: N is half of the
   players called, and at least one from every section. Grant confirms N
   before the concert. The Hub does not record concert mode, so ask after the
   concert and write the count below.
4. No one needed the fallback in section 3 beyond step 1 (reopen from the
   copy on the device). No step 3 or step 4 was used.
5. At least three players, on different devices, opened their parts in airplane
   mode at the last rehearsal, and the parts opened.
6. Nothing was fetched from the Newzik copy: no player says they opened it,
   and Grant's Newzik shows no one used it.
7. The checks in section 4 are clean: no red library sweep run, no unexplained
   Sign-in history line, no player report left unanswered.

If any line fails, the script stays, and Grant decides whether to run another
cycle. Sign-off:

```
Concert and date:
Called players:      N:           Used concert mode:
Fallback step used (none, or 1 to 4):
Signed off by Grant on (date):
```

## 6. Known limits, and how subs sign in

**Subs.** A sub is an ordinary roster row with status `SubList`. They sign in
the same way as every player: with their own email and a password they set
from an invitation link. There is no guest link, and none is needed. A sub
whose contract covers the call is served the part for their chair.

**Known limits, not fixed:**

1. An office account's own reader space (its marks, its library, and the
   Orchestra layer marks it wrote) is keyed to its sign-in. If the Owner resets
   that staff sign-in, the space is orphaned. Do not reset a staff sign-in that
   has written Orchestra marks before the pilot ends.
2. A record that a player was handed a part is not removed when they move to
   another section or the principal mark moves. Until they are archived they
   can still read that part's shared layer pages. Page turns work the same
   way.
3. There is no storage cap on marks beyond per-page limits. The billing alert
   is Grant's to set.
4. On AISO's rules only the Owner removes or replaces a player's sign-in that
   is in use, a roster row takes one sign-in, by password or by Google
   (2026-12-14), and a row that has ever had a sign-in takes a new
   invitation at another address from the Owner alone (2026-12-14, "Owner
   only"). An Admin can still invite their own address to a row that has
   never had a sign-in. Through Google that needs no invitation email. It
   leaves an extra entry on the player's card and a line in Sign-in history
   (Owner only). Check both for a row you did not expect.
5. One drawn mark cannot go on every part at once: each part is a different
   PDF. The conductor writes each part's Orchestra layer in turn, and the
   typed note on a Send is what reaches readers of that part.
6. The Hub has no conductor mark on a sign-in. A conductor needs an office
   account (Owner, Admin or Librarian) to write the Orchestra layer. The
   Personnel Manager role cannot.
7. Left from the accessibility pass of 2026-12-14: in a setlist, "Add a piece"
   adds as soon as a keyboard moves through its list (Windows and Linux
   desktop browsers); focus is not returned to the opener when the Library,
   Send, Setlists and Scan panels close; "Download for this concert" finishing
   is not read out; toggles whose label changes do not also say pressed. The
   4 seconds of Unlock under VoiceOver, and the purple Section icon and the
   focus ring on a dark page, are on Grant's test page (checks 12 and 30).

**Also true, since 2026-12-14:**

- A send is counted against the day's 20 before anything else. One sender can
  hold at most 5 of a colleague's 30 waiting offers. An offer from a player who
  has since left the roster cannot be taken. An offer from the office shows
  "(office)" after the name.
- The sweep on a clock also takes any download link off a library piece or
  recording. A delete that dies half way is finished by the next sweep. 500
  expired upload tickets clear in under a second.
- A coming rehearsal that has its own program shows "Open in order" on the
  player page. Escape closes an open panel in the reader before it closes the
  part. VoiceOver reads the metronome tempo and the tuner. Sending a layer
  says "Sent".
- The office prints a batch of a section's marked parts (section 1, step 17).
- The Home Screen box also says the Do Not Disturb, Auto-Lock and battery
  lines (section 2).

**Other limits, from the build notes:**

- A library file or setlist open in the reader is not brought back by the
  reopen note when iOS closes the Hub. The Hub's own parts and books are.
- A bookmark holds a page number only. After a part is replaced with other
  pagination it can point at another page, with no notice.
- Trim margins can cut light pencil that sits well outside the print.
- Hire parts with no publisher permission in date do not open. No hire part is
  posted today.
- A device that stays offline keeps a copy of a part until it next sees the
  card. That cannot be promised away.
- "Which player opened a part" is not known: the record says only that the Hub
  handed the file over.
