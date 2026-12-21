/**
 * A posted part's pages as pictures (#reader-page-images,
 * docs/fair-copy/reader-speed.md): rendered once, when the part is posted,
 * with poppler's pdftoppm, and stored at pageBundlePath(sha256, size) by the
 * Admin SDK. No client rule matches that path; players get them only through
 * memberPart, behind the same guard as the part.
 *
 * Grey PNG at each size; a size whose bundle would pass MAX_BUNDLE_BYTES is
 * rendered again in black and white, and skipped if it still does not fit
 * (the reader then draws that part with pdf.js, as before).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_BUNDLE_BYTES, PAGE_SIZES, pageBundlePath, packPages } from '../../src/shared/pageBundle.ts';

/** PNG width and height from its header. */
const pngSize = b => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });

function render(pdfPath, dir, px, mono) {
  const out = join(dir, `p${px}${mono ? 'm' : 'g'}`);
  execFileSync('pdftoppm', ['-cropbox', '-scale-to', String(px), mono ? '-mono' : '-gray', '-png', pdfPath, out], { stdio: ['ignore', 'ignore', 'pipe'] });
  const files = readdirSync(dir).filter(f => f.startsWith(`p${px}${mono ? 'm' : 'g'}-`) && f.endsWith('.png'))
    .sort((a, b) => Number(a.match(/-(\d+)\.png$/)[1]) - Number(b.match(/-(\d+)\.png$/)[1]));
  return packPages(files.map(f => { const bytes = readFileSync(join(dir, f)); return { ...pngSize(bytes), bytes }; }));
}

/** The part's bundles, one per size that fits: { full, phone, thumb } (a size missing did not fit). */
export function renderPageBundles(pdfBytes) {
  const dir = mkdtempSync(join(tmpdir(), 'part-pages-'));
  try {
    const pdf = join(dir, 'part.pdf');
    writeFileSync(pdf, pdfBytes);
    const out = {};
    for (const [size, px] of Object.entries(PAGE_SIZES)) {
      let b = render(pdf, dir, px, false);
      if (b.length > MAX_BUNDLE_BYTES) b = render(pdf, dir, px, true);
      if (b.length <= MAX_BUNDLE_BYTES) out[size] = b;
    }
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Upload what is missing for this sha256. Returns the sizes written (none when all were there). */
export async function postPageBundles(bucket, sha256, pdfBytes) {
  const missing = [];
  for (const size of Object.keys(PAGE_SIZES)) {
    const [there] = await bucket.file(pageBundlePath(sha256, size)).exists();
    if (!there) missing.push(size);
  }
  if (!missing.length) return [];
  const bundles = renderPageBundles(pdfBytes);
  const wrote = [];
  for (const size of missing) {
    if (!bundles[size]) continue;
    await bucket.file(pageBundlePath(sha256, size)).save(Buffer.from(bundles[size]), {
      resumable: false,
      metadata: { contentType: 'application/octet-stream', metadata: { sha256 } },
    });
    wrote.push(size);
  }
  return wrote;
}
