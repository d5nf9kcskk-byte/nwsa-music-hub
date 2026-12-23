/**
 * A posted part's pages as pictures, made once when the part is posted
 * (#reader-page-images; docs/fair-copy/reader-speed.md). One file per size,
 * all the part's pages in it, so a player's phone fetches one answer per size
 * and keeps it beside the part's bytes. The PDF stays the part: marks, Save and
 * Print are on the PDF, and a picture is only what the reader paints.
 *
 * Each picture is the WHOLE page as pdf.js lays it out at scale 1 (rotation
 * applied), scaled so its long edge is the size's pixels. The reader maps it
 * onto the page's points, so no mark ever moves.
 *
 * Zero imports: the scripts, the function and the app all load it.
 *
 * Layout: "HPB1", a 4-byte big-endian header length, the header (JSON
 * `{ v: 1, pages: [{ w, h, at, len }] }`, `at` from the end of the header),
 * then the pictures, PNG or JPEG, one after another.
 */

export const PAGE_SIZES = { full: 2732, phone: 1366, thumb: 400 } as const;
export type PageSize = keyof typeof PAGE_SIZES;
export const isPageSize = (s: unknown): s is PageSize => typeof s === 'string' && Object.hasOwn(PAGE_SIZES, s);

/** Where a part's pictures live in Storage: by the PDF's sha256, so a replaced part has new ones and the old stay correct for the old bytes. No client rule matches it. */
export const pageBundlePath = (sha256: string, size: PageSize): string => `members/part-pages/${sha256}/${size}.bin`;
export const isSha256 = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);

/** A bundle is refused above this: one function answer holds at most 10 MB. */
export const MAX_BUNDLE_BYTES = 9 * 1024 * 1024;

export interface PageImage { w: number; h: number; bytes: Uint8Array }

const MAGIC = [0x48, 0x50, 0x42, 0x31]; // "HPB1"

export function packPages(pages: readonly PageImage[]): Uint8Array {
  let at = 0;
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, pages: pages.map(p => { const e = { w: p.w, h: p.h, at, len: p.bytes.length }; at += p.bytes.length; return e; }) }));
  const out = new Uint8Array(8 + head.length + at);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(4, head.length);
  out.set(head, 8);
  let o = 8 + head.length;
  for (const p of pages) { out.set(p.bytes, o); o += p.bytes.length; }
  return out;
}

/** The pages of a bundle, or null for anything that is not a whole, well-formed one (never throws). */
export function unpackPages(buf: Uint8Array): PageImage[] | null {
  try {
    if (buf.length < 8 || MAGIC.some((b, i) => buf[i] !== b)) return null;
    const hl = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(4);
    if (8 + hl > buf.length) return null;
    const head = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + hl))) as { v?: unknown; pages?: unknown };
    if (head.v !== 1 || !Array.isArray(head.pages) || !head.pages.length) return null;
    const base = 8 + hl;
    const out: PageImage[] = [];
    for (const p of head.pages as { w?: unknown; h?: unknown; at?: unknown; len?: unknown }[]) {
      const { w, h, at, len } = p;
      if (![w, h, at, len].every(n => Number.isInteger(n) && (n as number) >= 0) || !(w as number) || !(h as number)) return null;
      if (base + (at as number) + (len as number) > buf.length) return null;
      out.push({ w: w as number, h: h as number, bytes: buf.subarray(base + (at as number), base + (at as number) + (len as number)) });
    }
    return out;
  } catch {
    return null;
  }
}

/** Which size a screen reads from: the full one when its long edge in device pixels is more than the phone size covers. */
export const pageSizeFor = (longEdgeDevicePx: number): PageSize => (longEdgeDevicePx > PAGE_SIZES.phone * 1.25 ? 'full' : 'phone');

/** Pictures made before Dec 23 2026 with `pdftoppm -mono`: 1-bit PNGs carrying a dot screen. Nothing makes 1-bit now. */
export function isDithered(bundle: Uint8Array): boolean {
  const first = unpackPages(bundle)?.[0]?.bytes;
  return !!first && first[0] === 0x89 && first[24] === 1;
}
