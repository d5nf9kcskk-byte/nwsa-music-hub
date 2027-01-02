/**
 * Batch printing for the librarian (reader plan, Phase 6; docs/reader-pilot.md):
 * the parts of one piece that the librarian picks (a section's), as ONE PDF,
 * each page with the marks that were SENT on its Orchestra and Section layers
 * (docs/reader-layers.md). For paper players and subs. Nobody's own marks are
 * read here, and no draft: only what every holder of the part already sees.
 *
 * Never for a hire-flagged work: if any part of the piece is hire material
 * (partRights), the whole piece is refused, permission on file or not. A
 * batch is copies, and copies of hire material are the publisher's to allow.
 *
 * The marks are drawn by the reader's OWN drawing code (drawStroke,
 * drawLayerTag in src/director/member), the same that draws the screen and a
 * player's marked copy. There is no canvas on a server, so that code is given
 * a pen that writes PDF operators (pdfPen below) in place of a canvas. So the
 * print is lines, not a picture, and a new stamp or tool drawn in the reader
 * is drawn here with no change to this file, as long as it uses the calls the
 * pen has. A call the pen lacks throws, and the batch is refused whole; the
 * emulator check (scripts/section-print.emulator-check.mjs) draws every tool
 * and every stamp the reader has, so a new one without its call fails there.
 *
 * ponytail: the bytes come back in the response, so the parts picked may be
 * MAX_BATCH_BYTES together at most (a 1st-generation function answers 10 MB).
 * A bigger section is printed in two goes. A signed URL or a Storage hand-off
 * would lift it, and would be a link to guard.
 * Stamps are their Bravura outlines (stamps.ts), so a sign prints exactly as
 * the screen draws it. ponytail: words (typed text, word stamps) are the PDF's
 * own Times and Helvetica (no font file is bundled), so their shape differs a
 * little from the screen's, and a character those fonts lack prints as "?".
 */
import type { Firestore } from 'firebase-admin/firestore';
import {
  PDFDocument, StandardFonts, LineCapStyle, LineJoinStyle,
  appendBezierCurve, beginText, closePath, concatTransformationMatrix, endText, fill, lineTo, moveTo, moveText,
  popGraphicsState, pushGraphicsState, rotateDegrees, scale, setFillingRgbColor, setFontAndSize, setGraphicsState,
  setLineCap, setLineJoin, setLineWidth, setStrokingRgbColor, showText, stroke, translate,
  type PDFFont, type PDFName, type PDFOperator, type PDFPage,
} from 'pdf-lib';
import { decodePts, drawStroke, overlayPlace, shownBox } from '../../src/director/member/markings.ts';
import { LAYER_INK, LAYER_KINDS, drawLayerTag, layerPagesPath, layerStrokes, tagAt } from '../../src/director/member/layers.ts';
import { partRights } from '../../src/shared/partRights.ts';
import { mb } from '../../src/shared/library.ts';
import { partKey } from './memberPart.ts';

/** The most the picked parts may be together: the answer must fit a 1st-generation function's 10 MB. */
export const MAX_BATCH_BYTES = 9 * 1024 * 1024;

type Bucket = { file(path: string): { getMetadata(): Promise<[{ size?: string | number }]>; download(): Promise<[Buffer]> } };
type Refusal = { status: 400 | 403 | 404 | 413; message: string };
const no = (status: Refusal['status'], message: string): Refusal => ({ status, message });

/** What the reader's drawing code asks of a canvas: a stroke's calls and a layer tag's. */
type Pen = Parameters<typeof drawStroke>[0] & Parameters<typeof drawLayerTag>[0];
type Fonts = { sans: PDFFont; sansBold: PDFFont; serif: PDFFont };

const rgb = (hex: string): [number, number, number] => {
  const n = /^#([0-9a-f]{6})$/i.exec(hex) ? parseInt(hex.slice(1), 16) : 0;
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
};
/** A circle's quarter as one curve. */
const K = 0.5522847498;

/**
 * A pen that writes PDF operators onto `page`, in the page as the reader
 * shows it (points, from its top left). `multiply`: ink goes over the notes
 * as it does on screen, so a highlighter never hides one; white-out does not.
 */
function pdfPen(pdf: PDFDocument, page: PDFPage, fonts: Fonts, multiply: boolean): { pen: Pen; ops: PDFOperator[] } {
  const ops: PDFOperator[] = [];
  let path: PDFOperator[] = [];
  let at: [number, number] = [0, 0];
  const states = new Map<number, PDFName>();
  /** Opacity and blend are a named state of the page; one per opacity used. */
  const state = (alpha: number) => {
    const a = Math.max(0, Math.min(1, alpha));
    if (!states.has(a)) states.set(a, page.node.newExtGState('HubMark', pdf.context.obj({ Type: 'ExtGState', ca: a, CA: a, BM: multiply ? 'Multiply' : 'Normal' })));
    return setGraphicsState(states.get(a)!);
  };
  const fontKeys = new Map<PDFFont, PDFName>();
  const fontKey = (f: PDFFont) => {
    if (!fontKeys.has(f)) fontKeys.set(f, page.node.newFontDictionary(f.name, f.ref));
    return fontKeys.get(f)!;
  };
  const pen = {
    lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', strokeStyle: '#000000', fillStyle: '#000000', globalAlpha: 1,
    font: '10px sans-serif', textAlign: 'left', textBaseline: 'alphabetic',
    save() { ops.push(pushGraphicsState()); },
    restore() { ops.push(popGraphicsState()); },
    translate(x: number, y: number) { ops.push(concatTransformationMatrix(1, 0, 0, 1, x, y)); },
    rotate(a: number) { ops.push(concatTransformationMatrix(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0)); },
    beginPath() { path = []; },
    moveTo(x: number, y: number) { path.push(moveTo(x, y)); at = [x, y]; },
    lineTo(x: number, y: number) { path.push(lineTo(x, y)); at = [x, y]; },
    closePath() { path.push(closePath()); },
    rect(x: number, y: number, w: number, h: number) { path.push(moveTo(x, y), lineTo(x + w, y), lineTo(x + w, y + h), lineTo(x, y + h), closePath()); at = [x, y]; },
    // A PDF has no curve with one control point: the same curve, with two.
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
      path.push(appendBezierCurve(at[0] + 2 / 3 * (cx - at[0]), at[1] + 2 / 3 * (cy - at[1]), x + 2 / 3 * (cx - x), y + 2 / 3 * (cy - y), x, y));
      at = [x, y];
    },
    bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
      path.push(appendBezierCurve(c1x, c1y, c2x, c2y, x, y));
      at = [x, y];
    },
    // The drawing code only ever draws whole circles.
    arc(x: number, y: number, r: number) {
      const k = K * r;
      path.push(moveTo(x + r, y), appendBezierCurve(x + r, y + k, x + k, y + r, x, y + r), appendBezierCurve(x - k, y + r, x - r, y + k, x - r, y),
        appendBezierCurve(x - r, y - k, x - k, y - r, x, y - r), appendBezierCurve(x + k, y - r, x + r, y - k, x + r, y), closePath());
      at = [x + r, y];
    },
    stroke() {
      ops.push(state(pen.globalAlpha), setStrokingRgbColor(...rgb(String(pen.strokeStyle))), setLineWidth(pen.lineWidth),
        setLineCap(pen.lineCap === 'round' ? LineCapStyle.Round : pen.lineCap === 'square' ? LineCapStyle.Projecting : LineCapStyle.Butt),
        setLineJoin(pen.lineJoin === 'round' ? LineJoinStyle.Round : pen.lineJoin === 'bevel' ? LineJoinStyle.Bevel : LineJoinStyle.Miter),
        ...path, stroke());
    },
    fill() { ops.push(state(pen.globalAlpha), setFillingRgbColor(...rgb(String(pen.fillStyle))), ...path, fill()); },
    fillText(text: string, x: number, y: number) {
      const size = Number(/([\d.]+)px/.exec(pen.font)?.[1]) || 10;
      const f = /italic/.test(pen.font) ? fonts.serif : /bold/.test(pen.font) ? fonts.sansBold : fonts.sans;
      const has = new Set(f.getCharacterSet());
      const words = [...text].map(c => (has.has(c.codePointAt(0) ?? 0) ? c : '?')).join('');
      if (!words) return;
      const dx = pen.textAlign === 'center' ? -f.widthOfTextAtSize(words, size) / 2 : 0;
      // 'middle' is the middle of the letters' box: the baseline sits about a quarter of the size under it.
      const dy = pen.textBaseline === 'middle' ? -0.26 * size : 0;
      // The page here runs downward; letters must not. Turned back upright about the point they are drawn at.
      ops.push(pushGraphicsState(), state(pen.globalAlpha), setFillingRgbColor(...rgb(String(pen.fillStyle))), concatTransformationMatrix(1, 0, 0, -1, x, y),
        beginText(), setFontAndSize(fontKey(f), size), moveText(dx, dy), showText(f.encodeText(words)), endText(), popGraphicsState());
    },
  };
  return { pen: pen as unknown as Pen, ops };
}

/** Draw what was sent on one page's Orchestra and Section layers onto it. Returns whether anything was drawn. */
function markPage(pdf: PDFDocument, page: PDFPage, fonts: Fonts, docs: ReadonlyMap<string, unknown>, n: number): boolean {
  const shared = LAYER_KINDS.map(kind => [kind, layerStrokes(docs, kind, n)] as const);
  if (!shared.some(([, list]) => list.length)) return false;
  const box = shownBox(page.getCropBox(), page.getMediaBox());
  if (!box) throw new Error('page box');
  const place = overlayPlace(page.getRotation().angle, box);
  // The white-out first, as it is; then the ink over the page. The reader's order (drawMarks, PartReader.tsx).
  for (const wo of [true, false]) {
    const { pen, ops } = pdfPen(pdf, page, fonts, !wo);
    for (const [kind, list] of shared) for (const [, s] of list) {
      if ((s.tool === 'wo') !== wo) continue;
      const xy = decodePts(s.pts);
      if (xy.length < 2) continue;
      drawStroke(pen, s, xy, LAYER_INK[kind]);
      drawLayerTag(pen, kind, ...tagAt(s, xy));
    }
    // From the PDF's own corner and turn to the page as shown: its top left, running down.
    if (ops.length) page.pushOperators(pushGraphicsState(), translate(place.x, place.y), rotateDegrees(place.rotate), translate(0, place.height), scale(1, -1), ...ops, popGraphicsState());
  }
  return true;
}

/**
 * The picked parts of one piece, marked and joined. `paths`: the parts'
 * Storage paths; each must be a file the piece posts (a part, or its score).
 * In the piece's own order (score order), whatever order they were picked in.
 */
export async function sectionPrint(
  db: Firestore, bucket: Bucket, pieceId: unknown, paths: unknown,
): Promise<Refusal | { status: 200; pdf: Uint8Array; parts: number; marked: number }> {
  if (typeof pieceId !== 'string' || !pieceId || pieceId.includes('/') || !Array.isArray(paths) || !paths.length || paths.length > 40 || !paths.every(p => typeof p === 'string')) {
    return no(400, 'Pick the parts to print.');
  }
  const piece = await db.doc(`repertoire/${pieceId}`).get();
  const posted = (Array.isArray(piece.get('memberParts')) ? piece.get('memberParts') as { path?: unknown; rights?: unknown }[] : [])
    .filter(m => m && typeof m.path === 'string');
  const licence = piece.get('partsLicence') as { status?: unknown } | undefined;
  if (posted.some(m => partRights(m, licence)?.c === 'hire')) return no(403, 'This work is hire material, so its parts are not printed in a batch. Each player prints their own, where the publisher allows it.');
  const picked = posted.filter(m => (paths as string[]).includes(m.path as string)).map(m => m.path as string);
  if (!piece.exists || picked.length !== new Set(paths as string[]).size) return no(404, 'One of those parts is no longer posted. Open the piece again and pick the parts.');
  let total = 0;
  for (const path of picked) {
    const size = Number((await bucket.file(path).getMetadata())[0].size);
    if (!Number.isFinite(size) || size <= 0) return no(404, 'One of those parts is no longer posted. Open the piece again and pick the parts.');
    total += size;
  }
  if (total > MAX_BATCH_BYTES) return no(413, `Those parts are ${mb(total)} together, and one batch can be ${mb(MAX_BATCH_BYTES)} at most. Pick fewer and print in two goes.`);

  const out = await PDFDocument.create();
  let marked = 0;
  for (const path of picked) {
    const [bytes] = await bucket.file(path).download();
    const pdf = await PDFDocument.load(bytes);
    const layer = await db.collection(layerPagesPath(partKey(path))).get();
    const docs = new Map<string, unknown>(layer.docs.map(d => [d.id, d.data()]));
    if (docs.size) {
      const fonts: Fonts = { sans: await pdf.embedFont(StandardFonts.Helvetica), sansBold: await pdf.embedFont(StandardFonts.HelveticaBold), serif: await pdf.embedFont(StandardFonts.TimesRomanItalic) };
      pdf.getPages().forEach((page, i) => { if (markPage(pdf, page, fonts, docs, i + 1)) marked++; });
    }
    // Through a save: the marks become part of the pages before they are copied across.
    const done = await PDFDocument.load(await pdf.save());
    for (const page of await out.copyPages(done, done.getPageIndices())) out.addPage(page);
  }
  return { status: 200, pdf: await out.save(), parts: picked.length, marked };
}
