---
paths:
  - "src/director/member/CropMode.tsx"
  - "src/director/member/CropMode.css"
  - "src/director/member/pagePoints.ts"
  - "src/director/member/pagePoints.selfcheck.ts"
  - "src/director/member/usePagePicture.ts"
  - "scripts/reader-crop*"
---

# Crop, page by page (#reader-crop, AISO)

- **The frame stays still and the music moves in it**, as in Newzik: two fingers size and move it, one moves it. The frame
  keeps the shape of the cut it began with. No handles. The stage has `touch-action: none`, or an iPad takes the fingers away.
- **Nothing is saved before Done.** What was done is kept in the screen, by part and by page, so leaving a page keeps its
  crop and Cancel puts everything back. Done hands over only the pages that were touched. Cancel stays on the page the
  reader was on.
- **Two things are stored in `PartPrefs`**: `crop`, for every page, and `pc`, the pages that differ. `pc` is a list and never
  a map: a save merges, and a map keeps its old keys. An app from before the list reads `crop` alone, so `crop` is always a
  box it can draw, or null, and never has another key. Read both through `cropFor`, write both through `packCrops`, and
  never one without the other.
- **`pc` begins with entry 0, the crop for every page it was made beside.** An older app writes `crop` alone and means every
  page; the two then differ and `pc` is ignored. Without it that player's last choice did nothing on the pages with their own.
  Left as it is: a Reset there when `crop` was already null changes nothing we can see.
- **Who hands `CropMode` a page** (`of`) gives a real page count (`wholePart` says `Infinity`: a loop without end) and null until
  the part's crops have truly come (`whenKnown`, as for bookmarks): a list saved over one not read yet drops what it held. The
  reader opens Crop for no part before then, and says so.
- **A save shows at once** (`savePrefs`), before the store answers, so the next list is made from it and not from the one before.
  It is shown as the store will say it back (`readPrefs`: no entry 0), or every page is drawn twice.
- **Two devices at once, one offline: the last save wins whole**, as for bookmarks and jumps.
- **A page in `pc` with the whole page as its box is not cut**, though `crop` is set: that is Reset this page.
- **A page is the part file's own**, as marks are, so each page of a concert book takes its own part's crop.
  Odd and even go by the numbers the reader shows.
- **A crop changes what is drawn and never a mark.** Save and Print keep the PDF's own page. Nothing is larger than the page.
- **`pagePoints.ts` is the one place** that turns a touch into a page point (`pointAt`) and a page point into a place in the
  view (`viewAt`). A new thing that is placed on the page goes through it. Its `heldPt` and `heldMove` hold to what shows.
- **No picture of a page is drawn by hand for a screen over the reader**: `usePagePicture` draws it off screen first, keeps
  the old one up, and lets go of the canvas, which an iPhone needs. Jump and Smart buttons use it too.
- **In the reader the crops of every open part are one text** (`crops`): it is what the kept pages are keyed by, so another
  setting draws nothing again. Crop answers its own keys, Escape and Back; the reader's do nothing under it.
- **Two pages in view may be cut to different shapes.** On a half turn the next page's top is drawn at its own scale and the
  rest of its half stays white: squeezed to fit, the music and every mark on it lost their shape. The
  region's `size` is then the view's and `tall` the page's: what may not pass the page's edge asks `tall`. One finger on that
  white writes nothing and turns nothing.
- **Marks pasted by the keys keep their own places**, and are brought into sight only where none of them would be seen. Paste at
  the touch is always held to what shows.
- **Apply puts on the pages what is in the frame**, trimmed margins too, and waits until those are read: none yet is not none. Only
  Reset takes a crop off. No row for odd or even pages the part has not got. Back shuts the menu
  first: once it left Crop with all that was not saved.
- **A touch beside the menu shuts it on the click, never on `pointerdown`.** An iPad sends the click after the lift, to what is
  there by then: with the menu gone that was Cancel, and every crop was lost. Look in the iPad Simulator.
- After a change here run `node scripts/reader-crop.browser-check.mjs` (about three minutes, by hand).

Pinned in `layers.selfcheck.ts` and `pagePoints.selfcheck.ts`.
