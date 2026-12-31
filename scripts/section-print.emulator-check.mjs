/**
 * The office's batch of marked parts (functions/src/sectionPrint.ts), run for
 * real against the Firestore and Storage emulators:
 *
 *   firebase emulators:exec --config firebase.emulators.aiso.json --only firestore,storage \
 *     --project demo-section-print "node scripts/section-print.emulator-check.mjs"
 *
 * What it holds: the picked parts come back as one PDF in the piece's own
 * order; what was SENT on the Orchestra and Section layers is drawn on the
 * pages it was sent for, every tool and every stamp the reader has, on a page
 * that is turned and cropped too; a part nobody marked comes back as it is;
 * a hire-flagged work is refused whole, by a part's rights or by the piece's
 * licence; a path the piece does not post, nothing picked, and a batch too
 * large are refused before anything is drawn.
 *
 * With OUT=<folder> it also writes the PDFs it made there, to look at.
 */
import { writeFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { PDFDict, PDFDocument, PDFName, StandardFonts, degrees, rgb } from 'pdf-lib';
import { MAX_BATCH_BYTES, sectionPrint } from '../functions/src/sectionPrint.ts';
import { partKey } from '../functions/src/memberPart.ts';
import { makeStamp, makeStroke, makeText } from '../src/director/member/markings.ts';
import { newShape } from '../src/director/member/shapes.ts';
import { STAMPS } from '../src/director/member/stamps.ts';
import { layerDocId, layerPagesPath, publishedPage } from '../src/director/member/layers.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-section-print';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const app = initializeApp({ projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` });
const db = getFirestore(app), bucket = getStorage(app).bucket();

let failed = 0;
const say = (ok, label, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail && !ok ? ` (${detail})` : ''}`); };
const status = (label, got, want) => say(got.status === want, label, `wanted ${want}, got ${got.status} ${got.message ?? ''}`);

/** A part: `pages` pages with a frame and a few lines, so a mark's place can be seen against something. */
async function part(label, pages, turn = 0, crop) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let n = 1; n <= pages; n++) {
    const page = pdf.addPage([612, 792]);
    page.drawRectangle({ x: 36, y: 36, width: 540, height: 720, borderWidth: 1, borderColor: rgb(0, 0, 0) });
    page.drawText(`${label}, page ${n}`, { x: 60, y: 720, size: 18, font });
    for (let line = 0; line < 8; line++) page.drawLine({ start: { x: 60, y: 640 - line * 60 }, end: { x: 552, y: 640 - line * 60 }, thickness: 0.6 });
    if (turn) page.setRotation(degrees(turn));
    if (crop) page.setCropBox(...crop);
  }
  return Buffer.from(await pdf.save());
}
const F1 = 'members/parts/pc/Flute 1.pdf', F2 = 'members/parts/pc/Flute 2.pdf', SCORE = 'members/parts/pc/Score.pdf', OB = 'members/parts/pc/Oboe.pdf';
const put = (path, bytes) => bucket.file(path).save(bytes, { contentType: 'application/pdf' });
await put(F1, await part('Flute 1', 2));
// Turned a quarter and cropped: a mark at the shown page's top left must land there, not at the PDF's own corner.
await put(F2, await part('Flute 2', 1, 90, [36, 36, 540, 720]));
await put(OB, await part('Oboe', 1));
await put(SCORE, await part('Score', 1));
await db.doc('repertoire/pc').set({ title: 'Overture', partsLicence: { status: 'public-domain', credit: '' }, memberParts: [
  { path: SCORE, label: 'Score', role: 'score', sha256: 'a'.repeat(64) },
  { path: F1, label: 'Flute 1', role: 'part', sha256: 'b'.repeat(64) },
  { path: F2, label: 'Flute 2', role: 'part', sha256: 'c'.repeat(64) },
  { path: OB, label: 'Oboe', role: 'part', sha256: 'd'.repeat(64) },
] });

/** Send `strokes` as one writer's page of one layer, as the reader's Send does. */
const send = (path, kind, by, page, strokes) => {
  const { doc } = publishedPage(kind, by, page, 'b'.repeat(64), strokes.map((s, i) => [`m${i}`, s]), Date.now(), path);
  return db.doc(`${layerPagesPath(partKey(path))}/${layerDocId(kind, page, by)}`).set(doc);
};
let t = 1;
// The Orchestra layer on Flute 1, page 1: a pen line, a highlighter, white-out, typed words (one with a sign
// the PDF's own fonts lack), every shape (#reader-shapes, two of them filled), and every stamp the reader has, in a row.
await send(F1, 'o', 'staff:librarian', 1, [
  makeStroke('pen', 'k', [80, 150, 140, 130, 200, 160, 260, 135, 320, 150], t++),
  makeStroke('hi', 'k', [80, 220, 320, 220], t++),
  makeStroke('wo', 'k', [360, 150, 520, 150], t++),
  makeText('cresc. poco a poco → f', 'r', 80, 280, t++),
  ...[['cresc', 80, 330, 180, 338], ['dim', 200, 330, 300, 338], ['slur', 320, 350, 440, 350], ['slurd', 320, 355, 440, 355], ['tuplet', 460, 385, 540, 385], ['tupletu', 460, 400, 540, 400], ['staff', 360, 395, 440, 415], ['arrow', 460, 380, 540, 330],
    ['rectf', 80, 360, 120, 395], ['ovalf', 140, 360, 180, 395], ['rect', 200, 360, 240, 395], ['oval', 260, 360, 300, 395], ['line', 320, 385, 440, 385]]
    .map(([k, ...xy]) => newShape(k, 'k', ...xy, t++)),
  ...STAMPS.map((d, i) => makeStamp(d.id, 'k', 40 + (i % 18) * 30, 480 + Math.floor(i / 18) * 30, t++, 12)),
  makeStroke('pen', 'r', [400, 300], t++), // a dot
]);
// The Section layer on the same page, from a principal, and on Flute 2's turned page.
await send(F1, 's', 'p1', 1, [makeStroke('pen', 'b', [80, 420, 200, 440, 320, 420], t++), makeStamp('up', 'b', 360, 420, t++)]);
await send(F2, 's', 'p1', 1, [makeStamp('mf', 'k', 40, 40, t++), makeStroke('pen', 'k', [20, 20, 120, 20, 120, 80], t++), makeText('top left', 'k', 60, 60, t++)]);
// A draft that was never sent lives in its writer's own marks, not here: nothing reads it.

const keep = (name, pdf) => { if (process.env.OUT) writeFileSync(`${process.env.OUT}/${name}.pdf`, pdf); };
/** How many graphics states and fonts a page of the answer names. */
const streamText = async (pdf, index) => {
  const res = (await PDFDocument.load(pdf)).getPage(index).node.Resources();
  const count = name => { const d = res?.lookup(PDFName.of(name)); return d instanceof PDFDict ? d.keys().length : 0; };
  return { states: count('ExtGState'), fonts: count('Font') };
};

{
  // Picked out of order: they come back in the piece's own.
  const got = await sectionPrint(db, bucket, 'pc', [F2, F1]);
  status('the picked parts come back as one PDF', got, 200);
  const doc = await PDFDocument.load(got.pdf);
  say(doc.getPageCount() === 3 && got.parts === 2, 'every page of every picked part, and no other part', `${doc.getPageCount()} pages`);
  say(doc.getPage(0).getRotation().angle === 0 && doc.getPage(2).getRotation().angle === 90, 'in the piece\'s own order (Flute 1, then Flute 2), each page as it was posted');
  say(got.marked === 2, 'the two pages that were sent marks are marked, and the page with none is not', String(got.marked));
  const p1 = await streamText(got.pdf, 0), p2 = await streamText(got.pdf, 1), p3 = await streamText(got.pdf, 2);
  // White-out is laid as it is and ink is multiplied over the notes, so a marked page names both kinds of state; the highlighter adds its own opacity.
  say(p1.states >= 3 && p2.states === 0 && p3.states >= 1, 'the marked pages carry the marks\' own states (white-out as it is, ink over the notes), the unmarked one none', JSON.stringify([p1, p2, p3]));
  say(p1.fonts > p2.fonts, 'typed words and the letter stamps are set in the PDF\'s own fonts');
  keep('flutes', got.pdf);
  keep('flute-2', (await sectionPrint(db, bucket, 'pc', [F2])).pdf);
}
{
  const plain = await sectionPrint(db, bucket, 'pc', [OB]);
  status('a part nobody marked is printed too', plain, 200);
  say(plain.marked === 0 && (await PDFDocument.load(plain.pdf)).getPageCount() === 1, '...as it is');
  status('a score can be in the batch', await sectionPrint(db, bucket, 'pc', [SCORE, OB]), 200);
}
status('nothing picked: refused', await sectionPrint(db, bucket, 'pc', []), 400);
status('no piece named: refused', await sectionPrint(db, bucket, '', [F1]), 400);
status('a path the piece does not post: refused', await sectionPrint(db, bucket, 'pc', [F1, 'members/parts/other/Flute 1.pdf']), 404);
status('a path in someone\'s library: refused', await sectionPrint(db, bucket, 'pc', ['members/library/p1/AAAAAAAAAAAAAAAAAAAA']), 404);
status('a piece that is not there: refused', await sectionPrint(db, bucket, 'nope', [F1]), 404);

// Hire material is never printed in a batch: by one part's rights, permission on file or not, or by the piece's licence.
await db.doc('repertoire/ph').set({ title: 'Hire work', memberParts: [
  { path: F1, label: 'Flute 1', role: 'part', sha256: 'b'.repeat(64) },
  { path: F2, label: 'Flute 2', role: 'part', sha256: 'c'.repeat(64), rights: { c: 'hire', holder: 'A publisher', until: '2099-12-31', permit: 'Letter of 2026-12-01' } },
] });
status('a work with one hire part is refused whole, even for its other part and with permission on file', await sectionPrint(db, bucket, 'ph', [F1]), 403);
await db.doc('repertoire/pr').set({ title: 'Rental work', partsLicence: { status: 'rental', credit: '' }, memberParts: [{ path: F1, label: 'Flute 1', role: 'part', sha256: 'b'.repeat(64) }] });
status('a work whose licence is rental is refused', await sectionPrint(db, bucket, 'pr', [F1]), 403);
await db.doc('repertoire/pd').set({ title: 'Damaged', memberParts: [{ path: F1, label: 'Flute 1', role: 'part', sha256: 'b'.repeat(64), rights: null }] });
status('a part whose rights cannot be read counts as hire', await sectionPrint(db, bucket, 'pd', [F1]), 403);

// Too large for one answer: said before anything is fetched or drawn.
const BIG1 = 'members/parts/pb/Big 1.pdf', BIG2 = 'members/parts/pb/Big 2.pdf';
await put(BIG1, Buffer.alloc(5 * 1024 * 1024, 1));
await put(BIG2, Buffer.alloc(5 * 1024 * 1024, 1));
await db.doc('repertoire/pb').set({ title: 'Big', memberParts: [{ path: BIG1, label: 'Big 1', role: 'part', sha256: 'e'.repeat(64) }, { path: BIG2, label: 'Big 2', role: 'part', sha256: 'f'.repeat(64) }] });
const big = await sectionPrint(db, bucket, 'pb', [BIG1, BIG2]);
status(`parts over ${MAX_BATCH_BYTES / 1024 / 1024} MB together: refused`, big, 413);
say(/10 MB together, and one batch can be 9\.0 MB at most/.test(big.message ?? ''), '...in words that say how much and how to go on', big.message);

console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
