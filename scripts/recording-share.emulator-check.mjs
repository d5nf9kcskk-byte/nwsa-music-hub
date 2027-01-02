#!/usr/bin/env node
/**
 * Recordings shared with the orchestra (#reader-share,
 * docs/reader-longtail.md), asked on the emulators against AISO's GENERATED
 * rules, with the server's own code (functions/src/recordingShare.ts):
 *
 *   node scripts/gate-rules.mjs --check && \
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore,storage \
 *     --project demo-recording-share "node scripts/recording-share.emulator-check.mjs"
 *
 * The first question is always: can anyone hear, or see the name of, a
 * recording that is not shared with them? A chosen part, a part not chosen, a
 * player moved between parts, a player off the concert, someone not signed in,
 * and staff who do not own it. Then who may share, what a share says, how it
 * ends, and that nothing else of the owner's is any less private. Project ids
 * must start with demo-. Everything here is made up.
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, terminate } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, ref, getBytes, listAll, getMetadata } from 'firebase/storage';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import { libraryStaff, recBegin, recDelete, sweepAll } from '../functions/src/memberLibrary.ts';
import { recShare, recUnshare, sharedSound, sharedWithMe } from '../functions/src/recordingShare.ts';
import { servePart } from '../functions/src/memberPart.ts';
import { renamePart } from '../functions/src/partRename.ts';
import { sharedNow } from '../src/director/member/soundRows.ts';
import { SOUND_SLICE, pieceKeyOf, recordingPath } from '../src/shared/libraryAudio.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-recording-share';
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
async function denied(label, fn) {
  try { await fn(); say(false, label, 'it was allowed'); }
  catch (e) { say(/permission-denied|unauthorized|PERMISSION_DENIED/i.test(code(e)) && !/maximum of \d+ expressions/i.test(e?.message ?? ''), label, `${code(e)} ${e?.message ?? ''}`); }
}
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
async function player(who, personnelId) {
  const c = client(who);
  const email = `${who}@orchestra.test`;
  const { user } = await createUserWithEmailAndPassword(c.auth, email, 'correct horse battery');
  await adminAuth.updateUser(user.uid, { emailVerified: true });
  await adminDb.doc(`directors/${email}`).set({ roles: ['member'], personnelId, name: who, boundUid: user.uid, boundAt: 1, passwordSet: true });
  await user.getIdToken(true);
  return Object.assign(c, { me: { owner: personnelId, uid: user.uid, name: who } });
}
async function staffer(who, roles) {
  const c = client(who);
  const { user } = await signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true })));
  await adminDb.doc(`directors/${who}@orchestra.test`).set({ email: `${who}@orchestra.test`, roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
  return Object.assign(c, { me: { owner: `staff:${user.uid}`, uid: user.uid, name: who } });
}

// ═══ The orchestra: one concert, one piece on it, one that is on nothing ═══
const CLOCK = { today: '2026-12-20', now: '09:00' }, AFTER = { today: '2027-01-03', now: '09:00' };
const contract = (personnelId, more = {}) => adminDb.doc(`contracts/c-${personnelId}`).set({ personnelId, category: 'chair', status: 'Signed', eventIds: ['e1'], baseRateCents: 1, baseRateBasis: 'flat', ...more });
for (const [id, instrument, section, seat] of [['p1', 'Flute', 'Flute', 1], ['p2', 'Flute', 'Flute', 2], ['p3', 'Oboe', 'Oboe', 1], ['p4', 'Oboe', 'Oboe', 2], ['p5', 'Conductor', 'Conductor', undefined]]) {
  await adminDb.doc(`personnel/${id}`).set({ name: `Player ${id}`, instrument, section, ...(seat ? { seat } : {}), status: 'Contracted' });
}
for (const id of ['p1', 'p2', 'p3']) await contract(id);
await contract('p5', { category: 'podium' }); // p4 is on the roster and on no concert.
await adminDb.doc('events/e1').set({ title: 'Winter concert', type: 'Concert', date: '2027-01-02', startTime: '19:30', endTime: '21:00', ensembleIds: ['orch'], pieceIds: ['pc7'] });
const PARTS = ['Score', 'Flute 1', 'Flute 2', 'Oboe 1'].map(label => ({ label, role: label === 'Score' ? 'score' : 'part', path: `members/parts/pc7/${label}.pdf`, sha256: '' }));
await adminDb.doc('repertoire/pc7').set({ title: 'Largo', eventIds: ['e1'], memberParts: PARTS });
await adminDb.doc('repertoire/pc8').set({ title: 'Other', memberParts: [{ label: 'Flute 1', role: 'part', path: 'members/parts/pc8/Flute 1.pdf' }] });
for (const p of PARTS) await bucket.file(p.path).save('%PDF-1.4 made up');

const [ana, ben, cy, dee, eli] = await Promise.all([['ana', 'p1'], ['ben', 'p2'], ['cy', 'p3'], ['dee', 'p4'], ['eli', 'p5']].map(x => player(...x)));
const [owner, admin2, librarian, manager, assistant] = await Promise.all([['owner', ['owner']], ['admin', ['director']], ['librarian', ['librarian']], ['manager', ['personnel']], ['assistant', ['assistant']]].map(x => staffer(...x)));
const visitor = client('visitor');
const stranger = client('stranger');
await signInWithCredential(stranger.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-stranger', email: 'stranger@elsewhere.test', email_verified: true })));

const LARGO = pieceKeyOf(PARTS[1].path), OTHER = pieceKeyOf('members/parts/pc8/Flute 1.pdf');
const rowRef = (own, id) => adminDb.doc(`library/${own}/recordings/${id}`);
const pointer = id => adminDb.doc(`recordingShares/${id}`);
/** A recording as recCommit leaves it (its own upload is proved in library-audio.emulator-check.mjs). */
let n = 0;
async function recording(c, piece, name, bytes = Buffer.from(`ID3 the sound of ${name}`)) {
  const id = `R${String(++n).padStart(19, '0')}`;
  await rowRef(c.me.owner, id).set({ piece, title: 'Largo', kind: 'file', name, size: bytes.length, type: 'audio/mpeg', state: 'ready', at: n });
  await bucket.file(recordingPath(c.me.owner, id)).save(bytes, { contentType: 'audio/mpeg' });
  return id;
}
const list = async (c, clock = CLOCK, piece = LARGO) => ((await sharedWithMe(adminDb, c.me, piece, clock)).recordings ?? []).map(r => r.name).join();
const hear = (c, id, from = 0, clock = CLOCK) => sharedSound(adminDb, bucket, c.me, { id, from }, clock);
/** Exactly these players are told of it and can hear it; everyone else, staff included, gets nothing. */
const everyone = { ana, ben, cy, dee, eli, owner, admin2, librarian, manager, assistant };
/** Whether a copy of it on this player's phone is still there once they open Recordings on another piece, with internet: the phone's own code over the server's own answer. */
async function staysOnPhone(c, id, clock) {
  let there = true; const asked = [];
  await sharedNow(OTHER, [{ id, piece: LARGO, kind: 'file', name: 'kept', size: 1, at: 1 }], true, {
    ask: piece => { const p = sharedWithMe(adminDb, c.me, piece, clock).then(a => { if (a.status !== 200) throw new Error(a.message); return a.recordings; }); asked.push(p); return p; },
    drop: async () => { there = false; }, refused: () => false,
  });
  for (let i = 0; asked.length < 2 && i < 400; i++) await new Promise(r => setTimeout(r, 10)); // Its own page first, then the piece the copy is of.
  if (asked.length !== 2) return 'never asked';
  await Promise.all(asked); await new Promise(r => setTimeout(r));
  return there;
}
/** Exactly these players find it, hear it, and keep a copy of it they had. */
async function reaches(label, id, name, who, clock = CLOCK) {
  const got = await Promise.all(Object.entries(everyone).map(async ([k, c]) => {
    const told = (await list(c, clock)).split(',').includes(name), heard = (await hear(c, id, 0, clock)).status;
    const kept = await staysOnPhone(c, id, clock);
    return (told && heard === 200 && kept) ? k : !told && heard === 404 && !kept ? '' : `${k}?${told}/${heard}/${kept}`;
  }));
  say(got.filter(Boolean).join() === who.join(), label, `wanted ${who.join() || 'nobody'}, got ${got.filter(Boolean).join() || 'nobody'}`);
}

const A = await recording(owner, LARGO, 'Reference'), B = await recording(owner, LARGO, 'Secret'), C = await recording(owner, OTHER, 'Elsewhere');
const share = (c, id, to) => recShare(adminDb, c.me, { id, ...to });

// ═══ Not shared, until it is ═══
await reaches('a recording nobody shared reaches nobody', A, 'Reference', []);

// ═══ Who may share, and what ═══
for (const [who, c] of [['a player', ana], ['the Personnel Manager', manager], ['an assistant', assistant]]) {
  const own = await recording(c, LARGO, `${who}'s own`);
  status(`${who} cannot share their own recording`, await share(c, own, { all: true }), 403);
  say(!(await pointer(own).get()).exists && (await rowRef(c.me.owner, own).get()).get('share') === undefined, '...and nothing is written');
}
status('an Admin cannot share the Owner\'s recording', await share(admin2, A, { all: true }), 404);
for (const [what, to] of [['nothing chosen', {}], ['no parts', { parts: [] }], ['both', { all: true, parts: ['Flute 1'] }], ['a part that is no text', { parts: [{ a: 1 }] }], ['the word all', { all: 'true' }]]) status(`${what}: refused`, await share(owner, A, to), 400);
status('a part this piece does not have: refused', await share(owner, A, { parts: ['Flute 1', 'Tuba'] }), 409);
status('a recording that is not there: refused', await share(owner, 'Z'.repeat(20), { all: true }), 404);
status('a path for an id: refused', await share(owner, '../x', { all: true }), 400);
{
  const mine = await recording(owner, `lib/${'a'.repeat(20)}`, 'My own piece'), odd = await recording(owner, 'part/..', 'No such piece'), gone = await recording(owner, 'part/pc-gone', 'Piece deleted');
  status('a recording of a piece in one\'s own library: refused, it has no orchestra', await share(owner, mine, { all: true }), 400);
  status('a piece key that is no card: refused', await share(owner, odd, { all: true }), 400);
  status('a piece no longer in the Hub: refused', await share(owner, gone, { all: true }), 404);
  const wait = await recBegin(adminDb, bucket, owner.me, { piece: LARGO, title: 'Largo', kind: 'file', name: 'Arriving', size: 9, type: 'audio/mpeg' });
  status('one still arriving: refused', await share(owner, wait.id, { all: true }), 404);
}
say((await adminDb.collection('recordingShares').get()).empty, 'after all of that, nothing is shared');

// ═══ A chosen part, and a part not chosen ═══
status('the Owner shares one with Flute 1', await share(owner, A, { parts: ['Flute 1'] }), 200);
await reaches('Flute 1 alone gets it; Flute 2, the oboe, the conductor, a player on no concert and the rest of the office do not', A, 'Reference', ['ana']);
await reaches('...and the recording beside it, which was not shared, reaches nobody', B, 'Secret', []);
await reaches('...nor the one on another piece', C, 'Elsewhere', []);
{
  const [row] = (await sharedWithMe(adminDb, ana.me, LARGO, CLOCK)).recordings;
  say(Object.keys(row).sort().join() === 'at,id,kind,name,size,type' && !JSON.stringify(row).includes(owner.me.uid), 'a player is told its name and kind, never whose it is or who else has it', JSON.stringify(row));
  const got = await hear(ana, A);
  say(got.bytes.equals(Buffer.from('ID3 the sound of Reference')) && got.type === 'audio/mpeg', 'and hears that very sound');
  status('a piece key that is no piece: refused', await sharedWithMe(adminDb, ana.me, '../library', CLOCK), 400);
  say(await list(ana, CLOCK, OTHER) === '', 'it is on its own piece\'s list only');
}
// The rules: a share opens no other door.
for (const [who, c] of [['the player it is shared with', ana], ['another player', ben], ['an Admin', admin2], ['a Librarian', librarian], ['someone not signed in', visitor], ['a stranger', stranger]]) {
  await denied(`${who} cannot get the sound from Storage`, () => getBytes(ref(c.st, recordingPath(owner.me.owner, A))));
  await denied(`${who} cannot ask Storage about it (a link would be there)`, () => getMetadata(ref(c.st, recordingPath(owner.me.owner, A))));
  await denied(`${who} cannot list the owner's sounds`, () => listAll(ref(c.st, `members/recordings/${owner.me.owner}`)));
  await denied(`${who} cannot read its row`, () => getDoc(doc(c.db, `library/${owner.me.owner}/recordings/${A}`)));
  await denied(`${who} cannot list the owner's rows`, () => getDocs(collection(c.db, `library/${owner.me.owner}/recordings`)));
  await denied(`${who} cannot read who has it`, () => getDoc(doc(c.db, `recordingShares/${A}`)));
  await denied(`${who} cannot list the shares`, () => getDocs(query(collection(c.db, 'recordingShares'), where('piece', '==', LARGO))));
}
for (const [who, c] of [['the Owner', owner], ['the player', ana]]) {
  await denied(`${who} cannot write a share past the server`, () => setDoc(doc(c.db, `recordingShares/${B}`), { owner: owner.me.owner, piece: LARGO, at: 1 }));
  await denied(`${who} cannot take one away past it either`, () => deleteDoc(doc(c.db, `recordingShares/${A}`)));
}
await denied('the Owner cannot write the choice onto their own row', () => updateDoc(doc(owner.db, `library/${owner.me.owner}/recordings/${B}`), { share: { all: true } }));
say((await getDoc(doc(owner.db, `library/${owner.me.owner}/recordings/${A}`))).get('share').parts.join() === 'Flute 1', 'the Owner reads on their own row who has it');
await updateDoc(doc(owner.db, `library/${owner.me.owner}/recordings/${A}`), { name: 'Karajan' });
await reaches('a new name is the name the player sees, and the share stands', A, 'Karajan', ['ana']);
await updateDoc(doc(owner.db, `library/${owner.me.owner}/recordings/${A}`), { name: 'Reference' });
status('the player cannot share it on', await share(ana, A, { all: true }), 403);
status('the player\'s delete answers', await recDelete(adminDb, bucket, ana.me, A), 200);
status('...and their stop', await recUnshare(adminDb, ana.me, A), 200);
status('...and an Admin\'s delete', await recDelete(adminDb, bucket, admin2.me, A), 200);
await reaches('...and it is still there and still shared', A, 'Reference', ['ana']);
// A pointer alone grants nothing.
await pointer(B).set({ owner: owner.me.owner, piece: LARGO, at: 1 });
await reaches('a pointer to a row that says nothing of sharing reaches nobody', B, 'Secret', []);
await rowRef(owner.me.owner, C).update({ share: { all: true } });
await pointer(C).set({ owner: owner.me.owner, piece: LARGO, at: 1 });
await reaches('...nor a pointer that names another piece than the row does', C, 'Elsewhere', []);
await rowRef(owner.me.owner, C).update({ share: null });
await Promise.all([pointer(B).delete(), pointer(C).delete()]);

// ═══ Players come and go; the share does not have to be touched ═══
const seats = data => adminDb.doc('concertPersonnel/e1').set(data);
await seats({ partHolders: [{ pieceId: 'pc7', label: 'Flute 1', personnelIds: ['p2'] }, { pieceId: 'pc7', label: 'Flute 2', personnelIds: ['p1'] }] });
await reaches('the two flutes swap parts: the recording follows the part', A, 'Reference', ['ben']);
await seats({ partHolders: [] });
await reaches('...and back', A, 'Reference', ['ana']);
await seats({ principals: [{ section: 'Flute', personnelId: 'p1' }] });
status('a principal cannot share a recording of their own', await share(ana, await recording(ana, LARGO, 'Principal'), { all: true }), 403);
status('the principal flute shares nothing, but holds Flute 2 to bow', await share(owner, A, { parts: ['Flute 2'] }), 200);
status('...the Hub hands them that part', await servePart(adminDb, bucket, 'p1', 'members/parts/pc7/Flute 2.pdf', CLOCK), 200);
await reaches('...so what is shared with Flute 2 reaches its player and the section\'s principal', A, 'Reference', ['ana', 'ben']);
await seats({});
status('changed to Flute 1 and the oboe', await share(owner, A, { parts: ['Flute 1', 'Oboe 1'] }), 200);
await reaches('the choice is changed whole', A, 'Reference', ['ana', 'cy']);
await contract('p3', { status: 'Void' });
await reaches('a player taken off the concert loses it', A, 'Reference', ['ana']);
await contract('p4');
await reaches('an oboe called in their place, but to the second chair, has no part of this piece and does not get it', A, 'Reference', ['ana']);
await seats({ partHolders: [{ pieceId: 'pc7', label: 'Oboe 1', personnelIds: ['p4'] }] });
await reaches('...until the first oboe\'s part is theirs', A, 'Reference', ['ana', 'dee']);
await seats({});
await contract('p4', { status: 'Void' });
await contract('p3');
// The office replaces or re-posts a part: another file, the same name.
await adminDb.doc('repertoire/pc7').update({ memberParts: PARTS.map(p => (p.label === 'Flute 1' ? { ...p, path: 'members/parts/pc7/Flute 1 (rev).pdf', sha256: 'b' } : p)) });
await reaches('a replaced part keeps its share', A, 'Reference', ['ana', 'cy']);
await adminDb.doc('repertoire/pc7').update({ memberParts: PARTS.map(p => (p.label === 'Flute 1' ? { ...p, rights: { status: 'hire' } } : p)), partsLicence: { status: 'hire' } });
{
  const got = await servePart(adminDb, bucket, 'p1', 'members/parts/pc7/Flute 1.pdf', CLOCK);
  const heard = await hear(ana, A);
  say(got.status === 403 && heard.status === 404, 'a part the Hub holds back for its hire rights holds back what is shared with it', `${got.status}/${heard.status}`);
}
await adminDb.doc('repertoire/pc7').set({ title: 'Largo', eventIds: ['e1'], memberParts: PARTS, partsLicence: { status: 'rental' } });
{
  const got = await servePart(adminDb, bucket, 'p1', 'members/parts/pc7/Flute 1.pdf', CLOCK);
  const heard = await hear(ana, A);
  say(got.status === 403 && heard.status === 404, '...and so does a hired set with no word on the part itself', `${got.status}/${heard.status}`);
}
await adminDb.doc('repertoire/pc7').set({ title: 'Largo', eventIds: ['e1'], memberParts: PARTS.map(p => ({ ...p, path: PARTS[1].path })) });
await reaches('two names on one file are two parts: only the chosen name\'s player gets it', A, 'Reference', ['ana', 'cy']);
await adminDb.doc('repertoire/pc7').set({ title: 'Largo', eventIds: ['e1'], memberParts: PARTS });

// ═══ A part is renamed (#part-rename): one file, another name, and everything stored by the name goes with it ═══
{
  await contract('p4');
  const path = l => `members/parts/pc7/${l}.pdf`, rename = (l, was, label) => renamePart(adminDb, { path: path(l), was, label }, 'Grant');
  const card = async () => (await adminDb.doc('repertoire/pc7').get()).data(), held = async () => (await adminDb.doc('concertPersonnel/e1').get()).get('partHolders');
  await seats({ partHolders: [{ pieceId: 'pc7', label: 'Flute 1', personnelIds: ['p1'] }, { pieceId: 'pc8', label: 'Flute 1', personnelIds: ['p2'] }], saidYes: ['p1'] });
  status('the second oboe has no part yet', await servePart(adminDb, bucket, 'p4', path('Oboe 1'), CLOCK), 403);
  status('"Oboe 1" is renamed "Oboe 1 & 2"', await rename('Oboe 1', 'Oboe 1', ' Oboe 1 & 2 '), 200);
  status('...and the second oboe opens it', await servePart(adminDb, bucket, 'p4', path('Oboe 1'), CLOCK), 200);
  status('...as the first still does', await servePart(adminDb, bucket, 'p3', path('Oboe 1'), CLOCK), 200);
  await reaches('what was shared with it reaches both of them', A, 'Reference', ['ana', 'cy', 'dee']);
  say(JSON.stringify((await pointer(A).get()).get('share')) === JSON.stringify((await rowRef(owner.me.owner, A).get()).get('share')), 'the recording\'s row and its pointer say the same');
  say(JSON.stringify((await card()).memberParts.map(({ label, role, path, sha256 }) => ({ label, role, path, sha256 }))) === JSON.stringify(PARTS.map(p => (p.label === 'Oboe 1' ? { ...p, label: 'Oboe 1 & 2' } : p))) && (await card()).updatedBy === 'Grant', 'on the card only its name changed: not its file, and no other part', JSON.stringify((await card()).memberParts));
  status('"Flute 1" is renamed "Flute"', await rename('Flute 1', 'Flute 1', 'Flute'), 200);
  say(JSON.stringify((await held()).map(h => `${h.pieceId} ${h.label} ${h.personnelIds}`)) === JSON.stringify(['pc7 Flute p1', 'pc8 Flute 1 p2']) && (await adminDb.doc('concertPersonnel/e1').get()).get('saidYes').join() === 'p1', 'the concert\'s choice of who plays it goes to the new name; another piece\'s does not, nor anything else there', JSON.stringify(await held()));
  await reaches('...and so does what was shared with it', A, 'Reference', ['ana', 'cy', 'dee']);
  const before = JSON.stringify(await card());
  for (const [what, want, ask] of [['the name it had before', 409, ['Flute 1', 'Flute 1', 'Piccolo']], ['a name another part has, whatever its case', 409, ['Flute 1', 'Flute', 'flute 2']], ['a slash', 400, ['Flute 1', 'Flute', 'Flute 1/2']], ['no name', 400, ['Flute 1', 'Flute', '  ']], ['81 letters', 400, ['Flute 1', 'Flute', 'x'.repeat(81)]], ['a part that is not posted', 404, ['Tuba', 'Tuba', 'Bass Tuba']], ['the name it has', 200, ['Flute 1', 'Flute', 'Flute']]]) status(`rename with ${what}: ${want}`, await rename(...ask), want);
  for (const [what, want, input] of [['a path out of the folder', 400, { path: 'members/parts/pc7/../x', was: 'Flute', label: 'Oboe' }], ['a piece that is gone', 404, { path: 'members/parts/pc-gone/Flute.pdf', was: 'Flute', label: 'Oboe' }], ['nothing', 400, null]]) status(`rename with ${what}: ${want}`, await renamePart(adminDb, input, 'Grant'), want);
  say(JSON.stringify(await card()) === before, '...and none of those wrote a thing');
  await adminDb.doc('repertoire/pc7').set({ title: 'Largo', eventIds: ['e1'], memberParts: PARTS });
  await seats({});
}

// ═══ All parts, and the score ═══
await contract('p4'); // Called again, to a chair with no part of this piece: they may read the score and hold nothing.
status('a player with no part may read the score', await servePart(adminDb, bucket, 'p4', 'members/parts/pc7/Score.pdf', CLOCK), 200);
status('shared with every part', await share(owner, A, { all: true }), 200);
await reaches('everyone who holds a part gets it, and not the one who may only read the score', A, 'Reference', ['ana', 'ben', 'cy', 'eli']);
status('shared with the score', await share(owner, A, { parts: ['Score'] }), 200);
await reaches('the conductor alone gets it, not every player who may read the score', A, 'Reference', ['eli']);
await share(owner, A, { all: true });
await reaches('the day after the concert, nobody does', A, 'Reference', [], AFTER);

// ═══ A video, and a long recording ═══
{
  const v = await recBegin(adminDb, bucket, owner.me, { piece: LARGO, title: 'Largo', kind: 'youtube', name: 'A video', video: 'dQw4w9WgXcQ' });
  status('a YouTube video is shared the same way', await share(owner, v.id, { parts: ['Flute 1'] }), 200);
  const row = (await sharedWithMe(adminDb, ana.me, LARGO, CLOCK)).recordings.find(r => r.id === v.id);
  say(row?.video === 'dQw4w9WgXcQ' && row.kind === 'youtube' && !(await list(ben)).includes('A video'), 'its player gets the video\'s id, the others nothing');
  await adminDb.doc(`library/${owner.me.owner}/recordings/${v.id}`).update({ name: '' });
  say((await sharedWithMe(adminDb, ana.me, LARGO, CLOCK)).recordings.find(r => r.id === v.id)?.name === '', 'with no name of the sharer\'s own it still comes, for its player to see YouTube\'s title');
  status('it has no sound of its own to send', await hear(ana, v.id), 404);
  await recDelete(adminDb, bucket, owner.me, v.id);

  const long = Buffer.alloc(SOUND_SLICE * 2 + 5); for (let i = 0; i < long.length; i += 4096) long[i] = (i / 4096) % 251;
  const L = await recording(owner, LARGO, 'Long', long);
  await share(owner, L, { parts: ['Flute 1'] });
  const pieces = [];
  for (let from = 0; from < long.length; from += SOUND_SLICE) pieces.push((await hear(ana, L, from)).bytes);
  say(pieces.length === 3 && pieces.every(b => b.length <= SOUND_SLICE) && Buffer.concat(pieces).equals(long), 'a long recording comes in pieces that join to the very same sound', pieces.map(b => b?.length).join());
  for (const from of [long.length, -1, 1.5, '0', null]) status(`from ${JSON.stringify(from)}: refused`, await hear(ana, L, from), 400);
  status('no place given: refused', await sharedSound(adminDb, bucket, ana.me, { id: L }, CLOCK), 400);
  await bucket.file(recordingPath(owner.me.owner, L)).delete();
  status('its sound deleted a moment ago: said plainly, not a failure of ours', await hear(ana, L), 404);
  await bucket.file(recordingPath(owner.me.owner, L)).save(long, { contentType: 'audio/mpeg' });
  await recUnshare(adminDb, owner.me, L);
  status('stopped half way: the next piece is refused', await hear(ana, L, SOUND_SLICE), 404);
  await recDelete(adminDb, bucket, owner.me, L);
}

// ═══ How a share ends ═══
status('the Owner stops sharing', await recUnshare(adminDb, owner.me, A), 200);
await reaches('stopped: nobody has it', A, 'Reference', []);
say((await rowRef(owner.me.owner, A).get()).get('state') === 'ready' && !(await pointer(A).get()).exists && (await bucket.file(recordingPath(owner.me.owner, A)).exists())[0], '...and the Owner still does');
status('stopping twice answers the same', await recUnshare(adminDb, owner.me, A), 200);
await share(owner, A, { all: true });
await sweepAll(adminDb, bucket, Date.now() + 400 * 24 * 60 * 60 * 1000);
await reaches('the sweep, a year on, takes neither a shared recording nor its share', A, 'Reference', ['ana', 'ben', 'cy', 'eli']);
status('the Owner deletes it', await recDelete(adminDb, bucket, owner.me, A), 200);
await reaches('deleted: nobody has it', A, 'Reference', []);
say(!(await pointer(A).get()).exists && !(await rowRef(owner.me.owner, A).get()).exists && !(await bucket.file(recordingPath(owner.me.owner, A)).exists())[0], '...and the share, the row and the sound are gone');
{
  const D = await recording(librarian, LARGO, 'Bowings');
  status('a Librarian shares one', await share(librarian, D, { all: true }), 200);
  await reaches('...and it reaches the players', D, 'Bowings', ['ana', 'ben', 'cy', 'eli']);
  const entry = adminDb.doc('directors/librarian@orchestra.test'), was = (await entry.get()).data();
  await entry.update({ roles: ['personnel'] });
  await reaches('the Librarian is given another role: their shares stop', D, 'Bowings', []);
  await entry.delete();
  await reaches('...or leaves', D, 'Bowings', []);
  await entry.set({ ...was, boundUid: 'another-account' });
  await reaches('...or their entry names another sign-in account', D, 'Bowings', []);
  await entry.set({ ...was, roles: ['personnel'] });
  say(libraryStaff({ roles: ['personnel'] }) && !libraryStaff({ roles: ['assistant'] }), 'the sign-in lets a Personnel Manager as far as their own recordings, and an Assistant not');
  status('no longer one who may share, they can still stop it', await recUnshare(adminDb, librarian.me, D), 200);
  await entry.set(was);
  await reaches('...and then it is stopped for good', D, 'Bowings', []);
}

for (const c of [...Object.values(everyone), visitor, stranger]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
