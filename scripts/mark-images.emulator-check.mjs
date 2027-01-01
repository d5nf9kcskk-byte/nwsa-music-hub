#!/usr/bin/env node
/**
 * The pictures on a member's marks (#reader-pictures: page snippets and
 * inserted pictures, docs/reader-markings.md), asked on the emulators against
 * AISO's GENERATED storage rules, with the app's own uploads and the server's
 * own copy code (functions/src/memberLibrary.ts):
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore,storage \
 *     --project demo-mark-images "node scripts/mark-images.emulator-check.mjs"
 *
 * Who: a member writes and reads only their own pictures, at
 * members/markImages/<owner>/<id>; another member, every staff role, a
 * visitor and a stranger get nothing of theirs by any path (get, metadata,
 * list, overwrite, delete, an upload under the member's name). A staff
 * account has its own space (staff:<uid>) and no other. What: one JPEG of at
 * most 2 MB, named by a 20-letter id, made once and never replaced. A piece
 * sent WITH its marks carries each picture as the recipient's own copy. With
 * the reader read-only a picture is read and none is added; with no reader,
 * none is read either. Project ids must start with demo-. Everything here is
 * made up.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, terminate } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, ref, getBytes, uploadBytes, listAll, deleteObject, updateMetadata, getMetadata } from 'firebase/storage';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import { accept, begin, commit, pictureCommit, send } from '../functions/src/memberLibrary.ts';
import { libraryPath } from '../src/shared/library.ts';
import { MAX_PICTURE_BYTES, isStroke, makePicture, makeStroke, markImagePath, markKey, pagesPath, pageWrite } from '../src/director/member/markings.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-mark-images';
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

/** The storage rules gate-rules.mjs writes for a reader state, loaded into the running emulator. */
async function loadStorageRules(state) {
  const dir = mkdtempSync(join(tmpdir(), 'mark-images-'));
  try {
    execFileSync(process.execPath, ['scripts/gate-rules.mjs', '--reader', state, '--out', dir], { stdio: 'pipe' });
    const content = readFileSync(join(dir, 'storage.aiso.rules'), 'utf8');
    const res = await fetch(`http://${ST_HOST}/internal/setRules`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rules: { files: [{ name: 'storage.rules', content }] } }),
    });
    if (!res.ok) throw new Error(`setRules ${state}: ${res.status} ${await res.text()}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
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

for (const [id, name] of [['p1', 'Ruiz, Ana'], ['p2', 'Okoye, Ben']]) {
  await adminDb.doc(`personnel/${id}`).set({ name, section: 'Flute', status: 'Contracted' });
}
const ana = await player('ana', 'p1', 'Ana Ruiz');
const ben = await player('ben', 'p2', 'Ben Okoye');
const owner = await staffer('owner', ['owner']);
const librarian = await staffer('librarian', ['librarian']);
const chaperone = await staffer('chaperone', ['chaperone']);
const visitor = client('visitor');
const stranger = client('stranger');
await signInWithCredential(stranger.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-stranger', email: 'stranger@elsewhere.test', email_verified: true })));
const others = [['another player', ben], ['the Owner', owner], ['a Librarian', librarian], ['a chaperone', chaperone], ['a visitor', visitor], ['a stranger', stranger]];

/** A made-up JPEG: its first bytes, then filler. */
const jpeg = (n = 800) => { const b = new Uint8Array(n).fill(0x20); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
const JPEG = { contentType: 'image/jpeg' };
const at = (c, path) => ref(c.st, path);
const exists = async path => (await bucket.file(path).exists())[0];
const id = ch => ch.repeat(20);
const A = markImagePath('p1', id('A'));

await loadStorageRules('on');
say(MAX_PICTURE_BYTES === 2 * 1024 * 1024 && /request\.resource\.size <= 2 \* 1024 \* 1024\s*&& \(request\.resource\.contentDisposition/.test(readFileSync('storage.aiso.rules', 'utf8')),
  'the rules and the app cap a picture at the same 2 MB');

// ═══ A member's own pictures ═══
await expect('a member puts a picture in their own space', 'allow', () => uploadBytes(at(ana, A), jpeg(), JPEG));
await expect('...and reads it back', 'allow', () => getBytes(at(ana, A)));
await expect('...and its metadata', 'allow', () => getMetadata(at(ana, A)));
await expect('a second upload onto it: refused (nothing is replaced)', 'deny', () => uploadBytes(at(ana, A), jpeg(700), JPEG));
await expect('the member cannot delete it themself', 'deny', () => deleteObject(at(ana, A)));
await expect('...or change what it says it is', 'deny', () => updateMetadata(at(ana, A), { contentType: 'text/html' }));
await expect('...or list their own folder (nobody lists)', 'deny', () => listAll(at(ana, 'members/markImages/p1')));
await expect('a PNG by type: refused (a picture is kept as a JPEG)', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('B'))), jpeg(), { contentType: 'image/png' }));
await expect('a web page by type: refused', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('C'))), jpeg(), { contentType: 'text/html' }));
await expect('no type at all: refused', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('D'))), jpeg()));
await expect('over 2 MB: refused', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('E'))), jpeg(MAX_PICTURE_BYTES + 1), JPEG));
await expect('exactly 2 MB: let in', 'allow', () => uploadBytes(at(ana, markImagePath('p1', id('F'))), jpeg(MAX_PICTURE_BYTES), JPEG));
await expect('a name that is no picture id: refused', 'deny', () => uploadBytes(at(ana, 'members/markImages/p1/snippet.jpg'), jpeg(), JPEG));
await expect('a folder below: refused', 'deny', () => uploadBytes(at(ana, `${A}x/y`), jpeg(), JPEG));
await expect('packed bytes: refused', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('G'))), jpeg(), { ...JPEG, contentEncoding: 'gzip' }));
await expect('a download name of the uploader\'s choosing: refused', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('H'))), jpeg(), { ...JPEG, contentDisposition: 'attachment; filename="x.html"' }));
await expect('a member cannot put a picture in another member\'s space', 'deny', () => uploadBytes(at(ana, markImagePath('p2', id('A'))), jpeg(), JPEG));
await expect('...nor in a staff account\'s', 'deny', () => uploadBytes(at(ana, markImagePath(`staff:${librarian.uid}`, id('A'))), jpeg(), JPEG));

// ═══ The Hub takes the upload's download link off (memberLibrary `picture`) ═══
{
  // The emulator keeps tokens apart from the metadata and never drops one (library.emulator-check.mjs says the same),
  // so what is shown is the server asking for it to go, on the caller's own picture and on no one else's.
  const asked = [];
  const watched = { file: path => { const f = bucket.file(path); return { getMetadata: () => f.getMetadata(), setMetadata: m => { asked.push([path, m]); return f.setMetadata(m); }, delete: o => f.delete(o), exists: () => f.exists(), download: o => f.download(o), copy: d => f.copy(d) }; }, getFiles: q => bucket.getFiles(q) };
  // A link the member made since on another of their pictures (#reader-pictures, review 2): it goes too.
  const F = markImagePath('p1', id('F'));
  await bucket.file(F).setMetadata({ metadata: { firebaseStorageDownloadTokens: 'a-link-made-later' } });
  const ok = await pictureCommit(watched, ana.me, id('A'));
  say(ok.status === 200 && asked.some(([path, m]) => path === A && m.metadata?.firebaseStorageDownloadTokens === null && m.contentDisposition === null),
    'the member\'s picture has its download link, download name and own metadata taken off', JSON.stringify(asked.map(([x]) => x)));
  say(asked.some(([path, m]) => path === F && m.metadata?.firebaseStorageDownloadTokens === null) && asked.every(([path]) => path.startsWith('members/markImages/p1/')),
    '...and a link made later on another of their pictures, and nothing outside their own space');
  asked.length = 0;
  say((await pictureCommit(watched, ben.me, id('A'))).status === 404 && !asked.length, 'another member naming that id reaches only their own space, where there is none: nothing is changed');
  say((await pictureCommit(watched, ana.me, 'short')).status === 400 && (await pictureCommit(watched, ana.me, '../x'.padEnd(20, 'x'))).status === 400, 'an id that is not 20 letters and digits is refused');
  say((await pictureCommit(watched, ana.me, id('Z'))).status === 404 && !asked.length, 'a picture that never arrived is not there to change');
}

// ═══ Nobody else reaches them ═══
for (const [n, [who, c]] of others.entries()) {
  await expect(`${who} cannot read a member's picture`, 'deny', () => getBytes(at(c, A)));
  await expect(`${who} cannot read its metadata`, 'deny', () => getMetadata(at(c, A)));
  await expect(`${who} cannot list the member's pictures`, 'deny', () => listAll(at(c, 'members/markImages/p1')));
  await expect(`${who} cannot delete it`, 'deny', () => deleteObject(at(c, A)));
  // Each their own id, so one that got in would not shield the next behind "nothing is replaced".
  await expect(`${who} cannot put one under the member's name`, 'deny', () => uploadBytes(at(c, markImagePath('p1', id('jklmno'[n]))), jpeg(), JPEG));
}
await expect('nobody lists every member\'s pictures', 'deny', () => listAll(at(owner, 'members/markImages')));

// ═══ A staff account's own space ═══
{
  const S = markImagePath(`staff:${librarian.uid}`, id('S'));
  await expect('a Librarian puts a picture on their own marks', 'allow', () => uploadBytes(at(librarian, S), jpeg(), JPEG));
  await expect('...and reads it back', 'allow', () => getBytes(at(librarian, S)));
  await expect('the Owner cannot read it', 'deny', () => getBytes(at(owner, S)));
  await expect('a player cannot read it', 'deny', () => getBytes(at(ana, S)));
  await expect('a Librarian cannot write in another staff account\'s space', 'deny', () => uploadBytes(at(librarian, markImagePath(`staff:${owner.uid}`, id('S'))), jpeg(), JPEG));
  await expect('a chaperone has no space of their own', 'deny', () => uploadBytes(at(chaperone, markImagePath(`staff:${chaperone.uid}`, id('S'))), jpeg(), JPEG));
}

// ═══ A piece sent with its marks takes its pictures along, as the recipient's own ═══
{
  const pdf = (() => { const b = new Uint8Array(600).fill(0x20); b.set(Buffer.from('%PDF-1.7\n')); return b; })();
  const b = await begin(adminDb, bucket, ana.me, { size: pdf.length, title: 'Sonata' });
  await uploadBytes(at(ana, b.path), pdf, { contentType: 'application/pdf' });
  const c1 = await commit(adminDb, bucket, ana.me, b.fileId);
  say(c1.status === 200, 'a piece in the member\'s library');
  const pic = makePicture(id('A'), 72, 72, 272, 172, 1), gone = makePicture(id('Q'), 10, 10, 60, 60, 2);
  say(!!pic && isStroke(pic) && !!gone, 'a picture is a mark the reader keeps');
  await setDoc(doc(ana.db, pagesPath('p1', await markKey(b.path)), '1'),
    pageWrite({ s1: makeStroke('pen', 'k', [72, 72, 144, 100], 3), p1: pic, p2: { ...pic, r: -37.5, t: 4 }, q1: gone }, null, c1.sha256), { merge: true });
  say((await send(adminDb, ana.me, { fileId: b.fileId, email: 'ben@orchestra.test', marks: true })).status === 200, 'the member sends it with the marks');
  const [offer] = (await adminDb.collection('library/p2/offers').get()).docs;
  // Every setMetadata the server asks for, to see the copy's download link taken off: the emulator keeps tokens
  // apart from the metadata and never drops one (library.emulator-check.mjs says the same), so only the ask shows here.
  const asked = [];
  const watched = { file: path => { const f = bucket.file(path); return { getMetadata: () => f.getMetadata(), setMetadata: m => { asked.push([path, m]); return f.setMetadata(m); }, delete: o => f.delete(o), exists: () => f.exists(), download: o => f.download(o), copy: d => f.copy(d), save: (x, o) => f.save(x, o) }; }, getFiles: q => bucket.getFiles(q) };
  const took = await accept(adminDb, watched, ben.me, offer.id);
  say(took.status === 200, 'the colleague takes it');
  const page = (await adminDb.doc(`${pagesPath('p2', await markKey(libraryPath('p2', took.fileId)))}/1`).get()).data();
  const pics = Object.values(page?.strokes ?? {}).filter(s => s.tool === 'im');
  const ids = [...new Set(pics.map(s => s.i))];
  say(pics.length === 2 && ids.length === 1 && ids[0] !== id('A') && /^[A-Za-z0-9]{20}$/.test(ids[0]) && pics.every(s => s.pts === pic.pts && isStroke(s)),
    'the picture comes once, as a new picture of the colleague\'s own; both marks that showed it name that copy', JSON.stringify(pics));
  say(pics.map(s => s.r ?? 0).sort((a, b) => a - b).join() === '-37.5,0', 'a picture that was turned comes as it was turned, and an upright one has no angle', JSON.stringify(pics));
  say(Object.values(page?.strokes ?? {}).length === 3, 'a picture whose bytes were never there is left behind, and the rest come');
  const B = markImagePath('p2', ids[0] ?? '');
  await expect('the colleague reads their copy', 'allow', () => getBytes(at(ben, B)));
  await expect('the colleague still cannot read the sender\'s picture', 'deny', () => getBytes(at(ben, A)));
  await expect('the sender cannot read the colleague\'s copy', 'deny', () => getBytes(at(ana, B)));
  say(await exists(A), 'the sender\'s picture is as it was');
  say(asked.some(([path, m]) => path === B && m.metadata?.firebaseStorageDownloadTokens === null && m.contentDisposition === null), 'the copy has its download link and download name taken off', JSON.stringify(asked.map(([x]) => x)));
}

// ═══ The reader read-only, and off ═══
await loadStorageRules('read-only');
await expect('read-only: a member still reads their picture', 'allow', () => getBytes(at(ana, A)));
await expect('read-only: no new picture goes in', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('R'))), jpeg(), JPEG));
await loadStorageRules('off');
await expect('no reader: a member\'s picture is not served', 'deny', () => getBytes(at(ana, A)));
await expect('no reader: no picture goes in', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('T'))), jpeg(), JPEG));
await loadStorageRules('on');

// ═══ When the member is gone ═══
await adminDb.doc('personnel/p1').delete();
await expect('with the roster row gone, the member reads none of their pictures', 'deny', () => getBytes(at(ana, A)));
await expect('...and adds none', 'deny', () => uploadBytes(at(ana, markImagePath('p1', id('U'))), jpeg(), JPEG));

for (const c of [ana, ben, owner, librarian, chaperone, visitor, stranger]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
