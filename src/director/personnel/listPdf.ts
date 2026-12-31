import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { drawableText } from '../../shared/pdfStamp';
import { PRIVATE_LINE, cellText, pageCols, type ListOut } from './personnelLists';

/**
 * A list as a PDF on Letter paper (#personnel-lists): the headings on every
 * page, money lined up on the right, a section's name never left alone at the
 * foot of a page. Loaded only when a PDF is asked for (pdf-lib comes with it).
 *
 * Helvetica cannot write every name (Dvořák, Nguyễn, 李冰). A line it cannot
 * write is drawn with the device's own fonts as a small picture, with the
 * plain letters under it, invisible, so a search still finds the name.
 * Never `drawableText` alone: it turns "Łukasz" into "ukasz".
 */
export interface Picture { png: string | Uint8Array; width: number; height: number; /** From the baseline to the top. */ up: number }
type Draw = (text: string, size: number, bold: boolean) => Picture;

const SHORT = 612, LONG = 792, EDGE = 40, GAP = 10;
const INK = rgb(0.07, 0.07, 0.1), SOFT = rgb(0.36, 0.36, 0.4), LINE = rgb(0.78, 0.78, 0.8);
const FACE = 'Helvetica, Arial, sans-serif';

/** One line of text in the device's fonts, at 4 dots a point. */
const onCanvas: Draw = (text, size, bold) => {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `${bold ? 'bold ' : ''}${size * 4}px ${FACE}`;
  ctx.font = font;
  const m = ctx.measureText(text);
  const up = Math.ceil(m.actualBoundingBoxAscent) + 2, down = Math.ceil(Math.max(0, m.actualBoundingBoxDescent)) + 2;
  canvas.width = Math.max(1, Math.ceil(m.width) + 4); // sizing it clears the font
  canvas.height = up + down;
  ctx.font = font;
  ctx.fillStyle = '#12121a';
  ctx.fillText(text, 0, up);
  return { png: canvas.toDataURL('image/png'), width: canvas.width / 4, height: canvas.height / 4, up: up / 4 };
};

export async function listPdf(l: ListOut, org: string, printedOn: string, draw: Draw = onCanvas): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(l.title);
  const plain = await pdf.embedFont(StandardFonts.Helvetica);
  const strong = await pdf.embedFont(StandardFonts.HelveticaBold);
  const faceOf = (bold: boolean) => (bold ? strong : plain);
  const writes = (s: string, f: PDFFont) => { try { f.encodeText(s); return true; } catch { return false; } };
  const drawn = new Map<string, Picture>();
  const picture = (s: string, size: number, bold: boolean) => {
    const k = `${size}|${bold}|${s}`;
    let p = drawn.get(k);
    if (!p) drawn.set(k, p = draw(s, size, bold));
    return p;
  };
  const embedded = new Map<Picture, PDFImage>();
  const width = (s: string, size: number, bold = false) => (!s ? 0 : writes(s, faceOf(bold)) ? faceOf(bold).widthOfTextAtSize(s, size) : picture(s, size, bold).width);

  /** Break at spaces; a word wider than its column (an email) breaks where it must, so nothing is cut off. */
  const wrap = (s: string, max: number, size: number, bold = false): string[] => {
    const out: string[] = [];
    let line = '';
    for (let word of s.replace(/\s+/g, ' ').trim().split(' ')) {
      if (line && width(`${line} ${word}`, size, bold) <= max) { line += ` ${word}`; continue; }
      if (line) out.push(line);
      while (width(word, size, bold) > max && [...word].length > 1) {
        const letters = [...word];
        let n = letters.length - 1;
        while (n > 1 && width(letters.slice(0, n).join(''), size, bold) > max) n--;
        out.push(letters.slice(0, n).join(''));
        word = letters.slice(n).join('');
      }
      line = word;
    }
    return [...out, line];
  };

  // ── The columns ──
  const cols = pageCols(l);
  const rows = l.rows.map(r => ({ group: r.group, cells: cols.map(({ col, i }) => cellText(r.cells[i], col)) }));
  const totals = l.totals.map(t => cols.map(({ col, i }) => cellText(t.cells[i], col)));
  const longest = (s: string, size: number, bold: boolean) => Math.max(0, ...s.split(/\s+/).map(w => width(w, size, bold)));
  const plan = (size: number, room: number) => {
    const wants = cols.map(({ col }, j) => {
      const cells = rows.map(r => r.cells[j]);
      const sums = j ? totals.map(t => t[j]) : [];
      const natural = Math.max(...cells.map(c => width(c, size)), ...sums.map(c => width(c, size, true)), width(col.h, size, true), col.blank ? 90 : 0);
      // Money and short words stay on one line. Longer ones wrap between words, and a very long word (an email) where it must.
      const least = col.right ? Math.max(...cells.map(c => width(c, size)), ...sums.map(c => width(c, size, true)), longest(col.h, size, true))
        : natural <= 90 ? natural : Math.min(j ? 130 : 220, Math.max(...cells.map(c => longest(c, size, false)), longest(col.h, size, true), col.blank ? 70 : 0));
      return { least, natural: Math.max(natural, least) };
    });
    const free = room - GAP * (cols.length - 1);
    const least = wants.reduce((n, w) => n + w.least, 0);
    // By what is still wanted, and never more than 260 points of it, or one long note would starve every other column.
    for (const w of wants) w.natural = Math.max(w.least, Math.min(w.natural, 260));
    const slack = wants.reduce((n, w) => n + w.natural - w.least, 0);
    const spare = free - least;
    const share = slack ? Math.min(1, spare / slack) : 1;
    const widths = wants.map(w => w.least + (w.natural - w.least) * Math.max(0, share));
    const over = free - widths.reduce((n, w) => n + w, 0);
    // What is left over goes to the lines to write on, else evenly between the columns.
    const blanks = cols.filter(c => c.col.blank).length;
    return { fits: spare >= 0, widths: widths.map((w, j) => w + (over > 0 ? (blanks ? (cols[j].col.blank ? over / blanks : 0) : over / cols.length) : 0)) };
  };
  const extra = cols.some(c => c.col.blank) ? 12 : 4; // room in a row past its lines
  let [pageW, pageH, size] = [SHORT, LONG, 10];
  let fit = plan(size, pageW - EDGE * 2);
  // Turned on its side only when the upright page has no room, or would take more sheets.
  const wide = plan(size, LONG - EDGE * 2);
  const sheets = (f: typeof fit, tall: number) => rows.reduce((n, r) => n + Math.max(...r.cells.map((c, j) => wrap(c, f.widths[j], size).length)) * size * 1.3 + extra, 0) / (tall - EDGE * 2 - 60);
  if (!fit.fits || sheets(wide, SHORT) < sheets(fit, LONG)) { [pageW, pageH] = [LONG, SHORT]; fit = wide; }
  while (!fit.fits && size > 6) fit = plan(size -= 0.5, pageW - EDGE * 2);
  const x = cols.map((_, j) => EDGE + fit.widths.slice(0, j).reduce((n, w) => n + w + GAP, 0));
  const step = size * 1.3;

  // ── The pages ──
  let page!: PDFPage;
  let y = 0;
  const put = async (s: string, left: number, base: number, o: { size?: number; bold?: boolean; soft?: boolean; right?: number } = {}) => {
    if (!s) return;
    const at = o.size ?? size, face = faceOf(!!o.bold);
    const start = o.right != null ? o.right - width(s, at, o.bold) : left;
    if (writes(s, face)) { page.drawText(s, { x: start, y: base, size: at, font: face, color: o.soft ? SOFT : INK }); return; }
    const p = picture(s, at, !!o.bold);
    let img = embedded.get(p);
    if (!img) embedded.set(p, img = await pdf.embedPng(p.png));
    page.drawText(drawableText(s, face), { x: start, y: base, size: at, font: face, opacity: 0 });
    page.drawImage(img, { x: start, y: base + p.up - p.height, width: p.width, height: p.height });
  };
  const rule = (at: number, dark = false) => page.drawLine({ start: { x: EDGE, y: at }, end: { x: pageW - EDGE, y: at }, thickness: dark ? 1 : 0.5, color: dark ? INK : LINE });
  const headLines = cols.map(({ col }, j) => wrap(col.h, fit.widths[j], size, true));
  const newPage = async () => {
    page = pdf.addPage([pageW, pageH]);
    y = pageH - EDGE - 6;
    if (pdf.getPageCount() === 1) {
      await put(org, EDGE, y, { size: 9, soft: true });
      y -= 22;
      for (const s of wrap(l.title, pageW - EDGE * 2, 18, true)) { await put(s, EDGE, y, { size: 18, bold: true }); y -= 21; }
      y += 4;
      for (const [n, s] of [l.who, ...l.notes, ...(l.private ? [PRIVATE_LINE] : [])].entries()) {
        const bold = s === PRIVATE_LINE || n === 0;
        for (const one of wrap(s, pageW - EDGE * 2, 10, bold)) { await put(one, EDGE, y, { size: 10, bold, soft: !bold }); y -= 13; }
      }
      y -= 8;
    } else {
      await put(`${l.title}, continued`, EDGE, y, { size: 10, bold: true });
      y -= 18;
    }
    if (l.fillIn) { await put(l.fillIn, EDGE, y); y -= 20; }
    const deep = Math.max(...headLines.map(h => h.length));
    for (const [j, lines] of headLines.entries()) {
      for (const [n, s] of lines.entries()) await put(s, x[j], y - (deep - lines.length + n) * step, { bold: true, right: cols[j].col.right ? x[j] + fit.widths[j] : undefined });
    }
    y -= (deep - 1) * step + 5;
    rule(y, true);
    y -= step;
  };
  const foot = EDGE + 16;

  await newPage();
  let group = '';
  for (const r of rows) {
    const cells = r.cells.map((c, j) => wrap(c, fit.widths[j], size));
    const tall = Math.max(...cells.map(c => c.length)) * step + extra;
    const caption = r.group && r.group !== group;
    if (y - tall + step - (caption ? step + 8 : 0) < foot) { await newPage(); if (r.group && !caption) { await put(`${r.group}, continued`, EDGE, y, { bold: true, soft: true }); y -= step + 3; } }
    if (caption) { y -= 5; await put(r.group, EDGE, y, { size: size + 1, bold: true }); y -= step + 3; }
    group = r.group;
    for (const [j, lines] of cells.entries()) {
      for (const [n, s] of lines.entries()) await put(s, x[j], y - n * step, { right: cols[j].col.right ? x[j] + fit.widths[j] : undefined });
    }
    y -= tall;
    rule(y + step - 3);
  }
  if (!rows.length) { await put(l.none, EDGE, y); y -= step + 4; }
  if (totals.length) {
    // A total's words may run over the empty columns after them.
    const until = (t: string[]) => { const j = t.findIndex((c, n) => n > 0 && c); return (j < 0 ? pageW - EDGE : Math.max(x[j] + fit.widths[j] - width(t[j], size, true) - GAP, EDGE + fit.widths[0])) - EDGE; };
    const labels = l.totals.map((t, n) => wrap(t.label, until(totals[n]), size, true));
    if (y - labels.reduce((n, w) => n + w.length * step + 4, 8) < foot) await newPage();
    else { rule(y + step - 3, true); y -= 6; }
    for (const [n, t] of totals.entries()) {
      if (y < foot) await newPage();
      for (const [m, s] of labels[n].entries()) await put(s, EDGE, y - m * step, { bold: true });
      for (let j = 1; j < t.length; j++) await put(t[j], x[j], y, { bold: true, right: cols[j].col.right ? x[j] + fit.widths[j] : undefined });
      y -= labels[n].length * step + 4;
    }
  }
  const pages = pdf.getPages();
  for (const [n, p] of pages.entries()) {
    page = p;
    await put(l.private ? `${PRIVATE_LINE} ${printedOn}` : printedOn, EDGE, 26, { size: 8, soft: true });
    await put(`Page ${n + 1} of ${pages.length}`, 0, 26, { size: 8, soft: true, right: pageW - EDGE });
  }
  return pdf.save();
}
