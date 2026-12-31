#!/usr/bin/env node
/**
 * A member's own library (#reader-library, docs/reader-library.md), asked on
 * the emulators against AISO's GENERATED rules, with the server's own code
 * (functions/src/memberLibrary.ts) and the app's own uploads:
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore,storage \
 *     --project demo-library "node scripts/library.emulator-check.mjs"
 *
 * Who: a member gets, and uploads onto, only their own space; another
 * member, a visitor, a stranger and every staff role get nothing of theirs
 * by any path (get, list, overwrite, delete, the record, a forged ticket).
 * What: one PDF of at most 25 MB, onto a ticket the server wrote after it
 * counted the quota; over-size, over-quota, an expired ticket and a file that
 * is not a PDF all fail. Sending: only an imported file, only to a player on
 * the roster, counted against the recipient only when they accept, marks
 * only if ticked and never under a key the sender chose. Project ids must
 * start with demo-. Everything here is made up.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, terminate } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, ref, getBytes, uploadBytes, listAll, deleteObject, updateMetadata, getMetadata } from 'firebase/storage';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import { createHash } from 'node:crypto';
import { SENT_WORDS, accept, begin, commit, decline, libraryStaff, officeName, remove, send, sweepAll } from '../functions/src/memberLibrary.ts';
import { MAX_FILES, MAX_FILE_BYTES, MAX_SETLIST_TEXT, PENDING_MS, QUOTA_BYTES, SENDS_A_DAY, itemsText, libraryPath } from '../src/shared/library.ts';
import { makeStroke, markKey, pagesPath, pageWrite } from '../src/director/member/markings.ts';
import { ownPath } from '../src/director/member/ownLayers.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-library';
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
const bucket = getAdminStorage(admin).bucket();

let failed = 0;
const say = (ok, label, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail && !ok ? ` (${detail})` : ''}`); };
const code = e => e?.code ?? String(e);
async function expect(label, want, fn) {
  try { await fn(); say(want === 'allow', label, `wanted ${want}, got allow`); }
  catch (e) {
    const denied = /permission-denied|unauthorized|PERMISSION_DENIED/i.test(code(e));
    say(want === 'deny' && denied && !/maximum of \d+ expressions/i.test(e?.message ?? ''), label, `wanted ${want}, got ${code(e)} ${e?.message ?? ''}`);
  }
}
/** The server answered with this status. */
const status = (label, got, want) => say(got.status === want, label, `wanted ${want}, got ${got.status} ${got.message ?? ''}`);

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
  return { auth, db, st };
}
const PASSWORD = 'correct horse battery';
async function player(who, personnelId, name) {
  const c = client(who);
  const email = `${who}@orchestra.test`;
  const { user } = await createUserWithEmailAndPassword(c.auth, email, PASSWORD);
  await adminAuth.updateUser(user.uid, { emailVerified: true });
  await adminDb.doc(`directors/${email}`).set({ roles: ['member'], personnelId, name: who, boundUid: user.uid, boundAt: 1, passwordSet: true });
  await user.getIdToken(true);
  return Object.assign(c, { uid: user.uid, me: { owner: personnelId, uid: user.uid, name } });
}
async function staffer(who, roles) {
  const c = client(who);
  const { user } = await signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true })));
  await adminDb.doc(`directors/${who}@orchestra.test`).set({ email: `${who}@orchestra.test`, roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
  return Object.assign(c, { uid: user.uid, me: { owner: `staff:${user.uid}`, uid: user.uid, name: who } });
}

for (const [id, name] of [['p1', 'Ruiz, Ana'], ['p2', 'Okoye, Ben'], ['p3', 'Lund, Cy']]) {
  await adminDb.doc(`personnel/${id}`).set({ name, section: 'Flute', status: 'Contracted' });
}
const ana = await player('ana', 'p1', 'Ana Ruiz');
const ben = await player('ben', 'p2', 'Ben Okoye');
const cy = await player('cy', 'p3', 'Cy Lund');
const owner = await staffer('owner', ['owner']);
const librarian = await staffer('librarian', ['librarian']);
const chaperone = await staffer('chaperone', ['chaperone']);
const visitor = client('visitor');
const stranger = client('stranger');
await signInWithCredential(stranger.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-stranger', email: 'stranger@elsewhere.test', email_verified: true })));
const others = [['another player', ben], ['the Owner', owner], ['a Librarian', librarian], ['a visitor', visitor], ['a stranger', stranger]];

const pdf = (n = 600, fill = 0x20) => { const b = new Uint8Array(n).fill(fill); b.set(Buffer.from('%PDF-1.7\n')); return b; };
const PDF = { contentType: 'application/pdf' };
const at = (c, path) => ref(c.st, path);
const fileDoc = (c, own, id) => doc(c.db, `library/${own}/files/${id}`);
const exists = async path => (await bucket.file(path).exists())[0];
/** begin, the app's upload, commit: one piece in `c`'s library. */
async function add(c, title, bytes = pdf(), extra = {}) {
  const b = await begin(adminDb, bucket, c.me, { size: bytes.length, title, ...extra });
  if (b.status !== 200) throw new Error(`begin: ${b.message}`);
  await uploadBytes(at(c, b.path), bytes, PDF);
  const done = await commit(adminDb, bucket, c.me, b.fileId);
  if (done.status !== 200) throw new Error(`commit: ${done.message}`);
  return { ...b, sha256: done.sha256 };
}

// ═══ An import, step by step ═══
const t1 = await begin(adminDb, bucket, ana.me, { size: 600, title: '  Sonata   no. 2 ', composer: 'Dvořák', tags: ['etude', 'Etude', ' warm up '] });
status('the server lets a 600-byte PDF in', t1, 200);
say(t1.path === libraryPath('p1', t1.fileId), 'the ticket names the member\'s own path');
{
  const d = (await adminDb.doc(`library/p1/files/${t1.fileId}`).get()).data();
  say(d.state === 'pending' && d.uid === ana.uid && d.title === 'Sonata no. 2' && d.tags.join() === 'etude,warm up', 'the ticket is a pending record, its words cleaned');
}
for (const [who, c] of others) await expect(`${who} cannot upload onto the member's ticket`, 'deny', () => uploadBytes(at(c, t1.path), pdf(), PDF));
await expect('not a PDF by type: refused', 'deny', () => uploadBytes(at(ana, t1.path), pdf(), { contentType: 'image/png' }));
await expect('no type at all: refused', 'deny', () => uploadBytes(at(ana, t1.path), pdf()));
await expect('more bytes than the ticket says: refused', 'deny', () => uploadBytes(at(ana, t1.path), pdf(601), PDF));
await expect('no ticket for that name: refused', 'deny', () => uploadBytes(at(ana, libraryPath('p1', 'A'.repeat(20))), pdf(), PDF));
await expect('a name that is no file id: refused', 'deny', () => uploadBytes(at(ana, 'members/library/p1/score.pdf'), pdf(), PDF));
await expect('a folder below: refused', 'deny', () => uploadBytes(at(ana, `${t1.path}/x`), pdf(), PDF));
await expect('the member uploads their PDF', 'allow', () => uploadBytes(at(ana, t1.path), pdf(), PDF));
await expect('a second upload onto it: refused (nothing is overwritten)', 'deny', () => uploadBytes(at(ana, t1.path), pdf(500), PDF));
status('before the server has looked, a piece is not sendable', await send(adminDb, ana.me, { fileId: t1.fileId, email: 'ben@orchestra.test' }), 404);
const c1 = await commit(adminDb, bucket, ana.me, t1.fileId);
status('the server checks the upload', c1, 200);
say(c1.sha256 === createHash('sha256').update(pdf()).digest('hex') && c1.size === 600, 'it records the real size and sha256');
say((await adminDb.doc(`library/p1/files/${t1.fileId}`).get()).get('exp') === undefined, 'a ready record has no expiry');
status('commit twice answers the same', await commit(adminDb, bucket, ana.me, t1.fileId), 200);
await expect('an upload onto a ready record: refused', 'deny', () => uploadBytes(at(ana, t1.path), pdf(), PDF));
status('another member cannot commit it', await commit(adminDb, bucket, ben.me, t1.fileId), 404);

// ═══ Who reaches the bytes ═══
await expect('the member reads their own file', 'allow', () => getBytes(at(ana, t1.path)));
for (const [who, c] of others) {
  await expect(`${who} cannot read it`, 'deny', () => getBytes(at(c, t1.path)));
  await expect(`${who} cannot read its metadata`, 'deny', () => getMetadata(at(c, t1.path)));
  await expect(`${who} cannot list the member's folder`, 'deny', () => listAll(at(c, 'members/library/p1')));
  await expect(`${who} cannot delete it`, 'deny', () => deleteObject(at(c, t1.path)));
}
await expect('the member cannot list their own folder', 'deny', () => listAll(at(ana, 'members/library/p1')));
await expect('nobody lists every library', 'deny', () => listAll(at(ana, 'members/library')));
await expect('the member cannot delete the object (the server does)', 'deny', () => deleteObject(at(ana, t1.path)));
await expect('the member cannot change its metadata', 'deny', () => updateMetadata(at(ana, t1.path), { contentType: 'text/html' }));

// ═══ The record ═══
await expect('the member reads their file\'s record', 'allow', () => getDoc(fileDoc(ana, 'p1', t1.fileId)));
await expect('the member lists their files', 'allow', () => getDocs(collection(ana.db, 'library/p1/files')));
await expect('the member reads their library\'s own doc', 'allow', () => getDoc(doc(ana.db, 'library/p1')));
for (const [who, c] of others) {
  await expect(`${who} cannot read the record`, 'deny', () => getDoc(fileDoc(c, 'p1', t1.fileId)));
  await expect(`${who} cannot list the files`, 'deny', () => getDocs(collection(c.db, 'library/p1/files')));
  await expect(`${who} cannot rename it`, 'deny', () => updateDoc(fileDoc(c, 'p1', t1.fileId), { title: 'Mine now' }));
}
await expect('the member renames and retags', 'allow', () => updateDoc(fileDoc(ana, 'p1', t1.fileId), { title: 'Sonata', composer: 'A. Dvořák', tags: ['recital'], hire: false }));
for (const [what, patch] of [
  ['its size', { size: 1 }], ['its state', { state: 'pending' }], ['its sha256', { sha256: 'a'.repeat(64) }], ['its account', { uid: 'x' }],
  ['who it came from', { from: { name: 'Nobody' } }], ['a new key', { quota: 1 }], ['an empty title', { title: '' }], ['a long title', { title: 'x'.repeat(201) }],
  ['a long composer', { composer: 'x'.repeat(121) }], ['eleven tags', { tags: Array(11).fill('a') }], ['tags that are not words', { tags: [{ a: 1 }] }],
  ['one enormous tag', { tags: ['x'.repeat(301)] }], ['a hire tick that is no tick', { hire: 'yes' }],
]) await expect(`the member cannot write ${what}`, 'deny', () => updateDoc(fileDoc(ana, 'p1', t1.fileId), patch));
await expect('the member cannot forge a ticket', 'deny', () => setDoc(fileDoc(ana, 'p1', 'B'.repeat(20)), { state: 'pending', uid: ana.uid, size: 9e9, exp: Date.now() + 1e9, title: 'x', composer: '', tags: [], hire: false, at: 1 }));
await expect('...nor in another member\'s space', 'deny', () => setDoc(fileDoc(ana, 'p2', 'B'.repeat(20)), { state: 'pending', uid: ana.uid, size: 9e9, exp: Date.now() + 1e9 }));
await expect('the member cannot delete the record (the server does)', 'deny', () => deleteDoc(fileDoc(ana, 'p1', t1.fileId)));
await expect('the member cannot raise their own quota', 'deny', () => setDoc(doc(ana.db, 'library/p1'), { quota: 9e12 }, { merge: true }));
{
  const t = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Waiting' });
  await expect('a pending record cannot be edited (its size is the ticket)', 'deny', () => updateDoc(fileDoc(ana, 'p1', t.fileId), { title: 'Edited' }));
  status('a ticket never used is deleted with the piece', await remove(adminDb, bucket, ana.me, t.fileId), 200);
}

// ═══ Not a PDF, too large, too late ═══
{
  const t = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Not music' });
  const junk = new Uint8Array(600).fill(0x41);
  await expect('bytes that only claim to be a PDF get past the rule', 'allow', () => uploadBytes(at(ana, t.path), junk, PDF));
  status('...and the server refuses them', await commit(adminDb, bucket, ana.me, t.fileId), 415);
  say(!(await exists(t.path)) && !(await adminDb.doc(`library/p1/files/${t.fileId}`).get()).exists, 'the object and its record are gone');
}
status('the server refuses a file over 25 MB', await begin(adminDb, bucket, ana.me, { size: MAX_FILE_BYTES + 1, title: 'Huge' }), 413);
status('...and one with no size, and one with no title', await begin(adminDb, bucket, ana.me, { size: 0, title: 'x' }), 400);
status('no title: refused', await begin(adminDb, bucket, ana.me, { size: 10, title: '   ' }), 400);
{
  // A ticket the server would never write (26 MB), put there by hand: the rule's own 25 MB line still refuses.
  const id = 'C'.repeat(20);
  await adminDb.doc(`library/p1/files/${id}`).set({ state: 'pending', uid: ana.uid, size: MAX_FILE_BYTES + 1024 * 1024, exp: Date.now() + PENDING_MS, title: 'x', composer: '', tags: [], hire: false, at: 1 });
  await expect('26 MB onto any ticket: refused by the rule', 'deny', () => uploadBytes(at(ana, libraryPath('p1', id)), pdf(MAX_FILE_BYTES + 1), PDF));
  await adminDb.doc(`library/p1/files/${id}`).delete();
}
{
  const late = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Late' }, Date.now() - PENDING_MS - 1000);
  await expect('an expired ticket: refused', 'deny', () => uploadBytes(at(ana, late.path), pdf(), PDF));
  // Bytes that arrived in time but were never committed are swept with it.
  const idle = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Idle' });
  await uploadBytes(at(ana, idle.path), pdf(), PDF);
  await adminDb.doc(`library/p1/files/${idle.fileId}`).update({ exp: Date.now() - 1 });
  await begin(adminDb, bucket, ana.me, { size: 1, title: 'Sweeper' }).then(t => remove(adminDb, bucket, ana.me, t.fileId));
  say(!(await adminDb.doc(`library/p1/files/${late.fileId}`).get()).exists && !(await adminDb.doc(`library/p1/files/${idle.fileId}`).get()).exists
    && !(await exists(idle.path)), 'the next import sweeps expired tickets and their bytes');
  say((await adminDb.doc(`library/p1/files/${t1.fileId}`).get()).exists && await exists(t1.path), '...and never a ready piece');
}

// ═══ The quota ═══
{
  // 600 bytes are in. A quota of 1,000 has room for 400 more, not 401.
  await adminDb.doc('library/p1').set({ quota: 1000 }, { merge: true });
  status('over the member\'s quota: refused', await begin(adminDb, bucket, ana.me, { size: 401, title: 'One too many' }), 413);
  const fits = await begin(adminDb, bucket, ana.me, { size: 400, title: 'Just fits' });
  status('exactly to the quota: let in', fits, 200);
  status('a pending upload counts: nothing more fits', await begin(adminDb, bucket, ana.me, { size: 1, title: 'No room' }), 413);
  // Two at once for the last room: one wins.
  await remove(adminDb, bucket, ana.me, fits.fileId);
  const race = await Promise.all([1, 2, 3, 4].map(n => begin(adminDb, bucket, ana.me, { size: 400, title: `Race ${n}` })));
  say(race.filter(r => r.status === 200).length === 1 && race.filter(r => r.status === 413).length === 3, 'four imports racing for the last room: one is let in', race.map(r => r.status).join());
  for (const r of race) if (r.status === 200) await remove(adminDb, bucket, ana.me, r.fileId);
  await adminDb.doc('library/p1').set({ quota: 0 }, { merge: true });
  // The standing quota: a library holding all but 1 MB of it.
  await adminDb.doc(`library/p1/files/${'D'.repeat(20)}`).set({ state: 'ready', uid: ana.uid, size: QUOTA_BYTES - 600 - 1024 * 1024, title: 'Big', composer: '', tags: [], hire: false, at: 1 });
  status('over 500 MB in all: refused', await begin(adminDb, bucket, ana.me, { size: 1024 * 1024 + 1, title: 'Over' }), 413);
  status('up to 500 MB: let in', await begin(adminDb, bucket, ana.me, { size: 1024 * 1024, title: 'Under' }).then(async t => { if (t.status === 200) await remove(adminDb, bucket, ana.me, t.fileId); return t; }), 200);
  await adminDb.doc(`library/p1/files/${'D'.repeat(20)}`).delete();
  // The count.
  const batch = adminDb.batch();
  for (let i = 0; i < MAX_FILES; i++) batch.set(adminDb.doc(`library/p3/files/${String(i).padStart(20, 'E')}`), { state: 'ready', uid: cy.uid, size: 1, title: `n${i}`, composer: '', tags: [], hire: false, at: 1 });
  await batch.commit();
  status(`${MAX_FILES} pieces is all a library holds`, await begin(adminDb, bucket, cy.me, { size: 1, title: 'One more' }), 409);
  for (const d of (await adminDb.collection('library/p3/files').get()).docs) await d.ref.delete();
}

// ═══ Setlists ═══
{
  const list = id => doc(ana.db, `library/p1/setlists/${id}`);
  const ID = '07';
  const two = [{ k: 'lib', id: t1.fileId }, { k: 'part', path: 'members/parts/pc/Flute 1.pdf', label: 'Flute 1', piece: 'Overture' }];
  const good = { name: 'Sunday', items: itemsText(two), at: 1 };
  await expect('the member makes a setlist', 'allow', () => setDoc(list(ID), good));
  await expect('...reorders it', 'allow', () => setDoc(list(ID), { ...good, items: itemsText([...two].reverse()), at: 2 }));
  await expect('...and reads their setlists', 'allow', () => getDocs(collection(ana.db, 'library/p1/setlists')));
  for (const [who, c] of others) {
    await expect(`${who} cannot read the setlist`, 'deny', () => getDoc(doc(c.db, `library/p1/setlists/${ID}`)));
    await expect(`${who} cannot write it`, 'deny', () => setDoc(doc(c.db, `library/p1/setlists/${ID}`), good));
    await expect(`${who} cannot delete it`, 'deny', () => deleteDoc(doc(c.db, `library/p1/setlists/${ID}`)));
  }
  await expect('items as a list, not text: refused', 'deny', () => setDoc(list(ID), { ...good, items: two }));
  await expect('items text past the size the rules hold: refused', 'deny', () => setDoc(list(ID), { ...good, items: 'x'.repeat(MAX_SETLIST_TEXT + 1) }));
  await expect('the fiftieth slot: allowed', 'allow', () => setDoc(list('49'), good));
  await expect('a fifty-first: refused', 'deny', () => setDoc(list('50'), good));
  await deleteDoc(list('49'));
  await expect('a key it does not know: refused', 'deny', () => setDoc(list(ID), { ...good, shared: true }));
  await expect('no name: refused', 'deny', () => setDoc(list(ID), { ...good, name: '' }));
  await expect('an id of another shape: refused', 'deny', () => setDoc(list('S'.repeat(20)), good));
  await expect('the member deletes their setlist', 'allow', () => deleteDoc(list(ID)));
}

// ═══ Staff have their own, and nobody else's ═══
say(libraryStaff({ roles: ['owner'] }) && libraryStaff({ roles: ['librarian'] }) && libraryStaff({ roles: ['personnel'] }) && libraryStaff({ role: 'director' })
  && !libraryStaff({ roles: ['chaperone'] }) && !libraryStaff({ roles: ['member'] }) && !libraryStaff(undefined), 'the server gives a library to Owner, Admin, Personnel and Librarian accounts only');
const own = await add(owner, 'The Owner\'s score');
await expect('the Owner reads their own score', 'allow', () => getBytes(at(owner, own.path)));
await expect('the Owner reads its record', 'allow', () => getDoc(fileDoc(owner, owner.me.owner, own.fileId)));
for (const [who, c] of [['a player', ana], ['a Librarian', librarian], ['a visitor', visitor], ['a stranger', stranger]]) {
  await expect(`${who} cannot read the Owner's score`, 'deny', () => getBytes(at(c, own.path)));
  await expect(`${who} cannot read its record`, 'deny', () => getDoc(fileDoc(c, owner.me.owner, own.fileId)));
}
{
  // A role with no library: even with bytes at its own address it reads nothing.
  const path = libraryPath(`staff:${chaperone.uid}`, 'F'.repeat(20));
  await bucket.file(path).save(Buffer.from(pdf()), { contentType: 'application/pdf' });
  await expect('a role with no library reads nothing at its own address', 'deny', () => getBytes(at(chaperone, path)));
  await expect('...and no record', 'deny', () => getDoc(fileDoc(chaperone, `staff:${chaperone.uid}`, 'F'.repeat(20))));
  // A player cannot claim a staff address, nor staff a roster id.
  await expect('a player reads nothing at staff:<their uid>', 'deny', () => getBytes(at(ana, libraryPath(`staff:${ana.uid}`, 'F'.repeat(20)))));
  await bucket.file(libraryPath('p1', 'G'.repeat(20))).save(Buffer.from(pdf()), { contentType: 'application/pdf' });
  await expect('the Owner reads nothing at a roster id', 'deny', () => getBytes(at(owner, libraryPath('p1', 'G'.repeat(20)))));
  await bucket.file(libraryPath('p1', 'G'.repeat(20))).delete();
}

// ═══ Sending a piece ═══
const offersOf = async pid => (await adminDb.collection(`library/${pid}/offers`).get()).docs;
const sendIt = (from, fileId, email, marks) => send(adminDb, from.me, { fileId, email, marks });

// ═══ What the security review of 2026-12-14 found, each shut ═══
{
  // No filename or encoding of the uploader's choosing rides on the object.
  const named = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Headers' });
  await expect('an upload that names its own download filename: refused', 'deny', () => uploadBytes(at(ana, named.path), pdf(), { ...PDF, contentDisposition: 'attachment; filename="setup.exe"' }));
  await expect('...or an inline one that is not the object\'s own id: refused', 'deny', () => uploadBytes(at(ana, named.path), pdf(), { ...PDF, contentDisposition: "inline; filename*=utf-8''setup.exe" }));
  await expect('an upload marked as gzip: refused', 'deny', () => uploadBytes(at(ana, named.path), pdf(), { ...PDF, contentEncoding: 'gzip' }));
  // What the live store fills in for unset (seen on aisymphony-hub, 2026-12-14) passes; the emulator itself sends null.
  await expect('an upload with the live store\'s own filename and encoding: let in', 'allow', () => uploadBytes(at(ana, named.path), pdf(), { ...PDF, contentDisposition: `inline; filename*=utf-8''${named.fileId}`, contentEncoding: 'identity' }));
  await remove(adminDb, bucket, ana.me, named.fileId);
  // What the rule does not hold (cache words, custom keys) is cleared when the piece is checked in.
  const dressed = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Dressed' });
  await uploadBytes(at(ana, dressed.path), pdf(), { ...PDF, cacheControl: 'public, max-age=99999', customMetadata: { note: 'mine' } });
  status('a piece uploaded with cache words and a custom key is checked in', await commit(adminDb, bucket, ana.me, dressed.fileId), 200);
  {
    const [m] = await bucket.file(dressed.path).getMetadata();
    // Not asked here: the link token. The emulator keeps tokens apart from the metadata and never drops one (emulator/storage/metadata.js), so only the live bucket can show it cleared.
    say(!m.metadata?.note && m.cacheControl !== 'public, max-age=99999', '...and carries neither');
  }
  await remove(adminDb, bucket, ana.me, dressed.fileId);
  // A ticket past its time is not checked in, even with its bytes up.
  const slow = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Slow' });
  await uploadBytes(at(ana, slow.path), pdf(), PDF);
  status('a commit after the ticket ran out is refused', await commit(adminDb, bucket, ana.me, slow.fileId, Date.now() + PENDING_MS + 1000), 404);
  say(!(await exists(slow.path)) && !(await adminDb.doc(`library/p1/files/${slow.fileId}`).get()).exists, '...and its bytes and record are gone');
  // A delete takes the ticket first, so nothing lands behind it.
  const h = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Deleted early' });
  await remove(adminDb, bucket, ana.me, h.fileId);
  await expect('after a delete, its ticket takes no upload', 'deny', () => uploadBytes(at(ana, h.path), pdf(), PDF));
  // Bytes with no record are nobody's: the next import removes them.
  const orphan = libraryPath('p1', 'O'.repeat(20));
  await bucket.file(orphan).save(Buffer.from(pdf()), { contentType: 'application/pdf' });
  await begin(adminDb, bucket, ana.me, { size: 1, title: 'Sweeper' }).then(t => remove(adminDb, bucket, ana.me, t.fileId));
  say(!(await exists(orphan)) && await exists(t1.path), 'bytes with no record go at the next import, and a real piece stays');
  // On a clock (aiso-library-sweep.mjs): an upload never checked in goes without its owner coming back, and so do bytes under an id with no record at all.
  const idle = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Never checked in' });
  await uploadBytes(at(ana, idle.path), pdf(), PDF);
  const ghost = libraryPath('nobody', 'G'.repeat(20));
  await bucket.file(ghost).save(Buffer.from(pdf()), { contentType: 'application/pdf' });
  await sweepAll(adminDb, bucket);
  say(await exists(idle.path) && (await adminDb.doc(`library/p1/files/${idle.fileId}`).get()).exists, 'the hourly sweep leaves an upload whose ticket is still in time');
  await sweepAll(adminDb, bucket, Date.now() + PENDING_MS + 1000);
  say(!(await exists(idle.path)) && !(await adminDb.doc(`library/p1/files/${idle.fileId}`).get()).exists, '...and removes it, bytes and record, once the ticket has run out');
  say(!(await exists(ghost)) && await exists(t1.path), '...with bytes under an id that has no record at all, and a checked-in piece stays');
  // An entry that says member AND something else is no player's entry.
  await adminDb.doc('directors/chaperone@orchestra.test').update({ roles: ['chaperone', 'member'], personnelId: 'p1' });
  await expect('a staff entry that also says member reads no file under that roster id', 'deny', () => getBytes(at(chaperone, t1.path)));
  await adminDb.doc('directors/chaperone@orchestra.test').update({ roles: ['chaperone'], personnelId: FieldValue.delete() });
  // A piece deleted while it is still arriving leaves nothing, counted or not.
  await sendIt(ana, t1.fileId, 'cy@orchestra.test');
  const [racing] = await offersOf('p3');
  const racy = { getFiles: q => bucket.getFiles(q), file: p => new Proxy(bucket.file(p), { get: (f, k) => (k === 'copy' && p === t1.path
    ? async dest => {
      await f.copy(dest);
      const [arriving] = (await adminDb.collection('library/p3/files').where('state', '==', 'copying').get()).docs;
      await remove(adminDb, bucket, cy.me, arriving.id);
    }
    : typeof f[k] === 'function' ? f[k].bind(f) : f[k]) }) };
  status('a piece deleted while it was arriving is not taken', await accept(adminDb, racy, cy.me, racing.id), 410);
  say((await adminDb.collection('library/p3/files').get()).empty && (await bucket.getFiles({ prefix: libraryPath('p3', '') }))[0].length === 0, '...and neither a record nor bytes are left behind');
  // Two devices accepting the same offer at once keep one copy between them.
  {
    const both = await Promise.all([accept(adminDb, bucket, cy.me, racing.id), accept(adminDb, bucket, cy.me, racing.id)]);
    const kept = (await adminDb.collection('library/p3/files').get()).docs;
    say(both.filter(r => r.status === 200).length === 1 && kept.length === 1 && (await bucket.getFiles({ prefix: libraryPath('p3', '') }))[0].length === 1, 'one offer accepted twice at once leaves one copy');
    for (const d of kept) await remove(adminDb, bucket, cy.me, d.id);
    await sendIt(ana, t1.fileId, 'cy@orchestra.test');
  }
  // Renamed since it was offered: the recipient gets the piece they were shown.
  const was = (await adminDb.doc(`library/p1/files/${t1.fileId}`).get()).get('title');
  await adminDb.doc(`library/p1/files/${t1.fileId}`).update({ title: 'Something else entirely' });
  const [again] = await offersOf('p3');
  const shown = await accept(adminDb, bucket, cy.me, again.id);
  say(shown.status === 200 && (await adminDb.doc(`library/p3/files/${shown.fileId}`).get()).get('title') === again.get('title') && again.get('title') === was, 'an accepted piece carries the title it was offered under');
  await adminDb.doc(`library/p1/files/${t1.fileId}`).update({ title: was });
  await remove(adminDb, bucket, cy.me, shown.fileId);
  // Offers past their time neither count nor stay.
  const old = adminDb.batch();
  for (let n = 0; n < 30; n++) old.set(adminDb.doc(`library/p3/offers/${String(n).padStart(20, 'x')}`), { from: 'p1', fileId: t1.fileId, title: 'Old', exp: Date.now() - 1000 });
  await old.commit();
  await sendIt(ana, t1.fileId, 'cy@orchestra.test');
  const fresh = await offersOf('p3');
  say(fresh.length === 1 && fresh[0].get('exp') > Date.now(), 'thirty offers past their time do not block a new one, and are cleared');
  // As it was, for what follows.
  await fresh[0]?.ref.delete();
  for (const d of (await adminDb.collection('library/p3/files').get()).docs) await d.ref.delete();
  await adminDb.doc('library/p1').update({ sentDay: FieldValue.delete(), sentCount: FieldValue.delete() });
}
{
  const sent = await sendIt(ana, t1.fileId, ' Ben@Orchestra.test ');
  say(sent.status === 200 && sent.message === SENT_WORDS, 'a piece is offered to a colleague by their Hub email');
  const [offer] = await offersOf('p2');
  say(!!offer && offer.get('fromName') === 'Ana Ruiz' && offer.get('title') === 'Sonata' && offer.get('marks') === false && offer.get('size') === 600, 'the offer carries the title, the sender\'s roster name and the size');
  say((await adminDb.collection('library/p2/files').get()).empty && !(await adminDb.doc('library/p2').get()).exists, 'nothing counts against the recipient yet');
  await expect('the recipient reads their offers', 'allow', () => getDocs(collection(ben.db, 'library/p2/offers')));
  await expect('the sender cannot read the recipient\'s offers', 'deny', () => getDocs(collection(ana.db, 'library/p2/offers')));
  await expect('the recipient cannot write an offer', 'deny', () => setDoc(doc(ben.db, `library/p2/offers/${'H'.repeat(20)}`), { from: 'p1', fileId: t1.fileId }));
  await expect('...or edit one', 'deny', () => updateDoc(doc(ben.db, `library/p2/offers/${offer.id}`), { size: 1 }));
  await expect('a member cannot offer themself a piece', 'deny', () => setDoc(doc(ben.db, `library/p2/offers/${'H'.repeat(20)}`), { from: 'p1', fileId: t1.fileId, exp: Date.now() + 1e6 }));
  // Silent, every one: the roster is not the sender's to learn.
  for (const [what, email] of [['an address that is no player', 'nobody@elsewhere.test'], ['a staff account', 'owner@orchestra.test'], ['themself', 'ana@orchestra.test']]) {
    const r = await sendIt(ana, t1.fileId, email);
    say(r.status === 200 && r.message === SENT_WORDS, `a send to ${what} answers the same words`);
  }
  await adminDb.doc('personnel/p3').update({ status: 'Inactive' });
  await sendIt(ana, t1.fileId, 'cy@orchestra.test');
  await adminDb.doc('personnel/p3').update({ status: 'Contracted' });
  say((await offersOf('p1')).length === 0 && (await offersOf('p3')).length === 0 && (await offersOf(`staff:${owner.uid}`)).length === 0 && (await offersOf('p2')).length === 1,
    '...and none of them made an offer (not a player, staff, themself, archived)');
  status('no address: refused aloud', await sendIt(ana, t1.fileId, 'ben'), 400);
  status('another member\'s file cannot be sent', await sendIt(ben, t1.fileId, 'cy@orchestra.test'), 404);

  // Accept: now it is copied, and now it counts.
  await adminDb.doc('library/p2').set({ quota: 599 }, { merge: true });
  status('a piece that does not fit the recipient\'s library is not taken', await accept(adminDb, bucket, ben.me, offer.id), 413);
  say((await offersOf('p2')).length === 1 && (await adminDb.collection('library/p2/files').get()).empty, '...and the offer waits');
  await adminDb.doc('library/p2').set({ quota: 0 }, { merge: true });
  status('another member cannot accept it', await accept(adminDb, bucket, cy.me, offer.id), 404);
  const took = await accept(adminDb, bucket, ben.me, offer.id);
  status('the recipient accepts', took, 200);
  const mine = (await adminDb.doc(`library/p2/files/${took.fileId}`).get()).data();
  say(mine.state === 'ready' && mine.size === 600 && mine.sha256 === c1.sha256 && mine.from?.name === 'Ana Ruiz' && mine.exp === undefined && mine.uid === ben.uid, 'it is in their library, named as sent by the sender');
  await expect('the recipient reads their copy', 'allow', () => getBytes(at(ben, libraryPath('p2', took.fileId))));
  await expect('the sender cannot read the recipient\'s copy', 'deny', () => getBytes(at(ana, libraryPath('p2', took.fileId))));
  say((await offersOf('p2')).length === 0, 'the offer is gone');
  say((await adminDb.collection(pagesPath('p2', await markKey(libraryPath('p2', took.fileId)))).get()).empty, 'no marks came with it');
  status('a piece that was sent to you cannot be sent on', await sendIt(ben, took.fileId, 'cy@orchestra.test'), 403);

  // Marks, only when ticked, and never under the sender's keys.
  const srcKey = await markKey(t1.path);
  const stroke = t => makeStroke('pen', 'k', [72, 72, 144, 100, 200, 90], t);
  await setDoc(doc(ana.db, pagesPath('p1', srcKey), '1'), pageWrite({ s1: stroke(1), constructor: stroke(2), toString: stroke(3), gone: { ...stroke(4), x: 5 }, junk: { tool: 'pen' } }, null, c1.sha256), { merge: true });
  await sendIt(ana, t1.fileId, 'ben@orchestra.test', true);
  const [withMarks] = await offersOf('p2');
  const took2 = await accept(adminDb, bucket, ben.me, withMarks.id);
  const key2 = await markKey(libraryPath('p2', took2.fileId));
  const page = (await adminDb.doc(`${pagesPath('p2', key2)}/1`).get()).data();
  const ids = Object.keys(page?.strokes ?? {});
  say(ids.length === 3 && ids.every(id => /^[A-Za-z0-9]{20}$/.test(id)) && Object.values(page.strokes).every(s => s.pts === stroke(1).pts && s.x === undefined && Object.keys(s).sort().join() === 'color,pts,t,tool,w'),
    'ticked: the live marks come, each rebuilt under an id the server chose', JSON.stringify(ids));
  await expect('the recipient reads those marks as their own', 'allow', () => getDoc(doc(ben.db, pagesPath('p2', key2), '1')));

  // The sender's own layers (#reader-own-layers): the ones they show come as layers, without their names; hidden and deleted ones stay.
  {
    const put = async (id, strokes) => setDoc(doc(ana.db, pagesPath('p1', await markKey(ownPath(t1.path, id))), '1'), pageWrite(strokes, null, c1.sha256), { merge: true });
    await setDoc(doc(ana.db, `markings/p1/parts/${srcKey}`), { path: t1.path, prefs: { own: {
      shownnnn: { n: 'My private words', o: 1 }, hiddennn: { n: 'Hidden words', o: 2, h: true }, deletedd: { n: 'Deleted words', o: 3, x: 5 }, emptyyyy: { n: 'Empty words', o: 4 } } } }, { merge: true });
    for (const id of ['shownnnn', 'hiddennn', 'deletedd']) await put(id, { [`${id}1`]: stroke(7) });
    await sendIt(ana, t1.fileId, 'ben@orchestra.test', true);
    // After the Send, before the answer: one more layer, and the hidden one shown. Neither was sent.
    await setDoc(doc(ana.db, `markings/p1/parts/${srcKey}`), { prefs: { own: { laterrrr: { n: 'Later words', o: 9 }, hiddennn: { h: false } } } }, { merge: true });
    await put('laterrrr', { later1: stroke(7) });
    const offer3 = (await offersOf('p2'))[0], took3 = await accept(adminDb, bucket, ben.me, offer3.id), dst = libraryPath('p2', took3.fileId);
    const settings = (await adminDb.doc(`markings/p2/parts/${await markKey(dst)}`).get()).data();
    const of = async id => (await adminDb.collection(pagesPath('p2', await markKey(ownPath(dst, id)))).get()).docs;
    say((await of('my')).length === 1 && (await of('shownnnn')).length === 1 && Object.keys((await of('shownnnn'))[0].get('strokes')).length === 1, 'a layer the sender shows arrives as a layer of its own, beside the first');
    say(!(await of('hiddennn')).length && !(await of('deletedd')).length && !(await of('laterrrr')).length, '...one hidden when it was sent, a deleted one, and one made since do not');
    say(JSON.stringify(settings?.prefs?.own) === JSON.stringify({ shownnnn: { n: 'Layer 2', o: 2 } }) && settings.path === dst, '...and none of the sender\'s names', JSON.stringify(settings));
    status('the recipient deletes that piece', await remove(adminDb, bucket, ben.me, took3.fileId), 200);
    say(!(await of('my')).length && !(await of('shownnnn')).length && !(await adminDb.doc(`markings/p2/parts/${await markKey(dst)}`).get()).exists, '...and every layer of it goes');

    // The first layer above another, and then hidden: the names count on from "My marks", and the pages are counted over every layer.
    await setDoc(doc(ana.db, `markings/p1/parts/${srcKey}`), { prefs: { own: { my: { o: 5, n: 'First words' }, laterrrr: { x: 6 }, hiddennn: { h: true } } } }, { merge: true });
    const many = adminDb.batch(), side = adminDb.collection(pagesPath('p1', await markKey(ownPath(t1.path, 'shownnnn'))));
    for (let p = 2; p <= 310; p++) many.set(side.doc(String(p)), { sha256: c1.sha256, strokes: { s: stroke(7) } });
    await many.commit();
    const take = async () => {
      await sendIt(ana, t1.fileId, 'ben@orchestra.test', true);
      const got = await accept(adminDb, bucket, ben.me, (await offersOf('p2'))[0].id), at = libraryPath('p2', got.fileId);
      const count = async id => (await adminDb.collection(pagesPath('p2', await markKey(ownPath(at, id)))).get()).size;
      const out = { own: (await adminDb.doc(`markings/p2/parts/${await markKey(at)}`).get()).get('prefs.own'), my: await count('my'), shown: await count('shownnnn') };
      await remove(adminDb, bucket, ben.me, got.fileId);
      return out;
    };
    const full = await take();
    say(full.shown === 300 && full.my === 0, 'at most 300 pages travel, every layer counted together', JSON.stringify(full));
    const fewer = adminDb.batch(); for (let p = 2; p <= 310; p++) fewer.delete(side.doc(String(p))); await fewer.commit();
    const up = await take();
    say(up.my === 1 && up.shown === 1 && up.own.my.o > up.own.shownnnn.o && up.own.my.n === undefined && up.own.shownnnn.n === 'Layer 2', 'a first layer that was not the lowest keeps its place and its own name', JSON.stringify(up));
    await setDoc(doc(ana.db, `markings/p1/parts/${srcKey}`), { prefs: { own: { my: { h: true } } } }, { merge: true });
    const bare = await take();
    say(bare.my === 0 && bare.shown === 1 && bare.own.shownnnn.n === 'Layer 2' && !bare.own.my, 'a hidden first layer is not sent either', JSON.stringify(bare));
    await setDoc(doc(ana.db, `markings/p1/parts/${srcKey}`), { prefs: { own: { my: { h: false, o: 0 } } } }, { merge: true });
  }

  // What may never be sent.
  await updateDoc(fileDoc(ana, 'p1', t1.fileId), { hire: true });
  status('hire or rental music cannot be sent', await sendIt(ana, t1.fileId, 'ben@orchestra.test'), 403);
  await updateDoc(fileDoc(ana, 'p1', t1.fileId), { hire: false });
  await sendIt(ana, t1.fileId, 'ben@orchestra.test');
  await updateDoc(fileDoc(ana, 'p1', t1.fileId), { hire: true });
  const [stale] = await offersOf('p2');
  status('...and an offer made before the tick is void', await accept(adminDb, bucket, ben.me, stale.id), 410);
  await updateDoc(fileDoc(ana, 'p1', t1.fileId), { hire: false });
  await adminDb.doc('repertoire/pc').set({ title: 'Overture', memberParts: [{ path: 'members/parts/pc/Flute 1.pdf', sha256: c1.sha256.toUpperCase(), role: 'part' }] });
  status('a part the Hub hands out cannot be sent', await sendIt(ana, t1.fileId, 'ben@orchestra.test'), 403);
  await adminDb.doc('repertoire/pc').delete();

  // Decline, and a piece deleted before it was taken.
  await sendIt(ana, t1.fileId, 'ben@orchestra.test');
  const [d1] = await offersOf('p2');
  status('another member cannot decline it', await decline(adminDb, cy.me, d1.id), 200);
  say((await offersOf('p2')).length === 1, '...their own space had no such offer, and the real one stays');
  status('the recipient declines', await decline(adminDb, ben.me, d1.id), 200);
  say((await offersOf('p2')).length === 0, 'the offer is gone, and nothing was copied');
  const brief = await add(ana, 'Short-lived');
  await sendIt(ana, brief.fileId, 'ben@orchestra.test');
  await remove(adminDb, bucket, ana.me, brief.fileId);
  const [orphan] = await offersOf('p2');
  status('an offer whose piece the sender deleted cannot be taken', await accept(adminDb, bucket, ben.me, orphan.id), 410);

  // The day's count.
  let last;
  for (let i = 0; i < SENDS_A_DAY + 1; i++) last = await sendIt(ana, t1.fileId, 'nobody@elsewhere.test');
  status(`more than ${SENDS_A_DAY} sends in a day: refused`, last, 429);
  status('...and tomorrow they send again', await send(adminDb, ana.me, { fileId: t1.fileId, email: 'nobody@elsewhere.test' }, Date.now() + 24 * 60 * 60 * 1000), 200);
}

// ═══ What the security review of 2026-12-14 (Phase 6) found, each shut ═══
{
  const today = new Date().toISOString().slice(0, 10);
  const freshDay = () => adminDb.doc('library/p1').update({ sentDay: FieldValue.delete(), sentCount: FieldValue.delete() });
  await freshDay();
  for (const d of await offersOf('p2')) await d.ref.delete();
  // One sender cannot fill a colleague's waiting places.
  for (let i = 0; i < 7; i++) await sendIt(ana, t1.fileId, 'ben@orchestra.test');
  say((await offersOf('p2')).length === 5, 'one sender holds at most five of a colleague\'s waiting places', String((await offersOf('p2')).length));
  const fromCy = await add(cy, 'From Cy');
  await sendIt(cy, fromCy.fileId, 'ben@orchestra.test');
  const cyOffer = (await offersOf('p2')).find(d => d.get('from') === 'p3');
  say(!!cyOffer, '...and another colleague\'s offer still lands');
  // A sender who has left the roster since: their library is not theirs to hand on.
  await adminDb.doc('personnel/p3').update({ status: 'Inactive' });
  status('an offer from a player who has since left the roster cannot be taken', await accept(adminDb, bucket, ben.me, cyOffer.id), 410);
  await adminDb.doc('personnel/p3').update({ status: 'Contracted' });
  // The day's count is asked before every piece is read, and a refused Hub part costs a send.
  await adminDb.doc('repertoire/pc').set({ title: 'Overture', memberParts: [{ path: 'members/parts/pc/Flute 1.pdf', sha256: c1.sha256, role: 'part' }] });
  await freshDay();
  status('a part the Hub hands out is still refused', await sendIt(ana, t1.fileId, 'ben@orchestra.test'), 403);
  say((await adminDb.doc('library/p1').get()).get('sentCount') === 1, '...and the refusal counted as one of the day\'s sends');
  await adminDb.doc('library/p1').set({ sentDay: today, sentCount: SENDS_A_DAY }, { merge: true });
  status('past the day\'s count the answer is the count, before any piece is read', await sendIt(ana, t1.fileId, 'ben@orchestra.test'), 429);
  await adminDb.doc('repertoire/pc').delete();
  // A staff offer says it is the office's, whatever name the entry carries.
  say(officeName('Ana Ruiz') === 'Ana Ruiz (office)' && officeName('') === 'The office' && officeName(undefined) === 'The office' && officeName('x'.repeat(200)).length === 99,
    'a staff account\'s offers carry "(office)" after its name');
  // A download link made after the piece was checked in does not outlive the next sweep. The emulator keeps tokens
  // apart from the metadata and never drops one (see "Dressed" above), so what is shown here is the sweep asking
  // for the link to go, on that piece, and leaving the piece; only the live bucket can show it gone.
  const linkedPath = libraryPath('p1', t1.fileId);
  await bucket.file(linkedPath).setMetadata({ metadata: { firebaseStorageDownloadTokens: 'a-link-the-owner-made' } });
  say(String((await bucket.file(linkedPath).getMetadata())[0].metadata?.firebaseStorageDownloadTokens).includes('a-link-the-owner-made'), '(a download link is on the piece)');
  const asked = [];
  const watched = { file: path => { const f = bucket.file(path); return { getMetadata: () => f.getMetadata(), setMetadata: m => { asked.push([path, m]); return f.setMetadata(m); }, delete: o => f.delete(o), exists: () => f.exists(), download: o => f.download(o), copy: d => f.copy(d) }; }, getFiles: q => bucket.getFiles(q) };
  await sweepAll(adminDb, watched);
  say(asked.some(([path, m]) => path === linkedPath && m.metadata?.firebaseStorageDownloadTokens === null) && (await bucket.file(linkedPath).exists())[0],
    'the sweep takes a download link off a piece and leaves the piece', JSON.stringify(asked));
  // As it was, for what follows.
  for (const d of await offersOf('p2')) await d.ref.delete();
  await remove(adminDb, bucket, cy.me, fromCy.fileId);
  await freshDay();
}

// ═══ Delete ═══
{
  const key = await markKey(t1.path);
  await setDoc(doc(ana.db, `markings/p1/parts/${key}`), { path: t1.path, prefs: { zoom: 2 } }, { merge: true });
  status('another member cannot delete the piece', await remove(adminDb, bucket, ben.me, t1.fileId), 200);
  say(await exists(t1.path) && (await adminDb.doc(`library/p1/files/${t1.fileId}`).get()).exists, '...their own space had no such piece, and the real one stays');
  status('the member deletes their piece', await remove(adminDb, bucket, ana.me, t1.fileId), 200);
  say(!(await exists(t1.path)) && !(await adminDb.doc(`library/p1/files/${t1.fileId}`).get()).exists, 'the bytes and the record are gone');
  say((await adminDb.collection(pagesPath('p1', key)).get()).empty && !(await adminDb.doc(`markings/p1/parts/${key}`).get()).exists, '...and so are the marks and settings on it');
  const layers = await Promise.all(['shownnnn', 'hiddennn', 'deletedd', 'laterrrr'].map(async id => (await adminDb.collection(pagesPath('p1', await markKey(ownPath(t1.path, id)))).get()).size));
  say(layers.join() === '0,0,0,0', '...and the marks on every layer they added, hidden and deleted ones too', layers.join());
  say(await getBytes(at(ana, t1.path)).then(() => false, e => /object-not-found/.test(code(e))), 'nothing is left to read');
}

// ═══ A delete that dies half way, and five hundred stale tickets (2026-12-14) ═══
{
  const f = await add(ana, 'Dies half way');
  const key = await markKey(f.path);
  await setDoc(doc(ana.db, pagesPath('p1', key), '1'), pageWrite({ s1: makeStroke('pen', 'k', [72, 72, 144, 100], 1) }, null, f.sha256, { path: f.path }), { merge: true });
  // The function dies at its first touch of the bytes: the record must already say so.
  const dying = { file: p => ({ ...bucket.file(p), delete: () => Promise.reject(new Error('the function died here')) }), getFiles: q => bucket.getFiles(q) };
  await remove(adminDb, dying, ana.me, f.fileId).then(() => say(false, 'the broken delete should have thrown'), () => {});
  const left = await adminDb.doc(`library/p1/files/${f.fileId}`).get();
  say(left.get('state') === 'gone' && left.get('exp') === 0, 'a delete that dies half way leaves a record that says so');
  say(await exists(f.path) && !(await adminDb.collection(pagesPath('p1', key)).get()).empty, '...with the bytes and the marks still there');
  await expect('a record that is going takes no upload', 'deny', () => uploadBytes(at(ana, libraryPath('p1', f.fileId)), pdf(), PDF));
  await expect('...and its owner cannot bring it back by editing it', 'deny', () => updateDoc(fileDoc(ana, 'p1', f.fileId), { title: 'Back' }));
  await begin(adminDb, bucket, ana.me, { size: 1, title: 'Sweeper' }).then(t => remove(adminDb, bucket, ana.me, t.fileId));
  say(!(await adminDb.doc(`library/p1/files/${f.fileId}`).get()).exists && !(await exists(f.path)), 'the next import finishes it: record and bytes');
  say((await adminDb.collection(pagesPath('p1', key)).get()).empty, '...and the marks, which nothing else would have found');

  const N = 500, past = Date.now() - PENDING_MS - 1000;
  for (let i = 0; i < N; i += 250) {
    const batch = adminDb.batch();
    for (let j = i; j < i + 250; j++) batch.set(adminDb.doc(`library/p1/files/${'S'.repeat(17)}${String(j).padStart(3, '0')}`), { state: 'pending', uid: ana.uid, size: 1, exp: past, title: 'x', composer: '', tags: [], hire: false, at: past });
    await batch.commit();
  }
  const t0 = Date.now();
  const after = await begin(adminDb, bucket, ana.me, { size: 600, title: 'After five hundred' });
  const took = Date.now() - t0;
  console.log(`     (five hundred stale tickets swept in ${took} ms)`);
  status('five hundred stale tickets: the next import is still let in', after, 200);
  say((await adminDb.collection('library/p1/files').get()).size === 1, '...and every stale ticket is gone');
  say(took < 60_000, '...inside a minute, not one ticket after another', `${took} ms`);
  await remove(adminDb, bucket, ana.me, after.fileId);
}

// ═══ An archived player (#roster-ended), and one taken off the roster ═══
{
  const f = await add(cy, 'Cy\'s etude');
  await adminDb.doc('personnel/p3').update({ status: 'Inactive' });
  await expect('an archived player cannot read their file', 'deny', () => getBytes(at(cy, f.path)));
  await expect('...or its record', 'deny', () => getDoc(fileDoc(cy, 'p3', f.fileId)));
  await adminDb.doc('personnel/p3').update({ status: 'Contracted' });
  await expect('back on the roster, it is there', 'allow', () => getBytes(at(cy, f.path)));
  await adminDb.doc('personnel/p3').delete();
  await expect('with the roster row gone, the file cannot be read', 'deny', () => getBytes(at(cy, f.path)));
  // A member moved to another roster row leaves the old row's library behind.
  await adminDb.doc('directors/ben@orchestra.test').update({ personnelId: 'p9' });
  await adminDb.doc('personnel/p9').set({ name: 'Okoye, Ben', status: 'Contracted' });
  await expect('a member reads nothing under a roster id that is no longer theirs', 'deny', () => getDocs(collection(ben.db, 'library/p2/files')));
}

for (const c of [ana, ben, cy, owner, librarian, chaperone, visitor, stranger]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
