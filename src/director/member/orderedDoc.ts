/**
 * The open document in the player's own order (#reader-rearrange), for everything that asks a document for page `n`: the page it
 * hands over is the posted file's own, and a blank one is white paper. Nothing is copied and nothing is decoded twice.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { letGoUnlessHeld } from './heldPages.ts';
import { rawOf, type Order, type Quarter } from './pageOrder.ts';

type Ask = NonNullable<Parameters<PDFPageProxy['getViewport']>[0]>;
/** A page as it stands once it is turned. `cleanup` leaves the posted page be while the reader holds it. */
const turned = (page: PDFPageProxy, q: Quarter, render = (o: Parameters<PDFPageProxy['render']>[0]) => page.render(o)) => ({
  getViewport: (o: Ask) => page.getViewport({ ...o, rotation: (page.rotate + q) % 360 }),
  render,
  cleanup: () => { letGoUnlessHeld(page); return true; },
}) as unknown as PDFPageProxy;
const white = ({ canvas }: Parameters<PDFPageProxy['render']>[0]) => {
  const ctx = canvas?.getContext('2d');
  if (canvas && ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  return { promise: Promise.resolve(), cancel: () => {} } as unknown as ReturnType<PDFPageProxy['render']>;
};

/** `eye`: pages come turned the way they are seen, for a picture. Without it a page lies as it was posted, in the points its
 *  marks are kept in, and the reader turns it with its marks. */
export function orderedDoc(doc: PDFDocumentProxy, order: Order | null, eye = false): PDFDocumentProxy {
  if (!order) return doc;
  return {
    numPages: order.rows.length,
    get loadingTask() { return doc.loadingTask; },
    async getPage(n: number) {
      const { raw, q } = order.rows[n - 1];
      if (raw) { const page = await doc.getPage(raw); return eye && q ? turned(page, q) : page; }
      // A blank page is as large as its neighbour stands.
      const by = rawOf(order, n);
      return turned(await doc.getPage(by), order.rows.find(r => r.raw === by)?.q ?? 0, white);
    },
  } as unknown as PDFDocumentProxy;
}
