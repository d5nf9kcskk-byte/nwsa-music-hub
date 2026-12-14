/**
 * A part's size budget (#part-budget): what is flagged as a heavy scan, on
 * real PDFs made here. Run:
 *   node --experimental-strip-types src/director/personnel/partBudget.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { HEAVY_IMAGE_PIXELS, HEAVY_PAGE_BYTES, heavyLine, heavyReasons, measurePart } from './partBudget.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

/** A PDF of `pages` pages, each with one picture of `width` × `height` holding `fill` bytes. */
async function pdf(pages: number, picture?: { width: number; height: number; fill: number }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([612, 792]);
    page.drawText(`Page ${i + 1}`);
    if (picture) {
      doc.context.register(doc.context.stream(new Uint8Array(picture.fill).fill(120 + i), {
        Type: 'XObject', Subtype: 'Image', Width: picture.width, Height: picture.height, ColorSpace: 'DeviceGray', BitsPerComponent: 8,
      }));
    }
  }
  return doc.save();
}

// An engraved part: text and lines, no picture.
const engraved = await measurePart(await pdf(4));
check(engraved.pages === 4 && engraved.image === null && engraved.bytes < 50_000, 'an engraved part: its pages are counted and it has no picture');
check(heavyReasons(engraved).length === 0 && heavyLine('Flute 1', engraved) === '', 'an engraved part is inside the budget and says nothing');

// A scan at 300 dpi, light on disk: inside the budget on both measures.
const fine = await measurePart(await pdf(3, { width: 2550, height: 3300, fill: 200_000 }));
check(fine.image?.width === 2550 && fine.image.height === 3300 && heavyReasons(fine).length === 0, 'a Letter page at 300 dpi and 200 KB a page is inside the budget');
check(2480 * 3508 < HEAVY_IMAGE_PIXELS && 2550 * 3300 < HEAVY_IMAGE_PIXELS, 'A4 and Letter at 300 dpi are inside the picture budget');

// A grey scan: heavy on disk.
const grey = await measurePart(await pdf(3, { width: 2550, height: 3300, fill: 900_000 }));
const greyWhy = heavyReasons(grey);
check(greyWhy.length === 1 && /2\.6 MB over 3 pages, 8\d\d KB a page \(the budget is 500 KB\)/.test(greyWhy[0]), `a grey scan is flagged for its bytes a page: ${greyWhy[0]}`);

// A black-and-white scan at 600 dpi: small on disk, huge to draw.
const bw = await measurePart(await pdf(2, { width: 5100, height: 6600, fill: 60_000 }));
const bwWhy = heavyReasons(bw);
check(bw.bytes / bw.pages < HEAVY_PAGE_BYTES && bwWhy.length === 1 && /5100 × 6600, 34 megapixels \(the budget is 12 megapixels\)\. Scan it at 300 dpi\./.test(bwWhy[0]),
  `a 600 dpi black-and-white scan is flagged for its pixels though it is small on disk: ${bwWhy[0]}`);

// Both at once, in one line for the office.
const both = heavyLine('Violin I', await measurePart(await pdf(1, { width: 5100, height: 6600, fill: 700_000 })));
check(/^Violin I is a heavy scan, so it may turn slowly or close the Hub on a phone or tablet: /.test(both) && both.includes(' Also, its largest page picture is'), `both reasons are in one line: ${both}`);

// The largest picture counts, not the last one.
const mixed = await PDFDocument.create();
mixed.addPage();
for (const [w, h] of [[100, 100], [4000, 5000], [300, 300]]) {
  mixed.context.register(mixed.context.stream(new Uint8Array(10), { Type: 'XObject', Subtype: 'Image', Width: w, Height: h }));
}
check((await measurePart(await mixed.save())).image?.width === 4000, 'the largest picture in the file is the one measured');
const odd = await PDFDocument.create();
odd.addPage();
odd.context.register(odd.context.stream(new Uint8Array(10), { Type: 'XObject', Subtype: 'Image', Width: 'wide', Height: 3300 }));
const oddM = await measurePart(await odd.save());
check(oddM.pages === 1 && oddM.bytes > 0 && (oddM.image?.width ?? 0) === 0, 'a picture whose size is not a number does not stop the measure: the bytes a page still count');

// Not a PDF: the measure rejects, and the callers carry on without a flag.
let threw = false;
try { await measurePart(new TextEncoder().encode('not a pdf')); } catch { threw = true; }
check(threw, 'a file that is not a PDF rejects');

// It is a flag, never a change: nothing here writes a PDF, and both callers post the bytes they were given.
const src = readFileSync(new URL('./partBudget.ts', import.meta.url), 'utf8');
check(!/\.save\(|drawImage|embedJpg|embedPng/.test(src) && !/^import /m.test(src), 'the budget measures only: it never re-encodes a part, and loads nothing until a part is measured');
const replace = readFileSync(new URL('./ReplacePart.tsx', import.meta.url), 'utf8');
check(/body: file,/.test(replace) && /heavyLine\(label, await measurePart\(new Uint8Array\(await file\.arrayBuffer\(\)\)\)\)/.test(replace)
  && /catch \{ \/\* not a PDF this browser can read: the Hub's own check answers \*\/ \}/.test(replace),
  'Replace sends the file as chosen, and says so when it is heavy');
const ingest = readFileSync(new URL('../../../scripts/ingest-bottega-set.mjs', import.meta.url), 'utf8');
check(/const heavy = \[\];/.test(ingest) && /if \(f\.role === 'part'\) \{ try \{ const line = heavyLine\(f\.file, await measurePart\(bytes\)\); if \(line\) heavy\.push\(line\); \} catch \{ \/\* not a PDF pdf-lib reads: nothing to flag \*\/ \} \}/.test(ingest)
  && /HEAVY, posted as it is/.test(ingest),
  'ingest reports each heavy part and posts it as it is');
check(HEAVY_PAGE_BYTES < 9 * 1024 * 1024, 'the budget is below the hard limit, which refuses');

if (failures) { console.error(`partBudget self-check: ${failures} failed`); process.exit(1); }
console.log('partBudget self-check OK');
