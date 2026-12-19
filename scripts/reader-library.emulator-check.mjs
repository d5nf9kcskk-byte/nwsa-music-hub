#!/usr/bin/env node
/**
 * The standalone reader's library function, the server's half
 * (functions/src/readerLibrary.ts; docs/fair-copy/reader-standalone.md),
 * asked on the emulators with the reader's own access rules and the app's
 * own uploads:
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.reader.json --only auth,firestore,storage \
 *     --project demo-reader-library "node scripts/reader-library.emulator-check.mjs"
 *
 * Who: a caller is the account behind a checked token with a proven address
 * (an unproven one and a deleted one are refused), and their library is
 * their own account id, so no step reaches another person's.
 * What: a PDF of at most 200 MB, onto a ticket written after the room was
 * counted in a transaction (500 MB, or 20 GB for the one account the deploy
 * names); the bytes are read back as a stream; a file that is not a PDF, or
 * larger than its ticket said, is refused and deleted. Delete my account
 * removes everything of that person's (pieces, recordings, pictures, lists,
 * marks) and then their sign-in, and nobody else's. Project ids must start
 * with demo-. Everything here is made up.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, terminate, doc, setDoc } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, ref, uploadBytes, uploadBytesResumable } from 'firebase/storage';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import { createHash } from 'node:crypto';
import { quotaFor, readerBegin, readerCaller, readerCommit } from '../functions/src/readerLibrary.ts';
import { remove } from '../functions/src/memberLibrary.ts';
import { deleteAccount } from '../functions/src/readerDelete.ts';
import { audioPath } from '../src/shared/libraryAudio.ts';
import { markImagePath } from '../src/director/member/markings.ts';
import { READER_FILE_BYTES, READER_OWNER_QUOTA_BYTES, READER_PENDING_MS, READER_QUOTA_BYTES } from '../src/shared/readerLimits.ts';
import { libraryPath } from '../src/shared/library.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-reader-library';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const ST_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIREBASE_STORAGE_EMULATOR_HOST = ST_HOST;
const BUCKET = `${PROJECT}.appspot.com`;
const admin = initializeAdminApp({ projectId: PROJECT, storageBucket: BUCKET });
const db = getAdminFirestore(admin);
const adminAuth = getAdminAuth(admin);
const bucket = getAdminStorage(admin).bucket();

let failed = 0;
let asked = 0;
const say = (ok, label, detail = '') => { asked++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail && !ok ? ` (${detail})` : ''}`); };
const status = (label, got, want) => say(got.status === want, label, `wanted ${want}, got ${got.status} ${got.message ?? ''}`);

const apps = [];
function client(name) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT, storageBucket: BUCKET }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const fs = getFirestore(app);
  connectFirestoreEmulator(fs, ...FS_HOST.split(':').map((v, i) => (i ? Number(v) : v)));
  const st = getStorage(app);
  connectStorageEmulator(st, ...ST_HOST.split(':').map((v, i) => (i ? Number(v) : v)));
  return { auth, fs, st };
}
async function google(who) {
  const c = client(who);
  const { user } = await signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@example.test`, email_verified: true })));
  return Object.assign(c, { uid: user.uid, user, email: `${who}@example.test` });
}

const PDF = { contentType: 'application/pdf' };
const pdf = n => { const b = new Uint8Array(n); b.set(new TextEncoder().encode('%PDF-1.7\n')); return b; };
const caller = async c => readerCaller(adminAuth, await c.user.getIdToken());
const upload = (c, path, bytes) => new Promise((done, fail) => uploadBytesResumable(ref(c.st, path), bytes, PDF).on('state_changed', null, fail, done));
const exists = async path => (await bucket.file(path).exists())[0];
const record = (owner, id) => db.doc(`library/${owner}/files/${id}`).get();

// ── Who is asking ──
const ana = await google('ana');
const ben = await google('ben');
const owner = await google('owner');
const anaCaller = await caller(ana);
say(anaCaller?.owner === ana.uid && anaCaller?.uid === ana.uid, 'a proven account is a caller, and its library is its own account id');
{
  const c = client('dee');
  const { user } = await createUserWithEmailAndPassword(c.auth, 'dee@example.test', 'correct horse battery');
  say(await readerCaller(adminAuth, await user.getIdToken()) === null, 'an account whose address is not proven is no caller');
  say(await readerCaller(adminAuth, 'not a token') === null, 'a made-up token is no caller');
  const gone = await google('gone');
  const token = await gone.user.getIdToken();
  await adminAuth.deleteUser(gone.uid);
  say(await readerCaller(adminAuth, token) === null, 'a deleted account\'s token is no caller');
}
say(quotaFor('Owner@Example.test', 'owner@example.test') === READER_OWNER_QUOTA_BYTES, 'the account the deploy names has the owner\'s room, whatever the letters\' case');
say(quotaFor('ana@example.test', 'owner@example.test') === READER_QUOTA_BYTES && quotaFor('ana@example.test', undefined) === READER_QUOTA_BYTES && quotaFor('', '') === READER_QUOTA_BYTES,
  'everyone else, and everyone when no owner is named, has the ordinary room');

// ── Begin: the limits ──
const meta = { title: 'Prelude', composer: 'Someone' };
status('no title: refused', await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { size: 10 }), 400);
status('an empty file: refused', await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: 0 }), 400);
status('a size that is not a whole number: refused', await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: '10' }), 400);
status('one byte over 200 MB: refused before any ticket', await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: READER_FILE_BYTES + 1 }), 413);

// ── A PDF, all the way ──
const small = pdf(4096);
const t1 = await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: small.length });
status('a PDF: a ticket', t1, 200);
say(t1.path === libraryPath(ana.uid, t1.fileId), 'the ticket is for a path in the caller\'s own library');
{
  const r = await record(ana.uid, t1.fileId);
  const exp = Number(r.get('exp'));
  say(r.get('state') === 'pending' && exp > Date.now() + READER_PENDING_MS - 60_000, 'the ticket stands for an hour, for a large file on a slow line');
  say((await db.doc(`library/${ana.uid}`).get()).get('quota') === READER_QUOTA_BYTES, 'the room is written by the server on the library\'s own record');
}
await upload(ana, t1.path, small);
const c1 = await readerCommit(db, bucket, anaCaller, t1.fileId);
status('the PDF is checked in', c1, 200);
say(c1.sha256 === createHash('sha256').update(small).digest('hex') && c1.size === small.length, 'its sha256 and size are the bytes\' own, read as a stream');
say((await record(ana.uid, t1.fileId)).get('state') === 'ready', 'and its record says ready');
status('checking it in again answers the same', await readerCommit(db, bucket, anaCaller, t1.fileId), 200);

// ── Another person's piece ──
const benCaller = await caller(ben);
status('Ben cannot check in Ana\'s piece (his own library has no such file)', await readerCommit(db, bucket, benCaller, t1.fileId), 404);
await remove(db, bucket, benCaller, t1.fileId);
say(await exists(t1.path) && (await record(ana.uid, t1.fileId)).exists, 'nor delete it: deleting names only his own library');

// ── Not a PDF ──
{
  const t = await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: 64 });
  await upload(ana, t.path, new TextEncoder().encode('<html>not a score</html>'.padEnd(64, ' ')));
  status('bytes that are not a PDF, sent as one: refused', await readerCommit(db, bucket, anaCaller, t.fileId), 415);
  say(!(await exists(t.path)) && !(await record(ana.uid, t.fileId)).exists, 'and the bytes and the record are deleted');
}
// ── Where a PDF's mark may sit: within its first kilobyte, as a PDF reader looks ──
for (const [at, want, label] of [[1019, 200, 'a PDF whose mark ends at its 1,024th byte: taken'], [1020, 415, 'one whose mark runs past the first kilobyte: refused']]) {
  const b = new Uint8Array(2048).fill(0x20); b.set(new TextEncoder().encode('%PDF-1.7'), at);
  const t = await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: b.length });
  await upload(ana, t.path, b);
  status(label, await readerCommit(db, bucket, anaCaller, t.fileId), want);
  if (want === 200) await remove(db, bucket, anaCaller, t.fileId);
}
// ── Larger than the ticket ──
{
  const t = await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: 100 });
  let refused = false;
  await upload(ana, t.path, pdf(200)).catch(() => { refused = true; });
  say(refused, 'more bytes than the ticket says: refused by the rule');
  status('so there is nothing to check in', await readerCommit(db, bucket, anaCaller, t.fileId), 409);
  // The same, placed by hand past the rule (a function that died half way): the server measures it itself.
  await bucket.file(t.path).save(Buffer.from(pdf(200)), { contentType: 'application/pdf' });
  status('bytes larger than the ticket, found by the server: refused', await readerCommit(db, bucket, anaCaller, t.fileId), 413);
  say(!(await exists(t.path)) && !(await record(ana.uid, t.fileId)).exists, 'and deleted');
}
// ── A ticket past its time ──
{
  const t = await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: 64 });
  await upload(ana, t.path, pdf(64));
  await db.doc(`library/${ana.uid}/files/${t.fileId}`).update({ exp: Date.now() - 1 });
  status('a ticket past its time is not checked in', await readerCommit(db, bucket, anaCaller, t.fileId), 404);
  say(!(await exists(t.path)), 'and its bytes are deleted');
}

// ── The room ──
async function fill(uid, bytes) {
  await db.doc(`library/${uid}/files/filler000000000000000`).set({ state: 'ready', size: bytes, uid, title: 'Filler', at: Date.now() });
}
await fill(ben.uid, READER_QUOTA_BYTES - 1000);
status('the ordinary room is 500 MB: a piece that would pass it is refused', await readerBegin(db, bucket, benCaller, quotaFor(ben.email, owner.email), { ...meta, size: 2000 }), 413);
status('one that fits is let in', await readerBegin(db, bucket, benCaller, quotaFor(ben.email, owner.email), { ...meta, size: 900 }), 200);
status('and then the room is full', await readerBegin(db, bucket, benCaller, quotaFor(ben.email, owner.email), { ...meta, size: 200 }), 413);
const ownerCaller = await caller(owner);
await fill(owner.uid, READER_QUOTA_BYTES - 1000);
status('the owner\'s account has 20 GB: the same piece fits', await readerBegin(db, bucket, ownerCaller, quotaFor(owner.email, owner.email), { ...meta, size: 2000 }), 200);
await fill(owner.uid, READER_OWNER_QUOTA_BYTES - 1000);
status('and past 20 GB it does not', await readerBegin(db, bucket, ownerCaller, quotaFor(owner.email, owner.email), { ...meta, size: 2000 }), 413);
// A library's record says its room, and only the server writes it: no device can raise it (firestore.reader.rules).
{
  let refused = false;

  await setDoc(doc(ben.fs, `library/${ben.uid}`), { quota: READER_OWNER_QUOTA_BYTES }, { merge: true }).catch(() => { refused = true; });
  say(refused, 'a device cannot raise its own room');
  status('and the server writes the room again at every begin', await readerBegin(db, bucket, benCaller, quotaFor(ben.email, owner.email), { ...meta, size: 200 }), 413);
}

// ── A large PDF, read as a stream ──
{
  const big = pdf(40 * 1024 * 1024);
  const t = await readerBegin(db, bucket, anaCaller, READER_QUOTA_BYTES, { ...meta, size: big.length });
  await upload(ana, t.path, big);
  const c = await readerCommit(db, bucket, anaCaller, t.fileId);
  status('a 40 MB PDF (past an orchestra\'s 25 MB) is checked in', c, 200);
  say(c.sha256 === createHash('sha256').update(big).digest('hex'), 'with its own sha256');
}

// ── Delete ──
status('Ana deletes her piece', await remove(db, bucket, anaCaller, t1.fileId), 200);
say(!(await exists(t1.path)) && !(await record(ana.uid, t1.fileId)).exists, 'its bytes and record are gone');

// ── Delete my account ──
{
  const cy = await google('cy');
  const cyCaller = await caller(cy);
  const t = await readerBegin(db, bucket, cyCaller, READER_QUOTA_BYTES, { ...meta, size: 64 });
  await upload(cy, t.path, pdf(64));
  status('Cy has a piece', await readerCommit(db, bucket, cyCaller, t.fileId), 200);
  // A recording, a picture, a list, marks and a stray object, placed as the app would leave them.
  await bucket.file(audioPath(cy.uid, t.fileId)).save(Buffer.from('ID3 recording'), { contentType: 'audio/mpeg' });
  await bucket.file(markImagePath(cy.uid, 'Pic00000000000000000')).save(Buffer.from([0xff, 0xd8, 0xff]), { contentType: 'image/jpeg' });
  await bucket.file(libraryPath(cy.uid, 'Stray000000000000000')).save(Buffer.from('%PDF-1.7'), { contentType: 'application/pdf' });
  await db.doc(`library/${cy.uid}/setlists/00`).set({ name: 'Recital', items: '[]', at: 1 });
  await db.doc(`markings/${cy.uid}/parts/${'a'.repeat(40)}/pages/1`).set({ sha256: 'x', strokes: {} });
  await db.doc(`markings/${cy.uid}/parts/${'b'.repeat(40)}`).set({ prefs: { zoom: 1 } });
  const benBefore = (await bucket.getFiles({ prefix: `members/library/${ben.uid}/` }))[0].length;
  const deleted = [];
  await cy.user.getIdToken(true);
  await deleteAccount(db, bucket, { revokeRefreshTokens: uid => adminAuth.revokeRefreshTokens(uid), deleteUser: async uid => { deleted.push(uid); await adminAuth.deleteUser(uid); } }, cy.uid);
  const left = (await Promise.all([`members/library/${cy.uid}/`, `members/library-audio/${cy.uid}/`, `members/markImages/${cy.uid}/`]
    .map(prefix => bucket.getFiles({ prefix })))).reduce((n, [f]) => n + f.length, 0);
  say(left === 0, 'Cy\'s pieces, recording, picture and a stray file are all gone', `${left} left`);
  const lists = (await db.doc(`library/${cy.uid}`).listCollections()).length + (await db.doc(`markings/${cy.uid}`).listCollections()).length;
  say(lists === 0 && !(await db.doc(`library/${cy.uid}`).get()).exists, 'and her records, setlists, marks and settings', `${lists} collections left`);
  say(deleted.length === 1 && deleted[0] === cy.uid && !(await adminAuth.getUser(cy.uid).then(() => true, () => false)), 'and her sign-in, last');
  say((await bucket.getFiles({ prefix: `members/library/${ben.uid}/` }))[0].length === benBefore && (await adminAuth.getUser(ben.uid).then(() => true, () => false)),
    'Ben\'s library and sign-in are untouched');
  say(await readerCaller(adminAuth, await cy.user.getIdToken().catch(() => 'gone')) === null, 'a token from the deleted account is no caller');
  // Another device of hers, still holding a token from before: it puts nothing back.
  let back = 0;
  await setDoc(doc(cy.fs, `markings/${cy.uid}/parts/${'a'.repeat(40)}/pages/2`), { sha256: 'x', strokes: {} }).then(() => { back++; }, () => {});
  await setDoc(doc(cy.fs, `library/${cy.uid}/setlists/01`), { name: 'Again', items: '[]', at: 2 }).then(() => { back++; }, () => {});
  await uploadBytes(ref(cy.st, markImagePath(cy.uid, 'Pic11111111111111111')), new Uint8Array([0xff, 0xd8, 0xff]), { contentType: 'image/jpeg' }).then(() => { back++; }, () => {});
  say(back === 0, 'a device still signed in to the deleted account writes nothing back (marks, a setlist, a picture)', `${back} written`);
  let refused = false;
  await deleteAccount(db, bucket, { revokeRefreshTokens: async () => {}, deleteUser: async () => {} }, '../ben').catch(() => { refused = true; });
  say(refused, 'an account id that is not one is refused before anything is deleted');
}

for (const c of [ana, ben, owner]) await terminate(c.fs).catch(() => {});
await Promise.all(apps.map(a => deleteApp(a).catch(() => {})));
console.log(`\n${asked} asked, ${failed} failed`);
process.exit(failed ? 1 : 0);
