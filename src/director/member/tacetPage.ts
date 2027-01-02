import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';
import { drawableText, fitTextSize } from '../../shared/pdfStamp.ts';

/**
 * A part book's placeholder page (#part-books) for a piece its reader is not
 * in: the whole orchestra sits out (`RepertoirePiece.tacet`, Grant
 * 2026-12-06), or this player has no part on it. Letter, the piece's title
 * and composer, and TACET, so somebody turning pages sees where they sit out.
 * The words are true of a player and of the conductor alike. Loaded with pdf-lib, only when a book is built. Any
 * title draws: what Helvetica cannot, drawableText unaccents or drops.
 */
export async function addTacetPage(book: PDFDocument, pieceTitle: string, composer?: string): Promise<void> {
  const bold = await book.embedFont(StandardFonts.HelveticaBold);
  const font = await book.embedFont(StandardFonts.Helvetica);
  const page = book.addPage([612, 792]);
  const line = (text: string, f: PDFFont, size: number, y: number) => {
    const t = drawableText(text, f);
    const s = fitTextSize(t, size, 540, (x, z) => f.widthOfTextAtSize(x, z));
    page.drawText(t, { x: (612 - f.widthOfTextAtSize(t, s)) / 2, y, size: s, font: f });
  };
  line(pieceTitle, bold, 24, 470);
  if (composer) line(composer, font, 14, 442);
  line('TACET', bold, 48, 360);
  line('You are not in this piece.', font, 12, 328);
}

/** That page alone, as a file: the office's score book, where nobody posted a score (ScoreBooks.tsx). */
export async function tacetPdf(pieceTitle: string, composer?: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  await addTacetPage(pdf, pieceTitle, composer);
  return pdf.save();
}
