#!/usr/bin/env node
/**
 * The standalone reader's libraries, swept on a clock
 * (docs/fair-copy/reader-standalone.md). Run by
 * .github/workflows/reader-library-sweep.yml. An upload its owner never
 * checked in is removed, bytes and record, once its ticket
 * (READER_PENDING_MS, an hour) has been out for a minute, and bytes with no
 * record go in the same run: the function's own sweep (sweepAll,
 * functions/src/memberLibrary.ts), run for every library, as
 * scripts/aiso-library-sweep.mjs does for AISO. Without it an abandoned
 * upload would wait for its owner's next import, which may never come.
 *
 * Until the reader's project exists (no key) it says so and does nothing.
 * It refuses a key for another project than READER_FIREBASE_PROJECT_ID, and
 * any project this repository already publishes to (.firebaserc). The log
 * is public: one count, no names, addresses or ids.
 *
 *   node scripts/reader-library-sweep.mjs
 *   node scripts/reader-library-sweep.mjs --selfcheck
 */
import { readFileSync } from 'node:fs';
import { fail } from './lib/hubTool.mjs';

/** A check-in that lands as its ticket ends is not raced by this run. */
export const GRACE_MS = 60_000;
const known = Object.values(JSON.parse(readFileSync(new URL('../.firebaserc', import.meta.url), 'utf8')).projects);

/** Why this key may not be swept with; null when it may. */
export function refused(projectId, key) {
  if (!projectId) return 'READER_FIREBASE_PROJECT_ID is empty.';
  if (known.includes(projectId)) return 'That project is not the reader\'s. Nothing was read.';
  if (key?.project_id !== projectId) return 'The key is not for the reader\'s project. Nothing was read.';
  return null;
}

if (process.argv.includes('--selfcheck')) {
  let failed = 0;
  const check = (ok, label) => { if (!ok) { failed++; console.log(`  ✗ ${label}`); } };
  check(refused('fair-copy-reader', { project_id: 'fair-copy-reader' }) === null, 'the reader\'s own project and key: swept');
  check(refused('aisymphony-hub', { project_id: 'aisymphony-hub' }) && refused('nwsa-hub', { project_id: 'nwsa-hub' }), 'the school\'s and AISO\'s projects: refused');
  check(refused('fair-copy-reader', { project_id: 'aisymphony-hub' }) && refused('fair-copy-reader', undefined) && refused('', { project_id: '' }), 'another project\'s key, or none: refused');
  const wf = readFileSync(new URL('../.github/workflows/reader-library-sweep.yml', import.meta.url), 'utf8');
  check(/FIREBASE_SERVICE_ACCOUNT_JSON: \$\{\{ secrets\.READER_SERVICE_ACCOUNT_JSON \}\}/.test(wf) && /READER_FIREBASE_PROJECT_ID: \$\{\{ secrets\.READER_FIREBASE_PROJECT_ID \}\}/.test(wf) && !/AISO_|FIREBASE_SERVICE_ACCOUNT_JSON \}\}/.test(wf),
    'the workflow hands it the reader\'s key and project, and no other');
  check(/- cron: /.test(wf) && /run: node scripts\/reader-library-sweep\.mjs\n/.test(wf), 'it runs on a clock');
  console.log(failed ? `\nreader-library-sweep self-check: ${failed} failed` : 'reader-library-sweep self-check OK');
  process.exit(failed ? 1 : 0);
}

const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '';
if (!raw.trim()) { console.log('The reader\'s Firebase project is not set up yet. Nothing was swept.'); process.exit(0); }
let sa;
try { sa = JSON.parse(raw); } catch { fail('The reader\'s key is not valid JSON. Nothing was read.'); }
const projectId = process.env.READER_FIREBASE_PROJECT_ID ?? '';
const why = refused(projectId, sa);
if (why) fail(why);

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const { getStorage } = await import('firebase-admin/storage');
const { sweepAll } = await import('../functions/src/memberLibrary.ts');
initializeApp({ credential: cert(sa), storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app` });

try {
  const libraries = await sweepAll(getFirestore(), getStorage().bucket(), Date.now() - GRACE_MS);
  console.log(`Swept ${libraries} ${libraries === 1 ? 'library' : 'libraries'}.`);
} catch (err) {
  // The code only: a message may carry a path, and a path carries an id.
  fail(`The sweep did not finish (${err?.code ?? 'unknown'}). It runs again on the next clock.`);
}
