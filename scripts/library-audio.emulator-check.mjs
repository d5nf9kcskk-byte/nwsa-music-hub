#!/usr/bin/env node
/**
 * Audio with a piece (#reader-longtail, docs/reader-longtail.md), asked on
 * the emulators against AISO's GENERATED rules, with the server's own code
 * (functions/src/memberLibrary.ts) and the app's own uploads:
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore,storage \
 *     --project demo-library-audio "node scripts/library-audio.emulator-check.mjs"
 *
 * Who: a member attaches audio to, and gets it from, only a piece of their
 * own library; another member, a visitor, a stranger and every staff role
 * get nothing of theirs by any path (get, list, overwrite, delete, a forged
 * ticket on the piece's record). What: one MP3, M4A or WAV of at most 25 MB
 * a piece, onto a ticket the server wrote after it counted the SAME quota as
 * the pieces; over-size, over-quota, an expired ticket and a file that is
 * not audio all fail and leave the piece as it was. It goes when the piece
 * goes, and never along with a piece that is sent. Project ids must start
 * with demo-. Everything here is made up.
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
import { accept, audioBegin, audioCommit, audioRemove, begin, commit, remove, send } from '../functions/src/memberLibrary.ts';
import { MAX_FILE_BYTES, PENDING_MS, libraryPath } from '../src/shared/library.ts';
import { audioPath } from '../src/shared/libraryAudio.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-library-audio';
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


const head = (n, start) => { const b = new Uint8Array(n).fill(0x20); b.set(start); return b; };
const mp3 = (n = 600) => head(n, Buffer.from('ID3\u0004\u0000'));
const wav = (n = 600) => { const b = head(n, Buffer.from('RIFF')); b.set(Buffer.from('WAVE'), 8); return b; };
const m4a = (n = 600) => { const b = head(n, [0, 0, 0, 0x20]); b.set(Buffer.from('ftypM4A '), 4); return b; };
const MP3 = { contentType: 'audio/mpeg' }, WAV = { contentType: 'audio/wav' }, M4A = { contentType: 'audio/mp4' };
const audioOf = async (own, id) => (await adminDb.doc(`library/${own}/files/${id}`).get()).get('audio');
/** audioBegin, the app's upload, audioCommit. */
async function attach(c, fileId, bytes = mp3(), meta = MP3) {
  const b = await audioBegin(adminDb, bucket, c.me, { fileId, size: bytes.length, type: meta.contentType });
  if (b.status !== 200) throw new Error(`audioBegin: ${b.message}`);
  await uploadBytes(at(c, b.path), bytes, meta);
  const done = await audioCommit(adminDb, bucket, c.me, fileId, b.ticket);
  if (done.status !== 200) throw new Error(`audioCommit: ${done.message}`);
  return b.path;
}

// ═══ Attaching, step by step ═══
const piece = await add(ana, 'Sonata');
const A = audioPath('p1', piece.fileId);
status('no kind named: refused', await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: 600 }), 415);
status('a kind that is not audio: refused', await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: 600, type: 'text/html' }), 415);
status('an empty file: refused', await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: 0, type: 'audio/mpeg' }), 400);
status('over 25 MB: refused', await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: MAX_FILE_BYTES + 1, type: 'audio/mpeg' }), 413);
status('a piece that is not theirs: refused', await audioBegin(adminDb, bucket, ben.me, { fileId: piece.fileId, size: 600, type: 'audio/mpeg' }), 404);
status('no such piece: refused', await audioBegin(adminDb, bucket, ana.me, { fileId: 'Z'.repeat(20), size: 600, type: 'audio/mpeg' }), 404);
{
  const p = await begin(adminDb, bucket, ana.me, { size: 600, title: 'Still arriving' });
  status('a piece still arriving takes no audio', await audioBegin(adminDb, bucket, ana.me, { fileId: p.fileId, size: 600, type: 'audio/mpeg' }), 404);
  await remove(adminDb, bucket, ana.me, p.fileId);
}
await expect('with no ticket, the member cannot upload audio to their piece', 'deny', () => uploadBytes(at(ana, A), mp3(), MP3));
for (const forged of [{ state: 'pending', uid: ana.uid, size: 600, type: 'audio/mpeg', exp: Date.now() + 60000 }, { state: 'ready', size: 1, type: 'audio/mpeg', at: 1 }, null]) {
  await expect(`the member cannot write the audio field themself (${forged?.state ?? 'null'})`, 'deny', () => updateDoc(fileDoc(ana, 'p1', piece.fileId), { audio: forged }));
}
const t1 = await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: 600, type: 'audio/mpeg' });
status('the server lets a 600-byte MP3 in', t1, 200);
say(t1.path === A, 'the ticket names the piece\'s own audio path');
{
  const a = await audioOf('p1', piece.fileId);
  say(a.state === 'pending' && a.uid === ana.uid && a.size === 600 && a.exp > Date.now() && a.n === t1.ticket, 'the ticket is a pending audio field on the piece\'s record');
  say((await adminDb.doc(`library/p1/files/${piece.fileId}`).get()).get('state') === 'ready', 'the piece itself stays ready');
}
for (const [who, c] of others) await expect(`${who} cannot upload onto the member's ticket`, 'deny', () => uploadBytes(at(c, A), mp3(), MP3));
await expect('not audio by type: refused', 'deny', () => uploadBytes(at(ana, A), mp3(), { contentType: 'application/pdf' }));
await expect('a web page by type: refused', 'deny', () => uploadBytes(at(ana, A), mp3(), { contentType: 'text/html' }));
await expect('no type at all: refused', 'deny', () => uploadBytes(at(ana, A), mp3()));
await expect('more bytes than the ticket says: refused', 'deny', () => uploadBytes(at(ana, A), mp3(601), MP3));
await expect('packed bytes: refused', 'deny', () => uploadBytes(at(ana, A), mp3(), { ...MP3, contentEncoding: 'gzip' }));
await expect('a download name of the uploader\'s choosing: refused', 'deny', () => uploadBytes(at(ana, A), mp3(), { ...MP3, contentDisposition: 'attachment; filename="x.html"' }));
await expect('a name that is no file id: refused', 'deny', () => uploadBytes(at(ana, 'members/library-audio/p1/song.mp3'), mp3(), MP3));
await expect('a folder below: refused', 'deny', () => uploadBytes(at(ana, `${A}/x`), mp3(), MP3));
await expect('the audio ticket lets no PDF onto the piece', 'deny', () => uploadBytes(at(ana, piece.path), mp3(), { contentType: 'application/pdf' }));
await expect('the member uploads their MP3', 'allow', () => uploadBytes(at(ana, A), mp3(), MP3));
await expect('a second upload onto it: refused (nothing is overwritten)', 'deny', () => uploadBytes(at(ana, A), mp3(500), MP3));
status('another member cannot commit it', await audioCommit(adminDb, bucket, ben.me, piece.fileId, t1.ticket), 404);
status('a commit that names no ticket: refused', await audioCommit(adminDb, bucket, ana.me, piece.fileId), 400);
status('a commit that names another ticket: refused', await audioCommit(adminDb, bucket, ana.me, piece.fileId, 'N'.repeat(20)), 409);
say((await audioOf('p1', piece.fileId)).state === 'pending' && await exists(A), '...and the upload it did not own is as it was');
const c1 = await audioCommit(adminDb, bucket, ana.me, piece.fileId, t1.ticket);
status('the server checks the upload', c1, 200);
{
  const a = await audioOf('p1', piece.fileId);
  say(a.state === 'ready' && a.size === 600 && a.type === 'audio/mpeg' && a.exp === undefined && a.uid === undefined && a.n === undefined, 'the record says ready, with the real size and kind, and no ticket');
}
status('commit twice answers the same', await audioCommit(adminDb, bucket, ana.me, piece.fileId, t1.ticket), 200);
await expect('an upload onto ready audio: refused', 'deny', () => uploadBytes(at(ana, A), mp3(), MP3));

// ═══ Who reaches the bytes ═══
await expect('the member reads their own audio', 'allow', () => getBytes(at(ana, A)));
for (const [who, c] of others) {
  await expect(`${who} cannot read it`, 'deny', () => getBytes(at(c, A)));
  await expect(`${who} cannot read its metadata`, 'deny', () => getMetadata(at(c, A)));
  await expect(`${who} cannot list the folder`, 'deny', () => listAll(at(c, 'members/library-audio/p1')));
  await expect(`${who} cannot delete it`, 'deny', () => deleteObject(at(c, A)));
}
await expect('the member cannot list either (nobody lists)', 'deny', () => listAll(at(ana, 'members/library-audio/p1')));
await expect('the member cannot delete the object themself (the server does)', 'deny', () => deleteObject(at(ana, A)));
await expect('...or change what it says it is', 'deny', () => updateMetadata(at(ana, A), { contentType: 'text/html' }));
await expect('nobody lists every member\'s audio', 'deny', () => listAll(at(owner, 'members/library-audio')));

// ═══ What is not audio, and what came late ═══
{
  const p = await add(ana, 'Etude');
  const P = audioPath('p1', p.fileId);
  const bad = await audioBegin(adminDb, bucket, ana.me, { fileId: p.fileId, size: 600, type: 'audio/mpeg' });
  await uploadBytes(at(ana, P), pdf(), MP3);
  status('a PDF called an MP3: refused once the server has looked', await audioCommit(adminDb, bucket, ana.me, p.fileId, bad.ticket), 415);
  say(!(await exists(P)) && (await audioOf('p1', p.fileId)) === null, 'its bytes and its ticket are gone');
  say((await adminDb.doc(`library/p1/files/${p.fileId}`).get()).get('state') === 'ready' && await exists(p.path), 'the piece is as it was');
  await expect('the spent ticket lets nothing more in', 'deny', () => uploadBytes(at(ana, P), mp3(), MP3));

  const late = await audioBegin(adminDb, bucket, ana.me, { fileId: p.fileId, size: 600, type: 'audio/wav' }, Date.now() - PENDING_MS - 1000);
  status('a ticket written eleven minutes ago', late, 200);
  await expect('...is past its time: the upload is refused', 'deny', () => uploadBytes(at(ana, P), wav(), WAV));
  status('...and so is its commit', await audioCommit(adminDb, bucket, ana.me, p.fileId, late.ticket), 404);
  say((await audioOf('p1', p.fileId)) === null, 'the late ticket is gone');

  await adminDb.doc(`library/p1/files/${p.fileId}`).update({ audio: { state: 'pending', uid: ana.uid, size: 600, type: 'audio/wav', exp: Date.now() - 1000 } });
  const Q = audioPath('p1', 'Q'.repeat(20));
  await bucket.file(Q).save(Buffer.from(mp3()), { contentType: 'audio/mpeg' });
  const again = await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: 600, type: 'audio/wav' });
  status('the next thing the member adds', again, 200);
  say((await audioOf('p1', p.fileId)) === null, '...sweeps a ticket never used');
  say(await exists(Q), '...and leaves audio bytes no record names that are newer than a ticket can be (they may be an upload on its way)');
  say(!(await exists(A)), 'asking again for a piece that has audio takes the old audio away');

  // Two tabs: the first uploads on its ticket, the second asks again, and only then the first commits.
  await uploadBytes(at(ana, A), wav(), WAV);
  const second = await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: 600, type: 'audio/wav' });
  status('the first tab\'s commit, after a second tab asked again: refused', await audioCommit(adminDb, bucket, ana.me, piece.fileId, again.ticket), 409);
  say((await audioOf('p1', piece.fileId)).state === 'pending' && (await audioOf('p1', piece.fileId)).n === second.ticket, '...the record is still the second tab\'s ticket, not "ready" with no bytes');
  await uploadBytes(at(ana, A), wav(), WAV);
  status('the second tab\'s own upload is checked in', await audioCommit(adminDb, bucket, ana.me, piece.fileId, second.ticket), 200);
  say((await audioOf('p1', piece.fileId)).type === 'audio/wav', 'a WAV is known by its own bytes');

  // The sweep, an hour on: the stray bytes are older than any ticket now, and go; checked-in audio stays.
  const hour = Date.now() + 60 * 60 * 1000;
  const later = await begin(adminDb, bucket, ana.me, { size: 1, title: 'Later' }, hour);
  status('a later add', later, 200);
  await remove(adminDb, bucket, ana.me, later.fileId);
  say(!(await exists(Q)), '...sweeps audio bytes no record names');
  say(await exists(A), '...and never audio a record names');
  {
    const w = await audioBegin(adminDb, bucket, ana.me, { fileId: p.fileId, size: 600, type: 'audio/mpeg' });
    await uploadBytes(at(ana, P), wav(), MP3);
    status('a WAV labelled an MP3: refused (what it is and what it says it is must agree)', await audioCommit(adminDb, bucket, ana.me, p.fileId, w.ticket), 415);
  }
  await attach(ana, p.fileId, m4a(), M4A);
  say((await audioOf('p1', p.fileId)).type === 'audio/mp4', 'an M4A is known by its own bytes');
  await remove(adminDb, bucket, ana.me, p.fileId);
  say(!(await exists(P)) && !(await exists(p.path)), 'deleting a piece deletes its audio');
}

// ═══ One quota for pieces and audio ═══
{
  // In: one 600-byte piece and its 600-byte audio.
  await adminDb.doc('library/p1').set({ quota: 2000 }, { merge: true });
  status('a PDF that fits only if audio were not counted: refused', await begin(adminDb, bucket, ana.me, { size: 801, title: 'Too much' }), 413);
  const q = await add(ana, 'Second', pdf(600));
  status('audio past the quota: refused', await audioBegin(adminDb, bucket, ana.me, { fileId: q.fileId, size: 201, type: 'audio/mpeg' }), 413);
  status('audio that just fits', await audioBegin(adminDb, bucket, ana.me, { fileId: q.fileId, size: 200, type: 'audio/mpeg' }), 200);
  status('a ticket holds its room before the bytes arrive', await begin(adminDb, bucket, ana.me, { size: 1, title: 'One byte' }), 413);
  const swap = await audioBegin(adminDb, bucket, ana.me, { fileId: piece.fileId, size: 600, type: 'audio/mpeg' });
  status('replacing audio gives the old audio\'s room back first', swap, 200);
  await uploadBytes(at(ana, A), mp3(), MP3);
  status('...and it is checked in', await audioCommit(adminDb, bucket, ana.me, piece.fileId, swap.ticket), 200);
  status('taking audio off a piece', await audioRemove(adminDb, bucket, ana.me, q.fileId), 200);
  say((await audioOf('p1', q.fileId)) === null && (await adminDb.doc(`library/p1/files/${q.fileId}`).get()).get('state') === 'ready', '...leaves the piece, with no audio');
  status('...and its room is free again', await begin(adminDb, bucket, ana.me, { size: 200, title: 'Fits now' }), 200);
  status('another member cannot take a member\'s audio off', await audioRemove(adminDb, bucket, ben.me, piece.fileId), 200);
  say(await exists(A) && (await audioOf('p1', piece.fileId)).state === 'ready', '...it answers, and nothing of the member\'s went');
  await adminDb.doc('library/p1').set({ quota: 0 }, { merge: true });
}

// ═══ Audio never goes along with a sent piece ═══
{
  status('the member sends the piece that has audio', await send(adminDb, ana.me, { fileId: piece.fileId, email: 'ben@orchestra.test' }), 200);
  const offer = (await adminDb.collection('library/p2/offers').get()).docs[0];
  const got = await accept(adminDb, bucket, ben.me, offer.id);
  status('the colleague takes it', got, 200);
  say((await audioOf('p2', got.fileId)) === undefined && !(await exists(audioPath('p2', got.fileId))), 'they get the piece and no audio');
  await expect('the colleague still cannot read the sender\'s audio', 'deny', () => getBytes(at(ben, A)));
  await expect('the sender cannot read under the colleague\'s copy', 'deny', () => getBytes(at(ana, audioPath('p2', got.fileId))));
}

// ═══ A staff library ═══
{
  const s = await add(librarian, 'Bowings');
  const S = await attach(librarian, s.fileId);
  await expect('a Librarian reads the audio of their own piece', 'allow', () => getBytes(at(librarian, S)));
  await expect('the Owner cannot', 'deny', () => getBytes(at(owner, S)));
  await expect('a player cannot', 'deny', () => getBytes(at(ana, S)));
  status('a chaperone has no library to attach to', await audioBegin(adminDb, bucket, chaperone.me, { fileId: s.fileId, size: 600, type: 'audio/mpeg' }), 404);
}

// ═══ When the member is gone ═══
{
  await adminDb.doc('personnel/p1').delete();
  await expect('with the roster row gone, the audio cannot be read', 'deny', () => getBytes(at(ana, A)));
}

for (const c of [ana, ben, cy, owner, librarian, chaperone, visitor, stranger]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
