import { overlayPlace } from './markings';

/**
 * A part with its marks on it (#reader-marked-pdf): the copy Save and Print
 * hand over. Each marked page gets what the reader shows, drawn by the
 * reader's own drawing code on a canvas and laid over the page: white-out
 * first, as it is; then the ink, multiplied over the page as on screen, so a
 * highlighter never hides a note. The page itself is untouched (still sharp,
 * still text). pdf-lib loads only when a marked copy is asked for.
 *
 * ponytail: the marks are a picture (about 180 dots an inch), not lines. A
 * hairline pen stroke prints a little softer than the notes. Vector marks
 * would need a second drawing of every stroke, stamp and tag in pdf-lib.
 */
export interface PageOverlay {
  /** The page, from 0. */
  index: number;
  /** Has it white-out, and has it anything else? A layer with nothing is not made. */
  wo: boolean;
  ink: boolean;
  /** Draw one of the two layers; the context is scaled so one unit is one PDF point of the page as it is shown. */
  paint: (ctx: CanvasRenderingContext2D, wo: boolean) => void;
}

/** Canvas pixels to a PDF point, and the most pixels one layer of one page may take (an iPad's canvas memory). */
const DOTS = 2.5;
const MAX_PIXELS = 6_000_000;

export async function markedPdf(bytes: Uint8Array, overlays: readonly PageOverlay[]): Promise<Uint8Array> {
  const { PDFDocument, BlendMode, degrees } = await import('pdf-lib');
  const pdf = await PDFDocument.load(bytes);
  for (const o of overlays) {
    const page = pdf.getPage(o.index);
    // The page as a reader shows it: the crop box inside the media box, the right way round.
    const crop = page.getCropBox(), media = page.getMediaBox();
    const lo = (b: typeof crop, d: 'x' | 'y') => Math.min(b[d], b[d] + (d === 'x' ? b.width : b.height));
    const hi = (b: typeof crop, d: 'x' | 'y') => Math.max(b[d], b[d] + (d === 'x' ? b.width : b.height));
    const x = Math.max(lo(crop, 'x'), lo(media, 'x')), y = Math.max(lo(crop, 'y'), lo(media, 'y'));
    const width = Math.min(hi(crop, 'x'), hi(media, 'x')) - x, height = Math.min(hi(crop, 'y'), hi(media, 'y')) - y;
    // Thrown, never skipped: a copy that silently lacks a page's marks is worse than the plain part with a word about it.
    if (!(width > 0 && height > 0)) throw new Error('page box');
    const at = overlayPlace(page.getRotation().angle, { x, y, width, height });
    const k = Math.min(DOTS, Math.sqrt(MAX_PIXELS / (at.width * at.height)));
    for (const wo of [true, false]) {
      if (!(wo ? o.wo : o.ink)) continue;
      const c = document.createElement('canvas');
      c.width = Math.ceil(at.width * k);
      c.height = Math.ceil(at.height * k);
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.scale(c.width / at.width, c.height / at.height);
      o.paint(ctx, wo);
      const png = await new Promise<Blob | null>(done => c.toBlob(done, 'image/png'));
      c.width = c.height = 0;
      if (!png) throw new Error('canvas');
      const img = await pdf.embedPng(await png.arrayBuffer());
      page.drawImage(img, {
        x: at.x, y: at.y, width: at.width, height: at.height, rotate: degrees(at.rotate), blendMode: wo ? BlendMode.Normal : BlendMode.Multiply,
      });
      // Now, not at save: pdf-lib then lets go of the decoded picture, so a long book never holds every page's at once.
      await img.embed();
    }
  }
  return pdf.save();
}
