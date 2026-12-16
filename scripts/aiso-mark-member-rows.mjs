#!/usr/bin/env node
/**
 * Mark the roster rows that already have a player's sign-in (#member-sign-in).
 *
 * Grant, 2026-12-14: only the Owner invites a player whose row once had a
 * sign-in ("Owner only"). The server marks a row when a sign-in is used
 * (functions/src/memberRows.ts); this marks the rows whose sign-in was set up
 * before that. Safe to run again: a mark already there is left as it is.
 *
 * Run by .github/workflows/aiso-mark-member-rows.yml. Refuses any project but
 * aisymphony-hub. The log is public: two counts, no names, addresses or ids.
 * The second count is rows with two sign-ins in use, made before the rule of
 * one sign-in a row (2026-12-14); the Owner sees which on the player's card.
 */
import { fail, projectMismatch } from './lib/hubTool.mjs';
import { markAll } from '../functions/src/memberRows.ts';

const PROJECT_ID = 'aisymphony-hub';

let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not set, or is not valid JSON. Nothing was read.'); }
const wrong = projectMismatch(sa, PROJECT_ID);
if (wrong) fail(wrong);

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(sa) });

try {
  const { rows, doubled } = await markAll(getFirestore());
  console.log(`Marked ${rows} ${rows === 1 ? 'row' : 'rows'} that have a sign-in in use.`);
  console.log(`${doubled} ${doubled === 1 ? 'row has' : 'rows have'} two sign-ins in use.`);
} catch (err) {
  // The code only: a message may carry a path, and a path carries an id.
  fail(`The marking did not finish (${err?.code ?? 'unknown'}). Nothing is lost; run it again.`);
}
