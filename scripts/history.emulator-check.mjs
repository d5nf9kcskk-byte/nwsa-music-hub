/**
 * History (#history), proved end to end on the emulators: the app's own save
 * (src/director/historyStamp.ts, the real web SDK), AISO's generated rules,
 * and the real functions bundle writing the rows.
 *
 *   npm --prefix functions ci && node functions/build-org.mjs aiso && \
 *   VITE_ORG=aiso firebase emulators:exec --config firebase.emulators.aiso.json \
 *     --only auth,firestore,functions --project demo-aiso-history \
 *     "npx tsx --import ./scripts/vite-defines-shim.mjs scripts/history.emulator-check.mjs"
 *
 * Each level's action leaves exactly one row, with the right name, the value
 * before and the value after; clearing a mark and deleting a record keep the
 * old value; no browser writes, changes or removes a row, or signs for
 * somebody else; only the Owner reads them; a save whose note is refused
 * still saves, and its row says no name came with it; a message's words and
 * where a player is paid are in no row at all. Everybody here is made up.
 */
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential, signInWithEmailAndPassword } from 'firebase/auth';
import { initializeApp as adminApp } from 'firebase-admin/app';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { FieldPath, getFirestore as adminStore } from 'firebase-admin/firestore';
import * as fs from '../src/director/historyStamp.ts';
import { signAs } from '../src/director/historySigner.ts';
import { termsSeen } from '../src/shared/contractAccept.ts';
import { sentence, tag, whoWords } from '../src/shared/history.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-aiso-history';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const [FS_IP, FS_PORT] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
Object.assign(process.env, { FIRESTORE_EMULATOR_HOST: `${FS_IP}:${FS_PORT}`, FIREBASE_AUTH_EMULATOR_HOST: AUTH });
adminApp({ projectId: PROJECT });
const admin = adminStore();

let failed = 0;
const say = (ok, label, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok || !detail ? '' : `\n       ${detail}`}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const tagged = t => admin.collection('history').orderBy(new FieldPath('t', t));
const rows = async doc => (await tagged(tag.doc(doc)).get()).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.at.toMillis() - b.at.toMillis());
/** The rows for a record once there are this many, and a little longer to see that no more come. */
async function settled(doc, n) {
  for (let i = 0; i < 100 && (await rows(doc)).length < n; i++) await wait(150);
  await wait(400);
  return rows(doc);
}
const denied = async (label, fn) => { try { await fn(); say(false, label, 'allowed'); } catch (e) { say(e?.code === 'permission-denied', label, `${e?.code} ${e?.message}`); } };

const people = {}, apps = [];
const client = who => {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT }, who);
  apps.push(app);
  const auth = getAuth(app), db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true });
  connectAuthEmulator(auth, `http://${AUTH}`, { disableWarnings: true });
  fs.connectFirestoreEmulator(db, FS_IP, Number(FS_PORT));
  people[who] = { auth, db, email: `${who}@orchestra.test` };
  return people[who];
};
/** The app has one person signed in; here, the one whose turn it is. */
const as = who => { signAs(() => people[who].auth.currentUser); return people[who].db; };

const LEVELS = { owner: ['owner'], admin: ['director'], personnel: ['personnel'], librarian: ['librarian'], executive: ['executive'] };
for (const [who, roles] of Object.entries(LEVELS)) {
  const p = client(who);
  const { user } = await signInWithCredential(p.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `g-${who}`, email: p.email, email_verified: true })));
  await admin.doc(`directors/${p.email}`).set({ roles, name: `${who} person`, boundUid: user.uid, googleSub: `g-${who}` });
}
const u = await adminAuth().createUser({ email: 'player@orchestra.test', password: 'pw-123456', emailVerified: true });
await admin.doc('directors/player@orchestra.test').set({ roles: ['member'], name: 'Sam Example', personnelId: 'p1', boundUid: u.uid, passwordSet: true });
await signInWithEmailAndPassword(client('player').auth, 'player@orchestra.test', 'pw-123456');
await admin.doc('personnel/p1').set({ name: 'Sam Example', status: 'Contracted' });
await admin.doc('events/e1').set({ type: 'Rehearsal', title: 'Rehearsal', date: '2027-01-02', startTime: '19:00', ensembleIds: [], status: 'Scheduled' });
await admin.doc('repertoire/r1').set({ title: 'Demo Overture' });
await admin.doc('contracts/c1').set({ personnelId: 'p1', personnelName: 'Sam Example', category: 'chair', position: 'Section', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Sent', eventIds: ['e1'], termsText: 'The agreement.' });
await admin.doc('contracts/c0').set({ personnelId: 'p1', personnelName: 'Sam Example', category: 'chair', position: 'Section', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed' });
await admin.doc('personnelContacts/p1').set({ email: 'sam@example.test', payHandle: 'SECRET-HANDLE' });

// ── The case that started this: a mark made, changed and cleared ──
const MARK = 'serviceAttendance/e1__p1', now = Date.now();
const mark = status => ({ personnelId: 'p1', eventId: 'e1', status, updatedAt: now, updatedBy: 'admin person', updatedByRole: 'director' });
let db = as('admin');
await fs.setDoc(fs.doc(db, MARK), mark('Excused'));
await settled(MARK, 1);
await fs.setDoc(fs.doc(as('personnel'), MARK), { ...mark('Late'), updatedByRole: 'personnel' });
await settled(MARK, 2);
await fs.deleteDoc(fs.doc(as('admin'), MARK));
let r = await settled(MARK, 3);
say(r.length === 3, 'a mark made, changed and cleared is exactly three rows', JSON.stringify(r.map(sentence)));
say(r[0]?.by === 'person' && r[0].email === 'admin@orchestra.test' && r[0].name === 'admin person' && r[0].role === 'director', 'the first row names the Admin who made it', JSON.stringify(r[0]));
say(sentence(r[0]) === 'marked Sam Example Excused, Rehearsal, Sat, Jan 2, 2027, 7:00 PM', 'in plain words', sentence(r[0]));
say(r[1]?.email === 'personnel@orchestra.test' && r[1].changes.find(c => c.f === 'status')?.was === 'Excused' && r[1].changes.find(c => c.f === 'status')?.now === 'Late', 'the change names the other person, with the mark before and after');
say(r[2]?.act === 'delete' && r[2].email === 'admin@orchestra.test' && r[2].changes.find(c => c.f === 'status')?.was === 'Late', 'the clearing is a row with the old mark', JSON.stringify(r[2]));
say((await rows('events/e1')).filter(x => x.col === 'serviceAttendance').length === 3, 'the call\'s own history has all three');

// ── Every level, every kind of save ──
db = as('personnel');
const b = fs.writeBatch(db);
const pay = { contractId: 'c0', personnelId: 'p1', amountCents: 25000, paidOn: '2027-01-03', method: 'zelle', updatedAt: now, updatedBy: 'personnel person', updatedByRole: 'personnel', logId: 'L1' };
b.set(fs.doc(db, 'payments/pay1'), pay);
b.set(fs.doc(db, 'paymentLog/L1'), { paymentId: 'pay1', contractId: 'c0', personnelId: 'p1', action: 'create', before: null, after: pay, byEmail: 'personnel@orchestra.test', at: fs.serverTimestamp() });
await b.commit();
r = await settled('payments/pay1', 1);
say(r.length === 1 && r[0].email === 'personnel@orchestra.test' && sentence(r[0]) === 'recorded a payment of $250.00 to Sam Example', 'Personnel: a payment (a batch) is one row, with the amount', JSON.stringify(r.map(sentence)));

await fs.updateDoc(fs.doc(as('librarian'), 'repertoire/r1'), { title: 'Demo Overture, revised', updatedAt: now });
r = await settled('repertoire/r1', 2);
say(r.length === 2 && r[1].email === 'librarian@orchestra.test' && r[1].changes[0].was === 'Demo Overture' && r[1].changes[0].now === 'Demo Overture, revised', 'Librarian: a piece card, before and after', JSON.stringify(r.slice(1)));

db = as('owner');
await fs.runTransaction(db, async tx => { const s = await tx.get(fs.doc(db, 'events/e1')); tx.update(s.ref, { location: 'Hall B', updatedAt: now }); });
r = (await settled('events/e1', 5)).filter(x => x.col === 'events' && x.act === 'update');
say(r.length === 1 && r[0].email === 'owner@orchestra.test' && r[0].changes[0].now === 'Hall B', 'Owner: a change in a transaction', JSON.stringify(r));
const made = await fs.addDoc(fs.collection(db, 'announcements'), { ensembleId: null, title: 'Parking', body: 'Use lot C', createdAt: now });
await settled(made.path, 1);
await fs.deleteDoc(fs.doc(db, made.path));
r = await settled(made.path, 2);
say(r.length === 2 && r[1].act === 'delete' && r[1].changes.find(c => c.f === 'body')?.was === 'Use lot C' && r[1].email === 'owner@orchestra.test', 'a deleted post keeps what it said and who deleted it', JSON.stringify(r[1]));

say((await rows('contracts/c0')).some(x => x.col === 'payments'), 'a contract\'s own history has its payments');

// ── A big save keeps its name too: the rules' budget is per write, not for the whole save ──
const many = fs.writeBatch(as('personnel'));
for (let i = 0; i < 60; i++) many.set(fs.doc(people.personnel.db, `personnel/big${i}`), { name: `Player ${i}`, status: 'Contracted', updatedAt: now, updatedBy: 'personnel person', updatedByRole: 'personnel' });
await many.commit();
r = await settled('personnel/big59', 1);
say(r.length === 1 && r[0].email === 'personnel@orchestra.test', 'sixty players added in one save, each by name', JSON.stringify(r));

// ── Words that are nobody's business, and a name that must be kept ──
await fs.addDoc(fs.collection(as('admin'), 'threads/p1/messages'), { from: 'staff', text: 'SECRET-WORDS', at: now, byEmail: 'admin@orchestra.test', byName: 'admin person' });
for (let i = 0; i < 60 && !(await tagged(tag.kind('messages')).get()).size; i++) await wait(150);
r = (await tagged(tag.kind('messages')).get()).docs.map(d => d.data());
say(r.length === 1 && r[0].email === 'admin@orchestra.test' && r[0].players[0].name === 'Sam Example', 'a message says who wrote to whom', JSON.stringify(r));
await fs.setDoc(fs.doc(as('personnel'), 'personnelContacts/p1'), { email: 'sam.new@example.test', payHandle: 'SECRET-HANDLE-2' }, { merge: true });
r = await settled('personnelContacts/p1', 2);
say(r[1]?.changes.find(c => c.f === 'email')?.was === 'sam@example.test' && r[1].changes.find(c => c.f === 'payHandle')?.hushed === true, 'contact details: the old address is kept, where they are paid is only said to have changed', JSON.stringify(r[1]));

// ── The biggest save the app makes (Mark sent, SENT_BATCH: 15 contracts) still carries the name. An Admin's has each
// contract's message with it; Personnel may not write a thread, so theirs is the contracts alone ──
for (const [who, withLine] of [['admin', true], ['personnel', false]]) {
  const ids = Array.from({ length: 15 }, (_, i) => `${who}${i}`), { email, db: d } = people[who];
  await Promise.all(ids.map(i => admin.doc(`contracts/${i}`).set({ personnelId: i, personnelName: `Player ${i}`, category: 'chair', position: 'Section', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Draft', eventIds: ['e1'], termsText: 'The agreement.' })));
  await Promise.all(ids.map(i => admin.doc(`personnel/${i}`).set({ name: `Player ${i}`, status: 'Contracted' })));
  await Promise.all(ids.map(i => settled(`contracts/${i}`, 1)));
  as(who);
  const full = fs.writeBatch(d);
  for (const i of ids) {
    full.update(fs.doc(d, `contracts/${i}`), { status: 'Sent', sentAt: now, sentBy: `${who} person`, updatedAt: now, updatedBy: `${who} person`, updatedByRole: LEVELS[who][0] });
    if (withLine) full.set(fs.doc(d, `threads/${i}/messages/sent`), { from: 'staff', text: 'Your contract is ready.', at: now, byEmail: email, byName: `${who} person`, contractId: i });
  }
  await full.commit().catch(e => say(false, `${who}: fifteen contracts sent at once`, e.code));
  r = (await Promise.all(ids.flatMap(i => [settled(`contracts/${i}`, 2), ...(withLine ? [settled(`threads/${i}/messages/sent`, 1)] : [])]))).map(x => x.at(-1));
  say(r.length === (withLine ? 30 : 15) && r.every(x => x?.email === email), `${who}: fifteen contracts sent at once${withLine ? ', each with its message' : ''}, every row with the name`, JSON.stringify(r.find(x => x?.email !== email)));
}

// ── What changes no record: every level's own line, the Librarian's and the Executive Director's included ──
for (const [who, roles] of Object.entries(LEVELS)) {
  await fs.addDoc(fs.collection(as(who), 'activityLog'), { email: people[who].email, name: `${who} person`, role: roles[0], action: 'screen.open', detail: `${who} screen`, ref: 'personnel/p1', at: now })
    .catch(e => say(false, `${who}: a screen opened is recorded`, e.message));
}
r = (await settled('personnel/p1', 1 + 5)).filter(x => x.act === 'did');
say(r.length === 5 && Object.keys(LEVELS).every(w => r.filter(x => x.email === people[w].email).length === 1), 'a screen opened by each of the five levels is one row each', JSON.stringify(r.map(x => x.email)));
await denied('nobody logs as another level', () => fs.addDoc(fs.collection(as('librarian'), 'activityLog'), { email: people.librarian.email, role: 'owner', action: 'x', at: now }));
const saying = action => fs.addDoc(fs.collection(as('executive'), 'activityLog'), { email: people.executive.email, role: 'executive', action, at: now });
await denied('the view-only level cannot say it did what it cannot do', () => saying('part.replace'));
await denied('...nor in words of its own', () => saying('deleted the contract of'));
for (const a of ['print', 'export', 'share', 'copy', 'mail', 'file.open', 'contract.open', 'sign-out']) await saying(a).catch(e => say(false, `the view-only level's ${a} is recorded`, e.message));
await denied('nobody logs as another person', () => fs.addDoc(fs.collection(as('librarian'), 'activityLog'), { email: people.owner.email, role: 'librarian', action: 'x', at: now }));

// ── A line says who it is by the Hub's own list, whatever name or record the browser put on it ──
await fs.addDoc(fs.collection(as('player'), 'activityLog'), { email: people.player.email, name: 'owner person', role: 'member', action: 'deleted the contract of', detail: 'x', ref: 'contracts/c0', at: now - 6 * 86_400_000 });
for (let i = 0; i < 60 && !(await tagged(tag.person(people.player.email)).get()).size; i++) await wait(150);
r = (await tagged(tag.person(people.player.email)).get()).docs.map(d => d.data());
say(r.length === 1 && r[0].name === 'Sam Example' && sentence(r[0]) === 'did something: x' && !(await rows('contracts/c0')).some(x => x.act === 'did'), 'a player cannot put words, a name or a line into another record\'s history', JSON.stringify(r));
say(r[0]?.tappedAt === now - 6 * 86_400_000 && r[0].players?.[0]?.id === 'p1', '...a line sent days later says when it was done, and it is in their own history');
await fs.addDoc(fs.collection(as('librarian'), 'activityLog'), { email: people.librarian.email, name: 'owner person', role: 'librarian', action: 'playerview.open', detail: 'Sam Example', ref: 'personnel/p1', at: now });
for (let i = 0; i < 60 && (await rows('personnel/p1')).filter(x => x.did === 'playerview.open').length < 1; i++) await wait(150);
r = (await rows('personnel/p1')).filter(x => x.did === 'playerview.open');
say(r.length === 1 && r[0].name === 'librarian person' && r[0].players[0].id === 'p1', 'opening a player\'s page is a row under the real name, in that player\'s history', JSON.stringify(r));

// ── Marks sent to everyone with a part: one line a Send, not one a page ──
await admin.doc('repertoire/r1').update({ memberParts: [{ path: 'members/parts/r1/flute.pdf', label: 'Flute 1', role: 'part' }] });
const uid = people.librarian.auth.currentUser.uid, key = 'a'.repeat(40);
await admin.doc(`partLayers/${key}/pages/o1_staff:${uid}`).set({ kind: 'o', by: `staff:${uid}`, page: 1, path: 'members/parts/r1/flute.pdf', strokes: '{}', at: now });
const LOG = `partLayers/${key}/pages/o0_staff:${uid}`;
await admin.doc(LOG).set({ kind: 'o', by: `staff:${uid}`, page: 0, sends: '[{"note":"SECRET-NOTE"}]', at: now });
r = await settled(LOG, 1);
say(r.length === 1 && sentence(r[0]) === 'sent their marks to everyone with Demo Overture, revised, Flute 1' && !(await rows(`partLayers/${key}/pages/o1_staff:${uid}`)).length, 'marks sent to a part are one line, with the part', JSON.stringify(r));

// ── The history cannot be read, written, changed or removed by anybody but its reader ──
const some = (await admin.collection('history').limit(1).get()).docs[0].ref.path;
for (const who of [...Object.keys(LEVELS), 'player']) {
  const d = as(who);
  await denied(`${who} cannot write a row`, () => fs.setDoc(fs.doc(d, 'history/forged'), { by: 'person', email: people[who].email }));
  await denied(`${who} cannot change a row`, () => fs.updateDoc(fs.doc(d, some), { email: 'x' }));
  await denied(`${who} cannot remove a row`, () => fs.deleteDoc(fs.doc(d, some)));
  if (who !== 'owner') await denied(`${who} cannot read the history`, () => fs.getDocs(fs.query(fs.collection(d, 'history'), fs.limit(1))));
  await denied(`${who} cannot read the notes`, () => fs.getDocs(fs.query(fs.collection(d, 'historyWho'), fs.limit(1))));
}
say((await fs.getDocs(fs.query(fs.collection(as('owner'), 'history'), fs.orderBy('at', 'desc'), fs.limit(5)))).size === 5, 'the Owner reads it, newest first');
say((await fs.getDocs(fs.query(fs.collection(as('owner'), 'history'), fs.orderBy(new fs.FieldPath('t', tag.player('p1')), 'desc'), fs.limit(3)))).size === 3, '...and one player\'s, newest first, as the screen asks');

const note = over => ({ email: people.admin.email, uid: people.admin.auth.currentUser.uid, at: fs.serverTimestamp(), tapped: now, paths: ['events/e1'], gone: [], ...over });
db = as('admin');
await denied('nobody signs a note as somebody else', () => fs.setDoc(fs.doc(db, 'historyWho/f1'), note({ email: people.owner.email })));
await denied('...nor with another account\'s id', () => fs.setDoc(fs.doc(db, 'historyWho/f2'), note({ uid: 'x' })));
await denied('...nor dated another time', () => fs.setDoc(fs.doc(db, 'historyWho/f3'), note({ at: fs.Timestamp.fromMillis(now - 60_000) })));
await denied('the view-only level signs nothing: it saves nothing', () => fs.setDoc(fs.doc(as('executive'), 'historyWho/f5'), note({ email: people.executive.email, uid: people.executive.auth.currentUser.uid })));
await denied('...nor as the Hub', () => fs.setDoc(fs.doc(db, 'historyWho/f4'), note({ by: 'hub' })));

// ── A note signed after somebody else's change does not take it over ──
await admin.doc('locations/l1').set({ name: 'Hall A', updatedBy: 'someone else' });
await fs.setDoc(fs.doc(db, 'historyWho/late'), note({ paths: ['locations/l1'] }));
r = await settled('locations/l1', 1);
say(r.length === 1 && r[0].by === 'unknown' && !r[0].email && r[0].claim === 'someone else', 'a change with no note says so, and shows what the record claims', JSON.stringify(r));

await admin.doc('locations/l1').update({ name: 'Hall A, east' });
r = await settled('locations/l1', 2);
say(r.length === 2 && !r[1].claim, 'a later change with no note does not blame whoever saved it before', JSON.stringify(r[1]));

// ── The note never costs the save ──
signAs(() => ({ uid: 'not-mine', email: people.admin.email }));
await fs.setDoc(fs.doc(people.admin.db, 'locations/l2'), { name: 'Hall B', updatedBy: 'admin person' });
r = await settled('locations/l2', 1);
say((await admin.doc('locations/l2').get()).exists && r.length === 1 && r[0].by === 'unknown', 'a save whose note is refused still saves, as one row with no name', JSON.stringify(r));

// ── The functions' own saves: a caller by name, and the Hub by itself ──
const FN = process.env.FIREBASE_EMULATOR_HUB ? await fetch(`http://${process.env.FIREBASE_EMULATOR_HUB}/emulators`).then(x => x.json()).then(x => `${x.functions.host}:${x.functions.port}`) : '127.0.0.1:5001';
const call = (name, who, body) => people[who].auth.currentUser.getIdToken().then(t => fetch(`http://${FN}/${PROJECT}/us-central1/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify(body) }));
const before = (await rows('contracts/c1')).length;
const ans = await call('memberContractAccept', 'player', { contractId: 'c1', seen: termsSeen((await admin.doc('contracts/c1').get()).data()) });
say(ans.status === 200, 'a player accepts their contract', `${ans.status} ${(await ans.text()).slice(0, 200)}`);
r = (await settled('contracts/c1', before + 1)).slice(before);
say(r.length === 1 && r[0].email === 'player@orchestra.test' && r[0].changes.find(c => c.f === 'status')?.now === 'Signed', '...and the row is theirs, not the Hub\'s', JSON.stringify(r));
await admin.doc('contracts/c2').set({ personnelId: 'p1', personnelName: 'Sam Example', category: 'chair', position: 'Section', baseRateCents: 1, baseRateBasis: 'flat', status: 'Draft' });
await settled('contracts/c2', 1);
await fs.updateDoc(fs.doc(as('personnel'), 'personnel/p1'), { name: 'Sam Newname', updatedAt: now });
r = await settled('contracts/c2', 2);
say(r.length === 2 && r[1].by === 'hub' && whoWords(r[1]) === 'The Hub, by itself' && !r[1].email, 'what the Hub then did by itself is the Hub\'s, never the person\'s', JSON.stringify(r[1]));

// ── Not history ──
await admin.doc('sheetState/x').set({ a: 1 }); await admin.doc('library/p1/files/f').set({ a: 1 });
await admin.doc('events/e1').update({ 'equipment.tally': { chairs: 3 } });
// ── A person setting up their own sign-in is that person, not the Hub ──
await admin.doc('directors/new@orchestra.test').set({ roles: ['member'], name: 'New Example', personnelId: 'p1' });
await settled('directors/new@orchestra.test', 1);
const hub = admin.batch();
hub.update(admin.doc('directors/new@orchestra.test'), { boundUid: 'u-new', passwordSet: true });
hub.set(admin.doc('historyWho/bind'), { by: 'hub', at: new Date(), paths: ['directors/new@orchestra.test'], gone: [] });
await hub.commit();
r = await settled('directors/new@orchestra.test', 2);
say(r[1]?.by === 'person' && r[1].name === 'New Example' && sentence(r[1]) === 'set up their own sign-in' && r[1].players[0].id === 'p1', 'setting up a sign-in is the person\'s own', JSON.stringify(r[1]));

// ── A change whose row never came is said, by whose note it was; a save or a delete that changed nothing is not ──
const old = over => ({ email: people.admin.email, uid: 'u', at: new Date(Date.now() - 3_600_000), tapped: 1, gone: [], ...over });
await admin.doc('historyWho/lost').set(old({ paths: ['contracts/gone', 'locations/l1'], gone: ['contracts/gone'] }));
const lost = admin.batch();
lost.set(admin.doc('locations/l4'), { name: 'Hall D' });
lost.set(admin.doc('historyWho/lost2'), { ...old({ paths: ['locations/l4', 'locations/l2'] }), at: new Date() });
await lost.commit();
await settled('locations/l4', 1);
for (const d of (await tagged(tag.doc('locations/l4')).get()).docs) await d.ref.delete();
await admin.doc('historyWho/lost2').update({ at: new Date(Date.now() - 3_600_000) });
const quietly = [(await rows('locations/l1')).length, (await rows('locations/l2')).length];
await fs.setDoc(fs.doc(as('admin'), 'locations/l3'), { name: 'Hall C' });
r = await settled('contracts/gone', 1);
say(r.length === 1 && r[0].act === 'missed' && r[0].name === 'admin person' && r[0].role === 'director' && /^may have deleted/.test(sentence(r[0])), 'a delete the history lost is a row that says so, with the name', JSON.stringify(r));
r = await settled('locations/l4', 1);
say(r.length === 1 && r[0].act === 'missed' && /^saved a place/.test(sentence(r[0])), '...and a save', JSON.stringify(r));
say((await rows('locations/l1')).length === quietly[0] && (await rows('locations/l2')).length === quietly[1], '...and a save that changed nothing is not called lost');

const all = JSON.stringify((await admin.collection('history').get()).docs.map(d => d.data()));
say(!/SECRET-|Newzik/.test(all), 'no message\'s words, and nowhere a player is paid, in any row');
say(!/"(sheetState|library\/files)"/.test(all) && !(await rows('events/e1')).some(x => JSON.stringify(x).includes('tally')), 'the Hub\'s own bookkeeping leaves no row');
say((await admin.collection('historyWho').where('at', '<', new Date(Date.now() - 900_000)).get()).empty, 'old notes are gone');

await Promise.all(apps.map(a => deleteApp(a)));
console.log(failed ? `history: ${failed} failure(s)` : 'history: ok');
process.exit(failed ? 1 : 0);
