#!/usr/bin/env node
/**
 * Shared layers on parts (#reader-layers; docs/reader-layers.md), asked on
 * the emulators against AISO's GENERATED rules, with the app's own model
 * (layers.ts, markings.ts):
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore \
 *     --project demo-layers "node scripts/layers.emulator-check.mjs"
 *
 * Who writes: an Owner, Admin or Librarian the Orchestra layer, under
 * staff:<own uid>; a player the Section layer, under their own roster id,
 * only while the part's writers list (the server's) names them. Nobody
 * writes under another id, adds themself to the list, or deletes. Who
 * reads: every honoured sign-in; no visitor, stranger or archived player.
 * A draft is private marks. A Send replaces a page whole; two writers'
 * pages both stand. The settings doc is its owner's alone. Project ids must
 * start with demo-. Everything here is made up.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, deleteDoc, deleteField, collection, terminate, writeBatch,
} from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore, Timestamp } from 'firebase-admin/firestore';
import { makeStamp, makeStroke, markKey, pageDocId, pagesPath, pageWrite, staffOwnerId } from '../src/director/member/markings.ts';
import {
  changedPages, draftLive, draftPath, layerDocId, layerHas, layerPagesPath, layerSends, layerStrokes, logDoc, publishedPage,
} from '../src/director/member/layers.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-layers';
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
  return Object.assign(c, { uid: user.uid, pid: personnelId });
}
async function staffer(who, roles) {
  const c = client(who);
  const { user } = await signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true })));
  await adminDb.doc(`directors/${who}@orchestra.test`).set({ email: `${who}@orchestra.test`, roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
  return Object.assign(c, { uid: user.uid, pid: staffOwnerId(user.uid) });
}

for (const [id, name] of [['p1', 'Ana Ruiz'], ['p2', 'Ben Okoye'], ['p3', 'Cy Lund'], ['p4', 'Dee Marsh']]) {
  await adminDb.doc(`personnel/${id}`).set({ name, section: 'Violin 2', status: 'Contracted' });
}
const ana = await player('ana', 'p1'); // the principal: on the writers list
const ben = await player('ben', 'p2'); // the same section, not a writer
const cy = await player('cy', 'p3');   // a writer who is archived below
const dee = await player('dee', 'p4'); // a writer whose time ran out
const owner = await staffer('owner', ['owner']);
const librarian = await staffer('librarian', ['librarian']);
const director = await staffer('director', ['director']);
const payroll = await staffer('payroll', ['personnel']);
const visitor = client('visitor');
const stranger = client('stranger');
await signInWithCredential(stranger.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-stranger', email: 'stranger@elsewhere.test', email_verified: true })));

const PATH = 'members/parts/pc/Violin 2.pdf';
const KEY = await markKey(PATH);
const KEY2 = await markKey('members/parts/pc/Viola.pdf'); // a part with no writers list at all
const SHA = 'a'.repeat(64);
const DAY = 24 * 60 * 60 * 1000;
// The server's list (the memberPart function writes it; here, the Admin SDK as it would).
await adminDb.doc(`partLayers/${KEY}`).set({ path: PATH, writers: {
  p1: Timestamp.fromMillis(Date.now() + 2 * DAY), p3: Timestamp.fromMillis(Date.now() + 2 * DAY), p4: Timestamp.fromMillis(Date.now() - DAY),
} });

const stroke = (t, xy = [72, 72, 144, 100, 200, 90]) => makeStroke('pen', 'k', xy, t);
const live = n => Array.from({ length: n }, (_, i) => [`s${i}`, stroke(i + 1)]);
const pageDoc = (c, kind, page, by = c.pid, key = KEY) => doc(c.db, layerPagesPath(key), layerDocId(kind, page, by));
/** One page of a Send, as the reader writes it: the whole doc, no merge. */
const publish = (c, kind, page, marks = live(2), o = {}) =>
  setDoc(pageDoc(c, kind, page, o.by, o.key), { ...publishedPage(kind, o.by ?? c.pid, page, SHA, marks, Date.now(), PATH).doc, ...o.extra });
const readAll = async (c, key = KEY) => new Map((await getDocs(collection(c.db, layerPagesPath(key)))).docs.map(d => [d.id, d.data()]));

// ═══ The Orchestra layer: Owner, Admin, Librarian ═══
await expect('a librarian publishes an Orchestra page', 'allow', () => publish(librarian, 'o', 1));
await expect('the owner publishes an Orchestra page', 'allow', () => publish(owner, 'o', 1));
await expect('an admin publishes an Orchestra page', 'allow', () => publish(director, 'o', 2));
await expect('the personnel role does not', 'deny', () => publish(payroll, 'o', 1));
await expect('a player does not, under a staff id made from their own uid', 'deny', () => publish(ana, 'o', 1, live(1), { by: staffOwnerId(ana.uid) }));
await expect('a player does not, under their roster id', 'deny', () => publish(ana, 'o', 1));
await expect('a librarian cannot publish under the owner\'s id', 'deny', () => publish(librarian, 'o', 3, live(1), { by: owner.pid }));
await expect('...or overwrite the owner\'s page', 'deny', () => setDoc(pageDoc(librarian, 'o', 1, owner.pid), publishedPage('o', librarian.pid, 1, SHA, live(1), 1).doc));
await expect('staff have no Section layer', 'deny', () => publish(owner, 's', 1));
await expect('...not under a player\'s id either', 'deny', () => publish(owner, 's', 1, live(1), { by: 'p1' }));
await expect('a visitor publishes nothing', 'deny', () => publish(visitor, 'o', 1, live(1), { by: 'staff:x' }));
await expect('a signed-in stranger publishes nothing', 'deny', () => publish(stranger, 'o', 1, live(1), { by: staffOwnerId(stranger.auth.currentUser.uid) }));
await expect('the Orchestra layer needs no writers list (a part with none)', 'allow', () => publish(librarian, 'o', 1, live(1), { key: KEY2 }));

// ═══ The Section layer: only whom the server's list names, only while it does ═══
await expect('the principal publishes a Section page', 'allow', () => publish(ana, 's', 1));
await expect('a section player not on the list does not', 'deny', () => publish(ben, 's', 1));
await expect('...nor under the principal\'s id', 'deny', () => publish(ben, 's', 1, live(1), { by: 'p1' }));
await expect('...nor by overwriting the principal\'s page', 'deny', () => setDoc(pageDoc(ben, 's', 1, 'p1'), publishedPage('s', 'p2', 1, SHA, live(1), 1).doc));
await expect('the principal cannot publish under another player\'s id', 'deny', () => publish(ana, 's', 1, live(1), { by: 'p2' }));
await expect('a writer whose time ran out does not', 'deny', () => publish(dee, 's', 1));
await expect('the principal of one part is no writer on another', 'deny', () => publish(ana, 's', 1, live(1), { key: KEY2 }));
// Nobody but the server touches the list.
for (const [who, c] of [['the principal', ana], ['a section player', ben], ['a librarian', librarian], ['the owner', owner]]) {
  await expect(`${who} cannot read the writers list`, 'deny', () => getDoc(doc(c.db, 'partLayers', KEY)));
  await expect(`${who} cannot add to the writers list`, 'deny', () => setDoc(doc(c.db, 'partLayers', KEY), { writers: { p2: new Date(Date.now() + DAY) } }, { merge: true }));
  await expect(`${who} cannot start a writers list on another part`, 'deny', () => setDoc(doc(c.db, 'partLayers', KEY2), { writers: { p2: new Date(Date.now() + DAY) } }));
}
await expect('nobody lists the parts that have layers', 'deny', () => getDocs(collection(owner.db, 'partLayers')));

// ═══ A Send replaces the page whole; two writers both stand ═══
await expect('the principal sends the page again with one mark fewer', 'allow', () => publish(ana, 's', 1, live(1)));
say(Object.keys((await getDoc(pageDoc(ana, 's', 1))).get('strokes')).join() === 's0', 'the page now holds exactly what was sent');
await adminDb.doc(`partLayers/${KEY}`).set({ writers: { p2: Timestamp.fromMillis(Date.now() + DAY) } }, { merge: true });
await expect('named on the list, the second player publishes too', 'allow', () => publish(ben, 's', 1, [['b0', makeStamp('down', 'k', 300, 80, 50)]]));
{
  const docs = await readAll(cy);
  say(layerStrokes(docs, 's', 1).map(([id]) => id).join() === 's0,b0', 'a reader gets both writers\' Section marks, oldest first');
  say(layerStrokes(docs, 's', 1, 'p1').map(([id]) => id).join() === 'b0', '...and a writer can leave their own out while drafting');
  say(layerStrokes(docs, 'o', 1).length === 4 && layerStrokes(docs, 'o', 2).length === 2, 'the Orchestra marks of two staff are both there, page by page');
  say(layerHas(docs, 'o') && layerHas(docs, 's') && !layerHas(await readAll(cy, await markKey('members/parts/pc/none.pdf')), 's'), 'a layer shows only where it has marks');
}
// The whole Send as the reader does it: the pages that differ, and one log line, in one batch.
{
  const draft = new Map([['1', { strokes: Object.fromEntries(live(1)) }], ['3', { strokes: { n1: stroke(9), gone: { ...stroke(8), x: 5 } } }]]);
  const pages = changedPages(draft, await readAll(ana), 's', 'p1');
  say(pages.join() === '3', 'only the page that differs from what was sent is sent', `got ${pages.join()}`);
  const b = writeBatch(ana.db);
  for (const p of pages) b.set(pageDoc(ana, 's', p), publishedPage('s', 'p1', p, SHA, draftLive(draft, p), Date.now(), PATH).doc);
  b.set(pageDoc(ana, 's', 0), logDoc('s', 'p1', 'Ana Ruiz', undefined, { at: Date.now(), pages, note: 'Bowings, movement 2' }));
  await expect('a Send lands as one batch', 'allow', () => b.commit());
  const docs = await readAll(ben);
  say(layerStrokes(docs, 's', 3).map(([id]) => id).join() === 'n1', 'an erased stroke is not sent');
  const sends = layerSends(docs);
  say(sends.length === 1 && sends[0].name === 'Ana Ruiz' && sends[0].pages.join() === '3' && sends[0].note === 'Bowings, movement 2' && sends[0].kind === 's',
    'the section reads who sent, when, which pages and the note');
  say(changedPages(draft, docs, 's', 'p1').length === 0, 'after the Send nothing differs');
}

// ═══ Who reads ═══
for (const [who, c] of [['a section player', ben], ['a librarian', librarian], ['the personnel role', payroll], ['the owner', owner]]) {
  await expect(`${who} reads a shared page`, 'allow', () => getDoc(pageDoc(c, 's', 1, 'p1')));
  await expect(`${who} lists a part's shared pages`, 'allow', () => getDocs(collection(c.db, layerPagesPath(KEY))));
}
for (const [who, c] of [['a visitor', visitor], ['a signed-in stranger', stranger]]) {
  await expect(`${who} cannot read a shared page`, 'deny', () => getDoc(pageDoc(c, 's', 1, 'p1')));
  await expect(`${who} cannot list a part's shared pages`, 'deny', () => getDocs(collection(c.db, layerPagesPath(KEY))));
}

// ═══ Shape ═══
const raw = (c, id, data, key = KEY) => setDoc(doc(c.db, layerPagesPath(key), id), data);
const good = (page = 5) => publishedPage('s', 'p1', page, SHA, live(1), 1, PATH).doc;
await expect('the id must be the doc\'s own kind, page and writer', 'deny', () => raw(ana, layerDocId('s', 6, 'p1'), good(5)));
await expect('...not another kind', 'deny', () => raw(ana, layerDocId('o', 5, 'p1'), good(5)));
await expect('no key beyond the nine', 'deny', () => raw(ana, layerDocId('s', 5, 'p1'), { ...good(), extra: 1 }));
await expect('no kind but o and s', 'deny', () => raw(ana, 'x5_p1', { ...good(), kind: 'x' }));
await expect('the page is a whole number', 'deny', () => raw(ana, 's5_p1', { ...good(), page: '5' }));
await expect('...from 0', 'deny', () => raw(ana, 's-1_p1', { ...good(), page: -1 }));
await expect('...to 9999', 'deny', () => raw(ana, 's10000_p1', { ...good(), page: 10000 }));
await expect('page 9999 is the last', 'allow', () => raw(ana, 's9999_p1', good(9999)));
const many = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`m${i}`, { t: i }]));
await expect('1500 strokes fit', 'allow', () => raw(ana, 's5_p1', { ...good(), strokes: many(1500) }));
await expect('one more does not', 'deny', () => raw(ana, 's5_p1', { ...good(), strokes: many(1501) }));
await expect('strokes is a map', 'deny', () => raw(ana, 's5_p1', { ...good(), strokes: 'lots' }));
await expect('30 sends fit in a log', 'allow', () => raw(ana, 's0_p1', { kind: 's', by: 'p1', page: 0, name: 'Ana', sends: Array.from({ length: 30 }, (_, i) => ({ at: i, pages: [1] })) }));
await expect('one more does not', 'deny', () => raw(ana, 's0_p1', { kind: 's', by: 'p1', page: 0, name: 'Ana', sends: Array.from({ length: 31 }, (_, i) => ({ at: i, pages: [1] })) }));
await expect('a name is short', 'deny', () => raw(ana, 's0_p1', { kind: 's', by: 'p1', page: 0, name: 'x'.repeat(101), sends: [] }));
await expect('sha256 is a short string', 'deny', () => raw(ana, 's5_p1', { ...good(), sha256: 'a'.repeat(65) }));
await expect('the path is a short string', 'deny', () => raw(ana, 's5_p1', { ...good(), path: 'x'.repeat(501) }));
await expect('at is a number', 'deny', () => raw(ana, 's5_p1', { ...good(), at: 'now' }));
await expect('the part key is 40 hex', 'deny', () => raw(librarian, layerDocId('o', 1, librarian.pid), publishedPage('o', librarian.pid, 1, SHA, live(1), 1).doc, 'violin-2'));
await expect('a writer cannot delete a published page', 'deny', () => deleteDoc(pageDoc(ana, 's', 1)));
await expect('staff cannot delete one either', 'deny', () => deleteDoc(pageDoc(owner, 's', 1, 'p1')));

// ═══ A roster id made to look like staff opens nothing ═══
{
  const fakeId = librarian.pid;
  await adminDb.doc(`personnel/${fakeId}`).set({ name: 'Not A Player', section: 'Flute', status: 'Contracted' });
  await adminDb.doc(`partLayers/${KEY}`).set({ writers: { [fakeId]: Timestamp.fromMillis(Date.now() + DAY) } }, { merge: true });
  const eve = await player('eve', fakeId);
  await expect('a roster id "staff:<uid>" publishes no Orchestra page', 'deny', () => publish(eve, 'o', 7));
  await expect('...and no Section page, even named on the list', 'deny', () => publish(eve, 's', 7));
  await terminate(eve.db);
}

// ═══ An archived writer (#roster-ended) ═══
await expect('a writer on the roster publishes', 'allow', () => publish(cy, 's', 2));
await adminDb.doc('personnel/p3').update({ status: 'Inactive' });
await expect('archived, they publish nothing', 'deny', () => publish(cy, 's', 2, live(1)));
await expect('...and read no shared page', 'deny', () => getDoc(pageDoc(cy, 's', 1, 'p1')));
say((await getDoc(pageDoc(ben, 's', 2, 'p3'))).exists(), 'what they sent stays with the part');
await adminDb.doc('personnel/p3').update({ status: 'Contracted' });

// ═══ A draft is private marks: Phase 1's rules, another key ═══
{
  const DKEY = await markKey(draftPath(PATH, 's'));
  const draftPage = c => doc(c.db, pagesPath('p1', DKEY), pageDocId(1));
  await expect('the principal drafts in their own marks', 'allow', () => setDoc(draftPage(ana), pageWrite({ d1: stroke(1) }, deleteField(), SHA, { path: draftPath(PATH, 's') }), { merge: true }));
  for (const [who, c] of [['a section player', ben], ['a librarian', librarian], ['the owner', owner]]) {
    await expect(`${who} cannot read the draft`, 'deny', () => getDoc(draftPage(c)));
  }
}

// ═══ The settings doc: its owner's alone ═══
const prefsDoc = (c, ownerId = c.pid, key = KEY) => doc(c.db, `markings/${ownerId}/parts/${key}`);
await expect('a player saves their settings for a part', 'allow', () => setDoc(prefsDoc(ana), { path: PATH, prefs: { hide: ['s'], zoom: 1.5 } }, { merge: true }));
await expect('...and changes one of them with a merge', 'allow', () => setDoc(prefsDoc(ana), { prefs: { zoom: 2 } }, { merge: true }));
say(JSON.stringify((await getDoc(prefsDoc(ana))).get('prefs')) === JSON.stringify({ hide: ['s'], zoom: 2 }), 'a merge keeps the other settings');
await expect('a player lists their own parts\' settings', 'allow', () => getDocs(collection(ana.db, 'markings/p1/parts')));
await expect('staff keep settings under their own account', 'allow', () => setDoc(prefsDoc(librarian), { prefs: {} }));
for (const [who, c] of [['another player', ben], ['a librarian', librarian], ['the owner', owner], ['a visitor', visitor]]) {
  await expect(`${who} cannot read a player's settings`, 'deny', () => getDoc(prefsDoc(c, 'p1')));
  await expect(`${who} cannot list a player's parts`, 'deny', () => getDocs(collection(c.db, 'markings/p1/parts')));
  await expect(`${who} cannot write a player's settings`, 'deny', () => setDoc(prefsDoc(c, 'p1'), { prefs: { zoom: 3 } }, { merge: true }));
}
await expect('no key beyond path and prefs', 'deny', () => setDoc(prefsDoc(ana), { prefs: {}, strokes: {} }));
await expect('prefs must be there', 'deny', () => setDoc(prefsDoc(ana, 'p1', KEY2), { path: PATH }));
await expect('prefs is a map', 'deny', () => setDoc(prefsDoc(ana), { prefs: 'big' }));
await expect('...of at most 20 settings', 'deny', () => setDoc(prefsDoc(ana), { prefs: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, i])) }));
await expect('the path is a short string', 'deny', () => setDoc(prefsDoc(ana), { path: 'x'.repeat(501), prefs: {} }));
await expect('the part key is 40 hex', 'deny', () => setDoc(prefsDoc(ana, 'p1', 'violin-2'), { prefs: {} }));
await expect('nobody deletes a settings doc', 'deny', () => deleteDoc(prefsDoc(ana)));

for (const c of [ana, ben, cy, dee, owner, librarian, director, payroll, visitor, stranger]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
