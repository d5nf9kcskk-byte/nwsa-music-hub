/**
 * A part's size budget (#part-budget; reader plan step 1o).
 *
 * A part made by a notation program is a few tens of kilobytes a page. A scan
 * is one picture a page, and a heavy one turns slowly and can run a phone or
 * tablet out of memory on stage. So whoever posts a part is TOLD when it is
 * over the budget: at ingest (scripts/ingest-bottega-set.mjs) and at Replace
 * (ReplacePart.tsx). It is a flag, never a refusal, and the Hub never
 * re-encodes a part: the bytes posted are the bytes the office chose, and
 * their sha256 is what players' copies and marks are matched to.
 *
 * Two measures, because either alone misses a kind of scan:
 *  - bytes a page: a grey or colour scan;
 *  - the largest picture's pixels: a black-and-white scan at 600 dpi is small
 *    on disk and still 34 megapixels once the reader has to draw it.
 * A Letter or A4 page at 300 dpi is under 9 megapixels, inside the budget.
 *
 * The hard limit is separate and stays where it is: a part over
 * MAX_PART_BYTES is refused (functions/src/memberPart.ts).
 *
 * Imports nothing at load (pdf-lib comes in when a part is measured), so the
 * ingest script and the browser share it. Pinned by partBudget.selfcheck.ts.
 */
export const HEAVY_PAGE_BYTES = 500 * 1024;
export const HEAVY_IMAGE_PIXELS = 12_000_000;

export interface PartMeasure { bytes: number; pages: number; image: { width: number; height: number } | null }

/** Count the pages and find the largest picture. Rejects when the file is not a PDF pdf-lib can read. */
export async function measurePart(bytes: Uint8Array): Promise<PartMeasure> {
  const { PDFDocument, PDFName, PDFNumber, PDFRawStream } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  let image: PartMeasure['image'] = null;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
    // A size that is not a plain number counts as none: the bytes-a-page measure still stands.
    const side = (key: string) => { const v = obj.dict.lookup(PDFName.of(key)); return v instanceof PDFNumber ? v.asNumber() : 0; };
    const width = side('Width');
    const height = side('Height');
    if (width * height > (image ? image.width * image.height : 0)) image = { width, height };
  }
  return { bytes: bytes.length, pages: doc.getPageCount(), image };
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
const kb = (n: number) => `${Math.round(n / 1024)} KB`;
const mp = (n: number) => `${Math.round(n / 1e6)} megapixels`;

/** Why the part is over the budget, in the office's words; empty when it is inside it. */
export function heavyReasons(m: PartMeasure): string[] {
  const out: string[] = [];
  const perPage = m.pages > 0 ? m.bytes / m.pages : m.bytes;
  if (perPage > HEAVY_PAGE_BYTES) {
    out.push(`${mb(m.bytes)} over ${m.pages === 1 ? '1 page' : `${m.pages} pages`}, ${kb(Math.ceil(perPage / 1024) * 1024)} a page (the budget is ${kb(HEAVY_PAGE_BYTES)}). Scan it in black and white, or export it smaller.`);
  }
  if (m.image && m.image.width * m.image.height > HEAVY_IMAGE_PIXELS) {
    out.push(`its largest page picture is ${m.image.width} × ${m.image.height}, ${mp(m.image.width * m.image.height)} (the budget is ${mp(HEAVY_IMAGE_PIXELS)}). Scan it at 300 dpi.`);
  }
  return out;
}

/** One line for whoever posts the part, or '' when it is inside the budget. It is posted either way. */
export const heavyLine = (label: string, m: PartMeasure): string => {
  const why = heavyReasons(m);
  return why.length ? `${label} is a heavy scan, so it may turn slowly or close the Hub on a phone or tablet: ${why.join(' Also, ')}` : '';
};
