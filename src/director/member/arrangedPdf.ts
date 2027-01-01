import { shownBox } from './markings.ts';
import type { PartCrop } from './layers.ts';
import type { Quarter } from './pageOrder.ts';

/**
 * The copy a player saves, as they see it (#reader-rearrange): in their order, each page cut and straightened as Crop has it.
 * It is made from the posted file, or from the marked copy of it (markedPdf.ts), whose pages are the same. Nothing is turned
 * into a picture: a page keeps its own notes and type, so it is as sharp as it was posted. pdf-lib loads only when asked for.
 */
export interface SavedPage {
  /** The file's page, from 1; 0 is a blank one. */
  raw: number;
  q: Quarter;
  crop: PartCrop | null;
}

type Box = { x: number; y: number; width: number; height: number };
/** A place on the page as it is shown (shares of it, from the top left) in the file's own points: a page can be turned inside its file. */
const inFile = (b: Box, angle: number, fx: number, fy: number): [number, number] =>
  angle === 90 ? [b.x + fy * b.width, b.y + fx * b.height] : angle === 180 ? [b.x + (1 - fx) * b.width, b.y + fy * b.height]
    : angle === 270 ? [b.x + (1 - fy) * b.width, b.y + (1 - fx) * b.height] : [b.x + fx * b.width, b.y + (1 - fy) * b.height];

export async function arrangedPdf(bytes: Uint8Array, pages: readonly SavedPage[]): Promise<Uint8Array> {
  const { PDFDocument, PDFName, PDFArray, degrees } = await import('pdf-lib');
  const from = await PDFDocument.load(bytes), to = await PDFDocument.create();
  const title = from.getTitle();
  if (title) to.setTitle(title);
  // Each page of the file is cut and turned once, where it is: every copy of it is then the same.
  const ready = new Set<number>();
  const shown = (raw: number) => {
    const page = from.getPage(raw - 1), box = shownBox(page.getCropBox(), page.getMediaBox());
    if (!box) throw new Error('page box');
    return { page, box, angle: ((Math.round(page.getRotation().angle / 90) * 90) % 360 + 360) % 360 };
  };
  for (const { raw, q, crop } of pages) {
    if (!raw || ready.has(raw)) continue;
    ready.add(raw);
    const { page, box, angle } = shown(raw);
    if (crop) {
      const [ax, ay] = inFile(box, angle, crop.x, crop.y), [bx, by] = inFile(box, angle, crop.x + crop.w, crop.y + crop.h);
      const cut = { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
      if (crop.r) {
        // About the middle of the cut, clockwise as seen: a file's y runs up, so the angle is the other way. What lay past the page's
        // edge before stays out of sight.
        const a = (-crop.r * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), mx = cut.x + cut.width / 2, my = cut.y + cut.height / 2, { context } = from;
        const say = (...n: number[]) => n.map(v => v.toFixed(6)).join(' ');
        const start = context.register(context.stream(`q ${say(c, s, -s, c, mx - c * mx + s * my, my - s * mx - c * my)} cm ${say(box.x, box.y, box.width, box.height)} re W n\n`));
        const end = context.register(context.stream('\nQ')), had = page.node.get(PDFName.of('Contents')), all = page.node.Contents();
        page.node.set(PDFName.of('Contents'), context.obj([start, ...(all instanceof PDFArray ? all.asArray() : had ? [had] : []), end]));
        // Links and the like would stay where they were. The reader shows none.
        page.node.delete(PDFName.of('Annots'));
      }
      for (const set of ['setMediaBox', 'setCropBox', 'setBleedBox', 'setTrimBox', 'setArtBox'] as const) page[set](cut.x, cut.y, cut.width, cut.height);
    }
    if (q) page.setRotation(degrees((angle + q) % 360));
  }
  const real = pages.filter(p => p.raw), copies = await to.copyPages(from, real.map(p => p.raw - 1));
  let i = 0;
  for (const p of pages) {
    if (p.raw) { to.addPage(copies[i++]); continue; }
    // A blank page is as large as the page before it, or the first there is.
    const { box, angle } = shown((i ? real[i - 1] : real[0]).raw), side = angle % 180 === 90;
    to.addPage(side ? [box.height, box.width] : [box.width, box.height]);
  }
  return to.save();
}
