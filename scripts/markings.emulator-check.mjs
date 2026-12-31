#!/usr/bin/env node
/**
 * Players' marks on parts (#reader-markings), asked on the emulators against
 * AISO's GENERATED rules, with the app's own writes (markings.ts):
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore \
 *     --project demo-markings "node scripts/markings.emulator-check.mjs"
 *
 * Who: a player reads and writes only their own marks; another player, a
 * visitor, a stranger and every staff role get nothing of theirs; Owner,
 * Admin, Personnel and Librarian keep their own under staff:<uid>; an
 * archived or removed player gets nothing. What: a page doc is exactly
 * { sha256, strokes }, at most 3000 strokes, under a 40-hex part key and a
 * page number. Sync: two devices of one player each add a stroke and both
 * stay; an erase is a tombstone; a stroke made offline lands when the signal
 * returns. Project ids must start with demo-. Everything here is made up.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, signInWithEmailAndPassword, GoogleAuthProvider,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, deleteDoc, deleteField, collection, collectionGroup, terminate,
  disableNetwork, enableNetwork, onSnapshot,
} from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import {
  decodePts, encodePts, liveStrokes, makeStamp, makeStroke, markKey, pageDocId, pagesPath, pageWrite, staffOwnerId,
} from '../src/director/member/markings.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-markings';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
const admin = initializeAdminApp({ projectId: PROJECT });
const adminDb = getAdminFirestore(admin);
const adminAuth = getAdminAuth(admin);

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
const PASSWORD = 'correct horse battery';
async function player(who, personnelId) {
  const c = client(who);
  const email = `${who}@orchestra.test`;
  const { user } = await createUserWithEmailAndPassword(c.auth, email, PASSWORD);
  await adminAuth.updateUser(user.uid, { emailVerified: true });
  await adminDb.doc(`directors/${email}`).set({ roles: ['member'], personnelId, name: who, boundUid: user.uid, boundAt: 1, passwordSet: true });
  await user.getIdToken(true);
  return Object.assign(c, { uid: user.uid });
}
async function staffer(who, roles) {
  const c = client(who);
  const { user } = await signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true })));
  await adminDb.doc(`directors/${who}@orchestra.test`).set({ email: `${who}@orchestra.test`, roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
  return Object.assign(c, { uid: user.uid });
}

for (const [id, name] of [['p1', 'Ana Ruiz'], ['p2', 'Ben Okoye'], ['p3', 'Cy Lund']]) {
  await adminDb.doc(`personnel/${id}`).set({ name, section: 'Flute', status: 'Contracted' });
}
const ana = await player('ana', 'p1');
const ben = await player('ben', 'p2');
const cy = await player('cy', 'p3');
// Ana's second device: the same account, signed in again.
const ana2 = client('ana2');
await signInWithEmailAndPassword(ana2.auth, 'ana@orchestra.test', PASSWORD);
const owner = await staffer('owner', ['owner']);
const librarian = await staffer('librarian', ['librarian']);
const director = await staffer('director', ['director']);
const payroll = await staffer('payroll', ['personnel']);
// On the list, with a role that opens no staff screen.
const chaperone = await staffer('chaperone', ['chaperone']);
const visitor = client('visitor');
// Signed in with Google, on no list at all.
const stranger = client('stranger');
{
  const { user } = await signInWithCredential(stranger.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-stranger', email: 'stranger@elsewhere.test', email_verified: true })));
  stranger.uid = user.uid;
}

const KEY = await markKey('members/parts/pc/Flute 1.pdf');
const SHA = 'a'.repeat(64);
const pageOf = (c, ownerId, page = 1, spill = '', key = KEY) => doc(c.db, pagesPath(ownerId, key), pageDocId(page, spill));
const stroke = (t, xy = [72, 72, 144, 100, 200, 90]) => makeStroke('pen', 'k', xy, t);
/** The reader's one write (markStore.ts): pageWrite, merged. `sha: null` leaves sha256 alone. */
const write = (c, ownerId, patch, o = {}) => setDoc(pageOf(c, ownerId, o.page, o.spill, o.key),
  pageWrite(patch, deleteField(), o.sha === null ? undefined : o.sha ?? SHA), { merge: true });
const strokesOf = async (c, ownerId) => (await getDoc(pageOf(c, ownerId))).get('strokes') ?? {};

// ═══ The owner ═══
await expect('a player draws on their own part', 'allow', () => write(ana, 'p1', { s1: stroke(1) }));
await expect('a player reads their own page', 'allow', () => getDoc(pageOf(ana, 'p1')));
await expect('a player lists their own part\'s pages', 'allow', () => getDocs(collection(ana.db, pagesPath('p1', KEY))));
await expect('the spill doc takes a stroke', 'allow', () => write(ana, 'p1', { s9: stroke(9) }, { spill: 'b' }));

// ═══ Two devices, one player ═══
await expect('the second device adds its own stroke', 'allow', () => write(ana2, 'p1', { s2: stroke(2) }));
{
  const got = liveStrokes(await strokesOf(ana, 'p1')).map(([id]) => id).join();
  say(got === 's1,s2', 'both devices\' strokes are on the page', `got ${got}`);
}
await expect('the first device erases its stroke (a tombstone)', 'allow', () => write(ana, 'p1', { s1: { x: Date.now() } }, { sha: null }));
{
  const all = await strokesOf(ana2, 'p1');
  say(liveStrokes(all).map(([id]) => id).join() === 's2' && typeof all.s1?.x === 'number' && all.s1.pts === stroke(1).pts,
    'the other device sees it erased, and the stroke is still in the doc');
}
await expect('undo brings it back', 'allow', () => write(ana, 'p1', { s1: { x: null } }, { sha: null }));
say(liveStrokes(await strokesOf(ana2, 'p1')).map(([id]) => id).join() === 's1,s2', 'the erased stroke is back on both devices');
await expect('Keep on a new copy writes sha256 alone', 'allow', () => write(ana, 'p1', {}, { sha: 'b'.repeat(64) }));
{
  const page = await getDoc(pageOf(ana2, 'p1'));
  say(page.get('sha256') === 'b'.repeat(64) && liveStrokes(page.get('strokes')).length === 2, 'Keep moves the page to the new copy and every stroke stays');
}
// Offline: the second device draws with no signal, the first erases meanwhile.
await disableNetwork(ana2.db);
const queued = write(ana2, 'p1', { s3: stroke(3) });
await expect('the first device erases while the second is offline', 'allow', () => write(ana, 'p1', { s2: { x: Date.now() } }, { sha: null }));
{
  // The offline device already shows its own stroke, from its queue.
  const local = await new Promise(res => { const off = onSnapshot(pageOf(ana2, 'p1'), { includeMetadataChanges: true }, s => { if (s.get('strokes')?.s3) { off(); res(s); } }); });
  say(local.metadata.hasPendingWrites && !!local.get('strokes').s3, 'a stroke drawn offline shows at once on that device');
}
await enableNetwork(ana2.db);
await expect('the offline stroke uploads when the signal returns', 'allow', () => queued);
say(liveStrokes(await strokesOf(ana, 'p1')).map(([id]) => id).join() === 's1,s3', 'after sync: the offline stroke landed and the erase held');

// ═══ Nobody else ═══
for (const [who, c] of [['another player', ben], ['a visitor', visitor], ['a signed-in stranger', stranger], ['the owner (staff)', owner],
  ['an admin', director], ['the personnel role', payroll], ['a librarian', librarian], ['a chaperone', chaperone]]) {
  await expect(`${who} cannot read a player's page`, 'deny', () => getDoc(pageOf(c, 'p1')));
  await expect(`${who} cannot list a player's pages`, 'deny', () => getDocs(collection(c.db, pagesPath('p1', KEY))));
  await expect(`${who} cannot draw on a player's page`, 'deny', () => write(c, 'p1', { z1: stroke(1) }));
  await expect(`${who} cannot erase a player's stroke`, 'deny', () => write(c, 'p1', { s1: { x: 5 } }, { sha: null }));
}
await expect('a player cannot start a page for another player', 'deny', () => write(ben, 'p1', { z: stroke(1) }, { page: 7 }));

// ═══ Staff: their own marks, under their own account ═══
await expect('the owner marks a score under their own account', 'allow', () => write(owner, staffOwnerId(owner.uid), { s1: stroke(1) }));
await expect('the owner reads it back', 'allow', () => getDoc(pageOf(owner, staffOwnerId(owner.uid))));
await expect('a librarian marks under their own account', 'allow', () => write(librarian, staffOwnerId(librarian.uid), { s1: stroke(1) }));
await expect('a librarian cannot read the owner\'s marks', 'deny', () => getDoc(pageOf(librarian, staffOwnerId(owner.uid))));
await expect('staff cannot write under another staff account', 'deny', () => write(librarian, staffOwnerId(owner.uid), { z: stroke(1) }));
await expect('a player cannot read staff marks', 'deny', () => getDoc(pageOf(ana, staffOwnerId(owner.uid))));
await expect('a player has no staff space, even under their own uid', 'deny', () => write(ana, staffOwnerId(ana.uid), { z: stroke(1) }));
await expect('staff have no space under a bare uid', 'deny', () => write(owner, owner.uid, { z: stroke(1) }));
await expect('a player cannot read a staff space under their own uid', 'deny', () => getDoc(pageOf(ana, staffOwnerId(ana.uid))));
await expect('an admin marks under their own account', 'allow', () => write(director, staffOwnerId(director.uid), { s1: stroke(1) }));
await expect('the personnel role marks under its own account', 'allow', () => write(payroll, staffOwnerId(payroll.uid), { s1: stroke(1) }));
await expect('a role with no staff screen has no space', 'deny', () => write(chaperone, staffOwnerId(chaperone.uid), { z: stroke(1) }));
await expect('a signed-in stranger has no space', 'deny', () => write(stranger, staffOwnerId(stranger.uid), { z: stroke(1) }));
await expect('staff cannot delete their own page', 'deny', () => deleteDoc(pageOf(owner, staffOwnerId(owner.uid))));
await expect('staff cannot delete a player\'s page', 'deny', () => deleteDoc(pageOf(owner, 'p1')));
// A roster id made to look like a staff space opens nothing (the rows are written here as the server would).
{
  const fakeId = staffOwnerId(librarian.uid);
  await adminDb.doc(`personnel/${fakeId}`).set({ name: 'Not A Player', section: 'Flute', status: 'Contracted' });
  const dan = await player('dan', fakeId);
  await expect('a roster id "staff:<uid>" cannot read that staff member\'s marks', 'deny', () => getDoc(pageOf(dan, fakeId)));
  await expect('...nor write there', 'deny', () => write(dan, fakeId, { z: stroke(1) }));
  await terminate(dan.db);
}

// ═══ Only the pages are there to read ═══
for (const [who, c] of [['the player', ana], ['the owner (staff)', owner]]) {
  await expect(`${who} reads nothing at markings/<owner>`, 'deny', () => getDoc(doc(c.db, 'markings', 'p1')));
  await expect(`${who} cannot list the owners`, 'deny', () => getDocs(collection(c.db, 'markings')));
  // The player's own settings docs live there since #reader-layers (layers.emulator-check.mjs); staff still get nothing.
  await expect(`${who} ${c === ana ? 'lists their own parts (their settings)' : 'cannot list a player\'s parts'}`, c === ana ? 'allow' : 'deny', () => getDocs(collection(c.db, 'markings/p1/parts')));
  await expect(`${who} cannot read every page at once`, 'deny', () => getDocs(collectionGroup(c.db, 'pages')));
  await expect(`${who} cannot read every part at once`, 'deny', () => getDocs(collectionGroup(c.db, 'parts')));
}

// ═══ Shape ═══
// How a person has set the reader up (#reader-setup): their sign-in account's alone, whichever screen opened it.
const setupOf = (c, uid = c.uid) => doc(c.db, 'readerSetup', uid);
for (const [who, c] of [['a player', ana], ['the owner', owner], ['a librarian', librarian]]) {
  await expect(`${who} reads their setup before there is one`, 'allow', () => getDoc(setupOf(c)));
  await expect(`${who} keeps their setup`, 'allow', () => setDoc(setupOf(c), { v: '{"pens":[1,[]]}' }));
  await expect(`${who} reads it back`, 'allow', () => getDoc(setupOf(c)));
}
await expect('a player\'s second device reads the same setup', 'allow', () => getDoc(setupOf(ana2, ana.uid)));
for (const [who, c] of [['another player', ben], ['the owner', owner], ['a librarian', librarian], ['a visitor', visitor], ['a stranger', stranger]]) {
  await expect(`${who} cannot read a player's setup`, 'deny', () => getDoc(setupOf(c, ana.uid)));
  await expect(`${who} cannot write a player's setup`, 'deny', () => setDoc(setupOf(c, ana.uid), { v: '{}' }));
}
await expect('a stranger has no setup to read', 'deny', () => getDoc(setupOf(stranger)));
await expect('nobody lists the setups', 'deny', () => getDocs(collection(owner.db, 'readerSetup')));
await expect('nobody deletes a setup', 'deny', () => deleteDoc(setupOf(ana)));
await expect('a setup is one text', 'deny', () => setDoc(setupOf(ana), { v: { pens: [] } }));
await expect('...and nothing beside it', 'deny', () => setDoc(setupOf(ana), { v: '{}', note: 'x' }));
await expect('...of 60,000 characters at most', 'deny', () => setDoc(setupOf(ana), { v: 'x'.repeat(60001) }));
await expect('...and that many fit', 'allow', () => setDoc(setupOf(ana), { v: 'x'.repeat(60000) }));

await expect('no key beyond sha256 and strokes', 'deny', () => setDoc(pageOf(ana, 'p1', 2), { sha256: SHA, strokes: {}, note: 'x' }));
await expect('sha256 must be there', 'deny', () => setDoc(pageOf(ana, 'p1', 2), { strokes: {} }));
await expect('sha256 is a short string', 'deny', () => setDoc(pageOf(ana, 'p1', 2), { sha256: 'a'.repeat(65), strokes: {} }));
await expect('sha256 is a string', 'deny', () => setDoc(pageOf(ana, 'p1', 2), { sha256: 5, strokes: {} }));
await expect('strokes is a map', 'deny', () => setDoc(pageOf(ana, 'p1', 2), { sha256: SHA, strokes: 'lots' }));
await expect('strokes must be there', 'deny', () => setDoc(pageOf(ana, 'p1', 2), { sha256: SHA }));
const many = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`m${i}`, { t: i }]));
await expect('1500 strokes fit', 'allow', () => setDoc(pageOf(ana, 'p1', 2), { sha256: SHA, strokes: many(1500) }));
await expect('one more does not', 'deny', () => write(ana, 'p1', { extra: stroke(1) }, { page: 2 }));
await expect('a full page still takes an erase', 'allow', () => write(ana, 'p1', { m0: { x: 1 } }, { page: 2, sha: null }));
// Which piece and part the marks are on, in words.
const named = (c, extra, page = 4) => setDoc(pageOf(c, 'p1', page), { ...pageWrite({ n1: stroke(1) }, deleteField(), SHA, { path: 'members/parts/pc/Flute 1.pdf', part: 'Flute 1' }), ...extra }, { merge: true });
await expect('a page may say its path and part', 'allow', () => named(ana, {}));
await expect('...the path a short string', 'deny', () => named(ana, { path: 'x'.repeat(501) }));
await expect('...and a string', 'deny', () => named(ana, { path: 5 }));
await expect('...the part a short string', 'deny', () => named(ana, { part: 'x'.repeat(201) }));
say((await getDoc(pageOf(ana, 'p1', 4))).get('part') === 'Flute 1', 'the path and part are kept with the marks');
// A heavily marked page: 600 real strokes on one page, as the reader writes
// them (one merge each), then one erase. The emulator does not apply
// Firestore's per-document index limits; markings.selfcheck.ts does that sum.
{
  const xy = i => [72 + (i % 40) * 10, 72 + Math.floor(i / 40) * 12, 80 + (i % 40) * 10, 78 + Math.floor(i / 40) * 12, 86 + (i % 40) * 10, 72 + Math.floor(i / 40) * 12];
  let refused = 0;
  for (let i = 0; i < 600; i += 50) {
    await Promise.all(Array.from({ length: 50 }, (_, j) => write(ana, 'p1', { [`h${i + j}`]: stroke(i + j, xy(i + j)) }, { page: 5 }).catch(() => { refused++; })));
  }
  await write(ana, 'p1', { h0: { x: 9 } }, { page: 5, sha: null }).catch(() => { refused++; });
  const got = (await getDoc(pageOf(ana, 'p1', 5))).get('strokes') ?? {};
  say(refused === 0 && Object.keys(got).length === 600 && got.h0?.x === 9 && got.h599?.pts === stroke(599, xy(599)).pts,
    '600 strokes on one page all save and come back, and one erases', `${Object.keys(got).length} kept, ${refused} refused`);
}
// Stamps (#reader-stamps): one entry each in the same map, through the same
// write. Two devices of one player: place, move, erase, and a move against an erase.
{
  const at = async (c, id) => { const s = (await getDoc(pageOf(c, 'p1', 6))).get('strokes')?.[id]; return s && [s.g, ...decodePts(s.pts), s.x ?? null]; };
  await expect('a player places a stamp', 'allow', () => write(ana, 'p1', { t1: makeStamp('mf', 'k', 100, 200, 1) }, { page: 6 }));
  await expect('the second device places another', 'allow', () => write(ana2, 'p1', { t2: makeStamp('down', 'r', 300, 80, 2) }, { page: 6, sha: null }));
  await expect('the second device moves the first one', 'allow', () => write(ana2, 'p1', { t1: { pts: encodePts([150, 250]) } }, { page: 6, sha: null }));
  say(JSON.stringify(await at(ana, 't1')) === JSON.stringify(['mf', 150, 250, null]) && JSON.stringify(await at(ana, 't2')) === JSON.stringify(['down', 300, 80, null]),
    'both stamps are on both devices, the moved one in its new place');
  // The first device moves it again while the second erases it: both writes land, on different fields.
  await Promise.all([write(ana, 'p1', { t1: { pts: encodePts([400, 400]) } }, { page: 6, sha: null }), write(ana2, 'p1', { t1: { x: 77 } }, { page: 6, sha: null })]);
  say(JSON.stringify(await at(ana2, 't1')) === JSON.stringify(['mf', 400, 400, 77]), 'a move and an erase from two devices both land: erased, where it was moved to');
  const live = liveStrokes((await getDoc(pageOf(ana, 'p1', 6))).get('strokes')).map(([id]) => id).join();
  say(live === 't2', 'the erased stamp no longer draws; the other does');
  await expect('undo brings the stamp back', 'allow', () => write(ana, 'p1', { t1: { x: null } }, { page: 6, sha: null }));
  say(JSON.stringify(await at(ana2, 't1')) === JSON.stringify(['mf', 400, 400, null]), 'the stamp is back on both devices');
  await expect('a stranger cannot place a stamp on a player\'s page', 'deny', () => write(ben, 'p1', { t9: makeStamp('f', 'k', 1, 1, 9) }, { page: 6 }));
}
await expect('the part key is 40 hex', 'deny', () => write(ana, 'p1', { s: stroke(1) }, { key: 'members-parts-flute' }));
await expect('...and lower case', 'deny', () => write(ana, 'p1', { s: stroke(1) }, { key: KEY.toUpperCase() }));
for (const bad of ['0', 'x', '1c', '01', '12345', '1bb', 'b']) {
  await expect(`no page "${bad}"`, 'deny', () => setDoc(doc(ana.db, pagesPath('p1', KEY), bad), { sha256: SHA, strokes: {} }));
}
await expect('page 9999b is the last', 'allow', () => write(ana, 'p1', { s: stroke(1) }, { page: 9999, spill: 'b' }));
await expect('nothing at markings/<owner> itself', 'deny', () => setDoc(doc(ana.db, 'markings', 'p1'), { a: 1 }));
await expect('nothing at the part itself', 'deny', () => setDoc(doc(ana.db, `markings/p1/parts/${KEY}`), { a: 1 }));
await expect('a player cannot delete a page', 'deny', () => deleteDoc(pageOf(ana, 'p1')));

// ═══ An archived player (#roster-ended) ═══
await expect('a player on the roster draws', 'allow', () => write(cy, 'p3', { s1: stroke(1) }));
await adminDb.doc('personnel/p3').update({ status: 'Inactive' });
await expect('an archived player cannot read their marks', 'deny', () => getDoc(pageOf(cy, 'p3')));
await expect('an archived player cannot draw', 'deny', () => write(cy, 'p3', { s2: stroke(2) }));
await adminDb.doc('personnel/p3').update({ status: 'Contracted' });
await expect('back on the roster, the marks are still there', 'allow', async () => {
  if (!(await strokesOf(cy, 'p3')).s1) throw new Error('marks gone');
});

// ═══ A player taken off the roster, or whose sign-in is removed ═══
await expect('a player on the roster draws (2)', 'allow', () => write(ben, 'p2', { s1: stroke(1) }));
await adminDb.doc('personnel/p2').delete();
await expect('with the roster row gone, the marks cannot be read', 'deny', () => getDoc(pageOf(ben, 'p2')));
await expect('...or added to', 'deny', () => write(ben, 'p2', { s2: stroke(2) }));
await adminDb.doc('directors/cy@orchestra.test').delete();
await expect('with the sign-in entry gone, the marks cannot be read', 'deny', () => getDoc(pageOf(cy, 'p3')));

for (const c of [ana, ana2, ben, cy, owner, librarian, director, payroll, chaperone, visitor, stranger]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
