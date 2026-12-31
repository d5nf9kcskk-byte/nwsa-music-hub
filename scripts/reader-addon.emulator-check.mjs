#!/usr/bin/env node
/**
 * The reader add-on's three states (#reader-addon, docs/reader-addon.md), on
 * AISO's GENERATED rules as gate-rules.mjs writes them for each state:
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore \
 *     --project demo-reader-addon "node scripts/reader-addon.emulator-check.mjs"
 *
 * For each of on, read-only and off it writes the rules to a temporary
 * folder (gate-rules.mjs --reader <state> --out <dir>, never the committed
 * copies) and loads them into the running emulator, then asks the same
 * questions: a player's own marks and settings, a staff member's own marks,
 * an Orchestra page by a librarian, a Section page by the principal on the
 * writers list, a librarian deleting a shared page, leading page turns; and every read
 * of each.
 *   on: every write and read allowed, as today.
 *   read-only: every read allowed, every write refused.
 *   off: the block is gone, so the catch-all refuses reads and writes alike.
 * Project ids must start with demo-. Everything here is made up.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, deleteDoc, deleteField, terminate } from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore, Timestamp } from 'firebase-admin/firestore';
import { makeStroke, markKey, pagesPath, pageWrite, staffOwnerId } from '../src/director/member/markings.ts';
import { layerDocId, layerPagesPath, publishedPage } from '../src/director/member/layers.ts';
import { leadDoc, leadsPath } from '../src/director/member/turns.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-reader-addon';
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

/** Write the state's rules with gate-rules.mjs and load them into the emulator. */
async function loadRules(state) {
  const dir = mkdtempSync(join(tmpdir(), 'reader-addon-'));
  try {
    execFileSync(process.execPath, ['scripts/gate-rules.mjs', '--reader', state, '--out', dir], { stdio: 'pipe' });
    const content = readFileSync(join(dir, 'firestore.aiso.rules'), 'utf8');
    const res = await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}:securityRules`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }),
    });
    if (!res.ok) throw new Error(`loading the ${state} rules: HTTP ${res.status} ${await res.text()}`);
    if (state === 'read-only' && !content.includes('return false; // features.reader is "read-only"')) throw new Error('read-only rules without readerOpen() false');
  } finally { rmSync(dir, { recursive: true, force: true }); }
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
async function player(who, personnelId) {
  const c = client(who);
  const email = `${who}@orchestra.test`;
  const { user } = await createUserWithEmailAndPassword(c.auth, email, 'correct horse battery');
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

await adminDb.doc('personnel/p1').set({ name: 'Ana Ruiz', section: 'Violin 2', status: 'Contracted' });
const ana = await player('ana', 'p1');
const librarian = await staffer('librarian', ['librarian']);

const PATH = 'members/parts/pc/Violin 2.pdf';
const KEY = await markKey(PATH);
const SHA = 'a'.repeat(64);
const DAY = 24 * 60 * 60 * 1000;
// What the reader already holds (the Admin SDK, as the server or an earlier "on" would have written it).
await adminDb.doc(`partLayers/${KEY}`).set({ path: PATH, writers: { p1: Timestamp.fromMillis(Date.now() + 2 * DAY) } });
const seedMark = { sha256: SHA, strokes: { s1: makeStroke('pen', 'k', [72, 72, 144, 100], 1) } };
await adminDb.doc(`${pagesPath('p1', KEY)}/1`).set(seedMark);
await adminDb.doc(`${pagesPath(librarian.pid, KEY)}/1`).set(seedMark);
await adminDb.doc(`markings/p1/parts/${KEY}`).set({ path: PATH, prefs: { zoom: 1 } });
for (const [kind, by] of [['o', librarian.pid], ['s', 'p1']]) {
  await adminDb.doc(`${layerPagesPath(KEY)}/${layerDocId(kind, 2, by)}`).set(publishedPage(kind, by, 2, SHA, [['s1', makeStroke('pen', 'k', [10, 10, 20, 20], 1)]], Date.now(), PATH).doc);
}

// A member's own library is the reader's too (#reader-library): one ready piece, one setlist and one recording.
const LIB_FILE = 'library/p1/files/aaaaaaaaaaaaaaaaaaaa', LIB_LIST = 'library/p1/setlists/07', LIB_REC = 'library/p1/recordings/bbbbbbbbbbbbbbbbbbbb';
const seedLibrary = async () => {
  await adminDb.doc(LIB_FILE).set({ state: 'ready', title: 'Syrinx', composer: '', tags: [], hire: false, size: 1000, at: 1 });
  await adminDb.doc(LIB_LIST).set({ name: 'Recital', items: '[]', at: 1 });
  await adminDb.doc(LIB_REC).set({ state: 'ready', piece: 'part/pc', title: 'Largo', kind: 'file', name: 'Reference', size: 9, type: 'audio/mp4', at: 1 });
};
await seedLibrary();
await adminDb.doc(`readerSetup/${ana.uid}`).set({ v: '{}' });
// Synced page turns are the reader's too (#reader-longtail): the server handed Ana the part, the librarian leads on it, and Ana led on a piece of her own.
const LIB_LEAD = 'library/p1/turns/aaaaaaaaaaaaaaaaaaaa';
const seedTurns = async () => {
  await adminDb.doc('partFetches/p1').set({ parts: { [KEY]: { path: PATH, at: 1 } } });
  await adminDb.doc(`${leadsPath(KEY)}/${librarian.pid}`).set(leadDoc(2, 1, ''));
  await adminDb.doc(`${leadsPath(KEY)}/p1`).set(leadDoc(1, 1, 'ana'));
  await adminDb.doc(LIB_LEAD).set(leadDoc(1, 1, 'ana'));
};
await seedTurns();

const mark = (c, t) => setDoc(doc(c.db, pagesPath(c.pid, KEY), '1'), pageWrite({ [`s${t}`]: makeStroke('pen', 'r', [80, 80, 120, 90], t) }, deleteField(), SHA), { merge: true });
const layer = (c, kind, by) => setDoc(doc(c.db, layerPagesPath(KEY), layerDocId(kind, 1, by)), publishedPage(kind, by, 1, SHA, [['n', makeStroke('pen', 'k', [5, 5, 9, 9], 2)]], Date.now(), PATH).doc);

for (const state of ['on', 'read-only', 'off']) {
  await loadRules(state);
  console.log(`\n═══ reader ${state} ═══`);
  const write = state === 'on' ? 'allow' : 'deny';
  const read = state === 'off' ? 'deny' : 'allow';
  await expect(`${state}: a player reads their own marks`, read, () => getDoc(doc(ana.db, pagesPath('p1', KEY), '1')));
  await expect(`${state}: a player reads their own settings`, read, () => getDoc(doc(ana.db, `markings/p1/parts/${KEY}`)));
  await expect(`${state}: a player reads their reader setup`, read, () => getDoc(doc(ana.db, 'readerSetup', ana.uid)));
  await expect(`${state}: a player changes their reader setup`, write, () => setDoc(doc(ana.db, 'readerSetup', ana.uid), { v: '{"pens":[1,[]]}' }));
  await expect(`${state}: a player reads the shared layers`, read, () => getDoc(doc(ana.db, layerPagesPath(KEY), layerDocId('o', 2, librarian.pid))));
  await expect(`${state}: a librarian reads their own marks`, read, () => getDoc(doc(librarian.db, pagesPath(librarian.pid, KEY), '1')));
  await expect(`${state}: a player adds a mark`, write, () => mark(ana, 10));
  await expect(`${state}: a player changes a setting (a bookmark)`, write, () => setDoc(doc(ana.db, `markings/p1/parts/${KEY}`), { path: PATH, prefs: { bm: [{ p: 1, n: 'A' }] } }, { merge: true }));
  await expect(`${state}: a librarian adds a mark in their own space`, write, () => mark(librarian, 11));
  await expect(`${state}: a librarian publishes an Orchestra page`, write, () => layer(librarian, 'o', librarian.pid));
  await expect(`${state}: the principal publishes a Section page`, write, () => layer(ana, 's', 'p1'));
  await expect(`${state}: a librarian deletes a shared page`, write, () => deleteDoc(doc(librarian.db, layerPagesPath(KEY), layerDocId('s', 2, 'p1'))));
  await expect(`${state}: a player reads a piece in their own library`, read, () => getDoc(doc(ana.db, LIB_FILE)));
  await expect(`${state}: a player reads their own setlist`, read, () => getDoc(doc(ana.db, LIB_LIST)));
  await expect(`${state}: a player reads their own recording's row`, read, () => getDoc(doc(ana.db, LIB_REC)));
  await expect(`${state}: a player renames a recording`, write, () => setDoc(doc(ana.db, LIB_REC), { name: 'Slow' }, { merge: true }));
  await expect(`${state}: a player retitles a piece in their library`, write, () => setDoc(doc(ana.db, LIB_FILE), { title: 'Syrinx (flute)' }, { merge: true }));
  await expect(`${state}: a player makes a setlist`, write, () => setDoc(doc(ana.db, 'library/p1/setlists/08'), { name: 'Gig', items: '[]', at: 2 }));
  await expect(`${state}: a player changes a setlist`, write, () => setDoc(doc(ana.db, LIB_LIST), { name: 'Recital 2', items: '[]', at: 3 }));
  await expect(`${state}: a player deletes a setlist`, write, () => deleteDoc(doc(ana.db, LIB_LIST)));
  await expect(`${state}: a player reads who leads the turns on their part`, read, () => getDoc(doc(ana.db, leadsPath(KEY), librarian.pid)));
  await expect(`${state}: a player reads their own lead on a piece of their library`, read, () => getDoc(doc(ana.db, LIB_LEAD)));
  await expect(`${state}: a player leads the turns on their part`, write, () => setDoc(doc(ana.db, leadsPath(KEY), 'p1'), leadDoc(3, Date.now(), 'ana')));
  await expect(`${state}: a player leads on a piece of their library`, write, () => setDoc(doc(ana.db, LIB_LEAD), leadDoc(2, Date.now(), 'ana')));
  await expect(`${state}: a player stops leading`, write, () => deleteDoc(doc(ana.db, leadsPath(KEY), 'p1')));
  await expect(`${state}: ...and on their own piece`, write, () => deleteDoc(doc(ana.db, LIB_LEAD)));
  await seedLibrary();
  await seedTurns();
  // Put back what "on" changed, so each state starts from the same docs.
  await adminDb.doc(`${layerPagesPath(KEY)}/${layerDocId('s', 2, 'p1')}`).set(publishedPage('s', 'p1', 2, SHA, [['s1', makeStroke('pen', 'k', [10, 10, 20, 20], 1)]], Date.now(), PATH).doc);
}

for (const a of apps) { await terminate(getFirestore(a)).catch(() => {}); await deleteApp(a).catch(() => {}); }
console.log(failed ? `\n${failed} FAILED` : '\nreader-addon: all checks pass');
process.exit(failed ? 1 : 0);
