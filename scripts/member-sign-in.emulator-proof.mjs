#!/usr/bin/env node
/**
 * Proof for player sign-in by invitation (#member-sign-in, personnel orgs).
 *
 * Real sign-ins on the Auth emulator; every verdict is the REAL
 * firestore.rules and storage.rules. The invitation and the password run the
 * REAL staffSendLink / requestSetup / completeSetup (functions/src/
 * passwordSetup.ts) over the real store (passwordSetupStore.ts,
 * freshAccount.ts, entryLock.ts) and the Admin SDK: the code the
 * `passwordSetup` function runs, minus its HTTP wrapper. The member functions'
 * sign-in test is the real memberFromToken (memberToken.ts) on a token the
 * emulator minted. Asserts: a wrong answer exits 1.
 *
 * What it pins:
 *   • staff invite a player from Personnel: create a member entry tied to a
 *     roster row that exists, nothing more; an assistant cannot;
 *   • the player sets their own password from the emailed link and signs in;
 *   • a signed-in player reads their own Directors entry and nothing else:
 *     no roster row, contract, payment or contact (those come through the
 *     memberHome projection), no school collection, no one else's entry;
 *   • the members-only parts path (#parts-guard): staff read and list, nobody
 *     writes, a player can neither open nor list it directly; the REAL
 *     servePart (functions/src/memberPart.ts, the memberPart function minus
 *     its HTTP wrapper) hands a player their own chair's part and refuses
 *     another chair's, following a part change and a principal ticked on the
 *     concert as the player's page does, and only for a piece on a concert
 *     their contract calls them to (linked from either side), a part change
 *     governing its own concert only; a visitor reads nothing;
 *   • a password on a STAFF entry is never honoured, and the password steps
 *     never mail a staff address; a password account the server did not bind
 *     is refused;
 *   • a player's sign-in leaves one receipt in the Owner's Sign-in history,
 *     written by the member functions (memberLoginReceipt, with create() as
 *     signedInMember does), never by the player's browser;
 *   • staff remove a player, and the player is out;
 *   • the app's own Invite (inviteMember, src/director/hooks/memberInvite.ts)
 *     on a staff browser: a corrected address keeps the old sign-in until its
 *     link is sent, then removes it; an address another player or a staff
 *     member signs in with is refused and nothing is sent.
 *
 * Project ids must start with demo-. Everyone here is made up. Run from the
 * repo root (Java is Homebrew's keg-only openjdk on this Mac):
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.json --only auth,firestore,storage \
 *     --project demo-member-sign-in "node scripts/member-sign-in.emulator-proof.mjs"
 */
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, signInWithCredential, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, GoogleAuthProvider, signOut,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, terminate, documentId, deleteField,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator, ref, getBytes, uploadString, listAll } from 'firebase/storage';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import { requestSetup, staffSendLink, completeSetup } from '../functions/src/passwordSetup.ts';
import { DAILY_CAP, MAIL_LINE } from '../functions/src/memberMail.ts';
import { passwordSetupStore } from '../functions/src/passwordSetupStore.ts';
import { googleBindingStore } from '../functions/src/googleBindingStore.ts';
import { markAll } from '../functions/src/memberRows.ts';
import { memberFromToken, memberLoginReceipt } from '../functions/src/memberToken.ts';
import { assignChair, principalDesks, servePart } from '../functions/src/memberPart.ts';
import { rehearsalPlayers } from '../functions/src/officeCalls.ts';
import { addPart } from '../functions/src/partAdd.ts';
import { saveDetails } from '../functions/src/memberDetails.ts';
import { staffFromToken } from '../functions/src/staffToken.ts';
import { readSetupLink } from '../src/shared/passwordSetupLink.ts';
import { CONFIRM_FIRST, inviteMember } from '../src/director/hooks/memberInvite.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-member-sign-in';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const ST_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIREBASE_STORAGE_EMULATOR_HOST = ST_HOST;
const BUCKET = `${PROJECT}.appspot.com`;
const admin = initializeAdminApp({ projectId: PROJECT, storageBucket: BUCKET });
const adminDb = getAdminFirestore(admin);
const adminAuth = getAdminAuth(admin);

let failed = 0;
const say = (ok, label, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`); };
const code = e => e?.code ?? String(e);
async function expect(label, want, fn) {
  try { await fn(); say(want === 'allow', label, `wanted ${want}, got allow`); }
  catch (e) {
    const denied = /permission-denied|unauthorized|storage\/unauthorized|PERMISSION_DENIED/i.test(code(e));
    // A rule that runs out of steps also reads as a deny (CLAUDE.md,
    // #trip-arrivals), which hides which clause refused. A refusal that ends
    // that way fails here unless it is one of the refusals listed below,
    // which end that way today on the school's rules or AISO's.
    const outOfSteps = /maximum of \d+ expressions/i.test(e?.message ?? '');
    const ok = want === 'deny' && denied && (!outOfSteps || ENDS_AT_STEP_LIMIT.has(label));
    say(ok, label, `wanted ${want}, got ${code(e)}${outOfSteps ? ', at the rules\' step limit' : ''}`);
  }
}
const ENDS_AT_STEP_LIMIT = new Set([
  // match /loginEvents `allow create`: isPersonnelRole() || isLibrarianRole() || isKnownRole() || isChaperoneRole(), four role lookups in a row.
  'the player cannot write the sign-in log',
  // match /students `allow read: if isKnownRole()`, the one read clause there.
  'the player cannot read a student (school) directly (it comes through memberHome)',
]);

const apps = [];
function client(name) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT, storageBucket: BUCKET }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, ...FS_HOST.split(':').map((v, i) => (i ? Number(v) : v)));
  const st = getStorage(app);
  connectStorageEmulator(st, ...ST_HOST.split(':').map((v, i) => (i ? Number(v) : v)));
  return { app, auth, db, st };
}
const google = (c, who) => signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true })));

// ── The orchestra: staff on Google (switch off, as a fresh project starts), a roster row ──
const STAFF = { owner: ['owner'], director: ['director'], assistant: ['assistant'] };
const staff = {};
for (const [who, roles] of Object.entries(STAFF)) {
  staff[who] = client(who);
  const { user } = await google(staff[who], who);
  // Bound, as bindGoogle leaves them: Storage always asks for the record.
  await adminDb.doc(`directors/${who}@orchestra.test`).set({ email: `${who}@orchestra.test`, roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
}
await adminDb.doc('personnel/p1').set({ name: 'Ana Ruiz', instrument: 'Violin', section: 'Violin I', seat: 3, status: 'Contracted', notes: 'staff only' });
await adminDb.doc('personnelContacts/p1').set({ email: 'ana@orchestra.test', payMethod: 'zelle', payHandle: 'ana@orchestra.test' });
await adminDb.doc('contracts/c1').set({ personnelId: 'p1', personnelName: 'Ana Ruiz', category: 'chair', position: 'Section', status: 'Signed', eventIds: ['e1'], baseRateCents: 15000, baseRateBasis: 'per-service', notes: 'staff only' });
await adminDb.doc('payments/y1').set({ contractId: 'c1', personnelId: 'p1', amountCents: 15000, paidOn: '2027-01-04', method: 'zelle' });
await adminDb.doc('students/s1').set({ name: 'A Student' });
await adminDb.doc('events/e1').set({ title: 'Winter concert', type: 'Concert', date: '2027-01-02', startTime: '19:30', endTime: '21:00', ensembleIds: ['orch'], pieceIds: ['demo-piece', 'flute-piece'] });
// The org's clock memberPart is asked on (orgClock in the function).
const TODAY = { today: '2026-12-20', now: '09:00' };
await getAdminStorage(admin).bucket(BUCKET).file('members/parts/demo-piece/Violins I v2.pdf').save('%PDF-1.4 demo');
await getAdminStorage(admin).bucket(BUCKET).file('members/parts/demo-piece/Violins II v2.pdf').save('%PDF-1.4 demo two');
await getAdminStorage(admin).bucket(BUCKET).file('members/parts/demo-piece/Score v2.pdf').save('%PDF-1.4 demo score');
await adminDb.doc('repertoire/demo-piece').set({ title: 'Demo', eventIds: ['e1'], memberParts: [
  { label: 'Score', role: 'score', path: 'members/parts/demo-piece/Score v2.pdf', sha256: '' },
  { label: 'Violins I', role: 'part', path: 'members/parts/demo-piece/Violins I v2.pdf', sha256: '' },
  { label: 'Violins II', role: 'part', path: 'members/parts/demo-piece/Violins II v2.pdf', sha256: '' },
] });

const ANA = 'ana@orchestra.test';
const entry = { roles: ['member'], personnelId: 'p1', name: 'Ana Ruiz', invitedAt: 1, invitedBy: 'director@orchestra.test' };
const d = staff.director.db;

// ── Staff invite ──
await expect('a director adds a player as a member, tied to their roster row', 'allow', () => setDoc(doc(d, 'directors', ANA), entry));
await expect('a director cannot add a member for a roster row that does not exist', 'deny', () => setDoc(doc(d, 'directors', 'x@orchestra.test'), { ...entry, personnelId: 'nope' }));
await expect('a director cannot add a member carrying a password record', 'deny', () => setDoc(doc(d, 'directors', 'y@orchestra.test'), { ...entry, passwordSet: true }));
await expect('a director cannot add a member who is also a director', 'deny', () => setDoc(doc(d, 'directors', 'z@orchestra.test'), { ...entry, roles: ['member', 'director'] }));
await expect('a director still cannot add a director', 'deny', () => setDoc(doc(d, 'directors', 'w@orchestra.test'), { roles: ['director'] }));
await expect('an assistant cannot add a member', 'deny', () => setDoc(doc(staff.assistant.db, 'directors', 'v@orchestra.test'), entry));
await expect('a director lists the members', 'allow', () => getDocs(query(collection(d, 'directors'), where('roles', '==', ['member']))));
// The two reads Invite makes before it writes (useMemberEntries): a row's sign-ins, and one address.
await expect('a director lists one row\'s member entries', 'allow', () => getDocs(query(collection(d, 'directors'), where('roles', '==', ['member']), where('personnelId', '==', 'p1'))));
await expect('a director looks up one address among the members', 'allow', () => getDocs(query(collection(d, 'directors'), where('roles', '==', ['member']), where(documentId(), '==', ANA))));
await expect('a director cannot read a staff entry directly', 'deny', () => getDoc(doc(d, 'directors', 'owner@orchestra.test')));
await expect('a director still cannot list the whole Directors list', 'deny', () => getDocs(collection(d, 'directors')));
await expect('a director cannot edit a member entry', 'deny', () => updateDoc(doc(d, 'directors', ANA), { personnelId: 'p2' }));
// A staff entry never becomes a player's: a player is invited on an address of their own.
const o = staff.owner.db;
await expect('the owner cannot turn a director\'s entry into a member entry', 'deny', () => setDoc(doc(o, 'directors', 'director@orchestra.test'), { roles: ['member'], personnelId: 'p1' }, { merge: true }));
await expect('the owner cannot turn their own entry into a member entry', 'deny', () => setDoc(doc(o, 'directors', 'owner@orchestra.test'), { roles: ['member'], personnelId: 'p1' }, { merge: true }));
await expect('the owner can still edit a director\'s entry that stays staff', 'allow', () => updateDoc(doc(o, 'directors', 'director@orchestra.test'), { name: 'Dee Rector' }));
await expect('the owner can still edit a member entry that stays a member', 'allow', () => updateDoc(doc(o, 'directors', ANA), { name: 'Ana Ruiz' }));

// The real invitation: staffSendLink writes a `mail` doc with the link.
const deps = passwordSetupStore(adminDb, adminAuth, { publicUrl: 'https://hub.example/', appName: 'Orchestra Hub' });
say(await staffSendLink(deps, ANA) === 'sent', 'the invitation is sent to the player');
const lastLink = async to => {
  const mails = (await adminDb.collection('mail').get()).docs.map(m => m.data()).filter(m => m.to?.[0] === to);
  const m = mails.map(x => x.message.text.match(/https:\S+/)?.[0]).filter(Boolean).pop();
  return m ? readSetupLink(m.slice(m.indexOf('#'))) : null;
};
const link = await lastLink(ANA);
say(!!link && link.email === ANA, 'the mail carries a one-time link for that address');
say(await staffSendLink(deps, 'director@orchestra.test') === 'not-listed', 'an invitation is never sent to a staff address');
await requestSetup({ ...deps, sleepUntil: async () => {} }, 'owner@orchestra.test', '1.1.1.1');
say(!(await lastLink('owner@orchestra.test')), 'and asking for a staff address sends nothing: staff keep Google');

// The Hub's ONE daily mail count (memberMail.ts), on the real store: every
// email takes its place first, and each kind stops at its own line.
const capDoc = adminDb.doc(`memberMailCaps/${new Date().toISOString().slice(0, 10)}`);
const counted = (await capDoc.get()).data()?.count ?? 0;
say(counted === 1, 'the invitation took one place on the day\'s mail count', String(counted));
const queued = async () => (await adminDb.collection('mail').get()).size;
const before = await queued();
await capDoc.set({ count: DAILY_CAP });
say(await staffSendLink(deps, ANA) === 'full' && await queued() === before, 'with the day used up, an invitation is refused and nothing is queued');
await capDoc.set({ count: MAIL_LINE.broadcast });
await requestSetup({ ...deps, sleepUntil: async () => {} }, ANA, '1.1.1.2');
say(await queued() === before + 1 && (await adminDb.collection('mail').get()).docs.some(d => /paused/.test(d.data().message?.subject ?? ''))
  && (await capDoc.get()).data().count === MAIL_LINE.broadcast + 1,
  'past the broadcasts\' line, asking sends no link; the office is told once instead, from its own slice');
await capDoc.set({ count: counted });

// A player who has not set a password yet: nothing.
const ana = client('ana');
try { await signInWithEmailAndPassword(ana.auth, ANA, 'correct horse battery'); say(false, 'before the link is used, there is no password to sign in with'); }
catch (e) { say(/auth\/(user-not-found|invalid-credential|wrong-password)/.test(code(e)), 'before the link is used, there is no password to sign in with', code(e)); }

// The player chooses their password.
const out = await completeSetup(deps, link.token, 'correct horse battery', '2.2.2.2');
say(out.status === 'done', 'the player sets their own password from the link', out.status);
let rec = (await adminDb.doc(`directors/${ANA}`).get()).data();
say(rec.passwordSet === true && typeof rec.boundUid === 'string', 'the entry records the account the server made');
say((await adminDb.doc(`memberRows/${rec.personnelId}`).get()).exists, '...and marks that the roster row has had a sign-in (memberRows.ts)');
// At a row's first mark its other unused entries go: made before anyone signed in, one left standing could be
// set up the day the player's sign-in is removed (security review, 2026-12-14). Later marks remove nothing.
{
  await adminDb.doc('personnel/pz').set({ name: 'Zed Ash', instrument: 'Viola', section: 'Viola', status: 'Contracted' });
  await adminDb.doc('directors/zed@orchestra.test').set({ roles: ['member'], personnelId: 'pz', name: 'Zed Ash' });
  await adminDb.doc('directors/zed.admin@orchestra.test').set({ roles: ['member'], personnelId: 'pz', name: 'Zed Ash' });
  await adminDb.doc('directors/zed.staff@orchestra.test').set({ roles: ['librarian'], personnelId: 'pz' });
  const zl = await staffSendLink(deps, 'zed@orchestra.test') === 'sent' && await lastLink('zed@orchestra.test');
  const zo = await completeSetup(deps, zl?.token, 'correct horse battery z', '2.2.2.9');
  say(zo.status === 'done' && (await adminDb.doc('memberRows/pz').get()).exists && !(await adminDb.doc('directors/zed.admin@orchestra.test').get()).exists
    && (await adminDb.doc('directors/zed.staff@orchestra.test').get()).exists,
  'the first sign-in on a row removes the row\'s other unused entries, never a staff entry', zo.status);
  await adminDb.doc('directors/zed.later@orchestra.test').set({ roles: ['member'], personnelId: 'pz', name: 'Zed Ash' });
  say(await deps.bind('zed@orchestra.test', 'u-zed-again', Date.now()) === true && (await adminDb.doc('directors/zed.later@orchestra.test').get()).exists,
    '...and a later sign-in on a marked row removes nothing (only the Owner adds an entry there)');
  for (const e of ['zed', 'zed.later', 'zed.staff']) await adminDb.doc(`directors/${e}@orchestra.test`).delete();
  await adminDb.doc('personnel/pz').delete();
}
say((await completeSetup(deps, link.token, 'another password 1', '2.2.2.2')).status === 'expired', 'the link works once');

// One sign-in a roster row (security review, 2026-12-14). An Admin can write a
// second member entry for Ana's row at an address of their own; the password
// step must not hand that address her page. And a password set leaves its own
// line in the Owner's Sign-in history.
const setReceipts = async uid => (await adminDb.collection('loginEvents').get()).docs.filter(x => x.id.startsWith(`member_${uid}_set_`));
const anaSet = await setReceipts(rec.boundUid);
say(anaSet.length === 1 && anaSet[0].get('email') === ANA && anaSet[0].get('role') === 'member' && typeof anaSet[0].get('at') === 'number',
  'setting a password leaves a receipt in Sign-in history', JSON.stringify(anaSet.map(x => x.data())));
const TWIN = 'not.ana@orchestra.test';
await adminDb.doc(`directors/${TWIN}`).set({ roles: ['member'], personnelId: rec.personnelId, name: 'Ana Ruiz' });
say(await staffSendLink(deps, TWIN) === 'sent', 'a second entry for the same roster row can be sent a link');
const twinLink = await lastLink(TWIN);
const twinOut = await completeSetup(deps, twinLink.token, 'correct horse battery 2', '2.2.2.3');
const twinRec = (await adminDb.doc(`directors/${TWIN}`).get()).data();
say(twinOut.status === 'expired' && !twinRec.boundUid && !twinRec.passwordSet, 'but it cannot set a password while the row has a bound sign-in', `${twinOut.status} ${JSON.stringify(twinRec)}`);
const twinClient = client('twin');
const twinIn = await signInWithEmailAndPassword(twinClient.auth, TWIN, 'correct horse battery 2').then(async c => { await c.user.getIdToken(true); return 'in'; }, e => code(e));
if (twinIn === 'in') await expect('and whatever account the step left opens nothing of the row', 'deny', () => getDoc(doc(twinClient.db, 'personnel', rec.personnelId)));
else say(true, 'and it left no account to sign in with', twinIn);
await signOut(twinClient.auth).catch(() => {}); await terminate(twinClient.db);
await adminDb.doc(`directors/${TWIN}`).delete();
// The same row through Google (security review, 2026-12-14): a second entry at a Google address of the Admin's
// own must not be tied either, or they would hold the player's page with the player's sign-in untouched.
{
  const google = googleBindingStore(adminDb, adminAuth, async () => null);
  const GTWIN = 'ana.second@orchestra.test';
  await adminDb.doc(`directors/${GTWIN}`).set({ roles: ['member'], personnelId: rec.personnelId, name: 'Ana Ruiz' });
  const tied = await google.tie(GTWIN, 'google-twin', 'u-twin', Date.now());
  const g = (await adminDb.doc(`directors/${GTWIN}`).get()).data();
  say(tied === 'other-account' && !g.googleSub && !g.boundUid, 'a second entry for the row cannot be tied to a Google account while the row has a sign-in in use', `${tied} ${JSON.stringify(g)}`);
  await adminDb.doc(`directors/${GTWIN}`).delete();
  // A row with no sign-in in use ties as before, and so does a staff entry (it has no row).
  await adminDb.doc('personnel/pg1').set({ name: 'Gus Hart', section: 'Viola', status: 'Contracted' });
  await adminDb.doc('directors/gus@orchestra.test').set({ roles: ['member'], personnelId: 'pg1', name: 'Gus Hart' });
  say(await google.tie('gus@orchestra.test', 'google-gus', 'u-gus', Date.now()) === 'tied', 'a player whose row has no sign-in yet is tied through Google as before');
  await adminDb.doc('directors/gus2@orchestra.test').set({ roles: ['member'], personnelId: 'pg1', name: 'Gus Hart' });
  say(await google.tie('gus2@orchestra.test', 'google-gus2', 'u-gus2', Date.now()) === 'other-account', '...and then a second entry for that row is not');
  say(await google.tie('gus@orchestra.test', 'google-gus', 'u-gus-new', Date.now()) === 'tied', 'the tied player confirms again on a fresh account: their own entry is not "another"');
  // A row doubled before this rule (two entries in use): either one still confirms again, or the step would leave it dead.
  await adminDb.doc('directors/gus2@orchestra.test').update({ googleSub: 'google-gus2', boundUid: 'u-gus2-old' });
  say(await google.tie('gus2@orchestra.test', 'google-gus2', 'u-gus2-new', Date.now()) === 'tied' && await google.tie('gus@orchestra.test', 'google-gus', 'u-gus-3', Date.now()) === 'tied',
    'on a row that already has two sign-ins in use, each still confirms again');
  await adminDb.doc('directors/staff.tie@orchestra.test').set({ email: 'staff.tie@orchestra.test', roles: ['librarian'], personnelId: rec.personnelId });
  say(await google.tie('staff.tie@orchestra.test', 'google-staff', 'u-staff', Date.now()) === 'tied', 'a staff entry is tied as before, whatever it carries');
  for (const e of ['gus@orchestra.test', 'gus2@orchestra.test', 'staff.tie@orchestra.test']) await adminDb.doc(`directors/${e}`).delete();
  await adminDb.doc('personnel/pg1').delete();
}
// The real player still resets their own password: their own entry is not "another".
say(await staffSendLink(deps, ANA) === 'sent', 'the bound player is sent a new link');
// (Mail documents come back in id order, not by time: the new link is the one that is not the used one.)
const newLink = (await adminDb.collection('mail').get()).docs.map(m => m.data()).filter(m => m.to?.[0] === ANA)
  .map(m => m.message.text.match(/https:\S+/)?.[0]).filter(Boolean).map(m => readSetupLink(m.slice(m.indexOf('#')))).find(l => l && l.token !== link.token);
const again = await completeSetup(deps, newLink?.token, 'correct horse battery', '2.2.2.2');
// (A new password is a new account, freshAccount.ts, so the receipts are counted by address.)
const anaSets = (await adminDb.collection('loginEvents').get()).docs.filter(x => /^member_.+_set_\d+$/.test(x.id) && x.get('email') === ANA).length;
say(again.status === 'done' && anaSets === 2, 'and sets a password again, with a second receipt', `${again.status} ${anaSets}`);
rec = (await adminDb.doc(`directors/${ANA}`).get()).data();

// ── The player, signed in ──
const { user } = await signInWithEmailAndPassword(ana.auth, ANA, 'correct horse battery');
say(user.uid === rec.boundUid, 'the player signs in with their password, on the bound account');
const a = ana.db;
await expect('the player reads their own Directors entry', 'allow', () => getDoc(doc(a, 'directors', ANA)));
await expect('the player cannot edit their own entry (name)', 'deny', () => updateDoc(doc(a, 'directors', ANA), { name: 'Someone' }));
await expect('the player cannot give themself a role', 'deny', () => updateDoc(doc(a, 'directors', ANA), { roles: ['director'] }));
await expect('the player cannot read anyone else\'s entry', 'deny', () => getDoc(doc(a, 'directors', 'director@orchestra.test')));
await expect('the player cannot list the members', 'deny', () => getDocs(query(collection(a, 'directors'), where('roles', '==', ['member']))));
for (const [label, path] of [['roster row', 'personnel/p1'], ['contact', 'personnelContacts/p1'], ['contract', 'contracts/c1'], ['payment', 'payments/y1'], ['concert record (seats, part changes, said yes)', 'concertPersonnel/e1'], ['student (school)', 'students/s1']]) {
  await expect(`the player cannot read a ${label} directly (it comes through memberHome)`, 'deny', () => getDoc(doc(a, ...path.split('/'))));
}
await expect('the player cannot query their own contracts directly either', 'deny', () => getDocs(query(collection(a, 'contracts'), where('personnelId', '==', 'p1'))));
await expect('the player cannot give themself a part (#part-assignment)', 'deny', () => setDoc(doc(a, 'concertPersonnel', 'e1'), { partHolders: [{ pieceId: 'x', label: 'Flute 1', personnelIds: ['p1'] }] }, { merge: true }));
await expect('the player cannot write a payment', 'deny', () => setDoc(doc(a, 'payments', 'y9'), { contractId: 'c1', personnelId: 'p1', amountCents: 1, paidOn: '2027-01-04', method: 'zelle' }));
await expect('the player cannot write the sign-in log', 'deny', () => setDoc(doc(a, 'loginEvents', 'l1'), { email: ANA, role: 'member', at: 1 }));
// The activity log (#activity-log): the player's own entry, as recordActivity sends it.
await expect('the player\'s opening of their page reaches the activity log', 'allow', () => setDoc(doc(a, 'activityLog', 'a1'), { email: ANA, name: 'Ana Ruiz', role: 'member', action: 'member.open', at: 1 }));
await expect('the player cannot log as staff', 'deny', () => setDoc(doc(a, 'activityLog', 'a2'), { email: ANA, role: 'director', action: 'member.open', at: 1 }));
await expect('the player cannot log a 501-character detail', 'deny', () => setDoc(doc(a, 'activityLog', 'a3'), { email: ANA, role: 'member', action: 'part.open', detail: 'x'.repeat(501), at: 1 }));
await expect('a director cannot log as a player', 'deny', () => setDoc(doc(staff.director.db, 'activityLog', 'a4'), { email: 'director@orchestra.test', role: 'member', action: 'member.open', at: 1 }));
await expect('the player reads the public schedule like anyone', 'allow', () => getDoc(doc(a, 'events', 'e1')));
await expect('the player cannot open a part straight from Storage (#parts-guard)', 'deny', () => getBytes(ref(ana.st, 'members/parts/demo-piece/Violins I v2.pdf')));
await expect('the player cannot list a piece\'s parts', 'deny', () => listAll(ref(ana.st, 'members/parts/demo-piece')));
await expect('the player cannot list every piece\'s parts', 'deny', () => listAll(ref(ana.st, 'members/parts')));
await expect('the player cannot upload a part', 'deny', () => uploadString(ref(ana.st, 'members/parts/demo-piece/x.pdf'), 'x'));
await expect('the player cannot upload a document', 'deny', () => uploadString(ref(ana.st, 'documents/x.pdf'), 'x'));
await expect('the player cannot open the check-in photos', 'deny', () => getBytes(ref(ana.st, 'checkins/x.jpg')));

// The member functions' test, on the token the emulator minted.
const claims = await adminAuth.verifyIdToken(await user.getIdToken());
const load = async email => (await adminDb.doc(`directors/${email}`).get()).data();
const m = await memberFromToken(claims, load);
say(m?.director.personnelId === 'p1', 'memberHome would serve this player their own roster row (personnelId from the entry)');
// Their sign-in receipt (#login-history), as signedInMember writes it.
const receipt = memberLoginReceipt(claims, m);
say(receipt?.data.role === 'member' && receipt.data.email === ANA && receipt.data.name === 'Ana Ruiz' && receipt.data.at === claims.auth_time * 1000,
  'the sign-in makes one receipt: the player, role member, the time they signed in');
await adminDb.doc(`loginEvents/${receipt.id}`).create(receipt.data);
const againCode = await adminDb.doc(`loginEvents/${receipt.id}`).create(receipt.data).then(() => 'created', e => e.code);
say(againCode === 6, 'the next page load of the same sign-in adds none', String(againCode));
await expect('the owner reads the player\'s sign-in in Sign-in history', 'allow', () => getDoc(doc(o, 'loginEvents', receipt.id)));
await expect('the player cannot read the sign-in log', 'deny', () => getDoc(doc(a, 'loginEvents', receipt.id)));
say(await staffFromToken(claims, load) === null, 'and no staff function honours a player\'s password sign-in');
// My profile (#my-profile): the real saveDetails, for the personnelId memberFromToken found.
{
  const card = adminDb.doc('personnelContacts/p1');
  const before = (await card.get()).data();
  await card.set({ w9Status: 'on-file', emailFromSheet: 'typo@orchestra.test', emailFromSheetAt: 5 }, { merge: true });
  await expect('the player cannot write their contact record directly', 'deny', () => setDoc(doc(a, 'personnelContacts', 'p1'), { phone: '1' }, { merge: true }));
  const saved = await saveDetails(adminDb, m.director.personnelId, { email: 'ana.new@orchestra.test', phone: '404 555 0123', address: '2 Oak St, Atlanta', w9Status: 'requested' }, FieldValue.delete(), ['check']);
  const now = (await card.get()).data();
  say(saved.status === 200 && now.email === 'ana.new@orchestra.test' && now.phone === '(404) 555-0123' && now.address === '2 Oak St, Atlanta', 'the player changes their own email, phone and address', JSON.stringify(now));
  say(now.w9Status === 'on-file' && now.payMethod === 'zelle' && !('emailFromSheet' in now) && !('emailFromSheetAt' in now), 'nothing else moves, and an address waiting from the sheet is settled');
  say((await adminDb.doc(`directors/${ANA}`).get()).exists && !(await adminDb.doc('directors/ana.new@orchestra.test').get()).exists, 'and they still sign in with the same address');
  const no = await saveDetails(adminDb, 'p1', { phone: '404 555 0199', payHandle: '021000021 123456789' }, FieldValue.delete(), ['check']);
  say(no.status === 400 && (await card.get()).get('phone') === '(404) 555-0123', 'a bank number is refused, and nothing sent with it is kept', String(no.status));
  await expect('and the office can still save that record', 'allow', () => setDoc(doc(staff.director.db, 'personnelContacts', 'p1'), { phone: '(404) 555-0124' }, { merge: true }));
  await card.set(before);
}
// memberPart: the real servePart, for the personnelId memberFromToken found.
const bucket = getAdminStorage(admin).bucket(BUCKET);
const own = await servePart(adminDb, bucket, m.director.personnelId, 'members/parts/demo-piece/Violins I v2.pdf', TODAY);
say((await servePart(adminDb, bucket, 'staff:someone', 'members/parts/demo-piece/Violins I v2.pdf', TODAY)).status !== 200, 'a roster id that starts with "staff:" opens no part');
say(own.status === 200 && own.bytes.toString() === '%PDF-1.4 demo', 'memberPart hands the player their own chair\'s part (Violins I)', `got ${own.status}`);
// A score to study (#study-scores): every player called to the piece may read its score.
const study = await servePart(adminDb, bucket, m.director.personnelId, 'members/parts/demo-piece/Score v2.pdf', TODAY);
say(study.status === 200 && study.bytes.toString() === '%PDF-1.4 demo score', 'memberPart hands the called player the piece\'s score, to study', `got ${study.status}`);
for (const [label, path, want] of [
  ['another chair\'s part (Violins II)', 'members/parts/demo-piece/Violins II v2.pdf', 403],
  ['a file that is not a posted part', 'members/parts/demo-piece/Other.pdf', 403],
  ['a path outside members/parts', 'checkins/x.jpg', 400],
  ['a part of a piece that does not exist', 'members/parts/no-piece/Violins I v2.pdf', 404],
]) {
  const r = await servePart(adminDb, bucket, 'p1', path, TODAY);
  say(r.status === want && !('bytes' in r), `memberPart refuses ${label}`, `got ${r.status}`);
}
// Rights class (#reader-addon, src/shared/partRights.ts): hire material goes
// out only with a publisher's permission in date; public domain and owned
// as before. The card is put back afterwards for the checks below.
{
  const card = adminDb.doc('repertoire/demo-piece');
  const parts = (await card.get()).get('memberParts');
  const withRights = rights => card.update({ memberParts: parts.map(p => (p.label === 'Violins I' ? { ...p, rights } : p)) });
  for (const [label, rights, want] of [
    ['a public-domain part', { c: 'pd', holder: 'Public domain' }, 200],
    ['an owned edition', { c: 'owned', holder: 'Bärenreiter' }, 200],
    ['hire material with no permission', { c: 'hire', holder: 'Boosey & Hawkes' }, 403],
    ['hire material with a permission but no end date', { c: 'hire', holder: 'Boosey & Hawkes', permit: 'letter 1 Dec' }, 403],
    ['hire material whose permission ended yesterday', { c: 'hire', holder: 'Boosey & Hawkes', permit: 'letter 1 Dec', until: '2026-12-19' }, 403],
    ['hire material with a permission through today', { c: 'hire', holder: 'Boosey & Hawkes', permit: 'letter 1 Dec', until: '2026-12-20' }, 200],
    ['an unreadable rights entry', 'junk', 403],
  ]) {
    await withRights(rights);
    const r = await servePart(adminDb, bucket, 'p1', 'members/parts/demo-piece/Violins I v2.pdf', TODAY);
    say(r.status === want && (want === 200) === ('bytes' in r), `memberPart ${want === 200 ? 'serves' : 'refuses'} ${label}`, `got ${r.status}`);
  }
  await card.update({ memberParts: parts });
}
// A librarian adds a part (#reader-addon): the REAL addPart (functions/src/
// partAdd.ts, the replacePart function's X-Part-Add branch minus its HTTP
// wrapper) writes the file and the card, and the player opens it through
// the real servePart. Hire material with no permission is refused, nothing stored.
{
  await adminDb.doc('repertoire/added-piece').set({ title: 'Added', eventIds: ['e1'] });
  const pdf = Buffer.from('%PDF-1.4 added by the librarian');
  const added = await addPart(adminDb, bucket, { pieceId: 'added-piece', label: 'Violins I', rights: { c: 'pd' } }, pdf, 'Lee Librarian', TODAY.today);
  const card = (await adminDb.doc('repertoire/added-piece').get()).data();
  say(added.status === 200 && card.memberParts?.length === 1 && card.memberParts[0].rights?.c === 'pd' && card.updatedBy === 'Lee Librarian',
    'a librarian adds a public-domain part: file stored, part on the card with its rights', `got ${added.status}`);
  const opened = await servePart(adminDb, bucket, 'p1', 'members/parts/added-piece/Violins I.pdf', TODAY);
  say(opened.status === 200 && opened.bytes.toString() === pdf.toString(), 'and the player whose chair it is opens it', `got ${opened.status}`);
  const hire = await addPart(adminDb, bucket, { pieceId: 'added-piece', label: 'Violins II', rights: { c: 'hire', holder: 'Boosey & Hawkes' } }, pdf, 'Lee Librarian', TODAY.today);
  const [there] = await bucket.file('members/parts/added-piece/Violins II.pdf').exists();
  say(hire.status === 400 && !there && (await adminDb.doc('repertoire/added-piece').get()).data().memberParts.length === 1,
    'a hire part with no publisher permission is refused, and nothing is stored', `got ${hire.status}`);
  const again = await addPart(adminDb, bucket, { pieceId: 'added-piece', label: 'Violins I', rights: { c: 'pd' } }, Buffer.from('%PDF-1.4 other'), 'Lee Librarian', TODAY.today);
  const [kept] = await bucket.file('members/parts/added-piece/Violins I.pdf').download();
  say(again.status === 409 && kept.toString() === pdf.toString(), 'a part already posted is never written over by an add', `got ${again.status}`);
}
await adminDb.doc('concertPersonnel/e1').set({ partHolders: [{ pieceId: 'demo-piece', label: 'Violins II', personnelIds: ['p1'] }, { pieceId: 'demo-piece', label: 'Violins I', personnelIds: ['p9'] }] });
say((await servePart(adminDb, bucket, 'p1', 'members/parts/demo-piece/Violins II v2.pdf', TODAY)).status === 200, 'memberPart follows a part change: Violins II given to the player on the concert');
say((await servePart(adminDb, bucket, 'p1', 'members/parts/demo-piece/Violins I v2.pdf', TODAY)).status === 403, 'and Violins I, given to someone else there, is refused');
await adminDb.doc('concertPersonnel/e1').delete();
// Only a concert the player is CALLED to gives parts. The same chair's part on a
// piece only on a concert Ana's contract does not name is refused.
await bucket.file('members/parts/other-piece/Violins I.pdf').save('%PDF-1.4 other');
await adminDb.doc('events/e2').set({ title: 'Spring concert', type: 'Concert', date: '2027-03-06', ensembleIds: ['orch'], pieceIds: ['other-piece'] });
await adminDb.doc('repertoire/other-piece').set({ title: 'Other', eventIds: ['e2'], memberParts: [{ label: 'Violins I', role: 'part', path: 'members/parts/other-piece/Violins I.pdf', sha256: '' }] });
const otherPart = async () => (await servePart(adminDb, bucket, 'p1', 'members/parts/other-piece/Violins I.pdf', TODAY)).status;
say(await otherPart() === 403, 'memberPart refuses the player\'s own chair (Violins I) on a piece only on a concert they are not called to');
await adminDb.doc('contracts/c2').set({ personnelId: 'p1', category: 'chair', status: 'Sent', eventIds: ['e2'] });
say(await otherPart() === 200, 'and hands it over once a contract calls them to that concert');
// A piece is on a concert when EITHER side links them.
await adminDb.doc('events/e2').update({ pieceIds: [] });
say(await otherPart() === 200, 'linked from the piece side only (its eventIds): served');
await adminDb.doc('events/e2').update({ pieceIds: ['other-piece'] });
await adminDb.doc('repertoire/other-piece').update({ eventIds: [] });
say(await otherPart() === 200, 'linked from the program side only (the concert\'s pieceIds): served');
await adminDb.doc('repertoire/other-piece').update({ eventIds: ['e2'] });
// A part change governs ONE concert: Violins I given to someone else on the
// winter concert only stays Ana's for the spring concert.
const demoV1 = async () => (await servePart(adminDb, bucket, 'p1', 'members/parts/demo-piece/Violins I v2.pdf', TODAY)).status;
await adminDb.doc('events/e2').update({ pieceIds: ['other-piece', 'demo-piece'] });
await adminDb.doc('concertPersonnel/e1').set({ partHolders: [{ pieceId: 'demo-piece', label: 'Violins I', personnelIds: ['p9'] }] });
say(await demoV1() === 200, 'Violins I, given to someone else on the winter concert only, is still served for the spring concert');
await adminDb.doc('contracts/c2').delete();
say(await demoV1() === 403, 'and refused once only the winter concert calls her');
await adminDb.doc('concertPersonnel/e1').delete();
await adminDb.doc('events/e2').update({ pieceIds: ['other-piece'] });
// The concertmaster (#concertmaster): a standing mark on the roster row, set
// by the office under the real rules, gives every string book on their calls.
// Ana sits Violin I, seat 3: as a plain Violin 1 player she gets no Viola book.
await bucket.file('members/parts/demo-piece/Viola.pdf').save('%PDF-1.4 viola');
const demoParts = (await adminDb.doc('repertoire/demo-piece').get()).get('memberParts');
await adminDb.doc('repertoire/demo-piece').update({ memberParts: [...demoParts, { label: 'Viola', role: 'part', path: 'members/parts/demo-piece/Viola.pdf', sha256: '' }] });
const demoAs = async path => (await servePart(adminDb, bucket, 'p1', `members/parts/demo-piece/${path}`, TODAY)).status;
say(await demoAs('Viola.pdf') === 403 && await demoAs('Violins II v2.pdf') === 403, 'a plain Violin 1 player\'s memberPart refuses the Viola and Violins II books');
await expect('the player cannot make themself concertmaster', 'deny', () => updateDoc(doc(a, 'personnel', 'p1'), { concertmaster: true }));
await expect('the owner marks the player concertmaster', 'allow', () => updateDoc(doc(o, 'personnel', 'p1'), { concertmaster: true }));
say(await demoAs('Viola.pdf') === 200 && await demoAs('Violins II v2.pdf') === 200 && await demoAs('Violins I v2.pdf') === 200,
  'the concertmaster\'s memberPart serves the Viola book, Violins II and their own Violins I');
say(await demoAs('Score v2.pdf') === 200, 'and the score, to study, as any player called to the piece');
await expect('the owner clears the mark', 'allow', () => updateDoc(doc(o, 'personnel', 'p1'), { concertmaster: deleteField() }));
say(await demoAs('Viola.pdf') === 403, 'mark cleared: the Viola book is refused again');
await adminDb.doc('repertoire/demo-piece').update({ memberParts: demoParts });
const v1At = async (today, now) => (await servePart(adminDb, bucket, 'p1', 'members/parts/demo-piece/Violins I v2.pdf', { today, now })).status;
say(await v1At('2027-01-03', '09:00') === 403, 'a concert already over gives no part');
say(await v1At('2027-01-02', '20:59') === 200 && await v1At('2027-01-02', '21:00') === 403,
  'on the concert\'s day the part is served until it ends by the org\'s clock, then refused, as the page stops listing it');
// A principal ticked on the concert (#section-principal): Flute 2 leads, so the
// usual Flute 1 sits in chair 2 there. memberPart must agree with the page.
await adminDb.doc('personnel/fa').set({ name: 'Flo Ames', instrument: 'Flute', section: 'Flute', seat: 1, status: 'Contracted' });
await adminDb.doc('personnel/fb').set({ name: 'Fay Bell', instrument: 'Flute', section: 'Flute', seat: 2, status: 'Contracted' });
for (const label of ['Flute 1', 'Flute 2']) await bucket.file(`members/parts/flute-piece/${label}.pdf`).save(`%PDF-1.4 ${label}`);
for (const who of ['fa', 'fb']) await adminDb.doc(`contracts/c-${who}`).set({ personnelId: who, category: 'chair', status: 'Signed', eventIds: ['e1'] });
await adminDb.doc('repertoire/flute-piece').set({ title: 'Flutes', eventIds: ['e1'], memberParts: ['Flute 1', 'Flute 2'].map(label => ({ label, role: 'part', path: `members/parts/flute-piece/${label}.pdf`, sha256: '' })) });
const flute = async (who, label) => (await servePart(adminDb, bucket, who, `members/parts/flute-piece/${label}.pdf`, TODAY)).status;
say(await flute('fa', 'Flute 1') === 200 && await flute('fa', 'Flute 2') === 403, 'with no principal ticked, the usual chair 1 gets Flute 1');
await adminDb.doc('concertPersonnel/e1').set({ principals: [{ section: 'Flute', personnelId: 'fb' }] });
say(await flute('fa', 'Flute 2') === 200, 'memberPart hands the usual chair 1, moved by the principal, the part their page lists (Flute 2)');
say(await flute('fa', 'Flute 1') === 403, 'and refuses their usual Flute 1 on that concert');
// #reader-layers (Grant, 2026-12-14): a principal has every part of the section they lead, to mark its Section layer.
say(await flute('fb', 'Flute 1') === 200 && await flute('fb', 'Flute 2') === 200, 'and hands the principal Flute 1, and Flute 2 as the section\'s other part');
// A chair for this concert only (#concert-chair): the usual chair 1 sits in
// chair 2 on e1, and memberPart serves that chair's part, as the page lists it.
await adminDb.doc('concertPersonnel/e1').set({ chairs: [{ personnelId: 'fa', section: 'Flute', seat: 2 }] });
say(await flute('fa', 'Flute 2') === 200 && await flute('fa', 'Flute 1') === 403, 'a chair for this concert only moves the part memberPart serves');
say((await adminDb.doc('personnel/fa').get()).data().seat === 1, 'and their usual chair on the roster stays 1');
await adminDb.doc('concertPersonnel/e1').delete();
// A principal assigns their own section's chairs (#principal-assign): through memberPart's { assign },
// on the real Admin SDK and a real transaction. One chair changes; the player still has no write of their own.
await adminDb.doc('concertPersonnel/e1').set({ principals: [{ section: 'Flute', personnelId: 'fb' }], partHolders: [{ pieceId: 'demo-piece', label: 'Violins I', personnelIds: ['p9'] }] });
const desk = (await principalDesks(adminDb, 'fb', [await adminDb.doc('concertPersonnel/e1').get()], TODAY))[0];
say(desk?.section === 'Flute' && desk.players.map(x => x.id).join() === 'fb,fa', 'the principal\'s desk: the flutists the concert calls, principal first');
say((await principalDesks(adminDb, 'fa', [await adminDb.doc('concertPersonnel/e1').get()], TODAY)).length === 0, 'a player who leads nothing has no desk');
say((await assignChair(adminDb, 'fb', { eventId: 'e1', pieceId: 'flute-piece', label: 'Flute 2', ids: ['fb'] }, TODAY)).status === 200
  && JSON.stringify((await adminDb.doc('concertPersonnel/e1').get()).data().partHolders) === JSON.stringify([{ pieceId: 'demo-piece', label: 'Violins I', personnelIds: ['p9'] }, { pieceId: 'flute-piece', label: 'Flute 2', personnelIds: ['fb'] }]),
  'the principal gives Flute 2 to themself: that one chair is saved, the violins\' change kept');
say(await flute('fa', 'Flute 2') === 403 && await flute('fb', 'Flute 2') === 200, 'and memberPart follows it: the usual Flute 2 is refused it now');
say((await assignChair(adminDb, 'fa', { eventId: 'e1', pieceId: 'flute-piece', label: 'Flute 2', ids: ['fa'] }, TODAY)).status === 403, 'a player who is not the principal is refused');
say((await assignChair(adminDb, 'fb', { eventId: 'e1', pieceId: 'flute-piece', label: 'Flute 2', ids: ['p1'] }, TODAY)).status === 403, 'the principal is refused a player from another section');
say((await assignChair(adminDb, 'fb', { eventId: 'e1', pieceId: 'demo-piece', label: 'Violins I', ids: ['fb'] }, TODAY)).status === 403, 'and another section\'s chair');
say((await assignChair(adminDb, 'fb', { eventId: 'e1', pieceId: 'flute-piece', label: 'Flute 2', ids: null }, TODAY)).status === 200
  && (await adminDb.doc('concertPersonnel/e1').get()).data().partHolders.length === 1, 'back to the usual takes that chair\'s change away');

// Who is at a rehearsal (#rehearsal-panel): its conductor sees names and chairs, nobody else who signs in as a player does.
await adminDb.doc('events/r1').set({ title: 'Rehearsal', type: 'Rehearsal', date: '2026-12-28', startTime: '19:00', ensembleIds: ['orch'] });
await adminDb.doc('events/r0').set({ title: 'Rehearsal', type: 'Rehearsal', date: '2026-12-19', startTime: '19:00', ensembleIds: ['orch'] });
await adminDb.doc('personnel/cond').set({ name: 'Con Ductor', status: 'Contracted', ensembleIds: ['orch'] });
await adminDb.doc('contracts/c-cond').set({ personnelId: 'cond', category: 'podium', position: 'Conductor', status: 'Signed', eventIds: ['e1'], baseRateCents: 99900 });
const room = await rehearsalPlayers(adminDb, 'r1', TODAY, 'cond');
say(room.status === 200 && ['p1', 'fa', 'fb'].every(x => room.players.some(p => p.id === x)) && room.players.findIndex(p => p.id === 'fb') < room.players.findIndex(p => p.id === 'fa'),
  'the conductor sees who the rehearsal calls, the concert\'s principal first', JSON.stringify(room).slice(0, 200));
say(room.status === 200 && room.players.every(p => Object.keys(p).every(k => ['id', 'name', 'preferredName', 'instrument', 'section', 'seat'].includes(k))), 'names and chairs only: no status, fee, note or contact');
say((await rehearsalPlayers(adminDb, 'r1', TODAY, 'p1')).status === 403, 'a player who does not conduct it is refused');
say((await rehearsalPlayers(adminDb, 'r0', TODAY, 'cond')).status === 404 && (await rehearsalPlayers(adminDb, 'nope', TODAY, 'cond')).status === 404, 'a rehearsal that is past, or not there, answers nobody');
await adminDb.doc('contracts/c-fa').update({ status: 'Draft' });
const unsent = await rehearsalPlayers(adminDb, 'r1', TODAY, 'cond'), office = await rehearsalPlayers(adminDb, 'r1', TODAY);
say(unsent.status === 200 && !unsent.players.some(p => p.id === 'fa') && office.status === 200 && office.players.some(p => p.id === 'fa'), 'a contract not sent yet is the office\'s alone to see');
await adminDb.doc('contracts/c-cond').update({ status: 'Draft' });
say((await rehearsalPlayers(adminDb, 'r1', TODAY, 'cond')).status === 403, 'a podium contract not sent yet opens nothing');
for (const path of ['events/r1', 'events/r0', 'personnel/cond', 'contracts/c-cond']) await adminDb.doc(path).delete();
await adminDb.doc('contracts/c-fa').update({ status: 'Signed' });
await adminDb.doc('concertPersonnel/e1').delete();

// ── Staff and visitors on the parts path ──
await expect('a director opens a members-only part', 'allow', () => getBytes(ref(staff.director.st, 'members/parts/demo-piece/Violins I v2.pdf')));
await expect('a director opens every chair\'s part', 'allow', () => getBytes(ref(staff.director.st, 'members/parts/demo-piece/Violins II v2.pdf')));
await expect('an owner opens a part', 'allow', () => getBytes(ref(staff.owner.st, 'members/parts/demo-piece/Violins II v2.pdf')));
await expect('a director lists a piece\'s parts', 'allow', () => listAll(ref(staff.director.st, 'members/parts/demo-piece')));
await expect('a director cannot upload a part from the app (the ingest does, with the Admin SDK)', 'deny', () => uploadString(ref(staff.director.st, 'members/parts/demo-piece/y.pdf'), 'y'));
await expect('an assistant cannot open a members-only part', 'deny', () => getBytes(ref(staff.assistant.st, 'members/parts/demo-piece/Violins I v2.pdf')));
await expect('an assistant cannot list parts', 'deny', () => listAll(ref(staff.assistant.st, 'members/parts/demo-piece')));
const visitor = client('visitor');
await expect('a visitor cannot open a members-only part', 'deny', () => getBytes(ref(visitor.st, 'members/parts/demo-piece/Violins I v2.pdf')));
const stranger = client('stranger');
await google(stranger, 'stranger');
await expect('an unlisted Google account cannot open a members-only part', 'deny', () => getBytes(ref(stranger.st, 'members/parts/demo-piece/Violins I v2.pdf')));

// ── Passwords that must not count ──
// A staff entry with a password the server "set" (made by hand here): refused everywhere.
const staffPw = client('staffpw');
const sp = await createUserWithEmailAndPassword(staffPw.auth, 'pwdirector@orchestra.test', 'correct horse battery');
await adminAuth.updateUser(sp.user.uid, { emailVerified: true });
await adminDb.doc('directors/pwdirector@orchestra.test').set({ roles: ['director'], boundUid: sp.user.uid, boundAt: 1, passwordSet: true });
await sp.user.getIdToken(true);
await expect('a password on a DIRECTOR entry is not honoured (own entry)', 'deny', () => getDoc(doc(staffPw.db, 'directors', 'pwdirector@orchestra.test')));
await expect('a password on a DIRECTOR entry is not honoured (roster)', 'deny', () => getDoc(doc(staffPw.db, 'personnel', 'p1')));
await expect('a password on a DIRECTOR entry is not honoured (Storage)', 'deny', () => getBytes(ref(staffPw.st, 'members/parts/demo-piece/Violins I v2.pdf')));
// A member whose password account the server did not bind.
const rogue = client('rogue');
const rg = await createUserWithEmailAndPassword(rogue.auth, 'bo@orchestra.test', 'correct horse battery');
await adminAuth.updateUser(rg.user.uid, { emailVerified: true });
await adminDb.doc('directors/bo@orchestra.test').set({ ...entry, name: 'Bo', boundUid: 'some-other-account', passwordSet: true });
await rg.user.getIdToken(true);
await expect('a member password account the server did not bind is refused', 'deny', () => getDoc(doc(rogue.db, 'directors', 'bo@orchestra.test')));
await expect('and opens no part', 'deny', () => getBytes(ref(rogue.st, 'members/parts/demo-piece/Violins I v2.pdf')));
await adminDb.doc('directors/bo@orchestra.test').update({ boundUid: rg.user.uid, passwordSet: false });
await expect('a member entry with passwordSet false is refused', 'deny', () => getDoc(doc(rogue.db, 'directors', 'bo@orchestra.test')));

// ── Staff remove a player ──
await expect('a director cannot remove another director', 'deny', () => deleteDoc(doc(d, 'directors', 'owner@orchestra.test')));
// AISO's rules (Grant, 2026-12-14): a sign-in IN USE is the Owner's alone to remove. An Admin who could delete it
// could then invite their own address to that roster row and open the player's page, marks and library.
// The school's rules are unchanged: it has no players.
const OWNER_ONLY = PROJECT.endsWith('-aiso');
if (OWNER_ONLY) {
  // Only the Owner adds an entry for a row that has had a sign-in (Grant, 2026-12-14: "Owner only").
  const MARKED = { roles: ['member'], personnelId: 'p1', name: 'Ana Ruiz' };
  await expect('an Admin reads whether a row has had a sign-in', 'allow', () => getDoc(doc(d, 'memberRows', 'p1')));
  await expect('...but lists none', 'deny', () => getDocs(collection(d, 'memberRows')));
  await expect('...writes none', 'deny', () => setDoc(doc(d, 'memberRows', 'p-new'), {}));
  await expect('...and removes none', 'deny', () => deleteDoc(doc(d, 'memberRows', 'p1')));
  await expect('a player reads none, their own included', 'deny', () => getDoc(doc(a, 'memberRows', 'p1')));
  await expect('an Admin cannot add an entry for a row that has had a sign-in', 'deny', () => setDoc(doc(d, 'directors', 'admin.own@orchestra.test'), MARKED));
  await expect('the Owner can', 'allow', () => setDoc(doc(o, 'directors', 'owner.made@orchestra.test'), MARKED));
  await adminDb.doc('directors/owner.made@orchestra.test').delete();
  await adminDb.doc('personnel/p-never').set({ name: 'Ned Vale', instrument: 'Viola', section: 'Viola', status: 'Contracted' });
  await expect('an Admin still adds one for a row that never had a sign-in', 'allow', () => setDoc(doc(d, 'directors', 'ned@orchestra.test'), { ...MARKED, personnelId: 'p-never', name: 'Ned Vale' }));
  await adminDb.doc('directors/ned@orchestra.test').delete();
  await expect('...never with a roster id that is no document id', 'deny', () => setDoc(doc(d, 'directors', 'slash@orchestra.test'), { ...MARKED, personnelId: 'p1/x' }));
  await expect('an Admin cannot remove a sign-in that is in use (a password)', 'deny', () => deleteDoc(doc(d, 'directors', ANA)));
  say((await adminDb.doc(`directors/${ANA}`).get()).exists, '...so the player keeps it');
  await adminDb.doc('directors/tied@orchestra.test').set({ ...entry, googleSub: 'google-tied', boundUid: 'u-tied', boundAt: 1 });
  await expect('...nor one in use through Google', 'deny', () => deleteDoc(doc(d, 'directors', 'tied@orchestra.test')));
  await adminDb.doc('directors/spare@orchestra.test').set(entry);
  await expect('an Admin still takes back an invitation nobody has used', 'allow', () => deleteDoc(doc(d, 'directors', 'spare@orchestra.test')));
  await expect('the Owner removes one that is in use', 'allow', () => deleteDoc(doc(o, 'directors', 'tied@orchestra.test')));
  await expect('the Owner removes the player', 'allow', () => deleteDoc(doc(o, 'directors', ANA)));
  await expect('with her sign-in removed, an Admin still cannot add one for her row', 'deny', () => setDoc(doc(d, 'directors', 'admin.own@orchestra.test'), MARKED));
} else await expect('a director removes a player', 'allow', () => deleteDoc(doc(d, 'directors', ANA)));
await expect('and the player is out', 'deny', () => getDoc(doc(a, 'directors', ANA)));
await expect('and opens no part', 'deny', () => getBytes(ref(ana.st, 'members/parts/demo-piece/Violins I v2.pdf')));

// ── Staff's Invite: the app's own code (inviteMember) on a staff browser ──
// One player is invited, then at a corrected address (first refused, then
// sent); another is offered that address and a staff one. `send` is the real
// staffSendLink, as the passwordSetup function runs it.
await adminDb.doc('personnel/p8').set({ name: 'Cy Lam', instrument: 'Viola', section: 'Viola', status: 'Contracted' });
await adminDb.doc('personnel/p9').set({ name: 'Di Moss', instrument: 'Cello', section: 'Cello', status: 'Contracted' });
const realSend = async to => { const r = await staffSendLink(deps, to); return r === 'sent' ? { ok: true } : { ok: false, message: `not sent (${r})` }; };
const inviter = (c, who, send = realSend) => ({ db: c.db, user: c.auth.currentUser, self: `${who}@orchestra.test`, name: who, send, track: (_l, w) => w().catch(() => undefined) });
const entryOf = async email => (await adminDb.doc(`directors/${email}`).get()).data();
const mailsTo = async to => (await adminDb.collection('mail').get()).docs.filter(m => m.data().to?.[0] === to).length;
const CY = 'cy@orchestra.test', CY2 = 'cy.lam@orchestra.test';
let said = await inviteMember(inviter(staff.director, 'director'), 'p8', 'Cy Lam', CY);
say(said.startsWith(`Invitation sent to ${CY}.`) && (await entryOf(CY))?.personnelId === 'p8' && await mailsTo(CY) === 1, 'Invite: a first invitation makes the entry and sends the link', said);
said = await inviteMember(inviter(staff.director, 'director', async () => ({ ok: false, message: 'Not sent today.' })), 'p8', 'Cy Lam', CY2);
say(said === 'Not sent today.' && (await entryOf(CY))?.personnelId === 'p8' && (await entryOf(CY2))?.personnelId === 'p8' && await mailsTo(CY2) === 0,
  'Invite: a corrected address whose send is refused leaves the old sign-in working', said);
said = await inviteMember(inviter(staff.director, 'director'), 'p8', 'Cy Lam', CY2);
say(said === `Invitation sent to ${CY2}. The link works for 14 days.` && !(await entryOf(CY)) && (await entryOf(CY2))?.personnelId === 'p8' && await mailsTo(CY2) === 1,
  'Invite again: the corrected address is sent and the old sign-in is removed', said);
// A corrected address while the old sign-in is IN USE: an Admin's invitation goes out, the old sign-in stays
// (AISO's rules refuse the delete), and the words say who can remove it. The Owner's replaces it.
if (OWNER_ONLY) {
  const CY3 = 'c.lam@orchestra.test';
  await adminDb.doc(`directors/${CY2}`).update({ boundUid: 'u-cy', boundAt: 1, passwordSet: true });
  said = await inviteMember(inviter(staff.director, 'director'), 'p8', 'Cy Lam', CY3);
  say(said === `Cy Lam signs in as ${CY2}. Only the Owner can replace a sign-in that is in use. Nothing was changed.`
    && (await entryOf(CY2))?.boundUid === 'u-cy' && !(await entryOf(CY3)) && !(await lastLink(CY3)),
  'Invite by an Admin at a new address: refused before anything is written or sent, and the words say only the Owner replaces it', said);
  said = await inviteMember(inviter(staff.owner, 'owner'), 'p8', 'Cy Lam', CY3);
  say(said === `Invitation sent to ${CY3}. The link works for 14 days.` && !(await entryOf(CY2)), 'Invite by the Owner: the sign-in in use is replaced', said);
  await adminDb.doc(`directors/${CY3}`).delete();
  await adminDb.doc(`directors/${CY2}`).set({ roles: ['member'], personnelId: 'p8', name: 'Cy Lam', invitedAt: 1, invitedBy: 'director' });
  // A row that has had a sign-in, even with none in use now: an Admin's invitation at another address stops
  // before anything is written or sent (Grant, 2026-12-14: "Owner only"); "Invite again" at the address
  // already on file still sends; the Owner's goes.
  await adminDb.doc('memberRows/p8').set({});
  const CY4 = 'cylam@orchestra.test';
  said = await inviteMember(inviter(staff.director, 'director'), 'p8', 'Cy Lam', CY4);
  say(said === 'Cy Lam has signed in to the Hub before. Only the Owner can invite them at another address. Nothing was changed.' && !(await entryOf(CY4)) && !(await lastLink(CY4)),
    'Invite by an Admin for a row that has had a sign-in: refused before anything is written or sent', said);
  said = await inviteMember(inviter(staff.director, 'director', async () => ({ ok: true })), 'p8', 'Cy Lam', CY2);
  say(said.startsWith(`Invitation sent to ${CY2}.`), '...while Invite again at the address already on file still sends', said);
  said = await inviteMember(inviter(staff.owner, 'owner'), 'p8', 'Cy Lam', CY4);
  say(said === `Invitation sent to ${CY4}. The link works for 14 days.` && (await entryOf(CY4))?.personnelId === 'p8', '...and the Owner\'s invitation at another address goes', said);
  await adminDb.doc(`directors/${CY4}`).delete();
  await adminDb.doc(`directors/${CY2}`).set({ roles: ['member'], personnelId: 'p8', name: 'Cy Lam', invitedAt: 1, invitedBy: 'director' });
  await adminDb.doc('memberRows/p8').delete();
}
// The one-off marking of rows set up before the server marked them (scripts/aiso-mark-member-rows.mjs):
// each row with a sign-in in use, once; a row with an invitation nobody used, none; a staff entry, none.
{
  const before = new Set((await adminDb.collection('memberRows').get()).docs.map(x => x.id));
  for (const [id, data] of [
    ['m1@orchestra.test', { roles: ['member'], personnelId: 'pm1', boundUid: 'u-m1', passwordSet: true }],
    ['m1b@orchestra.test', { roles: ['member'], personnelId: 'pm1', boundUid: 'u-m1b', googleSub: 'g-m1b' }],
    ['m2@orchestra.test', { roles: ['member'], personnelId: 'pm2', boundUid: 'u-m2', googleSub: 'g-m2' }],
    ['m3@orchestra.test', { roles: ['member'], personnelId: 'pm3', invitedAt: 1 }],
    ['m4@orchestra.test', { roles: ['librarian'], personnelId: 'pm4', boundUid: 'u-m4' }],
    ['m5@orchestra.test', { roles: ['member'], personnelId: 'pm5/x', boundUid: 'u-m5' }],
    ['m6@orchestra.test', { roles: ['member'], personnelId: 'pm2', invitedAt: 1 }],
  ]) await adminDb.doc(`directors/${id}`).set(data);
  // Rows whose sign-in was removed before the server marked rows: a record of parts handed, marks of the
  // player's own (a page only, no parent doc), a library of their own, and a roster row already deleted (its id
  // can be made again). An office account's own space: not marked.
  for (const id of ['pm6', 'pm7', 'pm8']) await adminDb.doc(`personnel/${id}`).set({ name: id, status: 'Contracted' });
  await adminDb.doc('partFetches/pm6').set({ parts: {} });
  await adminDb.doc('markings/pm7/parts/k/pages/0').set({ strokes: '[]' });
  await adminDb.doc('library/pm8').set({ at: 1 });
  await adminDb.doc('markings/staff:u1/parts/k/pages/0').set({ strokes: '[]' });
  await adminDb.doc('partFetches/gone-row').set({ parts: {} });
  const got = await markAll(adminDb);
  const now = new Set((await adminDb.collection('memberRows').get()).docs.map(x => x.id));
  const added = [...now].filter(x => !before.has(x)).sort().join(',');
  const mine = added.split(',').filter(x => x.startsWith('pm') || x.startsWith('staff') || x === 'gone-row').join(',');
  say(mine === 'gone-row,pm1,pm2,pm6,pm7,pm8' && got.doubled === 1 && got.unused === 1 && (await adminDb.doc('directors/m6@orchestra.test').get()).exists,
    'the one-off marking marks each row with a sign-in in use or used once, counts the doubled and the unused, and deletes nothing', `${added} ${JSON.stringify(got)}`);
  say(JSON.stringify(await markAll(adminDb)) === JSON.stringify(got), '...and run again changes nothing');
  for (const id of ['m1', 'm1b', 'm2', 'm3', 'm4', 'm5', 'm6']) await adminDb.doc(`directors/${id}@orchestra.test`).delete();
  for (const id of ['pm1', 'pm2', 'pm6', 'pm7', 'pm8', 'gone-row']) { await adminDb.doc(`memberRows/${id}`).delete(); await adminDb.doc(`personnel/${id}`).delete().catch(() => {}); }
  for (const p of ['partFetches/pm6', 'markings/pm7/parts/k/pages/0', 'library/pm8', 'markings/staff:u1/parts/k/pages/0', 'partFetches/gone-row']) await adminDb.doc(p).delete();
}
said = await inviteMember(inviter(staff.director, 'director'), 'p9', 'Di Moss', CY2);
say(said === 'That address is already another player\'s sign-in. Give each player their own email.' && (await entryOf(CY2))?.personnelId === 'p8' && await mailsTo(CY2) === 1,
  'Invite: an address another player signs in with is refused, and nothing is written or sent', said);
said = await inviteMember(inviter(staff.director, 'director'), 'p9', 'Di Moss', 'assistant@orchestra.test');
say(said === 'Could not save the invitation. Try again.' && JSON.stringify((await entryOf('assistant@orchestra.test'))?.roles) === '["assistant"]' && await mailsTo('assistant@orchestra.test') === 0,
  'Invite by a director on a staff address: the staff entry reads as none, and the rules refuse the write over it', said);
said = await inviteMember(inviter(staff.owner, 'owner'), 'p9', 'Di Moss', 'assistant@orchestra.test');
say(said.startsWith('That address signs in as staff') && await mailsTo('assistant@orchestra.test') === 0, 'Invite by the owner on a staff address: refused before any write', said);
said = await inviteMember({ ...inviter(staff.director, 'director'), self: 'owner@orchestra.test' }, 'p9', 'Di Moss', 'di@orchestra.test');
say(said === CONFIRM_FIRST && !(await entryOf('di@orchestra.test')), 'Invite: a sign-in its own entry does not name invites nobody', said);

for (const c of [ana, staffPw, rogue, stranger, visitor, ...Object.values(staff)]) { await signOut(c.auth).catch(() => {}); await terminate(c.db); }
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
