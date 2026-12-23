#!/usr/bin/env node
/**
 * Page pictures for every posted part that has none, or old ones (#reader-page-images;
 * docs/fair-copy/reader-speed.md). Run by .github/workflows/aiso-part-pages.yml
 * after every merge to main, on GitHub's clock, and by hand. It is the
 * backfill for parts posted before the pictures existed, and the catch-up for
 * a part replaced from the Hub (replacePart runs in a function, which has no
 * pdftoppm): until this run, the reader draws that part with pdf.js.
 *
 * Reads `repertoire` and each posted part's PDF; writes only
 * members/part-pages/<sha256>/<size>.bin, never the PDF or the card. A part
 * whose Storage bytes do not hash to the card's sha256 is skipped (its
 * pictures would not be the part players get).
 *
 * Refuses any project but aisymphony-hub. The log is public: counts only.
 * --selfcheck needs no credential.
 */
import { createHash } from 'node:crypto';
import { fail, projectMismatch } from './lib/hubTool.mjs';
import { fewGreys, hasPageBundle, postPageBundles } from './lib/partPages.mjs';
import { PAGE_SIZES, isDithered, isSha256, packPages } from '../src/shared/pageBundle.ts';

const PROJECT_ID = 'aisymphony-hub';

/** Every distinct posted part on the cards: one per sha256 (the same PDF on two pieces is rendered once). */
export function postedParts(cards) {
  const out = new Map();
  for (const c of cards) {
    for (const p of Array.isArray(c.memberParts) ? c.memberParts : []) {
      if (typeof p?.path === 'string' && p.path.startsWith('members/parts/') && isSha256(p.sha256) && !out.has(p.sha256)) out.set(p.sha256, p.path);
    }
  }
  return [...out].map(([sha256, path]) => ({ sha256, path }));
}

if (process.argv.includes('--selfcheck')) {
  const { default: assert } = await import('node:assert/strict');
  const a = 'a'.repeat(64);
  const got = postedParts([
    { memberParts: [{ path: 'members/parts/p1/f.pdf', sha256: a }, { path: 'members/parts/p1/g.pdf', sha256: 'nope' }, { path: 'members/library/x/y', sha256: 'b'.repeat(64) }] },
    { memberParts: [{ path: 'members/parts/p2/f.pdf', sha256: a }] },
    { memberParts: 'rubbish' }, {},
  ]);
  assert.deepEqual(got, [{ sha256: a, path: 'members/parts/p1/f.pdf' }], 'one per sha256, posted parts only');
  const pgm = Buffer.concat([Buffer.from('P5\n5 1\n255\n'), Buffer.from([0, 90, 170, 254, 255])]);
  for (const levels of [4, 2]) {
    const png = fewGreys(pgm, levels);
    assert.equal(png[24], 2, 'never a 1-bit picture: that marks the old dithered ones');
    assert.equal(isDithered(packPages([{ w: 5, h: 1, bytes: png }])), false);
  }
  const old = Buffer.from(fewGreys(pgm, 2)); old[24] = 1;
  assert.equal(isDithered(packPages([{ w: 5, h: 1, bytes: old }])), true);
  console.log('aiso-part-pages self-check: ok');
  process.exit(0);
}

let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not set, or is not valid JSON. Nothing was read.'); }
const wrong = projectMismatch(sa, PROJECT_ID);
if (wrong) fail(wrong);

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const { getStorage } = await import('firebase-admin/storage');
initializeApp({ credential: cert(sa), storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${PROJECT_ID}.firebasestorage.app` });

const bucket = getStorage().bucket();
const parts = postedParts((await getFirestore().collection('repertoire').get()).docs.map(d => d.data()));
let made = 0, had = 0, skipped = 0;
for (const { sha256, path } of parts) {
  try {
    // Every size there already: nothing to download (a size that never fits stays missing, so such a part is read each run).
    const there = await Promise.all(Object.keys(PAGE_SIZES).map(size => hasPageBundle(bucket, sha256, size)));
    if (there.every(Boolean)) { had++; continue; }
    const [bytes] = await bucket.file(path).download();
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) { skipped++; continue; }
    const wrote = await postPageBundles(bucket, sha256, bytes);
    if (wrote.length) made++; else had++;
  } catch {
    skipped++;
  }
}
console.log(`${parts.length} posted parts: pictures made for ${made}, already there for ${had}, skipped ${skipped}.`);
