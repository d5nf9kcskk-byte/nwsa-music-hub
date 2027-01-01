#!/usr/bin/env node
/**
 * Proof for messages to players (#messages): the REAL trigger code in
 * functions/src/memberMessages.ts (memberMailSend, memberMailStatus,
 * officeMessageSent, memberRequestFiled, memberContractMail), run against the
 * Firestore emulator with the Admin SDK.
 * The functions are invoked through `.run()`, the code a deployed trigger
 * runs minus Cloud Functions' delivery. Asserts: a wrong answer exits 1.
 * Project ids must start with demo-. Everyone here is made up.
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.json --only firestore \
 *     --project demo-member-messages "node scripts/member-messages.emulator-proof.mjs"
 */
import { initializeApp } from '../functions/node_modules/firebase-admin/lib/esm/app/index.js';
import { getFirestore } from '../functions/node_modules/firebase-admin/lib/esm/firestore/index.js';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-member-messages';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
initializeApp({ projectId: PROJECT });
const db = getFirestore();
const { memberMailSend, memberMailStatus, officeMessageSent, memberRequestFiled, memberContractMail, sendDue } = await import('../functions/src/memberMessages.ts');
const { DAILY_CAP, MAIL_LINE } = await import('../functions/src/memberMail.ts');

let failed = 0;
const say = (ok, label, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`); };
const mailIds = async () => (await db.collection('mail').get()).docs.map(d => d.id).sort();
const toRows = async q => Object.fromEntries((await db.collection(`memberMailQueue/${q}/to`).get()).docs.map(d => [d.id, d.data()]));

// The roster: Contracted players (one with no address, two cellos, one on
// Ana's family address), a sub, an inactive player.
const people = {
  ana: { name: 'Ana Ruiz', section: 'Violin I', status: 'Contracted', email: 'ana@x.test' },
  fay: { name: 'Fay Ruiz', section: 'Violin I', status: 'Contracted', email: 'ANA@x.test' },
  ben: { name: 'Ben Okoye', section: 'Cello', status: 'Contracted', email: 'ben@x.test' },
  cam: { name: 'Cam Li', section: 'Cello', status: 'Contracted' },
  dee: { name: 'Dee Poe', section: 'Cello', status: 'SubList', email: 'dee@x.test' },
  eli: { name: 'Eli Fox', section: 'Cello', status: 'Inactive', email: 'eli@x.test' },
};
for (const [id, { email, ...p }] of Object.entries(people)) {
  await db.doc(`personnel/${id}`).set(p);
  if (email) await db.doc(`personnelContacts/${id}`).set({ email });
}
await db.doc('directors/boss@x.test').set({ roles: ['director'], name: 'Camille Boss' });
await db.doc('directors/asst@x.test').set({ roles: ['assistant'], name: 'Asst' });
await db.doc('directors/ana@x.test').set({ roles: ['member'], personnelId: 'ana', passwordSet: true });

// Ticked by default here, since most of these are about the mail; `email: undefined` is an old app copy.
async function send(id, { email = true, ...fields }, old = false) {
  await db.doc(`memberMailQueue/${id}`).set({ byEmail: 'boss@x.test', subject: 'Dress, {name}', body: 'Hello {name}.', audience: 'all', queuedAt: 1, ...(old ? {} : { email }), ...fields });
  const snap = await db.doc(`memberMailQueue/${id}`).get();
  await memberMailSend.run(snap, { params: { queueId: id } });
  return (await db.doc(`memberMailQueue/${id}`).get()).data();
}

// ── A broadcast to everyone ──
const q1 = await send('q1', {});
say(q1.status === 'queued' && q1.counts.send === 2 && q1.counts.noAddress === 1, 'a broadcast to everyone reaches the two contracted players with an address and counts the one without', JSON.stringify(q1.counts));
say(JSON.stringify(await mailIds()) === JSON.stringify(['q1_ana', 'q1_ben']), 'one mail doc per person, id = queue id + player id', (await mailIds()).join());
const mail = (await db.doc('mail/q1_ana').get()).data();
say(mail.to.length === 1 && mail.to[0] === 'ana@x.test', 'each mail has exactly one recipient (nobody sees anyone else)');
say(!/Dress|Hello/.test(JSON.stringify(mail.message)) && /sent you a message/.test(mail.message.text) && mail.message.text.includes('https://'), 'the ticked email is a ping: a link, no subject and no text of the message');
const line = async (p, q) => (await db.doc(`threads/${p}/messages/${q}`).get()).data();
const l1 = await line('ana', 'q1');
say(l1?.from === 'staff' && l1.text.startsWith('Dress, Ana\n\nHello Ana.') && l1.byName === 'Camille Boss' && !!(await line('cam', 'q1')) && !!(await line('fay', 'q1')) && !(await line('dee', 'q1')) && q1.counts.hub === 4,
  'the message itself is in every chosen player\'s thread, with or without an address, and nobody else\'s');
say(mail.expireAt?.toDate?.() > new Date(Date.now() + 29 * 86400000), 'the mail doc carries expireAt, 30 days out');
const rows = await toRows('q1');
say(rows.ana.state === 'queued' && rows.ben.state === 'queued' && rows.cam.state === 'no-address' && !rows.dee && !rows.eli, 'per-player rows: queued, queued, no-address; the sub and the inactive player are not on it');
say(rows.fay?.state === 'shared' && rows.fay.with === 'Ana Ruiz' && !(await mailIds()).includes('q1_fay') && q1.counts.shared === 1,
  'a second player on one address gets no second email, and a row that says whose email it shared');

// ── A retry cannot send twice ──
await memberMailSend.run(await db.doc('memberMailQueue/q1').get(), { params: { queueId: 'q1' } });
say((await mailIds()).length === 2, 'running the same request again makes no second mail');

// ── Everyone or nobody ──
// One player's line cannot be written: nobody else gets one, nobody is emailed,
// and the request keeps no status, which Sent reads as not sent.
await db.doc('threads/cam/messages/half').set({ from: 'staff', text: 'in the way', at: 1 });
const half = await send('half', {});
say(half.status === undefined && !half.counts && !(await line('ana', 'half')) && !(await mailIds()).some(i => i.startsWith('half_')) && Object.keys(await toRows('half')).length === 0,
  'a message that cannot reach every player reaches none, emails nobody, and never reads as delivered');
await db.doc('threads/cam/messages/half').delete();

// ── The extension's verdict reaches the Sent row ──
const stamp = async (id, delivery) => {
  const before = await db.doc(`mail/${id}`).get();
  await db.doc(`mail/${id}`).update({ delivery });
  await memberMailStatus.run({ before, after: await db.doc(`mail/${id}`).get() }, { params: { mailId: id } });
};
await stamp('q1_ana', { state: 'PROCESSING' });
say((await toRows('q1')).ana.state === 'queued', 'in flight is not a verdict');
await stamp('q1_ana', { state: 'SUCCESS' });
await stamp('q1_ben', { state: 'ERROR', error: 'Error: Missing credentials for "PLAIN"' });
const after = await toRows('q1');
say(after.ana.state === 'sent', 'a delivered mail reads "sent"');
say(after.ben.state === 'failed' && /not signed in/.test(after.ben.error) && !/[—–]|student|director/i.test(after.ben.error), 'a failed mail reads "failed" with a reason the office can act on, in its words', after.ben.error);
let qc = (await db.doc('memberMailQueue/q1').get()).data().counts;
say(qc.sent === 1 && qc.failed === 1 && qc.send === 2, 'the request counts what arrived and what failed', JSON.stringify(qc));
await stamp('q1_ben', { state: 'SUCCESS' });
qc = (await db.doc('memberMailQueue/q1').get()).data().counts;
say(qc.sent === 2 && qc.failed === 0 && (await toRows('q1')).ben.state === 'sent' && (await toRows('q1')).ben.error === undefined, 'a retried mail that then arrives moves from failed to sent', JSON.stringify(qc));
await stamp('q1_ben', { state: 'SUCCESS', attempts: 2 });
qc = (await db.doc('memberMailQueue/q1').get()).data().counts;
say(qc.sent === 2, 'the same verdict again counts nothing twice', JSON.stringify(qc));
await db.doc('mail/other').set({ to: ['z@x.test'], message: { subject: 's', text: 't' } });
await memberMailStatus.run({ before: await db.doc('mail/other').get(), after: await (async () => { await db.doc('mail/other').update({ delivery: { state: 'SUCCESS' } }); return db.doc('mail/other').get(); })() }, { params: { mailId: 'other' } });
say(true, 'a mail that is not a broadcast changes nothing (no error)');

// ── A section, and one person ──
const q2 = await send('q2', { audience: 'section', section: 'cello' });
say(q2.counts.send === 1 && q2.counts.noAddress === 1 && (await mailIds()).includes('q2_ben') && !(await mailIds()).includes('q2_dee'), 'a section reaches its contracted players only');
const q3 = await send('q3', { audience: 'person', personnelId: 'dee' });
say(q3.counts.send === 1 && (await mailIds()).includes('q3_dee'), 'one named sub-list player can be written to');
const q4 = await send('q4', { audience: 'person', personnelId: 'eli' });
say(q4.status === 'refused' && !(await mailIds()).some(i => i.startsWith('q4_')), 'an inactive player is refused, nothing sent', q4.reason);

// ── Players on one call: playersCalled over the players' own window, subs included ──
const inDays = d => new Date(Date.now() + d * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
await db.doc('events/gala').set({ type: 'Concert', title: 'Gala', date: inDays(10), ensembleIds: ['orch'], status: 'Scheduled' });
await db.doc('events/reh').set({ type: 'Rehearsal', date: inDays(5), ensembleIds: ['orch'], status: 'Scheduled' });
await db.doc('contracts/k1').set({ personnelId: 'ben', status: 'Sent', eventIds: ['gala'] });
await db.doc('contracts/k2').set({ personnelId: 'dee', status: 'Signed', eventIds: ['gala'] });
await db.doc('contracts/k3').set({ personnelId: 'ana', status: 'Draft', eventIds: ['gala'] });
await db.doc('contracts/k4').set({ personnelId: 'eli', status: 'Sent', eventIds: ['gala'] });
const q10 = await send('q10', { audience: 'call', eventId: 'gala' });
const q10ids = (await mailIds()).filter(i => i.startsWith('q10_')).join();
say(q10.status === 'queued' && q10ids === 'q10_ben,q10_dee', 'a call reaches the players its contracts call, a sub included; a draft calls nobody, an inactive player never', q10ids);
const q11 = await send('q11', { audience: 'call', eventId: 'reh' });
say(q11.status === 'queued' && (await mailIds()).filter(i => i.startsWith('q11_')).join() === 'q11_ben,q11_dee', 'the rehearsal before a contracted concert calls the same players (calledIds given the events)');
const q12 = await send('q12', { audience: 'call', eventId: 'gone' });
say(q12.status === 'refused' && /no longer on the calendar/.test(q12.reason), 'a call that is gone sends nothing', q12.reason);

// ── A section also reaches its extra seats on the next concert (#doubling) ──
await db.doc('concertPersonnel/gala').set({ doubles: [{ personnelId: 'dee', n: 2, section: ' violin i' }, { personnelId: 'eli', n: 2, section: 'Violin I' }, { personnelId: 'ana', n: 2, section: 'Violin I' }] });
const q13 = await send('q13', { audience: 'section', section: 'Violin I' });
const q13ids = (await mailIds()).filter(i => i.startsWith('q13_')).join();
say(q13ids === 'q13_ana,q13_dee' && (await toRows('q13')).fay?.state === 'shared', 'a section reaches who doubles in it on the next concert, each player once, never an inactive one', q13ids);

// ── Who may send ──
const q5 = await send('q5', { byEmail: 'asst@x.test' });
say(q5.status === 'refused' && !(await mailIds()).some(i => i.startsWith('q5_')) && q5.reason === 'Only an Owner or Admin can send to players.', 'an assistant\'s request sends nothing', q5.reason);
const q6 = await send('q6', { byEmail: 'ana@x.test' });
say(q6.status === 'refused', 'a player\'s request sends nothing', q6.reason);
const q7 = await send('q7', { to: ['stranger@x.test'], subject: '' });
say(q7.status === 'refused' && !(await mailIds()).some(i => i.startsWith('q7_')), 'an invalid request sends nothing');

// ── The daily cap ──
const day = new Date().toISOString().slice(0, 10);
await db.doc(`memberMailCaps/${day}`).set({ count: 299 });
const q8 = await send('q8', {});
say(q8.status === 'queued' && q8.counts.send === 0 && /daily limit/.test(q8.reason) && !(await mailIds()).some(i => i.startsWith('q8_')) && !!(await line('ben', 'q8')), 'past the daily cap NOBODY is emailed (not half a roster), and the message is still on the Hub', q8.reason);
say(/resets (today|tomorrow) at \d{1,2}:00 [AP]M E[SD]T/.test(q8.reason) && !/Try tomorrow/.test(q8.reason), 'and the refusal says when the count resets, in Atlanta time', q8.reason);
await db.doc(`memberMailCaps/${day}`).set({ count: 0 });

// ── Send later (#send-later): the minute's sweep sends a message at its time ──
const HOUR = 3_600_000;
const none = prefix => async () => !(await mailIds()).some(i => i.startsWith(prefix));
const s1 = await send('s1', { sendAt: Date.now() + HOUR });
say(s1.status === undefined && await none('s1_')(), 'a message set to send later sends nothing at the press');
say(await sendDue(db, Date.now()) === 0 && await none('s1_')(), 'nor before its time');
say(await sendDue(db, Date.now() + 2 * HOUR) === 1, 'at its time the sweep sends it');
const s1after = (await db.doc('memberMailQueue/s1').get()).data();
const s1ids = (await mailIds()).filter(i => i.startsWith('s1_')).join();
say(s1after.status === 'queued' && s1ids === 's1_ana,s1_ben' && s1after.counts.send === 2, 'to the players a message sent at the press reaches', s1ids);
say(await sendDue(db, Date.now() + 2 * HOUR) === 0 && (await mailIds()).filter(i => i.startsWith('s1_')).length === 2, 'a second sweep sends nothing twice');
await db.doc(`memberMailCaps/${day}`).set({ count: MAIL_LINE.broadcast });
await send('s2', { sendAt: Date.now() - 60_000 });
say(await sendDue(db, Date.now()) === 1, 'a message due on a full day is taken up');
const s2 = (await db.doc('memberMailQueue/s2').get()).data();
say(s2.status === 'queued' && /Nobody was emailed.*daily limit/.test(s2.reason) && s2.counts.hub === 4 && !!(await line('ana', 's2')) && await none('s2_')(), 'it lands on the Hub and emails nobody, with the reason on Sent: the count is the day it goes out on', s2.reason);
await db.doc(`memberMailCaps/${day}`).set({ count: 0 });
await send('s3', { sendAt: Date.now() + 60_000 });
await db.doc('memberMailQueue/s3').delete();
say(await sendDue(db, Date.now() + 2 * 60_000) === 0 && await none('s3_')(), 'a cancelled message (deleted before its time) is never sent');
await send('s4', { sendAt: Date.now() - 2 * 86_400_000 });
say(await sendDue(db, Date.now()) === 0 && await none('s4_')() && (await db.doc('memberMailQueue/s4').get()).data().status === undefined,
  'a message more than a day late (the sweep could not run) is not sent');

// ── Office threads ──
const msg = async (pid, id, data) => {
  await db.doc(`threads/${pid}/messages/${id}`).set({ at: Date.now(), email: true, ...data });
  await officeMessageSent.run(await db.doc(`threads/${pid}/messages/${id}`).get(), { params: { personnelId: pid, messageId: id } });
};
const fire = (pid, id) => db.doc(`threads/${pid}/messages/${id}`).get().then(d => officeMessageSent.run(d, { params: { personnelId: pid, messageId: id } }));
await msg('ana', 'm1', { from: 'member', text: 'Can I get the harp part?' });
let t = (await db.doc('threads/ana').get()).data();
say(t.lastFrom === 'member' && t.name === 'Ana Ruiz' && t.lastText.startsWith('Can I'), 'a player\'s message makes the thread summary (inbox row)');
say(!(await mailIds()).some(i => i.startsWith('nudge_')), 'a message to the office sends the player no nudge');
const alert = (await db.doc('mail/office_ana_m1').get()).data();
say(alert && alert.to.length === 1 && alert.to[0] !== 'ana@x.test' && /Ana Ruiz/.test(alert.message.text) && /director\/messages/.test(alert.message.text) && !/harp/i.test(alert.message.text + alert.message.html),
  'it emails the office once: who wrote and a link to Messages, never what they wrote');
t = (await db.doc('threads/ana').get()).data();
say(typeof (await db.doc('officeAlerts/ana').get()).data()?.at === 'number' && t.nudgedAt === undefined && t.staffNudgedAt === undefined,
  'the office throttle is one stamp per player, off the thread; the player\'s is untouched');
await msg('ana', 'm2', { from: 'staff', text: 'Yes, pay is $120.', byEmail: 'boss@x.test', byName: 'Camille' });
const nudge = (await db.doc('mail/nudge_ana_m2').get()).data();
say(nudge && nudge.to[0] === 'ana@x.test' && !/120|pay/.test(nudge.message.text), 'an office message to a signed-in player sends a nudge with NO message text');
t = (await db.doc('threads/ana').get()).data();
say(t.lastFrom === 'staff' && t.nudgedAt === undefined, 'and it is the thread\'s last message');
await msg('ana', 'm3', { from: 'staff', text: 'One more thing.', byEmail: 'boss@x.test', byName: 'Camille' });
say((await mailIds()).includes('nudge_ana_m3'), 'a second ticked message sends its own: a tick is never held back');
await msg('ana', 'm4', { from: 'member', text: 'Also the cello part?' });
say(!(await mailIds()).includes('office_ana_m4'), 'a second message from the player within two hours sends the office no second email');
const req = async (id, data) => {
  await db.doc(`memberRequests/${id}`).set({ at: Date.now(), email: true, ...data });
  await memberRequestFiled.run(await db.doc(`memberRequests/${id}`).get(), { params: { requestId: id } });
};
await req('r0', { personnelId: 'ana', kind: 'part', text: 'The harp part' });
say(!(await mailIds()).includes('office_request_r0'), 'a request right after a message from the same player shares the same two hours');
await Promise.all([msg('eli', 'm1', { from: 'member', text: 'One' }), msg('eli', 'm2', { from: 'member', text: 'Two' })]);
const eliMails = (await mailIds()).filter(i => i.startsWith('office_eli_'));
say(eliMails.length === 1, 'two messages at once from one player: one office email, the stamp claimed once', eliMails.join());
await req('r1', { personnelId: 'ben', kind: 'absence', text: 'I am sick tonight' });
const ra = (await db.doc('mail/office_request_r1').get()).data();
say(ra && /Ben Okoye/.test(ra.message.text) && /director\/requests/.test(ra.message.text) && !/sick/i.test(ra.message.text + ra.message.html),
  'a new request emails the office: who and a link to Requests, never what it says');
await req('r2', { personnelId: 'ben', kind: 'absence', text: 'Still sick' });
say(!(await mailIds()).includes('office_request_r2'), 'a second request from that player within two hours sends no second email');
// ── A sick notice emails the office with no tick, whatever went before it (#sick-notice) ──
{
  await db.doc('events/sickcall').set({ type: 'Rehearsal', title: 'Dress rehearsal', date: '2027-01-02' });
  const count = async () => Number((await db.doc(`memberMailCaps/${new Date().toISOString().slice(0, 10)}`).get()).get('count') ?? 0);
  const was = await count();
  await req('s1', { personnelId: 'ben', kind: 'sick', eventId: 'sickcall', label: 'FORGED LABEL', note: 'A fever of 102', email: false });
  const s1 = (await db.doc('mail/office_request_s1').get()).data();
  say(s1 && s1.to.length === 1 && s1.to[0] === ra.to[0] && /Ben Okoye sent a sick notice/.test(s1.message.text) && /For: Dress rehearsal, /.test(s1.message.text) && /director\/requests/.test(s1.message.text)
    && !/fever|102|FORGED/.test(JSON.stringify(s1.message)), 'a sick notice with no tick emails the office inside the two hours: who, which call and a link, nothing they wrote', s1?.message.text);
  await memberRequestFiled.run(await db.doc('memberRequests/s1').get(), { params: { requestId: 's1' } });
  say((await count()) === was + 1, 'the same notice run again sends nothing more');
  await req('s2', { personnelId: 'ben', kind: 'sick', eventId: 'gone', email: false });
  const s2 = (await db.doc('mail/office_request_s2').get()).data();
  say(s2 && !/For:/.test(s2.message.text), 'a second notice is its own email; a call that is not on the calendar is left out');
  await req('s3', { personnelId: 'ben', kind: 'other', note: 'I am sick', email: false });
  say(!(await mailIds()).includes('office_request_s3'), 'the word sick in another request emails nobody');
}
await msg('ben', 'm1', { from: 'staff', text: 'Hello Ben', byEmail: 'boss@x.test', byName: 'Camille' });
say(!(await mailIds()).includes('nudge_ben_m1') && (await db.doc('threads/ben').get()).exists, 'a player who cannot sign in yet gets the message in the thread and no nudge');
await db.doc('directors/dee@x.test').set({ roles: ['member'], personnelId: 'dee' });
await msg('dee', 'm0', { from: 'staff', text: 'Hi Dee', byEmail: 'boss@x.test', byName: 'Camille' });
say(!(await mailIds()).includes('nudge_dee_m0'), 'a player invited but with no password set gets no nudge either');
await db.doc('personnel/gus').set({ name: 'Dr. Gus Hale', section: 'Viola', status: 'Contracted' });
await db.doc('personnelContacts/gus').set({ email: 'gus@x.test' });
await db.doc('directors/gus@x.test').set({ roles: ['member'], personnelId: 'gus', passwordSet: true });
await msg('gus', 'm1', { from: 'staff', text: 'Your contract for Gala is ready.', byEmail: 'boss@x.test', byName: 'Camille', contractId: 'k5' });
say(!(await mailIds()).includes('nudge_gus_m1') && (await db.doc('threads/gus').get()).data().nudgedAt === undefined, "Mark sent's line sends no nudge: the contract's own email tells the player");
await msg('gus', 'm2', { from: 'staff', text: 'Hello', byEmail: 'boss@x.test', byName: 'Camille' });
const gn = (await db.doc('mail/nudge_gus_m2').get()).data();
say(gn && gn.message.text.startsWith('Hi Gus,') && /does not reach the conversation/.test(gn.message.text), 'an ordinary message nudges, greets past the title, and says a reply to it reaches nobody', gn?.message.text.slice(0, 40));

// ── Nobody is emailed without a tick (#email-opt-in) ──
{
  const before = (await mailIds()).join(), used = async () => (await db.doc(`memberMailCaps/${day}`).get()).get('count');
  const count = await used();
  const u1 = await send('u1', { email: false });
  say(u1.status === 'queued' && u1.counts.hub === 5 && u1.counts.send === 0 && (await toRows('u1')).ana.state === 'hub' && !!(await line('gus', 'u1')), 'an unticked message to everyone lands on every player\'s page', JSON.stringify(u1.counts));
  for (const [id, o] of [['u2', {}], ['ann_x_1', { sendAt: 1 }]]) {
    await db.doc(`memberMailQueue/${id}`).set({ byEmail: 'boss@x.test', subject: 'S', body: 'B', audience: 'all', queuedAt: 1 });
    if (o.sendAt) { await db.doc(`memberMailQueue/${id}`).update({ sendAt: Date.now() - 1000 }); await sendDue(db, Date.now()); }
    else await memberMailSend.run(await db.doc(`memberMailQueue/${id}`).get(), { params: { queueId: id } });
    const d = (await db.doc(`memberMailQueue/${id}`).get()).data();
    say(d.status === 'refused' && /old copy of the Hub/.test(d.reason) && !(await line('ana', id)), `an old app copy's request (${id}) is refused, in words that say to refresh`);
  }
  await db.doc('memberMailQueue/u3').set({ byEmail: 'boss@x.test', subject: 'S', body: 'B', audience: 'all', queuedAt: 1, sendAt: Date.now() - 1000 });
  await sendDue(db, Date.now());
  say((await db.doc('memberMailQueue/u3').get()).data().status === 'queued' && !!(await line('ana', 'u3')), 'a message scheduled before the box existed goes on the Hub at its time');
  const u4 = await send('u4', { email: false, postId: 'post1' });
  say(u4.status === 'refused' && !(await line('ana', 'u4')), "an announcement's email with no tick is refused, and is no message", u4.reason);
  for (const v of [undefined, false, 'true', 1]) {
    await db.doc('threads/gus/messages/n1').delete(); await db.doc('threads/gus/messages/n2').delete(); await db.doc('memberRequests/n3').delete();
    const o = v === undefined ? {} : { email: v };
    await db.doc('threads/gus/messages/n1').set({ from: 'staff', text: 'x', at: Date.now(), byEmail: 'boss@x.test', byName: 'C', ...o }); await fire('gus', 'n1');
    await db.doc('threads/gus/messages/n2').set({ from: 'member', text: 'x', at: Date.now(), ...o }); await fire('gus', 'n2');
    await db.doc('memberRequests/n3').set({ personnelId: 'gus', kind: 'part', ...o }); await memberRequestFiled.run(await db.doc('memberRequests/n3').get(), { params: { requestId: 'n3' } });
  }
  say((await mailIds()).join() === before && (await used()) === count, 'none of these, nor a message or a request with email missing, false, "true" or 1, wrote one email or took a place on the count');

  // A message to many never hides the player's unread message from the office.
  const g = async () => (await db.doc('threads/gus').get()).data();
  await fire('gus', 'n2'); await fire('gus', 'u1');
  const g1 = await g();
  say(g1.lastFrom === 'member' && g1.broadcastAt >= g1.lastAt, 'a message to many leaves the player\'s own message as the thread\'s last');
  await fire('fay', 'u1');
  const f1 = (await db.doc('threads/fay').get()).data();
  say(f1.lastAt === f1.broadcastAt && f1.lastFrom === 'staff' && f1.name === 'Fay Ruiz', 'a thread with nothing else in it says so (lastAt is broadcastAt)');

  // An announcement's ticked email: the post's words by mail, and no thread line.
  const a1 = await send('ann1', { postId: 'post1' });
  const am = (await db.doc('mail/ann1_ana').get()).data();
  say(a1.status === 'queued' && a1.counts.hub === undefined && am.message.subject === 'Dress, Ana' && am.message.text.startsWith('Hello Ana.') && am.message.text.includes('\nFrom Camille Boss\n') && am.replyTo === 'boss@x.test' && !(await line('ana', 'ann1')),
    "an announcement's ticked email carries the post and its sender, and is no message on the Hub");
  await db.doc(`memberMailCaps/${day}`).set({ count: DAILY_CAP });
  const a2 = await send('ann2', { postId: 'post2' });
  say(a2.status === 'refused' && /daily limit/.test(a2.reason) && !(await mailIds()).some(i => i.startsWith('ann2_')), 'and over the daily cap it is refused whole', a2.reason);
  await db.doc(`memberMailCaps/${day}`).set({ count: 0 });
}

// ── The contract email (#contract-mail) ──
const contractWrite = async (id, patch, { create = false } = {}) => {
  const before = await db.doc(`contracts/${id}`).get();
  if (create) await db.doc(`contracts/${id}`).set(patch); else await db.doc(`contracts/${id}`).update(patch);
  const after = await db.doc(`contracts/${id}`).get();
  await memberContractMail.run({ before, after }, { params: { contractId: id } });
  return `contract_${id}_${after.updateTime.toMillis()}`;
};
const cmIds = async () => (await mailIds()).filter(i => i.startsWith('contract_'));
await db.doc('contracts/k5').set({ personnelId: 'gus', status: 'Draft', eventIds: ['gala'], baseRateCents: 45000, termsText: 'Fee 450 dollars' });
const c1 = await contractWrite('k5', { status: 'Sent' });
const cm = (await db.doc(`mail/${c1}`).get()).data();
say(cm && cm.to[0] === 'gus@x.test' && /^Your contract for Gala, .+ is ready$/.test(cm.message.subject) && cm.message.text.startsWith('Hi Gus,'),
  'Mark sent emails the player that the contract is ready, naming the concert', cm?.message.subject);
say(cm && !/450|\$|Fee/.test(JSON.stringify(cm.message)) && cm.expireAt?.toDate?.() > new Date(), 'with no terms and no amounts, and a time-to-live');
await memberContractMail.run({ before: await db.doc('contracts/k5').get(), after: await db.doc('contracts/k5').get() }, { params: { contractId: 'k5' } });
say((await cmIds()).length === 1, 'a write that changes nothing the player sees sends nothing');
await contractWrite('k5', { baseRateCents: 50000 });
say((await cmIds()).length === 1, 'a second change within two hours sends no second email');
await db.doc('contractMail/k5').delete();
const c2 = await contractWrite('k5', { termsText: 'New terms' });
const cu = (await db.doc(`mail/${c2}`).get()).data();
say(cu && / was updated$/.test(cu.message.subject) && (await cmIds()).length === 2, 'a later change says the contract was updated', cu?.message.subject);
await db.doc('contractMail/k5').delete();
await contractWrite('k5', { notes: 'staff only', updatedAt: 5 });
say((await cmIds()).length === 2, 'a staff note is no change the player sees');
await contractWrite('k5', { status: 'Signed' });
say((await cmIds()).length === 2, 'signing is no notice');
await contractWrite('k6', { personnelId: 'ben', status: 'Sent', eventIds: ['gala'] }, { create: true });
await contractWrite('k7', { personnelId: 'dee', status: 'Sent', eventIds: ['gala'] }, { create: true });
await db.doc('directors/eli@x.test').set({ roles: ['member'], personnelId: 'eli', passwordSet: true });
await contractWrite('k8', { personnelId: 'eli', status: 'Sent', eventIds: ['gala'] }, { create: true });
say((await cmIds()).length === 2, 'no email to a player who has no sign-in, has not set a password, or is inactive');
await db.doc(`memberMailCaps/${day}`).set({ count: MAIL_LINE.broadcast });
await contractWrite('k9', { personnelId: 'gus', status: 'Sent', season: '2026-27' }, { create: true });
say((await cmIds()).length === 2 && (await db.doc(`memberMailCaps/${day}`).get()).data().count === MAIL_LINE.broadcast, "it stops at the broadcasts' line on the day's count");
await db.doc(`memberMailCaps/${day}`).set({ count: 0 });
// Withdrawn: a person voids, in the Hub, a contract the player signed.
await db.doc('contractMail/k5').delete();
const c3 = await contractWrite('k5', { status: 'Void', updatedAt: 6 });
const cw = (await db.doc(`mail/${c3}`).get()).data();
say(cw && /^Your contract for Gala, .+ was withdrawn$/.test(cw.message.subject) && /was withdrawn\. Questions: the office\./.test(cw.message.text)
  && !/450|500|\$/.test(JSON.stringify(cw.message)) && (await cmIds()).length === 3,
  'voiding a contract the player signed emails them it was withdrawn, with no amounts', cw?.message.subject);
// A sheet pass, or the Hub's automatic doubling write, stamps mailQuietAt with its own updatedAt: nothing goes.
await db.doc('contracts/k10').set({ personnelId: 'gus', status: 'Draft', eventIds: ['gala'] });
await contractWrite('k10', { status: 'Sent', updatedAt: 7, mailQuietAt: 7 });
await contractWrite('k10', { baseRateCents: 1, updatedAt: 8, mailQuietAt: 8 });
await contractWrite('k10', { status: 'Void', updatedAt: 9, mailQuietAt: 9 });
say((await cmIds()).length === 3 && !(await db.doc('contractMail/k10').get()).exists, 'a sheet pass or an automatic write sends nothing: not ready, not updated, not withdrawn');
await contractWrite('k11', { personnelId: 'gus', status: 'Sent', eventIds: ['gala'], updatedAt: 9, mailQuietAt: 7 }, { create: true });
say((await cmIds()).length === 4, 'a person\'s write after a quiet one is heard: the old stamp does not match its time');
await db.doc('contracts/k12').set({ personnelId: 'gus', status: 'Draft' });
await contractWrite('k12', { status: 'Void', updatedAt: 10 });
say((await cmIds()).length === 4, 'voiding a draft nobody was sent is no notice');
await db.doc(`memberMailCaps/${day}`).set({ count: MAIL_LINE.broadcast });
const q9 = await send('q9', { audience: 'person', personnelId: 'ana' });
say(/Nobody was emailed/.test(q9.reason) && !(await mailIds()).includes('q9_ana'), 'once broadcasts have used their share of the day, a message emails nobody', q9.reason);
await msg('dee', 'm1', { from: 'member', text: 'Running late' });
say((await mailIds()).includes('office_dee_m1') && (await db.doc(`memberMailCaps/${day}`).get()).data().count === MAIL_LINE.broadcast + 1,
  'and an office alert still goes, from the slice kept for it');
await db.doc(`memberMailCaps/${day}`).set({ count: MAIL_LINE.office });
await req('r3', { personnelId: 'cam', kind: 'part', text: 'The viola part' });
say(!(await mailIds()).includes('office_request_r3') && (await db.doc(`memberMailCaps/${day}`).get()).data().count === MAIL_LINE.office,
  'past the office\'s line an alert is skipped: the rest of the day is kept for invitations');
await req('s4', { personnelId: 'cam', kind: 'sick', email: false });
say((await mailIds()).includes('office_request_s4'), 'a sick notice still goes past that line');
await db.doc('personnelContacts/cam').set({ email: 'cam@x.test' }); await db.doc('directors/cam@x.test').set({ roles: ['member'], personnelId: 'cam', passwordSet: true });
await db.doc(`memberMailCaps/${day}`).set({ count: DAILY_CAP });
await msg('cam', 'm1', { from: 'staff', text: 'Hi Cam', byEmail: 'boss@x.test', byName: 'Camille' });
say(!(await mailIds()).includes('nudge_cam_m1') && (await db.doc('threads/cam').get()).exists, 'at the daily cap a nudge is skipped, the message still lands');

// ── A new announcement alerts phones, once (#announce-push). Firebase Cloud
// Messaging is a fake that remembers what it was handed; nothing is sent ──
{
  const { alertDuePosts, closePost, postMade } = await import('../functions/src/announcementPush.ts');
  const now = Date.now(), min = 60_000, dayMs = 86_400_000;
  for (const id of ['ana', 'fay', 'ben', 'dee', 'eli']) await db.doc(`pushSubscriptions/s_${id}`).set({ token: `t_${id}`, personnelId: id, createdAt: 1, updatedAt: 1 });
  await db.doc('pushSubscriptions/s_ana2').set({ token: 't_ana2', personnelId: 'ana', createdAt: 1, updatedAt: 1 });
  let out = [];
  const fcm = {
    send: async ms => { out.push(...ms); return ms.map(m => (m.token === 't_fay' ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true })); },
    deleteSubscription: async id => { await db.doc(`pushSubscriptions/${id}`).delete(); },
  };
  const got = () => { const t = out.map(m => m.token.slice(2)).sort().join(); out = []; return t; };
  const ref = id => db.doc(`announcements/${id}`);
  const post = async (id, fields = {}, at = now) => { await ref(id).set({ title: `Post ${id}`, ensembleId: null, priority: 'info', pinned: false, createdAt: now, ...fields }); await postMade(db, id, at, fcm); };
  const sweep = async at => { await alertDuePosts(db, at, fcm); };
  const state = async id => (await db.doc(`pushSent/ann_${id}`).get()).get('state');

  await post('all', { body: 'Bring **both** mutes.' });
  const first = out[0];
  say(got() === 'ana,ana2,ben,dee,fay', 'a post for everyone reaches every device of every player but the archived one');
  say(JSON.stringify(first).includes('Bring both mutes.') && JSON.stringify(first).includes('/director#m-ann-all') && first.webpush.headers.TTL === '86400', 'it carries the plain words and the post\'s address, for a day at most');
  say(!(await db.doc('pushSubscriptions/s_fay').get()).exists, 'a phone that is gone is forgotten');
  await postMade(db, 'all', now, fcm); await sweep(now);
  say(got() === '' && await state('all') === 'sent', 'the same create again, and the sweep, send nothing more');
  await Promise.all([1, 2, 3].map(async () => { await ref('race').set({ title: 'R', ensembleId: null, createdAt: now }); await postMade(db, 'race', now, fcm); }));
  say(got() === 'ana,ana2,ben,dee', 'three deliveries of one create at the same moment send once');

  await post('vln', { sections: ['Violin I'] });
  say(got() === 'ana,ana2,dee', 'a section post reaches the section and its extra seat on the next concert, nobody else');
  await post('orch', { ensembleId: 'orch' });
  say(got() === 'ben,dee', 'an orchestra\'s post reaches the players whose page shows it');

  await post('later', { publishAt: now + 10 * min });
  await sweep(now + 9 * min);
  say(got() === '' && await state('later') === 'waiting', 'a post set for later waits');
  await ref('later').update({ title: 'Edited', sections: ['Cello'] });
  await sweep(now + 10 * min);
  const late = out[0];
  say(late && JSON.stringify(late).includes('Edited') && got() === 'ben', 'at its time it alerts, as it reads then, to who it is for then');
  await sweep(now + 11 * min);
  say(got() === '', 'once');
  for (const [id, change] of [['arch', { archivedAt: now }], ['exp', { expiresAt: now + 5 * min }]]) {
    await post(id, { publishAt: now + 10 * min }); await ref(id).update(change); await sweep(now + 10 * min);
    say(got() === '' && await state(id) === 'closed', `a waiting post that is ${id === 'arch' ? 'archived' : 'expired'} first alerts nobody`);
  }
  await post('del', { publishAt: now + 10 * min }); await ref('del').delete(); await closePost(db, 'del'); await sweep(now + 10 * min);
  say(got() === '' && await state('del') === 'gone', 'a waiting post deleted first alerts nobody');
  await post('undo', { publishAt: now + 10 * min }); await ref('undo').delete(); await sweep(now + min); await closePost(db, 'undo');
  await post('undo', { publishAt: now + 10 * min }); await sweep(now + 10 * min);
  say(got() === 'ana,ana2,ben,dee', 'one put back by Undo still alerts at its time, even when the sweep saw it missing before the delete was heard');
  await post('missed', { publishAt: now + 10 * min }); await sweep(now + 10 * min + dayMs);
  say(got() === '' && await state('missed') === 'closed', 'one the sweep missed for a day is not announced late');
  await post('twice', { publishAt: now + min }); await Promise.all([sweep(now + min), sweep(now + min), sweep(now + min)]);
  say(got() === 'ana,ana2,ben,dee', 'three sweeps at the same moment send once');
  await post('sooner', { publishAt: now + dayMs }); await ref('sooner').update({ publishAt: null }); await sweep(now + min);
  say(got() === 'ana,ana2,ben,dee', 'a waiting post changed to Post now alerts at the next sweep');

  await ref('old').set({ title: 'Old', ensembleId: null, createdAt: Date.UTC(2026, 10, 1) });
  await postMade(db, 'old', now, fcm);
  say(got() === '', 'a post from before alerts shipped never alerts, even made again');
  await ref('between').set({ title: 'Up before the deploy', ensembleId: null, createdAt: now }); // no trigger yet
  await ref('between').delete(); await closePost(db, 'between');
  await post('between'); await sweep(now);
  say(got() === '', 'nor one that was up at the deploy, deleted, and put back by Undo');

  const real = db.collection.bind(db);
  // Archived while the roster is being read, after the first look at the post.
  await ref('mid').set({ title: 'Mid', ensembleId: null, createdAt: now });
  db.collection = name => (name === 'personnel' ? { get: async () => { await ref('mid').update({ archivedAt: now }); return real(name).get(); } } : real(name));
  await postMade(db, 'mid', now, fcm); db.collection = real;
  say(got() === '' && await state('mid') === 'closed', 'a post archived in the middle of it alerts nobody');
  db.collection = name => { if (name === 'contracts') throw new Error('unavailable'); return real(name); };
  const err = console.error; console.error = () => {};
  await post('retry');
  console.error = err; db.collection = real;
  say(got() === '' && await state('retry') === 'waiting', 'a roster that cannot be read leaves the post waiting');
  await sweep(now + min);
  say(got() === 'ana,ana2,ben,dee' && await state('retry') === 'sent', 'and the next sweep sends it');
}

// ── The office's own devices (#office-push), the same fake ──
{
  const { alertOfficeDevices } = await import('../functions/src/officePush.ts');
  await db.doc('directors/own@x.test').set({ roles: ['owner'] });
  await db.doc('directors/pers@x.test').set({ roles: ['personnel'] });
  const device = (id, staffEmail) => db.doc(`pushSubscriptions/o_${id}`).set({ token: `t_${id}`, studentIds: [], ensembleIds: [], lang: 'en', scope: 'all', createdAt: 1, updatedAt: 1, staffEmail });
  await Promise.all([device('phone', 'boss@x.test'), device('ipad', 'boss@x.test'), device('mac', 'own@x.test'), device('pers', 'pers@x.test'), device('left', 'left@x.test'), device('player', 'ana@x.test')]);
  let out = [];
  const fcm = {
    send: async ms => { out.push(...ms); return ms.map(m => (m.token === 't_mac' ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true })); },
    deleteSubscription: async id => { await db.doc(`pushSubscriptions/${id}`).delete(); },
  };
  const got = () => { const t = out.map(m => m.token.slice(2)).sort().join(); out = []; return t; };
  await alertOfficeDevices(db, { key: 'msg_ana_z1', tag: 'office-thread-ana', kind: 'message', playerName: 'Ana Ruiz' }, fcm);
  const first = out[0];
  say(got() === 'ipad,mac,phone', 'a player\'s message alerts every device of every Owner and Admin, and nobody else: no player, no Personnel level, no removed admin');
  say(first.data.title === 'New message from Ana Ruiz' && first.data.url.endsWith('/director/messages') && first.webpush.headers.TTL === '86400', 'it says who wrote and opens Messages, for a day at most', JSON.stringify(first.data));
  say(!(await db.doc('pushSubscriptions/o_mac').get()).exists, 'a device that is gone is forgotten');
  await alertOfficeDevices(db, { key: 'msg_ana_z1', kind: 'message', playerName: 'Ana Ruiz' }, fcm);
  say(got() === '', 'the same message delivered twice alerts once');
  await alertOfficeDevices(db, { key: 'msg_ana_z2', kind: 'message', playerName: 'Ana Ruiz' }, fcm);
  say(got() === 'ipad,phone', 'her next message alerts again: no two-hour wait');
  await db.doc('directors/boss@x.test').delete();
  await alertOfficeDevices(db, { key: 'msg_ana_z3', kind: 'message', playerName: 'Ana Ruiz' }, fcm);
  say(got() === '', 'an admin who is removed hears nothing from then on');
}

console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
