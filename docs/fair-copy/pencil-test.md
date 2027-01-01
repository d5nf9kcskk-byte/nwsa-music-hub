# The Pencil test

Phase 0 of [the standalone app plan](standalone-app-plan.md). About an hour, on
your own iPad. It answers one question: is the reader's ink good enough as a web
page, or does the app need a native ink layer (ink drawn by iPadOS itself
instead of by the web page)?

**You need:** the iPad, the Apple Pencil, your page-turn pedal, Newzik or
forScore on the same iPad, one ordinary part as a PDF, and your largest scanned
score as a PDF (25 MB a file for now).

iPad model: ________  iPadOS: ________  Pencil: ________

## Set up

1. Open the Hub from its Home Screen icon and sign in as usual.
2. Menu, **My library**. Add the two PDFs. Open the ordinary part.
3. Tap **File** (top right), then **Pen test**. A line of words appears under
   the top bar. It is offered to office accounts only, shows nothing in concert
   mode, and keeps and sends nothing. What you draw are ordinary marks: Undo or
   File, Clear page takes them off.

## Part A. The numbers (5 minutes)

Draw a quick line across the page, about a second long. The words change when
you lift the Pencil. Do it three times and write down the middle result.

| What it says | Yours | How to read it |
|---|---|---|
| Pen points a second | ____ | About 240 is everything an Apple Pencil sends. About 120 or 60 is one point for each screen refresh: fast, small writing can show corners. |
| Events a second | ____ | How often the page is told the pen moved. Normally the screen's own rate, 60 or 120. |
| Pencil to ink | ____ ms, at most ____ ms | How long after the Pencil moved its ink was drawn. The first number is the usual wait, the second the longest, over short marks just before the line too. Under 20 is fine. If the second is over 50, something held the page up between marks: write a few fast letters, then a long line, and send both numbers. |
| Drawing each took | ____ ms | The reader's own share of the work. Under 2 is fine. Over 4 means the reader itself is slow, which is ours to fix whatever else is decided. |
| Look-ahead | ____ pixels | Look-ahead is the browser's guess at where the pen is going. The line is drawn up to 12 pixels (2 mm) that way so it keeps up with the tip. The guess is never kept. |

Now draw one long, slow line for five seconds. Drawing each took: ____ ms.

Tap **Turn look-ahead off** and write the same word twice, then turn it on and
write it twice more. Closer to the tip with it: on / off / no difference.
Any wobble at the end of the line with it on? yes / no

## Part B. How it feels

Circle one for each.

1. Write fast and small: fingerings, bowings, a dynamic. The line keeps up with
   the tip, and curves are smooth. yes / no
2. Do the same in Newzik or forScore straight after, on the same page. The Hub
   is: as good / a little worse / clearly worse
3. Rest your palm first, then write. Nothing else is drawn and no page turns.
   yes / no
4. Tap the side of the page straight after lifting the Pencil. It turns once.
   yes / no
5. Write near the bottom corners. iPadOS leaves you alone (no screenshot, no
   Quick Note). yes / no
6. Turn Scribble on in Settings, Apple Pencil, and write. No strokes are lost.
   yes / no
7. Zoom in and write, then zoom out. The marks are where you put them. yes / no
8. Open the largest score and turn 50 pages quickly. No reload, no white page.
   yes / no
9. Leave a part open for 30 minutes. The screen stays on. yes / no
10. Turn pages with the pedal for five minutes. No double turns. yes / no
11. Go to another app for ten minutes and come back. Same piece, same page.
    yes / no
12. Turn on Airplane Mode and open a piece you opened before. It opens. yes / no

## What the answers decide

- **1 and 2 decide the ink.** If the Hub is as good or a little worse, the web
  ink is good enough and the native ink layer is never built. If it is clearly
  worse, the native ink layer joins Phase 2. The numbers in Part A explain a
  bad result; they do not overrule how it feels.
- **Look-ahead** is on for everyone since 2026-12-31 (#reader-pen-lag). If it was
  better off, or the end of a line wobbled, it is shortened or turned off in one
  small change. The switch in the pen test is only for comparing.
- **3, 4 and 5** are settings in the reader, tuned from what you report.
- **6 to 12** are about the wrapper and storage, not the ink. A "no" there is a
  job for Phase 2 of the plan, and says which one.

Send back the numbers and the circled answers in any form. A photo of this page
is enough.
