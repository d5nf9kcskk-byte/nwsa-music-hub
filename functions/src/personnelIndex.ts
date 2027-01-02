/**
 * The Cloud Functions a PERSONNEL org deploys (#functions-per-org, AISO).
 *
 * The school builds and deploys `index.ts` to `nwsa-hub`, exactly as before:
 * `npm run build` and deploy-functions.yml are untouched, and nothing here is
 * in the school's bundle. A personnel org builds THIS file instead, with its
 * own org config swapped in for the school's (build-org.mjs), and deploys
 * every function it exports, so there is no second hand-kept list to drift:
 *
 *   bindGoogle      staff Google tie (#google-binding). Storage refuses every
 *                   staff upload until it has made the person's record, so
 *                   uploads need it. Re-exported unchanged from index.ts.
 *   passwordSetup   a player's invitation and own password (#member-sign-in).
 *   memberHome      a player's own roster row, contracts, payments, extra seats and
 *                   the calls they are excused from, as a projection
 *                   (src/shared/memberView.ts). Also their change to their
 *                   own email, phone, mailing address and how they are paid
 *                   ({ details }, memberDetails.ts, #my-profile).
 *   memberPart      one of a player's own parts, as bytes (memberPart.ts):
 *                   Storage members/parts/** is staff-only (#parts-guard).
 *                   Also a principal's change to one chair of their own
 *                   section on a concert they lead ({ assign },
 *                   #principal-assign).
 *   memberLibrary   a member's own PDFs (#reader-library, memberLibrary.ts):
 *                   the quota, the check of what was uploaded, delete, and
 *                   a piece sent to a colleague.
 *   youtubeSearch   YouTube search for the reader (#reader-youtube,
 *                   youtubeSearch.ts), with the one Google key. Only where
 *                   the org's features.youtube is on: it needs the secret
 *                   YOUTUBE_API_KEY, without which the whole deploy fails.
 *   memberContractAccept  a player accepts their own Sent contract
 *                   (memberContractAccept.ts, #contract-accept).
 *   replacePart     an Owner or Admin replaces a posted part's PDF and its
 *                   sha256 on the piece (partReplace.ts, #part-replace).
 *   memberMailSend / memberMailStatus / officeMessageSent / memberRequestFiled
 *                   tracked broadcasts, their delivery status, the office
 *                   threads, and the office's alert when a player writes or
 *                   files a request (memberMessages.ts, #messages).
 *   memberContractMail  "your contract is ready / was updated" to the player
 *                   (memberMessages.ts, #contract-mail).
 *   memberMailScheduled  every minute, the messages to players set to send
 *                   later whose time has come (memberMessages.ts, #send-later).
 *                   Only where the org's features.sendLater is on: it needs
 *                   Cloud Scheduler, without which the whole deploy fails.
 *   sheetPush*      the Hub's roster and calendar changes, written into each
 *   sheetEdited     Google Sheet tab registered in sheetLinks (a concert's
 *   sheetRingPass   players, Musicians, a season's Schedule), and the sheet's
 *                   edits written into the Hub (sheetPush.ts, #aiso-personnel).
 *   equipmentTally* a concert's player, chair and stand counts, written onto
 *                   the event for its public page (equipmentTally.ts).
 *
 * Mail the Hub sends (the invitation, "a password was just set") is a `mail`
 * doc; the Trigger Email extension (firebase.json "extensions") sends it.
 * Every `mail` doc written here is counted on ONE daily count first
 * (memberMail.ts DAILY_CAP, the sending account's whole day), each kind
 * stopping at its own line (MAIL_LINE).
 *   pushOnEventChange  phone alerts to PLAYERS for a same-day change to a
 *                   service that calls them (#player-push, memberPush.ts):
 *                   the school's sender with the players' reach.
 *   announcementPosted / announcementRemoved  a phone alert for a new
 *                   announcement, to the players it is for, once
 *                   (announcementPush.ts, #announce-push). One set to go up
 *                   later alerts from memberMailScheduled.
 *   pushTestAlert   the school's staff test alert (#push), re-exported
 *                   unchanged from index.ts. Staff have no Phone alerts door
 *                   on a personnel build, so nothing calls it today.
 *
 *   memberCalendar  the calendar synced to a person's own calendar app, by a
 *                   private link of their own: a player's calls, or every
 *                   service (memberFeed.ts, #member-calendar).
 *
 * Nothing else in index.ts is exported here: its feeds, check-in, tallies,
 * student mail and the drafter are the school's.
 */
import { https, firestore, runWith } from 'firebase-functions/v1';
import { pushAll, linkChanged, ring, stamp } from './sheetPush.ts';
import { tallyConcerts } from './equipmentTally.ts';
import { followName } from './contractNames.ts';
import { PASS_TIMEOUT_S, doorbell, runKick } from './sheetDoorbell.ts';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getAppCheck } from 'firebase-admin/app-check';
import { getStorage } from 'firebase-admin/storage';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { ALLOWED_ORIGIN } from './lessonsFeed.ts';
import { staffFromToken as checkStaff } from './staffToken.ts';
import { actingAs, as } from './history.ts';
import { isMemberEntry, memberFromToken, memberLoginReceipt, playerEnded, PLAYER_ENDED } from './memberToken.ts';
import { callerAddress, completeSetup, requestSetup, staffSendLink, type RequestOutcome } from './passwordSetup.ts';
import { passwordSetupStore } from './passwordSetupStore.ts';
import { markRow, rowId } from './memberRows.ts';
import { ROSTER_ENDED, callsUntil, memberView, orgClock } from '../../src/shared/memberView.ts';
import { MAX_PART_BYTES, assignChair, grantSectionWriter, noteHanded, principalDesks, principalRows, servePages, servePart } from './memberPart.ts';
import {
  accept as libraryAccept, begin as libraryBegin, commit as libraryCommit, decline as libraryDecline, remove as libraryRemove, send as librarySend,
  audioBegin, audioCommit, audioRemove, pictureCommit, recBegin, recCommit, recDelete,
  libraryStaff, rosterName, type LibraryBucket, type LibraryCaller, officeName,
} from './memberLibrary.ts';
import { recShare, recUnshare, sharedSound, sharedWithMe } from './recordingShare.ts';
import { officeCalls, rehearsalPlayers } from './officeCalls.ts';
import { youtube } from './youtubeSearch.ts';
import { SEND_FLOOR_MS, libraryOp } from '../../src/shared/library.ts';
import { sectionPrint } from './sectionPrint.ts';
import { acceptContract } from './memberContractAccept.ts';
import { saveDetails } from './memberDetails.ts';
import { replacePart as swapPart } from './partReplace.ts';
import { addPart } from './partAdd.ts';
import { renamePart } from './partRename.ts';
import { linkFor, serveMemberFeed, viewOnlyEntry } from './memberFeed.ts';
import { FEED_CACHE_CONTROL } from './feedCache.ts';
import { handleEventChange, type PushDeps } from './pushSend.ts';
import { memberDevices, playersCalled } from './memberPush.ts';
import { fcm } from './announcementPush.ts';
import type { PushEventLike } from '../../src/shared/pushAlerts.ts';
import type { CalendarEvent } from '../../src/director/types.ts';

// index.ts calls initializeApp() as it loads; re-exporting from it does that.
export { bindGoogle } from './index.ts';
// Who changed what (#history): a row for every change to any record.
export { historyTop, historySub } from './historyTriggers.ts';
// "Send a test alert" on an admin's own device (#office-push).
export { pushTestAlert } from './index.ts';
// Messages to players (#messages): tracked broadcasts, office threads, and
// the office's own alert when a player writes or files a request.
export { memberMailSend, memberMailScheduled, memberMailStatus, officeMessageSent, memberRequestFiled, memberContractMail } from './memberMessages.ts';
// A phone alert for every new announcement (#announce-push).
export { announcementPosted, announcementRemoved } from './announcementPush.ts';
// The office's own devices: players' messages and requests (memberMessages.ts) and the website form (#office-push).
export { websiteMessageFiled } from './officePush.ts';

/**
 * Phone alerts for players (#player-push; Grant, 2026-12-11). Staff change or
 * cancel a service happening TODAY, with a change note, and the phones of the
 * players that service calls buzz with it. handleEventChange (pushSend.ts) is
 * the school's sender unchanged: same day, a new note or status, claimed in
 * `pushSent` before anything goes out, the words from buildPushPayload (the
 * event's title or its group, and the note: never a name, never pay). Who it
 * reaches is memberPush.ts: calledIds given the events, over the contracts a
 * player's own page sees, across the page's own window (callsUntil).
 * Player devices only: a staff device has no door here, and the school's
 * families switch means nothing for an orchestra, so it is not read.
 */
function memberPushDeps(eventId: string, after: PushEventLike): PushDeps {
  const db = getFirestore();
  return {
    async listSubscriptions() {
      const { today } = orgClock(ORG.timezone);
      // ponytail: every device and every contract (a season is a few hundred);
      // narrow by personnelId / eventIds if either grows past a few thousand.
      const [subs, contracts, events] = await Promise.all([
        db.collection('pushSubscriptions').get(),
        db.collection('contracts').get(),
        db.collection('events').where('date', '>=', today).where('date', '<=', callsUntil(today)).get(),
      ]);
      const evs = events.docs.map(d => ({ id: d.id, ...d.data() }) as CalendarEvent);
      const called = playersCalled(contracts.docs.map(d => d.data()), { ...after, id: eventId } as CalendarEvent, evs);
      // An archived player hears nothing, whatever their contracts say (#roster-ended).
      const rows = called.size ? await db.getAll(...[...called].map(id => db.doc(`personnel/${id}`))) : [];
      for (const r of rows) if (playerEnded(r.data())) called.delete(r.id);
      return memberDevices(subs.docs.map(d => ({ id: d.id, data: d.data() })), called);
    },
    // A player who turned alerts on asked for them; there is no switch.
    familiesOpen: async () => true,
    async ensembleNames(ids) {
      const out: Record<string, string> = {};
      const refs = [...new Set(ids)].filter(Boolean).map(id => db.doc(`ensembles/${id}`));
      if (refs.length === 0) return out;
      for (const s of await db.getAll(...refs)) {
        const name = s.exists ? s.get('name') : undefined;
        if (typeof name === 'string' && name) out[s.id] = name;
      }
      return out;
    },
    async claimMarker(id) {
      try {
        await db.doc(`pushSent/${id}`).create({ at: FieldValue.serverTimestamp() });
        return true;
      } catch (err) {
        // ALREADY_EXISTS (6): this change was already sent. Anything else retries.
        if ((err as { code?: number }).code === 6) return false;
        throw err;
      }
    },
    ...fcm(db),
    timeZone: ORG.timezone,
    publicUrl: ORG.publicUrl,
    icon: ORG.icons.icon192,
    now: () => new Date(),
  };
}
export const pushOnEventChange = firestore
  .document('events/{eventId}')
  .onUpdate(async (change, context) => {
    const eventId = context.params.eventId as string;
    const after = change.after.data() as PushEventLike;
    // Logs nothing: this file logs only the error codes passwordSetup.selfcheck.ts pins.
    await handleEventChange(eventId, change.before.data() as PushEventLike, after, memberPushDeps(eventId, after));
  });

// Hub ⇄ Google Sheet tabs (#aiso-personnel steps 3 and 4, sheetPush.ts): only
// tabs registered in sheetLinks sync. Any write to the paid roster runs a pass
// for every registered tab, except a write a pass made itself (its echo); a
// registry write runs its own tab, unless all it did was stamp the status line
// (ours). The sheet's side rings `sheetEdited` below.
const rosterWrite = (path: string) => firestore.document(path).onWrite(change =>
  as('sheet', () => pushAll(getFirestore(), {
    path: (change.after.exists ? change.after : change.before).ref.path,
    stamp: change.after.exists && change.after.updateTime ? stamp(change.after.updateTime) : 'deleted',
  })));
export const sheetPushPersonnel = rosterWrite('personnel/{id}');
export const sheetPushContacts = rosterWrite('personnelContacts/{id}');
export const sheetPushContracts = rosterWrite('contracts/{id}');
export const sheetPushPayments = rosterWrite('payments/{id}');
export const sheetPushConcert = rosterWrite('concertPersonnel/{id}');
// The Schedule tab (and a concert tab's date) follows the calendar.
export const sheetPushEvents = rosterWrite('events/{id}');
// A concert's chairs and stands follow its roster (#equipment-auto,
// equipmentTally.ts): the count the public page shows is written here.
export const equipmentTallyContracts = firestore.document('contracts/{id}').onWrite(() => tallyConcerts(getFirestore()));
export const equipmentTallyPersonnel = firestore.document('personnel/{id}').onWrite(() => tallyConcerts(getFirestore()));
// A roster rename reaches the person's unsigned contracts (#contract-name, contractNames.ts).
export const contractNameFollows = firestore.document('personnel/{id}').onUpdate((change, ctx) =>
  followName(getFirestore(), ctx.params.id, change.before.data(), change.after.data()));
export const equipmentTallyEvents = firestore.document('events/{id}').onWrite((change, ctx) =>
  change.after.exists ? tallyConcerts(getFirestore(), ctx.params.id) : null);
export const sheetPushLink = firestore.document('sheetLinks/{id}').onWrite((change, ctx) =>
  as('sheet', () => linkChanged(getFirestore(), ctx.params.id, change.before.data(), change.after.data())));

/** Every HTTPS function this file defines runs on at most this many instances
 *  at once: an orchestra's players and one workbook never need more, and a
 *  flood of requests then waits instead of running up the bill.
 *  (bindGoogle and pushTestAlert are the school's own, re-exported as they are.) */
const MAX_INSTANCES = 20;
const limited = runWith({ maxInstances: MAX_INSTANCES }).https;
/** What a request saves is the caller's once they are checked (actingAs below), and the Hub's own until then (#history). */
const capped = { onRequest: (run: (req: Req, res: Res) => void | Promise<void>) => limited.onRequest((req, res) => as('hub', () => run(req, res))) };
/** The doorbell rings on every edit in the workbook, so it gets more room. A
 *  ring refused under a flood loses nothing: the workbook's five-minute
 *  heartbeat starts a pass that re-reads every linked tab. */
const DOORBELL_INSTANCES = 50;

/**
 * The workbook's doorbell (#aiso-personnel step 4). The Apps Script in the
 * personnel manager's workbook (docs/aiso-sheet-sync.gs) POSTs here on every
 * edit, paste, row insert or delete, and every five minutes:
 *   { spreadsheetId, sheetId? }
 * It means only "re-read the tabs already registered for this workbook". No
 * sign-in rides on it and nothing is taken from it but which workbook (and
 * tab). Tabs are linked in the Hub (Personnel), never from here. It answers
 * { ok: true } at once, linked or not; the pass runs in sheetRingPass below.
 * The rules are in sheetDoorbell.ts. How a pass went is on the link's status
 * line and the workbook's Hub tab, never in here.
 */
export const sheetEdited = runWith({ maxInstances: DOORBELL_INSTANCES }).https.onRequest(async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ ok: false, message: 'POST only.' }); return; }
  try {
    const answer = await doorbell(getFirestore(), req.body);
    res.status(answer.status).json(answer.body);
  } catch {
    // Nothing logged (the sheet holds pay): a pass's failure is on the link's status line.
    res.status(500).json({ ok: false, message: 'That did not work on our side. The Hub catches up on the next change.' });
  }
});

/** The doorbell's pass, one at a time per lane (sheetDoorbell.ts `runKick`). Its timeout is the one LEASE_MS is built from. */
export const sheetRingPass = runWith({ timeoutSeconds: PASS_TIMEOUT_S }).firestore.document('sheetRingQueue/{key}').onWrite((change, ctx) => {
  if (!change.after.exists) return null;
  const db = getFirestore();
  return as('sheet', () => runKick(db, ctx.params.key, change.after.data(), (id, tab) => ring(db, id, tab)));
});

type Req = Parameters<Parameters<typeof https.onRequest>[0]>[0];
type Res = Parameters<Parameters<typeof https.onRequest>[0]>[1];

function cors(req: Req, res: Res, headers: string): boolean {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'OPTIONS') return false;
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', headers);
  res.set('Access-Control-Max-Age', '3600');
  res.status(204).send('');
  return true;
}

const bearer = (req: Req) => {
  const header = req.get('Authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7) : '';
};
/** staffToken.ts's own check, and from here on the request's saves are theirs in the history. */
const staffFromToken: typeof checkStaff = async (...a) => {
  const staff = await checkStaff(...a);
  actingAs(staff?.email);
  return staff;
};
const loadDirector = async (email: string) => (await getFirestore().doc(`directors/${email}`).get()).data();
/**
 * The player behind a Bearer token, or null: memberFromToken, the rules' own
 * honoured-sign-in test. Their sign-in leaves its one receipt in the Owner's
 * Sign-in history (memberLoginReceipt), written here because every player
 * page load passes through these functions. create() keeps the first and
 * refuses the rest; a receipt that cannot be written never stops the page.
 */
// ponytail: one remembered id per warm instance, so repeat calls skip the
// write; a cold instance tries once more and create() refuses it.
const receipted = new Set<string>();
// The same for the mark that the player's roster row has had a sign-in (memberRows.ts): a Google sign-in is
// marked here, on its first page load, because bindGoogle is the school's own function.
const marked = new Set<string>();
async function signedInMember(idToken: string) {
  const claims = await getAuth().verifyIdToken(idToken).catch(() => null);
  const member = claims ? await memberFromToken(claims, loadDirector).catch(() => null) : null;
  actingAs(member?.email);
  const receipt = member && memberLoginReceipt(claims!, member);
  if (receipt && !receipted.has(receipt.id)) {
    await getFirestore().doc(`loginEvents/${receipt.id}`).create(receipt.data).catch(() => { /* already there, or best effort */ });
    receipted.add(receipt.id);
  }
  const row = member ? rowId(member.director.personnelId) : null;
  if (member && row && !marked.has(row)) {
    const db = getFirestore();
    await db.runTransaction(tx => markRow(db, tx, member.email, row)).then(() => marked.add(row), () => { /* best effort: the next call tries again */ });
  }
  return member;
}
/** The player's own roster row is gone or Inactive (playerEnded, #roster-ended). */
const ended = async (personnelId: string) => playerEnded((await getFirestore().doc(`personnel/${personnelId}`).get()).data());
const isStaffDoc = (d: Record<string, unknown> | undefined) =>
  !!d && (Array.isArray(d.roles)
    ? (d.roles as unknown[]).some(r => r === 'owner' || r === 'director')
    : (d.role ?? 'director') === 'owner' || (d.role ?? 'director') === 'director');
/** A player's page has Sign out and nothing else to press, so this says to use it. */
const SIGNED_OUT = 'Your sign-in has run out. Sign out, then sign in again.';

/**
 * Set or reset a player's password (#member-sign-in). POST JSON, three actions:
 *
 *   { action: 'staff-send', email }          an Owner or Director, signed in
 *                                            with Google, invites one listed
 *                                            player (Personnel). Two-week link.
 *   { action: 'request', email }             email a one-hour link, if the
 *                                            address is a listed player.
 *                                            Changes nothing. Same answer
 *                                            whether or not it is listed.
 *   { action: 'complete', token, password }  the link was opened: make the
 *                                            player's account afresh with the
 *                                            password they chose, and record it.
 *
 * The rules and reasons are in passwordSetup.ts (ported from PR #244). Off
 * (404) unless the org is a personnel org. App Check is REQUIRED.
 */
export const passwordSetup = capped.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization, X-Firebase-AppCheck')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  try {
    await getAppCheck().verifyToken(req.get('X-Firebase-AppCheck') ?? '');
  } catch {
    refuse(401, 'That did not reach the Hub correctly. Reload the page and try again.');
    return;
  }

  const deps = passwordSetupStore(getFirestore(), getAuth(), { publicUrl: ORG.publicUrl, appName: ORG.appName });
  const caller = callerAddress(req.get('X-Forwarded-For'), req.socket?.remoteAddress);
  const action: unknown = req.body?.action;

  if (action === 'staff-send') {
    const idToken = bearer(req);
    if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
    const staff = await getAuth().verifyIdToken(idToken).then(d => staffFromToken(d, loadDirector)).catch(() => null);
    if (!staff) { refuse(401, 'Sign in again, then try.'); return; }
    if (!isStaffDoc(staff.director)) { refuse(403, 'Only an Owner or Admin can invite.'); return; }
    try {
      const sent = await staffSendLink(deps, req.body?.email);
      if (sent === 'sent') res.status(200).json({ ok: true, sent: true });
      else if (sent === 'limited') refuse(429, 'The Hub has sent too many of these this hour. Try again in an hour.');
      else if (sent === 'full') refuse(429, 'The Hub has sent all the email it may send today. Nothing was sent. Try again tomorrow.');
      else refuse(404, 'That address has not been added as a player yet.');
    } catch (err) {
      console.error('passwordSetup staff-send failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
      refuse(400, 'That did not work on our side. Try again in a moment.');
    }
    return;
  }

  if (action === 'request') {
    let outcome: RequestOutcome = 'ok';
    try {
      outcome = await requestSetup(deps, req.body?.email, caller);
    } catch (err) {
      console.error('passwordSetup request failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    }
    if (outcome === 'limited') { refuse(429, 'Too many tries. Wait a few minutes and try again.'); return; }
    res.status(200).json({ ok: true });
    return;
  }

  if (action === 'complete') {
    let done: string | null = null;
    let limited = false;
    let busy = false;
    try {
      const outcome = await completeSetup(deps, req.body?.token, req.body?.password, caller);
      if (outcome.status === 'done') done = outcome.email;
      limited = outcome.status === 'limited';
      busy = outcome.status === 'busy';
    } catch (err) {
      console.error('passwordSetup complete failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    }
    if (done) res.status(200).json({ ok: true, email: done });
    else if (limited) refuse(429, 'Too many tries from this network just now. Wait a few minutes and open your link again. It still works.');
    else if (busy) refuse(503, 'The Hub was still finishing something else for you. Your link has not been used. Wait a minute and open it again.');
    else refuse(400, 'That link did not work. It may have expired or been used already. Ask for a new one.');
    return;
  }

  refuse(400, 'That did not reach the Hub correctly.');
});

/**
 * A signed-in player's own records (#member-sign-in). POST, Bearer token.
 * The token must be a member sign-in the rules would honour (memberToken.ts);
 * the person is the entry's `personnelId`, never anything the caller sends.
 * With { details } in the body their own email, phone, mailing address or how
 * they are paid is changed first (memberDetails.ts, #my-profile).
 * Answers { ok: true, view } (src/shared/memberView.ts). Here, in memberPart
 * and in memberContractAccept, a player whose roster row is gone or Inactive
 * gets 403 and nothing else (playerEnded in memberToken.ts, #roster-ended).
 */
export const memberHome = capped.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, SIGNED_OUT); return; }
  const member = await signedInMember(idToken);
  if (!member) { refuse(401, SIGNED_OUT); return; }
  const personnelId = member.director.personnelId;
  if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/')) { refuse(404, 'Your sign-in is not tied to a player yet. Ask the office.'); return; }
  try {
    if (await ended(personnelId)) { res.status(403).json({ ok: false, message: PLAYER_ENDED, code: ROSTER_ENDED }); return; }
    const db = getFirestore();
    const details: unknown = req.body?.details;
    if (details !== undefined) {
      const saved = await saveDetails(db, personnelId, details, FieldValue.delete(), (ORG as { payMethods?: string[] }).payMethods);
      if (saved.status !== 200) { refuse(saved.status, saved.message); return; }
    }
    const [person, contact, contracts, payments, concerts, marks] = await Promise.all([
      db.doc(`personnel/${personnelId}`).get(),
      db.doc(`personnelContacts/${personnelId}`).get(),
      db.collection('contracts').where('personnelId', '==', personnelId).get(),
      db.collection('payments').where('personnelId', '==', personnelId).get(),
      // Their extra seats (#doubling). memberView keeps only this player's own
      // doubles; the member still has no read on concertPersonnel.
      // ponytail: whole collection (a season is a few dozen docs); scope by
      // date if it ever grows past a few hundred.
      db.collection('concertPersonnel').get(),
      // Their own roll marks, for "Time off approved" on a call
      // (#time-off-mark); memberView keeps only the Excused ones' event ids.
      db.collection('serviceAttendance').where('personnelId', '==', personnelId).get(),
    ]);
    const docs = (q: typeof contracts) => q.docs.map(d => ({ id: d.id, data: d.data() }));
    // The concerts' principals' roster rows (#section-principal), read as
    // memberPart reads them (principalRows), so the page and the part agree.
    const view = memberView(personnelId, person.data(), contact.data(), docs(contracts), docs(payments), docs(concerts),
      await principalRows(db, concerts.docs, personnelId), docs(marks));
    // A principal's own section on the concerts they lead (#principal-assign): nothing for anyone else.
    const sections = await principalDesks(db, personnelId, concerts.docs, orgClock(ORG.timezone));
    res.status(200).json({ ok: true, view: sections.length ? { ...view, sections } : view });
  } catch (err) {
    console.error('memberHome failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

/**
 * The calendar in a person's own calendar app (#member-calendar, memberFeed.ts).
 *
 *   POST { op: 'link' | 'reset' }, Bearer token   a listed person's own link,
 *        { ok: true, link: '<id>/<token>', player }. Reset makes a new one, and
 *        the old one stops at once. `player`: they may choose their own calls.
 *   GET  /<id>/<token>/calls.ics or /all.ics      what the calendar app reads.
 *
 * A calendar app cannot sign in, so the GET takes the link alone, and every
 * refusal is one 404. Never log a link: it opens the calendar.
 */
export const memberCalendar = capped.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method === 'GET' || req.method === 'HEAD') {
    try {
      const body = await serveMemberFeed(getFirestore(), req.path, orgClock(ORG.timezone).today);
      if (body === null) { res.status(404).type('text/plain').send('Not found'); return; }
      res.set('Cache-Control', FEED_CACHE_CONTROL);
      res.set('Content-Type', 'text/calendar; charset=utf-8');
      res.set('Content-Disposition', 'inline; filename="calendar.ics"');
      res.status(200).send(body);
    } catch (err) {
      // Not a 404, which can make a calendar app drop the calendar.
      console.error('memberCalendar failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
      res.status(503).type('text/plain').send('Temporarily unavailable');
    }
    return;
  }
  const op: unknown = req.body?.op;
  if (req.method !== 'POST' || (op !== 'link' && op !== 'reset')) { refuse(405, 'That did not reach the Hub correctly.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, SIGNED_OUT); return; }
  try {
    const member = await signedInMember(idToken);
    let email = member?.email;
    if (member) {
      const personnelId = member.director.personnelId;
      if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/')) { refuse(404, 'Your sign-in is not tied to a player yet. Ask the office.'); return; }
      if (await ended(personnelId)) { res.status(403).json({ ok: false, message: PLAYER_ENDED, code: ROSTER_ENDED }); return; }
    } else {
      const staff = await getAuth().verifyIdToken(idToken).then(d => staffFromToken(d, loadDirector)).catch(() => null);
      // Making or resetting a link writes: the Executive Director changes nothing (#executive-view).
      if (staff?.director && viewOnlyEntry(staff.director)) { refuse(403, 'Your sign-in is view only, so it has no private calendar link. The calendar is in the Hub.'); return; }
      if (staff?.director && !isMemberEntry(staff.director)) email = staff.email;
    }
    if (!email) { refuse(401, SIGNED_OUT); return; }
    res.status(200).json({ ok: true, link: await linkFor(getFirestore(), email, op === 'reset'), player: !!member });
  } catch (err) {
    console.error('memberCalendar POST failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

/**
 * One of a signed-in player's own parts (#parts-guard). POST JSON { path },
 * Bearer token. The same member test as memberHome; the person is the
 * entry's `personnelId`, never anything the caller sends. Answers the PDF's
 * bytes (application/pdf), or { ok: false, message } when the path is not
 * theirs by partAllowed() (servePart in memberPart.ts). Staff open parts
 * straight from Storage; this is only for members.
 */
export const memberPart = capped.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, SIGNED_OUT); return; }
  const member = await signedInMember(idToken);
  if (!member) { refuse(401, SIGNED_OUT); return; }
  const personnelId = member.director.personnelId;
  if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/') || personnelId.startsWith('staff:')) { refuse(404, 'Your sign-in is not tied to a player yet. Ask the office.'); return; }
  try {
    if (await ended(personnelId)) { res.status(403).json({ ok: false, message: PLAYER_ENDED, code: ROSTER_ENDED }); return; }
    // { path, grant: true }: no bytes. May this player write the part's Section
    // layer (#reader-layers)? The answer is also what puts them on, or takes
    // them off, the part's writers list (grantSectionWriter).
    if (req.body?.grant === true) {
      // The reader add-on read-only or off (#reader-addon): nobody is named a writer, and the rules refuse the write anyway.
      if ((ORG.features as { reader?: string }).reader !== 'on') { res.status(200).json({ ok: true, writer: false }); return; }
      const grant = await grantSectionWriter(getFirestore(), personnelId, req.body?.path, orgClock(ORG.timezone));
      if (grant.status !== 200) { refuse(grant.status, grant.message); return; }
      res.status(200).json({ ok: true, writer: grant.writer });
      return;
    }
    // { assign: { eventId, pieceId, label, ids } }: no bytes. A principal sets who plays one chair of the
    // section they lead on that concert (#principal-assign, assignChair), checked here on the Hub's own read.
    if (req.body?.assign !== undefined) {
      const done = await assignChair(getFirestore(), personnelId, req.body.assign, orgClock(ORG.timezone));
      if (done.status !== 200) { refuse(done.status, done.message); return; }
      res.status(200).json({ ok: true });
      return;
    }
    // { op: 'rehearsal', eventId }: no bytes. A conductor asks who is at a rehearsal of theirs (#rehearsal-panel): names
    // and chairs, only where their own podium contract covers it (rehearsalPlayers).
    if (req.body?.op === 'rehearsal') {
      const at = await rehearsalPlayers(getFirestore(), req.body?.eventId, orgClock(ORG.timezone), personnelId);
      if (at.status !== 200) { refuse(at.status, at.message); return; }
      res.status(200).set('Cache-Control', 'private, no-store').json({ ok: true, players: at.players });
      return;
    }
    // { path, handed: true }: no bytes. The reader's shared layers were refused on a copy this device kept:
    // check the part is theirs and note that it is, so the rules let them read its layers (noteHanded).
    if (req.body?.handed === true) {
      const noted = await noteHanded(getFirestore(), personnelId, req.body?.path, orgClock(ORG.timezone));
      if (noted.status !== 200) { refuse(noted.status, noted.message); return; }
      res.status(200).json({ ok: true });
      return;
    }
    // { path, pages: size }: the part's pages as pictures (#reader-page-images), behind the same guard as the part.
    if (req.body?.pages !== undefined) {
      const pics = await servePages(getFirestore(), getStorage().bucket(), personnelId, req.body?.path, req.body.pages, orgClock(ORG.timezone));
      if (pics.status !== 200) { refuse(pics.status, pics.message); return; }
      res.status(200).type('application/octet-stream').set('Cache-Control', 'private, no-store').send(pics.bytes);
      return;
    }
    const answer = await servePart(getFirestore(), getStorage().bucket(), personnelId, req.body?.path, orgClock(ORG.timezone));
    if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
    // Never in a browser cache: a part the page keeps is kept in IndexedDB on purpose, and a score to study (#study-scores) is kept nowhere.
    res.status(200).type('application/pdf').set('Cache-Control', 'private, no-store').send(answer.bytes);
  } catch (err) {
    console.error('memberPart failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

/**
 * Whose library is being asked about (#reader-library): a player (the member
 * test every function here uses, on an active roster row), or a staff account
 * of a role that owns a marks space. The owner id is the marks' own: the
 * entry's `personnelId`, or `staff:<uid>`; never anything the caller sends.
 */
async function libraryCaller(idToken: string): Promise<LibraryCaller | 'ended' | null> {
  // A player first, through signedInMember like every member function (their sign-in leaves its receipt).
  const member = await signedInMember(idToken);
  if (member) {
    // The account the entry is bound to IS this session's: both arms of the member test require it.
    const pid = member.director.personnelId, uid = member.director.boundUid;
    if (typeof pid !== 'string' || !pid || pid.includes('/') || pid.startsWith('staff:') || typeof uid !== 'string' || !uid) return null;
    const row = (await getFirestore().doc(`personnel/${pid}`).get()).data();
    return playerEnded(row) ? 'ended' : { owner: pid, uid, name: rosterName(row) };
  }
  const claims = await getAuth().verifyIdToken(idToken).catch(() => null);
  const staff = claims ? await staffFromToken(claims, loadDirector).catch(() => null) : null;
  if (!claims || !staff || !libraryStaff(staff.director)) return null;
  return { owner: `staff:${claims.uid}`, uid: claims.uid, name: officeName(staff.director?.name) };
}

/**
 * A signed-in member's own library (#reader-library, memberLibrary.ts;
 * docs/reader-library.md). POST JSON { op, ... }, Bearer token:
 *
 *   begin   { size, title, composer, tags, hire }   may I add this PDF? -> { fileId, path }
 *   commit  { fileId }                               it is uploaded: check it -> { sha256, size }
 *   delete  { fileId }                               the bytes, my marks on it, its record
 *   send    { fileId, email, marks }                 offer it to a colleague -> { message }
 *   accept  { offerId }                              take a piece sent to me -> { fileId }
 *   decline { offerId }
 *   audioBegin  { fileId, size, type }               may I attach this audio to my piece? -> { path, ticket }
 *   audioCommit { fileId, ticket }                   it is uploaded: check it -> { size }
 *   audioDelete { fileId }                           take the audio off the piece (read-only too, as a delete is)
 *   recBegin  { piece, title, kind, name, size, type }  may I keep this recording with this piece? -> { id, path }
 *             kind 'youtube' takes { video } and no size or type, and is done at once (#reader-recordings)
 *   recCommit { id }                                 it is uploaded: check it -> { size }
 *   recDelete { id }                                 its sound and its row (read-only too). Renaming is the owner's own write.
 *   recShare   { id, all: true } or { id, parts }    the office only (recordingShare.ts, #reader-share): share my recording with whoever
 *                                                    holds a part of its piece, or with these; the same call changes the choice
 *   recUnshare { id }                                stop sharing it
 *   shared      { piece }                            the recordings of this piece shared with my part -> { recordings }
 *   sharedSound { id, from }                         one of those, from this byte on. Answers the sound's bytes, not JSON.
 *   picture { id }                                   a picture on my marks is uploaded: take its download link off (#reader-pictures)
 *   calls   { eventId }                              the office only: who that concert calls, for the reader's Assign panel
 *                                                    (#office-assign, officeCalls.ts): names and seats, never a fee or a contact
 *   rehearsal { eventId }                            the office only: who is at that rehearsal, for the reader's Rehearsal panel
 *                                                    (#rehearsal-panel, officeCalls.ts): names and chairs, in score order
 *   print   { pieceId, paths }                       the office only: those parts of one piece as one PDF, with the marks sent on
 *                                                    their shared layers (sectionPrint.ts). Answers the PDF's bytes, not JSON.
 *
 * The bytes never pass through here: the app uploads to Storage on the
 * ticket `begin` wrote, and reads its own files back under the rules.
 */
export const memberLibrary = capped.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  // The library is the reader's (#reader-addon): none without it; read-only, only deleting what is yours.
  const may = libraryOp((ORG.features as { reader?: string }).reader, req.body?.op);
  if (may === 'off') { refuse(404, 'Not available.'); return; }
  if (may === 'locked') { refuse(403, 'The reader is read-only for this orchestra. You can open and delete your pieces, not add or change them.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, SIGNED_OUT); return; }
  try {
    const caller = await libraryCaller(idToken);
    if (caller === 'ended') { res.status(403).json({ ok: false, message: PLAYER_ENDED, code: ROSTER_ENDED }); return; }
    if (!caller) { refuse(401, SIGNED_OUT); return; }
    const db = getFirestore(), bucket = getStorage().bucket() as unknown as LibraryBucket;
    const body = (req.body ?? {}) as Record<string, unknown>;
    // The one op that answers a PDF, and the one only the office may ask (reader plan, Phase 6).
    if (body.op === 'print') {
      if (!caller.owner.startsWith('staff:')) { refuse(403, 'Only the office prints a batch of parts.'); return; }
      const batch = await sectionPrint(db, getStorage().bucket(), body.pieceId, body.paths);
      if (batch.status !== 200) { refuse(batch.status, batch.message); return; }
      res.status(200).type('application/pdf').send(Buffer.from(batch.pdf));
      return;
    }
    // A shared recording's sound, a piece at a time (#reader-share). Never in a browser's own cache.
    if (body.op === 'sharedSound') {
      const sound = await sharedSound(db, getStorage().bucket(), caller, body, orgClock(ORG.timezone));
      if (sound.status !== 200) { refuse(sound.status, sound.message); return; }
      res.status(200).type(sound.type).set('Cache-Control', 'private, no-store').send(sound.bytes);
      return;
    }
    const began = Date.now();
    const answer = body.op === 'begin' ? await libraryBegin(db, bucket, caller, body)
      : body.op === 'commit' ? await libraryCommit(db, bucket, caller, body.fileId)
      : body.op === 'delete' ? await libraryRemove(db, bucket, caller, body.fileId)
      : body.op === 'send' ? await librarySend(db, caller, body)
      : body.op === 'accept' ? await libraryAccept(db, bucket, caller, body.offerId)
      : body.op === 'decline' ? await libraryDecline(db, caller, body.offerId)
      : body.op === 'audioBegin' ? await audioBegin(db, bucket, caller, body)
      : body.op === 'audioCommit' ? await audioCommit(db, bucket, caller, body.fileId, body.ticket)
      : body.op === 'audioDelete' ? await audioRemove(db, bucket, caller, body.fileId)
      : body.op === 'recBegin' ? await recBegin(db, bucket, caller, body)
      : body.op === 'recCommit' ? await recCommit(db, bucket, caller, body.id)
      : body.op === 'recDelete' ? await recDelete(db, bucket, caller, body.id)
      : body.op === 'recShare' ? await recShare(db, caller, body)
      : body.op === 'recUnshare' ? await recUnshare(db, caller, body.id)
      : body.op === 'shared' ? await sharedWithMe(db, caller, body.piece, orgClock(ORG.timezone))
      // A picture on one's own marks (#reader-pictures), just uploaded: its download link taken off.
      : body.op === 'picture' ? await pictureCommit(bucket, caller, body.id)
      // Who a concert calls, for the reader's Assign panel (#office-assign): the office only, never a fee or a contact.
      : body.op === 'calls' ? (caller.owner.startsWith('staff:') ? await officeCalls(db, body.eventId) : { status: 403 as const, message: 'Only the office assigns parts here.' })
      // Who is at a rehearsal, for the reader's Rehearsal panel (#rehearsal-panel): the office here, its conductor through memberPart.
      : body.op === 'rehearsal' ? (caller.owner.startsWith('staff:') ? await rehearsalPlayers(db, body.eventId, orgClock(ORG.timezone)) : { status: 403 as const, message: 'Only the office asks this here.' })
      : { status: 400 as const, message: 'That did not reach the Hub correctly.' };
    // A send answers no sooner than SEND_FLOOR_MS, whoever the address is: how long it took says nothing about the roster.
    if (body.op === 'send') await new Promise(done => setTimeout(done, Math.max(0, SEND_FLOOR_MS - (Date.now() - began))));
    if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
    res.status(200).json({ ...answer, ok: true });
  } catch (err) {
    console.error('memberLibrary failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

/**
 * YouTube search for the reader (#reader-youtube, youtubeSearch.ts). POST
 * { op: 'search', words }, { op: 'video', video } or { op: 'titles', videos } with the Bearer token of
 * an active player or staff. Answers { ok: true, videos } or { ok: false,
 * message }.
 *
 * Exported only where the org's `features.youtube` is on: a secret that does
 * not exist fails the deploy of EVERY function, so YOUTUBE_API_KEY is made in
 * Secret Manager BEFORE this is first deployed. Off, this is undefined, which
 * the functions loader skips.
 */
export const youtubeSearch = (ORG.features as { youtube?: boolean }).youtube === true
  ? runWith({ maxInstances: MAX_INSTANCES, secrets: ['YOUTUBE_API_KEY'] }).https.onRequest(async (req, res) => {
    if (cors(req, res, 'Content-Type, Authorization')) return;
    const refuse = (status: number, message: string, code?: string) => { res.status(status).json({ ok: false, message, ...(code ? { code } : {}) }); };
    if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
    const idToken = bearer(req);
    if (!idToken) { refuse(401, SIGNED_OUT); return; }
    try {
      const caller = await libraryCaller(idToken);
      if (caller === 'ended') { refuse(403, PLAYER_ENDED, ROSTER_ENDED); return; }
      if (!caller) { refuse(401, SIGNED_OUT); return; }
      const answer = await youtube(getFirestore(), caller.owner, (req.body ?? {}) as Record<string, unknown>, { key: (process.env.YOUTUBE_API_KEY ?? '').trim(), now: Date.now(), fetch });
      if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
      res.status(200).json({ ok: true, videos: answer.videos });
    } catch (err) {
      console.error('youtubeSearch failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
      refuse(500, 'That did not work on our side. Try again in a moment.');
    }
  })
  : undefined;

/**
 * Staff replace a posted part (#part-replace). POST the PDF's bytes
 * (application/pdf), the part's Storage path in `X-Part-Path`, Bearer token
 * of an Owner or Admin. replacePart (partReplace.ts) writes the file over the
 * posted one and sets that part's sha256 on the piece. Answers
 * { ok: true, sha256 } or { ok: false, message }. With `X-Part-Add` instead
 * it adds a new part (#reader-addon, partAdd.ts) and answers { ok: true, path, sha256 }.
 * With `X-Part-Rename` and no body it changes a part's name (#part-rename,
 * partRename.ts) and answers { ok: true, label }.
 */
export const replacePart = capped.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization, X-Part-Path, X-Part-Add, X-Part-Rename')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  // Too large by its own header: refused before the body is looked at.
  if (Number(req.get('content-length') ?? 0) > MAX_PART_BYTES) { refuse(413, 'That file is over 9 MB, too large for players to open. Make it smaller and try again.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  const staff = await getAuth().verifyIdToken(idToken).then(d => staffFromToken(d, loadDirector)).catch(() => null);
  if (!staff) { refuse(401, 'Sign in again, then try.'); return; }
  const by = typeof staff.director?.name === 'string' && staff.director.name ? staff.director.name : 'Office';
  // Rename a part (#part-rename, partRename.ts): X-Part-Rename carries
  // encodeURIComponent(JSON { path, was, label }). The same people as Add a part.
  const renaming = req.get('X-Part-Rename');
  if (renaming !== undefined) {
    const roles = staff.director?.roles;
    if (!isStaffDoc(staff.director) && !(Array.isArray(roles) && roles.includes('librarian'))) { refuse(403, 'Only an Owner, Admin or Librarian can rename a part.'); return; }
    let input: unknown = null;
    try { input = renaming.length <= 4000 ? JSON.parse(decodeURIComponent(renaming)) : null; } catch { /* refused below */ }
    try {
      const answer = await renamePart(getFirestore(), input, by);
      if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
      res.status(200).json({ ok: true, label: answer.label });
    } catch (err) {
      console.error('renamePart failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
      refuse(500, 'That did not work on our side. Try again in a moment.');
    }
    return;
  }
  // Add a part (#reader-addon, partAdd.ts): X-Part-Add carries
  // encodeURIComponent(JSON { pieceId, label, rights }). An Owner, Admin or
  // Librarian, and only while the reader add-on is on.
  const adding = req.get('X-Part-Add');
  if (adding !== undefined) {
    if ((ORG.features as { reader?: string }).reader !== 'on') { refuse(404, 'Not available.'); return; }
    const roles = staff.director?.roles;
    if (!isStaffDoc(staff.director) && !(Array.isArray(roles) && roles.includes('librarian'))) { refuse(403, 'Only an Owner, Admin or Librarian can add a part.'); return; }
    let input: unknown = null;
    try { input = adding.length <= 4000 ? JSON.parse(decodeURIComponent(adding)) : null; } catch { /* refused below */ }
    try {
      const answer = await addPart(getFirestore(), getStorage().bucket(), input, (req as { rawBody?: Buffer }).rawBody, by, orgClock(ORG.timezone).today);
      if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
      res.status(200).json({ ok: true, path: answer.path, sha256: answer.sha256 });
    } catch (err) {
      if ((err as { code?: unknown } | null)?.code === 'hub/busy') { refuse(409, 'Someone else is posting this part right now. Try again in a moment.'); return; }
      console.error('addPart failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
      refuse(500, 'That did not work on our side. Try again in a moment.');
    }
    return;
  }
  if (!isStaffDoc(staff.director)) { refuse(403, 'Only an Owner or Admin can replace a part.'); return; }
  try {
    const answer = await swapPart(getFirestore(), getStorage().bucket(), req.get('X-Part-Path'), (req as { rawBody?: Buffer }).rawBody, by, orgClock(ORG.timezone).today);
    if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
    res.status(200).json({ ok: true, sha256: answer.sha256 });
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code === 'hub/busy') { refuse(409, 'Someone else is replacing this part right now. Try again in a moment.'); return; }
    // The file may be changed and its card not: the one way a part could change with no line in the history.
    await getFirestore().collection('activityLog').add({ email: staff.email, role: 'director', action: 'part.replace', detail: String(req.get('X-Part-Path')).split('/').slice(-1)[0], at: Date.now() }).catch(() => { /* the answer matters more */ });
    console.error('replacePart failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

/**
 * A signed-in player accepts one of their own contracts (#contract-accept).
 * POST JSON { contractId, seen }, Bearer token. The same member test as
 * memberHome; the person is the entry's `personnelId` and the address is the
 * sign-in's, never anything the caller sends. acceptContract
 * (memberContractAccept.ts) signs it in one transaction, only while it is
 * theirs, Sent, with an agreement, and reads as `seen` says it did. Answers
 * { ok: true, signedAt }, or { ok: false, message } (409: it changed).
 */
export const memberContractAccept = capped.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, SIGNED_OUT); return; }
  const member = await signedInMember(idToken);
  if (!member) { refuse(401, SIGNED_OUT); return; }
  const personnelId = member.director.personnelId;
  if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/')) { refuse(404, 'Your sign-in is not tied to a player yet. Ask the office.'); return; }
  try {
    if (await ended(personnelId)) { res.status(403).json({ ok: false, message: PLAYER_ENDED, code: ROSTER_ENDED }); return; }
    const answer = await acceptContract(getFirestore(), personnelId, member.email, req.body);
    if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
    res.status(200).json({ ok: true, signedAt: answer.signedAt });
  } catch (err) {
    console.error('memberContractAccept failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});
