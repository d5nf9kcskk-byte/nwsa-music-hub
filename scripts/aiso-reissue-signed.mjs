#!/usr/bin/env node
/**
 * One-off (#contract-name, 2026-12-20): four SIGNED AISO contracts were signed
 * by the right player under another player's typed name. Void each (kept as
 * the record, never deleted) and issue a fresh SENT contract under the name of
 * the roster row it points at, same terms. The new one is created first and
 * the void follows after a pause, so the player's "ready" email (one contract
 * email per two hours) is the one that goes. Preview unless --apply. The log
 * is public: counts only, no names or ids.
 */
import { fail, projectMismatch } from './lib/hubTool.mjs';

const PROJECT_ID = 'aisymphony-hub';
const apply = process.argv.includes('--apply');
// contract id -> the roster row it points at (both read from the live data, 2026-12-20)
const TARGETS = {
  '8uztY5jhVfFlmyrXFX61': 'xFDva204rZ6ykA4ctL9T',
  'ms2KoInGzZ8whexmS3qG': 'EauYDcC5gKt55o0YxcTg',
  'PJa7tAMAi50Vp9R49the': 'iV7efACVcGH24ND68D7V',
  'bTJnGx7Qi33zb8UzWNbN': 'bPZmOcYZSsItrDXzHPN8',
};
const DROP = ['signature', 'signedAt', 'acceptedBy', 'recordedBy', 'countersignedBy', 'countersignedAt', 'sentAt', 'sentBy',
  'voidedAt', 'voidedBy', 'mailQuietAt', 'notes', 'status', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'updatedByRole', 'personnelName'];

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
  const plan = [];
  for (const [id, pid] of Object.entries(TARGETS)) {
    const old = await db.doc(`contracts/${id}`).get();
    const person = await db.doc(`personnel/${pid}`).get();
    if (!old.exists || !person.exists) throw new Error('missing');
    const o = old.data();
    if (o.status !== 'Signed' || o.personnelId !== pid || o.personnelName === person.get('name')) { console.log('One target is not as expected; skipped.'); continue; }
    const live = (await db.collection('contracts').where('personnelId', '==', pid).get()).docs
      .filter(d => ['Draft', 'Sent', 'Signed', 'Countersigned'].includes(String(d.get('status'))));
    if (live.length !== 1) { console.log('One player does not have exactly one live contract; skipped.'); continue; }
    const now = Date.now();
    const next = Object.fromEntries(Object.entries(o).filter(([k]) => !DROP.includes(k)));
    delete next.lineItems; // no doubling fee
    plan.push({ id, ref: db.collection('contracts').doc(), doc: { ...next, personnelName: person.get('name'), status: 'Sent', createdAt: now, createdBy: 'Contract name correction', updatedAt: now, updatedBy: 'Contract name correction' } });
  }
  if (apply) {
    for (const p of plan) await p.ref.set(p.doc);
    await new Promise(r => setTimeout(r, 60_000)); // let the "ready" email claim its place first
    for (const p of plan) {
      const now = Date.now();
      await db.doc(`contracts/${p.id}`).update({ status: 'Void', voidedAt: now, voidedBy: 'Contract name correction', updatedAt: now, updatedBy: 'Contract name correction' });
    }
  }
  console.log(`${apply ? 'Reissued' : 'Would reissue'} ${plan.length} signed contract(s) under the right name; the old ones ${apply ? 'are' : 'would be'} kept as Void.`);
} catch (err) {
  fail(`The run did not finish (${err?.code ?? err?.message ?? 'unknown'}). Check the contracts before running again.`);
}
