#!/usr/bin/env node
/**
 * aiso-after-concert.mjs — save a copy, then clear the player data the Hub no
 * longer needs, after a concert (#aiso-retention, W4).
 *
 * Decided by Grant, 2026-12-06 (W4 session, "Yes, as listed"):
 *
 *   SAVE A COPY, one JSON file written to the project's OWN Storage bucket at
 *   `exports/after-concert-<through>-<stamp>.json`. No storage rule matches
 *   `exports/`, so the catch-all denies every client; it is opened from the
 *   Firebase console. Never a file in this repo or an Actions artifact (the
 *   repo and its logs are public). It holds: every contract, every payment,
 *   the roll for each service, and the roster (name, instrument, section,
 *   status, email, phone, W-9 status, union local). Pay records are kept four
 *   years for taxes, which is the copy's job, not the Hub's.
 *
 *   DELETE, for everything up to and including `--through`:
 *     - contracts whose concerts are all finished (dates <= through), and
 *       their payments
 *     - the roll (serviceAttendance) and concertPersonnel of finished concerts
 *     - office messages, player requests, broadcast records (+ per-player
 *       rows) and finished mail records dated on or before `through`; a thread
 *       summary goes once no message is left under it
 *     - every player's home address, emergency contact, pay method and handle
 *     - players marked Inactive: roster row, contacts, Hub sign-in entry, the
 *       sign-in account, and their invitation records
 *
 *   KEEP: Contracted and Sub list players (name, instrument, section, email,
 *   phone, W-9 status) and their sign-ins; music, parts, events, section chat
 *   links.
 *
 * SAFETY
 *   - Preview by default: counts only. Writes only with --apply.
 *   - Refuses every project but `aisymphony-hub`, before anything is read.
 *   - Prints COUNTS only: no names, emails, pay, and no doc ids (personnel ids
 *     can be name slugs).
 *   - With --apply the copy is written and read back BEFORE the first delete.
 *     Every delete carries the update time the read saw, so a doc somebody
 *     changes meanwhile fails its batch instead of being deleted.
 *   - An Inactive player who still holds a contract that is kept (a concert
 *     still to come) is left alone and counted.
 *
 * Run (the workflow "AISO after-concert cleanup" does this):
 *   FIREBASE_SERVICE_ACCOUNT_JSON=... node scripts/aiso-after-concert.mjs --through 2027-01-03 [--apply]
 *   node scripts/aiso-after-concert.mjs --selfcheck
 */

import assert from 'node:assert/strict';
import { fail, projectMismatch, isDate } from './lib/hubTool.mjs';

const PROJECT_ID = 'aisymphony-hub';
const ROSTER_KEEP = ['name', 'instrument', 'section', 'status'];
const CONTACT_COPY = ['email', 'phone', 'w9Status', 'unionLocal'];
const CONTACT_STRIP = ['address', 'emergencyName', 'emergencyPhone', 'payMethod', 'payHandle'];

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const ms = t => (t == null ? null : typeof t === 'number' ? t : typeof t.toMillis === 'function' ? t.toMillis() : null);

/**
 * Pure: what to copy and what to delete. `d` holds arrays of `{ id, ...data }`
 * per collection (messages carry `pid`, mail-queue rows carry `qid`).
 * `cutMs` is the end of the `through` day.
 */
export function planCleanup(d, through, cutMs) {
  const eventDate = new Map(d.events.map(e => [e.id, e.date]));
  const finished = id => { const dt = eventDate.get(id); return typeof dt === 'string' && dt <= through; };
  const contractDone = c => (c.eventIds?.length
    ? c.eventIds.every(finished)
    : typeof c.endDate === 'string' && c.endDate <= through);
  const before = t => { const m = ms(t); return m != null && m <= cutMs; };

  const contracts = d.contracts.filter(contractDone);
  const goneContract = new Set(contracts.map(c => c.id));
  const keptHolders = new Set(d.contracts.filter(c => !goneContract.has(c.id)).map(c => c.personnelId));
  const inactive = d.personnel.filter(p => p.status === 'Inactive');
  const removePeople = inactive.filter(p => !keptHolders.has(p.id));
  const gone = new Set(removePeople.map(p => p.id));
  const memberEntries = d.directors.filter(e => Array.isArray(e.roles) && e.roles.length === 1
    && e.roles[0] === 'member' && gone.has(e.personnelId));
  const goneEmails = new Set(memberEntries.map(e => e.id));

  const messages = d.messages.filter(m => before(m.at));
  const leftIn = new Set(d.messages.filter(m => !before(m.at)).map(m => m.pid));
  const queue = d.memberMailQueue.filter(q => before(q.queuedAt));
  const goneQueue = new Set(queue.map(q => q.id));

  return {
    copy: {
      through,
      contracts: d.contracts,
      payments: d.payments,
      roll: d.serviceAttendance,
      roster: d.personnel.map(p => ({
        id: p.id, ...pick(p, ROSTER_KEEP),
        ...pick(d.personnelContacts.find(c => c.id === p.id) ?? {}, CONTACT_COPY),
      })),
    },
    del: {
      contracts,
      payments: d.payments.filter(p => goneContract.has(p.contractId)),
      serviceAttendance: d.serviceAttendance.filter(a => finished(a.eventId)),
      concertPersonnel: d.concertPersonnel.filter(c => finished(c.id)),
      messages,
      threads: d.threads.filter(t => !leftIn.has(t.id) && (messages.some(m => m.pid === t.id) || before(t.lastAt))),
      memberRequests: d.memberRequests.filter(r => before(r.submittedAt)),
      memberMailQueue: queue,
      mailQueueRows: d.mailQueueRows.filter(r => goneQueue.has(r.qid)),
      mail: d.mail.filter(m => ['SUCCESS', 'ERROR'].includes(m.delivery?.state) && before(m.delivery?.endTime)),
      personnel: removePeople,
      personnelContacts: d.personnelContacts.filter(c => gone.has(c.id)),
      directors: memberEntries,
      passwordSetup: d.passwordSetup.filter(s => goneEmails.has(s.email)),
    },
    // Contacts that stay, with the private fields to clear.
    strip: d.personnelContacts.filter(c => !gone.has(c.id) && CONTACT_STRIP.some(k => k in c)),
    accounts: memberEntries.map(e => e.boundUid).filter(u => typeof u === 'string' && u),
    heldBack: inactive.length - removePeople.length,
  };
}

function selfcheck() {
  const T = '2027-01-03';
  const cut = Date.parse(`${T}T23:59:59.999-05:00`);
  const d = {
    events: [{ id: 'ny', date: '2027-01-03' }, { id: 'spring', date: '2027-04-10' }],
    contracts: [
      { id: 'c1', personnelId: 'p1', eventIds: ['ny'] },
      { id: 'c2', personnelId: 'p2', eventIds: ['ny', 'spring'] },
      { id: 'c3', personnelId: 'p3', eventIds: ['ny'] },
      { id: 'c4', personnelId: 'p4', eventIds: ['gone-event'] },
      { id: 'c5', personnelId: 'p1', endDate: '2026-12-31' },
    ],
    payments: [{ id: 'pay1', contractId: 'c1' }, { id: 'pay2', contractId: 'c2' }],
    serviceAttendance: [{ id: 'ny__p1', eventId: 'ny' }, { id: 'spring__p1', eventId: 'spring' }],
    concertPersonnel: [{ id: 'ny' }, { id: 'spring' }],
    personnel: [
      { id: 'p1', name: 'A', status: 'Contracted', notes: 'staff only' },
      { id: 'p2', name: 'B', status: 'Inactive' },
      { id: 'p3', name: 'C', status: 'Inactive' },
      { id: 'p4', name: 'D', status: 'SubList' },
    ],
    personnelContacts: [
      { id: 'p1', email: 'a@x', address: '1 St', payHandle: '@a', w9Status: 'on-file' },
      { id: 'p3', email: 'c@x' },
      { id: 'p4', email: 'd@x' },
    ],
    directors: [
      { id: 'c@x', roles: ['member'], personnelId: 'p3', boundUid: 'u3' },
      { id: 'b@x', roles: ['member'], personnelId: 'p2', boundUid: 'u2' },
      { id: 'boss@x', roles: ['owner'] },
    ],
    passwordSetup: [{ id: 's1', email: 'c@x' }, { id: 's2', email: 'a@x' }],
    threads: [{ id: 'p1' }, { id: 'p4' }],
    messages: [{ id: 'm1', pid: 'p1', at: cut - 1 }, { id: 'm2', pid: 'p4', at: cut - 5 }, { id: 'm3', pid: 'p4', at: cut + 1 }],
    memberRequests: [{ id: 'r1', submittedAt: cut }, { id: 'r2', submittedAt: cut + 1 }],
    memberMailQueue: [{ id: 'q1', queuedAt: cut - 9 }, { id: 'q2', queuedAt: cut + 9 }],
    mailQueueRows: [{ id: 'p1', qid: 'q1' }, { id: 'p1', qid: 'q2' }],
    mail: [{ id: 'x1', delivery: { state: 'SUCCESS', endTime: cut - 1 } },
      { id: 'x2', delivery: { state: 'PENDING', endTime: cut - 1 } }, { id: 'x3' }],
  };
  const p = planCleanup(d, T, cut);
  const ids = a => a.map(x => x.id).sort().join(',');
  // A contract goes only when EVERY concert on it is finished; an unknown event is not finished.
  assert.equal(ids(p.del.contracts), 'c1,c3,c5');
  assert.equal(ids(p.del.payments), 'pay1');
  assert.equal(ids(p.del.serviceAttendance), 'ny__p1');
  assert.equal(ids(p.del.concertPersonnel), 'ny');
  // An Inactive player holding a kept contract (p2 on spring) is held back, whole.
  assert.equal(ids(p.del.personnel), 'p3');
  assert.equal(p.heldBack, 1);
  assert.equal(ids(p.del.personnelContacts), 'p3');
  assert.equal(ids(p.del.directors), 'c@x');
  assert.deepEqual(p.accounts, ['u3']);
  assert.equal(ids(p.del.passwordSetup), 's1');
  // Kept contacts lose only the private fields; ones with none are untouched.
  assert.equal(ids(p.strip), 'p1');
  // A thread with a newer message stays; its old messages go.
  assert.equal(ids(p.del.messages), 'm1,m2');
  assert.equal(ids(p.del.threads), 'p1');
  assert.equal(ids(p.del.memberRequests), 'r1');
  assert.equal(ids(p.del.memberMailQueue), 'q1');
  assert.equal(p.del.mailQueueRows.length, 1);
  assert.equal(p.del.mailQueueRows[0].qid, 'q1');
  // Only finished mail goes; pending or never-tried is left for the extension.
  assert.equal(ids(p.del.mail), 'x1');
  // The copy has every contract and payment, and NO address, pay handle or staff note.
  assert.equal(p.copy.contracts.length, 5);
  assert.equal(p.copy.payments.length, 2);
  const r1 = p.copy.roster.find(r => r.id === 'p1');
  assert.deepEqual(r1, { id: 'p1', name: 'A', status: 'Contracted', email: 'a@x', w9Status: 'on-file' });
  console.log('aiso-after-concert self-check OK');
}

async function main() {
  if (process.argv.includes('--selfcheck')) return selfcheck();
  const apply = process.argv.includes('--apply');
  const through = process.argv[process.argv.indexOf('--through') + 1];
  if (!process.argv.includes('--through') || !isDate(through)) fail('Give the last concert date: --through YYYY-MM-DD. Nothing was read.');

  let sa;
  try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
  catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not set, or is not valid JSON. Nothing was read.'); }
  const wrong = projectMismatch(sa, PROJECT_ID);
  if (wrong) fail(wrong);

  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET || `${PROJECT_ID}.firebasestorage.app`;
  initializeApp({ credential: cert(sa), storageBucket: bucketName });
  const db = getFirestore();

  // End of the `through` day in the orchestra's time zone (Georgia).
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${through}T12:00:00Z`)).find(x => x.type === 'timeZoneName').value.replace('GMT', '') || '+00:00';
  const cutMs = Date.parse(`${through}T23:59:59.999${offset}`);

  const read = async c => (await db.collection(c).get()).docs.map(s => ({ id: s.id, ...s.data(), _ref: s.ref, _t: s.updateTime }));
  const group = async (c, parentKey) => (await db.collectionGroup(c).get()).docs
    .map(s => ({ id: s.id, [parentKey]: s.ref.parent.parent?.id, ...s.data(), _ref: s.ref, _t: s.updateTime, _top: s.ref.parent.parent?.parent?.id }));
  const names = ['events', 'contracts', 'payments', 'serviceAttendance', 'concertPersonnel', 'personnel',
    'personnelContacts', 'directors', 'passwordSetup', 'threads', 'memberRequests', 'memberMailQueue', 'mail'];
  const d = Object.fromEntries(await Promise.all(names.map(async c => [c, await read(c)])));
  d.messages = (await group('messages', 'pid')).filter(m => m._top === 'threads');
  d.mailQueueRows = (await group('to', 'qid')).filter(r => r._top === 'memberMailQueue');

  const plan = planCleanup(d, through, cutMs);
  console.log(`AISO after-concert cleanup, through ${through} (${apply ? 'APPLY' : 'preview, nothing written'})`);
  console.log(`Copy: ${plan.copy.contracts.length} contracts, ${plan.copy.payments.length} payments, ${plan.copy.roll.length} roll marks, ${plan.copy.roster.length} roster rows`);
  for (const [k, rows] of Object.entries(plan.del)) console.log(`Delete ${k}: ${rows.length}`);
  console.log(`Delete sign-in accounts: ${plan.accounts.length}`);
  console.log(`Clear address/emergency/pay fields on kept contacts: ${plan.strip.length}`);
  if (plan.heldBack) console.log(`Inactive players left alone (still on a concert to come): ${plan.heldBack}`);
  if (!apply) { console.log('Preview only. Tick "apply" to save the copy and delete.'); return; }

  // 1. The copy, read back before anything is deleted.
  const clean = o => JSON.parse(JSON.stringify(o, (k, v) => (k.startsWith('_') ? undefined : v)));
  const body = JSON.stringify({ project: PROJECT_ID, madeAt: new Date().toISOString(), ...clean(plan.copy) }, null, 1);
  const { getStorage } = await import('firebase-admin/storage');
  const file = getStorage().bucket().file(`exports/after-concert-${through}-${Date.now()}.json`);
  await file.save(body, { contentType: 'application/json', resumable: false });
  const [meta] = await file.getMetadata();
  if (Number(meta.size) !== Buffer.byteLength(body)) fail('The copy did not save completely. Nothing was deleted.');
  console.log(`Copy saved: ${file.name} (${meta.size} bytes) in the project's Storage.`);

  // 2. Deletes, children before parents, each with its read's update time.
  let done = 0;
  const batchDelete = async rows => {
    for (let i = 0; i < rows.length; i += 400) {
      const b = db.batch();
      for (const r of rows.slice(i, i + 400)) b.delete(r._ref, { lastUpdateTime: r._t });
      await b.commit();
      done += Math.min(400, rows.length - i);
    }
  };
  try {
    const order = ['payments', 'contracts', 'serviceAttendance', 'concertPersonnel', 'messages', 'threads',
      'memberRequests', 'mailQueueRows', 'memberMailQueue', 'mail', 'passwordSetup', 'directors',
      'personnelContacts', 'personnel'];
    for (const k of order) await batchDelete(plan.del[k]);
    for (let i = 0; i < plan.strip.length; i += 400) {
      const b = db.batch();
      for (const c of plan.strip.slice(i, i + 400)) {
        b.update(c._ref, Object.fromEntries(CONTACT_STRIP.filter(k => k in c).map(k => [k, FieldValue.delete()])),
          { lastUpdateTime: c._t });
      }
      await b.commit();
    }
    if (plan.accounts.length) {
      const { getAuth } = await import('firebase-admin/auth');
      const r = await getAuth().deleteUsers(plan.accounts);
      console.log(`Sign-in accounts deleted: ${r.successCount}, failed: ${r.failureCount}`);
    }
  } catch (e) {
    fail(`Stopped after ${done} deletes: ${e.code ?? e.message}. The copy is saved; run again to finish.`);
  }
  console.log(`Done: ${done} docs deleted, ${plan.strip.length} contacts cleared.`);
}

await main();
