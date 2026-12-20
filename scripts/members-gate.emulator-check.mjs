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
 * No upload at all to the school's coursework paths (exam videos and the
 * pieces of a large one), asked with the same anchors in place.
 *
 * The Owner's logs (#login-history, #activity-log): a player's own activity
 * entry, in the shape the app sends, is recorded; every entry's text is
 * bounded.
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

// No coursework uploads here, signed in or not (gate-rules.mjs, Storage).
const stPost = (who, p, type) => fetch(`http://${ST_HOST}/v0/b/${BUCKET}/o?name=${encodeURIComponent(p)}`, {
  method: 'POST', headers: { ...hdr(who), 'Content-Type': type }, body: 'x',
}).then(r => r.status);
for (const who of ['nobody', 'stranger', 'player', 'owner']) {
  await expect(`${who} uploads an exam video`, 'deny', stPost(who, `submissions/a1/s1/${who}.mp4`, 'video/mp4'));
  await expect(`${who} uploads a piece of an exam video`, 'deny', stPost(who, `submissions-parts/a1/s1/${who}/0`, 'application/octet-stream'));
}

// An app-issue report's screenshot (#app-issue): only the account that sent
// the report, only an app issue that says it carries one, a picture, once;
// only the office reads it.
await adminDb.doc('memberRequests/shot1').set({ personnelId: 'p1', kind: 'appIssue', uid: player.uid, shot: true, status: 'pending' });
await adminDb.doc('memberRequests/shot2').set({ personnelId: 'p1', kind: 'appIssue', uid: player.uid, shot: false, status: 'pending' });
await adminDb.doc('memberRequests/shot3').set({ personnelId: 'p1', kind: 'part', uid: player.uid, shot: true, status: 'pending' });
await adminDb.doc('memberRequests/shot4').set({ personnelId: 'p1', kind: 'appIssue', uid: player.uid, shot: true, status: 'approved' });
for (const who of ['nobody', 'stranger', 'owner']) {
  await expect(`${who} uploads a player's screenshot`, 'deny', stPost(who, 'memberRequestShots/shot1/shot', 'image/png'));
}
await expect('the player uploads a screenshot that is not a picture', 'deny', stPost('player', 'memberRequestShots/shot1/shot', 'text/html'));
await expect('the player uploads under another name', 'deny', stPost('player', 'memberRequestShots/shot1/other', 'image/png'));
await expect('the player uploads to a report that said no screenshot', 'deny', stPost('player', 'memberRequestShots/shot2/shot', 'image/png'));
await expect('the player uploads to a sheet music request', 'deny', stPost('player', 'memberRequestShots/shot3/shot', 'image/png'));
await expect('the player uploads to an answered report', 'deny', stPost('player', 'memberRequestShots/shot4/shot', 'image/png'));
await expect('the player uploads to a report that does not exist', 'deny', stPost('player', 'memberRequestShots/ghost/shot', 'image/png'));
await expect('the player uploads their screenshot', 'allow', stPost('player', 'memberRequestShots/shot1/shot', 'image/png'));
await expect('the player cannot replace it', 'deny', stPost('player', 'memberRequestShots/shot1/shot', 'image/jpeg'));
const shotGet = who => fetch(`http://${ST_HOST}/v0/b/${BUCKET}/o/${encodeURIComponent('memberRequestShots/shot1/shot')}?alt=media`, { headers: hdr(who) }).then(r => r.status);
for (const [who, want] of [['nobody', 'deny'], ['stranger', 'deny'], ['player', 'deny'], ['owner', 'allow']]) {
  await expect(`${who} opens the screenshot`, want, shotGet(who));
}

// The Owner's logs. The player's entry is the app's own (recordActivity).
const log = (who, c, data) => fsCreate(who, c, { email: `${who}@orchestra.test`, role: who === 'player' ? 'member' : 'owner', at: 1, ...data });
await expect('player records opening their page', 'allow', log('player', 'activityLog', { action: 'member.open' }));
await expect('player records opening a part', 'allow', log('player', 'activityLog', { action: 'part.open', detail: 'Symphony No. 5: Flute 1', name: 'Ana Ruiz' }));
await expect('player cannot log as staff', 'deny', log('player', 'activityLog', { action: 'member.open', role: 'director' }));
await expect('player cannot log under another address', 'deny', log('player', 'activityLog', { action: 'member.open', email: 'owner@orchestra.test' }));
await expect('nobody logs as a player', 'deny', log('nobody', 'activityLog', { action: 'member.open', role: 'member' }));
await expect('owner records an action', 'allow', log('owner', 'activityLog', { action: 'personnel.view', detail: 'x'.repeat(500), name: 'x'.repeat(300) }));
await expect('owner leaves a sign-in receipt', 'allow', log('owner', 'loginEvents', { name: 'x'.repeat(300) }));
await expect('owner records a 500-character detail written with accents', 'allow', log('owner', 'activityLog', { action: 'personnel.view', detail: '\u00e9'.repeat(500) }));
await expect('owner cannot log as a player', 'deny', log('owner', 'activityLog', { action: 'member.open', role: 'member' }));
for (const [what, bad] of [['a 501-character detail', { detail: 'x'.repeat(501) }], ['a detail that is not text', { detail: 5 }],
  ['a 301-character name', { name: 'x'.repeat(301) }], ['a 101-character action', { action: 'x'.repeat(101) }], ['an empty action', { action: '' }]]) {
  await expect(`owner cannot log ${what}`, 'deny', log('owner', 'activityLog', { action: 'personnel.view', ...bad }));
}
await expect('player cannot log a 501-character detail', 'deny', log('player', 'activityLog', { action: 'part.open', detail: 'x'.repeat(501) }));
await expect('owner cannot leave a sign-in receipt with a 301-character name', 'deny', log('owner', 'loginEvents', { name: 'x'.repeat(301) }));
await expect('owner cannot leave a sign-in receipt with a name that is not text', 'deny', log('owner', 'loginEvents', { name: 5 }));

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
