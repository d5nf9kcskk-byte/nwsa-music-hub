#!/usr/bin/env node
/**
 * `studentIdMoves` (#student-ids), asked on the emulator: anyone reads (the
 * feed generator runs signed out), nobody writes from a client, not even the
 * Owner. Only the migration's Admin SDK writes it. A wrong answer exits 1.
 * Everything here is made up. Run from the repo root:
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.json --only auth,firestore \
 *     --project demo-student-id-moves "node scripts/student-id-moves.emulator-check.mjs"
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, terminate } from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-student-id-moves';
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

const c = { owner: client('owner'), nobody: client('nobody') };
const { user } = await signInWithCredential(c.owner.auth, GoogleAuthProvider.credential(
  JSON.stringify({ sub: 'google-owner', email: emailOf('owner'), email_verified: true })));
await adminDb.doc(`directors/${emailOf('owner')}`).set({ email: emailOf('owner'), role: 'owner', googleSub: 'google-owner', boundUid: user.uid, boundAt: 1 });
await adminDb.doc('studentIdMoves/doe-jane-q').set({ newId: 'aB3dE5fG7hI9jK1lM3nO', movedAt: 1 });

await expect('control: owner reads their own directors entry', 'allow', () => getDoc(doc(c.owner.db, 'directors', emailOf('owner'))));
await expect('control: owner writes students (staff)', 'allow', () => setDoc(doc(c.owner.db, 'students', 'x'), { name: 'X' }));

for (const who of ['nobody', 'owner']) {
  const ref = id => doc(c[who].db, 'studentIdMoves', id);
  await expect(`${who} reads a move`, 'allow', () => getDoc(ref('doe-jane-q')));
  await expect(`${who} lists moves`, 'allow', () => getDocs(collection(c[who].db, 'studentIdMoves')));
  await expect(`${who} cannot create a move`, 'deny', () => setDoc(ref('roe-john'), { newId: 'zzzzzzzzzzzzzzzzzzzz', movedAt: 2 }));
  await expect(`${who} cannot repoint a move`, 'deny', () => updateDoc(ref('doe-jane-q'), { newId: 'zzzzzzzzzzzzzzzzzzzz' }));
  await expect(`${who} cannot delete a move`, 'deny', () => deleteDoc(ref('doe-jane-q')));
}

for (const a of apps) { await terminate(getFirestore(a)).catch(() => {}); await deleteApp(a).catch(() => {}); }
console.log(failed ? `${failed} wrong answer(s)` : 'all answers as expected');
process.exit(failed ? 1 : 0);
