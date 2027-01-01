import { StandardFonts, rgb, type PDFDocument, type PDFFont } from 'pdf-lib';
import { drawableText } from '../../shared/pdfStamp.ts';
import type { ConcertSheet } from './playerPage';

/** Letter, in points, and its margin. */
const W = 612, H = 792, M = 40;
const INK = 0.07, SOFT = 0.36;
/** The smallest words on the sheet; past it they end in "…" rather than shrink out of sight. */
const SMALL = 8;

/** Words Helvetica cannot draw (Chinese, some accents), drawn by the browser's own fonts as a picture. Null where there is no canvas. */
function picture(text: string, size: number, bold: boolean, grey: number): { url: string; w: number; h: number } | null {
  if (typeof document === 'undefined') return null;
  const k = 4; // sharp on paper and when zoomed
  const c = document.createElement('canvas');
  const font = `${bold ? 700 : 400} ${size * k}px Helvetica, Arial, sans-serif`;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.font = font;
  c.width = Math.ceil(ctx.measureText(text).width) || 1;
  c.height = Math.ceil(size * 1.5 * k);
  ctx.font = font; // a resized canvas forgets it
  const g = Math.round(grey * 255);
  ctx.fillStyle = `rgb(${g},${g},${g})`;
  ctx.fillText(text, 0, size * 1.1 * k);
  return { url: c.toDataURL('image/png'), w: c.width / k, h: c.height / k };
}

/**
 * The first page of a concert's book (#concert-front): the whole concert on
 * one Letter page, whatever the program's length. It is always exactly ONE
 * page and never throws: every page after it is counted from it, so a sheet
 * that will not draw is a page with less on it, never a book that will not open.
 */
export async function addFrontPage(book: PDFDocument, s: ConcertSheet, logo?: Uint8Array): Promise<void> {
  const page = book.addPage([W, H]);
  try {
    const bold = await book.embedFont(StandardFonts.HelveticaBold);
    const plain = await book.embedFont(StandardFonts.Helvetica);
    const fits = (t: string, f: PDFFont) => drawableText(t, f) === t;
    // Letter by letter: pdf-lib measures a line with its kerning and then draws it without, which pushes "TACET" past the edge.
    const long = (t: string, f: PDFFont, size: number) => [...t].reduce((n, ch) => n + f.widthOfTextAtSize(ch, size), 0);
    const wide = (t: string, f: PDFFont, size: number) => (fits(t, f) ? long(t, f, size) : picture(t, size, f === bold, 0)?.w ?? long(drawableText(t, f), f, size));

    /** `text` in at most `most` lines of `max` points: smaller until it fits, then cut with "…". */
    const fit = (text: string, f: PDFFont, size: number, max: number, most = 1): { size: number; lines: string[] } => {
      const words = text.replace(/[\r\n\t ]+/g, ' ').trim().split(' ');
      for (let z = size; ; z = Math.max(SMALL, z - 0.5)) {
        const lines = [''];
        for (const w of words) {
          const on = lines[lines.length - 1];
          if (on && wide(`${on} ${w}`, f, z) > max) lines.push(w); else lines[lines.length - 1] = on ? `${on} ${w}` : w;
        }
        if (lines.length <= most && lines.every(l => wide(l, f, z) <= max)) return { size: z, lines };
        if (z > SMALL) continue;
        const kept = lines.slice(0, most);
        if (lines.length > most) kept[most - 1] = lines.slice(most - 1).join(' ');
        return { size: z, lines: kept.map(l => {
          if (wide(l, f, z) <= max) return l;
          const ch = [...l];
          while (ch.length && wide(`${ch.join('')}…`, f, z) > max) ch.pop();
          return `${ch.join('')}…`;
        }) };
      }
    };
    const put = async (t: string, f: PDFFont, size: number, x: number, y: number, o: { grey?: number; right?: boolean } = {}) => {
      const grey = o.grey ?? INK;
      const pic = fits(t, f) ? null : picture(t, size, f === bold, grey);
      const left = o.right ? x - wide(t, f, size) : x;
      if (pic) page.drawImage(await book.embedPng(pic.url), { x: left, y: y - size * 0.4, width: pic.w, height: pic.h });
      else page.drawText(drawableText(t, f), { x: left, y, size, font: f, color: rgb(grey, grey, grey) });
    };

    // The orchestra: its logo (which carries the name), or the name in words when the logo did not come.
    let y = H - M;
    const img = logo && await book.embedPng(logo).catch(() => undefined);
    if (img) {
      const k = Math.min(250 / img.width, 46 / img.height);
      page.drawImage(img, { x: M, y: y - img.height * k, width: img.width * k, height: img.height * k });
      y -= img.height * k;
    } else { y -= 18; await put(s.org, bold, 16, M, y); }

    // The concert.
    const title = fit(s.title, bold, 26, W - 2 * M, 2);
    y -= 12;
    for (const l of title.lines) { y -= title.size; await put(l, bold, title.size, M, y); y -= title.size * 0.2; }

    // Its facts, two columns, each only when the event has it.
    const half = Math.ceil(s.facts.length / 2), colW = (W - 2 * M - 20) / 2, top = y - 10;
    for (const [c, facts] of [s.facts.slice(0, half), s.facts.slice(half)].entries()) {
      let at = top;
      const x = M + c * (colW + 20);
      for (const [label, value] of facts) {
        const v = fit(value, plain, 12, colW - 62, 2);
        at -= 15;
        await put(label, plain, 9.5, x, at, { grey: SOFT });
        for (const [i, l] of v.lines.entries()) { if (i) at -= v.size * 1.15; await put(l, plain, v.size, x + 62, at); }
      }
      y = Math.min(y, at);
    }

    // Whose book it is, over the list: the name over the pieces, the chair over the parts.
    y -= 33;
    page.drawRectangle({ x: M, y, width: W - 2 * M, height: 23, color: rgb(0.92, 0.92, 0.92) });
    const who = fit(s.who, bold, 13, 290), chair = fit(s.chair, bold, 12, 220);
    await put(who.lines[0], bold, who.size, M + 8, y + 7.5);
    await put(chair.lines[0], bold, chair.size, W - M - 8, y + 7.5, { right: true });

    // Every piece, as tall as the page allows.
    const row = Math.min(36, (y - 28) / Math.max(1, s.rows.length));
    const big = Math.min(15, row * 0.51), small = Math.min(10.5, row * 0.36);
    for (const r of s.rows) {
      y -= row;
      const mid = y + row / 2;
      if (r.n) await put(String(r.n), plain, big, M + 20, r.by ? mid + 0.5 : mid - big * 0.35, { grey: SOFT, right: true });
      if (!r.plays && !r.mark) await put(r.title, plain, big, M + 30, mid - big * 0.35, { grey: SOFT }); // an intermission
      else {
        const t = fit(r.title, bold, big, 340);
        await put(t.lines[0], bold, t.size, M + 30, r.by ? mid + 0.5 : mid - big * 0.35);
        if (r.by) { const b = fit(r.by, plain, small, 330); await put(b.lines[0], plain, b.size, M + 30, mid - small, { grey: SOFT }); }
        const p = r.plays ? fit(r.plays, bold, big, 158, 2) : fit(r.mark ?? '', plain, big, 158);
        // Two lines only as tall as the row.
        const z = p.lines.length > 1 ? Math.min(p.size, row * 0.42) : p.size;
        for (const [i, l] of p.lines.entries()) await put(l, r.plays ? bold : plain, z, W - M - 8, mid - z * 0.35 + (p.lines.length > 1 ? (0.5 - i) * z * 1.1 : 0), { right: true, grey: r.plays ? INK : SOFT });
      }
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) });
    }
  } catch (err) { console.error('The concert sheet did not draw in full', err); }
}
