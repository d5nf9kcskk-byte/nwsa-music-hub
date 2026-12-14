#!/usr/bin/env node
/**
 * The pay tier's rules, asked on the Firestore emulator (#personnel).
 * Covers what the paid-roster collections added for pay: `payMethod` and
 * `payHandle` on personnelContacts, the /payments collection, and the concert
 * roll at a service (/serviceAttendance), the concert
 * link (/concertPersonnel: sections with chairs needed, and who said yes), and
 * a contract's `acceptedBy` (#contract-accept: the server's alone), a
 * contract's steps (#contract-steps: born Draft or Sent, never back to Draft
 * once Sent, signed only with a signature recorded under the signer-in's own
 * address, never back from Countersigned, the countersignature written once),
 * and the record every payment write leaves in /paymentLog (#payment-log). It asserts
 * (unlike rules-verdicts.emulator-check.mjs, which only records): a wrong
 * answer exits 1.
 *
 * Real Google-style sign-ins on the Auth emulator; every verdict is the real
 * firestore.rules. Project ids must start with demo-. Everything here is made
 * up. Run from the repo root (Java is Homebrew's keg-only openjdk here):
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.json --only auth,firestore \
 *     --project demo-personnel-rules "node scripts/personnel-rules.emulator-check.mjs"
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-personnel-rules';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
const adminDb = getAdminFirestore(initializeAdminApp({ projectId: PROJECT }));

const PEOPLE = { owner: { roles: ['owner'] }, director: { roles: ['director'] }, teacher: { roles: ['teacher'] }, unlisted: null, nobody: undefined };
const emailOf = who => `${who}@orchestra.test`;
const apps = [];
const token = {};
for (const who of Object.keys(PEOPLE)) {
  if (PEOPLE[who] === undefined) continue;
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT }, who);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: emailOf(who), email_verified: true }));
  const { user } = await signInWithCredential(auth, cred);
  token[who] = await user.getIdToken();
  if (PEOPLE[who]) await adminDb.doc(`directors/${emailOf(who)}`).set({ email: emailOf(who), ...PEOPLE[who] });
}

// Firestore REST value encoding: integers and doubles are different types, which is the point.
const enc = v => v === null ? { nullValue: null }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'boolean' ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }
  : { stringValue: v };
const body = o => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)])) });
const base = `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
const call = (who, method, path, o) => fetch(`${base}${path}`, {
  method,
  headers: { 'Content-Type': 'application/json', ...(token[who] ? { Authorization: `Bearer ${token[who]}` } : {}) },
  ...(o ? { body: JSON.stringify(body(o)) } : {}),
}).then(r => r.status);

// A batch, as the app's payment writes are (#payment-log): the payment and its record together.
const docName = path => `projects/${PROJECT}/databases/(default)/documents${path}`;
const commit = (who, writes) => fetch(`${base}:commit`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token[who] ? { Authorization: `Bearer ${token[who]}` } : {}) },
  body: JSON.stringify({ writes }),
}).then(r => r.status);
/**
 * One part change from the Parts screen (#parts-sheet), as the web SDK's
 * runTransaction sends it: it reads the concert's record, then commits
 * `partHolders` (and the stamps) with an update mask, on the precondition that
 * the record is still the version it read (the SDK's transactions are
 * optimistic: no server-side transaction id, a version check instead). A
 * record that does not exist yet is read as missing and created on the
 * precondition that it still does not exist, as the SDK does.
 * Answers the first refusal, or the commit's status.
 */
const partTx = async (who, path, partHolders) => {
  const headers = { 'Content-Type': 'application/json', ...(token[who] ? { Authorization: `Bearer ${token[who]}` } : {}) };
  const read = await fetch(`${base}${path}`, { headers });
  if (!read.ok && read.status !== 404) return read.status;
  const currentDocument = read.ok ? { updateTime: (await read.json()).updateTime } : { exists: false };
  const fields = { partHolders, updatedAt: 1, updatedBy: who, updatedByRole: 'director' };
  return fetch(`${base}:commit`, {
    method: 'POST', headers,
    body: JSON.stringify({ writes: [{ update: { name: docName(path), ...body(fields) }, updateMask: { fieldPaths: Object.keys(fields) }, currentDocument }] }),
  }).then(r => r.status);
};
const put = (path, o, at) => ({ update: { name: docName(path), ...body(o) }, ...(at ? { updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] } : {}) });
const drop = path => ({ delete: docName(path) });
let logN = 0;
/**
 * The writes for one payment change, as usePayments makes them: `before` is
 * the payment as stored (null for a create), `after` what it becomes (null for
 * a delete). `bend` changes the record, `noLog` leaves it out, `skipAt` sends
 * no server time. Answers [writes, the payment as stored afterwards].
 */
const payWrites = (who, id, before, after, { bend = {}, noLog = false, skipAt = false, logId } = {}) => {
  const lid = logId ?? (after ? `L${++logN}` : `del_${id}_${before?.logId ?? ''}`);
  const stored = after && { ...after, logId: lid };
  const p = stored ?? before;
  const rec = { paymentId: id, contractId: p.contractId, personnelId: p.personnelId, action: !before ? 'create' : after ? 'update' : 'delete',
    before, after: stored, byEmail: emailOf(who), ...bend };
  return [[stored ? put(`/payments/${id}`, stored) : drop(`/payments/${id}`), ...(noLog ? [] : [put(`/paymentLog/${lid}`, rec, !skipAt)])], stored];
};

let failed = 0;
const expect = async (label, want, got) => {
  const status = await got;
  const ok = want === 'allow' ? status === 200 : status === 403 || status === 401;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} (wanted ${want}, got ${status})`);
};

const contact = { email: 'a@example.org', phone: '555-0100', w9Status: 'on-file', payMethod: 'zelle', payHandle: 'a@example.org' };
const pay = { contractId: 'c1', personnelId: 'p1', amountCents: 11000, paidOn: '2027-01-03', method: 'venmo' };
// The concert link (docs/aiso-personnel-screen.md): its doc id must be a real event.
await adminDb.doc('events/concert-1').set({ type: 'Concert', title: 'Sample concert', date: '2027-01-03', ensembleIds: [] });
const concert = { sections: [{ name: 'Violin 1', needed: 12 }, { name: 'Flute' }], saidYes: ['p1', 'p2'] };
const link = { spreadsheetId: 'a'.repeat(44), sheetId: 1234567, kind: 'concertRoster', concertId: 'concert-1' };
const contract = { personnelId: 'p1', personnelName: 'Lovelace, Ada', category: 'chair', position: 'Section', baseRateCents: 11000, baseRateBasis: 'per-service', baseRateQuantity: 4, termsText: 'Sample terms.', status: 'Sent' };
// Payments go against a signed contract (c1). One more of each other status,
// to show only Signed and Countersigned take one.
const signed = { ...contract, status: 'Signed', signature: 'Lovelace, Ada', signedAt: 1, recordedBy: 'owner@orchestra.test' };
await adminDb.doc('contracts/c1').set(signed);
await adminDb.doc('contracts/c-cs').set({ ...signed, status: 'Countersigned', countersignedBy: 'Office', countersignedAt: 2 });
await adminDb.doc('contracts/c-draft').set({ ...contract, status: 'Draft' });
await adminDb.doc('contracts/c-sent').set(contract);
await adminDb.doc('contracts/c-void').set({ ...contract, status: 'Void', voidedAt: 2, voidedBy: 'Office' });
/** An update (PATCH with a mask): fields in the mask but not in the body are removed. */
const mask = (...keys) => `?${keys.map(k => `updateMask.fieldPaths=${k}`).join('&')}`;

for (const who of ['owner', 'director']) {
  // The concertmaster mark (#concertmaster): a standing roster key, true or absent.
  const row = { name: 'Lovelace, Ada', status: 'Contracted', section: 'Violin I', seat: 1 };
  await expect(`${who} marks a roster row concertmaster`, 'allow', call(who, 'PATCH', `/personnel/cm-${who}`, { ...row, concertmaster: true }));
  await expect(`${who} clears the mark (field removed)`, 'allow', call(who, 'PATCH', `/personnel/cm-${who}${mask('concertmaster')}`, {}));
  await expect(`${who} cannot store concertmaster: false (absent is no)`, 'deny', call(who, 'PATCH', `/personnel/cm-${who}`, { ...row, concertmaster: false }));
  await expect(`${who} cannot store concertmaster as text`, 'deny', call(who, 'PATCH', `/personnel/cm-${who}`, { ...row, concertmaster: 'yes' }));
  await expect(`${who} saves a contact with a pay method and handle`, 'allow', call(who, 'PATCH', '/personnelContacts/p1', contact));
  await expect(`${who} clears the method with ''`, 'allow', call(who, 'PATCH', '/personnelContacts/p1', { payMethod: '', payHandle: '' }));
  await expect(`${who} saves an old-shape contact (no pay keys)`, 'allow', call(who, 'PATCH', '/personnelContacts/p2', { email: 'b@example.org', w9Status: 'requested' }));
  await expect(`${who} cannot save an unknown pay method`, 'deny', call(who, 'PATCH', '/personnelContacts/p1', { payMethod: 'bitcoin' }));
  await expect(`${who} cannot save a bank account key`, 'deny', call(who, 'PATCH', '/personnelContacts/p1', { bankAccount: '000123456' }));
  await expect(`${who} cannot save a taxpayer id key`, 'deny', call(who, 'PATCH', '/personnelContacts/p1', { ssn: '000-00-0000' }));
  await expect(`${who} cannot save a bank-number-shaped handle`, 'deny', call(who, 'PATCH', '/personnelContacts/p1', { payHandle: '021000021 123456789' }));
  await expect(`${who} cannot save an 8-digit handle`, 'deny', call(who, 'PATCH', '/personnelContacts/p1', { payHandle: '12345678' }));
  await expect(`${who} can save a phone number handle`, 'allow', call(who, 'PATCH', '/personnelContacts/p1', { payHandle: '404-555-0100' }));
  await expect(`${who} can save a +1 phone handle`, 'allow', call(who, 'PATCH', '/personnelContacts/p1', { payHandle: '1 (404) 555-0100'.replace(/[()]/g, '') }));
  await expect(`${who} can save a @venmo handle`, 'allow', call(who, 'PATCH', '/personnelContacts/p1', { payHandle: '@ada-lovelace' }));
  await expect(`${who} cannot save a 121-character handle`, 'deny', call(who, 'PATCH', '/personnelContacts/p1', { payHandle: 'x'.repeat(121) }));
  // An email from the sheet waits for staff (#sheet-email): only the server writes the proposal;
  // staff may copy it into email ("Use it"), remove it ("Keep"), or leave it alone.
  const waiting = { email: 'old@example.org', emailFromSheet: 'new@example.org', emailFromSheetAt: 5 };
  const wid = `/personnelContacts/w-${who}`;
  await adminDb.doc(wid.slice(1)).set(waiting);
  await expect(`${who} saves another field beside a waiting email`, 'allow', call(who, 'PATCH', `${wid}${mask('phone')}`, { phone: '555-0110' }));
  await expect(`${who} cannot change the waiting email`, 'deny', call(who, 'PATCH', `${wid}${mask('emailFromSheet')}`, { emailFromSheet: 'other@example.org' }));
  await expect(`${who} cannot re-date the waiting email`, 'deny', call(who, 'PATCH', `${wid}${mask('emailFromSheetAt')}`, { emailFromSheetAt: 6 }));
  await expect(`${who} uses the waiting email`, 'allow', call(who, 'PATCH', `${wid}${mask('email', 'emailFromSheet', 'emailFromSheetAt')}`, { email: 'new@example.org' }));
  await adminDb.doc(wid.slice(1)).set(waiting);
  await expect(`${who} keeps the old email`, 'allow', call(who, 'PATCH', `${wid}${mask('emailFromSheet', 'emailFromSheetAt')}`, {}));
  await expect(`${who} cannot propose an email on a contact`, 'deny', call(who, 'PATCH', `/personnelContacts/p1${mask('emailFromSheet', 'emailFromSheetAt')}`, { emailFromSheet: 'x@example.org', emailFromSheetAt: 1 }));
  await expect(`${who} cannot create a contact with a proposed email`, 'deny', call(who, 'PATCH', `/personnelContacts/new-${who}`, { email: 'a@example.org', emailFromSheet: 'b@example.org' }));
  // Each refusal below comes with a correct record, so only the thing named can refuse it.
  const [made, p1] = payWrites(who, `${who}-1`, null, { ...pay, reference: 'conf 123', note: 'dress' });
  await expect(`${who} records a payment, with its record`, 'allow', commit(who, made));
  for (const [what, bad] of [['a fractional-cent payment', { amountCents: 110.5 }], ['a payment of $0', { amountCents: 0 }], ['a negative payment (a refund)', { amountCents: -11000 }],
    ['an unknown method', { method: 'cash-app' }], ['an account-number key', { accountNumber: '000123456' }], ['a 61-character reference', { reference: 'x'.repeat(61) }],
    ['a payment dated in words', { paidOn: 'January 3' }], ['a payment dated 01/03/2027', { paidOn: '01/03/2027' }],
    ['a payment dated in month 13', { paidOn: '2027-13-03' }], ['a payment over $100,000', { amountCents: 10000001 }],
    ['a payment dated February 30th', { paidOn: '2027-02-30' }], ['a payment dated April 31st', { paidOn: '2027-04-31' }],
    ['a payment dated June 31st', { paidOn: '2027-06-31' }], ['a payment dated September 31st', { paidOn: '2027-09-31' }],
    ['a payment dated November 31st', { paidOn: '2027-11-31' }],
    ['a payment on a Draft contract', { contractId: 'c-draft' }], ['a payment on a Sent contract', { contractId: 'c-sent' }],
    ['a payment on a void contract', { contractId: 'c-void' }], ['a payment on a contract that does not exist', { contractId: 'c-none' }]]) {
    await expect(`${who} cannot record ${what}`, 'deny', commit(who, payWrites(who, `${who}-x${++logN}`, null, { ...pay, ...bad })[0]));
  }
  await expect(`${who} records a payment of exactly $100,000`, 'allow', commit(who, payWrites(who, `${who}-max`, null, { ...pay, amountCents: 10000000 })[0]));
  await expect(`${who} records a payment dated February 29th, 2028`, 'allow', commit(who, payWrites(who, `${who}-leap`, null, { ...pay, paidOn: '2028-02-29' })[0]));
  await expect(`${who} records a payment dated December 31st`, 'allow', commit(who, payWrites(who, `${who}-dec`, null, { ...pay, paidOn: '2027-12-31' })[0]));
  await expect(`${who} records a payment on a countersigned contract`, 'allow', commit(who, payWrites(who, `${who}-cs`, null, { ...pay, contractId: 'c-cs' })[0]));
  // A payment whose contract is voided afterwards: it may not change, and it may still be taken back.
  await adminDb.doc(`contracts/later-${who}`).set(signed);
  const [early, pe] = payWrites(who, `${who}-early`, null, { ...pay, contractId: `later-${who}` });
  await expect(`${who} records a payment on a contract voided later`, 'allow', commit(who, early));
  await adminDb.doc(`contracts/later-${who}`).set({ ...signed, status: 'Void', voidedAt: 3, voidedBy: 'Office' });
  await expect(`${who} cannot change a payment once its contract is void`, 'deny', commit(who, payWrites(who, `${who}-early`, pe, { ...pe, amountCents: 5000 })[0]));
  await expect(`${who} cannot move a payment onto a Sent contract`, 'deny', commit(who, payWrites(who, `${who}-early`, pe, { ...pe, contractId: 'c-sent' })[0]));
  await expect(`${who} takes back a payment on a void contract, with its record`, 'allow', commit(who, payWrites(who, `${who}-early`, pe, null)[0]));
  await expect(`${who} cannot record a payment with no record`, 'deny', commit(who, payWrites(who, `${who}-2`, null, pay, { noLog: true })[0]));
  await expect(`${who} cannot record a payment alone, naming a record`, 'deny', call(who, 'PATCH', `/payments/${who}-2`, { ...pay, logId: 'L-elsewhere' }));
  await expect(`${who} cannot reuse a record that exists`, 'deny', commit(who, payWrites(who, `${who}-2`, null, pay, { logId: p1.logId })[0]));
  for (const [what, bend] of [['a different amount', { after: { ...pay, amountCents: 1 } }], ['the wrong action', { action: 'update' }], ['another payment', { paymentId: 'other' }],
    ['another person\'s address', { byEmail: 'someone@orchestra.test' }], ['another contract', { contractId: 'c9' }], ['an extra key', { ip: '127.0.0.1' }]]) {
    await expect(`${who} cannot file a record with ${what}`, 'deny', commit(who, payWrites(who, `${who}-3`, null, pay, { bend })[0]));
  }
  await expect(`${who} cannot file a record without the server's time`, 'deny', commit(who, payWrites(who, `${who}-3`, null, pay, { skipAt: true })[0]));
  await expect(`${who} reads payments`, 'allow', call(who, 'GET', `/payments/${who}-1`));
  await expect(`${who} reads the payment records`, 'allow', call(who, 'GET', `/paymentLog/${p1.logId}`));
  await expect(`${who} cannot edit a record`, 'deny', call(who, 'PATCH', `/paymentLog/${p1.logId}${mask('byEmail')}`, { byEmail: 'x@orchestra.test' }));
  await expect(`${who} cannot delete a record`, 'deny', call(who, 'DELETE', `/paymentLog/${p1.logId}`));
  await expect(`${who} cannot change a payment with no record`, 'deny', call(who, 'PATCH', `/payments/${who}-1${mask('amountCents')}`, { amountCents: 12000 }));
  const [changed, p1b] = payWrites(who, `${who}-1`, p1, { ...p1, amountCents: 12000 });
  await expect(`${who} cannot file a change whose before is not the stored payment`, 'deny',
    commit(who, payWrites(who, `${who}-1`, { ...p1, amountCents: 1 }, { ...p1, amountCents: 12000 })[0]));
  await expect(`${who} changes a payment, with its record`, 'allow', commit(who, changed));
  await expect(`${who} cannot file a change record when nothing changed`, 'deny', commit(who, [put(`/paymentLog/same-${who}`,
    { paymentId: `${who}-1`, contractId: p1b.contractId, personnelId: p1b.personnelId, action: 'update', before: p1b, after: p1b, byEmail: emailOf(who) }, true)]));
  await expect(`${who} cannot delete a payment with no record`, 'deny', call(who, 'DELETE', `/payments/${who}-1`));
  await expect(`${who} cannot delete it under another record id`, 'deny', commit(who, payWrites(who, `${who}-1`, p1b, null, { logId: `del_${who}-1_${p1.logId}` })[0]));
  await expect(`${who} deletes a payment, with its record`, 'allow', commit(who, payWrites(who, `${who}-1`, p1b, null)[0]));
  await expect(`${who} cannot file a delete record for a payment still there`, 'deny', commit(who, [put(`/paymentLog/del_x_${who}`,
    { paymentId: `${who}-held`, contractId: 'c1', personnelId: 'p1', action: 'delete', before: pay, after: null, byEmail: emailOf(who) }, true)]));
  await expect(`${who} saves a concert's sections and who said yes`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { ...concert, updatedAt: 1, updatedBy: who, updatedByRole: 'director' }));
  await expect(`${who} changes the chairs needed`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { sections: [{ name: 'Violin 1', needed: 10 }] }));
  await expect(`${who} clears who said yes`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { saidYes: [] }));
  await expect(`${who} reads a concert's link`, 'allow', call(who, 'GET', '/concertPersonnel/concert-1'));
  await expect(`${who} cannot link a concert that does not exist`, 'deny', call(who, 'PATCH', '/concertPersonnel/no-such-event', concert));
  await expect(`${who} cannot put a fee on the concert link`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { ...concert, feeCents: 25000 }));
  await expect(`${who} cannot store sections as text`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { sections: 'Violin 1 12/12' }));
  await expect(`${who} cannot store 41 sections`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { sections: Array.from({ length: 41 }, (_, i) => ({ name: `S${i}` })) }));
  await expect(`${who} cannot store said-yes as a flag`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { saidYes: true }));
  await expect(`${who} cannot put a sheet link on the concert record`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { ...concert, sheetId: 'a'.repeat(44) }));
  await expect(`${who} registers a roster tab by its gid`, 'allow', call(who, 'PATCH', '/sheetLinks/concertRoster__concert-1', link));
  await expect(`${who} keeps the server's status line on a save`, 'allow', call(who, 'PATCH', '/sheetLinks/concertRoster__concert-1', { ...link, sync: { at: 1, ok: true, note: 'Up to date.', tab: 'Roster' } }));
  await expect(`${who} reads the registry`, 'allow', call(who, 'GET', '/sheetLinks/concertRoster__concert-1'));
  await expect(`${who} cannot bind a tab by name`, 'deny', call(who, 'PATCH', '/sheetLinks/concertRoster__concert-1', { ...link, sheetId: 'Sheet1' }));
  await expect(`${who} cannot register a kind that is not built`, 'deny', call(who, 'PATCH', '/sheetLinks/calendar__concert-1', { ...link, kind: 'calendar' }));
  await expect(`${who} cannot file a link under another concert's id`, 'deny', call(who, 'PATCH', '/sheetLinks/concertRoster__other', link));
  await expect(`${who} cannot link a concert that does not exist`, 'deny', call(who, 'PATCH', '/sheetLinks/concertRoster__no-such-event', { ...link, concertId: 'no-such-event' }));
  await expect(`${who} cannot add a key to a link`, 'deny', call(who, 'PATCH', '/sheetLinks/concertRoster__concert-1', { ...link, tabName: 'Roster' }));
  await expect(`${who} unlinks (delete)`, 'allow', call(who, 'DELETE', '/sheetLinks/concertRoster__concert-1'));
  // The flat tabs (#aiso-personnel, Musicians and Schedule): one shape per kind.
  const flat = { spreadsheetId: link.spreadsheetId, sheetId: 77 };
  await expect(`${who} registers the Musicians tab`, 'allow', call(who, 'PATCH', '/sheetLinks/musicians__roster', { ...flat, kind: 'musicians' }));
  await expect(`${who} cannot file Musicians under another id`, 'deny', call(who, 'PATCH', '/sheetLinks/musicians__other', { ...flat, kind: 'musicians' }));
  await expect(`${who} cannot give the Musicians tab a concert`, 'deny', call(who, 'PATCH', '/sheetLinks/musicians__roster', { ...flat, kind: 'musicians', concertId: 'concert-1' }));
  await expect(`${who} registers a season's Schedule tab`, 'allow', call(who, 'PATCH', '/sheetLinks/schedule__2026-27', { ...flat, kind: 'schedule', season: '2026-27' }));
  await expect(`${who} cannot file a season under another season's id`, 'deny', call(who, 'PATCH', '/sheetLinks/schedule__2027-28', { ...flat, kind: 'schedule', season: '2026-27' }));
  await expect(`${who} cannot name a season in words`, 'deny', call(who, 'PATCH', '/sheetLinks/schedule__this-year', { ...flat, kind: 'schedule', season: 'this-year' }));
  await expect(`${who} cannot register a Schedule tab with no season`, 'deny', call(who, 'PATCH', '/sheetLinks/schedule__', { ...flat, kind: 'schedule' }));
  await expect(`${who} cannot put a season on a concert's tab`, 'deny', call(who, 'PATCH', '/sheetLinks/concertRoster__concert-1', { ...link, season: '2026-27' }));
  await expect(`${who} unlinks a Schedule tab`, 'allow', call(who, 'DELETE', '/sheetLinks/schedule__2026-27'));
  await expect(`${who} unlinks the Musicians tab`, 'allow', call(who, 'DELETE', '/sheetLinks/musicians__roster'));
  await expect(`${who} gives a player a second seat on a concert`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { doubles: [{ personnelId: 'p1', n: 2, section: 'Flute', seat: 3 }] }));
  await expect(`${who} cannot store extra seats as text`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { doubles: 'p1 Flute 3' }));
  await expect(`${who} cannot store 101 extra seats`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { doubles: Array.from({ length: 101 }, (_, i) => ({ personnelId: `p${i}`, n: 2, section: 'Flute' })) }));
  await expect(`${who} gives a part to a player on one piece`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { partHolders: [{ pieceId: 'mozart', label: 'Clarinet 1', personnelIds: ['p2'] }, { pieceId: 'mozart', label: 'Clarinet 2', personnelIds: [] }] }));
  await expect(`${who} saves part changes beside the other fields`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { ...concert, partHolders: [], updatedAt: 1, updatedBy: who, updatedByRole: 'director' }));
  await expect(`${who} cannot store part changes as text`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { partHolders: 'Clarinet 1 to p2' }));
  await expect(`${who} marks a section's principal on a concert`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { principals: [{ section: 'Flute', personnelId: 'p1' }] }));
  await expect(`${who} cannot store principals as text`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { principals: 'Flute p1' }));
  await expect(`${who} cannot store 41 principals`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { principals: Array.from({ length: 41 }, (_, i) => ({ section: `S${i}`, personnelId: 'p1' })) }));
  await expect(`${who} seats a player for this concert only`, 'allow', call(who, 'PATCH', '/concertPersonnel/concert-1', { chairs: [{ personnelId: 'p1', section: 'Flute', seat: 2 }] }));
  await expect(`${who} cannot store concert chairs as text`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { chairs: 'p1 Flute 2' }));
  await expect(`${who} cannot store 301 concert chairs`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { chairs: Array.from({ length: 301 }, (_, i) => ({ personnelId: `p${i}`, section: 'Flute' })) }));
  // Each chair and principal a write ADDS is checked: a map with only its own
  // keys, short strings, a whole-number seat. One at a time, or copied whole
  // from a concert that already holds them (copiedFrom).
  const chairsN = n => Array.from({ length: n }, (_, i) => ({ personnelId: `p${i}`, section: 'Flute', seat: i + 1 }));
  const principalsN = n => Array.from({ length: n }, (_, i) => ({ section: `S${i}`, personnelId: `p${i}` }));
  const cp1 = '/concertPersonnel/concert-1';
  const reset = data => adminDb.doc('concertPersonnel/concert-1').set(data);
  await reset({ chairs: chairsN(2), principals: principalsN(2) });
  await expect(`${who} seats one more player for this concert`, 'allow', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: chairsN(3) }));
  await expect(`${who} moves a player's concert chair`, 'allow', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: [{ ...chairsN(1)[0], seat: 9 }, ...chairsN(3).slice(1)] }));
  await expect(`${who} puts a player back in their usual chair`, 'allow', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: chairsN(3).slice(1) }));
  await expect(`${who} marks one more principal`, 'allow', call(who, 'PATCH', `${cp1}${mask('principals')}`, { principals: principalsN(3) }));
  await reset({ chairs: chairsN(2), principals: principalsN(2) });
  await expect(`${who} cannot add two concert chairs in one write`, 'deny', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: chairsN(4) }));
  await expect(`${who} cannot add two principals in one write`, 'deny', call(who, 'PATCH', `${cp1}${mask('principals')}`, { principals: principalsN(4) }));
  for (const [what, bad] of [['an extra key', { personnelId: 'p1', section: 'Flute', fee: 100 }], ['no section', { personnelId: 'p1', seat: 2 }],
    ['no player', { section: 'Flute', seat: 2 }], ['a seat in words', { personnelId: 'p1', section: 'Flute', seat: 'second' }], ['a seat of 2.5', { personnelId: 'p1', section: 'Flute', seat: 2.5 }],
    ['a player id of 129 characters', { personnelId: 'p'.repeat(129), section: 'Flute' }], ['a section of 65 characters', { personnelId: 'p1', section: 'F'.repeat(65) }],
    ['a player id that is a number', { personnelId: 7, section: 'Flute' }], ['a chair that is text', 'p1 Flute 2']]) {
    await expect(`${who} cannot add a concert chair with ${what}`, 'deny', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: [...chairsN(2), bad] }));
    await expect(`${who} cannot add a concert chair with ${what}, first in the list`, 'deny', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: [bad, ...chairsN(2)] }));
  }
  await expect(`${who} cannot add a principal with a seat`, 'deny', call(who, 'PATCH', `${cp1}${mask('principals')}`, { principals: [...principalsN(2), { section: 'Oboe', personnelId: 'p1', seat: 1 }] }));
  await expect(`${who} cannot add a principal with no section`, 'deny', call(who, 'PATCH', `${cp1}${mask('principals')}`, { principals: [...principalsN(2), { personnelId: 'p1' }] }));
  // "Copy from last concert": every chair and principal the earlier concert holds, in one write.
  await adminDb.doc('events/concert-0').set({ type: 'Concert', title: 'Earlier concert', date: '2026-11-01', ensembleIds: [] });
  await adminDb.doc('concertPersonnel/concert-0').set({ chairs: chairsN(30), principals: principalsN(20) });
  await adminDb.doc('concertPersonnel/concert-1').delete();
  const copy = { ...concert, chairs: chairsN(30), principals: principalsN(20), partHolders: [], copiedFrom: 'concert-0', updatedAt: 1, updatedBy: who, updatedByRole: 'director' };
  await expect(`${who} cannot copy a chair the earlier concert does not hold`, 'deny', call(who, 'PATCH', cp1, { ...copy, chairs: [...chairsN(30), { personnelId: 'x', section: 'Oboe' }, { personnelId: 'y', section: 'Oboe' }] }));
  await expect(`${who} cannot copy from a concert with no setup`, 'deny', call(who, 'PATCH', cp1, { ...copy, copiedFrom: 'no-such-concert' }));
  await expect(`${who} cannot name the copied concert as a number`, 'deny', call(who, 'PATCH', cp1, { ...copy, chairs: [], principals: [], copiedFrom: 7 }));
  await expect(`${who} cannot name the copied concert in 129 characters`, 'deny', call(who, 'PATCH', cp1, { ...copy, chairs: [], principals: [], copiedFrom: 'c'.repeat(129) }));
  await expect(`${who} copies 30 concert chairs and 20 principals from the last concert in one write`, 'allow', call(who, 'PATCH', cp1, copy));
  // A list stored before these checks is never re-judged by a save that leaves it alone.
  await reset({ chairs: [{ personnelId: 'p1', section: 'Flute', note: 'stored before the check' }], principals: principalsN(2) });
  await expect(`${who} saves who said yes beside a stored chair list it does not change`, 'allow', call(who, 'PATCH', `${cp1}${mask('saidYes')}`, { saidYes: ['p1'] }));
  await expect(`${who} cannot add a bad chair to that list`, 'deny', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: [{ personnelId: 'p1', section: 'Flute', note: 'stored before the check' }, { personnelId: 'p2', section: 'Flute', note: 'x' }] }));
  await expect(`${who} adds a good chair to that list`, 'allow', call(who, 'PATCH', `${cp1}${mask('chairs')}`, { chairs: [{ personnelId: 'p1', section: 'Flute', note: 'stored before the check' }, { personnelId: 'p2', section: 'Flute' }] }));
  // The Parts screen's save: one chair's change in a transaction, beside 30
  // concert chairs and 20 principals it does not touch (the seat checks'
  // budget), on a concert that already holds another chair's change.
  await reset({ chairs: chairsN(30), principals: principalsN(20), copiedFrom: 'concert-0', partHolders: [{ pieceId: 'mozart', label: 'Clarinet 1', personnelIds: ['p2'] }] });
  await expect(`${who} saves one part change in a transaction beside 30 concert chairs and 20 principals`, 'allow',
    partTx(who, cp1, [{ pieceId: 'mozart', label: 'Clarinet 1', personnelIds: ['p2'] }, { pieceId: 'mozart', label: 'Horn 3', personnelIds: ['p4'] }]));
  await expect(`${who} cannot store part changes as text in a transaction`, 'deny', partTx(who, cp1, 'Horn 3 to p4'));
  // The first part change on a concert nobody has set up yet: the record does
  // not exist, the event does, and the transaction creates it.
  await adminDb.doc('concertPersonnel/concert-1').delete();
  await expect(`${who} creates the concert's record with its first part change in a transaction`, 'allow',
    partTx(who, cp1, [{ pieceId: 'mozart', label: 'Horn 3', personnelIds: ['p4'] }]));
  const created = (await adminDb.doc('concertPersonnel/concert-1').get()).data();
  await expect(`${who}'s transaction stored exactly that part change`, 'allow',
    Promise.resolve(created?.partHolders?.length === 1 && created.partHolders[0].label === 'Horn 3' ? 200 : 403));
  await reset(concert);
  await expect(`${who} cannot store 601 part changes`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { partHolders: Array.from({ length: 601 }, (_, i) => ({ pieceId: 'mozart', label: `Part ${i}`, personnelIds: [] })) }));
  await expect(`${who} reads part changes back`, 'allow', call(who, 'GET', '/concertPersonnel/concert-1'));
  // Roll at a service (#aiso-roll): exception-only marks, one per player per service.
  await expect(`${who} marks a player late`, 'allow', call(who, 'PATCH', '/serviceAttendance/concert-1__p1', { personnelId: 'p1', eventId: 'concert-1', status: 'Late', updatedAt: 1, updatedBy: who, updatedByRole: 'director' }));
  await expect(`${who} marks a player excused`, 'allow', call(who, 'PATCH', '/serviceAttendance/concert-1__p2', { personnelId: 'p2', eventId: 'concert-1', status: 'Excused' }));
  await expect(`${who} reads a mark`, 'allow', call(who, 'GET', '/serviceAttendance/concert-1__p1'));
  await expect(`${who} cannot file a mark under another player's id`, 'deny', call(who, 'PATCH', '/serviceAttendance/concert-1__p9', { personnelId: 'p1', eventId: 'concert-1', status: 'Late' }));
  await expect(`${who} cannot write an unknown status`, 'deny', call(who, 'PATCH', '/serviceAttendance/concert-1__p1', { personnelId: 'p1', eventId: 'concert-1', status: 'Tardy' }));
  await expect(`${who} cannot put a fee on a mark`, 'deny', call(who, 'PATCH', '/serviceAttendance/concert-1__p1', { personnelId: 'p1', eventId: 'concert-1', status: 'Absent', feeCents: 0 }));
  await expect(`${who} clears a mark (delete)`, 'allow', call(who, 'DELETE', '/serviceAttendance/concert-1__p2'));
  await expect(`${who} cannot store 301 said-yes ids`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { saidYes: Array.from({ length: 301 }, (_, i) => `p${i}`) }));
  // A player accepts their own contract in the Hub (#contract-accept): the
  // memberContractAccept function writes acceptedBy with the Admin SDK. No
  // staff write may set, change or remove it, and the office's own steps
  // (sign, countersign, void, note) still save on a contract that holds it.
  await expect(`${who} issues a contract`, 'allow', call(who, 'PATCH', `/contracts/${who}-sent`, contract));
  // A fee is owed to the player, never by them.
  await expect(`${who} cannot issue a contract with a base rate below zero`, 'deny', call(who, 'PATCH', `/contracts/${who}-minus`, { ...contract, baseRateCents: -100 }));
  await expect(`${who} cannot lower a contract's base rate below zero`, 'deny', call(who, 'PATCH', `/contracts/${who}-sent${mask('baseRateCents')}`, { baseRateCents: -1 }));
  await expect(`${who} may write a base rate of zero`, 'allow', call(who, 'PATCH', `/contracts/${who}-zero`, { ...contract, baseRateCents: 0 }));
  await expect(`${who} cannot issue a contract carrying acceptedBy`, 'deny', call(who, 'PATCH', `/contracts/${who}-forged`, { ...contract, acceptedBy: 'p1@orchestra.test' }));
  await expect(`${who} cannot add acceptedBy to a Sent contract`, 'deny', call(who, 'PATCH', `/contracts/${who}-sent${mask('acceptedBy')}`, { acceptedBy: 'p1@orchestra.test' }));
  await expect(`${who} cannot mark it accepted while signing it`, 'deny', call(who, 'PATCH', `/contracts/${who}-sent${mask('status', 'signature', 'signedAt', 'acceptedBy')}`, { status: 'Signed', signature: 'Lovelace, Ada', signedAt: 1, acceptedBy: 'p1@orchestra.test' }));
  await expect(`${who} still records a signature the office's way`, 'allow', call(who, 'PATCH', `/contracts/${who}-sent${mask('status', 'signature', 'signedAt', 'recordedBy', 'updatedAt')}`, { status: 'Signed', signature: 'Lovelace, Ada', signedAt: 1, recordedBy: emailOf(who), updatedAt: 2 }));
  await adminDb.doc(`contracts/${who}-hub`).set({ ...contract, status: 'Signed', signature: 'Lovelace, Ada', signedAt: 1, acceptedBy: 'p1@orchestra.test', updatedAt: 1 });
  await expect(`${who} reads a contract the player accepted`, 'allow', call(who, 'GET', `/contracts/${who}-hub`));
  await expect(`${who} cannot change acceptedBy`, 'deny', call(who, 'PATCH', `/contracts/${who}-hub${mask('acceptedBy')}`, { acceptedBy: 'someone@orchestra.test' }));
  await expect(`${who} cannot remove acceptedBy`, 'deny', call(who, 'PATCH', `/contracts/${who}-hub${mask('acceptedBy')}`, {}));
  await expect(`${who} keeps a note on a contract the player accepted`, 'allow', call(who, 'PATCH', `/contracts/${who}-hub${mask('notes', 'updatedAt')}`, { notes: 'Accepted on the phone.', updatedAt: 2 }));
  await expect(`${who} countersigns a contract the player accepted`, 'allow', call(who, 'PATCH', `/contracts/${who}-hub${mask('status', 'countersignedBy', 'countersignedAt', 'updatedAt', 'updatedBy', 'updatedByRole')}`,
    { status: 'Countersigned', countersignedBy: 'Office', countersignedAt: 3, updatedAt: 3, updatedBy: 'Office', updatedByRole: 'director' }));
  await expect(`${who} voids a contract the player accepted`, 'allow', call(who, 'PATCH', `/contracts/${who}-hub${mask('status', 'voidedAt', 'voidedBy', 'updatedAt')}`, { status: 'Void', voidedAt: 4, voidedBy: who, updatedAt: 4 }));
  // A contract's steps (#contract-steps). Each refusal is one step away from an allowed one.
  const c = id => `/contracts/${who}-${id}`;
  await expect(`${who} drafts a contract`, 'allow', call(who, 'PATCH', c('step'), { ...contract, status: 'Draft', createdBy: who }));
  for (const status of ['Signed', 'Countersigned', 'Void']) {
    await expect(`${who} cannot create a contract already ${status}`, 'deny', call(who, 'PATCH', c(`born-${status}`), { ...contract, status }));
  }
  await expect(`${who} cannot draft a contract carrying a signature`, 'deny', call(who, 'PATCH', c('born-sig'), { ...contract, status: 'Draft', signature: 'Lovelace, Ada', signedAt: 1 }));
  await expect(`${who} cannot draft a contract carrying a countersignature`, 'deny', call(who, 'PATCH', c('born-cs'), { ...contract, status: 'Draft', countersignedBy: 'Office', countersignedAt: 1 }));
  await expect(`${who} cannot draft a contract already stamped sent`, 'deny', call(who, 'PATCH', c('born-sent'), { ...contract, status: 'Draft', sentAt: 1, sentBy: who }));
  await expect(`${who} cannot issue a Sent contract carrying its sent stamp`, 'deny', call(who, 'PATCH', c('born-sent2'), { ...contract, sentAt: 1, sentBy: who }));
  await expect(`${who} cannot draft a contract already stamped void`, 'deny', call(who, 'PATCH', c('born-void'), { ...contract, status: 'Draft', voidedAt: 1, voidedBy: who }));
  await expect(`${who} cannot stamp a draft sent without sending it`, 'deny', call(who, 'PATCH', `${c('step')}${mask('sentAt', 'sentBy')}`, { sentAt: 1, sentBy: who }));
  await expect(`${who} cannot stamp a draft void without voiding it`, 'deny', call(who, 'PATCH', `${c('step')}${mask('voidedAt', 'voidedBy')}`, { voidedAt: 1, voidedBy: who }));
  await expect(`${who} cannot mark it sent without saying when`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'sentBy')}`, { status: 'Sent', sentBy: who }));
  await expect(`${who} cannot mark it sent without saying by whom`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'sentAt')}`, { status: 'Sent', sentAt: 2 }));
  await expect(`${who} cannot mark it sent at a time written in words`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'sentAt', 'sentBy')}`, { status: 'Sent', sentAt: 'today', sentBy: who }));
  await expect(`${who} cannot mark it sent by a name that is not text`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'sentAt', 'sentBy')}`, { status: 'Sent', sentAt: 2, sentBy: 7 }));
  await expect(`${who} cannot mark it sent by a 255-character name`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'sentAt', 'sentBy')}`, { status: 'Sent', sentAt: 2, sentBy: 'x'.repeat(255) }));
  await expect(`${who} cannot put a signature on a draft without signing it`, 'deny', call(who, 'PATCH', `${c('step')}${mask('signature', 'signedAt')}`, { signature: 'Lovelace, Ada', signedAt: 1 }));
  await expect(`${who} marks it sent, with when and by whom`, 'allow', call(who, 'PATCH', `${c('step')}${mask('status', 'sentAt', 'sentBy')}`, { status: 'Sent', sentAt: 2, sentBy: who }));
  await expect(`${who} cannot re-date the sending of a sent contract`, 'deny', call(who, 'PATCH', `${c('step')}${mask('sentAt')}`, { sentAt: 9 }));
  await expect(`${who} fixes a sent contract's terms without touching its stamp`, 'allow', call(who, 'PATCH', `${c('step')}${mask('termsText')}`, { termsText: 'Sample terms, fixed.' }));
  await expect(`${who} cannot take a sent contract back to Draft`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status')}`, { status: 'Draft' }));
  await expect(`${who} cannot delete a sent contract`, 'deny', call(who, 'DELETE', c('step')));
  await expect(`${who} cannot countersign a contract nobody signed`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'countersignedBy', 'countersignedAt')}`, { status: 'Countersigned', countersignedBy: 'Office', countersignedAt: 3 }));
  await expect(`${who} cannot move a sent contract straight to Countersigned`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status')}`, { status: 'Countersigned' }));
  await expect(`${who} cannot mark it signed with no signature`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'signedAt', 'recordedBy')}`, { status: 'Signed', signedAt: 3, recordedBy: emailOf(who) }));
  await expect(`${who} cannot mark it signed with an empty signature`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'signature', 'signedAt', 'recordedBy')}`, { status: 'Signed', signature: '', signedAt: 3, recordedBy: emailOf(who) }));
  await expect(`${who} cannot record a signature without saying who recorded it`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'signature', 'signedAt')}`, { status: 'Signed', signature: 'Lovelace, Ada', signedAt: 3 }));
  await expect(`${who} cannot record a signature in someone else's name`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'signature', 'signedAt', 'recordedBy')}`, { status: 'Signed', signature: 'Lovelace, Ada', signedAt: 3, recordedBy: 'someone@orchestra.test' }));
  await expect(`${who} records a signature under their own address`, 'allow', call(who, 'PATCH', `${c('step')}${mask('status', 'signature', 'signedAt', 'recordedBy')}`, { status: 'Signed', signature: 'Lovelace, Ada', signedAt: 3, recordedBy: emailOf(who) }));
  await expect(`${who} cannot change who recorded it`, 'deny', call(who, 'PATCH', `${c('step')}${mask('recordedBy')}`, { recordedBy: 'someone@orchestra.test' }));
  await expect(`${who} cannot re-date the sending of a signed contract`, 'deny', call(who, 'PATCH', `${c('step')}${mask('sentAt')}`, { sentAt: 9 }));
  await expect(`${who} cannot put a countersignature on it without the step`, 'deny', call(who, 'PATCH', `${c('step')}${mask('countersignedBy', 'countersignedAt')}`, { countersignedBy: 'Office', countersignedAt: 4 }));
  await expect(`${who} cannot countersign with no name`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'countersignedAt')}`, { status: 'Countersigned', countersignedAt: 4 }));
  await expect(`${who} cannot stamp a void while countersigning`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'countersignedBy', 'countersignedAt', 'voidedAt', 'voidedBy')}`, { status: 'Countersigned', countersignedBy: 'Office', countersignedAt: 4, voidedAt: 4, voidedBy: who }));
  await expect(`${who} countersigns it`, 'allow', call(who, 'PATCH', `${c('step')}${mask('status', 'countersignedBy', 'countersignedAt')}`, { status: 'Countersigned', countersignedBy: 'Office', countersignedAt: 4 }));
  await expect(`${who} cannot take a countersigned contract back to Signed`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status')}`, { status: 'Signed' }));
  await expect(`${who} cannot rewrite the countersignature`, 'deny', call(who, 'PATCH', `${c('step')}${mask('countersignedBy', 'countersignedAt')}`, { countersignedBy: 'Someone else', countersignedAt: 5 }));
  await expect(`${who} cannot remove the countersignature`, 'deny', call(who, 'PATCH', `${c('step')}${mask('countersignedBy')}`, {}));
  await expect(`${who} keeps a note on a countersigned contract`, 'allow', call(who, 'PATCH', `${c('step')}${mask('notes')}`, { notes: 'Filed.' }));
  await expect(`${who} cannot void it without saying when`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'voidedBy')}`, { status: 'Void', voidedBy: who }));
  await expect(`${who} cannot void it without saying by whom`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'voidedAt')}`, { status: 'Void', voidedAt: 6 }));
  await expect(`${who} cannot void it at a time written in words`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'voidedAt', 'voidedBy')}`, { status: 'Void', voidedAt: 'now', voidedBy: who }));
  await expect(`${who} cannot void it by a name that is not text`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'voidedAt', 'voidedBy')}`, { status: 'Void', voidedAt: 6, voidedBy: 7 }));
  await expect(`${who} cannot void it by a 255-character name`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status', 'voidedAt', 'voidedBy')}`, { status: 'Void', voidedAt: 6, voidedBy: 'x'.repeat(255) }));
  await expect(`${who} voids a countersigned contract, with when and by whom`, 'allow', call(who, 'PATCH', `${c('step')}${mask('status', 'voidedAt', 'voidedBy')}`, { status: 'Void', voidedAt: 6, voidedBy: who }));
  await expect(`${who} cannot re-date the void`, 'deny', call(who, 'PATCH', `${c('step')}${mask('voidedAt')}`, { voidedAt: 7 }));
  await expect(`${who} cannot revive a void contract`, 'deny', call(who, 'PATCH', `${c('step')}${mask('status')}`, { status: 'Sent' }));
  await expect(`${who} keeps a note on a void contract`, 'allow', call(who, 'PATCH', `${c('step')}${mask('notes', 'updatedAt', 'updatedBy')}`, { notes: 'Voided by mistake? No.', updatedAt: 8, updatedBy: who }));
  await expect(`${who} drafts another and voids it from Draft`, 'allow', call(who, 'PATCH', c('void-draft'), { ...contract, status: 'Draft' }));
  await expect(`${who} voids a draft, by a 254-character name`, 'allow', call(who, 'PATCH', `${c('void-draft')}${mask('status', 'voidedAt', 'voidedBy')}`, { status: 'Void', voidedAt: 1, voidedBy: 'x'.repeat(254) }));
  await expect(`${who} drafts one more and deletes it`, 'allow', call(who, 'PATCH', c('gone'), { ...contract, status: 'Draft' }));
  await expect(`${who} deletes a draft`, 'allow', call(who, 'DELETE', c('gone')));
  await expect(`${who} signs one straight from Sent and voids it from Signed`, 'allow', call(who, 'PATCH', c('signed-void'), contract));
  await expect(`${who} records its signature`, 'allow', call(who, 'PATCH', `${c('signed-void')}${mask('status', 'signature', 'signedAt', 'recordedBy')}`, { status: 'Signed', signature: 'Lovelace, Ada', signedAt: 3, recordedBy: emailOf(who) }));
  await expect(`${who} cannot unsign it (Signed to Sent)`, 'deny', call(who, 'PATCH', `${c('signed-void')}${mask('status')}`, { status: 'Sent' }));
  await expect(`${who} cannot change its rate once signed`, 'deny', call(who, 'PATCH', `${c('signed-void')}${mask('baseRateCents')}`, { baseRateCents: 1 }));
  await expect(`${who} voids a signed contract`, 'allow', call(who, 'PATCH', `${c('signed-void')}${mask('status', 'voidedAt', 'voidedBy')}`, { status: 'Void', voidedAt: 4, voidedBy: who }));
  // A Sent contract holding it (only the server could put it there): an edit that leaves it equal saves; one that drops it does not.
  await adminDb.doc(`contracts/${who}-held`).set({ ...contract, acceptedBy: 'p1@orchestra.test' });
  await expect(`${who} fixes a typo and leaves acceptedBy as it is`, 'allow', call(who, 'PATCH', `/contracts/${who}-held${mask('termsText')}`, { termsText: 'Sample terms, fixed.' }));
  await expect(`${who} saves the whole contract with acceptedBy unchanged`, 'allow', call(who, 'PATCH', `/contracts/${who}-held`, { ...contract, acceptedBy: 'p1@orchestra.test' }));
  await expect(`${who} cannot save the whole contract without it`, 'deny', call(who, 'PATCH', `/contracts/${who}-held`, contract));
  // A write no person made (the automatic doubling write) is stamped mailQuietAt with its own updatedAt: it emails nobody.
  await expect(`${who} makes a quiet write on a Sent contract`, 'allow', call(who, 'PATCH', `/contracts/${who}-held${mask('updatedAt', 'mailQuietAt')}`, { updatedAt: 5, mailQuietAt: 5 }));
  await expect(`${who} cannot stamp mailQuietAt with anything but a number`, 'deny', call(who, 'PATCH', `/contracts/${who}-held${mask('mailQuietAt')}`, { mailQuietAt: 'later' }));
  await adminDb.doc(`contracts/${who}-quiet`).set({ ...contract, status: 'Signed', signature: 'Lovelace, Ada', signedAt: 1, mailQuietAt: 1, updatedAt: 1 });
  await expect(`${who} cannot make a void of a signed contract quiet`, 'deny', call(who, 'PATCH', `/contracts/${who}-quiet${mask('status', 'updatedAt', 'mailQuietAt')}`, { status: 'Void', updatedAt: 6, mailQuietAt: 6 }));
  await expect(`${who} cannot make a void of a signed contract quiet, void stamp and all`, 'deny', call(who, 'PATCH', `/contracts/${who}-quiet${mask('status', 'voidedAt', 'voidedBy', 'updatedAt', 'mailQuietAt')}`, { status: 'Void', voidedAt: 6, voidedBy: 'Ada Admin', updatedAt: 6, mailQuietAt: 6 }));
  await expect(`${who} cannot void a signed contract a sheet pass last wrote without the void stamp`, 'deny', call(who, 'PATCH', `/contracts/${who}-quiet${mask('status', 'updatedAt')}`, { status: 'Void', updatedAt: 6 }));
  await expect(`${who} voids a signed contract a sheet pass last wrote`, 'allow', call(who, 'PATCH', `/contracts/${who}-quiet${mask('status', 'voidedAt', 'voidedBy', 'updatedAt')}`, { status: 'Void', voidedAt: 6, voidedBy: 'Ada Admin', updatedAt: 6 }));
  await adminDb.doc(`contracts/${who}-quiet-sent`).set({ ...contract, status: 'Sent', updatedAt: 1 });
  await expect(`${who} voids a Sent contract quietly, void stamp and all`, 'allow', call(who, 'PATCH', `/contracts/${who}-quiet-sent${mask('status', 'voidedAt', 'voidedBy', 'updatedAt', 'mailQuietAt')}`, { status: 'Void', voidedAt: 6, voidedBy: 'Ada Admin', updatedAt: 6, mailQuietAt: 6 }));
  await expect(`${who} keeps a note on it once void`, 'allow', call(who, 'PATCH', `/contracts/${who}-quiet${mask('notes', 'updatedAt')}`, { notes: 'Voided in the Hub.', updatedAt: 7 }));
}
await adminDb.doc('contracts/hub').set({ ...contract, status: 'Signed', signature: 'Lovelace, Ada', signedAt: 1, acceptedBy: 'p1@orchestra.test' });
for (const who of ['teacher', 'unlisted', 'nobody']) {
  await expect(`${who} cannot read a contract`, 'deny', call(who, 'GET', '/contracts/hub'));
  await expect(`${who} cannot issue one marked accepted`, 'deny', call(who, 'PATCH', `/contracts/${who}-forged`, { ...contract, acceptedBy: 'p1@orchestra.test' }));
  await expect(`${who} cannot change who accepted`, 'deny', call(who, 'PATCH', `/contracts/hub${mask('acceptedBy')}`, { acceptedBy: `${who}@orchestra.test` }));
}
await expect('director deletes a concert link', 'allow', call('director', 'DELETE', '/concertPersonnel/concert-1'));
await adminDb.doc('concertPersonnel/concert-1').set(concert);
await adminDb.doc('sheetLinks/concertRoster__concert-1').set(link);
for (const who of ['teacher', 'unlisted', 'nobody']) {
  await expect(`${who} cannot read a payment`, 'deny', call(who, 'GET', '/payments/owner-1'));
  await expect(`${who} cannot make a roster row concertmaster`, 'deny', call(who, 'PATCH', `/personnel/cm-owner${mask('concertmaster')}`, { concertmaster: true }));
  await expect(`${who} cannot record a payment`, 'deny', call(who, 'PATCH', `/payments/${who}-1`, pay));
  await expect(`${who} cannot record one with its record`, 'deny', commit(who, payWrites(who, `${who}-1`, null, pay)[0]));
  await expect(`${who} cannot read the payment records`, 'deny', call(who, 'GET', '/paymentLog/L1'));
  await expect(`${who} cannot read a contact`, 'deny', call(who, 'GET', '/personnelContacts/p1'));
  await expect(`${who} cannot save a pay method`, 'deny', call(who, 'PATCH', '/personnelContacts/p9', contact));
  await expect(`${who} cannot read a concert's link`, 'deny', call(who, 'GET', '/concertPersonnel/concert-1'));
  await expect(`${who} cannot read the sheet registry`, 'deny', call(who, 'GET', '/sheetLinks/concertRoster__concert-1'));
  await expect(`${who} cannot register a tab`, 'deny', call(who, 'PATCH', '/sheetLinks/concertRoster__concert-1', link));
  await expect(`${who} cannot register the Musicians tab`, 'deny', call(who, 'PATCH', '/sheetLinks/musicians__roster', { spreadsheetId: link.spreadsheetId, sheetId: 77, kind: 'musicians' }));
  await expect(`${who} cannot register a Schedule tab`, 'deny', call(who, 'PATCH', '/sheetLinks/schedule__2026-27', { spreadsheetId: link.spreadsheetId, sheetId: 77, kind: 'schedule', season: '2026-27' }));
  await expect(`${who} cannot give a player a second seat`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { doubles: [{ personnelId: 'p9', n: 2, section: 'Flute' }] }));
  await expect(`${who} cannot mark a principal`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { principals: [{ section: 'Flute', personnelId: 'p9' }] }));
  await expect(`${who} cannot seat a player for a concert`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { chairs: [{ personnelId: 'p9', section: 'Flute', seat: 1 }] }));
  await expect(`${who} cannot give anyone a part`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { partHolders: [{ pieceId: 'mozart', label: 'Clarinet 1', personnelIds: ['p9'] }] }));
  await expect(`${who} cannot save a part change in a transaction`, 'deny', partTx(who, '/concertPersonnel/concert-1', [{ pieceId: 'mozart', label: 'Clarinet 1', personnelIds: ['p9'] }]));
  await expect(`${who} cannot change who said yes`, 'deny', call(who, 'PATCH', '/concertPersonnel/concert-1', { saidYes: ['p9'] }));
  await expect(`${who} cannot read a roll mark`, 'deny', call(who, 'GET', '/serviceAttendance/concert-1__p1'));
  await expect(`${who} cannot mark a player`, 'deny', call(who, 'PATCH', '/serviceAttendance/concert-1__p9', { personnelId: 'p9', eventId: 'concert-1', status: 'Absent' }));
  await expect(`${who} cannot clear a mark`, 'deny', call(who, 'DELETE', '/serviceAttendance/concert-1__p1'));
  await expect(`${who} cannot delete a concert link`, 'deny', call(who, 'DELETE', '/concertPersonnel/concert-1'));
}

for (const a of apps) await deleteApp(a);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
