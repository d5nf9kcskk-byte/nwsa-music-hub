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
 * writes under another id, adds themself to the list, or deletes (staff who
 * write the Orchestra layer may delete a page of marks, never a log). Who
 * reads: every honoured sign-in; no visitor, stranger or archived player.
 * A draft is private marks. A Send replaces a page whole; two writers'
 * pages both stand. The settings doc is its owner's alone. A published
 * page's strokes and a log's sends are JSON text, never maps (a map key
 * another account chose breaks the Firestore SDK of everyone listening;
 * security review, 2026-12-13). A Section writer's name is the server's.
 * Project ids must start with demo-. Everything here is made up.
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
import { grantSectionWriter, noteHanded, partKey, servePart } from '../functions/src/memberPart.ts';
import { FIRST_NAME, addOwn, dropOwn, liveOwn, ownPath, putBackOwn, readOwn } from '../src/director/member/ownLayers.ts';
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

// Whom the server has handed this part (memberPart writes it when it serves a part): the section's four players.
for (const id of ['p1', 'p2', 'p3', 'p4']) await adminDb.doc(`partFetches/${id}`).set({ parts: { [KEY]: { path: PATH, at: 1, sha256: SHA } } });
// A player of another section: on the roster, signed in, never handed this part.
await adminDb.doc('personnel/p5').set({ name: 'Eve Park', section: 'Oboe', status: 'Contracted' });
const uma = await player('uma', 'p5');

const stroke = (t, xy = [72, 72, 144, 100, 200, 90]) => makeStroke('pen', 'k', xy, t);
const live = n => Array.from({ length: n }, (_, i) => [`s${i}`, stroke(i + 1)]);
const pageDoc = (c, kind, page, by = c.pid, key = KEY) => doc(c.db, layerPagesPath(key), layerDocId(kind, page, by));
/** One page of a Send, as the reader writes it: the whole doc, no merge. */
const publish = (c, kind, page, marks = live(2), o = {}) =>
  setDoc(pageDoc(c, kind, page, o.by, o.key), { ...publishedPage(kind, o.by ?? c.pid, page, SHA, marks, Date.now(), PATH).doc, ...o.extra });
const readAll = async (c, key = KEY) => new Map((await getDocs(collection(c.db, layerPagesPath(key)))).docs.map(d => [d.id, d.data()]));

// ═══ The Orchestra layer: Owner, Admin, Librarian, on any part ═══
// Grant, 2026-12-14: "Librarian and other admin roles should absolutely be able to edit public layers."
// The Hub's data has no conductor mark on a sign-in: the conductor writes from one of these accounts.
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
await expect('the Orchestra layer needs no writers list: the office writes on any part', 'allow', () => publish(librarian, 'o', 1, live(1), { key: KEY2 }));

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
say(Object.keys(JSON.parse((await getDoc(pageDoc(ana, 's', 1))).get('strokes'))).join() === 's0', 'the page now holds exactly what was sent, as text');
await adminDb.doc(`partLayers/${KEY}`).set({ writers: { p2: Timestamp.fromMillis(Date.now() + DAY) } }, { merge: true });
await expect('named on the list, the second player publishes too', 'allow', () => publish(ben, 's', 1, [['b0', makeStamp('down', 'k', 300, 80, 50)]]));
{
  const docs = await readAll(cy);
  say(layerStrokes(docs, 's', 1).map(([id]) => id).join() === 's0,b0', 'a reader gets both writers\' Section marks, oldest first');
  say(layerStrokes(docs, 's', 1, 'p1').map(([id]) => id).join() === 'b0', '...and a writer can leave their own out while drafting');
  say(layerStrokes(docs, 'o', 1).length === 4 && layerStrokes(docs, 'o', 2).length === 2, 'the Orchestra marks of two staff are both there, page by page');
  say(layerHas(docs, 'o') && layerHas(docs, 's') && !layerHas(await readAll(owner, await markKey('members/parts/pc/none.pdf')), 's'), 'a layer shows only where it has marks');
}
// The whole Send as the reader does it: the pages that differ, and one log line, in one batch.
{
  const draft = new Map([['1', { strokes: Object.fromEntries(live(1)) }], ['3', { strokes: { n1: stroke(9), gone: { ...stroke(8), x: 5 } } }]]);
  const pages = changedPages(draft, await readAll(ana), 's', 'p1');
  say(pages.join() === '3', 'only the page that differs from what was sent is sent', `got ${pages.join()}`);
  // Her name on her log is the server's: the grant writes it (here, the Admin SDK as it would).
  await adminDb.doc(`${layerPagesPath(KEY)}/s0_p1`).set({ kind: 's', by: 'p1', page: 0, name: 'Ana Ruiz' }, { merge: true });
  const log = logDoc('s', 'p1', 'Maestro', undefined, { at: Date.now(), pages, note: 'Bowings, movement 2' });
  say(!('name' in log), 'a Section writer\'s log carries no name of their own choosing');
  const b = writeBatch(ana.db);
  for (const p of pages) b.set(pageDoc(ana, 's', p), publishedPage('s', 'p1', p, SHA, draftLive(draft, p), Date.now(), PATH).doc);
  b.set(pageDoc(ana, 's', 0), log, { merge: true });
  await expect('a Send lands as one batch, the log merged', 'allow', () => b.commit());
  await expect('a writer cannot sign their log as someone else', 'deny', () => setDoc(pageDoc(ana, 's', 0), { ...log, name: 'Maestro (Conductor)' }, { merge: true }));
  await expect('...or wipe the name the server wrote', 'deny', () => setDoc(pageDoc(ana, 's', 0), log));
  await expect('...or put a name on a page', 'deny', () => setDoc(pageDoc(ana, 's', 3), { ...publishedPage('s', 'p1', 3, SHA, draftLive(draft, 3), Date.now(), PATH).doc, name: 'Maestro' }));
  await expect('a writer with no log yet cannot start one with a name', 'deny', () => setDoc(pageDoc(ben, 's', 0), { ...logDoc('s', 'p2', '', undefined, { at: Date.now(), pages: [1] }), name: 'Maestro' }));
  await expect('...only one without', 'allow', () => setDoc(pageDoc(ben, 's', 0), logDoc('s', 'p2', '', undefined, { at: Date.now(), pages: [1] }), { merge: true }));
  await expect('staff sign the Orchestra log themselves', 'allow', () => setDoc(pageDoc(librarian, 'o', 0), logDoc('o', librarian.pid, 'Lena', undefined, { at: Date.now(), pages: [1] }), { merge: true }));
  const docs = await readAll(ben);
  say(layerStrokes(docs, 's', 3).map(([id]) => id).join() === 'n1', 'an erased stroke is not sent');
  const sends = layerSends(docs);
  const hers = sends.filter(x => x.by === 'p1');
  say(hers.length === 1 && hers[0].name === 'Ana Ruiz' && hers[0].pages.join() === '3' && hers[0].note === 'Bowings, movement 2' && hers[0].kind === 's',
    'the section reads who sent (the server\'s name for her), when, which pages and the note');
  say(changedPages(draft, docs, 's', 'p1').length === 0, 'after the Send nothing differs');
}

// ═══ Who reads ═══
// Grant, 2026-12-14: "everyone in that section should be able to access the shared layers", and nobody else.
// The rules read it as: whom the server handed the part, and the office accounts that open every posted part.
for (const [who, c] of [['a section player', ben], ['the section\'s writer', ana], ['a librarian', librarian], ['an admin', director], ['the owner', owner]]) {
  await expect(`${who} reads a shared page`, 'allow', () => getDoc(pageDoc(c, 's', 1, 'p1')));
  await expect(`${who} lists a part's shared pages`, 'allow', () => getDocs(collection(c.db, layerPagesPath(KEY))));
}
for (const [who, c] of [['a player of another section, never handed the part', uma], ['the personnel role, which opens no part', payroll]]) {
  await expect(`${who} cannot read a shared page`, 'deny', () => getDoc(pageDoc(c, 's', 1, 'p1')));
  await expect(`${who} cannot list a part's shared pages`, 'deny', () => getDocs(collection(c.db, layerPagesPath(KEY))));
}
await expect('a section player reads no layer of a part they were not handed', 'deny', () => getDocs(collection(ben.db, layerPagesPath(KEY2))));
await expect('a part key that is not 40 hex is read by nobody', 'deny', () => getDocs(collection(owner.db, layerPagesPath('violin-2'))));
// A player reached through Google counts only on the account the server tied (as every other member path).
const loose = client('loose');
await signInWithCredential(loose.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-loose', email: 'loose@orchestra.test', email_verified: true })));
await adminDb.doc('directors/loose@orchestra.test').set({ roles: ['member'], personnelId: 'p2' });
for (const [who, c] of [['a visitor', visitor], ['a signed-in stranger', stranger], ['a Google session on a player\'s address that the server never tied', loose]]) {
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
await expect('...to 200', 'deny', () => raw(ana, 's201_p1', { ...good(), page: 201 }));
await expect('page 200 is the last', 'allow', () => raw(ana, 's200_p1', good(200)));
// Strokes and sends are text: no map, whose keys another account would choose, and a real size.
await expect('strokes is never a map', 'deny', () => raw(ana, 's5_p1', { ...good(), strokes: { constructor: stroke(1), ok: stroke(2) } }));
await expect('...nor a list', 'deny', () => raw(ana, 's5_p1', { ...good(), strokes: [1] }));
await expect('250,000 characters of strokes fit', 'allow', () => raw(ana, 's5_p1', { ...good(), strokes: 'x'.repeat(250000) }));
await expect('one more does not', 'deny', () => raw(ana, 's5_p1', { ...good(), strokes: 'x'.repeat(250001) }));
const olog = (o = {}) => ({ kind: 'o', by: librarian.pid, page: 0, name: 'Lena', sends: '[]', at: Date.now(), ...o });
await expect('a log says when it was written', 'deny', () => raw(librarian, layerDocId('o', 0, librarian.pid), { kind: 'o', by: librarian.pid, page: 0, name: 'Lena', sends: '[]' }));
await expect('...and not a time to come', 'deny', () => raw(librarian, layerDocId('o', 0, librarian.pid), olog({ at: Date.now() + 60 * 60 * 1000 })));
await expect('sends is never a list', 'deny', () => raw(librarian, layerDocId('o', 0, librarian.pid), olog({ sends: [{ at: 1, pages: [1], hasOwnProperty: 1 }] })));
await expect('40,000 characters of sends fit', 'allow', () => raw(librarian, layerDocId('o', 0, librarian.pid), olog({ sends: 'x'.repeat(40000) })));
await expect('one more does not', 'deny', () => raw(librarian, layerDocId('o', 0, librarian.pid), olog({ sends: 'x'.repeat(40001) })));
await expect('a name is short', 'deny', () => raw(librarian, layerDocId('o', 0, librarian.pid), olog({ name: 'x'.repeat(101) })));
{
  // What the reader makes of text it cannot trust: junk is no marks and no sends, never a crash.
  const docs = await readAll(ben);
  say(layerStrokes(docs, 's', 5).length === 0 && layerSends(docs).every(x => x.by !== librarian.pid), 'text that is no JSON draws nothing and lists nothing');
}
await expect('sha256 is a short string', 'deny', () => raw(ana, 's5_p1', { ...good(), sha256: 'a'.repeat(65) }));
await expect('the path is a short string', 'deny', () => raw(ana, 's5_p1', { ...good(), path: 'x'.repeat(501) }));
await expect('at is a whole number', 'deny', () => raw(ana, 's5_p1', { ...good(), at: 'now' }));
await expect('...not a fraction', 'deny', () => raw(ana, 's5_p1', { ...good(), at: 1.5 }));
await expect('...and not in the future', 'deny', () => raw(ana, 's5_p1', { ...good(), at: Date.now() + 10 * 60 * 1000 }));
await expect('now is fine', 'allow', () => raw(ana, 's5_p1', { ...good(), at: Date.now() }));
await expect('the part key is 40 hex', 'deny', () => raw(librarian, layerDocId('o', 1, librarian.pid), publishedPage('o', librarian.pid, 1, SHA, live(1), 1).doc, 'violin-2'));
await expect('a writer cannot delete a published page', 'deny', () => deleteDoc(pageDoc(ana, 's', 1)));
await expect('...nor another player', 'deny', () => deleteDoc(pageDoc(ben, 's', 5, 'p1')));
await expect('...nor the personnel role', 'deny', () => deleteDoc(pageDoc(payroll, 's', 5, 'p1')));
await expect('...nor a visitor', 'deny', () => deleteDoc(pageDoc(visitor, 's', 5, 'p1')));
await expect('a librarian removes a page a writer filled with junk', 'allow', () => deleteDoc(pageDoc(librarian, 's', 5, 'p1')));
say(!(await getDoc(pageDoc(ben, 's', 5, 'p1'))).exists(), '...and it is gone for every reader');
await expect('the owner can too', 'allow', () => deleteDoc(pageDoc(owner, 's', 200, 'p1')));
// ── partFetches: which copy a player's device was handed. Server-written; read by the Owner alone (the privacy page's own words). ──
await adminDb.doc('partFetches/p1').set({ parts: { [KEY]: { path: PATH, at: Date.now(), sha256: 'a'.repeat(64) } } });
await expect('the owner reads a player\'s fetch record', 'allow', () => getDoc(doc(owner.db, 'partFetches', 'p1')));
await expect('...and the whole list, for the Parts view', 'allow', () => getDocs(collection(owner.db, 'partFetches')));
for (const [who, u] of [['a player, even their own', ana], ['another player', ben], ['a visitor', visitor], ['the librarian role', librarian], ['an Admin', director], ['the personnel role', payroll]]) {
  await expect(`${who} reads no fetch record`, 'deny', () => getDoc(doc(u.db, 'partFetches', 'p1')));
}
await expect('a player cannot list them', 'deny', () => getDocs(collection(ana.db, 'partFetches')));
await expect('nor an Admin', 'deny', () => getDocs(collection(director.db, 'partFetches')));
for (const [who, u] of [['the owner', owner], ['the personnel role', payroll], ['the player', ana]]) {
  await expect(`${who} cannot write a fetch record`, 'deny', () => setDoc(doc(u.db, 'partFetches', 'p1'), { parts: {} }));
  await expect(`...or delete one (${who})`, 'deny', () => deleteDoc(doc(u.db, 'partFetches', 'p1')));
}
await expect('nobody deletes the writers list', 'deny', () => deleteDoc(doc(owner.db, 'partLayers', KEY)));
await expect('a log is never deleted: not a player\'s, whose name the server wrote', 'deny', () => deleteDoc(pageDoc(owner, 's', 0, 'p1')));
await expect('...nor staff\'s own', 'deny', () => deleteDoc(pageDoc(librarian, 'o', 0, librarian.pid)));
say((await getDoc(pageDoc(ben, 's', 0, 'p1'))).exists(), '...so the list of sends stays');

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

// ═══ The server's grant (functions/src/memberPart.ts), end to end ═══
// A concert, its program, a posted part, two called violinists; Fay is the
// concert's principal, Gil is not. The function decides; the rules obey it.
{
  const P2 = 'members/parts/sym/Violins II.pdf', P1 = 'members/parts/sym/Violins I.pdf';
  const K2 = await markKey(P2), K1 = await markKey(P1);
  say(partKey(P2) === K2, 'the function and the reader key a part the same way');
  const CLOCK = { today: new Date().toISOString().slice(0, 10), now: '09:00' };
  const soon = new Date(Date.now() + 20 * DAY).toISOString().slice(0, 10);
  await adminDb.doc('events/show').set({ type: 'Concert', title: 'Winter', date: soon, pieceIds: ['sym'] });
  await adminDb.doc('repertoire/sym').set({ title: 'Symphony', eventIds: ['show'], memberParts: [
    { label: 'Violins II', role: 'part', path: P2, sha256: SHA }, { label: 'Violins I', role: 'part', path: P1, sha256: SHA }] });
  for (const [id, name, seat] of [['pf', 'Fay Lin', 3], ['pg', 'Gil Roy', 2]]) {
    await adminDb.doc(`personnel/${id}`).set({ name, section: 'Violin II', instrument: 'Violin', seat, status: 'Contracted' });
    await adminDb.doc(`contracts/c-${id}`).set({ personnelId: id, category: 'chair', status: 'Signed', eventIds: ['show'] });
  }
  await adminDb.doc('concertPersonnel/show').set({ principals: [{ section: 'Violin II', personnelId: 'pf' }] });
  const fay = await player('fay', 'pf');
  const gil = await player('gil', 'pg');
  // Both were handed their part (servePart writes this; it is proved below).
  for (const id of ['pf', 'pg']) await adminDb.doc(`partFetches/${id}`).set({ parts: { [K2]: { path: P2, at: 1, sha256: SHA } } });
  const grant = (pid, path = P2, nowMs) => grantSectionWriter(adminDb, pid, path, CLOCK, nowMs);
  const pub = (c, o = {}) => publish(c, 's', 1, live(1), { key: K2, ...o });

  await expect('before any grant, the principal cannot publish', 'deny', () => pub(fay));
  say(JSON.stringify(await grant('pf')) === JSON.stringify({ status: 200, writer: true }), 'the function names the concert\'s principal a writer of their part');
  await expect('...and now the rules let them publish', 'allow', () => pub(fay));
  say((await adminDb.doc(`${layerPagesPath(K2)}/s0_pf`).get()).get('name') === 'Fay Lin', 'the grant writes their roster name on their log');
  await expect('their Send\'s log line merges under it', 'allow', () => setDoc(pageDoc(fay, 's', 0, 'pf', K2), logDoc('s', 'pf', 'whoever', undefined, { at: Date.now(), pages: [1], note: 'Up-bows' }), { merge: true }));
  {
    const mine = layerSends(await readAll(gil, K2)).filter(x => x.by === 'pf');
    say(mine.length === 1 && mine[0].name === 'Fay Lin' && mine[0].note === 'Up-bows', 'a reader sees the Hub\'s name for the writer, and the note');
  }
  say(JSON.stringify(await grant('pg')) === JSON.stringify({ status: 200, writer: false }), 'a section player who is not principal is not named');
  await expect('...and still cannot publish', 'deny', () => pub(gil));
  say((await grant('pf', P1)).writer === false, 'the principal of the seconds is not named on the firsts\' part');
  say((await grant('pf', 'members/parts/none/x.pdf')).status === 404 && (await grant('pf', 'elsewhere/x.pdf')).status === 400 && (await grant('pf', 7)).status === 400,
    'no grant for a part that is not posted, or a path that is no part');
  say((await grant('pf', 'members/parts/../x.pdf')).status === 400 && (await grant('pf', 'members/parts/__x__/y.pdf')).status === 400 && (await grant('pf', 'members/parts/./y.pdf')).status === 400,
    'a piece id that is no document id is refused, not thrown on');
  say((await grant('pf', 'members/parts/\ud800/x.pdf')).status === 400, '...nor one that is not text Firestore takes (half a surrogate pair)');
  {
    const list = (await adminDb.doc(`partLayers/${K2}`).get()).data();
    const ms = list.writers.pf.toMillis() - Date.now();
    say(Object.keys(list.writers).join() === 'pf' && list.path === P2 && ms > 23 * 60 * 60 * 1000 && ms <= DAY, 'the list holds only the principal, for one day');
  }
  // The mark comes off: the next ask takes them off the list.
  await adminDb.doc('concertPersonnel/show').set({ principals: [{ section: 'Violin II', personnelId: 'pg' }] });
  say((await grant('pf')).writer === false && !('pf' in (await adminDb.doc(`partLayers/${K2}`).get()).data().writers), 'unmarked, the next ask takes them off the list');
  await expect('...and the rules stop them', 'deny', () => pub(fay));
  say((await grant('pg')).writer === true, 'the new principal is named');
  await expect('...and publishes', 'allow', () => pub(gil));
  // A grant that has run out (asked two days ago, never renewed).
  await grant('pg', P2, Date.now() - 2 * DAY);
  await expect('a grant that ran out publishes nothing', 'deny', () => pub(gil));
  // Never past the concert: one asked today for a concert long gone would end with it (the function reads only calls still to come, so this is the cap alone).
  await adminDb.doc('events/show').update({ date: CLOCK.today });
  {
    await grant('pg');
    const ms = (await adminDb.doc(`partLayers/${K2}`).get()).data().writers.pg.toMillis() - Date.now();
    say(ms > 0 && ms <= DAY, 'a grant never outlasts a day');
  }
  // The piece is taken down while its principal is on the list: the next ask takes them off (the rules would honour the list for a day).
  {
    const GONE = 'members/parts/gone/Violins II.pdf', KG = await markKey(GONE);
    await adminDb.doc('repertoire/gone').set({ title: 'Withdrawn', eventIds: ['show'], memberParts: [{ label: 'Violins II', role: 'part', path: GONE, sha256: SHA }] });
    say((await grant('pg', GONE)).writer === true, 'named on a second piece');
    await adminDb.doc('repertoire/gone').delete();
    say((await grant('pg', GONE)).status === 404 && !('pg' in (await adminDb.doc(`partLayers/${KG}`).get()).data().writers), 'the piece gone, the ask answers 404 and takes them off its list');
  }
  // The concertmaster: every string book on their calls.
  await adminDb.doc('personnel/pf').update({ concertmaster: true });
  say((await grant('pf', P1)).writer === true && (await grant('pf', P2)).writer === true, 'the concertmaster is named on every string book of the concert');
  await expect('...and publishes on a book they only bow', 'allow', () => publish(fay, 's', 1, live(1), { key: K1 }));
  // An uncalled player: no contract, no grant, no list entry.
  say((await grant('p2', P2)).writer === false, 'a player not called to the concert is never named');
  // The fetch record: written by the server when it serves a part, readable by no client.
  {
    const bucket = { file: () => ({ getMetadata: async () => [{ size: 4 }], download: async () => [Buffer.from('%PDF')] }) };
    say((await servePart(adminDb, bucket, 'pg', P2, CLOCK)).status === 200, 'the part is served');
    const rec = (await adminDb.doc('partFetches/pg').get()).data()?.parts?.[K2];
    say(rec?.path === P2 && rec.sha256 === SHA && typeof rec.at === 'number', 'the server records which copy this player fetched');
    say((await servePart(adminDb, bucket, 'p2', P2, CLOCK)).status === 403 && !(await adminDb.doc('partFetches/p2').get()).data()?.parts?.[K2], 'a refused part records nothing');
    for (const [who, c] of [['the player', gil], ['a librarian', librarian]]) {
      await expect(`${who} cannot read the fetch record the function wrote`, 'deny', () => getDoc(doc(c.db, 'partFetches', 'pg')));
      await expect(`${who} cannot write one`, 'deny', () => setDoc(doc(c.db, 'partFetches', 'pg'), { parts: {} }));
    }
    await expect('the owner reads it, for the Parts view', 'allow', () => getDoc(doc(owner.db, 'partFetches', 'pg')));
  }
  for (const c of [fay, gil]) await terminate(c.db);
}

// ═══ A principal leads a SECTION, not one part (Grant, 2026-12-14) ═══
// "The principal of each section should only have access to the parts of that section alone."
// A flute section of two with a piccolo and an oboe on the same piece. Ida is the concert's principal flute.
{
  const F1 = 'members/parts/ov/Flute 1.pdf', F2 = 'members/parts/ov/Flute 2.pdf', PIC = 'members/parts/ov/Piccolo.pdf', OB = 'members/parts/ov/Oboe 1.pdf', SC = 'members/parts/ov/Score.pdf';
  const [KF1, KF2, KPIC] = [await markKey(F1), await markKey(F2), await markKey(PIC)];
  const CLOCK = { today: new Date().toISOString().slice(0, 10), now: '09:00' };
  const soon = new Date(Date.now() + 20 * DAY).toISOString().slice(0, 10);
  await adminDb.doc('events/gala').set({ type: 'Concert', title: 'Gala', date: soon, pieceIds: ['ov'] });
  await adminDb.doc('repertoire/ov').set({ title: 'Overture', eventIds: ['gala'], memberParts: [
    { label: 'Score', role: 'score', path: SC, sha256: SHA }, { label: 'Flute 1', role: 'part', path: F1, sha256: SHA }, { label: 'Flute 2', role: 'part', path: F2, sha256: SHA },
    { label: 'Piccolo', role: 'part', path: PIC, sha256: SHA }, { label: 'Oboe 1', role: 'part', path: OB, sha256: SHA }] });
  for (const [id, name, section, seat] of [['pi', 'Ida Voss', 'Flute', 1], ['pj', 'Jon Hale', 'Flute', 2], ['pk', 'Kit Dunn', 'Piccolo', 1]]) {
    await adminDb.doc(`personnel/${id}`).set({ name, section, instrument: section, seat, status: 'Contracted' });
    await adminDb.doc(`contracts/c-${id}`).set({ personnelId: id, category: 'chair', status: 'Signed', eventIds: ['gala'] });
  }
  await adminDb.doc('concertPersonnel/gala').set({ principals: [{ section: 'Flute', personnelId: 'pi' }] });
  const ida = await player('ida', 'pi'), jon = await player('jon', 'pj'), kit = await player('kit', 'pk');
  const bucket = { file: () => ({ getMetadata: async () => [{ size: 4 }], download: async () => [Buffer.from('%PDF')] }) };
  const grant = (pid, path) => grantSectionWriter(adminDb, pid, path, CLOCK);
  const serve = (pid, path) => servePart(adminDb, bucket, pid, path, CLOCK);

  say((await grant('pi', F1)).writer === true, 'the principal flute is named on Flute 1, the part they play');
  say((await grant('pi', F2)).writer === true, '...and on Flute 2, the other part of the section they lead');
  say((await grant('pi', PIC)).writer === false && (await grant('pi', OB)).writer === false && (await grant('pi', SC)).writer === false,
    '...not on the piccolo, the oboe or the score: those are not the flute section\'s');
  say((await grant('pj', F2)).writer === false && (await grant('pj', F1)).writer === false, 'the second flute, who leads nothing, is named on neither');
  say((await grant('pk', PIC)).writer === false, 'a piccolo with no principal mark is not named on its own part');
  // To write Flute 2 the principal must be able to open it: the server hands it to them, and to nobody else outside its chair.
  say((await serve('pi', F2)).status === 200, 'the server hands the principal the section\'s other part');
  say((await serve('pi', PIC)).status === 403 && (await serve('pi', OB)).status === 403, '...and no part of another section');
  say((await serve('pj', F1)).status === 403, 'a section player is not handed the first part by this');
  await expect('the principal publishes on Flute 2', 'allow', () => publish(ida, 's', 1, live(1), { key: KF2 }));
  await expect('...and not on the piccolo part', 'deny', () => publish(ida, 's', 1, live(1), { key: KPIC }));
  await expect('the second flute cannot publish on their own part', 'deny', () => publish(jon, 's', 1, live(1), { key: KF2 }));
  // Who reads Flute 2's Section layer: the second flute once the server has handed them the part, not before; the piccolo never.
  await expect('before the Hub has handed them the part, the second flute reads no layer of it', 'deny', () => getDocs(collection(jon.db, layerPagesPath(KF2))));
  say((await serve('pj', F2)).status === 200, 'the second flute is handed their part');
  await expect('...and now reads what the principal sent', 'allow', () => getDocs(collection(jon.db, layerPagesPath(KF2))));
  await expect('the piccolo, of another section, reads none of it', 'deny', () => getDocs(collection(kit.db, layerPagesPath(KF2))));
  await expect('the principal reads the layer they wrote', 'allow', () => getDocs(collection(ida.db, layerPagesPath(KF2))));
  // A copy a device kept from before the Hub noted hand-overs: the reader asks once (noteHanded), no bytes sent.
  await adminDb.doc('partFetches/pk').delete().catch(() => {});
  await expect('a kept copy with no hand-over on record reads no layer', 'deny', () => getDocs(collection(kit.db, layerPagesPath(KPIC))));
  say((await noteHanded(adminDb, 'pk', PIC, CLOCK)).status === 200, 'asked, the Hub checks the part is theirs and notes it');
  {
    const rec = (await adminDb.doc('partFetches/pk').get()).data()?.parts?.[KPIC];
    say(rec?.path === PIC && typeof rec.at === 'number' && !('sha256' in rec), '...with no copy named: the Hub sent none');
  }
  await expect('...and the rules then let them read its layers', 'allow', () => getDocs(collection(kit.db, layerPagesPath(KPIC))));
  say((await noteHanded(adminDb, 'pk', F1, CLOCK)).status === 403 && !(await adminDb.doc('partFetches/pk').get()).data().parts[KF1], 'a part that is not theirs is not noted');
  await expect('...so it opens no layer', 'deny', () => getDocs(collection(kit.db, layerPagesPath(KF1))));
  say((await noteHanded(adminDb, 'pj', F2, CLOCK)).status === 200 && (await adminDb.doc('partFetches/pj').get()).data().parts[KF2].sha256 === SHA, 'a hand-over already on record is left as it is');
  say((await noteHanded(adminDb, 'pk', 'elsewhere/x.pdf', CLOCK)).status === 400, 'a path that is no part is refused');
  // Hire material with no publisher's permission on file is never sent, so it is never noted as handed either (security review, 2026-12-14).
  {
    const HP = 'members/parts/hr/Piccolo.pdf', KHP = await markKey(HP);
    await adminDb.doc('repertoire/hr').set({ title: 'Hired', eventIds: ['gala'], memberParts: [{ label: 'Piccolo', role: 'part', path: HP, sha256: SHA, rights: { c: 'hire', holder: 'A publisher' } }] });
    say((await serve('pk', HP)).status === 403 && (await noteHanded(adminDb, 'pk', HP, CLOCK)).status === 403 && !(await adminDb.doc('partFetches/pk').get()).data().parts[KHP],
      'a hire part the Hub will not send is not noted as handed');
    await expect('...so its layers stay shut to that player', 'deny', () => getDocs(collection(kit.db, layerPagesPath(KHP))));
    // ...and nobody is named its writer, the principal of its section included.
    const HF = 'members/parts/hr/Flute 1.pdf';
    await adminDb.doc('repertoire/hr').update({ memberParts: [{ label: 'Piccolo', role: 'part', path: HP, sha256: SHA, rights: { c: 'hire', holder: 'A publisher' } }, { label: 'Flute 1', role: 'part', path: HF, sha256: SHA, rights: { c: 'hire', holder: 'A publisher' } }] });
    const hg = await grant('pi', HF);
    say(hg.writer === false && !(await adminDb.doc(`partLayers/${await markKey(HF)}`).get()).data()?.writers?.pi, 'a hire part the Hub will not send has no Section writer', JSON.stringify(hg));
  }
  // The mark moves: the old principal stops being handed the section's other part.
  await adminDb.doc('concertPersonnel/gala').set({ principals: [{ section: 'Flute', personnelId: 'pj' }] });
  say((await grant('pi', F2)).writer === false && (await grant('pj', F1)).writer === true && (await grant('pj', F2)).writer === true, 'the mark moved: the new principal leads both flute parts, the old one neither');
  for (const c of [ida, jon, kit]) await terminate(c.db);
}

// ═══ A draft is private marks: Phase 1's rules, another key ═══
{
  const DKEY = await markKey(draftPath(PATH, 's'));
  const draftPage = c => doc(c.db, pagesPath('p1', DKEY), pageDocId(1));
  await expect('the principal drafts in their own marks', 'allow', () => setDoc(draftPage(ana), pageWrite({ d1: stroke(1) }, deleteField(), SHA, { path: draftPath(PATH, 's') }), { merge: true }));
  for (const [who, c] of [['a section player', ben], ['a librarian', librarian], ['the owner', owner]]) {
    await expect(`${who} cannot read the draft`, 'deny', () => getDoc(draftPage(c)));
  }
}

// ═══ A player's own layers (#reader-own-layers): the same private marks, more keys, and their names on the settings ═══
{
  const A = 'aaaaaaaa', B = 'bbbbbbbb', LKEY = await markKey(ownPath(PATH, A));
  const page = (c, owner = 'p1') => doc(c.db, pagesPath(owner, LKEY), pageDocId(1)), list = (c, owner = 'p1') => doc(c.db, `markings/${owner}/parts/${KEY}`);
  await setDoc(doc(ana.db, pagesPath('p1', KEY), pageDocId(1)), pageWrite({ first: stroke(1) }, deleteField(), SHA, { path: PATH }), { merge: true });
  // Two devices that each had no signal: each saves only its own change.
  const a = addOwn(readOwn({}), A, 'Bowings'), b = addOwn(readOwn({}), B, 'Breaths');
  await expect('a player adds a layer', 'allow', () => setDoc(list(ana), { path: PATH, prefs: { own: a } }, { merge: true }));
  await expect('...and another from a second device', 'allow', () => setDoc(list(ana), { path: PATH, prefs: { own: b } }, { merge: true }));
  const own = async () => readOwn((await getDoc(list(ana))).get('prefs.own'));
  say(liveOwn(await own()).map(l => l.name).sort().join() === `Bowings,Breaths,${FIRST_NAME}`, 'both layers are there', JSON.stringify(await own()));
  await expect('they write on it', 'allow', () => setDoc(page(ana), pageWrite({ m1: stroke(2) }, deleteField(), SHA, { path: ownPath(PATH, A) }), { merge: true }));
  say(Object.keys((await getDoc(doc(ana.db, pagesPath('p1', KEY), pageDocId(1)))).get('strokes')).join() === 'first' && Object.keys((await getDoc(page(ana))).get('strokes')).join() === 'm1', 'each layer holds its own marks, and the first is as it was');
  for (const [who, c] of [['a player of the same section', ben], ['a librarian', librarian], ['the owner', owner], ['a visitor', visitor]]) {
    await expect(`${who} cannot read the layer`, 'deny', () => getDoc(page(c)));
    await expect(`${who} cannot list its pages`, 'deny', () => getDocs(collection(c.db, pagesPath('p1', LKEY))));
    await expect(`${who} cannot read its name`, 'deny', () => getDoc(list(c)));
    await expect(`${who} cannot write on it`, 'deny', () => setDoc(page(c), pageWrite({ z: stroke(3) }, deleteField(), SHA), { merge: true }));
  }
  await setDoc(list(ana), { prefs: { own: dropOwn(A, 9) } }, { merge: true });
  say(liveOwn(await own()).length === 2 && Object.keys((await getDoc(page(ana))).get('strokes')).join() === 'm1', 'a deleted layer leaves the list, and its marks are not touched');
  await setDoc(list(ana), { prefs: { own: putBackOwn(await own(), A) } }, { merge: true });
  say((await own()).some(l => l.id === A && !l.gone && l.name === 'Bowings'), 'Put back brings it back by name');
  // The after-concert clean-up reads a player who has left by listing their parts: this layer is one of them.
  await adminDb.doc('markings/left/parts/' + KEY).set({ path: PATH, prefs: { own: a } });
  await adminDb.doc(`${pagesPath('left', LKEY)}/1`).set({ sha256: SHA, strokes: { m1: stroke(2) } });
  const { readAll } = await import('./aiso-after-concert.mjs');
  const seen = (await readAll(adminDb)).markings.filter(m => m.pid === 'left').map(m => m._ref.path).sort();
  say(seen.length === 2 && seen.includes(`${pagesPath('left', LKEY)}/1`), 'the clean-up finds the marks on every layer of a player who has left', JSON.stringify(seen));
  await adminDb.recursiveDelete(adminDb.doc('markings/left'));
  await adminDb.recursiveDelete(adminDb.collection('markings/p1/parts'));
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

for (const c of [ana, ben, cy, dee, owner, librarian, director, payroll, visitor, stranger, loose]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
