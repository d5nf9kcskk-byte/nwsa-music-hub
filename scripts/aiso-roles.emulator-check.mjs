/**
 * AISO's scoped staff roles (#aiso-roles, W3r; #executive-view), asked on the emulators.
 * Runs against the GENERATED firestore.aiso.rules / storage.aiso.rules:
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore,storage \
 *     --project demo-aiso-roles "node scripts/aiso-roles.emulator-check.mjs"
 *
 * Personnel: the paid roster, contacts, contracts (and their steps), pay and roll; never the
 * repertoire or the parts. Librarian: repertoire, a concert's piece links,
 * the posted parts, and who plays each part on a concert (#office-assign:
 * concertPersonnel's partHolders and nothing else of it); never pay or contact details. Neither may raise its own
 * role. The Executive Director reads what the Personnel and Repertoire screens
 * show and writes nothing: every collection and Storage path in the two rules
 * files is swept, so a new one is asked about the day it is added. An Admin (stored 'director') keeps everything, and a player still
 * cannot open a part straight from Storage (memberPart is their only door).
 * A player's phone for alerts (#player-push, AISO only): only the signed-in
 * player, for their own roster row, at the token's hash, exactly its four
 * keys; never read, never updated, deleted by id.
 * All people here are fictional.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider, signInWithEmailAndPassword } from 'firebase/auth';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-aiso-roles';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const ST_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
Object.assign(process.env, { FIRESTORE_EMULATOR_HOST: FS_HOST, FIREBASE_AUTH_EMULATOR_HOST: AUTH_HOST, FIREBASE_STORAGE_EMULATOR_HOST: ST_HOST });
const BUCKET = `${PROJECT}.appspot.com`;
const admin = initializeAdminApp({ projectId: PROJECT, storageBucket: BUCKET });
const adminDb = getAdminFirestore(admin);

const apps = [];
const token = {};
const client = who => {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT }, who);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  return auth;
};
const STAFF = { admin: ['director'], personnel: ['personnel'], librarian: ['librarian'], executive: ['executive'], mixed: ['executive', 'personnel'],
  doubled: ['executive', 'executive'], unknown: ['executive', 'something'], oldfield: 'executive' };
for (const [who, roles] of Object.entries(STAFF)) {
  const email = `${who}@orchestra.test`;
  const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email, email_verified: true }));
  const { user } = await signInWithCredential(client(who), cred);
  token[who] = await user.getIdToken();
  // Bound, as after the Google confirm (Storage always asks for it).
  await adminDb.doc(`directors/${email}`).set({ ...(Array.isArray(roles) ? { roles } : { role: roles }), name: who, boundUid: user.uid, googleSub: `google-${who}` });
}
const player = await getAdminAuth(admin).createUser({ email: 'player@orchestra.test', password: 'pw-123456', emailVerified: true });
await adminDb.doc('directors/player@orchestra.test').set({ roles: ['member'], personnelId: 'p1', boundUid: player.uid, passwordSet: true });
token.player = await (await signInWithEmailAndPassword(client('player'), 'player@orchestra.test', 'pw-123456')).user.getIdToken();
// Invited, never finished setting a password: not an honoured sign-in.
const loose = await getAdminAuth(admin).createUser({ email: 'loose@orchestra.test', password: 'pw-123456', emailVerified: true });
await adminDb.doc('directors/loose@orchestra.test').set({ roles: ['member'], personnelId: 'p2', boundUid: loose.uid, passwordSet: false });
token.loose = await (await signInWithEmailAndPassword(client('loose'), 'loose@orchestra.test', 'pw-123456')).user.getIdToken();

await adminDb.doc('personnel/p1').set({ name: 'Sam Example', status: 'Contracted' });
await adminDb.doc('personnel/p2').set({ name: 'Lee Example', status: 'Contracted' });
await adminDb.doc('personnelContacts/p1').set({ email: 'sam@example.test', payMethod: 'zelle', payHandle: '555-010-0100' });
await adminDb.doc('payments/pay1').set({ contractId: 'c1', personnelId: 'p1', amountCents: 10000, paidOn: '2027-01-03', method: 'zelle' });
await adminDb.doc('contracts/c1').set({ personnelId: 'p1', personnelName: 'Sam Example', category: 'chair', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Draft' });
await adminDb.doc('contracts/c3').set({ personnelId: 'p1', personnelName: 'Sam Example', category: 'chair', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed', signature: 'Sam Example', signedAt: 1 });
await adminDb.doc('contracts/c2').set({ personnelId: 'p2', personnelName: 'Lee Example', category: 'chair', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Draft' });
await adminDb.doc('events/e1').set({ title: 'New Year Concert', type: 'Concert', date: '2027-01-03', pieceIds: [] });
await adminDb.doc('repertoire/r1').set({ title: 'Demo Overture' });
await adminDb.doc('events/e3').set({ title: 'Spring Concert', type: 'Concert', date: '2027-04-03', pieceIds: [] });
await adminDb.doc('concertPersonnel/e1').set({ sections: [{ name: 'Flute', needed: 2 }], saidYes: ['p1'], principals: [], chairs: [], partHolders: [] });
await getAdminStorage(admin).bucket(BUCKET).file('members/parts/r1/Flute 1.pdf').save('%PDF-1.4');

// Firestore REST, as each person. Values: strings, ints, string lists.
const enc = v => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : Number.isInteger(v) ? { integerValue: String(v) }
  : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }
  : { stringValue: String(v) };
const hdr = who => ({ 'Content-Type': 'application/json', ...(token[who] ? { Authorization: `Bearer ${token[who]}` } : {}) });
const base = `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
const get = (who, path) => fetch(`${base}/${path}`, { headers: hdr(who) }).then(r => r.status);
const list = (who, c) => fetch(`${base}:runQuery`, {
  method: 'POST', headers: hdr(who), body: JSON.stringify({ structuredQuery: { from: [{ collectionId: c }] } }),
}).then(r => r.status);
// PATCH with an update mask: creates or merges exactly these fields.
const set = (who, path, data) => {
  const mask = Object.keys(data).map(k => `updateMask.fieldPaths=${k}`).join('&');
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)]));
  return fetch(`${base}/${path}?${mask}`, { method: 'PATCH', headers: hdr(who), body: JSON.stringify({ fields }) }).then(r => r.status);
};
const del = (who, path) => fetch(`${base}/${path}`, { method: 'DELETE', headers: hdr(who) }).then(r => r.status);
// A payment and its record in one batch, as the app writes them (#payment-log).
const docName = path => `projects/${PROJECT}/databases/(default)/documents/${path}`;
const fieldsOf = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const payWithRecord = (who, id, payment) => fetch(`${base}:commit`, {
  method: 'POST', headers: hdr(who), body: JSON.stringify({ writes: [
    { update: { name: docName(`payments/${id}`), fields: fieldsOf({ ...payment, logId: `L-${id}` }) } },
    { update: { name: docName(`paymentLog/L-${id}`), fields: fieldsOf({ paymentId: id, contractId: payment.contractId, personnelId: payment.personnelId,
      action: 'create', before: null, after: { ...payment, logId: `L-${id}` }, byEmail: `${who}@orchestra.test` }) },
    updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] },
  ] }),
}).then(r => r.status);
const stUrl = p => `http://${ST_HOST}/v0/b/${BUCKET}/o`;
const stGet = (who, p) => fetch(`${stUrl()}/${encodeURIComponent(p)}?alt=media`, { headers: hdr(who) }).then(r => r.status);
const stPut = (who, p) => fetch(`${stUrl()}?name=${encodeURIComponent(p)}`, {
  method: 'POST', headers: { ...hdr(who), 'Content-Type': 'application/pdf' }, body: '%PDF-1.4 x',
}).then(r => r.status);

const stDel = (who, p) => fetch(`${stUrl()}/${encodeURIComponent(p)}`, { method: 'DELETE', headers: hdr(who) }).then(r => r.status);

let failed = 0;
const expect = async (label, want, got) => {
  const status = await got;
  const ok = want === 'allow' ? status === 200 : status === 403 || status === 401;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} (wanted ${want}, got ${status})`);
};
const now = Date.now();

// ── Librarian: no pay, no contacts, no roster ──
await expect('librarian reads a contact doc (payMethod, payHandle)', 'deny', get('librarian', 'personnelContacts/p1'));
await expect('librarian lists contacts', 'deny', list('librarian', 'personnelContacts'));
await expect('librarian reads a payment', 'deny', get('librarian', 'payments/pay1'));
await expect('librarian lists payments', 'deny', list('librarian', 'payments'));
await expect('librarian reads a contract', 'deny', get('librarian', 'contracts/c1'));
await expect('librarian reads the roster', 'deny', get('librarian', 'personnel/p1'));
await expect('librarian writes payHandle', 'deny', set('librarian', 'personnelContacts/p1', { payHandle: 'x' }));
// ── Librarian: the music ──
await expect('librarian edits a piece', 'allow', set('librarian', 'repertoire/r1', { title: 'Demo Overture, rev.' }));
await expect('librarian adds a piece', 'allow', set('librarian', 'repertoire/r2', { title: 'Demo March' }));
await expect('librarian links a piece to a concert', 'allow', set('librarian', 'events/e1', { pieceIds: ['r1'], updatedAt: now, updatedBy: 'librarian' }));
await expect('librarian changes a concert title', 'deny', set('librarian', 'events/e1', { title: 'Renamed' }));
await expect('librarian creates an event', 'deny', set('librarian', 'events/e2', { title: 'x' }));
await expect('librarian opens a posted part', 'allow', stGet('librarian', 'members/parts/r1/Flute 1.pdf'));
await expect('librarian uploads a part (the ingest is the only writer)', 'deny', stPut('librarian', 'members/parts/r1/New.pdf'));

// ── Librarian: who plays a part (#office-assign), and nothing else of a concert's setup ──
const holder = ids => [{ pieceId: 'r1', label: 'Flute 2', personnelIds: ids }];
const stamps = { updatedAt: now, updatedBy: 'librarian', updatedByRole: 'librarian' };
await expect('librarian reads a concert\'s setup', 'allow', get('librarian', 'concertPersonnel/e1'));
await expect('librarian changes who plays a part', 'allow', set('librarian', 'concertPersonnel/e1', { partHolders: holder(['p1']), ...stamps }));
await expect('librarian makes a concert\'s first part change', 'allow', set('librarian', 'concertPersonnel/e3', { partHolders: holder(['p2']), ...stamps }));
await expect('librarian makes a part change on a concert that does not exist', 'deny', set('librarian', 'concertPersonnel/nope', { partHolders: holder(['p1']), ...stamps }));
await expect('librarian changes the sections', 'deny', set('librarian', 'concertPersonnel/e1', { sections: [] }));
await expect('librarian changes the principals', 'deny', set('librarian', 'concertPersonnel/e1', { principals: [{ section: 'Flute', personnelId: 'p1' }] }));
await expect('librarian changes the concert chairs', 'deny', set('librarian', 'concertPersonnel/e1', { chairs: [{ personnelId: 'p1', section: 'Flute' }] }));
await expect('librarian changes who said yes', 'deny', set('librarian', 'concertPersonnel/e1', { saidYes: [] }));
await expect('librarian changes a part and the sections together', 'deny', set('librarian', 'concertPersonnel/e1', { partHolders: holder([]), sections: [] }));
await expect('librarian starts a concert\'s setup with who said yes', 'deny', set('librarian', 'concertPersonnel/e3', { saidYes: ['p1'] }));
await expect('librarian writes partHolders that is not a list', 'deny', set('librarian', 'concertPersonnel/e1', { partHolders: 'p1' }));
await expect('librarian deletes a concert\'s setup', 'deny', del('librarian', 'concertPersonnel/e1'));
await expect('librarian lists the concerts\' setups', 'allow', list('librarian', 'concertPersonnel'));
await expect('personnel changes who plays a part', 'allow', set('personnel', 'concertPersonnel/e1', { partHolders: holder(['p2']), updatedAt: now, updatedBy: 'personnel', updatedByRole: 'personnel' }));
await expect('player reads a concert\'s setup', 'deny', get('player', 'concertPersonnel/e1'));
await expect('player changes who plays a part', 'deny', set('player', 'concertPersonnel/e1', { partHolders: holder(['p1']) }));
await expect('nobody signed in changes who plays a part', 'deny', set('nobody', 'concertPersonnel/e1', { partHolders: holder(['p1']) }));

// ── Personnel: roster, contacts, contracts, pay, roll ──
await expect('personnel reads a contact doc', 'allow', get('personnel', 'personnelContacts/p1'));
await expect('personnel edits payHandle', 'allow', set('personnel', 'personnelContacts/p1', { payMethod: 'venmo', payHandle: '@sam-example' }));
await expect('personnel lists payments', 'allow', list('personnel', 'payments'));
await expect('personnel cannot record a payment on a draft', 'deny', payWithRecord('personnel', 'pay4', { contractId: 'c2', personnelId: 'p2', amountCents: 5000, paidOn: '2027-01-04', method: 'check' }));
await expect('personnel records a payment, with its record', 'allow', payWithRecord('personnel', 'pay2', { contractId: 'c3', personnelId: 'p1', amountCents: 5000, paidOn: '2027-01-04', method: 'check' }));
await expect('personnel reads the payment records', 'allow', get('personnel', 'paymentLog/L-pay2'));
await expect('librarian reads the payment records', 'deny', get('librarian', 'paymentLog/L-pay2'));
await expect('librarian records a payment, with its record', 'deny', payWithRecord('librarian', 'pay3', { contractId: 'c3', personnelId: 'p1', amountCents: 5000, paidOn: '2027-01-04', method: 'check' }));
await expect('player reads the payment records', 'deny', get('player', 'paymentLog/L-pay2'));
await expect('personnel edits the roster', 'allow', set('personnel', 'personnel/p1', { name: 'Sam Example', status: 'Contracted', seat: '2' }));
await expect('personnel reads a contract', 'allow', get('personnel', 'contracts/c1'));
await expect('personnel takes roll', 'allow', set('personnel', 'serviceAttendance/e1__p1', { personnelId: 'p1', eventId: 'e1', status: 'Late' }));
// A contract's steps (#contract-steps), as the personnel manager takes them.
await expect('personnel marks a draft sent', 'allow', set('personnel', 'contracts/c1', { status: 'Sent', sentAt: now, sentBy: 'personnel' }));
await expect('personnel cannot take it back to Draft', 'deny', set('personnel', 'contracts/c1', { status: 'Draft' }));
await expect('personnel cannot record a signature as someone else', 'deny', set('personnel', 'contracts/c1', { status: 'Signed', signature: 'Sam Example', signedAt: now, recordedBy: 'admin@orchestra.test' }));
await expect('personnel records a signature under their own address', 'allow', set('personnel', 'contracts/c1', { status: 'Signed', signature: 'Sam Example', signedAt: now, recordedBy: 'personnel@orchestra.test' }));
await expect('personnel countersigns', 'allow', set('personnel', 'contracts/c1', { status: 'Countersigned', countersignedBy: 'personnel', countersignedAt: now }));
await expect('personnel cannot take it back to Signed', 'deny', set('personnel', 'contracts/c1', { status: 'Signed' }));
await expect('personnel voids it', 'allow', set('personnel', 'contracts/c1', { status: 'Void', voidedAt: now, voidedBy: 'personnel' }));
await expect('librarian cannot mark a contract sent', 'deny', set('librarian', 'contracts/c2', { status: 'Sent' }));
// ── Personnel: not the music ──
await expect('personnel edits a piece', 'deny', set('personnel', 'repertoire/r1', { title: 'x' }));
await expect('personnel adds a piece', 'deny', set('personnel', 'repertoire/r3', { title: 'x' }));
await expect('personnel deletes a piece', 'deny', del('personnel', 'repertoire/r1'));
await expect('personnel links a piece to a concert', 'deny', set('personnel', 'events/e1', { pieceIds: [], updatedAt: now, updatedBy: 'p' }));
await expect('personnel opens a posted part', 'deny', stGet('personnel', 'members/parts/r1/Flute 1.pdf'));
await expect('personnel uploads a part', 'deny', stPut('personnel', 'members/parts/r1/New.pdf'));

// ── Neither raises its own role ──
for (const who of ['personnel', 'librarian']) {
  const me = `directors/${who}@orchestra.test`;
  await expect(`${who} changes their own name (the allowed self-edit)`, 'allow', set(who, me, { name: `${who} 2` }));
  await expect(`${who} gives themself a name of 121 letters`, 'deny', set(who, me, { name: 'n'.repeat(121) }));
  await expect(`${who} gives themself a name that is not text`, 'deny', set(who, me, { name: 7 }));
  await expect(`${who} gives themself a name of 120 letters`, 'allow', set(who, me, { name: 'n'.repeat(120) }));
  for (const roles of [['director'], ['owner'], [who, 'director'], ['personnel', 'librarian']]) {
    await expect(`${who} sets own roles to ${roles.join('+')}`, 'deny', set(who, me, { roles }));
  }
  await expect(`${who} lists the Admins`, 'deny', list(who, 'directors'));
  await expect(`${who} adds a new Admin`, 'deny', set(who, `directors/new-${who}@orchestra.test`, { roles: ['director'] }));
  await expect(`${who} leaves a sign-in receipt as ${who}`, 'allow', set(who, `loginEvents/${who}1`, { email: `${who}@orchestra.test`, role: who, at: now }));
  await expect(`${who} leaves a sign-in receipt claiming director`, 'deny', set(who, `loginEvents/${who}2`, { email: `${who}@orchestra.test`, role: 'director', at: now }));
  await expect(`${who} reads the office threads`, 'deny', list(who, 'threads'));
}

// ── A player's phone for alerts (#player-push) ──
const hex = t => createHash('sha256').update(t).digest('hex');
const phone = (personnelId, tok = 'fcm-token-player-1') => ({ token: tok, personnelId, createdAt: now, updatedAt: now });
const subAt = tok => `pushSubscriptions/${hex(tok)}`;
await expect('player turns alerts on for their own phone', 'allow', set('player', subAt('fcm-token-player-1'), phone('p1')));
await expect('player reads their device record', 'deny', get('player', subAt('fcm-token-player-1')));
await expect('player lists device records', 'deny', list('player', 'pushSubscriptions'));
await expect('player overwrites their device record (no update: delete + create)', 'deny', set('player', subAt('fcm-token-player-1'), phone('p1')));
await expect('player turns alerts off (delete by id)', 'allow', del('player', subAt('fcm-token-player-1')));
await expect('player signs a phone up for another player', 'deny', set('player', subAt('fcm-token-player-2'), phone('p2', 'fcm-token-player-2')));
await expect('player puts a device at an address that is not its token\'s hash', 'deny', set('player', subAt('some-other-token'), phone('p1')));
await expect('player adds a key (ensembleIds)', 'deny', set('player', subAt('fcm-token-player-1'), { ...phone('p1'), ensembleIds: ['x'] }));
await expect('player leaves out a key (createdAt)', 'deny', set('player', subAt('fcm-token-player-1'), { token: 'fcm-token-player-1', personnelId: 'p1', updatedAt: now }));
await expect('player with no password set signs up their phone', 'deny', set('loose', subAt('fcm-token-loose'), phone('p2', 'fcm-token-loose')));
await expect('nobody signed in signs up a player\'s phone', 'deny', set('nobody', subAt('fcm-token-anon'), phone('p1', 'fcm-token-anon')));
await expect('admin signs up a phone as a player', 'deny', set('admin', subAt('fcm-token-admin'), phone('p1', 'fcm-token-admin')));
await expect('personnel signs up a phone as a player', 'deny', set('personnel', subAt('fcm-token-pers'), phone('p1', 'fcm-token-pers')));
await expect('admin\'s own staff device still saves (the staff clause, after the player one)', 'allow', set('admin', subAt('fcm-token-staff'),
  { token: 'fcm-token-staff', studentIds: [], ensembleIds: [], lang: 'en', scope: 'all', createdAt: now, updatedAt: now, staffEmail: 'admin@orchestra.test' }));

// ── Admin keeps everything; a player still has no Storage door ──
await expect('admin reads a payment', 'allow', get('admin', 'payments/pay1'));
await expect('admin edits a piece', 'allow', set('admin', 'repertoire/r1', { title: 'Demo Overture' }));
await expect('admin opens a posted part', 'allow', stGet('admin', 'members/parts/r1/Flute 1.pdf'));
await expect('player opens a part straight from Storage', 'deny', stGet('player', 'members/parts/r1/Flute 1.pdf'));
await expect('player reads a payment', 'deny', get('player', 'payments/pay1'));

// ── The Executive Director (#executive-view): sees pay and music, changes nothing ──
const PAY = ['personnel', 'personnelContacts', 'contracts', 'serviceAttendance', 'payments', 'paymentLog', 'concertPersonnel'];
for (const c of PAY) await expect(`executive lists ${c}`, 'allow', list('executive', c));
for (const d of ['personnel/p1', 'personnelContacts/p1', 'contracts/c1', 'payments/pay1', 'paymentLog/L-pay2', 'serviceAttendance/e1__p1', 'concertPersonnel/e1', 'repertoire/r1', 'events/e1'])
  await expect(`executive reads ${d}`, 'allow', get('executive', d));
await expect('executive reads the contract templates', 'deny', list('executive', 'contractTemplates'));
await expect('executive opens a posted part', 'allow', stGet('executive', 'members/parts/r1/Flute 1.pdf'));
await expect('executive reads their own entry (the sign-in needs it)', 'allow', get('executive', 'directors/executive@orchestra.test'));
await expect('executive leaves a sign-in receipt as executive', 'allow', set('executive', 'loginEvents/executive1', { email: 'executive@orchestra.test', role: 'executive', at: now }));
await expect('executive leaves a sign-in receipt claiming personnel', 'deny', set('executive', 'loginEvents/executive2', { email: 'executive@orchestra.test', role: 'personnel', at: now }));
// The sweep: each collection in the rules file, with a record in it. They read what every signed-in person reads, and
// the seven above; they create, change and delete nothing.
const rulesOf = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const colls = [...new Set([...rulesOf('firestore.aiso.rules').matchAll(/^ {4}match \/(\w+)\/\{\w+\}/gm)].map(m => m[1]))];
if (colls.length < 50) { failed++; console.log(`FAIL the sweep found only ${colls.length} collections`); }
for (const c of colls) {
  await adminDb.doc(`${c}/sweep`).set({ name: 'Seed', title: 'Seed', status: 'x' });
  // (sectionLinks: the players' own section chats, and the office's.)
  const shared = PAY.includes(c) || (c !== 'sectionLinks' && (await list('player', c)) === 200);
  await expect(`executive lists ${c}`, shared ? 'allow' : 'deny', list('executive', c));
  await expect(`executive creates in ${c}`, 'deny', set('executive', `${c}/new-sweep`, { name: 'x' }));
  await expect(`executive changes ${c}`, 'deny', set('executive', `${c}/sweep`, { name: 'y' }));
  // A device's alert record goes by its secret id alone, for anyone who knows it, signed in or not (#push).
  if (c !== 'pushSubscriptions') await expect(`executive deletes from ${c}`, 'deny', del('executive', `${c}/sweep`));
}
// The same records an Admin or the personnel manager saves, whole and right, so no refusal above is only for a bad shape.
// Each is asked as them straight after.
const good = [
  ['personnel/p1', { name: 'Sam Example', status: 'Contracted', seat: '3' }, 'personnel'],
  ['personnelContacts/p1', { payMethod: 'check', payHandle: 'x' }, 'personnel'],
  ['serviceAttendance/e1__p2', { personnelId: 'p2', eventId: 'e1', status: 'Excused' }, 'personnel'],
  ['concertPersonnel/e1', { partHolders: holder(['p1']), updatedAt: now, updatedBy: 'x', updatedByRole: 'personnel' }, 'personnel'],
  ['concertPersonnel/e1', { saidYes: ['p1', 'p2'] }, 'admin'],
  ['contracts/c2', { status: 'Sent', sentAt: now, sentBy: 'x' }, 'personnel'],
  ['contracts/c9', { personnelId: 'p1', personnelName: 'Sam Example', category: 'chair', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Draft' }, 'personnel'],
  ['contractTemplates/t1', { name: 'T', category: 'chair', bodyText: 'Text', version: 1 }, 'personnel'],
  ['repertoire/r1', { title: 'Demo Overture 2' }, 'librarian'],
  ['repertoire/r9', { title: 'New' }, 'librarian'],
  ['events/e1', { pieceIds: ['r1'], updatedAt: now, updatedBy: 'x' }, 'librarian'],
  ['events/e9', { title: 'New', type: 'Rehearsal', date: '2027-05-01' }, 'admin'],
  ['announcements/a9', { title: 'New', body: 'x' }, 'admin'],
  ['parentMessages/m1', { parentName: 'Test Person', email: 'x@example.test', topic: 'other', message: 'Hello there, a message', submittedAt: now, status: 'new' }, 'player'],
  ['readerSetup/UID', { v: '{}' }, 'personnel'],
];
const uidOf = who => JSON.parse(Buffer.from(token[who].split('.')[1], 'base64url')).user_id;
for (const [path, data, other] of good) {
  await expect(`executive saves ${path}`, 'deny', set('executive', path.replace('UID', uidOf('executive')), data));
  await expect(`  and ${other} may`, 'allow', set(other, path.replace('UID', uidOf(other)), data));
}
const signed = { contractId: 'c3', personnelId: 'p1', amountCents: 5000, paidOn: '2027-01-04', method: 'check' };
await expect('executive records a payment, with its record', 'deny', payWithRecord('executive', 'pay7', signed));
await expect('  and personnel may', 'allow', payWithRecord('personnel', 'pay7', signed));
for (const d of ['personnel/p2', 'contracts/c9', 'payments/pay1', 'paymentLog/L-pay2', 'concertPersonnel/e3', 'serviceAttendance/e1__p2', 'repertoire/r9', 'events/e9'])
  await expect(`executive deletes ${d}`, 'deny', del('executive', d));
// Their own entry, and everyone else's.
const mine = 'directors/executive@orchestra.test';
for (const data of [{ name: 'New name' }, { roles: ['director'] }, { roles: ['owner'] }, { roles: ['executive', 'personnel'] }, { role: 'director' }, { assignedStudentIds: ['x'] }, { extraEventIds: ['e1'] }, { boundUid: 'x' }])
  await expect(`executive changes ${Object.keys(data)[0]} on their own entry`, 'deny', set('executive', mine, data));
await expect('executive deletes their own entry', 'deny', del('executive', mine));
await expect('executive reads another entry', 'deny', get('executive', 'directors/personnel@orchestra.test'));
await expect('executive adds an Admin', 'deny', set('executive', 'directors/new-ex@orchestra.test', { roles: ['director'] }));
await expect('executive invites a player', 'deny', set('executive', 'directors/new-pl@orchestra.test', { roles: ['member'], personnelId: 'p2' }));
// Players' private things, and the marks (owner `staff:<uid>` is their own space: no marks there either).
await adminDb.doc('threads/p1').set({ personnelId: 'p1' });
await adminDb.doc('threads/p1/messages/m1').set({ text: 'hi' });
for (const d of ['threads/p1', 'threads/p1/messages/m1', 'memberRequests/sweep', 'partFetches/p1', 'markings/p1/parts/x/pages/1', 'library/p1', 'memberRows/p1', 'feedSecrets/staff__personnel@orchestra.test'])
  await expect(`executive reads ${d}`, 'deny', get('executive', d));
const space = `staff:${uidOf('executive')}`, key = 'a'.repeat(40);
for (const d of [`markings/${space}/parts/${key}/pages/1`, `markings/${space}/parts/${key}`, `partLayers/${key}/pages/o1_${space}`, `library/${space}`, `library/${space}/setlists/00`, `turns/${key}/leads/${space}`])
  await expect(`executive writes ${d.split('/')[0]} (${d.split('/').length} deep)`, 'deny', set('executive', d, { v: 'x' }));
await expect('executive makes a private calendar link by hand', 'deny', set('executive', 'feedSecrets/staff__executive@orchestra.test', { token: 'x'.repeat(40), email: 'executive@orchestra.test', createdAt: now }));
// Storage: every path in the rules file.
const paths = [...new Set([...rulesOf('storage.aiso.rules').matchAll(/^ {4}match \/([^\s]+)/gm)].map(m => m[1]))].filter(p => p !== '{allPaths=**}')
  .map(p => p.replace('{owner}', space).replace(/\{\w+(=\*\*)?\}/g, 'sweep'));
if (paths.length < 12) { failed++; console.log(`FAIL the sweep found only ${paths.length} Storage paths`); }
for (const p of paths) {
  await expect(`executive uploads to ${p}`, 'deny', stPut('executive', p));
  await getAdminStorage(admin).bucket(BUCKET).file(p).save('%PDF-1.4');
  await expect(`executive replaces ${p}`, 'deny', stPut('executive', p));
  await expect(`executive deletes ${p}`, 'deny', stDel('executive', p));
  await expect(`executive opens ${p}`, /^members\/(parts|part-pages)\//.test(p) ? 'allow' : 'deny', stGet('executive', p));
}
await expect('executive replaces a posted part', 'deny', stPut('executive', 'members/parts/r1/Flute 1.pdf'));
await expect('executive deletes a posted part', 'deny', stDel('executive', 'members/parts/r1/Flute 1.pdf'));
// The sweep's small record is refused for its shape by the creates that any sign-in may make, so each of those lines is read
// too: it says who may not. A new one without the words fails here.
const open = rulesOf('firestore.aiso.rules').split('\n').filter(l => /allow create(, update)?: if (readerOpen\(\) && )?signedIn\(\)( &&|$)/.test(l) && !/hasAny\(/.test(l));
if (open.length !== 10 || open.some(l => !l.includes("!= ['executive'].toSet()"))) { failed++; console.log(`FAIL of ${open.length} creates open to every sign-in, some do not refuse a view-only one`); }
// An odd entry is no way round it: a doubled word, one the rules do not know, or the one old field.
for (const who of ['doubled', 'unknown', 'oldfield']) {
  await expect(`${who} reads a payment`, 'allow', get(who, 'payments/pay1'));
  await expect(`${who} edits the roster`, 'deny', set(who, 'personnel/p1', { name: 'Sam Example', status: 'Contracted', seat: '5' }));
  await expect(`${who} writes to the office`, 'deny', set(who, `parentMessages/${who}`, { parentName: 'Test Person', email: 'x@example.test', topic: 'other', message: 'Hello there, a message', submittedAt: now, status: 'new' }));
  await expect(`${who} saves reader settings`, 'deny', set(who, `readerSetup/${uidOf(who)}`, { v: '{}' }));
  await expect(`${who} changes their own name`, 'deny', set(who, `directors/${who}@orchestra.test`, { name: 'New name' }));
}
// Held beside a level that writes, it has that level's powers.
await expect('executive + personnel edits the roster', 'allow', set('mixed', 'personnel/p1', { name: 'Sam Example', status: 'Contracted', seat: '4' }));

for (const a of apps) await deleteApp(a);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
