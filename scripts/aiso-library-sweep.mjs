#!/usr/bin/env node
/**
 * My library, swept on a clock (#reader-library; docs/reader-library.md).
 *
 * Run by .github/workflows/aiso-library-sweep.yml: after every merge to main
 * and on GitHub's clock (asked for hourly; about twice a day in practice). An
 * upload its owner never checked in is removed, bytes and record, once its
 * ten-minute ticket has been out for a minute: within about a day of the
 * upload, whether or not that owner ever comes back. Bytes with no record
 * go in the same run. It is the function's own sweep (sweepAll,
 * functions/src/memberLibrary.ts), run for every library; until this, each
 * library was swept only at its owner's next import.
 *
 * In the same run, what the YouTube search kept past its day (#reader-youtube,
 * sweepYouTube): Google's answers and the day's counts.
 *
 * The minute is for a check-in that lands as the ticket ends, on another
 * machine's clock.
 *
 * A workflow and not a scheduled function: a scheduled function needs Cloud
 * Scheduler switched on in the project, and the deploying account may not do
 * that (tried 2026-12-14). This needs nothing new.
 *
 * Refuses any project but aisymphony-hub. The log is public: one count, no
 * names, addresses or ids.
 */
import { fail, projectMismatch } from './lib/hubTool.mjs';
import { sweepAll } from '../functions/src/memberLibrary.ts';
import { sweepYouTube } from '../functions/src/youtubeSearch.ts';

const PROJECT_ID = 'aisymphony-hub';
/** A check-in that lands as its ticket ends is not raced by this run. */
export const GRACE_MS = 60_000;

let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not set, or is not valid JSON. Nothing was read.'); }
const wrong = projectMismatch(sa, PROJECT_ID);
if (wrong) fail(wrong);

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const { getStorage } = await import('firebase-admin/storage');
initializeApp({ credential: cert(sa), storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${PROJECT_ID}.firebasestorage.app` });

try {
  const libraries = await sweepAll(getFirestore(), getStorage().bucket(), Date.now() - GRACE_MS);
  await sweepYouTube(getFirestore(), Date.now());
  console.log(`Swept ${libraries} ${libraries === 1 ? 'library' : 'libraries'}.`);
} catch (err) {
  // The code only: a message may carry a path, and a path carries an id.
  fail(`The sweep did not finish (${err?.code ?? 'unknown'}). It runs again next hour.`);
}
