#!/usr/bin/env node
/**
 * The field-trip "Arrived" ticks (#trip-arrivals) and the "Going home with a
 * parent" ticks (#trip-pickups), asked on the emulator. Both collections
 * answer the same questions, so every answer below is asked of each.
 * `tripArrivals/{formId}_{studentId}`: a chaperone, or staff who run
 * sign-ups, may read, tick (create) and untick (delete). Nobody may update.
 * The doc must carry exactly formId, studentId, arrivedAt, byEmail (a pick-up
 * carries markedAt in place of arrivedAt); its id
 * must be its own two ids; both must exist; byEmail must be the signer.
 * Everyone else (a classroom teacher, an assistant without sign-ups, an
 * unlisted Google account, nobody signed in) gets nothing. A wrong answer
 * exits 1. Everything here is made up. Run from the repo root:
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.json --only auth,firestore \
 *     --project demo-trip-arrivals "node scripts/trip-arrivals.emulator-check.mjs"
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, terminate,
} from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-trip-arrivals';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
const adminDb = getAdminFirestore(initializeAdminApp({ projectId: PROJECT }));

let failed = 0;
const say = (ok, label, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`); };
const code = e => e?.code ?? String(e);
async function expect(label, want, fn) {
  try { await fn(); say(want === 'allow', label, `wanted ${want}, got allow`); }
  catch (e) { say(want === 'deny' && /permission-denied|PERMISSION_DENIED/i.test(code(e)), label, `wanted ${want}, got ${code(e)}`); }
}

const apps = [];
function client(name) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, ...FS_HOST.split(':').map((v, i) => (i ? Number(v) : v)));
  return { auth, db };
}
const emailOf = who => `${who}@school.test`;
const google = (c, who) => signInWithCredential(c.auth, GoogleAuthProvider.credential(
  JSON.stringify({ sub: `google-${who}`, email: emailOf(who), email_verified: true })));

// Listed people, each on a bound Google account (as bindGoogle leaves them).
const ROLES = {
  chaperone: ['chaperone'], director: ['director'], teacher: ['teacher'],
  classroom: ['classroom'], assistant: ['assistant'],
};
const c = {};
for (const [who, roles] of Object.entries(ROLES)) {
  c[who] = client(who);
  const { user } = await google(c[who], who);
  await adminDb.doc(`directors/${emailOf(who)}`).set({ email: emailOf(who), roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
}
c.stranger = client('stranger');
await google(c.stranger, 'stranger'); // a Google account that is on no list
c.nobody = client('nobody');           // not signed in at all

await adminDb.doc('signupForms/trip').set({ title: 'Fillmore', formKind: 'permission', createdAt: 1 });
for (const s of ['s1', 's2', 's3']) await adminDb.doc(`students/${s}`).set({ name: `Student ${s}` });

// The collection under test and the name of its time field; battery() is run for each.
let COLL = 'tripArrivals';
let KEY = 'arrivedAt';
const tick = (who, sid, over = {}) => ({ formId: 'trip', studentId: sid, [KEY]: Date.now(), byEmail: emailOf(who), ...over });
const ref = (who, id) => doc(c[who].db, COLL, id);
const listFor = who => getDocs(query(collection(c[who].db, COLL), where('formId', '==', 'trip')));

// ── Control: every listed account really is signed in and honoured, so a
// "deny" below is the tripArrivals rule speaking, not a broken sign-in. ──
for (const who of Object.keys(ROLES)) {
  await expect(`control: ${who} reads their own directors entry`, 'allow', () => getDoc(doc(c[who].db, 'directors', emailOf(who))));
}
await expect('control: classroom teacher reads students (a known role)', 'allow', () => getDocs(collection(c.classroom.db, 'students')));

async function battery(tag) {
  // ── A chaperone ticks, reads, unticks ──
  await expect(tag + 'chaperone ticks a student', 'allow', () => setDoc(ref('chaperone', 'trip_s1'), tick('chaperone', 's1')));
  await expect(tag + 'chaperone reads the head count', 'allow', () => listFor('chaperone'));
  await expect(tag + 'chaperone cannot edit a tick (no update)', 'deny', () => updateDoc(ref('chaperone', 'trip_s1'), { [KEY]: Date.now() }));
  await expect(tag + 'chaperone cannot tick over an existing tick (that is an update)', 'deny', () => setDoc(ref('chaperone', 'trip_s1'), tick('chaperone', 's1')));
  await expect(tag + 'chaperone unticks', 'allow', () => deleteDoc(ref('chaperone', 'trip_s1')));
  say(!(await adminDb.doc(`${COLL}/trip_s1`).get()).exists, tag + 'the untick really deleted it');
  await expect(tag + 'chaperone ticks again after unticking', 'allow', () => setDoc(ref('chaperone', 'trip_s1'), tick('chaperone', 's1')));

  // ── Staff who run sign-ups ──
  await expect(tag + 'director reads', 'allow', () => listFor('director'));
  await expect(tag + 'director ticks', 'allow', () => setDoc(ref('director', 'trip_s2'), tick('director', 's2')));
  await expect(tag + 'director unticks another person\'s tick', 'allow', () => deleteDoc(ref('director', 'trip_s1')));
  await expect(tag + 'applied teacher reads (runs sign-ups)', 'allow', () => listFor('teacher'));

  // ── Everyone else ──
  for (const who of ['classroom', 'assistant', 'stranger', 'nobody']) {
    await expect(tag + `${who} cannot read`, 'deny', () => listFor(who));
    await expect(tag + `${who} cannot read one tick`, 'deny', () => getDoc(ref(who, 'trip_s2')));
    await expect(tag + `${who} cannot tick`, 'deny', () => setDoc(ref(who, 'trip_s3'), tick(who, 's3')));
    await expect(tag + `${who} cannot untick`, 'deny', () => deleteDoc(ref(who, 'trip_s2')));
  }

  // ── Shape ──
  const bad = {
    'an extra key': ['trip_s3', tick('chaperone', 's3', { note: 'x' })],
    'a missing key': ['trip_s3', (({ [KEY]: _t, ...r }) => r)(tick('chaperone', 's3'))],
    'an id that is not its own two ids': ['trip_s1', tick('chaperone', 's3')],
    'an id in the other order': ['s3_trip', tick('chaperone', 's3')],
    'a form that does not exist': ['nope_s3', tick('chaperone', 's3', { formId: 'nope' })],
    'a student that does not exist': ['trip_ghost', tick('chaperone', 'ghost')],
    'someone else\'s email': ['trip_s3', tick('chaperone', 's3', { byEmail: emailOf('director') })],
    'a time a week ago': ['trip_s3', tick('chaperone', 's3', { [KEY]: Date.now() - 7 * 86400000 })],
    'a time tomorrow': ['trip_s3', tick('chaperone', 's3', { [KEY]: Date.now() + 86400000 })],
    'a time that is not a number': ['trip_s3', tick('chaperone', 's3', { [KEY]: 'now' })],
    // The other collection's time field is not this one's.
    'the other collection\'s time field': ['trip_s3', (({ [KEY]: t, ...r }) => ({ ...r, [KEY === 'arrivedAt' ? 'markedAt' : 'arrivedAt']: t }))(tick('chaperone', 's3'))],
  };
  for (const [label, [id, data]] of Object.entries(bad)) {
    await expect(tag + `refused: ${label}`, 'deny', () => setDoc(ref('chaperone', id), data));
  }
}

// Twice: with the Google-tie switch off, and ON (#google-binding). ON is the
// costliest evaluation; a rules expression limit shows up as a deny there.
for (const [coll, key] of [['tripArrivals', 'arrivedAt'], ['tripPickups', 'markedAt']]) {
  COLL = coll; KEY = key;
  await adminDb.doc('serverConfig/signIn').delete();
  for (const d of (await adminDb.collection(COLL).get()).docs) await d.ref.delete();
  await battery(`[${coll}, switch off] `);
  for (const d of (await adminDb.collection(COLL).get()).docs) await d.ref.delete();
  await adminDb.doc('serverConfig/signIn').set({ googleTieRequired: true });
  await battery(`[${coll}, switch on] `);
}

for (const a of apps) { await terminate(getFirestore(a)).catch(() => {}); await deleteApp(a).catch(() => {}); }
console.log(failed ? `${failed} wrong answer(s)` : 'all answers as expected');
process.exit(failed ? 1 : 0);
