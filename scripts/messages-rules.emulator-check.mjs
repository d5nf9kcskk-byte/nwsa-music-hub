#!/usr/bin/env node
/**
 * The message rules, asked on the emulator (#messages, personnel orgs):
 * broadcasts (`memberMailQueue`), office threads (`threads`), players'
 * requests (`memberRequests`) and section
 * chat links (`sectionLinks`). Asserts: a wrong answer exits 1.
 *
 * Real sign-ins on the Auth emulator (staff on Google, players on a
 * password account the server "bound", the state passwordSetup leaves);
 * every verdict is the real firestore.rules. Project ids must start with
 * demo-. Everything here is made up. Run from the repo root:
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.json --only auth,firestore \
 *     --project demo-messages-rules "node scripts/messages-rules.emulator-check.mjs"
 */
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, signInWithCredential, createUserWithEmailAndPassword, GoogleAuthProvider,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  collection, query, orderBy, where, terminate, writeBatch,
} from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-messages-rules';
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
const google = (c, who) => signInWithCredential(c.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${who}`, email: `${who}@orchestra.test`, email_verified: true })));

// ── Staff (bound Google, as bindGoogle leaves them) ──
const staff = {};
for (const [who, roles] of Object.entries({ owner: ['owner'], director: ['director'], assistant: ['assistant'], teacher: ['teacher'] })) {
  staff[who] = client(who);
  const { user } = await google(staff[who], who);
  await adminDb.doc(`directors/${who}@orchestra.test`).set({ email: `${who}@orchestra.test`, roles, googleSub: `google-${who}`, boundUid: user.uid, boundAt: 1 });
}
// ── Two players, each on a server-bound password account ──
async function player(who, personnelId, name) {
  const c = client(who);
  const email = `${who}@orchestra.test`;
  const { user } = await createUserWithEmailAndPassword(c.auth, email, 'correct horse battery');
  await adminAuth.updateUser(user.uid, { emailVerified: true });
  await adminDb.doc(`directors/${email}`).set({ roles: ['member'], personnelId, name, boundUid: user.uid, boundAt: 1, passwordSet: true });
  await user.getIdToken(true);
  return c;
}
await adminDb.doc('personnel/p1').set({ name: 'Ana Ruiz', section: 'Violin I', status: 'Contracted' });
await adminDb.doc('personnel/p2').set({ name: 'Ben Okoye', section: 'Cello', status: 'Contracted' });
const ana = await player('ana', 'p1', 'Ana Ruiz');
const ben = await player('ben', 'p2', 'Ben Okoye');
// A player whose entry is not bound: the same as no sign-in at all.
const rogue = client('rogue');
const rg = await createUserWithEmailAndPassword(rogue.auth, 'rogue@orchestra.test', 'correct horse battery');
await adminAuth.updateUser(rg.user.uid, { emailVerified: true });
await adminDb.doc('directors/rogue@orchestra.test').set({ roles: ['member'], personnelId: 'p1', boundUid: 'someone-else', passwordSet: true });
await rg.user.getIdToken(true);
// A player's invited entry (no tie recorded yet, the state Personnel → Invite
// leaves) reached through a GOOGLE sign-in with the sign-in switch off. The
// member functions refuse this (memberToken.ts: a Google member must be
// bound), so the rules must too: an unbound Google session is not the player.
const ghost = client('ghost');
await google(ghost, 'ghost');
await adminDb.doc('directors/ghost@orchestra.test').set({ roles: ['member'], personnelId: 'p1', name: 'Ana Ruiz', invitedAt: 1, invitedBy: 'owner@orchestra.test' });
// The same player bound to their Google account by the server: honoured.
const gana = client('gana');
const ga = await google(gana, 'gana');
await adminDb.doc('directors/gana@orchestra.test').set({ roles: ['member'], personnelId: 'p1', name: 'Ana Ruiz', googleSub: 'google-gana', boundUid: ga.user.uid, boundAt: 1 });
const visitor = client('visitor');

const now = () => Date.now();
const D = staff.director.db;
const broadcast = (who, o = {}) => ({
  byEmail: `${who}@orchestra.test`, subject: 'Call time moved', body: 'Dress is at 6.', audience: 'all', queuedAt: now(), ...o,
});

// ═══ Broadcasts (memberMailQueue) ═══
for (const who of ['owner', 'director']) {
  const db = staff[who].db;
  await expect(`${who} queues a broadcast to everyone`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who)));
  await expect(`${who} queues one to a section`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'section', section: 'Cello' })));
  await expect(`${who} queues one to a single player`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'person', personnelId: 'p1' })));
  await expect(`${who} queues one to the players on a call`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'call', eventId: 'gala' })));
  await expect(`${who} cannot target a call without naming it`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'call' })));
  await expect(`${who} cannot name a call longer than an id`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'call', eventId: 'x'.repeat(129) })));
  await expect(`${who} may carry a short eventId on any audience`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { eventId: 'gala' })));
  await expect(`${who} cannot carry a long eventId on another audience`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'section', section: 'Cello', eventId: 'x'.repeat(129) })));
  await expect(`${who} cannot carry an eventId that is not a string`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { eventId: 7 })));
  await expect(`${who} cannot send as somebody else (byEmail)`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { byEmail: 'owner@orchestra.test' === `${who}@orchestra.test` ? 'director@orchestra.test' : 'owner@orchestra.test' })));
  await expect(`${who} cannot name an address in the request`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { to: ['x@example.org'] })));
  await expect(`${who} cannot send an empty subject`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { subject: '' })));
  await expect(`${who} cannot send a 151-character subject`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { subject: 'x'.repeat(151) })));
  await expect(`${who} can send a 5000-character body`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { body: 'x'.repeat(5000) })));
  await expect(`${who} cannot send a 5001-character body`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { body: 'x'.repeat(5001) })));
  await expect(`${who} cannot target an unknown audience`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'everyone-ever' })));
  await expect(`${who} cannot target a section without naming it`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'section' })));
  await expect(`${who} cannot target a person without naming them`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { audience: 'person' })));
  await expect(`${who} cannot forge a result on the request`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { status: 'sent' })));
  // The email box (#email-opt-in) is true or false; `postId` marks an announcement's email.
  await expect(`${who} queues one with the email box ticked`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { email: true })));
  await expect(`${who} queues one with it not ticked`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { email: false })));
  await expect(`${who} cannot write the box as text`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { email: 'true' })));
  await expect(`${who} queues an announcement's email`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { email: true, postId: 'post1' })));
  await expect(`${who} cannot name a post longer than an id`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { email: true, postId: 'x'.repeat(129) })));
  // Send later (#send-later): a time to send at, up to 366 days ahead.
  await expect(`${who} queues one to send later`, 'allow', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { sendAt: now() + 86400000 })));
  await expect(`${who} cannot set a send time as text`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { sendAt: '2027-01-01' })));
  await expect(`${who} cannot set a send time of zero`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { sendAt: 0 })));
  await expect(`${who} cannot set a send time over a year ahead`, 'deny', () => addDoc(collection(db, 'memberMailQueue'), broadcast(who, { sendAt: now() + 367 * 86400000 })));
}
await adminDb.doc('memberMailQueue/b1').set({ byEmail: 'director@orchestra.test', subject: 'S', body: 'B', audience: 'all', queuedAt: 1 });
await adminDb.doc('memberMailQueue/b1/to/p1').set({ name: 'Ana Ruiz', state: 'sent' });
await expect('a director reads the Sent list', 'allow', () => getDocs(collection(D, 'memberMailQueue')));
await expect('a director reads who a broadcast reached', 'allow', () => getDocs(collection(D, 'memberMailQueue', 'b1', 'to')));
await expect('a director cannot edit a sent broadcast', 'deny', () => updateDoc(doc(D, 'memberMailQueue', 'b1'), { body: 'changed' }));
await expect('a director cannot delete one', 'deny', () => deleteDoc(doc(D, 'memberMailQueue', 'b1')));
// Cancel a message set to send later: only while nothing has claimed it.
await adminDb.doc('memberMailQueue/later1').set({ byEmail: 'owner@orchestra.test', subject: 'S', body: 'B', audience: 'all', queuedAt: 1, sendAt: now() + 3600000 });
await adminDb.doc('memberMailQueue/later2').set({ byEmail: 'owner@orchestra.test', subject: 'S', body: 'B', audience: 'all', queuedAt: 1, sendAt: now() - 60000, status: 'sending' });
await expect('a director cannot edit a message waiting to send', 'deny', () => updateDoc(doc(D, 'memberMailQueue', 'later1'), { body: 'changed' }));
await expect('a director cannot cancel one the sweep has claimed', 'deny', () => deleteDoc(doc(D, 'memberMailQueue', 'later2')));
for (const [who, c] of [['an assistant', staff.assistant], ['a player', ana], ['a visitor', visitor]]) {
  await expect(`${who} cannot cancel a message waiting to send`, 'deny', () => deleteDoc(doc(c.db, 'memberMailQueue', 'later1')));
}
await expect('a director cancels a message waiting to send (another staff member wrote it)', 'allow', () => deleteDoc(doc(D, 'memberMailQueue', 'later1')));
await expect('a director cannot write a per-player result', 'deny', () => setDoc(doc(D, 'memberMailQueue', 'b1', 'to', 'p2'), { name: 'Ben', state: 'sent' }));
await expect('a director cannot rewrite a per-player result', 'deny', () => updateDoc(doc(D, 'memberMailQueue', 'b1', 'to', 'p1'), { state: 'failed' }));
for (const [who, c] of [['an assistant', staff.assistant], ['a teacher', staff.teacher], ['a player', ana], ['a visitor', visitor], ['an unbound player', rogue]]) {
  await expect(`${who} cannot queue a broadcast`, 'deny', () => addDoc(collection(c.db, 'memberMailQueue'), broadcast('assistant')));
  await expect(`${who} cannot read the Sent list`, 'deny', () => getDocs(collection(c.db, 'memberMailQueue')));
  await expect(`${who} cannot read who a broadcast reached`, 'deny', () => getDocs(collection(c.db, 'memberMailQueue', 'b1', 'to')));
}

// ═══ The day's mail count (memberMailCaps): Write says how many are left ═══
// AISO's rules only (scripts/gate-rules.mjs 9): the owner or a director (Admin on AISO) reads it.
// The school's rules have no such read, so there it is refused to everyone.
const AISO_RULES = PROJECT.endsWith('-aiso');
await adminDb.doc('memberMailCaps/2026-12-11').set({ count: 12, expireAt: new Date() });
for (const who of ['owner', 'director']) {
  const db = staff[who].db;
  await expect(`${who} reads the day's mail count${AISO_RULES ? '' : ' (school: no)'}`, AISO_RULES ? 'allow' : 'deny', () => getDoc(doc(db, 'memberMailCaps', '2026-12-11')));
  await expect(`${who} cannot change the day's mail count`, 'deny', () => setDoc(doc(db, 'memberMailCaps', '2026-12-11'), { count: 0 }));
  await expect(`${who} cannot start a day's mail count`, 'deny', () => setDoc(doc(db, 'memberMailCaps', '2026-12-12'), { count: 0 }));
}
for (const [who, c] of [['an assistant', staff.assistant], ['a teacher', staff.teacher], ['a player', ana], ['a Google-tied player', gana], ['a visitor', visitor], ['an unbound player', rogue]]) {
  await expect(`${who} cannot read the day's mail count`, 'deny', () => getDoc(doc(c.db, 'memberMailCaps', '2026-12-11')));
}
await expect('nobody can write `mail` from a client (director)', 'deny', () => addDoc(collection(D, 'mail'), { to: ['x@example.org'], message: { subject: 's', text: 't' } }));
await expect('nobody can write `mail` from a client (player)', 'deny', () => addDoc(collection(ana.db, 'mail'), { to: ['x@example.org'], message: { subject: 's', text: 't' } }));
await expect('nobody can read `mail` (director)', 'deny', () => getDocs(collection(D, 'mail')));

// ═══ Office threads ═══
const msg = (o = {}) => ({ from: 'member', text: 'Can I get the cello part early?', at: now(), ...o });
const staffMsg = (who, o = {}) => ({ from: 'staff', text: 'Yes, it is in your Hub.', at: now(), byEmail: `${who}@orchestra.test`, byName: 'Camille', ...o });
const mine = c => collection(c.db, 'threads', 'p1', 'messages');
await expect('a player writes to the office, in their own thread', 'allow', () => addDoc(mine(ana), msg()));
await expect('a player ticks the email box on a message', 'allow', () => addDoc(mine(ana), msg({ email: true })));
await expect('a player cannot write the box as text', 'deny', () => addDoc(mine(ana), msg({ email: 'true' })));
await expect('a player cannot mark a message as one to many', 'deny', () => addDoc(mine(ana), msg({ broadcastId: 'q1' })));
await expect('a player cannot post as staff', 'deny', () => addDoc(mine(ana), msg({ from: 'staff' })));
await expect('a player cannot add a staff-only key (byEmail)', 'deny', () => addDoc(mine(ana), msg({ byEmail: 'director@orchestra.test' })));
await expect('a player cannot tag a message with a contract', 'deny', () => addDoc(mine(ana), msg({ contractId: 'k1' })));
await expect('a player cannot write in someone else\'s thread', 'deny', () => addDoc(collection(ana.db, 'threads', 'p2', 'messages'), msg()));
await expect('a player cannot write an empty message', 'deny', () => addDoc(mine(ana), msg({ text: '' })));
await expect('a player can write a 2000-character message', 'allow', () => addDoc(mine(ana), msg({ text: 'x'.repeat(2000) })));
await expect('a player cannot write a 2001-character message', 'deny', () => addDoc(mine(ana), msg({ text: 'x'.repeat(2001) })));
await expect('a player cannot date a message a week ahead', 'deny', () => addDoc(mine(ana), msg({ at: now() + 7 * 86400000 })));
await expect('a player cannot date a message a week back', 'deny', () => addDoc(mine(ana), msg({ at: now() - 7 * 86400000 })));
await expect('a player cannot send a message with a non-integer time', 'deny', () => addDoc(mine(ana), msg({ at: 'now' })));
await expect('a player reads their own thread', 'allow', () => getDocs(query(mine(ana), orderBy('at'))));
await expect('a player cannot read another player\'s thread', 'deny', () => getDocs(query(collection(ana.db, 'threads', 'p2', 'messages'), orderBy('at'))));
await expect('a player cannot list all threads', 'deny', () => getDocs(collection(ana.db, 'threads')));
await expect('an unbound player reads nothing in a thread', 'deny', () => getDocs(query(mine(rogue), orderBy('at'))));
await expect('an unbound player cannot write one', 'deny', () => addDoc(mine(rogue), msg()));
await expect('an unbound Google sign-in on a player\'s entry reads nothing in the thread', 'deny', () => getDocs(query(mine(ghost), orderBy('at'))));
await expect('an unbound Google sign-in on a player\'s entry reads no thread summary', 'deny', () => getDoc(doc(ghost.db, 'threads', 'p1')));
await expect('an unbound Google sign-in on a player\'s entry cannot write as the player', 'deny', () => addDoc(mine(ghost), msg()));
await expect('a player bound to their own Google account reads their thread', 'allow', () => getDocs(query(mine(gana), orderBy('at'))));
await expect('a player bound to their own Google account writes to the office', 'allow', () => addDoc(mine(gana), msg()));
await expect('a visitor reads nothing', 'deny', () => getDocs(query(mine(visitor), orderBy('at'))));
await expect('a visitor writes nothing', 'deny', () => addDoc(mine(visitor), msg()));

const m1 = (await getDocs(query(mine(ana), orderBy('at')))).docs[0].id;
await expect('a player cannot edit a message', 'deny', () => updateDoc(doc(ana.db, 'threads', 'p1', 'messages', m1), { text: 'edited' }));
await expect('a player cannot delete a message', 'deny', () => deleteDoc(doc(ana.db, 'threads', 'p1', 'messages', m1)));

// Mark sent for many (#select-all): each line looks up its player, and a batch may make 20 lookups.
for (let i = 0; i < 20; i++) await adminDb.doc(`personnel/many${i}`).set({ name: `Many ${i}`, status: 'Contracted' });
const lines = (who, n) => { const b = writeBatch(staff[who].db); for (let i = 0; i < n; i++) b.set(doc(collection(staff[who].db, 'threads', `many${i}`, 'messages')), staffMsg(who, { contractId: `k${i}` })); return b.commit(); };
for (const who of ['owner', 'director']) {
  await expect(`${who} posts 15 players' Mark sent lines in one batch (SENT_BATCH)`, 'allow', () => lines(who, 15));
  await expect(`${who} is refused 20 in one batch, which is why SENT_BATCH is there`, 'deny', () => lines(who, 20));
}
for (const who of ['owner', 'director']) {
  const c = staff[who];
  await expect(`${who} answers a player, as staff`, 'allow', () => addDoc(mine(c), staffMsg(who)));
  await expect(`${who} answers with the email box ticked`, 'allow', () => addDoc(mine(c), staffMsg(who, { email: true })));
  await expect(`${who} cannot write the box as a number`, 'deny', () => addDoc(mine(c), staffMsg(who, { email: 1 })));
  await expect(`${who} cannot mark an answer as a message to many`, 'deny', () => addDoc(mine(c), staffMsg(who, { broadcastId: 'q1' })));
  await expect(`${who} cannot answer under another staff member's address`, 'deny', () => addDoc(mine(c), staffMsg(who, { byEmail: 'nobody@orchestra.test' })));
  await expect(`${who} cannot answer without a name`, 'deny', () => addDoc(mine(c), { from: 'staff', text: 'hi', at: now(), byEmail: `${who}@orchestra.test` }));
  await expect(`${who} posts Mark sent's line, tagged with its contract`, 'allow', () => addDoc(mine(c), staffMsg(who, { contractId: 'k1' })));
  await expect(`${who} cannot tag a line with a blank contract`, 'deny', () => addDoc(mine(c), staffMsg(who, { contractId: '' })));
  await expect(`${who} cannot tag a line with a non-string contract`, 'deny', () => addDoc(mine(c), staffMsg(who, { contractId: 7 })));
  await expect(`${who} cannot post as the player`, 'deny', () => addDoc(mine(c), msg()));
  await expect(`${who} cannot write to a thread for someone not on the roster`, 'deny', () => addDoc(collection(c.db, 'threads', 'ghost', 'messages'), staffMsg(who)));
  await expect(`${who} reads every thread`, 'allow', () => getDocs(collection(c.db, 'threads')));
  await expect(`${who} reads a thread's messages`, 'allow', () => getDocs(query(mine(c), orderBy('at'))));
  await expect(`${who} cannot edit a message`, 'deny', () => updateDoc(doc(c.db, 'threads', 'p1', 'messages', m1), { text: 'edited' }));
  await expect(`${who} cannot delete a message`, 'deny', () => deleteDoc(doc(c.db, 'threads', 'p1', 'messages', m1)));
}
for (const [who, c] of [['an assistant', staff.assistant], ['a teacher', staff.teacher]]) {
  await expect(`${who} cannot read the office inbox`, 'deny', () => getDocs(collection(c.db, 'threads')));
  await expect(`${who} cannot read a thread's messages`, 'deny', () => getDocs(query(mine(c), orderBy('at'))));
  await expect(`${who} cannot write to a player`, 'deny', () => addDoc(mine(c), staffMsg('assistant')));
}

// The thread summary: the function's, with one read stamp for each side.
await adminDb.doc('threads/p1').set({ personnelId: 'p1', name: 'Ana Ruiz', lastAt: 5, lastFrom: 'member', lastText: 'hi' });
await adminDb.doc('threads/p2').set({ personnelId: 'p2', name: 'Ben Okoye', lastAt: 5, lastFrom: 'member', lastText: 'hi' });
await expect('a player reads their own thread summary', 'allow', () => getDoc(doc(ana.db, 'threads', 'p1')));
await expect('a player cannot read another\'s thread summary', 'deny', () => getDoc(doc(ana.db, 'threads', 'p2')));
await expect('a player stamps their own thread read', 'allow', () => updateDoc(doc(ana.db, 'threads', 'p1'), { memberReadAt: now() }));
await expect('a player cannot stamp the office\'s read mark', 'deny', () => updateDoc(doc(ana.db, 'threads', 'p1'), { staffReadAt: now() }));
await expect('a player cannot rewrite the summary', 'deny', () => updateDoc(doc(ana.db, 'threads', 'p1'), { lastText: 'forged', memberReadAt: now() }));
await expect('a player cannot stamp another player\'s thread', 'deny', () => updateDoc(doc(ana.db, 'threads', 'p2'), { memberReadAt: now() }));
await expect('a player cannot create a thread summary', 'deny', () => setDoc(doc(ana.db, 'threads', 'p9'), { personnelId: 'p9', memberReadAt: now() }));
await expect('a player cannot delete their thread', 'deny', () => deleteDoc(doc(ana.db, 'threads', 'p1')));
await expect('staff stamp a thread read for the whole office', 'allow', () => updateDoc(doc(D, 'threads', 'p1'), { staffReadAt: now() }));
await expect('staff cannot stamp the player\'s read mark', 'deny', () => updateDoc(doc(D, 'threads', 'p1'), { memberReadAt: now() }));
await expect('staff cannot rewrite the summary', 'deny', () => updateDoc(doc(D, 'threads', 'p1'), { lastFrom: 'staff', staffReadAt: now() }));
await expect('staff cannot create a thread summary', 'deny', () => setDoc(doc(D, 'threads', 'p9'), { staffReadAt: now() }));
await expect('staff cannot delete a thread', 'deny', () => deleteDoc(doc(D, 'threads', 'p1')));
await expect('an assistant cannot stamp a thread', 'deny', () => updateDoc(doc(staff.assistant.db, 'threads', 'p1'), { staffReadAt: now() }));

// ═══ Section chat links ═══
const link = (o = {}) => ({ section: 'Violin I', url: 'https://chat.whatsapp.com/abc123', updatedAt: now(), updatedBy: 'Camille', ...o });
for (const who of ['owner', 'director']) {
  const c = staff[who].db;
  await expect(`${who} sets a section's chat link`, 'allow', () => setDoc(doc(c, 'sectionLinks', 'violin-i'), link()));
  await expect(`${who} cannot set a link that is not https`, 'deny', () => setDoc(doc(c, 'sectionLinks', 'x'), link({ url: 'http://example.org/g' })));
  await expect(`${who} cannot set a javascript: link`, 'deny', () => setDoc(doc(c, 'sectionLinks', 'x'), link({ url: 'javascript:alert(1)' })));
  await expect(`${who} cannot set a link with a space in it`, 'deny', () => setDoc(doc(c, 'sectionLinks', 'x'), link({ url: 'https://a.example/ b' })));
  await expect(`${who} cannot set a 301-character link`, 'deny', () => setDoc(doc(c, 'sectionLinks', 'x'), link({ url: 'https://a.example/' + 'x'.repeat(283) })));
  await expect(`${who} cannot add another key`, 'deny', () => setDoc(doc(c, 'sectionLinks', 'x'), link({ members: ['p1'] })));
}
await expect('a player reads the section links', 'allow', () => getDocs(collection(ana.db, 'sectionLinks')));
await expect('a director reads the section links', 'allow', () => getDocs(collection(D, 'sectionLinks')));
await expect('a player cannot set a link', 'deny', () => setDoc(doc(ana.db, 'sectionLinks', 'violin-i'), link({ url: 'https://evil.example/' })));
await expect('a player cannot delete a link', 'deny', () => deleteDoc(doc(ana.db, 'sectionLinks', 'violin-i')));
await expect('an assistant cannot read the section links', 'deny', () => getDocs(collection(staff.assistant.db, 'sectionLinks')));
await expect('an unbound player cannot read the section links', 'deny', () => getDocs(collection(rogue.db, 'sectionLinks')));
await expect('an unbound Google sign-in on a player\'s entry cannot read the section links', 'deny', () => getDocs(collection(ghost.db, 'sectionLinks')));
await expect('a visitor cannot read the section links', 'deny', () => getDocs(collection(visitor.db, 'sectionLinks')));
await expect('a director removes a link', 'allow', () => deleteDoc(doc(D, 'sectionLinks', 'violin-i')));

// ═══ Players' requests (memberRequests, #member-requests, #app-issue) ═══
await adminDb.doc('events/e1').set({ type: 'Rehearsal', date: '2027-01-02', ensembleIds: ['orchestra'] });
const timeOff = (o = {}) => ({ personnelId: 'p1', personnelName: 'Ana Ruiz', kind: 'timeOff', eventId: 'e1', label: 'Rehearsal · Sat, Jan 2', note: 'Ill', submittedAt: now(), status: 'pending', ...o });
const partReq = (o = {}) => ({ personnelId: 'p1', personnelName: 'Ana Ruiz', kind: 'part', pieceId: 'pc1', label: 'Radetzky March', note: 'A clean copy', submittedAt: now(), status: 'pending', ...o });
const issue = (o = {}) => ({ personnelId: 'p1', personnelName: 'Ana Ruiz', kind: 'appIssue', label: 'My parts', note: 'The page stayed white', submittedAt: now(), status: 'pending',
  uid: ana.auth.currentUser.uid, appVersion: 'abc1234', agent: 'Mozilla/5.0 (iPhone)', screen: '390x844, window 390x700', homeScreen: true, shot: false, ...o });
const reqs = c => collection(c.db, 'memberRequests');
const mineQ = (c, pid) => query(reqs(c), where('personnelId', '==', pid));
await expect('a player asks for sheet music as themself', 'allow', () => addDoc(reqs(ana), partReq()));
const sick = (o = {}) => ({ personnelId: 'p1', personnelName: 'Ana Ruiz', kind: 'sick', eventId: 'e1', label: 'Rehearsal', note: '', submittedAt: now(), status: 'pending', ...o });
const noCall = o => { const s = sick(o); delete s.eventId; return s; };
await expect('a player sends a sick notice for a call, with no words', 'allow', () => addDoc(reqs(ana), sick()));
await expect('a player sends a sick notice that names no call', 'allow', () => addDoc(reqs(ana), noCall({ note: 'Back on Sunday' })));
await expect('a sick notice for another player is refused', 'deny', () => addDoc(reqs(ben), sick()));
await expect('a sick notice carries no email flag', 'deny', () => addDoc(reqs(ana), sick({ email: false })));
await expect('a sick notice\'s call is a doc id', 'deny', () => addDoc(reqs(ana), sick({ eventId: 7 })));
await expect('any other request still needs its words', 'deny', () => addDoc(reqs(ana), partReq({ note: '' })));
await expect('a player reports an app issue as themself', 'allow', () => addDoc(reqs(ana), issue()));
await expect('an app issue may say it carries a screenshot', 'allow', () => addDoc(reqs(ana), issue({ shot: true, homeScreen: false })));
await expect('an app issue may say whether it stops them, when, how often, and anything else', 'allow', () => addDoc(reqs(ana), issue({ blocking: 'yes', happenedAt: '2026-12-19T19:30', often: 'always', more: 'On the iPad too.' })));
await expect('stopping them is yes or no', 'deny', () => addDoc(reqs(ana), issue({ blocking: 'maybe' })));
await expect('how often is once or every time', 'deny', () => addDoc(reqs(ana), issue({ often: 'sometimes' })));
await expect('when it happened is a date and a time', 'deny', () => addDoc(reqs(ana), issue({ happenedAt: 'yesterday' })));
await expect('anything else is bounded', 'deny', () => addDoc(reqs(ana), issue({ more: 'x'.repeat(1001) })));
await expect('a sheet music request may say anything else', 'allow', () => addDoc(reqs(ana), partReq({ more: 'A paper copy is fine.' })));
await expect('a sheet music request carries no app-issue answers', 'deny', () => addDoc(reqs(ana), partReq({ blocking: 'yes' })));
const otherReq = (o = {}) => ({ personnelId: 'p1', personnelName: 'Ana Ruiz', kind: 'other', label: 'Something else', note: 'Can I bring a page turner?', submittedAt: now(), status: 'pending', ...o });
for (const [k, make] of [['sheet music', partReq], ['an app issue', issue], ['something else', otherReq]]) {
  await expect(`${k}: the email box may be ticked`, 'allow', () => addDoc(reqs(ana), make({ email: true })));
  await expect(`${k}: the box is true or false`, 'deny', () => addDoc(reqs(ana), make({ email: 'yes' })));
}
await expect('a player asks for something else', 'allow', () => addDoc(reqs(ana), otherReq()));
await expect('something else needs its words', 'deny', () => addDoc(reqs(ana), otherReq({ note: '' })));
await expect('something else carries no other keys', 'deny', () => addDoc(reqs(ana), otherReq({ more: 'x' })));
await expect('time off is no longer asked from the page', 'deny', () => addDoc(reqs(ana), timeOff()));
await expect('a player cannot ask as someone else', 'deny', () => addDoc(reqs(ana), partReq({ personnelId: 'p2' })));
await expect('a player cannot send one already approved', 'deny', () => addDoc(reqs(ana), partReq({ status: 'approved' })));
await expect('a sheet music request needs a note', 'deny', () => addDoc(reqs(ana), partReq({ note: '' })));
await expect('an app issue needs a description', 'deny', () => addDoc(reqs(ana), issue({ note: '' })));
await expect('an app issue needs the page', 'deny', () => addDoc(reqs(ana), issue({ label: '' })));
await expect('an app issue names the sender\'s own account only', 'deny', () => addDoc(reqs(ana), issue({ uid: 'someone-else' })));
await expect('an app issue carries its device facts', 'deny', () => addDoc(reqs(ana), (({ agent, ...o }) => o)(issue())));
await expect('an app issue\'s device facts are bounded', 'deny', () => addDoc(reqs(ana), issue({ agent: 'x'.repeat(501) })));
await expect('a sheet music request carries no app-issue keys', 'deny', () => addDoc(reqs(ana), partReq({ shot: true })));
await expect('a player cannot add another key', 'deny', () => addDoc(reqs(ana), partReq({ decidedBy: 'me' })));
await expect('an unbound player cannot ask', 'deny', () => addDoc(reqs(rogue), partReq()));
await expect('an unbound Google sign-in on a player\'s entry cannot ask', 'deny', () => addDoc(reqs(ghost), partReq()));
await expect('an unbound Google sign-in on a player\'s entry cannot read the player\'s requests', 'deny', () => getDocs(mineQ(ghost, 'p1')));
await expect('a visitor cannot ask', 'deny', () => addDoc(reqs(visitor), partReq()));
await expect('a player reads their own requests', 'allow', () => getDocs(mineQ(ana, 'p1')));
await expect('a player cannot read another player\'s requests', 'deny', () => getDocs(mineQ(ben, 'p1')));
await expect('a player cannot list every request', 'deny', () => getDocs(reqs(ana)));
// An older time-off request, written before time off left the page: still read, answered and withdrawn.
const r1 = 'old-timeoff-1';
await adminDb.doc(`memberRequests/${r1}`).set(timeOff());
await expect('a player cannot answer their own request', 'deny', () => updateDoc(doc(ana.db, 'memberRequests', r1), { status: 'approved', decidedAt: now(), decidedBy: 'Ana' }));
await expect('a player cannot withdraw another player\'s request', 'deny', () => deleteDoc(doc(ben.db, 'memberRequests', r1)));
await expect('an unbound Google sign-in on a player\'s entry cannot withdraw the player\'s request', 'deny', () => deleteDoc(doc(ghost.db, 'memberRequests', r1)));
await expect('a visitor cannot withdraw a request', 'deny', () => deleteDoc(doc(visitor.db, 'memberRequests', r1)));
await expect('an assistant cannot read requests', 'deny', () => getDocs(reqs(staff.assistant)));
await expect('a director reads every request', 'allow', () => getDocs(reqs(staff.director)));
await expect('a director cannot rewrite what was asked', 'deny', () => updateDoc(doc(D, 'memberRequests', r1), { status: 'approved', decidedAt: now(), decidedBy: 'Camille', note: 'x' }));
await expect('a director approves an older time-off request', 'allow', () => updateDoc(doc(D, 'memberRequests', r1), { status: 'approved', decidedAt: now(), decidedBy: 'Camille', decisionNote: 'Fine.' }));
await expect('an answer is not changed twice', 'deny', () => updateDoc(doc(D, 'memberRequests', r1), { status: 'declined', decidedAt: now(), decidedBy: 'Camille' }));
await expect('a player cannot withdraw a request once it is answered', 'deny', () => deleteDoc(doc(ana.db, 'memberRequests', r1)));
await expect('an answered request is not deleted, even by the owner', 'deny', () => deleteDoc(doc(staff.owner.db, 'memberRequests', r1)));
let r2, r3;
await expect('a player reports again', 'allow', async () => { r2 = (await addDoc(reqs(ana), issue())).id; });
await expect('a director answers an app issue', 'allow', () => updateDoc(doc(D, 'memberRequests', r2), { status: 'approved', decidedAt: now(), decidedBy: 'Camille', decisionNote: 'Fixed.' }));
await expect('a player asks again', 'allow', async () => { r2 = (await addDoc(reqs(ana), partReq())).id; });
await expect('a player withdraws their own request while it waits', 'allow', () => deleteDoc(doc(ana.db, 'memberRequests', r2)));
await adminDb.doc('memberRequests/old-timeoff-2').set(timeOff());
await expect('a player withdraws an older time-off request while it waits', 'allow', () => deleteDoc(doc(ana.db, 'memberRequests', 'old-timeoff-2')));
await expect('a player asks once more', 'allow', async () => { r3 = (await addDoc(reqs(ana), partReq())).id; });
await expect('an assistant cannot delete a waiting request', 'deny', () => deleteDoc(doc(staff.assistant.db, 'memberRequests', r3)));
await expect('the owner deletes a request still waiting', 'allow', () => deleteDoc(doc(staff.owner.db, 'memberRequests', r3)));

for (const c of [...Object.values(staff), ana, ben, rogue, visitor]) await terminate(c.db);
for (const x of apps) await deleteApp(x);
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
