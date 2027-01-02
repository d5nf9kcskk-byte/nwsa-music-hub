/**
 * The copy a player saves in their own order (#reader-rearrange): read back with the reader's own pdf.js, every word is where the
 * reader shows it, on a page turned in its file, with a page box that does not begin at 0, cut, straightened and turned. Run:
 *   node --experimental-strip-types src/director/member/arrangedPdf.selfcheck.ts
 */
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { arrangedPdf, type SavedPage } from './arrangedPdf.ts';
import { cropPoints, type PartCrop } from './layers.ts';
import { viewAt } from './pagePoints.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');

/** Where each word of a page is, in points from the top left of the page as it is shown. */
async function read(bytes: Uint8Array) {
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise, out: { size: [number, number]; words: Map<string, [number, number]> }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n), v = p.getViewport({ scale: 1 }), words = new Map<string, [number, number]>();
    for (const t of (await p.getTextContent()).items) if ('str' in t && t.str.trim()) words.set(t.str, v.convertToViewportPoint(t.transform[4], t.transform[5]) as [number, number]);
    out.push({ size: [v.width, v.height], words });
  }
  await doc.loadingTask.destroy();
  return out;
}
const ANGLES = [0, 90, 180, 270], pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica);
pdf.setTitle('Flute 2');
for (const [i, a] of ANGLES.entries()) {
  const page = pdf.addPage([700, 900]);
  page.setCropBox(40, 60, 600, 780);
  page.setRotation(degrees(a));
  for (const [w, x, y] of [['mid', 340, 450], ['low', 200, 200], ['high', 480, 700]] as const) page.drawText(`${w}${i + 1}`, { x, y, size: 12, font });
}
const posted = await pdf.save(), was = await read(posted);
check(was.every((p, i) => p.words.size === 3 && p.size[0] === (i % 2 ? 780 : 600)), 'the file to begin with');

const crop: PartCrop = { x: 0.1, y: 0.05, w: 0.8, h: 0.9 }, tilted: PartCrop = { ...crop, r: 3.5 };
const order: SavedPage[] = [{ raw: 0, q: 0, crop: null }, ...[4, 1, 2, 3, 1].map(raw => ({ raw, q: 0 as const, crop: null })), { raw: 0, q: 0, crop: null }];
const plain = await read(await arrangedPdf(posted, order));
check(plain.length === 7 && plain[0].words.size === 0 && plain[6].words.size === 0 && plain[0].size[0] === 780 && plain[6].size[0] === 600, 'a blank page is a page, as large as its neighbour');
check([4, 1, 2, 3, 1].every((raw, i) => JSON.stringify([...plain[i + 1].words]) === JSON.stringify([...was[raw - 1].words])), 'the pages are in the player\'s order, each as it was posted, one of them twice');

let worst = 0, seen = 0;
for (const cut of [crop, tilted, null] as const) for (const q of [0, 90, 180, 270] as const) {
  const got = await read(await arrangedPdf(posted, [1, 2, 3, 4, 2].map(raw => ({ raw, q, crop: cut }))));
  for (const [i, raw] of [1, 2, 3, 4, 2].entries()) {
    const [width, height] = was[raw - 1].size, c = cropPoints(cut ?? { x: 0, y: 0, w: 1, h: 1 }, { width, height }), laid = { size: { width: c.width, height: c.height }, ox: c.x, oy: c.y, y0: 0, y1: 1, r: c.r };
    for (const [w, at] of was[raw - 1].words) {
      // What the reader shows: the place in the cut, then the quarter turn.
      const [fx, fy] = viewAt(laid, ...at), [vx, vy] = q === 90 ? [1 - fy, fx] : q === 180 ? [1 - fx, 1 - fy] : q === 270 ? [fy, 1 - fx] : [fx, fy], to = got[i].words.get(w);
      if (!to) { worst = Infinity; continue; }
      worst = Math.max(worst, Math.hypot(to[0] - vx * got[i].size[0], to[1] - vy * got[i].size[1]));
      seen++;
    }
    const side = q % 180 === 90;
    check(Math.abs(got[i].size[0] - (side ? c.height : c.width)) < 0.01 && Math.abs(got[i].size[1] - (side ? c.width : c.height)) < 0.01, `page ${raw} is as large as its cut (turned ${q})`);
  }
}
check(seen === 180 && worst < 0.01, `every word is where the reader shows it (${seen} looked at, ${worst.toFixed(4)} points off at most)`);

if (failures) { console.error(`\n${failures} saved-copy check(s) failed.`); process.exit(1); }
console.log('✓ the saved copy: in the player\'s order, cut, straightened and turned as the reader shows it.');
