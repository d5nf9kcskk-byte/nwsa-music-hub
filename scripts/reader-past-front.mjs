/** Run in the page once "Open all my music" shows its first page. That page is about the concert and is no part's (#concert-front),
 *  so it has no Mark, no Bookmarks and no Jump: on to the music. It counts as page 1 of 1; the piece after it starts
 *  again at 1. A page turn hides the bars a second later (#reader-bars-auto): a touch on the top bar keeps them their four. */
export const PAST_FRONT = `(async () => {
  const first = () => / page 1 of 1$/.test(document.querySelector('.dir-part-reader-page canvas[role="img"]')?.getAttribute('aria-label') ?? ' page 1 of 1');
  for (let n = 0; n < 12 && first(); n++) { document.querySelector('.dir-part-reader-arrow[data-to="on"]')?.click(); await new Promise(r => setTimeout(r, 600)); }
  for (const type of ['pointerdown', 'pointerup']) document.querySelector('.dir-part-reader-head')?.dispatchEvent(new PointerEvent(type, { bubbles: true }));
  if (document.querySelector('.dir-part-reader')?.dataset.bars === 'off') { document.querySelectorAll('[data-side]')[1]?.click(); await new Promise(r => setTimeout(r, 600)); }
  return !first();
})()`;
