#!/usr/bin/env node
/**
 * aiso-after-concert.mjs — save a copy, then clear the player data the Hub no
 * longer needs, after a concert (#aiso-retention, W4).
 *
 * Decided by Grant, 2026-12-06 (W4 session, "Yes, as listed"), and changed
 * 2026-12-11 for the 1099s ("Yes, keep them"):
 *
 *   SAVE A COPY, one JSON file written to the project's OWN Storage bucket at
 *   `exports/after-concert-<through>-<stamp>.json`. No storage rule matches
 *   `exports/`, so the catch-all denies every client; it is opened from the
 *   Firebase console. Never a file in this repo or an Actions artifact (the
 *   repo and its logs are public). It holds: every contract, every payment,
 *   the record of every payment write (paymentLog: who, when, before and
 *   after), the roll for each service, and the roster (name, instrument,
 *   section, status, email, phone, W-9 status, union local). Pay records are
 *   kept four years for taxes, which is the copy's job, not the Hub's.
 *
 *   KEEP UNTIL THE YEAR'S 1099s ARE FILED. AISO pays players as contractors
 *   and sends 1099-NEC forms by Jan 31 for the year before, which needs each
 *   payee's mailing address and their calendar-year total. So a contract or
 *   payment stays while any payment on it falls in a calendar year whose
 *   1099s are not filed, and so does a contract not paid yet (its payment will
 *   fall in a year not filed). "Filed" is never guessed from the date: it is
 *   `--1099s-filed YYYY`, given on a run after filing, and it means that year
 *   and every year before it. Anyone the Hub still holds a contract or a
 *   payment for keeps their roster row, email and mailing address.
 *
 *   DELETE, for everything up to and including `--through`:
 *     - contracts that are settled (below), their payments, and the records
 *       of those payments' writes (paymentLog, matched by contract)
 *     - the roll (serviceAttendance) of finished services
 *     - a finished concert's concertPersonnel once the concert is closed
 *     - office messages, player requests, broadcast records (+ per-player
 *       rows), Contact form messages and finished mail records dated on or
 *       before `through`; a thread summary goes once no message is left under
 *       it. A request still waiting for an answer, or about a service still
 *       to come, stays. An answered app-issue report's screenshot
 *       (memberRequestShots/<id>/ in Storage) goes with it, first.
 *     - every kept player's emergency contact and other imported details
 *       (`extra`), and the mailing address of anyone the Hub holds no
 *       contract or payment for
 *     - every kept player's pay method and handle, unless money is still owed
 *       to them: a contract of theirs that is not Void and not paid in full
 *       (the same paid-in-full test as below)
 *     - players marked Inactive: their Hub sign-in entry, the sign-in
 *       account, invitation records and phone alert records
 *       (pushSubscriptions, read by personnelId); and their roster row and
 *       contacts too, unless a kept contract or payment needs them for a 1099
 *     - a player's own marks on their parts and their settings for those
 *       parts (markings/<player>/...), only once the player has no roster
 *       row (removed by a run, or deleted in the app) AND the last of them
 *       was written more than KEEP_MARKS_DAYS ago: a player who comes back
 *       within that time can have them again (#reader-retention). Every
 *       other player's marks, and staff marks, are KEPT: no concert ending
 *       deletes a mark (#reader-markings, docs/reader-markings.md). The
 *       pictures on those marks (members/markImages/<player>/ in Storage:
 *       page snippets and inserted pictures, #reader-pictures) go with them,
 *       first; and any picture's download link, whoever's, is taken off
 *     - a player's own library (library/<player>/...: their pieces, recordings,
 *       setlists and offers waiting, and the files of each in Storage), by the same
 *       rule as their marks: only once they have no roster row AND their
 *       library last changed more than KEEP_MARKS_DAYS ago. Staff libraries
 *       are never touched (#reader-library, docs/reader-library.md)
 *     - the record of which parts a player's device fetched
 *       (partFetches/<player>), with the roster row
 *     - the sign-in history (loginEvents, activityLog) of every player whose
 *       sign-in is gone: a player record (role member) whose email is on no
 *       player entry the run keeps
 *     - from the Owner's history (#history): what those same players did,
 *       every change to the roster entry and contact details of a player this
 *       run removes, and anything over KEEP_DAYS (400) old. The rest stays
 *       until then. Each batch here carries a note, so the history says "The
 *       after-concert cleanup" in one row, and not once for every record
 *     - one-at-a-time sign-in claims (signInLocks) older than a day: a
 *       request lets go of its own claim, so only a stopped one leaves one
 *     - leads of synced page turns (turns/<part>/leads/<leader> and
 *       library/<owner>/turns/<file>) not written for a day: a device
 *       deletes its own at Stop or when the part closes, so only one that
 *       closed without a word leaves one (#reader-longtail)
 *
 *   A removed player's sign-in ACCOUNT is deleted before their invitation
 *   links, sign-in history, phone alert records and sign-in entry: if
 *   deleting an account fails, all of those stay, and the next run finds the
 *   entry and tries again. An account already gone counts as deleted.
 *
 *   SETTLED: done, every payment on it in a filed year, and either Void or
 *   paid in full (payments reach the contract's total, the same test the
 *   sheet's Paid column and the Personnel card use; part paid is not
 *   settled). Done: every service it names is finished; a season
 *   contract (names none) is done only on a real end date on or before
 *   `through`, so one with no end date is never deleted, nor its payments.
 *
 *   A CONCERT'S SHEET TAB IS NEVER EMPTIED. The personnel manager's Google
 *   Sheet syncs both ways with a linked concert tab (functions/src/
 *   sheetPush.ts): deleting what the tab shows would take its rows off. So a
 *   finished concert stays OPEN, its tab linked and its concertPersonnel and
 *   every contract that calls it kept, until every one of those contracts is
 *   settled. Then it CLOSES: its `sheetLinks` entry is deleted before anything
 *   else, the run waits for a sync pass still running on that tab to finish,
 *   and only then deletes. No pass writes to that tab again; its rows stay
 *   as they were.
 *
 *   KEEP: Contracted and Sub list players (name, instrument, section, email,
 *   phone, W-9 status) and their sign-ins; music, parts, events, section chat
 *   links.
 *
 * SAFETY
 *   - Preview by default: counts only. Writes only with --apply.
 *   - Refuses every project but `aisymphony-hub`, before anything is read.
 *   - Refuses a `--through` after today (Georgia time), or more than
 *     THROUGH_SLACK_DAYS after the last concert on or before it, so a typed
 *     year cannot reach the season. Refuses `--1099s-filed` for this year or
 *     later: a year's 1099s are filed after it ends.
 *   - Prints COUNTS only: no names, emails, pay, and no doc ids (personnel ids
 *     can be name slugs).
 *   - With --apply the copy is written and read back BEFORE the first delete.
 *     Every delete carries the update time the read saw, so a doc somebody
 *     changes meanwhile fails its batch instead of being deleted.
 *   - An Inactive player who still holds a contract for a concert to come is
 *     left alone, sign-in included, and counted.
 *
 * Run (the workflow "AISO after-concert cleanup" does this):
 *   FIREBASE_SERVICE_ACCOUNT_JSON=... node scripts/aiso-after-concert.mjs --through 2027-01-03 [--1099s-filed 2026] [--apply]
 *   node scripts/aiso-after-concert.mjs --selfcheck
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { fail, projectMismatch, isDate } from './lib/hubTool.mjs';
import { contractCovers } from '../src/director/personnel/personnelOrder.ts';
import { claimIsLive } from '../functions/src/entryLock.ts';
import { contractTotalCents } from '../src/director/personnel/contractMoney.ts';
import { HISTORY, KEEP_DAYS, WHO, tagged } from '../src/shared/history.ts';

const PROJECT_ID = 'aisymphony-hub';
const TZ = 'America/New_York';
const ROSTER_KEEP = ['name', 'instrument', 'section', 'status'];
const CONTACT_COPY = ['email', 'phone', 'w9Status', 'unionLocal'];
// `extra`: the columns a roster import did not recognize, kept as notes. They
// can hold anything (an emergency contact, a home address), so they go too.
const CONTACT_STRIP = ['address', 'emergencyName', 'emergencyPhone', 'payMethod', 'payHandle', 'extra'];
/** How long after the last concert `--through` may fall. */
export const THROUGH_SLACK_DAYS = 7;
/** A sign-in claim older than this is left over from a stopped request. */
const LOCK_LEFTOVER_MS = 24 * 60 * 60 * 1000;
/** A player with no roster row keeps their marks this long after the last one
 *  was written (#reader-retention): a season and a month, so the sub who
 *  plays one concert a year still finds last year's bowings. */
export const KEEP_MARKS_DAYS = 400;

/** The preview's words for each kind of record it deletes, in plain words. */
export const DELETE_LABELS = {
  paymentLog: 'Payment change records (who changed a payment, and when)',
  payments: 'Payments',
  contracts: 'Contracts',
  serviceAttendance: 'Roll marks of finished rehearsals and concerts',
  concertPersonnel: 'Sections, principals and part changes of closed concerts',
  messages: 'Office messages',
  threads: 'Office conversations with no message left',
  memberRequests: 'Player requests already answered',
  mailQueueRows: 'Per-player rows of broadcasts',
  memberMailQueue: 'Broadcasts sent to players',
  mail: 'Emails already sent or failed',
  parentMessages: 'Messages from the website Contact form',
  passwordSetup: 'Invitation and password links of removed players',
  calendarLinks: 'Private calendar links of people with no sign-in left',
  loginEvents: 'Sign-in history of removed players',
  activityLog: 'Activity history of removed players',
  history: 'History rows over 400 days old, or about removed players',
  pushSubscriptions: 'Phone alert records of Inactive players',
  directors: 'Sign-ins of Inactive players',
  readerSetup: 'Reader pens and settings of sign-ins that are gone',
  markings: 'Marks on parts, and settings for them, of players off the roster who last wrote one over 400 days ago',
  library: 'Library pieces, recordings, setlists and offers of players off the roster whose library last changed over 400 days ago',
  partFetches: 'Records of parts fetched, of players no longer on the roster',
  personnelContacts: 'Contact details of Inactive players removed from the roster',
  personnel: 'Inactive players removed from the roster',
  signInLocks: 'Leftover sign-in claims older than a day',
  turnLeads: 'Leftover page-turn leads older than a day',
};

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const ms = t => (t == null ? null : typeof t === 'number' ? t : typeof t.toMillis === 'function' ? t.toMillis() : null);
const addDays = (date, n) => { const t = new Date(`${date}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/** Today in Georgia, YYYY-MM-DD. */
export const georgiaToday = (now = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);

/** End of the `through` day in Georgia, in ms. */
export function cutFor(through) {
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${through}T12:00:00Z`)).find(x => x.type === 'timeZoneName').value.replace('GMT', '') || '+00:00';
  return Date.parse(`${through}T23:59:59.999${offset}`);
}

/** Why `--through` cannot be used, or null. `events` absent: the date checks only. */
export function throughProblem(through, today, events) {
  if (!isDate(through)) return 'Give the last concert date: --through YYYY-MM-DD.';
  if (through > today) return `--through ${through} is after today (${today}, Georgia time). Check the year.`;
  if (!events) return null;
  const last = events.filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && isDate(e.date) && e.date <= through)
    .map(e => e.date).sort().pop();
  if (!last) return `No concert on the calendar on or before ${through}. Give the last concert's date.`;
  if (addDays(last, THROUGH_SLACK_DAYS) < through) {
    return `--through ${through} is more than ${THROUGH_SLACK_DAYS} days after the last concert (${last}). Give that concert's date.`;
  }
  return null;
}

/** Why `--1099s-filed` cannot be used, or null. undefined = not given. */
export function filedProblem(year, today) {
  if (year === undefined) return null;
  if (!/^\d{4}$/.test(year)) return 'Give the year whose 1099s are filed: --1099s-filed YYYY.';
  if (year >= today.slice(0, 4)) return `--1099s-filed ${year}: a year's 1099s are filed after it ends. Check the year.`;
  return null;
}

/**
 * Pure: what to copy and what to delete. `d` holds arrays of `{ id, ...data }`
 * per collection (messages carry `pid`, mail-queue rows carry `qid`).
 * `cutMs` is the end of the `through` day. `filedThrough`: the last year whose
 * 1099s are filed, or null for none. `now`: the time of the run, in ms.
 */
export function planCleanup(d, through, cutMs, filedThrough = null, now = Date.now()) {
  const eventDate = new Map(d.events.map(e => [e.id, e.date]));
  const finished = id => { const dt = eventDate.get(id); return isDate(dt) && dt <= through; };
  const toCome = id => { const dt = eventDate.get(id); return isDate(dt) && dt > through; };
  // A contract that names services is done when every one is finished (an id
  // the calendar no longer holds is not). A season contract (names none) is
  // done only on a real end date: none, or a blank one, is never done.
  const done = c => (c.eventIds?.length ? c.eventIds.every(finished) : isDate(c.endDate) && c.endDate <= through);
  const before = t => { const m = ms(t); return m != null && m <= cutMs; };
  // Filed only when --1099s-filed says so. A payment with no readable date never is.
  const filed = p => filedThrough != null && isDate(p.paidOn) && p.paidOn.slice(0, 4) <= filedThrough;
  const paysOf = new Map();
  for (const p of d.payments) paysOf.set(p.contractId, [...(paysOf.get(p.contractId) ?? []), p]);
  // Not paid in full (none, part, or a total the Hub cannot work out) = still
  // owed, and the rest will be paid in a year not filed. Void owes nothing.
  const paidUp = c => {
    const total = contractTotalCents(c);
    return total != null && (paysOf.get(c.id) ?? []).reduce((n, p) => n + (p.amountCents ?? 0), 0) >= total;
  };
  const settled = c => done(c) && (paysOf.get(c.id) ?? []).every(filed) && (c.status === 'Void' || paidUp(c));

  // A finished concert whose tab or concertPersonnel exists closes when every
  // contract that calls it is settled. Until then nothing it shows is deleted.
  const shown = new Set([...d.concertPersonnel.map(c => c.id),
    ...d.sheetLinks.filter(l => l.kind === 'concertRoster').map(l => l.concertId)]);
  const tabbed = d.events.filter(e => shown.has(e.id));
  const closed = new Set(tabbed.filter(e => finished(e.id) && d.contracts.every(c => settled(c) || !contractCovers(c, e))).map(e => e.id));
  const onOpenTab = c => tabbed.some(e => !closed.has(e.id) && contractCovers(c, e));

  const contracts = d.contracts.filter(c => settled(c) && !onOpenTab(c));
  const goneContract = new Set(contracts.map(c => c.id));
  const keptContracts = d.contracts.filter(c => !goneContract.has(c.id));
  const payments = d.payments.filter(p => goneContract.has(p.contractId));
  const gonePay = new Set(payments.map(p => p.id));
  // A record whose contract the Hub no longer holds (gone by another route)
  // goes too, unless a payment on that contract is still here: a record lives
  // as long as its payment.
  const heldContract = new Set([...d.contracts.map(c => c.id), ...d.payments.map(p => p.contractId)]);
  // Whoever the Hub still holds a contract or a payment for keeps what their 1099 needs.
  const needs = new Set([...keptContracts.map(c => c.personnelId),
    ...d.payments.filter(p => !gonePay.has(p.id)).map(p => p.personnelId)]);
  const coming = new Set(keptContracts.filter(c => !done(c)).map(c => c.personnelId));
  const inactive = d.personnel.filter(p => p.status === 'Inactive');
  const signOff = inactive.filter(p => !coming.has(p.id));
  const removePeople = signOff.filter(p => !needs.has(p.id));
  const offIds = new Set(signOff.map(p => p.id));
  const gone = new Set(removePeople.map(p => p.id));
  const onRoster = new Set(d.personnel.map(p => p.id));
  const memberEntries = d.directors.filter(e => Array.isArray(e.roles) && e.roles.length === 1
    && e.roles[0] === 'member' && offIds.has(e.personnelId));
  const goneEmails = new Set(memberEntries.map(e => e.id));
  // A player's sign-in history goes once no player entry the run keeps has that address.
  const isMember = e => Array.isArray(e.roles) && e.roles.length === 1 && e.roles[0] === 'member';
  const signsIn = new Set(d.directors.filter(e => isMember(e) && !goneEmails.has(e.id)).map(e => e.id));
  const pastSignIn = r => r.role === 'member' && !signsIn.has(r.email);
  // Still owed money (not Void, not paid in full): keeps how they are paid.
  const owed = new Set(d.contracts.filter(c => c.status !== 'Void' && !paidUp(c)).map(c => c.personnelId));
  const keeps = (k, c) => (k === 'address' && needs.has(c.id)) || ((k === 'payMethod' || k === 'payHandle') && owed.has(c.id));
  const stripOf = c => CONTACT_STRIP.filter(k => k in c && !keeps(k, c));

  const messages = d.messages.filter(m => before(m.at));
  const leftIn = new Set(d.messages.filter(m => !before(m.at)).map(m => m.pid));
  const queue = d.memberMailQueue.filter(q => before(q.queuedAt));
  const goneQueue = new Set(queue.map(q => q.id));
  const doneKept = keptContracts.filter(done);
  // A request still waiting, or about a service still to come, is staff's to answer: it stays.
  const openRequest = r => r.status === 'pending' || (typeof r.eventId === 'string' && toCome(r.eventId));
  const oldRequests = d.memberRequests.filter(r => before(r.submittedAt));
  // A claim's own time, else its document's: older than a day, nothing still holds it.
  const leftover = l => { const t = ms(l.at) ?? ms(l._t); return t != null && now - t > LOCK_LEFTOVER_MS; };
  // When each player last wrote a mark or a setting, or put a picture on one (#reader-pictures). One with no time on
  // it is never counted as old.
  const lastMark = new Map();
  for (const m of [...d.markings, ...(d.markImages ?? [])]) lastMark.set(m.pid, Math.max(lastMark.get(m.pid) ?? 0, ms(m._t) ?? Infinity));
  const marksOld = pid => now - lastMark.get(pid) > KEEP_MARKS_DAYS * 24 * 60 * 60 * 1000;
  // The same for each player's own library (#reader-library): when anything in it last changed.
  const lastLibrary = new Map();
  for (const f of d.library) lastLibrary.set(f.pid, Math.max(lastLibrary.get(f.pid) ?? 0, ms(f._t) ?? Infinity));
  const libraryOld = pid => now - lastLibrary.get(pid) > KEEP_MARKS_DAYS * 24 * 60 * 60 * 1000;
  const library = d.library.filter(f => (gone.has(f.pid) || !onRoster.has(f.pid)) && libraryOld(f.pid));
  // A player's own marks are kept after every concert (#reader-markings). They go only once the roster row is
  // gone (removed by this run, or deleted in the app) and the newest of them is older than KEEP_MARKS_DAYS
  // (#reader-retention). Staff marks are never touched.
  const marksGo = pid => (gone.has(pid) || !onRoster.has(pid)) && marksOld(pid);
  const markings = d.markings.filter(m => marksGo(m.pid));
  return {
    copy: {
      through,
      filed1099sThrough: filedThrough,
      contracts: d.contracts,
      payments: d.payments,
      paymentLog: d.paymentLog.map(r => ({ ...r, at: ms(r.at) })),
      roll: d.serviceAttendance,
      roster: d.personnel.map(p => ({
        id: p.id, ...pick(p, ROSTER_KEEP),
        ...pick(d.personnelContacts.find(c => c.id === p.id) ?? {}, CONTACT_COPY),
      })),
    },
    // Closed concerts' tabs: unlinked BEFORE any delete (applyPlan). `tabs`
    // also names a tab an earlier, stopped run already unlinked.
    unlink: d.sheetLinks.filter(l => l.kind === 'concertRoster' && closed.has(l.concertId)),
    tabs: [...closed].map(id => `concertRoster__${id}`),
    del: {
      contracts,
      payments,
      paymentLog: d.paymentLog.filter(r => goneContract.has(r.contractId) || !heldContract.has(r.contractId)),
      serviceAttendance: d.serviceAttendance.filter(a => finished(a.eventId)),
      concertPersonnel: d.concertPersonnel.filter(c => closed.has(c.id)),
      messages,
      threads: d.threads.filter(t => !leftIn.has(t.id) && (messages.some(m => m.pid === t.id) || before(t.lastAt))),
      memberRequests: oldRequests.filter(r => !openRequest(r)),
      memberMailQueue: queue,
      mailQueueRows: d.mailQueueRows.filter(r => goneQueue.has(r.qid)),
      mail: d.mail.filter(m => ['SUCCESS', 'ERROR'].includes(m.delivery?.state) && before(m.delivery?.endTime)),
      parentMessages: d.parentMessages.filter(m => before(m.submittedAt)),
      personnel: removePeople,
      personnelContacts: d.personnelContacts.filter(c => gone.has(c.id)),
      directors: memberEntries,
      passwordSetup: d.passwordSetup.filter(s => goneEmails.has(s.email)),
      // A synced calendar's private link (#member-calendar): of no use once its sign-in is gone, by this run or by hand.
      calendarLinks: (d.calendarLinks ?? []).filter(l => goneEmails.has(l.email) || !d.directors.some(e => e.id === l.email)),
      // How a person set the reader up (#reader-setup), by sign-in account: nobody can open it once the account is gone, and
      // a player who comes back signs in on a new one. Taken from someone still here, their device writes it again.
      readerSetup: (d.readerSetup ?? []).filter(s => !d.directors.some(e => e.boundUid === s.id) || memberEntries.some(e => e.boundUid === s.id)),
      loginEvents: d.loginEvents.filter(pastSignIn),
      activityLog: d.activityLog.filter(pastSignIn),
      history: (d.history ?? []).filter(h => pastSignIn(h) || now - ms(h.at) > KEEP_DAYS * 24 * 60 * 60 * 1000
        || (h.kind === 'roster' && h.players?.some(x => gone.has(x.id)))
        || (h.kind === 'access' && (h.players?.some(x => offIds.has(x.id)) || (h.col === 'passwordSetup' && goneEmails.has(h.about))))),
      // A phone's alerts go with the player's sign-in (#player-push).
      pushSubscriptions: d.pushSubscriptions.filter(s => offIds.has(s.personnelId)),
      markings,
      // A player's own library, by the marks' rule (#reader-library).
      library,
      // Which parts their device fetched: nothing to keep once the row goes.
      partFetches: d.partFetches.filter(f => gone.has(f.id) || !onRoster.has(f.id)),
      signInLocks: d.signInLocks.filter(leftover),
      // A lead of synced page turns that its device never took away (#reader-longtail).
      turnLeads: (d.turnLeads ?? []).filter(leftover),
    },
    // Conversations that stay for a message to many alone: their summary still quotes the last message of the
    // conversation, which goes (#email-opt-in: such a message moves `broadcastAt`, never the summary).
    requote: d.threads.filter(t => leftIn.has(t.id) && before(t.lastAt)).map(t => ({ ...t, _last: d.messages
      .filter(m => m.pid === t.id && !before(m.at)).sort((a, b) => b.at - a.at)[0] })),
    // Contacts that stay, each with `_strip`: the private fields to clear.
    strip: d.personnelContacts.filter(c => !gone.has(c.id)).map(c => ({ ...c, _strip: stripOf(c) })).filter(c => c._strip.length),
    accounts: memberEntries.map(e => e.boundUid).filter(u => typeof u === 'string' && u),
    // The Storage files of the library pieces that go: deleted before their records.
    // With each, the audio attached to it, if any (#reader-longtail; audioPath in src/shared/libraryAudio.ts).
    // And each recording's sound (#reader-recordings; recordingPath there). A YouTube row has none, and that is no error.
    files: library.flatMap(f => (f.kind === 'files' ? [`members/library/${f.pid}/${f.id}`, `members/library-audio/${f.pid}/${f.id}`] : f.kind === 'recordings' ? [`members/recordings/${f.pid}/${f.id}`] : [])),
    // The screenshots of the app-issue reports that go (#app-issue; shotPath in
    // src/director/hooks/useMemberRequests.ts): deleted before their reports.
    shots: oldRequests.filter(r => !openRequest(r) && r.kind === 'appIssue' && r.shot === true).map(r => `memberRequestShots/${r.id}/`),
    // The pictures on the marks that go (#reader-pictures; markImagePath in src/director/member/markings.ts),
    // a folder a player, deleted whole before the marks themselves. A folder whose marks are already gone (a
    // snippet never pasted, a picture whose marks were all deleted) goes by the same rule.
    pictures: [...new Set([...markings, ...(d.markImages ?? [])].map(m => m.pid))].filter(marksGo).sort().map(pid => `members/markImages/${pid}/`),
    heldBack: inactive.length - signOff.length,
    // Counts for the log: why contracts of finished services stay.
    kept: {
      notPaid: doneKept.filter(c => c.status !== 'Void' && !paidUp(c)).length,
      heldOpen: tabbed.filter(e => finished(e.id) && !closed.has(e.id)).length,
      unfiled: doneKept.filter(c => paysOf.get(c.id)?.some(p => !filed(p))).length,
      noEndDate: d.contracts.filter(c => !c.eventIds?.length && !isDate(c.endDate)).length,
      openTab: keptContracts.filter(c => settled(c)).length,
      inactiveFor1099: signOff.length - removePeople.length,
      openRequests: oldRequests.filter(openRequest).length,
    },
  };
}

const sleep = n => new Promise(r => { setTimeout(r, n); });

/**
 * The deletes, in order: closed concerts' tabs unlinked first, then a wait
 * until no sync pass still holds one of those tabs (its claim,
 * `signInLocks/sheet__<linkId>`, functions/src/entryLock.ts, is live for at
 * most a minute; a pass that starts later finds no link and writes nothing),
 * then what the sync agreed with that tab, then the rest, children before
 * parents. Answers how many docs went; throws with `.done` set.
 *
 * The removed players' sign-in accounts go through `deleteAccounts(uids)`
 * (the Admin SDK's deleteUsers) BEFORE their invitation links, sign-in
 * history, phone alert records and sign-in entries: if an account could not
 * be deleted, all of those are kept, so the next run finds the entry and
 * tries again. An account already gone counts as deleted. With accounts to
 * delete and no `deleteAccounts`, it stops there.
 *
 * A library piece's file goes through `deleteFiles(paths)` BEFORE its
 * record: a file that could not be deleted keeps its record, so the next run
 * finds it. With files to delete and no `deleteFiles`, it stops there. So do
 * the pictures on a player's marks (#reader-pictures): their folder, a path
 * ending in "/", goes through `deleteFiles` before the marks.
 */
export async function applyPlan(db, plan, FieldValue, { waitMs = 90_000, pollMs = 2_000, now = Date.now, deleteAccounts, deleteFiles } = {}) {
  let done = 0;
  const rows = async (list, op) => {
    for (let i = 0; i < list.length; i += 400) {
      const b = db.batch();
      const some = list.slice(i, i + 400);
      for (const r of some) op(b, r);
      const paths = some.map(r => r._ref?.path ?? `sheetState/${r}`);
      b.set(db.doc(`${WHO}/${randomUUID()}`), { by: 'cleanup', paths, gone: paths, at: new Date(), expireAt: new Date(Date.now() + 86_400_000) });
      await b.commit();
      done += Math.min(400, list.length - i);
    }
  };
  try {
    // Unlinked with no update-time check: the sync's own status line changes the link after every pass.
    await rows(plan.unlink, (b, l) => b.delete(l._ref));
    for (const started = now(); ;) {
      const locks = await Promise.all(plan.tabs.map(id => db.doc(`signInLocks/sheet__${id}`).get()));
      if (!locks.some(s => s.exists && claimIsLive(s.get('at'), now()))) break;
      if (now() - started > waitMs) throw new Error('A sheet sync is still running on a finished concert\'s tab. Its tab is unlinked; nothing else was deleted. Run again in a few minutes.');
      await sleep(pollMs);
    }
    await rows(plan.tabs, (b, id) => b.delete(db.doc(`sheetState/${id}`)));
    // The records first: a run that stops later still finds the payments and contracts they went with.
    const order = ['paymentLog', 'payments', 'contracts', 'serviceAttendance', 'concertPersonnel', 'messages', 'threads',
      'memberRequests', 'mailQueueRows', 'memberMailQueue', 'mail', 'parentMessages', 'passwordSetup', 'calendarLinks', 'loginEvents', 'activityLog', 'history',
      'pushSubscriptions', 'directors', 'readerSetup', 'markings', 'library', 'partFetches', 'personnelContacts', 'personnel'];
    for (const k of order) {
      // Before anything about the removed players' sign-ins goes: their links, history, alerts and entries.
      if (k === 'passwordSetup' && plan.accounts.length) {
        if (!deleteAccounts) throw new Error('No way to delete sign-in accounts was given. Their sign-in records are kept.');
        const left = accountsLeft(await deleteAccounts(plan.accounts));
        if (left) throw new Error(`${left} sign-in accounts could not be deleted, so every sign-in record is kept. Run again.`);
      }
      // An app-issue report's screenshot before its report, so a run that stops finds the report again.
      if (k === 'memberRequests' && plan.shots?.length) {
        if (!deleteFiles) throw new Error('No way to delete the screenshots of app-issue reports was given. The reports are kept.');
        await deleteFiles(plan.shots);
      }
      if (k === 'markings' && plan.pictures.length) {
        if (!deleteFiles) throw new Error('No way to delete the pictures on marks was given. The marks are kept.');
        await deleteFiles(plan.pictures);
      }
      if (k === 'library' && plan.files.length) {
        if (!deleteFiles) throw new Error('No way to delete library files was given. Their records are kept.');
        await deleteFiles(plan.files);
      }
      await rows(plan.del[k], (b, r) => b.delete(r._ref, { lastUpdateTime: r._t }));
    }
    await rows(plan.requote, (b, t) => b.update(t._ref, {
      lastAt: t.broadcastAt ?? t._last.at, lastFrom: t._last.from, lastText: String(t._last.text ?? '').slice(0, 140),
    }, { lastUpdateTime: t._t }));
    await rows(plan.strip, (b, c) => b.update(c._ref, Object.fromEntries(c._strip.map(k => [k, FieldValue.delete()])), { lastUpdateTime: c._t }));
    // Last: a claim taken again meanwhile fails only this batch, after everything else is done.
    await rows(plan.del.signInLocks, (b, r) => b.delete(r._ref, { lastUpdateTime: r._t }));
    // Leftover leads of page turns, after everything else and with no test of their time: one written again
    // meanwhile must not stop the run, and a device still leading writes its lead again at the next turn.
    await rows(plan.del.turnLeads, (b, r) => b.delete(r._ref));
  } catch (e) {
    throw Object.assign(e, { done });
  }
  return done;
}

/** Accounts deleteUsers could not delete. One already gone (an earlier run's) counts as deleted. */
export const accountsLeft = r => (r.errors ?? []).filter(e => e.error?.code !== 'auth/user-not-found').length;

const COLLECTIONS = ['events', 'contracts', 'payments', 'paymentLog', 'serviceAttendance', 'concertPersonnel', 'personnel',
  'personnelContacts', 'directors', 'passwordSetup', 'threads', 'memberRequests', 'memberMailQueue', 'mail', 'sheetLinks',
  'loginEvents', 'activityLog', 'parentMessages', 'signInLocks', 'calendarLinks'];

/** Everything planCleanup reads, each doc with its ref and update time; with `bucket`, the pictures on marks too. */
export async function readAll(db, bucket) {
  const read = async c => (await db.collection(c).get()).docs.map(s => ({ id: s.id, ...s.data(), _ref: s.ref, _t: s.updateTime }));
  const group = async (c, parentKey) => (await db.collectionGroup(c).get()).docs
    .map(s => ({ id: s.id, [parentKey]: s.ref.parent.parent?.id, ...s.data(), _ref: s.ref, _t: s.updateTime, _top: s.ref.parent.parent?.parent?.id }));
  const d = Object.fromEntries(await Promise.all(COLLECTIONS.map(async c => [c, await read(c)])));
  d.messages = (await group('messages', 'pid')).filter(m => m._top === 'threads');
  d.mailQueueRows = (await group('to', 'qid')).filter(r => r._top === 'memberMailQueue');
  // Phone alert records are keyed by a token's hash: only Inactive players' are read, by personnelId.
  const inactive = d.personnel.filter(p => p.status === 'Inactive').map(p => p.id);
  d.pushSubscriptions = [];
  for (let i = 0; i < inactive.length; i += 10) {
    const snap = await db.collection('pushSubscriptions').where('personnelId', 'in', inactive.slice(i, i + 10)).get();
    d.pushSubscriptions.push(...snap.docs.map(s => ({ id: s.id, personnelId: s.get('personnelId'), _ref: s.ref, _t: s.updateTime })));
  }
  // Marks on parts: markings/<player>/parts/<part>/pages/<page>, and the
  // player's settings for a part on markings/<player>/parts/<part> itself
  // (#reader-layers). Only those of Inactive players, and of ids with no
  // roster row left, are read, and only their names: a page can hold much
  // ink. Staff marks (staff:<uid>) are never read. The owner doc never
  // exists and a part doc only sometimes, so they are listed, not queried.
  const rows = new Set(d.personnel.map(p => p.id));
  const strays = (await db.collection('markings').listDocuments()).map(r => r.id).filter(id => !id.startsWith('staff:') && !rows.has(id));
  d.markings = [];
  // Never a staff member's marks, whatever a roster row is named (security review, 2026-12-14).
  for (const pid of [...inactive, ...strays].filter(id => !id.startsWith('staff:'))) {
    for (const part of await db.collection(`markings/${pid}/parts`).listDocuments()) {
      const snap = await part.collection('pages').select().get();
      d.markings.push(...snap.docs.map(s => ({ id: s.id, pid, _ref: s.ref, _t: s.updateTime })));
    }
    const settings = await db.collection(`markings/${pid}/parts`).select().get();
    d.markings.push(...settings.docs.map(s => ({ id: s.id, pid, _ref: s.ref, _t: s.updateTime })));
  }
  // The pictures on marks (#reader-pictures): members/markImages/<owner>/<id>. Names and upload times only, of the
  // same players as the marks (Inactive, or no roster row), never a staff owner's. Listed in Storage, not found
  // through the marks: a picture can outlive them (a snippet never pasted, a copy an accept left behind).
  // With them, the name of ANY picture (staff ones too) that carries a download link: Storage gives every upload one
  // that needs no sign-in, and its owner could make another; the Hub takes them off (memberLibrary `picture`), and this
  // run takes off any left, so none outlives the next concert.
  const readable = new Set(inactive);
  d.markImages = [];
  d.pictureLinks = [];
  if (bucket) {
    for (const f of (await bucket.getFiles({ prefix: 'members/markImages/' }))[0]) {
      const pid = f.name.split('/')[2] ?? '';
      if (pid && !pid.startsWith('staff:') && (readable.has(pid) || !rows.has(pid))) d.markImages.push({ pid, _t: Date.parse(f.metadata?.timeCreated ?? '') || null });
      if (f.metadata?.metadata?.firebaseStorageDownloadTokens) d.pictureLinks.push(f.name);
    }
  }
  // A player's own library (#reader-library): library/<player> and its
  // files, recordings, setlists and offers. Read like the marks: only Inactive players'
  // and ids with no roster row, names only, never a staff library.
  const libraries = (await db.collection('library').listDocuments()).map(r => r.id).filter(id => !id.startsWith('staff:') && !rows.has(id));
  d.library = [];
  // Never a staff library, whatever a roster row is named (security review, 2026-12-14).
  for (const pid of new Set([...inactive, ...libraries].filter(id => !id.startsWith('staff:')))) {
    for (const kind of ['files', 'recordings', 'setlists', 'offers']) {
      const snap = await db.collection(`library/${pid}/${kind}`).select().get();
      d.library.push(...snap.docs.map(s => ({ id: s.id, pid, kind, _ref: s.ref, _t: s.updateTime })));
    }
    const own = await db.doc(`library/${pid}`).get();
    if (own.exists) d.library.push({ id: pid, pid, kind: 'owner', _ref: own.ref, _t: own.updateTime });
  }
  // The Owner's history (#history): who and when, never what changed.
  // ponytail: every row is read, some 50,000 by the end of a year (a few cents a run). By tag, if it ever costs more.
  d.history = (await db.collection(HISTORY).select('email', 'role', 'kind', 'players', 'at').get()).docs.map(s => ({ id: s.id, ...s.data(), _ref: s.ref, _t: s.updateTime }));
  // How each person set the reader up (#reader-setup): names only.
  d.readerSetup = (await db.collection('readerSetup').select().get()).docs.map(s => ({ id: s.id, _ref: s.ref, _t: s.updateTime }));
  // Which parts a player's device fetched (#reader-layers): one doc a player, names only.
  d.partFetches = (await db.collection('partFetches').select().get()).docs.map(s => ({ id: s.id, _ref: s.ref, _t: s.updateTime }));
  // Leads of synced page turns (#reader-longtail), a posted part's and a library file's, names only.
  d.turnLeads = [...(await db.collectionGroup('leads').select().get()).docs, ...(await db.collectionGroup('turns').select().get()).docs]
    .filter(s => /^(turns\/[^/]+\/leads|library\/[^/]+\/turns)\/[^/]+$/.test(s.ref.path))
    .map(s => ({ id: s.ref.path, _ref: s.ref, _t: s.updateTime }));
  return d;
}

const noted = [];
async function selfcheck() {
  const T = '2027-01-03', TODAY = '2027-01-04';
  const cut = cutFor(T);
  const DAY = 24 * 60 * 60 * 1000, NOW = cut + DAY;
  assert.equal(cut, Date.parse(`${T}T23:59:59.999-05:00`));
  const refs = (name, rows) => rows.map(r => ({ ...r, _ref: { path: `${name}/${r.id}` } }));
  const d = Object.fromEntries(Object.entries({
    events: [
      { id: 'fall', type: 'Concert', date: '2026-10-01', ensembleIds: ['o'] },
      { id: 'winter', type: 'Concert', date: '2026-12-06', ensembleIds: ['o'] },
      { id: 'ny', type: 'Concert', date: '2027-01-03', ensembleIds: ['o'] },
      { id: 'spring', type: 'Concert', date: '2027-04-10', ensembleIds: ['o'] },
    ],
    contracts: [
      { id: 'c1', personnelId: 'p1', eventIds: ['fall'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed' },
      { id: 'c2', personnelId: 'p2', eventIds: ['ny', 'spring'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Sent' },
      { id: 'c3', personnelId: 'p3', eventIds: ['fall'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Void' },
      { id: 'c4', personnelId: 'p4', eventIds: ['gone-event'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Sent' },
      { id: 'c5', personnelId: 'p1', ensembleIds: ['o'], startDate: '2026-09-01', endDate: '2026-12-31', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed' },
      { id: 'c6', personnelId: 'p5', ensembleIds: ['x'], startDate: '2026-09-01', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed' },
      { id: 'c7', personnelId: 'p5', ensembleIds: ['x'], startDate: '2026-09-01', endDate: '', baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed' },
      { id: 'c8', personnelId: 'p6', eventIds: ['ny'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Sent' },
      { id: 'c9', personnelId: 'p7', eventIds: ['ny'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed' },
      { id: 'c10', personnelId: 'p1', eventIds: ['winter'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Sent' },
      { id: 'c11', personnelId: 'p7', eventIds: ['winter'], baseRateCents: 10000, baseRateBasis: 'flat', status: 'Signed' },
    ],
    payments: [
      { id: 'pay1', contractId: 'c1', personnelId: 'p1', paidOn: '2026-10-05', amountCents: 10000 },
      { id: 'pay5', contractId: 'c5', personnelId: 'p1', paidOn: '2026-12-31', amountCents: 10000 },
      { id: 'pay6', contractId: 'c6', personnelId: 'p5', paidOn: '2026-11-01', amountCents: 10000 },
      { id: 'pay7', contractId: 'c7', personnelId: 'p5', paidOn: '2026-11-02', amountCents: 10000 },
      { id: 'pay8', contractId: 'c8', personnelId: 'p6', paidOn: '2027-01-03', amountCents: 10000 },
      { id: 'pay9', contractId: 'c9', personnelId: 'p7', paidOn: '2026-12-20', amountCents: 10000 },
      { id: 'pay11', contractId: 'c11', personnelId: 'p7', paidOn: '2026-12-07', amountCents: 9999 },
    ],
    paymentLog: [
      { id: 'L1', paymentId: 'pay1', contractId: 'c1', action: 'create', at: { toMillis: () => 5 } },
      { id: 'del_payX_L0', paymentId: 'payX', contractId: 'c1', action: 'delete' },
      { id: 'L11', paymentId: 'pay11', contractId: 'c11', action: 'create' },
      { id: 'L99', paymentId: 'payZ', contractId: 'cGone', action: 'delete' },
    ],
    serviceAttendance: [{ id: 'ny__p1', eventId: 'ny' }, { id: 'spring__p1', eventId: 'spring' }],
    concertPersonnel: [{ id: 'fall' }, { id: 'ny' }, { id: 'spring' }],
    sheetLinks: [
      { id: 'concertRoster__fall', kind: 'concertRoster', concertId: 'fall' },
      { id: 'concertRoster__ny', kind: 'concertRoster', concertId: 'ny' },
      { id: 'musicians__roster', kind: 'musicians' },
    ],
    personnel: [
      { id: 'p1', name: 'A', status: 'Contracted', notes: 'staff only' },
      { id: 'p2', name: 'B', status: 'Inactive' },
      { id: 'p3', name: 'C', status: 'Inactive' },
      { id: 'p4', name: 'D', status: 'SubList' },
      { id: 'p5', name: 'E', status: 'Contracted' },
      { id: 'p6', name: 'F', status: 'Inactive' },
      { id: 'p7', name: 'G', status: 'Contracted' },
      { id: 'p8', name: 'H', status: 'SubList' },
    ],
    personnelContacts: [
      { id: 'p1', email: 'a@x', address: '1 St', payHandle: '@a', w9Status: 'on-file' },
      { id: 'p3', email: 'c@x' },
      { id: 'p4', email: 'd@x', address: '4 St' },
      { id: 'p6', email: 'f@x', address: '6 St', emergencyName: 'Kin', payMethod: 'zelle', extra: { 'Emergency contact': 'Kin' } },
      { id: 'p8', email: 'h@x', address: '8 St' },
    ],
    directors: [
      { id: 'c@x', roles: ['member'], personnelId: 'p3', boundUid: 'u3' },
      { id: 'b@x', roles: ['member'], personnelId: 'p2', boundUid: 'u2' },
      { id: 'f@x', roles: ['member'], personnelId: 'p6', boundUid: 'u6' },
      { id: 'boss@x', roles: ['owner'] },
    ],
    passwordSetup: [{ id: 's1', email: 'c@x' }, { id: 's2', email: 'a@x' }, { id: 's3', email: 'f@x' }],
    calendarLinks: [{ id: 'q1', email: 'c@x' }, { id: 'q2', email: 'b@x' }, { id: 'q3', email: 'boss@x' }, { id: 'q4', email: 'removed-by-hand@x' }],
    readerSetup: [{ id: 'u2' }, { id: 'u3' }, { id: 'u-gone' }],
    loginEvents: [{ id: 'l1', email: 'c@x', role: 'member' }, { id: 'l2', email: 'b@x', role: 'member' },
      { id: 'l3', email: 'old@x', role: 'member' }, { id: 'l4', email: 'boss@x', role: 'owner' }, { id: 'l5', email: 'f@x', role: 'member' }],
    activityLog: [{ id: 'a1', email: 'f@x', role: 'member' }, { id: 'a2', email: 'boss@x', role: 'owner' }, { id: 'a3', email: 'b@x', role: 'member' }],
    history: [{ id: 'h1', email: 'f@x', role: 'member', kind: 'contracts', at: NOW }, { id: 'h2', email: 'boss@x', role: 'owner', kind: 'roster', players: [{ id: 'p3' }], at: NOW },
      { id: 'h3', email: 'boss@x', role: 'owner', kind: 'roll', players: [{ id: 'p3' }], at: NOW }, { id: 'h4', kind: 'roster', players: [{ id: 'p1' }], at: NOW },
      { id: 'h5', kind: 'roll', at: NOW - 399 * DAY }, { id: 'h6', kind: 'roll', at: NOW - 401 * DAY }, { id: 'h7', email: 'b@x', role: 'member', kind: 'requests', at: NOW }],
    pushSubscriptions: [{ id: 'h3', personnelId: 'p3' }, { id: 'h6', personnelId: 'p6' }, { id: 'h2', personnelId: 'p2' }, { id: 'h1', personnelId: 'p1' }],
    // _t: when the doc was last written. `old` is past KEEP_MARKS_DAYS on any clock this check runs by.
    markings: [{ id: 'k3', pid: 'p3', _t: NOW - 800 * DAY }, { id: 'k3s', pid: 'p3', _t: NOW - 900 * DAY }, { id: 'k6', pid: 'p6', _t: NOW - 800 * DAY },
      { id: 'k2', pid: 'p2' }, { id: 'k1', pid: 'p1' }, { id: 'k0', pid: 'deleted-in-the-app', _t: NOW - 800 * DAY },
      { id: 'k7a', pid: 'left-in-spring', _t: NOW - 800 * DAY }, { id: 'k7b', pid: 'left-in-spring', _t: NOW - 5 }, { id: 'k8', pid: 'no-time' }],
    partFetches: [{ id: 'p3' }, { id: 'p6' }, { id: 'p1' }, { id: 'deleted-in-the-app' }],
    // A player's own library: pieces (their files in Storage), recordings, a setlist, the owner's doc.
    library: [{ id: 'f3', pid: 'p3', kind: 'files', _t: NOW - 800 * DAY }, { id: 's3', pid: 'p3', kind: 'setlists', _t: NOW - 900 * DAY }, { id: 'p3', pid: 'p3', kind: 'owner', _t: NOW - 800 * DAY },
      { id: 'r3', pid: 'p3', kind: 'recordings', _t: NOW - 800 * DAY }, { id: 'r1', pid: 'p1', kind: 'recordings', _t: NOW - 800 * DAY }, { id: 'r8a', pid: 'sings-on', kind: 'files', _t: NOW - 800 * DAY }, { id: 'r8b', pid: 'sings-on', kind: 'recordings', _t: NOW - 5 },
      { id: 'f6', pid: 'p6', kind: 'files', _t: NOW - 800 * DAY }, { id: 'f1', pid: 'p1', kind: 'files', _t: NOW - 800 * DAY },
      { id: 'f0', pid: 'deleted-in-the-app', kind: 'files', _t: NOW - 800 * DAY },
      { id: 'f7a', pid: 'left-in-spring', kind: 'files', _t: NOW - 800 * DAY }, { id: 'f7b', pid: 'left-in-spring', kind: 'setlists', _t: NOW - 5 }],
    threads: [{ id: 'p1' }, { id: 'p4' }],
    messages: [{ id: 'm1', pid: 'p1', at: cut - 1 }, { id: 'm2', pid: 'p4', at: cut - 5 }, { id: 'm3', pid: 'p4', at: cut + 1 }],
    memberRequests: [{ id: 'r1', submittedAt: cut, status: 'approved' }, { id: 'r2', submittedAt: cut + 1, status: 'approved' },
      { id: 'r3', submittedAt: cut - 9, status: 'pending' }, { id: 'r4', submittedAt: cut - 9, status: 'approved', eventId: 'spring' },
      { id: 'r5', submittedAt: cut - 9, status: 'declined', eventId: 'fall' },
      { id: 'r6', submittedAt: cut - 9, status: 'approved', kind: 'appIssue', shot: true },
      { id: 'r7', submittedAt: cut - 9, status: 'pending', kind: 'appIssue', shot: true },
      { id: 'r8', submittedAt: cut - 9, status: 'approved', kind: 'other' }],
    parentMessages: [{ id: 'pm1', submittedAt: cut - 1 }, { id: 'pm2', submittedAt: cut + 1 }],
    turnLeads: [{ id: 'turns/k/leads/p1', _t: { toMillis: () => NOW - 2 * DAY } }, { id: 'library/p1/turns/f', _t: { toMillis: () => NOW - 3 * DAY } },
      { id: 'turns/k/leads/p2', _t: { toMillis: () => NOW - 5 } }],
    signInLocks: [{ id: 'old@x', at: NOW - 2 * DAY }, { id: 'sheet__concertRoster__ny', at: NOW - 1000 },
      { id: 'no-time@x', _t: { toMillis: () => NOW - 3 * DAY } }, { id: 'new@x', _t: { toMillis: () => NOW - 5 } }],
    memberMailQueue: [{ id: 'q1', queuedAt: cut - 9 }, { id: 'q2', queuedAt: cut + 9 }],
    mailQueueRows: [{ id: 'p1', qid: 'q1' }, { id: 'p1', qid: 'q2' }],
    mail: [{ id: 'x1', delivery: { state: 'SUCCESS', endTime: cut - 1 } },
      { id: 'x2', delivery: { state: 'PENDING', endTime: cut - 1 } }, { id: 'x3' }],
  }).map(([k, v]) => [k, refs(k, v)]));
  const ids = a => a.map(x => x.id).sort().join(',');
  const p = planCleanup(d, T, cut, '2026', NOW);

  // ── 1. 1099s: nothing is filed unless --1099s-filed says so. ──
  const none = planCleanup(d, T, cut);
  assert.equal(ids(none.del.contracts), 'c3', 'no year filed: only a Void unpaid contract goes');
  assert.equal(ids(none.del.payments), '');
  assert.ok(!none.strip.some(c => c._strip.includes('address') && c.id !== 'p8'), 'no year filed: every payee keeps an address');
  // Filed 2026: the 2026-paid contracts of closed concerts go, with their payments.
  assert.equal(ids(p.del.contracts), 'c1,c3,c5');
  assert.equal(ids(p.del.payments), 'pay1,pay5');
  // Paid in 2027 (c8), not paid yet (c10), part paid in a filed year (c11): kept, whatever was filed.
  assert.ok(!p.del.contracts.some(c => ['c8', 'c10', 'c11'].includes(c.id)));
  assert.ok(!p.del.payments.some(x => x.id === 'pay11'), 'a part payment stays with its contract');
  assert.equal(p.kept.notPaid, 2);
  assert.equal(p.kept.heldOpen, 1, 'ny is finished and held open');
  // Paid in full, or a total the Hub cannot work out (no quantity on a per-service rate).
  const paidUp = (k, amount) => planCleanup({ ...d, contracts: [{ id: 'k', personnelId: 'p8', eventIds: ['winter'], status: 'Signed', ...k }],
    payments: amount == null ? [] : [{ id: 'pk', contractId: 'k', personnelId: 'p8', paidOn: '2026-12-07', amountCents: amount }] }, T, cut, '2026').del.contracts.length === 1;
  assert.deepEqual([paidUp({ baseRateCents: 10000, baseRateBasis: 'flat' }, 10000), paidUp({ baseRateCents: 10000, baseRateBasis: 'flat' }, 9999),
    paidUp({ baseRateCents: 5000, baseRateBasis: 'per-service' }, 50000), paidUp({ baseRateCents: 0, baseRateBasis: 'flat' })], [true, false, false, true]);
  assert.equal(p.kept.unfiled, 1);
  // An Inactive player paid in a year not filed keeps row and contacts (address
  // too), loses emergency and pay fields, and their sign-in goes.
  assert.ok(!p.del.personnel.some(x => x.id === 'p6') && !p.del.personnelContacts.some(x => x.id === 'p6'));
  // Imported details (`extra`) can hold anything, so they go with the emergency and pay fields.
  assert.deepEqual(p.strip.find(c => c.id === 'p6')._strip, ['emergencyName', 'payMethod', 'extra']);
  assert.equal(p.kept.inactiveFor1099, 1);
  // Kept contracts and payments keep the address; nobody held = the address goes.
  // Money still owed (c10, Sent and unpaid) keeps the pay method and handle;
  // once every contract is paid in full or Void, they go (p6 above).
  assert.ok(!p.strip.some(c => c.id === 'p1'), 'p1 is still owed c10: address and pay handle kept');
  const settledUp = planCleanup({ ...d, payments: [...d.payments, { id: 'pay10', contractId: 'c10', personnelId: 'p1', paidOn: '2027-01-02', amountCents: 10000 }] }, T, cut, '2026');
  assert.deepEqual(settledUp.strip.find(c => c.id === 'p1')._strip, ['payHandle'], 'paid in full: the handle goes');
  const voided = planCleanup({ ...d, contracts: d.contracts.map(c => (c.id === 'c10' ? { ...c, status: 'Void' } : c)) }, T, cut, '2026');
  assert.ok(voided.strip.find(c => c.id === 'p1')._strip.includes('payHandle'), 'Void owes nothing');
  const partPaid = planCleanup({ ...d, payments: [...d.payments, { id: 'pay10', contractId: 'c10', personnelId: 'p1', paidOn: '2026-12-08', amountCents: 9999 }] }, T, cut, '2026');
  assert.ok(!partPaid.strip.some(c => c.id === 'p1'), 'part paid is still owed');
  assert.ok(!p.strip.some(c => c.id === 'p4'), 'a kept contract keeps the address');
  assert.deepEqual(p.strip.find(c => c.id === 'p8')._strip, ['address']);
  assert.equal(filedProblem(undefined, TODAY), null);
  assert.equal(filedProblem('2026', TODAY), null);
  assert.ok(filedProblem('2027', TODAY), 'this year cannot be filed yet');
  assert.ok(filedProblem('2028', TODAY));
  assert.ok(filedProblem('26', TODAY) && filedProblem('', TODAY));

  // ── 2. A typed date cannot reach the season. ──
  assert.equal(throughProblem(T, TODAY, d.events), null);
  assert.equal(throughProblem('2027-01-03', '2027-01-03', d.events), null, 'the concert day itself');
  assert.ok(throughProblem('2027-12-06', '2026-12-07'), '2027 typed for 2026: after today');
  assert.ok(throughProblem('2027-01-05', TODAY, d.events), 'after today');
  assert.equal(throughProblem('2027-01-10', '2027-01-20', d.events), null, 'a week after the concert');
  assert.ok(throughProblem('2027-01-11', '2027-01-20', d.events), 'more than a week after the last concert');
  assert.ok(throughProblem('2026-09-30', TODAY, d.events), 'no concert on or before it');
  assert.ok(throughProblem('2027-01-10', '2027-01-20', d.events.map(e => (e.id === 'ny' ? { ...e, status: 'Cancelled' } : e))), 'a cancelled concert is not one');
  assert.ok(throughProblem('2027-1-3', TODAY) && throughProblem(undefined, TODAY));

  // ── 3. A season contract with no end date (none, or blank) is never deleted, nor its payments. ──
  for (const q of [p, planCleanup(d, '2027-04-10', cutFor('2027-04-10'), '2026')]) {
    assert.ok(!q.del.contracts.some(c => ['c6', 'c7'].includes(c.id)));
    assert.ok(!q.del.payments.some(x => ['pay6', 'pay7'].includes(x.id)));
  }
  assert.equal(p.kept.noEndDate, 2);

  // ── 4. A concert's sheet tab is never emptied. ──
  // ny is finished, but c2 and c8 on it are not settled: ny stays open, its tab
  // linked, its concertPersonnel kept, and c9 (settled, on ny's tab) kept.
  assert.ok(!p.del.contracts.some(c => c.id === 'c9'));
  assert.equal(p.kept.openTab, 1);
  assert.equal(ids(p.del.concertPersonnel), 'fall');
  assert.equal(ids(p.unlink), 'concertRoster__fall');
  assert.equal(ids(none.unlink), '', 'fall is open while its contracts are kept');
  assert.deepEqual(none.tabs, []);
  // A run after one that stopped once the tab was unlinked still clears what the sync agreed with it.
  const again = planCleanup({ ...d, sheetLinks: d.sheetLinks.filter(l => l.concertId !== 'fall') }, T, cut, '2026');
  assert.deepEqual([again.unlink.length, again.tabs], [0, ['concertRoster__fall']]);
  assert.equal(ids(none.del.concertPersonnel), '');
  // The tab is unlinked before anything is deleted, and a pass still running on it is waited for.
  const fake = live => {
    const log = [];
    let at = live ? Date.now() : 0;
    return {
      log,
      doc: path => ({ path, get: async () => ({ exists: !!at, get: () => at }) }),
      batch: () => {
        const ops = [];
        return {
          delete: r => ops.push(`delete ${r.path}`),
          update: r => ops.push(`update ${r.path}`),
          set: (r, note) => { noted.push([note, ops.map(o => o.split(' ')[1])]); },
          commit: async () => { log.push(...ops); if (live === 'ends') at = 0; },
        };
      },
    };
  };
  const FV = { delete: () => null };
  const db = fake('ends');
  noted.length = 0;
  // deleteUsers' answer: one error per uid it could not delete, with the Auth error code.
  const accounts = (log, codes = []) => async uids => {
    log.push(`accounts ${uids.join(',')}`);
    return { successCount: uids.length - codes.length, failureCount: codes.length, errors: codes.map((code, index) => ({ index, error: { code } })) };
  };
  await applyPlan(db, p, FV, { pollMs: 1, deleteAccounts: accounts(db.log), deleteFiles: async paths => { db.log.push(`files ${paths.join(',')}`); } });
  // The history (#history) says the cleanup did it: every batch carries its note, naming all it touched.
  assert.ok(noted.length > 5 && noted.every(([n, touched]) => n.by === 'cleanup' && n.gone === n.paths && String(n.paths) === String(touched)), 'every batch says whose it is');
  const first = db.log.findIndex(x => /^delete (contracts|payments|concertPersonnel|personnel)/.test(x));
  assert.equal(db.log[0], 'delete sheetLinks/concertRoster__fall');
  assert.ok(db.log.indexOf('delete sheetState/concertRoster__fall') > 0 && db.log.indexOf('delete sheetState/concertRoster__fall') < first);
  assert.ok(db.log.includes('delete contracts/c1'));
  const stuck = fake(true);
  await assert.rejects(applyPlan(stuck, p, FV, { waitMs: 5, pollMs: 1 }), e => e.done === 1);
  assert.deepEqual(stuck.log, ['delete sheetLinks/concertRoster__fall'], 'a pass still running: nothing else is deleted');
  // Sign-in accounts go before every record of the removed players' sign-ins;
  // an account that could not go keeps all of them, for the next run.
  const signInRecord = /^delete (passwordSetup|loginEvents|activityLog|pushSubscriptions|directors|personnel)/;
  const firstRecord = db.log.findIndex(x => signInRecord.test(x));
  assert.ok(firstRecord > 0 && db.log.indexOf('accounts u3,u6') >= 0 && db.log.indexOf('accounts u3,u6') < firstRecord, 'accounts before links, history and entries');
  for (const how of [{ deleteAccounts: accounts([], ['auth/internal-error']) }, {}]) {
    const failing = fake('ends');
    await assert.rejects(applyPlan(failing, p, FV, { pollMs: 1, ...how }));
    assert.ok(!failing.log.some(x => signInRecord.test(x)), 'no account deleted: no link, history or entry deleted');
  }
  // An account an earlier run already deleted is done, so a partial run never blocks the next.
  const goneAlready = fake('ends');
  await applyPlan(goneAlready, p, FV, { pollMs: 1, deleteAccounts: accounts([], ['auth/user-not-found']), deleteFiles: async () => {} });
  assert.ok(goneAlready.log.includes('delete directors/c@x'), 'an account already gone counts as deleted');

  // ── Unchanged rules. ──
  assert.equal(ids(p.del.serviceAttendance), 'ny__p1');
  // An Inactive player on a concert to come (p2 on spring) is held back, sign-in too.
  assert.equal(p.heldBack, 1);
  assert.equal(ids(p.del.personnel), 'p3');
  assert.equal(ids(p.del.personnelContacts), 'p3');
  assert.equal(ids(p.del.directors), 'c@x,f@x');
  assert.deepEqual(p.accounts, ['u3', 'u6']);
  assert.equal(ids(p.del.passwordSetup), 's1,s3');
  // A calendar link goes with its sign-in, this run's (c@x) or one taken away by hand; a held-back player's and staff's stay.
  assert.equal(ids(p.del.calendarLinks), 'q1,q4');
  assert.equal(ids(p.del.readerSetup), 'u-gone,u3', 'a reader setup goes with its sign-in, and one held back keeps theirs');
  // A player's sign-in history goes with their sign-in (c@x, f@x), and with one
  // already gone (old@x); a held-back player's (b@x) and staff records stay.
  assert.equal(ids(p.del.loginEvents), 'l1,l3,l5');
  assert.equal(ids(p.del.activityLog), 'a1');
  // The Owner's history: what a removed player did (h1), a removed player's own details (h2, never their roll, h3), and what is too old (h6).
  assert.equal(ids(p.del.history), 'h1,h2,h6');
  assert.ok(readFileSync(new URL('../src/public/PlayerPrivacy.tsx', import.meta.url), 'utf8').includes(`Each line of that history is deleted after ${KEEP_DAYS} days`), 'the privacy page and KEEP_DAYS agree');
  // A phone's alert records go with its player's sign-in: removed whole (p3) or
  // kept for a 1099 (p6). A held-back (p2) or playing (p1) player's stay.
  assert.equal(ids(p.del.pushSubscriptions), 'h3,h6');
  assert.ok(db.log.indexOf('accounts u3,u6') < db.log.indexOf('delete pushSubscriptions/h3')
    && db.log.indexOf('delete pushSubscriptions/h6') < db.log.indexOf('delete directors/c@x'), 'alert records go after the accounts, before the entries');
  // A player's marks on parts, and their settings for a part (k3s), go only
  // once the roster row is gone (removed here, p3; or deleted in the app, k0)
  // and the newest of them is over KEEP_MARKS_DAYS old (#reader-retention):
  // one recent mark keeps them all (k7a, k7b), and a mark with no time on it
  // is never old (k8). Kept for a 1099 (p6), held back (p2) or playing (p1):
  // the marks stay, concert or no concert, however old.
  assert.equal(ids(p.del.markings), 'k0,k3,k3s');
  assert.equal(ids(none.del.markings), 'k0,k3,k3s');
  const edge = t => ids(planCleanup({ ...d, markings: [{ id: 'k3', pid: 'p3', _t: t }] }, T, cut, '2026', NOW).del.markings);
  assert.equal(edge(NOW - KEEP_MARKS_DAYS * DAY), '', 'a player removed by this run keeps their marks to the day');
  assert.equal(edge(NOW - KEEP_MARKS_DAYS * DAY - 1), 'k3');
  // The players' privacy page gives the same number of days.
  assert.ok(readFileSync(new URL('../src/public/PlayerPrivacy.tsx', import.meta.url), 'utf8').includes(`they are kept for up to ${KEEP_MARKS_DAYS} days from the last one you wrote`), 'the privacy page and KEEP_MARKS_DAYS agree');
  // A player's own library goes by the same rule (#reader-library): off the
  // roster (p3, or deleted in the app) and nothing in it changed for
  // KEEP_MARKS_DAYS. One recent change keeps it all (left-in-spring); kept
  // for a 1099 (p6) or playing (p1), it stays however old. Each piece's file
  // in Storage goes first, then its record, before the roster row.
  // A recording is one of its records, with its sound (#reader-recordings): a recent one keeps it all (sings-on).
  assert.equal(ids(p.del.library), 'f0,f3,p3,r3,s3');
  assert.equal(ids(none.del.library), 'f0,f3,p3,r3,s3');
  // Each piece's file, and the audio that may be attached to it (#reader-longtail).
  assert.deepEqual([...p.files].sort(), ['members/library-audio/deleted-in-the-app/f0', 'members/library-audio/p3/f3', 'members/library/deleted-in-the-app/f0', 'members/library/p3/f3', 'members/recordings/p3/r3']);
  assert.ok(db.log.indexOf('files members/library/p3/f3,members/library-audio/p3/f3,members/recordings/p3/r3,members/library/deleted-in-the-app/f0,members/library-audio/deleted-in-the-app/f0') > 0
    && db.log.indexOf('files members/library/p3/f3,members/library-audio/p3/f3,members/recordings/p3/r3,members/library/deleted-in-the-app/f0,members/library-audio/deleted-in-the-app/f0') < db.log.indexOf('delete library/f3')
    && db.log.indexOf('delete library/f3') < db.log.indexOf('delete library/r3') && db.log.indexOf('delete library/r3') < db.log.indexOf('delete personnel/p3'), 'a library file goes before its record, and both before the roster row');
  await assert.rejects(applyPlan(fake('ends'), { ...p, pictures: [], shots: [] }, FV, { pollMs: 1, deleteAccounts: accounts([]) }), /library files/, 'with no way to delete the files, their records are kept');
  assert.ok(readFileSync(new URL('../src/public/PlayerPrivacy.tsx', import.meta.url), 'utf8').includes(`what is left of your library is kept for up to ${KEEP_MARKS_DAYS} days`), 'the privacy page says the same for a library');
  assert.ok(/for \(const kind of \['files', 'recordings', 'setlists', 'offers'\]\)/.test(readFileSync(new URL(import.meta.url), 'utf8')), 'the run reads the recordings too');
  // The record of parts fetched goes with the roster row, at once.
  assert.equal(ids(p.del.partFetches), 'deleted-in-the-app,p3');
  assert.ok(db.log.indexOf('delete partFetches/p3') > 0 && db.log.indexOf('delete partFetches/p3') < db.log.indexOf('delete personnel/p3'));
  assert.ok(db.log.indexOf('delete markings/k3') > 0 && db.log.indexOf('delete markings/k3') < db.log.indexOf('delete personnel/p3'), 'marks go before the roster row');
  // The pictures on those marks (#reader-pictures): each such player's folder, before the marks, and no one else's.
  assert.deepEqual(p.pictures, ['members/markImages/deleted-in-the-app/', 'members/markImages/p3/']);
  assert.deepEqual(planCleanup({ ...d, markings: [] }, T, cut, '2026', NOW).pictures, [], 'no marks going, no pictures going');
  // A folder whose marks are already gone goes by the same rule; one on the roster, or recent, stays; a recent picture
  // keeps the marks too (it is a mark's), and one with no time on it is never old.
  {
    const withPics = { ...d, markImages: [{ pid: 'snip-only', _t: NOW - 800 * DAY }, { pid: 'p1', _t: NOW - 800 * DAY }, { pid: 'fresh', _t: NOW - 5 }, { pid: 'no-time', _t: null }] };
    assert.deepEqual(planCleanup(withPics, T, cut, '2026', NOW).pictures, ['members/markImages/deleted-in-the-app/', 'members/markImages/p3/', 'members/markImages/snip-only/']);
    assert.equal(ids(planCleanup({ ...d, markImages: [{ pid: 'p3', _t: NOW - 5 }] }, T, cut, '2026', NOW).del.markings), 'k0', 'a picture put on yesterday keeps the player\'s marks');
  }
  assert.ok(db.log.indexOf('files members/markImages/deleted-in-the-app/,members/markImages/p3/') >= 0
    && db.log.indexOf('files members/markImages/deleted-in-the-app/,members/markImages/p3/') < db.log.indexOf('delete markings/k3'), 'the pictures go before the marks');
  {
    const noFiles = fake('ends');
    await assert.rejects(applyPlan(noFiles, { ...p, shots: [] }, FV, { pollMs: 1, deleteAccounts: accounts([]) }), /pictures on marks/, 'with no way to delete the pictures, the marks are kept');
    assert.ok(!noFiles.log.some(x => x.startsWith('delete markings/')), '...and none of them is deleted');
  }
  assert.ok(readFileSync(new URL('../src/public/PlayerPrivacy.tsx', import.meta.url), 'utf8').includes('pictures you put on your parts go with them'), 'the privacy page says the pictures go with the marks');
  // A payment's records go with its contract: pay1's, and a deleted payment's on c1; c11's stays.
  // A record whose contract is already gone (cGone) goes on any run, unless a
  // payment on that contract is still here.
  assert.equal(ids(p.del.paymentLog), 'L1,L99,del_payX_L0');
  assert.equal(ids(none.del.paymentLog), 'L99');
  const strayPay = { id: 'payZ2', contractId: 'cGone', personnelId: 'p7', paidOn: '2026-12-01', amountCents: 100 };
  assert.equal(ids(planCleanup({ ...d, payments: [...d.payments, strayPay] }, T, cut, '2026').del.paymentLog), 'L1,del_payX_L0',
    'a record stays while a payment on its contract is still in the Hub');
  assert.ok(db.log.indexOf('delete paymentLog/L1') < db.log.indexOf('delete payments/pay1'), 'records go first');
  // A thread with a newer message stays; its old messages go.
  assert.equal(ids(p.del.messages), 'm1,m2');
  assert.equal(ids(p.del.threads), 'p1');
  // One kept by a message to many alone stops quoting the message that went; one whose own last message stays is left.
  const many = planCleanup({ ...d, threads: [{ id: 'p1' }, { id: 'p4', lastAt: cut - 5, lastText: 'gone', broadcastAt: cut + 1 }] }, T, cut, '2026');
  assert.deepEqual(many.requote.map(t => [t.id, t._last.id]), [['p4', 'm3']]);
  assert.equal(planCleanup({ ...d, threads: [{ id: 'p4', lastAt: cut + 1 }] }, T, cut, '2026').requote.length, 0);
  // Answered requests up to the date go; one still waiting (r3), or about a service to come (r4), stays.
  assert.equal(ids(p.del.memberRequests), 'r1,r5,r6,r8');
  // An answered app-issue report's screenshot goes with it; one still waiting (r7) keeps its own.
  assert.deepEqual(p.shots, ['memberRequestShots/r6/']);
  assert.ok(db.log.indexOf('files memberRequestShots/r6/') >= 0 && db.log.indexOf('files memberRequestShots/r6/') < db.log.indexOf('delete memberRequests/r6'), 'the screenshot goes before its report');
  await assert.rejects(applyPlan(fake('ends'), { ...p, pictures: [], files: [] }, FV, { pollMs: 1, deleteAccounts: accounts([]) }), /screenshots/, 'with no way to delete a screenshot, its report is kept');
  assert.equal(p.kept.openRequests, 3);
  // Contact form messages up to the date go.
  assert.equal(ids(p.del.parentMessages), 'pm1');
  // Sign-in claims older than a day go (by their own time, else the document's); a recent one stays.
  assert.equal(ids(p.del.signInLocks), 'no-time@x,old@x');
  assert.ok(db.log.indexOf('delete signInLocks/old@x') > db.log.indexOf('delete personnel/p3'), 'claims go last');
  // A lead of synced page turns left for over a day goes, a posted part's or a library file's; one just written stays.
  assert.equal(ids(p.del.turnLeads), 'library/p1/turns/f,turns/k/leads/p1');
  // Every kind of record the preview counts has words of its own, never a collection name.
  assert.deepEqual(Object.keys(p.del).filter(k => !DELETE_LABELS[k]), []);
  assert.ok(Object.values(DELETE_LABELS).every(l => !/[a-z][A-Z]/.test(l)), 'labels are plain words');
  assert.equal(ids(p.del.memberMailQueue), 'q1');
  assert.equal(p.del.mailQueueRows.length, 1);
  assert.equal(p.del.mailQueueRows[0].qid, 'q1');
  // Only finished mail goes; pending or never-tried is left for the extension.
  assert.equal(ids(p.del.mail), 'x1');
  // The copy has every contract and payment, and NO address, pay handle or staff note.
  assert.equal(p.copy.contracts.length, 11);
  assert.equal(p.copy.payments.length, 7);
  assert.equal(p.copy.paymentLog.length, 4, 'every payment record is in the copy');
  assert.equal(p.copy.paymentLog[0].at, 5, 'the record time is saved as a number');
  assert.equal(p.copy.filed1099sThrough, '2026');
  const r1 = p.copy.roster.find(r => r.id === 'p1');
  assert.deepEqual(r1, { id: 'p1', name: 'A', status: 'Contracted', email: 'a@x', w9Status: 'on-file' });
  assert.ok(!p.copy.roster.some(r => 'extra' in r), 'imported details are not copied');
  console.log('aiso-after-concert self-check OK');
}

async function main() {
  if (process.argv.includes('--selfcheck')) return selfcheck();
  const apply = process.argv.includes('--apply');
  const arg = name => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] ?? '' : undefined);
  const through = arg('--through');
  const filedThrough = arg('--1099s-filed');
  const today = georgiaToday();
  const bad = throughProblem(through, today) ?? filedProblem(filedThrough, today);
  if (bad) fail(`${bad} Nothing was read.`);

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

  const { getStorage } = await import('firebase-admin/storage');
  const d = await readAll(db, getStorage().bucket());
  const late = throughProblem(through, today, d.events);
  if (late) fail(`${late} Nothing was written.`);
  const plan = planCleanup(d, through, cutFor(through), filedThrough ?? null);
  console.log(`AISO after-concert cleanup, through ${through} (${apply ? 'APPLY' : 'preview, nothing written'})`);
  console.log(filedThrough ? `1099s filed: ${filedThrough} and every year before it.` : '1099s filed: none given, so every payment, its contract and the payee\'s address are kept.');
  console.log(`The copy ${apply ? 'holds' : 'would hold'}: ${plan.copy.contracts.length} contracts, ${plan.copy.payments.length} payments, ${plan.copy.paymentLog.length} payment change records, ${plan.copy.roll.length} roll marks, ${plan.copy.roster.length} roster rows.`);
  console.log('The copy does not hold: messages, requests, home addresses, emergency contacts, pay details or other imported details.');
  console.log(`Sheet tabs of closed concerts, unlinked first: ${plan.unlink.length}`);
  for (const [k, rows] of Object.entries(plan.del)) console.log(`${DELETE_LABELS[k]}: ${rows.length}`);
  console.log(`Sign-in accounts of Inactive players: ${plan.accounts.length}`);
  console.log(`Pictures on marks whose download link is taken off: ${d.pictureLinks.length}`);
  console.log(`Players who stay, whose emergency contact, pay details, other imported details or home address are erased: ${plan.strip.length}`);
  console.log('  (A home address stays while the Hub holds a contract or payment for them; pay details stay while money is owed to them.)');
  const k = plan.kept;
  console.log(`Kept for 1099s: ${k.unfiled} contracts paid in a year not filed, ${k.noEndDate} season contracts with no end date, ${k.inactiveFor1099} Inactive players (sign-in removed)`);
  console.log(`Kept because their concert's tab is still open: ${k.openTab} contracts`);
  console.log(`Requests kept (still waiting, or about a service still to come): ${k.openRequests}`);
  if (k.notPaid) {
    console.log(`${k.notPaid} contracts on finished concerts are neither paid in full nor void, so they are kept and hold ${k.heldOpen} finished concerts' tabs open.`
      + ' Nothing deletes them: pay or void them in the Hub, and their tab closes on the next run.');
  }
  if (plan.heldBack) console.log(`Inactive players left alone (still on a concert to come): ${plan.heldBack}`);
  if (!apply) {
    console.log('Preview only. Nothing was changed. Ticking "apply" saves a copy in the Hub\'s own storage, then deletes everything counted above. Deleting cannot be undone.');
    return;
  }

  // 1. The copy, read back before anything is deleted.
  const clean = o => JSON.parse(JSON.stringify(o, (key, v) => (key.startsWith('_') ? undefined : v)));
  const body = JSON.stringify({ project: PROJECT_ID, madeAt: new Date().toISOString(), ...clean(plan.copy) }, null, 1);
  const file = getStorage().bucket().file(`exports/after-concert-${through}-${Date.now()}.json`);
  await file.save(body, { contentType: 'application/json', resumable: false });
  const [meta] = await file.getMetadata();
  if (Number(meta.size) !== Buffer.byteLength(body)) fail('The copy did not save completely. Nothing was deleted.');
  console.log(`Copy saved: ${file.name} (${meta.size} bytes) in the project's Storage.`);

  // 2. Closed concerts' tabs unlinked, then the deletes, each with its read's
  //    update time; sign-in accounts before their entries.
  const { getAuth } = await import('firebase-admin/auth');
  const deleteAccounts = async uids => {
    const r = await getAuth().deleteUsers(uids);
    console.log(`Sign-in accounts deleted or already gone: ${plan.accounts.length - accountsLeft(r)}, not deleted: ${accountsLeft(r)}`);
    return r;
  };
  // A library piece's file, gone before its record. One already gone counts as deleted.
  const deleteFiles = async all => {
    // The pictures on a player's marks (#reader-pictures): a folder each, gone whole.
    const folders = all.filter(p => /^members\/markImages\/[^/]+\/$/.test(p));
    for (const prefix of folders) await getStorage().bucket().deleteFiles({ prefix });
    if (folders.length) console.log(`Players whose pictures on marks were deleted from storage: ${folders.length}`);
    // An app-issue report's screenshot (#app-issue): its folder, gone whole.
    const shots = all.filter(p => /^memberRequestShots\/[^/]+\/$/.test(p));
    for (const prefix of shots) await getStorage().bucket().deleteFiles({ prefix });
    if (shots.length) console.log(`App-issue screenshots deleted from storage: ${shots.length}`);
    const paths = all.filter(p => !p.endsWith('/'));
    if (!paths.length) return;
    for (const path of paths) await getStorage().bucket().file(path).delete({ ignoreNotFound: true });
    // A library goes whole (planCleanup), so whatever else sits under its folder goes too: bytes that lost their record.
    for (const prefix of new Set(paths.map(p => p.slice(0, p.lastIndexOf('/') + 1)))) {
      if (/^members\/(library|library-audio|recordings)\/[^/]+\/$/.test(prefix)) await getStorage().bucket().deleteFiles({ prefix });
    }
    const recordings = paths.filter(p => p.startsWith('members/recordings/')).length;
    // Each piece is two paths: its file, and the audio that may be attached to it.
    console.log(`Library files deleted from storage: ${(paths.length - recordings) / 2} (each with any audio attached to it), and recordings: ${recordings}`);
  };
  // The one line the Owner's history keeps of this run (#history): what went, in numbers.
  const say = (n, whole) => {
    const at = new Date(), row = { by: 'cleanup', kind: 'other', act: 'did', did: 'cleanup', col: 'activityLog', doc: 'cleanup',
      detail: `for everything up to ${through}. ${n} records deleted or cleared${whole ? '' : ', and it stopped before the end'}`,
      changes: Object.entries(plan.del).filter(([, rows]) => rows.length).map(([c, rows]) => ({ f: DELETE_LABELS[c], was: '', now: String(rows.length) })) };
    return db.doc(`${HISTORY}/cleanup_${at.getTime()}`).create({ ...row, t: tagged(row, at), at, expireAt: new Date(at.getTime() + KEEP_DAYS * 86_400_000) })
      .catch(() => console.log('The history could not be told of this run.'));
  };
  let done;
  try {
    done = await applyPlan(db, plan, FieldValue, { deleteAccounts, deleteFiles });
    await say(done, true);
  } catch (e) {
    await say(e.done ?? done ?? 0, false);
    fail(`Stopped after ${e.done ?? done ?? 0} deletes: ${e.code ?? e.message}. The copy is saved; run again to finish.`);
  }
  // Last, and never a reason to stop: a picture whose folder went above is gone already.
  let links = 0;
  for (const name of d.pictureLinks) {
    if (await getStorage().bucket().file(name).setMetadata({ metadata: { firebaseStorageDownloadTokens: null } }).then(() => true, () => false)) links++;
  }
  console.log(`Done: ${done} documents deleted, unlinked or cleared; ${links} picture download links taken off.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
