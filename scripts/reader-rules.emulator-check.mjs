#!/usr/bin/env node
/**
 * The standalone reader's own access rules (firestore.reader.rules,
 * storage.reader.rules; docs/fair-copy/reader-standalone.md), asked on the
 * emulators against the files as they are:
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.reader.json --only auth,firestore,storage \
 *     --project demo-reader "node scripts/reader-rules.emulator-check.mjs"
 *
 * Who: a person reaches their own marks, settings, library and setlists,
 * and only once their address is proven. Another person, an account whose
 * address is not proven, and a visitor reach none of it by any path (get,
 * list, a query across everyone, write, delete, a forged ticket).
 * What: a PDF of at most 200 MB and a recording of at most 25 MB, each only
 * onto a ticket the server wrote for this account, not expired, for no more
 * bytes than it says; never over an object already there; no client makes,
 * changes or deletes a file or its record; no other path or collection is
 * open. A picture on one's own marks is one JPEG of at most 2 MB, its
 * owner's alone, made once. Project ids must start with demo-. Everything
 * here is made up.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, sendSignInLinkToEmail, signInWithEmailLink, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, collection, collectionGroup, query, where, terminate,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator, ref, getBytes, uploadBytes, uploadBytesResumable, listAll, deleteObject, updateMetadata } from 'firebase/storage';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import { READER_FILE_BYTES } from '../src/shared/readerLimits.ts';
import { MAX_FILE_BYTES as MAX_AUDIO_BYTES, PENDING_MS, itemsText, libraryPath } from '../src/shared/library.ts';
import { MAX_PICTURE_BYTES, makeStroke, markImagePath, markKey, pagesPath, pageWrite } from '../src/director/member/markings.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-reader';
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
let asked = 0;
const say = (ok, label, detail = '') => { asked++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail && !ok ? ` (${detail})` : ''}`); };
const code = e => e?.code ?? String(e);
async function expect(label, want, fn) {
  try { await fn(); say(want === 'allow', label, `wanted ${want}, got allow`); }
  catch (e) {
    const denied = /permission-denied|unauthorized|PERMISSION_DENIED/i.test(code(e));
    say(want === 'deny' && denied && !/maximum of \d+ expressions/i.test(e?.message ?? ''), label, `wanted ${want}, got ${code(e)} ${e?.message ?? ''}`);
  }
}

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
/** A Google account: Google proves the address. */
async function google(who) {
  const c = client(who);
  const { user } = await signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@example.test`, email_verified: true })));
  return Object.assign(c, { uid: user.uid });
}
/** An account made by a sign-in link, as the reader makes one: the link proves the address by arriving. */
async function byLink(who) {
  const c = client(who);
  await sendSignInLinkToEmail(c.auth, `${who}@example.test`, { url: 'https://reader.fair-copy.example/', handleCodeInApp: true });
  const { oobCodes } = await (await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  const { user } = await signInWithEmailLink(c.auth, `${who}@example.test`, oobCodes.filter(o => o.email === `${who}@example.test`).at(-1).oobLink);
  return Object.assign(c, { uid: user.uid });
}
/** An email account whose address nothing has proven (the reader's server refuses to make one; the rules refuse it all the same). */
async function unprovenAccount(who) {
  const c = client(who);
  const { user } = await createUserWithEmailAndPassword(c.auth, `${who}@example.test`, 'correct horse battery');
  return Object.assign(c, { uid: user.uid });
}

const ana = await google('ana');
const ben = await google('ben');
const cy = await byLink('cy');
const unproven = await unprovenAccount('dee');
const visitor = client('visitor');
const others = [['another person', ben], ['an account whose address is not proven', unproven], ['a visitor', visitor]];

const pdf = (n = 600) => { const b = new Uint8Array(n).fill(0x20); b.set(Buffer.from('%PDF-1.7\n')); return b; };
const PDF = { contentType: 'application/pdf' };
const at = (c, path) => ref(c.st, path);
const fid = s => (s + 'A'.repeat(20)).slice(0, 20);
/** What the server writes before an upload: the file's record, pending, for this account. */
async function ticket(owner, file, { uid, size = 4096, exp = Date.now() + PENDING_MS, audio } = {}) {
  await adminDb.doc(`library/${owner}/files/${file}`).set({
    state: 'pending', uid, size, exp, title: 'Syrinx', composer: '', tags: [], hire: false, at: 1,
    ...(audio ? { audio } : {}),
  });
}

// ═══ 1. Marks and settings: one's own only ═══
const key = await markKey('members/library/x/' + fid('m'));
/** The reader's one write (markStore.ts): pageWrite, merged. */
const page = pageWrite({ s1: makeStroke('pen', 'k', [72, 72, 144, 100], 1) }, deleteField(), 'a'.repeat(64), { path: 'members/library/x/' + fid('m'), part: 'Syrinx' });
const pages = uid => pagesPath(uid, key);
await expect('a person writes their own marks', 'allow', () => setDoc(doc(ana.db, pages(ana.uid), '1'), page, { merge: true }));
await expect('a person reads their own marks', 'allow', () => getDocs(collection(ana.db, pages(ana.uid))));
await expect('an email-link account writes its own marks', 'allow', () => setDoc(doc(cy.db, pages(cy.uid), '2'), page, { merge: true }));
await expect('a person keeps settings for a piece', 'allow', () => setDoc(doc(ana.db, `markings/${ana.uid}/parts`, key), { prefs: { zoom: 1.2 }, path: 'x' }, { merge: true }));
await expect('a page id that is not a page: refused', 'deny', () => setDoc(doc(ana.db, pages(ana.uid), 'zz'), page));
await expect('a part id that is not a key: refused', 'deny', () => setDoc(doc(ana.db, pagesPath(ana.uid, 'nope'), '1'), page));
await expect('a key the rules do not name: refused', 'deny', () => setDoc(doc(ana.db, pages(ana.uid), '3'), { ...page, extra: 1 }));
await expect('a stroke map past 1500: refused', 'deny', () => setDoc(doc(ana.db, pages(ana.uid), '4'),
  { sha256: 'a', strokes: Object.fromEntries(Array.from({ length: 1501 }, (_, i) => [`s${i}`, 1])) }));
await expect('settings with a key the rules do not name: refused', 'deny', () => setDoc(doc(ana.db, `markings/${ana.uid}/parts`, key), { prefs: {}, owner: 'x' }));
await expect('settings under a name that is not a piece\'s key: refused', 'deny', () => setDoc(doc(ana.db, `markings/${ana.uid}/parts`, 'not-a-key'), { prefs: {} }));
await expect('marks under a name that is not a piece\'s key: refused', 'deny', () => setDoc(doc(ana.db, pagesPath(ana.uid, 'not-a-key'), '1'), page, { merge: true }));
await expect('settings naming a path past 500 characters: refused', 'deny', () => setDoc(doc(ana.db, `markings/${ana.uid}/parts`, key), { prefs: {}, path: 'x'.repeat(501) }));
await expect('settings past 20: refused', 'deny', () => setDoc(doc(ana.db, `markings/${ana.uid}/parts`, key), { prefs: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`p${i}`, 1])) }));
await expect('a person cannot delete a page of marks (erasing is a tombstone)', 'deny', () => deleteDoc(doc(ana.db, pages(ana.uid), '1')));
await expect('marks under an orchestra\'s owner form (staff:<uid>): refused', 'deny', () => setDoc(doc(ana.db, pagesPath(`staff:${ana.uid}`, key), '1'), page));
for (const [who, c] of others) {
  await expect(`${who} cannot read a person's marks`, 'deny', () => getDocs(collection(c.db, pages(ana.uid))));
  await expect(`${who} cannot read one page of them`, 'deny', () => getDoc(doc(c.db, pages(ana.uid), '1')));
  await expect(`${who} cannot write a person's marks`, 'deny', () => setDoc(doc(c.db, pages(ana.uid), '5'), page, { merge: true }));
  await expect(`${who} cannot read a person's settings`, 'deny', () => getDoc(doc(c.db, `markings/${ana.uid}/parts`, key)));
  await expect(`${who} cannot write a person's settings`, 'deny', () => setDoc(doc(c.db, `markings/${ana.uid}/parts`, key), { prefs: {} }, { merge: true }));
}
await expect('an account whose address is not proven cannot write even its own marks', 'deny', () => setDoc(doc(unproven.db, pages(unproven.uid), '1'), page));
await expect('nor read them', 'deny', () => getDocs(collection(unproven.db, pages(unproven.uid))));
await expect('nobody lists whose marks there are', 'deny', () => getDocs(collection(ana.db, 'markings')));
await expect('nobody queries every person\'s pages at once', 'deny', () => getDocs(collectionGroup(ana.db, 'pages')));
await expect('nor every person\'s settings', 'deny', () => getDocs(query(collectionGroup(ana.db, 'parts'), where('path', '==', 'x'))));

// ═══ 2. The library's lists ═══
const ready = fid('ready');
await adminDb.doc(`library/${ana.uid}`).set({ used: 600, files: 1 });
await adminDb.doc(`library/${ana.uid}/files/${ready}`).set({ state: 'ready', uid: ana.uid, size: 600, title: 'Syrinx', composer: 'Debussy', tags: [], hire: false, at: 1, sha256: 'a'.repeat(64) });
const pending = fid('pend');
await ticket(ana.uid, pending, { uid: ana.uid });
await expect('a person reads their library\'s summary', 'allow', () => getDoc(doc(ana.db, 'library', ana.uid)));
await expect('a person lists their own files', 'allow', () => getDocs(collection(ana.db, `library/${ana.uid}/files`)));
await expect('a person lists their own offers (always none here)', 'allow', () => getDocs(collection(ana.db, `library/${ana.uid}/offers`)));
await expect('a person renames a ready file and sets its composer and tags', 'allow', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { title: 'Syrinx (flute)', composer: 'C. Debussy', tags: ['solo'], hire: false }));
await expect('a person cannot rename a file still uploading', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, pending), { title: 'x' }));
await expect('a person cannot change a file\'s size', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { size: 1 }));
await expect('nor its state', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, pending), { state: 'ready' }));
await expect('nor its fingerprint', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { sha256: 'b'.repeat(64) }));
await expect('nor stretch a ticket\'s time or bytes', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, pending), { exp: Date.now() + 1e9, size: 1e12 }));
await expect('an empty title: refused', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { title: '' }));
await expect('ten tags of 31 letters (past 300 in all): refused', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { tags: Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(31, 'x')) }));
await expect('a composer past 120 letters: refused', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { composer: 'x'.repeat(121) }));
await expect('the hire tick taken off the record: refused', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { hire: deleteField() }));
await expect('the hire tick as a word: refused', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { hire: 'yes' }));
await expect('eleven tags: refused', 'deny', () => updateDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }));
await expect('a person cannot make a file record (the server counts the quota first)', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/files`, fid('mine')), { state: 'pending', uid: ana.uid, size: 1e12, exp: Date.now() + 1e9 }));
await expect('nor write a ticket for a file already ready', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/files`, ready), { state: 'pending', uid: ana.uid, size: 1e12, exp: Date.now() + 1e9 }));
await expect('nor delete a file record', 'deny', () => deleteDoc(doc(ana.db, `library/${ana.uid}/files`, ready)));
await expect('nor raise their own quota', 'deny', () => setDoc(doc(ana.db, 'library', ana.uid), { quota: 1e15 }, { merge: true }));
await expect('nor write their own byte count', 'deny', () => updateDoc(doc(ana.db, 'library', ana.uid), { used: 0 }));
await expect('nor write an offer to themselves', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/offers`, 'x'), { from: 'x' }));
await expect('nor write an offer to someone else', 'deny', () => setDoc(doc(ana.db, `library/${ben.uid}/offers`, 'x'), { from: ana.uid }));
const list = itemsText([{ k: 'lib', id: ready }]);
await expect('a person makes a setlist', 'allow', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '00'), { name: 'Recital', items: list, at: Date.now() }));
await expect('and changes it', 'allow', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '00'), { name: 'Recital, June', items: list, at: Date.now() }));
await expect('the fifty-first setlist slot: refused', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '50'), { name: 'x', items: list, at: 1 }));
await expect('a setlist with a key the rules do not name: refused', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '01'), { name: 'x', items: list, at: 1, owner: 'x' }));
await expect('a setlist past its size: refused', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '01'), { name: 'x', items: 'x'.repeat(100001), at: 1 }));
await expect('a setlist name past 120 letters: refused', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '01'), { name: 'x'.repeat(121), items: list, at: 1 }));
await expect('a setlist whose time is not a number: refused', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '01'), { name: 'x', items: list, at: 'now' }));
await expect('a setlist with no name: refused', 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/setlists`, '01'), { name: '', items: list, at: 1 }));
for (const [who, c] of others) {
  await expect(`${who} cannot read a person's library summary`, 'deny', () => getDoc(doc(c.db, 'library', ana.uid)));
  await expect(`${who} cannot list a person's files`, 'deny', () => getDocs(collection(c.db, `library/${ana.uid}/files`)));
  await expect(`${who} cannot read one file record`, 'deny', () => getDoc(doc(c.db, `library/${ana.uid}/files`, ready)));
  await expect(`${who} cannot rename a person's file`, 'deny', () => updateDoc(doc(c.db, `library/${ana.uid}/files`, ready), { title: 'Mine now' }));
  await expect(`${who} cannot read a person's setlists`, 'deny', () => getDocs(collection(c.db, `library/${ana.uid}/setlists`)));
  await expect(`${who} cannot write a person's setlist`, 'deny', () => setDoc(doc(c.db, `library/${ana.uid}/setlists`, '02'), { name: 'x', items: list, at: 1 }));
  await expect(`${who} cannot delete a person's setlist`, 'deny', () => deleteDoc(doc(c.db, `library/${ana.uid}/setlists`, '00')));
  await expect(`${who} cannot read a person's offers`, 'deny', () => getDocs(collection(c.db, `library/${ana.uid}/offers`)));
}
await expect('an account whose address is not proven cannot read its own library', 'deny', () => getDoc(doc(unproven.db, 'library', unproven.uid)));
await expect('nor make a setlist', 'deny', () => setDoc(doc(unproven.db, `library/${unproven.uid}/setlists`, '00'), { name: 'x', items: list, at: 1 }));
await expect('nobody lists whose libraries there are', 'deny', () => getDocs(collection(ana.db, 'library')));
await expect('nobody queries every person\'s files at once', 'deny', () => getDocs(collectionGroup(ana.db, 'files')));
await expect('nor every person\'s setlists', 'deny', () => getDocs(collectionGroup(ana.db, 'setlists')));
await expect('a person deletes their own setlist', 'allow', () => deleteDoc(doc(ana.db, `library/${ana.uid}/setlists`, '00')));

// ═══ 3. Nothing else is open ═══
for (const [path, id] of [['directors', 'ana@example.test'], ['turns/x/leads', ana.uid], ['partLayers', key], ['partFetches', ana.uid], ['memberMailQueue', 'x'], ['mail', 'x'], ['users', ana.uid], ['anything', 'x']]) {
  await expect(`no write at ${path}`, 'deny', () => setDoc(doc(ana.db, path, id), { a: 1 }));
  await expect(`no read at ${path}`, 'deny', () => getDoc(doc(ana.db, path, id)));
}
await expect(`no library turns (Turn together is not in the reader)`, 'deny', () => setDoc(doc(ana.db, `library/${ana.uid}/turns`, ready), { page: 1, at: 1, name: '' }));

// ═══ 4. Files: one's own, onto the server's ticket ═══
const up = fid('up');
await ticket(ana.uid, up, { uid: ana.uid, size: 4096 });
await expect('a PDF onto one\'s own ticket', 'allow', () => uploadBytes(at(ana, libraryPath(ana.uid, up)), pdf(4096), PDF));
await expect('and over it again: refused (no replacing an object)', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, up)), pdf(600), PDF));
await expect('the owner gets their own file', 'allow', () => getBytes(at(ana, libraryPath(ana.uid, up))));
await expect('the owner cannot list their folder', 'deny', () => listAll(at(ana, `members/library/${ana.uid}`)));
await expect('the owner cannot delete a file (the server does)', 'deny', () => deleteObject(at(ana, libraryPath(ana.uid, up))));
await expect('the owner cannot change its type afterwards', 'deny', () => updateMetadata(at(ana, libraryPath(ana.uid, up)), { contentType: 'text/html' }));
for (const [who, c] of others) {
  await expect(`${who} cannot get a person's file`, 'deny', () => getBytes(at(c, libraryPath(ana.uid, up))));
  await expect(`${who} cannot list a person's files`, 'deny', () => listAll(at(c, `members/library/${ana.uid}`)));
  await expect(`${who} cannot delete a person's file`, 'deny', () => deleteObject(at(c, libraryPath(ana.uid, up))));
}
const noTicket = fid('none');
await expect('no ticket: refused', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, noTicket)), pdf(), PDF));
const late = fid('late');
await ticket(ana.uid, late, { uid: ana.uid, exp: Date.now() - 1000 });
await expect('an expired ticket: refused', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, late)), pdf(), PDF));
const small = fid('small');
await ticket(ana.uid, small, { uid: ana.uid, size: 1000 });
await expect('more bytes than the ticket says: refused', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, small)), pdf(1001), PDF));
await expect('not a PDF by type: refused', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, small)), pdf(600), { contentType: 'text/html' }));
await expect('a PDF type with an encoding of one\'s choosing: refused', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, small)), pdf(600), { contentType: 'application/pdf', contentEncoding: 'gzip' }));
await expect('a PDF type with a file name of one\'s choosing: refused', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, small)), pdf(600), { contentType: 'application/pdf', contentDisposition: 'attachment; filename="x.html"' }));
const bens = fid('bens');
await ticket(ana.uid, bens, { uid: ben.uid });
await expect('a ticket in a person\'s folder naming someone else: the someone else is refused', 'deny', () => uploadBytes(at(ben, libraryPath(ana.uid, bens)), pdf(), PDF));
await expect('and so is the owner, whose ticket it is not', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, bens)), pdf(), PDF));
const benOwn = fid('benown');
await ticket(ben.uid, benOwn, { uid: ben.uid });
await expect('a person cannot upload into another person\'s folder on their own ticket', 'deny', () => uploadBytes(at(ana, libraryPath(ben.uid, benOwn)), pdf(), PDF));
const odd = 'short';
await ticket(ana.uid, odd, { uid: ana.uid });
await expect('a file name that is not a server id: refused', 'deny', () => uploadBytes(at(ana, libraryPath(ana.uid, odd)), pdf(), PDF));
const unp = fid('unp');
await ticket(unproven.uid, unp, { uid: unproven.uid });
await expect('an account whose address is not proven cannot upload, even onto its own ticket', 'deny', () => uploadBytes(at(unproven, libraryPath(unproven.uid, unp)), pdf(), PDF));
await expect('a visitor cannot upload anywhere', 'deny', () => uploadBytes(at(visitor, libraryPath(ana.uid, small)), pdf(), PDF));
for (const path of ['members/parts/x/y.pdf', `members/library/${ana.uid}`, 'anything/x.pdf', `exports/${ana.uid}.zip`]) {
  await expect(`no upload at ${path}`, 'deny', () => uploadBytes(at(ana, path), pdf(), PDF));
}

// The size limit is the rule's own, whatever the ticket says. In pieces, as the app uploads (libraryStore.ts):
// the emulator refuses a 200 MB body in one request before any rule is asked.
const resumable = (c, path, bytes) => new Promise((done, failed) => uploadBytesResumable(at(c, path), bytes, PDF).on('state_changed', null, failed, done));
const huge = fid('huge');
await ticket(ana.uid, huge, { uid: ana.uid, size: READER_FILE_BYTES * 2 });
await expect('200 MB onto a big ticket: let in', 'allow', () => resumable(ana, libraryPath(ana.uid, huge), pdf(READER_FILE_BYTES)));
const over = fid('over');
await ticket(ana.uid, over, { uid: ana.uid, size: READER_FILE_BYTES * 2 });
await expect('one byte over 200 MB onto any ticket: refused by the rule', 'deny', () => resumable(ana, libraryPath(ana.uid, over), pdf(READER_FILE_BYTES + 1)));

// ═══ 5. A recording beside a piece ═══
const wav = n => { const b = new Uint8Array(n); b.set(Buffer.from('RIFF')); return b; };
const piece = fid('piece');
await ticket(ana.uid, piece, { uid: ana.uid, audio: { state: 'pending', uid: ana.uid, size: 4096, exp: Date.now() + PENDING_MS } });
await adminDb.doc(`library/${ana.uid}/files/${piece}`).set({ state: 'ready' }, { merge: true });
const audioPath = `members/library-audio/${ana.uid}/${piece}`;
await expect('a recording onto its piece\'s ticket', 'allow', () => uploadBytes(at(ana, audioPath), wav(4096), { contentType: 'audio/wav' }));
await expect('the owner gets it', 'allow', () => getBytes(at(ana, audioPath)));
for (const [who, c] of others) await expect(`${who} cannot get a person's recording`, 'deny', () => getBytes(at(c, audioPath)));
const piece2 = fid('piece2');
await ticket(ana.uid, piece2, { uid: ana.uid, audio: { state: 'pending', uid: ana.uid, size: MAX_AUDIO_BYTES * 2, exp: Date.now() + PENDING_MS } });
await expect('a recording over 25 MB onto any ticket: refused by the rule', 'deny', () => uploadBytes(at(ana, `members/library-audio/${ana.uid}/${piece2}`), wav(MAX_AUDIO_BYTES + 1), { contentType: 'audio/wav' }));
await expect('a recording that is not audio by type: refused', 'deny', () => uploadBytes(at(ana, `members/library-audio/${ana.uid}/${piece2}`), wav(600), { contentType: 'application/pdf' }));
const noAudio = fid('noaudio');
await ticket(ana.uid, noAudio, { uid: ana.uid });
await expect('a recording with no audio ticket: refused', 'deny', () => uploadBytes(at(ana, `members/library-audio/${ana.uid}/${noAudio}`), wav(600), { contentType: 'audio/wav' }));

await expect('a second recording over the first: refused (no replacing an object)', 'deny', () => uploadBytes(at(ana, audioPath), wav(600), { contentType: 'audio/wav' }));
const piece3 = fid('piece3');
await ticket(ana.uid, piece3, { uid: ana.uid, audio: { state: 'pending', uid: ana.uid, size: 4096, exp: Date.now() + PENDING_MS } });
const audio3 = `members/library-audio/${ana.uid}/${piece3}`;
await expect('a recording with an encoding of one\'s choosing: refused', 'deny', () => uploadBytes(at(ana, audio3), wav(600), { contentType: 'audio/wav', contentEncoding: 'gzip' }));
await expect('a recording with a file name of one\'s choosing: refused', 'deny', () => uploadBytes(at(ana, audio3), wav(600), { contentType: 'audio/wav', contentDisposition: 'attachment; filename="x.html"' }));
const lateAudio = fid('lateaudio');
await ticket(ana.uid, lateAudio, { uid: ana.uid, audio: { state: 'pending', uid: ana.uid, size: 4096, exp: Date.now() - 1000 } });
await expect('a recording onto an expired ticket: refused', 'deny', () => uploadBytes(at(ana, `members/library-audio/${ana.uid}/${lateAudio}`), wav(600), { contentType: 'audio/wav' }));
const bensAudio = fid('bensaudio');
await ticket(ana.uid, bensAudio, { uid: ana.uid, audio: { state: 'pending', uid: ben.uid, size: 4096, exp: Date.now() + PENDING_MS } });
await expect('a recording ticket naming someone else: the owner is refused', 'deny', () => uploadBytes(at(ana, `members/library-audio/${ana.uid}/${bensAudio}`), wav(600), { contentType: 'audio/wav' }));
await expect('and so is the someone else', 'deny', () => uploadBytes(at(ben, `members/library-audio/${ana.uid}/${bensAudio}`), wav(600), { contentType: 'audio/wav' }));
await ticket(ana.uid, odd, { uid: ana.uid, audio: { state: 'pending', uid: ana.uid, size: 4096, exp: Date.now() + PENDING_MS } });
await expect('a recording whose name is not a server id: refused', 'deny', () => uploadBytes(at(ana, `members/library-audio/${ana.uid}/${odd}`), wav(600), { contentType: 'audio/wav' }));
await expect('nobody lists the recordings', 'deny', () => listAll(at(ana, `members/library-audio/${ana.uid}`)));

// ═══ 6. A picture on one's own marks (#reader-pictures) ═══
const jpeg = n => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff]); return b; };
const JPEG = { contentType: 'image/jpeg' };
const pic = markImagePath(ana.uid, fid('pic'));
await expect('a person adds a picture to their marks', 'allow', () => uploadBytes(at(ana, pic), jpeg(4096), JPEG));
await expect('and gets it', 'allow', () => getBytes(at(ana, pic)));
await expect('a picture over the first: refused (made once)', 'deny', () => uploadBytes(at(ana, pic), jpeg(600), JPEG));
await expect('nobody lists the pictures', 'deny', () => listAll(at(ana, `members/markImages/${ana.uid}`)));
await expect('the owner cannot delete or change a picture', 'deny', () => deleteObject(at(ana, pic)));
for (const [who, c] of others) {
  await expect(`${who} cannot get a person's picture`, 'deny', () => getBytes(at(c, pic)));
  await expect(`${who} cannot add a picture to a person's marks`, 'deny', () => uploadBytes(at(c, markImagePath(ana.uid, fid('theirs'))), jpeg(600), JPEG));
}
await expect('an account whose address is not proven cannot add one even to its own', 'deny', () => uploadBytes(at(unproven, markImagePath(unproven.uid, fid('own'))), jpeg(600), JPEG));
await expect('a picture past 2 MB: refused', 'deny', () => uploadBytes(at(ana, markImagePath(ana.uid, fid('big'))), jpeg(MAX_PICTURE_BYTES + 1), JPEG));
await expect('a picture that is not a JPEG by type: refused', 'deny', () => uploadBytes(at(ana, markImagePath(ana.uid, fid('png'))), jpeg(600), { contentType: 'image/svg+xml' }));
await expect('a picture with a file name of one\'s choosing: refused', 'deny', () => uploadBytes(at(ana, markImagePath(ana.uid, fid('name'))), jpeg(600), { ...JPEG, contentDisposition: 'attachment; filename="x.html"' }));
await expect('a picture whose name is not an id: refused', 'deny', () => uploadBytes(at(ana, markImagePath(ana.uid, 'short')), jpeg(600), JPEG));

for (const a of apps) { try { await terminate(getFirestore(a)); } catch { /* closing */ } await deleteApp(a); }
console.log(`\n${asked} asked, ${failed} failed`);
process.exit(failed ? 1 : 0);
