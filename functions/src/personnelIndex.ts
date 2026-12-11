/**
 * The Cloud Functions a PERSONNEL org deploys (#functions-per-org, AISO).
 *
 * The school builds and deploys `index.ts` to `nwsa-hub`, exactly as before:
 * `npm run build` and deploy-functions.yml are untouched, and nothing here is
 * in the school's bundle. A personnel org builds THIS file instead, with its
 * own org config swapped in for the school's (build-org.mjs), and deploys
 * every function it exports, so there is no second hand-kept list to drift:
 *
 *   bindGoogle      the Google tie (#google-binding). Storage refuses every
 *                   staff upload until it has made the person's record, so
 *                   uploads need it. index.ts's handler, over
 *                   playerBindingStore: a player's tie keeps their password
 *                   record (playerBinding.ts).
 *   passwordSetup   a player's invitation and own password (#member-sign-in).
 *   memberHome      a player's own roster row, contracts, payments and extra seats, as a
 *                   projection (src/shared/memberView.ts).
 *   memberPart      one of a player's own parts, as bytes (memberPart.ts):
 *                   Storage members/parts/** is staff-only (#parts-guard).
 *   memberContractAccept  a player accepts their own Sent contract
 *                   (memberContractAccept.ts, #contract-accept).
 *   memberMailSend / memberMailStatus / officeMessageSent / memberRequestFiled
 *                   tracked broadcasts, their delivery status, the office
 *                   threads, and the office's alert when a player writes or
 *                   files a request (memberMessages.ts, #messages).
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
 *   pushOnEventChange / pushTestAlert  phone alerts for same-day changes
 *                   (#push), re-exported unchanged from index.ts.
 *
 * Nothing else in index.ts is exported here: the feeds, check-in, tallies,
 * student mail and the drafter are the school's.
 */
import { https, firestore, runWith } from 'firebase-functions/v1';
import { pushAll, linkChanged, ring, stamp } from './sheetPush.ts';
import { tallyConcerts } from './equipmentTally.ts';
import { PASS_TIMEOUT_S, doorbell, runKick } from './sheetDoorbell.ts';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getAppCheck } from 'firebase-admin/app-check';
import { getStorage } from 'firebase-admin/storage';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { ALLOWED_ORIGIN } from './lessonsFeed.ts';
import { staffFromToken } from './staffToken.ts';
import { memberFromToken, memberLoginReceipt, playerEnded, PLAYER_ENDED } from './memberToken.ts';
import { callerAddress, completeSetup, requestSetup, staffSendLink, type RequestOutcome } from './passwordSetup.ts';
import { passwordSetupStore } from './passwordSetupStore.ts';
import { memberView, orgClock } from '../../src/shared/memberView.ts';
import { principalRows, servePart } from './memberPart.ts';
import { acceptContract } from './memberContractAccept.ts';
import { bindGoogle as runBindGoogle, type BindClaims } from './googleBinding.ts';
import { googleBindingStore, verifyGoogleLive } from './googleBindingStore.ts';
import { playerBindingStore } from './playerBinding.ts';

// index.ts calls initializeApp() as it loads; re-exporting from it does that.
// Phone alerts (#push). The staff panel shows on every org with
// googleConfirm, AISO included, so these must ship here too: without them
// "Send a test alert" hit a 404 and no change alert was ever sent (Dec 2026).
export { pushOnEventChange, pushTestAlert } from './index.ts';
// Messages to players (#messages): tracked broadcasts, office threads, and
// the office's own alert when a player writes or files a request.
export { memberMailSend, memberMailStatus, officeMessageSent, memberRequestFiled } from './memberMessages.ts';

// Hub ⇄ Google Sheet tabs (#aiso-personnel steps 3 and 4, sheetPush.ts): only
// tabs registered in sheetLinks sync. Any write to the paid roster runs a pass
// for every registered tab, except a write a pass made itself (its echo); a
// registry write runs its own tab, unless all it did was stamp the status line
// (ours). The sheet's side rings `sheetEdited` below.
const rosterWrite = (path: string) => firestore.document(path).onWrite(change =>
  pushAll(getFirestore(), {
    path: (change.after.exists ? change.after : change.before).ref.path,
    stamp: change.after.exists && change.after.updateTime ? stamp(change.after.updateTime) : 'deleted',
  }));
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
export const equipmentTallyEvents = firestore.document('events/{id}').onWrite((change, ctx) =>
  change.after.exists ? tallyConcerts(getFirestore(), ctx.params.id) : null);
export const sheetPushLink = firestore.document('sheetLinks/{id}').onWrite((change, ctx) =>
  linkChanged(getFirestore(), ctx.params.id, change.before.data(), change.after.data()));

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
export const sheetEdited = https.onRequest(async (req, res) => {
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
  return runKick(db, ctx.params.key, change.after.data(), (id, tab) => ring(db, id, tab));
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
async function signedInMember(idToken: string) {
  const claims = await getAuth().verifyIdToken(idToken).catch(() => null);
  const member = claims ? await memberFromToken(claims, loadDirector).catch(() => null) : null;
  const receipt = member && memberLoginReceipt(claims!, member);
  if (receipt && !receipted.has(receipt.id)) {
    await getFirestore().doc(`loginEvents/${receipt.id}`).create(receipt.data).catch(() => { /* already there, or best effort */ });
    receipted.add(receipt.id);
  }
  return member;
}
/** The player's own roster row is gone or Inactive (playerEnded, #roster-ended). */
const ended = async (personnelId: string) => playerEnded((await getFirestore().doc(`personnel/${personnelId}`).get()).data());
const isStaffDoc = (d: Record<string, unknown> | undefined) =>
  !!d && (Array.isArray(d.roles)
    ? (d.roles as unknown[]).some(r => r === 'owner' || r === 'director')
    : (d.role ?? 'director') === 'owner' || (d.role ?? 'director') === 'director');

/**
 * Tie a listed person to their own Google account (#google-binding): the
 * school's bindGoogle (index.ts), the same steps in the same order, over
 * playerBindingStore, so a player's tie leaves their `passwordSet` as it was
 * (playerBinding.ts). Answers { ok: true, status } with one of: bound,
 * again, not-listed, mismatch, other-account.
 */
export const bindGoogle = https.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  // Opened in a browser, this line is how the Owner can tell the function is there.
  if (req.method !== 'POST') { refuse(405, 'The Hub sign-in helper is here. It only answers the Hub itself.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  let claims: BindClaims;
  try {
    claims = await getAuth().verifyIdToken(idToken);
  } catch {
    refuse(401, 'Sign in again, then try.');
    return;
  }
  try {
    const db = getFirestore();
    const status = await runBindGoogle(playerBindingStore(db, googleBindingStore(db, getAuth(), verifyGoogleLive)), claims, req.body?.googleIdToken);
    res.status(200).json({ ok: true, status });
  } catch (err) {
    // The code only: never the address or the token.
    console.error('bindGoogle failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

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
export const passwordSetup = https.onRequest(async (req, res) => {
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
    if (!isStaffDoc(staff.director)) { refuse(403, 'Only an Owner or Director can invite.'); return; }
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
 * Answers { ok: true, view } (src/shared/memberView.ts). Here, in memberPart
 * and in memberContractAccept, a player whose roster row is gone or Inactive
 * gets 403 and nothing else (playerEnded in memberToken.ts, #roster-ended).
 */
export const memberHome = https.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  const member = await signedInMember(idToken);
  if (!member) { refuse(401, 'Sign in again, then try.'); return; }
  const personnelId = member.director.personnelId;
  if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/')) { refuse(404, 'Your sign-in is not tied to a player yet. Ask the office.'); return; }
  try {
    if (await ended(personnelId)) { refuse(403, PLAYER_ENDED); return; }
    const db = getFirestore();
    const [person, contact, contracts, payments, concerts] = await Promise.all([
      db.doc(`personnel/${personnelId}`).get(),
      db.doc(`personnelContacts/${personnelId}`).get(),
      db.collection('contracts').where('personnelId', '==', personnelId).get(),
      db.collection('payments').where('personnelId', '==', personnelId).get(),
      // Their extra seats (#doubling). memberView keeps only this player's own
      // doubles; the member still has no read on concertPersonnel.
      // ponytail: whole collection (a season is a few dozen docs); scope by
      // date if it ever grows past a few hundred.
      db.collection('concertPersonnel').get(),
    ]);
    const docs = (q: typeof contracts) => q.docs.map(d => ({ id: d.id, data: d.data() }));
    // The concerts' principals' roster rows (#section-principal), read as
    // memberPart reads them (principalRows), so the page and the part agree.
    const view = memberView(personnelId, person.data(), contact.data(), docs(contracts), docs(payments), docs(concerts),
      await principalRows(db, concerts.docs, personnelId));
    res.status(200).json({ ok: true, view });
  } catch (err) {
    console.error('memberHome failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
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
export const memberPart = https.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  const member = await signedInMember(idToken);
  if (!member) { refuse(401, 'Sign in again, then try.'); return; }
  const personnelId = member.director.personnelId;
  if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/')) { refuse(404, 'Your sign-in is not tied to a player yet. Ask the office.'); return; }
  try {
    if (await ended(personnelId)) { refuse(403, PLAYER_ENDED); return; }
    const answer = await servePart(getFirestore(), getStorage().bucket(), personnelId, req.body?.path, orgClock(ORG.timezone));
    if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
    res.status(200).type('application/pdf').send(answer.bytes);
  } catch (err) {
    console.error('memberPart failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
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
export const memberContractAccept = https.onRequest(async (req, res) => {
  if (cors(req, res, 'Content-Type, Authorization')) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (!(ORG.features as { personnel?: boolean }).personnel) { refuse(404, 'Not available.'); return; }
  if (req.method !== 'POST') { refuse(405, 'That did not reach the Hub correctly.'); return; }
  const idToken = bearer(req);
  if (!idToken) { refuse(401, 'Sign in again, then try.'); return; }
  const member = await signedInMember(idToken);
  if (!member) { refuse(401, 'Sign in again, then try.'); return; }
  const personnelId = member.director.personnelId;
  if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/')) { refuse(404, 'Your sign-in is not tied to a player yet. Ask the office.'); return; }
  try {
    if (await ended(personnelId)) { refuse(403, PLAYER_ENDED); return; }
    const answer = await acceptContract(getFirestore(), personnelId, member.email, req.body);
    if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
    res.status(200).json({ ok: true, signedAt: answer.signedAt });
  } catch (err) {
    console.error('memberContractAccept failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});
