/** The pdf.js pages the reader keeps decoded because they are in view (#reader-speed).
 *  Anything else that draws a page (the page strip, a snippet) must not clean one of these
 *  up after its own draw, or the next redraw at a new size decodes the whole scan again. */
export const HELD_PAGES = new WeakSet<object>();

/** Let go of what pdf.js decoded for a page, unless the reader holds it. */
export function letGoUnlessHeld(page: { cleanup(): unknown }): void {
  if (!HELD_PAGES.has(page)) page.cleanup();
}
