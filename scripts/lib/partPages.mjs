/**
 * A posted part's pages as pictures (#reader-page-images,
 * docs/fair-copy/reader-speed.md): rendered once, when the part is posted,
 * with poppler's pdftoppm, and stored at pageBundlePath(sha256, size) by the
 * Admin SDK. No client rule matches that path; players get them only through
 * memberPart, behind the same guard as the part.
 *
 * Grey PNG at each size; a size whose bundle would pass MAX_BUNDLE_BYTES is
 * cut to four greys, then to black and white, and skipped if it still does not
 * fit (the reader then draws that part with pdf.js, as before). Never
 * `pdftoppm -mono`: it dithers, and printed a dot screen over whole scores.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { MAX_BUNDLE_BYTES, PAGE_SIZES, pageBundlePath, packPages } from '../../src/shared/pageBundle.ts';

/** PNG width and height from its header. */
const pngSize = b => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });

/** A binary PGM (pdftoppm -gray without -png) as a 2-bit grey PNG: `levels` 4, or 2 (black and white, no dither). */
export function fewGreys(pgm, levels) {
  const head = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(pgm.subarray(0, 32).toString('latin1'));
  const w = Number(head[1]), h = Number(head[2]), row = Math.ceil(w / 4) + 1;
  const raw = Buffer.alloc(row * h);
  for (let y = 0, i = head[0].length; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const v = levels === 4 ? Math.round(pgm[i] / 85) : pgm[i] < 160 ? 0 : 3;
    raw[y * row + 1 + (x >> 2)] |= v << (6 - 2 * (x & 3));
  }
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const ihdr = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0]);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function render(pdfPath, dir, px, levels) {
  const tag = `p${px}l${levels ?? 'g'}`;
  execFileSync('pdftoppm', ['-cropbox', '-scale-to', String(px), '-gray', ...(levels ? [] : ['-png']), pdfPath, join(dir, tag)], { stdio: ['ignore', 'ignore', 'pipe'] });
  const files = readdirSync(dir).filter(f => f.startsWith(`${tag}-`))
    .sort((a, b) => Number(a.match(/-(\d+)\.\w+$/)[1]) - Number(b.match(/-(\d+)\.\w+$/)[1]));
  return packPages(files.map(f => {
    const read = readFileSync(join(dir, f));
    const bytes = levels ? fewGreys(read, levels) : read;
    rmSync(join(dir, f));
    return { ...pngSize(bytes), bytes };
  }));
}

/** The part's bundles, one per size that fits: { full, phone, thumb } (a size missing did not fit). */
export function renderPageBundles(pdfBytes) {
  const dir = mkdtempSync(join(tmpdir(), 'part-pages-'));
  try {
    const pdf = join(dir, 'part.pdf');
    writeFileSync(pdf, pdfBytes);
    const out = {};
    for (const [size, px] of Object.entries(PAGE_SIZES)) {
      let b = render(pdf, dir, px);
      for (const levels of [4, 2]) if (b.length > MAX_BUNDLE_BYTES) b = render(pdf, dir, px, levels);
      if (b.length <= MAX_BUNDLE_BYTES) out[size] = b;
    }
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Bumped when the pictures are drawn differently: an object without it is made again. */
const RENDER = '2';

/** Whether this size is already stored, drawn the current way. */
export async function hasPageBundle(bucket, sha256, size) {
  const file = bucket.file(pageBundlePath(sha256, size));
  const [there] = await file.exists();
  return there && (await file.getMetadata())[0].metadata?.render === RENDER;
}

/** Upload what is missing or old for this sha256. Returns the sizes written (none when all were current). */
export async function postPageBundles(bucket, sha256, pdfBytes) {
  const missing = [];
  for (const size of Object.keys(PAGE_SIZES)) {
    if (!await hasPageBundle(bucket, sha256, size)) missing.push(size);
  }
  if (!missing.length) return [];
  const bundles = renderPageBundles(pdfBytes);
  const wrote = [];
  for (const size of missing) {
    // A size that no longer fits: take the old pictures away, never leave them to be served.
    if (!bundles[size]) { await bucket.file(pageBundlePath(sha256, size)).delete({ ignoreNotFound: true }); continue; }
    await bucket.file(pageBundlePath(sha256, size)).save(Buffer.from(bundles[size]), {
      resumable: false,
      metadata: { contentType: 'application/octet-stream', metadata: { sha256, render: RENDER } },
    });
    wrote.push(size);
  }
  return wrote;
}
