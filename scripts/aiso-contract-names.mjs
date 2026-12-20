#!/usr/bin/env node
/**
 * Bring unsigned AISO contracts' names in step with the person they point at
 * (#contract-name). The same rule as the `contractNameFollows` trigger
 * (functions/src/contractNames.ts), for names that drifted before it existed.
 * Draft and Sent only, quiet (no "was updated" email); a Signed, Countersigned
 * or Void contract is never written. Preview unless --apply. The log is
 * public: counts only, no names or ids.
 */
import { fail, projectMismatch } from './lib/hubTool.mjs';
import { nameFollows } from '../functions/src/contractNames.ts';

const PROJECT_ID = 'aisymphony-hub';
const apply = process.argv.includes('--apply');

let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not set, or is not valid JSON. Nothing was read.'); }
const wrong = projectMismatch(sa, PROJECT_ID);
if (wrong) fail(wrong);

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(sa) });
const db = getFirestore();

try {
  const [people, contracts] = await Promise.all([db.collection('personnel').get(), db.collection('contracts').get()]);
  const byPerson = new Map();
  for (const d of contracts.docs) {
    const k = d.get('personnelId');
    byPerson.set(k, [...(byPerson.get(k) ?? []), { id: d.id, data: d.data() }]);
  }
  const now = Date.now();
  const writes = [];
  let signedLeft = 0;
  for (const p of people.docs) {
    const mine = byPerson.get(p.id) ?? [];
    for (const [id, patch] of nameFollows({ name: '' }, { name: p.get('name') }, mine, now)) writes.push([id, patch]);
    signedLeft += mine.filter(c => ['Signed', 'Countersigned'].includes(String(c.data.status)) && c.data.personnelName !== p.get('name')).length;
  }
  if (apply) {
    const batch = db.batch();
    for (const [id, patch] of writes) batch.update(db.doc(`contracts/${id}`), patch);
    await batch.commit();
  }
  console.log(`${apply ? 'Corrected' : 'Would correct'} ${writes.length} unsigned contract name(s).`);
  console.log(`${signedLeft} signed contract(s) still name someone else; they are never rewritten.`);
} catch (err) {
  fail(`The run did not finish (${err?.code ?? 'unknown'}). Nothing was changed.`);
}
