#!/usr/bin/env node
/**
 * Synced page turns (#reader-longtail, docs/reader-longtail.md), asked on the
 * emulators against AISO's GENERATED rules, with the app's own doc (turns.ts):
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore \
 *     --project demo-turns "node scripts/turns.emulator-check.mjs"
 *
 * Who: a player leads and follows only on a part the server handed them
 * (partFetches, which no client writes), Owner, Admin and Librarian accounts
 * on every posted part (the Personnel Manager cannot open one, so not them).
 * A player who was never handed the file cannot read, list or write its
 * leads; a follower cannot write as the leader, under the leader's name, or
 * over the leader's doc. A file of one's own library keeps its lead inside
 * that library (library/{owner}/turns/{fileId}), which only its owner reads
 * or writes: not another player, not the office. An archived player gets
 * nothing. Project ids must start with demo-. Everything here is made up.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, signInWithEmailAndPassword, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, deleteDoc, collection, collectionGroup, terminate } from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { markKey, staffOwnerId } from '../src/director/member/markings.ts';
import { leadDoc, leadsPath, leads, ownLeadAt } from '../src/director/member/turns.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-turns';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
const admin = initializeAdminApp({ projectId: PROJECT });
const adminDb = getAdminFirestore(admin);
const adminAuth = getAdminAuth(admin);

let failed = 0, asked = 0;
const say = (ok, label, detail = '') => { asked++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`); };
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
const PASSWORD = 'correct horse battery';
async function player(who, personnelId, name) {
  const c = client(who);
  const email = `${who}@orchestra.test`;
  const { user } = await createUserWithEmailAndPassword(c.auth, email, PASSWORD);
  await adminAuth.updateUser(user.uid, { emailVerified: true });
  await adminDb.doc(`directors/${email}`).set({ roles: ['member'], personnelId, name, boundUid: user.uid, boundAt: 1, passwordSet: true });
  await user.getIdToken(true);
  return Object.assign(c, { uid: user.uid, id: personnelId, name });
}
async function staffer(who, roles, name) {
  const c = client(who);
  const { user } = await signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true })));
  await adminDb.doc(`directors/${who}@orchestra.test`).set({ email: `${who}@orchestra.test`, name, roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
  return Object.assign(c, { uid: user.uid, id: staffOwnerId(user.uid), name });
}

for (const [id, name] of [['p1', 'Ana Ruiz'], ['p2', 'Ben Okoye'], ['p3', 'Cy Lund'], ['p4', 'Di Marsh']]) {
  await adminDb.doc(`personnel/${id}`).set({ name, section: 'Flute', status: 'Contracted' });
}
const ana = await player('ana', 'p1', 'Ana Ruiz');
const ben = await player('ben', 'p2', 'Ben Okoye');
const cy = await player('cy', 'p3', 'Cy Lund');
const di = await player('di', 'p4', 'Di Marsh');
// Ana's second device: the same account, signed in again.
const ana2 = client('ana2');
await signInWithEmailAndPassword(ana2.auth, 'ana@orchestra.test', PASSWORD);
const owner = await staffer('owner', ['owner'], 'The Owner');
const librarian = await staffer('librarian', ['librarian'], 'The Librarian');
const chaperone = await staffer('chaperone', ['chaperone'], 'A Chaperone');
const personnel = await staffer('personnel', ['personnel'], 'The Personnel Manager');
const visitor = client('visitor');
const stranger = client('stranger');
await signInWithCredential(stranger.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-stranger', email: 'stranger@elsewhere.test', email_verified: true })));

const FLUTE1 = 'members/parts/pc/Flute 1.pdf', FLUTE2 = 'members/parts/pc/Flute 2.pdf';
const K1 = await markKey(FLUTE1), K2 = await markKey(FLUTE2);
// The server handed Flute 1 to Ana and Ben (stand partners), Flute 2 to Cy. Di has been handed nothing.
const handed = (pid, entries) => adminDb.doc(`partFetches/${pid}`).set({ parts: Object.fromEntries(entries.map(([k, path]) => [k, { path, at: 1 }])) });
await handed('p1', [[K1, FLUTE1]]);
await handed('p2', [[K1, FLUTE1]]);
await handed('p3', [[K2, FLUTE2]]);

const lead = (c, key, leader) => doc(c.db, leadsPath(key), leader);
const turn = (c, key, page, o = {}) => setDoc(lead(c, key, o.as ?? c.id), { ...leadDoc(page, o.at ?? Date.now(), o.name ?? c.name), ...o.extra });
ana2.id = 'p1'; ana2.name = 'Ana Ruiz';

// ═══ Leading ═══
await expect('a player leads on a part the server handed them', 'allow', () => turn(ana, K1, 1));
await expect('...and turns', 'allow', () => turn(ana, K1, 2));
await expect('their second device may lead in their place', 'allow', () => turn(ana2, K1, 3));
await expect('the leader reads their own lead', 'allow', () => getDoc(lead(ana, K1, 'p1')));

// ═══ Following: only someone who may open that file ═══
await expect('the stand partner reads the lead', 'allow', () => getDoc(lead(ben, K1, 'p1')));
{
  const snap = await getDocs(collection(ben.db, leadsPath(K1)));
  const got = leads(new Map([[FLUTE1, new Map(snap.docs.map(d => [d.id, d.data()]))]]), Date.now());
  say(got.length === 1 && got[0].leader === 'p1' && got[0].page === 3 && got[0].name === 'Ana Ruiz', 'the stand partner lists who leads: Ana, on page 3', JSON.stringify(got));
}
await expect('the Owner reads a lead on a posted part', 'allow', () => getDoc(lead(owner, K1, 'p1')));
await expect('the Librarian lists them', 'allow', () => getDocs(collection(librarian.db, leadsPath(K1))));
await expect('a player handed another part cannot read it', 'deny', () => getDoc(lead(cy, K1, 'p1')));
await expect('...or list it', 'deny', () => getDocs(collection(cy.db, leadsPath(K1))));
await expect('a player handed nothing cannot read it', 'deny', () => getDoc(lead(di, K1, 'p1')));
await expect('...or list it', 'deny', () => getDocs(collection(di.db, leadsPath(K1))));
await expect('nobody sweeps every lead in the Hub', 'deny', () => getDocs(collectionGroup(ben.db, 'leads')));
await expect('not even the Owner', 'deny', () => getDocs(collectionGroup(owner.db, 'leads')));
await expect('a chaperone reads none', 'deny', () => getDoc(lead(chaperone, K1, 'p1')));
await expect('the Personnel Manager, who cannot open a posted part, reads none', 'deny', () => getDoc(lead(personnel, K1, 'p1')));
await expect('...or list them', 'deny', () => getDocs(collection(personnel.db, leadsPath(K1))));
await expect('a visitor reads none', 'deny', () => getDoc(lead(visitor, K1, 'p1')));
await expect('a stranger with a Google account reads none', 'deny', () => getDoc(lead(stranger, K1, 'p1')));
await expect('the turns of a part have no doc of their own to read', 'deny', () => getDoc(doc(ben.db, 'turns', K1)));
await expect('...or to write', 'deny', () => setDoc(doc(ben.db, 'turns', K1), { page: 1 }));

// ═══ Nobody writes as the leader ═══
await expect('a follower cannot write over the leader\'s doc', 'deny', () => turn(ben, K1, 9, { as: 'p1', name: 'Ana Ruiz' }));
await expect('...or under their own name on it', 'deny', () => turn(ben, K1, 9, { as: 'p1' }));
await expect('...or delete it', 'deny', () => deleteDoc(lead(ben, K1, 'p1')));
await expect('a player cannot lead under another name', 'deny', () => turn(ben, K1, 1, { name: 'Ana Ruiz' }));
await expect('...or under no name', 'deny', () => turn(ben, K1, 1, { name: '' }));
await expect('the stand partner leads under their own', 'allow', () => turn(ben, K1, 4));
say((await getDoc(lead(ana, K1, 'p1'))).get('page') === 3, 'and the first leader\'s doc is as they left it');
await expect('a player cannot lead on a part they were not handed', 'deny', () => turn(cy, K1, 1));
await expect('a player handed nothing cannot lead', 'deny', () => turn(di, K1, 1));
await expect('a chaperone cannot lead', 'deny', () => turn(chaperone, K1, 1));
await expect('the Personnel Manager cannot lead', 'deny', () => turn(personnel, K1, 1));
await expect('a visitor cannot lead', 'deny', () => setDoc(lead(visitor, K1, 'p1'), leadDoc(1, Date.now(), 'Ana Ruiz')));
await expect('no roster id opens a staff space', 'deny', () => turn(ben, K1, 1, { as: owner.id }));

// ═══ The doc ═══
await expect('a time in the future is refused', 'deny', () => turn(ana, K1, 1, { at: Date.now() + 3600000 }));
await expect('a page that is not a whole number is refused', 'deny', () => setDoc(lead(ana, K1, 'p1'), { page: 1.5, at: Date.now(), name: 'Ana Ruiz' }));
await expect('page 0 is refused', 'deny', () => setDoc(lead(ana, K1, 'p1'), { page: 0, at: Date.now(), name: 'Ana Ruiz' }));
await expect('an extra field is refused', 'deny', () => turn(ana, K1, 1, { extra: { note: 'hello everyone' } }));
await expect('a key that is not a part key is refused', 'deny', () => turn(ana, 'not-a-key', 1));
await expect('a lead with no name field is refused', 'deny', () => setDoc(lead(ana, K1, 'p1'), { page: 1, at: Date.now() }));

// ═══ Office staff: every posted part ═══
await expect('the Owner leads on a posted part (a score on a second device)', 'allow', () => turn(owner, K2, 1));
await expect('...and their doc is read by the player with that part', 'allow', () => getDoc(lead(cy, K2, owner.id)));
await expect('the Owner cannot lead as another account', 'deny', () => turn(owner, K2, 1, { as: librarian.id }));
// An office account may rename itself (directorEditAllowed): a name of any length must not reach every follower.
await adminDb.doc('directors/librarian@orchestra.test').update({ name: 'x'.repeat(121) });
await expect('a lead under a name over 120 letters is refused', 'deny', () => turn(librarian, K2, 1, { name: 'x'.repeat(121) }));
await adminDb.doc('directors/librarian@orchestra.test').update({ name: 'The Librarian' });
await expect('...and taken again under a name of ordinary length', 'allow', () => turn(librarian, K2, 1));

// ═══ A file of one's own library: its lead stays in that library ═══
const FILE = 'a1B2c3D4e5F6g7H8i9J0';
const MINE = `members/library/p4/${FILE}`, KM = await markKey(MINE);
const [mineAt, mineId] = ownLeadAt(MINE, KM, 'p4');
say(mineAt === 'library/p4/turns' && mineId === FILE, 'the app keeps a library file\'s lead in its owner\'s library', `${mineAt}/${mineId}`);
const own = (c, owner, file = FILE) => doc(c.db, `library/${owner}/turns`, file);
await expect('a player handed nothing leads on a file of their own library', 'allow', () => setDoc(own(di, 'p4'), leadDoc(2, Date.now(), 'Di Marsh')));
await expect('...and reads it back (their second device)', 'allow', () => getDoc(own(di, 'p4')));
await expect('...and lists their own', 'allow', () => getDocs(collection(di.db, 'library/p4/turns')));
await expect('another player cannot read it', 'deny', () => getDoc(own(ana, 'p4')));
await expect('...or list it', 'deny', () => getDocs(collection(ana.db, 'library/p4/turns')));
await expect('...or write it', 'deny', () => setDoc(own(ana, 'p4'), leadDoc(1, Date.now(), 'Ana Ruiz')));
await expect('...or delete it', 'deny', () => deleteDoc(own(ana, 'p4')));
await expect('the Owner cannot read it: a player\'s library is theirs alone', 'deny', () => getDoc(own(owner, 'p4')));
await expect('...nor the Librarian list it', 'deny', () => getDocs(collection(librarian.db, 'library/p4/turns')));
await expect('nobody sweeps every library\'s leads', 'deny', () => getDocs(collectionGroup(owner.db, 'turns')));
await expect('the library file\'s key opens nothing among the parts\' leads', 'deny', () => turn(di, KM, 2));
// (A doc under one's own id is one's own to read under any key; with no way to write it there, it is never there.)
say(!(await getDoc(lead(di, KM, 'p4'))).exists(), '...so nothing is there under their own id');
await expect('a file id of the wrong shape is refused', 'deny', () => setDoc(own(di, 'p4', 'short'), leadDoc(1, Date.now(), 'Di Marsh')));
await expect('an extra field is refused there too', 'deny', () => setDoc(own(di, 'p4'), { ...leadDoc(1, Date.now(), 'Di Marsh'), file: FILE }));
await expect('...and another name', 'deny', () => setDoc(own(di, 'p4'), leadDoc(1, Date.now(), 'Ana Ruiz')));
await expect('staff lead on their own library file', 'allow', () => setDoc(own(owner, owner.id), leadDoc(1, Date.now(), 'The Owner')));
await expect('...which another staff member cannot read', 'deny', () => getDoc(own(librarian, owner.id)));

// ═══ Stopping ═══
await expect('a leader deletes their lead at Stop', 'allow', () => deleteDoc(lead(ana, K1, 'p1')));
say(!(await getDoc(lead(ben, K1, 'p1'))).exists(), 'and it is gone for the follower');
await expect('a player handed nothing deletes their own library lead', 'allow', () => deleteDoc(own(di, 'p4')));

// ═══ A player taken off the roster ═══
await adminDb.doc('personnel/p2').update({ status: 'Inactive' });
await expect('an archived player reads no lead', 'deny', () => getDoc(lead(ben, K1, 'p2')));
await expect('...and leads nothing', 'deny', () => turn(ben, K1, 5));
await expect('...not on a file of their own library either', 'deny', () => setDoc(own(ben, 'p2'), leadDoc(1, Date.now(), 'Ben Okoye')));
await adminDb.doc('partFetches/p3').delete();
await expect('with the record of the hand-over gone, the part\'s leads are closed again', 'deny', () => getDoc(lead(cy, K2, owner.id)));

for (const c of [ana, ana2, ben, cy, di, owner, librarian, chaperone, personnel, visitor, stranger]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} of ${asked} FAILED` : `all ${asked} pass`);
process.exit(failed ? 1 : 0);
