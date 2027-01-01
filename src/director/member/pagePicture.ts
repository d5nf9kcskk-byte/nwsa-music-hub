/**
 * A picture of a page, for the page strip (#reader-scrubber) and the bookmark
 * card (#reader-bookmarks): one drawing at a time, so a turn is never kept
 * waiting, and the page is let go after.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { letGoUnlessHeld } from './heldPages.ts';

let queue: Promise<unknown> = Promise.resolve();

/** Page `n` drawn `px` wide, behind any other drawing. `have`, asked when its turn comes: one drawn meanwhile is taken
 *  instead, and '' says nobody wants it any more. */
export function drawPicture(doc: PDFDocumentProxy, n: number, px: number, have?: () => string | undefined): Promise<string> {
  const job = queue.then(async () => {
    const hit = have?.();
    if (hit !== undefined) return hit;
    const pg = await doc.getPage(n);
    const v = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: px / v.width });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await pg.render({ canvas: c, viewport: vp }).promise;
    letGoUnlessHeld(pg);
    return c.toDataURL('image/jpeg', 0.7);
  });
  queue = job.catch(() => '');
  return job;
}
