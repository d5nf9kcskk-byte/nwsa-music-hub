/**
 * The AISO members-only rules (#members-gate), asked on the emulators. Runs
 * against the GENERATED firestore.aiso.rules / storage.aiso.rules:
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore,storage \
 *     --project demo-members-gate "node scripts/members-gate.emulator-check.mjs"
 *
 * The world (no sign-in) and a stranger's Google account are refused what
 * used to be public; a bound player (password) and the owner (Google) read it.
 * The same goes for the writes the school takes with no sign-in: the
 * office's contact form and a response to an open form need an honoured
 * sign-in, and calendarViews (no feeds for AISO) is staff only. So do the
 * student-anchored creates (a sign-up time slot, an absence report, a copy
 * request, a video submission, an online test), asked here with every anchor
 * they need in place, so the sign-in is the only thing that can refuse them.
 *
 * An archived player (#roster-ended): once their roster row is Inactive, or
 * gone, the same player gets nothing a stranger does not, and still reads
 * their own entry, so the page can say why.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider, signInWithEmailAndPassword } from 'firebase/auth';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-members-gate';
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
const uid = {};
const client = who => {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT }, who);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  return auth;
};
for (const who of ['owner', 'stranger']) {
  const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true }));
  const { user } = await signInWithCredential(client(who), cred);
  token[who] = await user.getIdToken();
  uid[who] = user.uid;
}
// Bound, as the live Owner is after the Google confirm (Storage asks for it).
await adminDb.doc('directors/owner@orchestra.test').set({ email: 'owner@orchestra.test', roles: ['owner'], boundUid: uid.owner, googleSub: 'google-owner' });
// A player as passwordSetup leaves them: verified, password set, entry bound.
const player = await getAdminAuth(admin).createUser({ email: 'player@orchestra.test', password: 'pw-123456', emailVerified: true });
await adminDb.doc('directors/player@orchestra.test').set({ roles: ['member'], personnelId: 'p1', boundUid: player.uid, passwordSet: true });
await adminDb.doc('personnel/p1').set({ name: 'Ruiz, Ana', status: 'Contracted' });
token.player = await (await signInWithEmailAndPassword(client('player'), 'player@orchestra.test', 'pw-123456')).user.getIdToken();

const PUBLIC = ['events', 'repertoire', 'announcements', 'ensembles', 'documents', 'signupForms', 'locations'];
for (const c of PUBLIC) await adminDb.doc(`${c}/x1`).set({ title: 'rehearsal' });
await getAdminStorage(admin).bucket(BUCKET).file('documents/part.pdf').save('%PDF-1.4');

const hdr = who => (token[who] ? { Authorization: `Bearer ${token[who]}` } : {});
const fsGet = (who, path) => fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents${path}`, { headers: hdr(who) }).then(r => r.status);
const fsList = (who, c) => fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents:runQuery`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...hdr(who) },
  body: JSON.stringify({ structuredQuery: { from: [{ collectionId: c }] } }),
}).then(r => r.status);
const stGet = who => fetch(`http://${ST_HOST}/v0/b/${BUCKET}/o/${encodeURIComponent('documents/part.pdf')}?alt=media`, { headers: hdr(who) }).then(r => r.status);

let failed = 0;
const expect = async (label, want, got) => {
  const status = await got;
  const ok = want === 'allow' ? status === 200 : status === 403 || status === 401;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} (wanted ${want}, got ${status})`);
};

for (const [who, want] of [['nobody', 'deny'], ['stranger', 'deny'], ['player', 'allow'], ['owner', 'allow']]) {
  for (const c of PUBLIC) {
    await expect(`${who} reads ${c}`, want, fsGet(who, `/${c}/x1`));
    await expect(`${who} lists ${c}`, want, fsList(who, c));
  }
  await expect(`${who} downloads a document file`, want, stGet(who));
}

// The no-sign-in writes (gate-rules.mjs step 6). Each create carries the
// exact shape the school accepts from anyone, so only the sign-in decides.
await adminDb.doc('signupForms/open1').set({ title: 'Info', audienceMode: 'open', closed: false });
const rest = v => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(rest) } } : { stringValue: v };
let n = 0;
const fsCreate = (who, c, data, id = `w${++n}`) => fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${c}?documentId=${id}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...hdr(who) },
  body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, rest(v)])) }),
}).then(r => r.status);
const contact = () => ({ parentName: 'Ana Ruiz', email: 'ana@elsewhere.test', topic: 'other', message: 'A message for the office.', submittedAt: 1, status: 'new' });
const response = () => ({ formId: 'open1', studentName: 'Ana Ruiz', grade: '', submittedAt: 1, status: 'submitted' });
const view = () => ({ ensembleIds: [], school: true, types: [], label: 'x', updatedAt: 1 });
for (const [who, contactWant, viewWant] of [['nobody', 'deny', 'deny'], ['stranger', 'deny', 'deny'], ['player', 'allow', 'deny'], ['owner', 'allow', 'allow']]) {
  await expect(`${who} sends the office's contact form`, contactWant, fsCreate(who, 'parentMessages', contact()));
  await expect(`${who} answers an open form`, contactWant, fsCreate(who, 'signupResponses', response()));
  await expect(`${who} registers a calendar view`, viewWant, fsCreate(who, 'calendarViews', view()));
}

// The student-anchored creates. A real student in a real group, an open
// groups sign-up, and an assignment taking both videos and an online test.
await adminDb.doc('students/s1').set({ name: 'Ana Ruiz', ensembleIds: ['e1'] });
await adminDb.doc('studentsPublic/s1').set({ name: 'Ana Ruiz', ensembleIds: ['e1'] });
await adminDb.doc('ensembles/e1').set({ name: 'Orchestra' });
await adminDb.doc('signupForms/g1').set({ title: 'Times', audienceMode: 'groups', closed: false });
await adminDb.doc('assignments/a1').set({ title: 'Exam', ensembleIds: ['e1'], acceptsVideoSubmissions: true, acceptsQuizSubmissions: true });
const anchored = slot => [
  ['books a sign-up time', 'signupSlotBookings', { formId: 'g1', questionId: 'q1', slotIndex: slot, slotLabel: 'Mon 4pm', studentId: 's1', studentName: 'Ana Ruiz', submittedAt: 1 }, `g1__q1__${slot}`],
  ['reports an absence', 'plannedAbsences', { studentId: 's1', studentName: 'Ana Ruiz', date: '2026-12-14', reason: 'Ill', submittedAt: 1, status: 'pending' }],
  ['asks for a music copy', 'copyRequests', { studentId: 's1', studentName: 'Ana Ruiz', ensembleId: 'e1', pieceTitle: 'Symphony', part: 'Violin 1', reason: 'lost', submittedAt: 1, status: 'new' }],
  ['submits a video', 'assignmentSubmissions', { assignmentId: 'a1', studentId: 's1', studentName: 'Ana Ruiz', status: 'submitted', videoUrl: 'https://video.test/v.mp4', videoDurationSeconds: 0, fileName: 'v.mp4', fileSize: 10, submittedAt: 1 }],
  ['sends an online test', 'quizSubmissions', { assignmentId: 'a1', studentId: 's1', studentName: 'Ana Ruiz', answersJson: '{}', submittedAt: 1, status: 'submitted' }],
];
let slot = 0;
for (const [who, want] of [['nobody', 'deny'], ['stranger', 'deny'], ['player', 'allow'], ['owner', 'allow']]) {
  for (const [what, c, data, id] of anchored(slot++)) await expect(`${who} ${what}`, want, fsCreate(who, c, data, id));
}

// ── An archived player (#roster-ended) ─────────────────────────────────────
for (const [state, set] of [['Inactive', () => adminDb.doc('personnel/p1').update({ status: 'Inactive' })], ['gone', () => adminDb.doc('personnel/p1').delete()]]) {
  await set();
  for (const c of PUBLIC) await expect(`an archived player (row ${state}) reads ${c}`, 'deny', fsGet('player', `/${c}/x1`));
  await expect(`an archived player (row ${state}) downloads a document file`, 'deny', stGet('player'));
  await expect(`an archived player (row ${state}) sends the office's contact form`, 'deny', fsCreate('player', 'parentMessages', contact()));
  await expect(`an archived player (row ${state}) still reads their own entry`, 'allow', fsGet('player', '/directors/player@orchestra.test'));
  await expect(`the owner is not affected (row ${state})`, 'allow', fsGet('owner', '/events/x1'));
}
await adminDb.doc('personnel/p1').set({ name: 'Ruiz, Ana', status: 'SubList' });
await expect('back on the roster (Sub list): the player reads again', 'allow', fsGet('player', '/events/x1'));
await expect('and downloads again', 'allow', stGet('player'));

for (const a of apps) await deleteApp(a);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
