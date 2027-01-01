/**
 * The triggers behind messages to players (#messages, personnel orgs, W3b).
 * Pure logic is in memberMail.ts; this file is the reads and writes.
 *
 *   memberMailSend      a staff REQUEST in `memberMailQueue` -> the message in
 *                       each player's own thread (`threads/<id>/messages/
 *                       <queueId>`) and a per-player row in
 *                       `memberMailQueue/<id>/to/<personnelId>`. Only if the
 *                       sender ticked the box, one `mail` doc per player too
 *                       (`mail/<queueId>_<personnelId>`): a ping. Both are
 *                       create()d, so a retry cannot send twice. An
 *                       announcement's email (`postId`) is mail only.
 *   memberMailStatus    the Trigger Email extension's verdict on that `mail`
 *                       doc -> sent / failed on the per-player row, and the
 *                       request's sent and failed counts (the school's
 *                       mailStatusWriteback, for this collection; it is NOT
 *                       touched or reused, so the school bundle is unchanged).
 *   officeMessageSent   a new message in a player's thread -> the thread's
 *                       summary (what the inbox lists) and, only if the
 *                       writer ticked the box, an email with no message text:
 *                       to the player for an office message, to the office's
 *                       own inbox (ORG.contactEmail) for a player's message.
 *   memberRequestFiled  a player's new request (a part, an app issue) -> the
 *                       same office email, on the same tick. A sick notice
 *                       (`kind: 'sick'`, #sick-notice) emails with no tick.
 *   memberContractMail  a person in the Hub makes a contract Sent, changes a
 *                       Sent one in what the player sees, or voids one they
 *                       were sent -> "your contract is ready / was updated /
 *                       was withdrawn", with no contract text and no amounts
 *                       (#contract-mail). Never from the sheet.
 *
 * NO EMAIL WITHOUT A TICK (#email-opt-in): `asksEmail()` is asked before every
 * mail here but the contract's and a player's sick notice. A doc with no
 * `email`, from an old app copy, sends none.
 *
 * The office's email goes at most every two hours per player (a sick notice
 * always goes, once), messages and
 * requests together: one stamp per player (`officeAlerts/{personnelId}`, no
 * rule matches it), claimed in a transaction.
 *
 * Every mail here counts on the Hub's ONE daily count, which the invitations
 * and password links (passwordSetup) count on too: broadcasts, nudges and
 * contract emails stop at MAIL_LINE.broadcast, the office's alerts at
 * MAIL_LINE.office, and the top of the day is kept for invitations
 * (memberMail.ts).
 *
 * Every send is a ticked box or a contract a person moved: nothing here fires
 * from a plain save. Logged by error code only, never rethrown: a retried
 * trigger is a player receiving a message twice.
 */
import { firestore, runWith } from 'firebase-functions/v1';
import { FieldValue, getFirestore, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { displayName } from '../../src/shared/personName.ts';
import { MEMBER_CONTRACT_STATUSES, contractLabel, contractNotice } from '../../src/shared/memberView.ts';
import { playersCalled } from '../../src/director/personnel/personnelOrder.ts';
import { sectionDoublers } from '../../src/director/personnel/doubling.ts';
import type { CalendarEvent } from '../../src/director/types.ts';
import { mailVerdict } from './mailStatus.ts';
import { playerEnded } from './memberToken.ts';
import { alertDuePosts } from './announcementPush.ts';
import { alertOfficeDevices } from './officePush.ts';
import { callWindow, nextDoubles } from './rosterReach.ts';
import {
  DAILY_CAP, MAIL_LINE, NOT_TICKED_WORDS, OLD_COPY_WORDS, RECORD_TTL_MS, SEND_LATE_LIMIT_MS, asksEmail, isSickNotice, broadcastText, buildBroadcastMail, buildContractMail, buildNudgeMail, buildOfficeAlertMail, capDay, dailyLimitWords, errCode,
  greetingName, hubLink, isDocId, isStaffEntry, memberMailError, nudgeDue, parseRequest, pingLimitWords, planRecipients, preview, signsInMember, withinCap,
  type BroadcastRequest, type OfficeAlertKind,
} from './memberMail.ts';

const ALREADY_EXISTS = 6;
const expireIn = (ms: number) => new Date(Date.now() + ms);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Take `n` broadcasts or nudges out of today's count, below their line, or say there is not room. */
async function takeCap(db: Firestore, n: number): Promise<boolean> {
  const ref = db.doc(`memberMailCaps/${capDay(Date.now())}`);
  return db.runTransaction(async tx => {
    const used = Number((await tx.get(ref)).get('count') ?? 0);
    const next = withinCap(used, n, MAIL_LINE.broadcast);
    if (next === null) return false;
    tx.set(ref, { count: next, expireAt: expireIn(3 * 86_400_000) });
    return true;
  });
}

/**
 * Queue one email at most every two hours per stamp: the claim on `stampRef`
 * (nudgeDue), the mail's place on the day's ONE count below `line`, and the
 * `mail` doc itself, read once and written in ONE transaction. All or nothing,
 * so a claimed place is always a queued email, and a retried trigger finds
 * its mail and sends nothing twice. The office's alerts and the contract
 * emails both queue through it; there is no other copy of this step. A null
 * `stampRef` waits for nothing: once per `mailRef` is its only limit.
 */
async function queueThrottled(db: Firestore, a: { stampRef: DocumentReference | null; mailRef: DocumentReference; mail: object; line: number; now: number }): Promise<boolean> {
  const capRef = db.doc(`memberMailCaps/${capDay(a.now)}`);
  return db.runTransaction(async tx => {
    const [cap, queued, stamp] = await tx.getAll(capRef, a.mailRef, ...(a.stampRef ? [a.stampRef] : []));
    const next = withinCap(Number(cap.get('count') ?? 0), 1, a.line);
    if (queued.exists || !nudgeDue(stamp?.get('at'), a.now) || next === null) return false;
    tx.set(capRef, { count: next, expireAt: expireIn(3 * 86_400_000) });
    if (a.stampRef) tx.set(a.stampRef, { at: a.now, expireAt: expireIn(86_400_000) });
    tx.set(a.mailRef, a.mail);
    return true;
  });
}

/**
 * One email to the office's own inbox saying a player wrote or asked, with no
 * text. One stamp per player (`officeAlerts/{personnelId}`, server only),
 * shared by messages and requests, up to MAIL_LINE.office (queueThrottled).
 * At most one alert per player every two hours, however many arrive at once.
 * A sick notice takes no stamp, so a message an hour ago cannot hold it back,
 * and may use the whole day's count: once per notice, by its mail's id.
 */
async function alertOffice(db: Firestore, personnelId: string, mailId: string, person: Record<string, unknown>, kind: OfficeAlertKind, now: number, call?: string): Promise<boolean> {
  const to = String(ORG.contactEmail ?? '').trim();
  if (!EMAIL_RE.test(to)) return false;
  const mail = buildOfficeAlertMail({
    to, playerName: displayName(String(person.name ?? '')), kind, appName: ORG.appName,
    url: hubLink(ORG.publicUrl, kind === 'message' ? 'messages' : 'requests'), now, call,
  });
  const sick = kind === 'sick';
  return queueThrottled(db, { stampRef: sick ? null : db.doc(`officeAlerts/${personnelId}`), mailRef: db.doc(`mail/${mailId}`), mail, line: sick ? DAILY_CAP : MAIL_LINE.office, now });
}

async function refuse(ref: FirebaseFirestore.DocumentReference, reason: string) {
  await ref.update({ status: 'refused', reason, processedAt: Date.now(), expireAt: expireIn(RECORD_TTL_MS) });
}

/**
 * Who a request reaches past the roster's own fields: a call's players
 * (`playersCalled`, the player page's answer, subs included), or a section's
 * extra seats on the next concert (#doubling), and the call's name for the
 * email's audience line. null when the call is gone.
 */
async function reachBeyondRoster(db: Firestore, req: BroadcastRequest): Promise<{ also: Set<string>; callName?: string } | null> {
  if (req.audience === 'call') {
    const ev = await db.doc(`events/${req.eventId}`).get();
    if (!ev.exists) return null;
    const call = { id: ev.id, ...ev.data() } as CalendarEvent;
    const evs = (await callWindow(db)).filter(e => e.id !== call.id);
    const contracts = (await db.collection('contracts').where('status', 'in', [...MEMBER_CONTRACT_STATUSES]).get()).docs.map(d => d.data());
    return { also: playersCalled(contracts, call, [...evs, call]), callName: contractLabel({ eventIds: [call.id] }, [call]) };
  }
  if (req.audience === 'section') {
    return { also: sectionDoublers(await nextDoubles(db, await callWindow(db)), req.section ?? '') };
  }
  return { also: new Set() };
}

export const memberMailSend = firestore
  .document('memberMailQueue/{queueId}')
  .onCreate(async (snap, ctx) => {
    // A message with a send time waits for memberMailScheduled (#send-later).
    if (snap.get('sendAt') !== undefined) return;
    await deliver(getFirestore(), snap.ref, ctx.params.queueId as string, snap.data());
  });

/** create(), where a doc already there is a retry's own work and no error. */
async function createOnce(ref: DocumentReference, data: object) {
  try { await ref.create(data); }
  catch (e) { if ((e as { code?: unknown } | null)?.code !== ALREADY_EXISTS) throw e; }
}

/**
 * One request to its players: the plan from the stored roster, then the
 * message in every chosen player's thread, whether or not they have an email.
 * Only with the box ticked (`req.email`) is anyone emailed: every place on
 * the day's count is taken before the first mail (all of it or none), and
 * with no room the message still lands on the Hub and `reason` says nobody
 * was emailed. An announcement's email (`postId`) is the post's own words by
 * mail and never a thread line. The plan, every thread line and every row
 * land in ONE batch, before any mail: a message reaches every player or none,
 * and a trigger delivered twice finds them there and stops. Run at the press,
 * or at a scheduled message's time by sendDue, so a scheduled message meets
 * the count of the day it goes out on.
 */
async function deliver(db: Firestore, ref: DocumentReference, queueId: string, data: unknown) {
  try {
    const req = parseRequest(data);
    if (!req || !isDocId(queueId)) { await refuse(ref, 'That request was not valid.'); return; }

    // An app copy from before the box (#email-opt-in) never emails. Its screen
    // promised an email, so what it sends now is refused in words Sent shows;
    // a message it had already scheduled still lands on the Hub at its time.
    // A scheduled post's email is known by its id (postMailId in officeCore).
    const raw = data as { email?: unknown; sendAt?: unknown };
    if (typeof raw.email !== 'boolean' && (raw.sendAt === undefined || queueId.startsWith('ann_'))) { await refuse(ref, OLD_COPY_WORDS); return; }
    if (req.postId && !req.email) { await refuse(ref, NOT_TICKED_WORDS); return; }

    // Sender: an Owner or Admin who exists, read from the entry, not trusted from the doc.
    const sender = (await db.doc(`directors/${req.byEmail}`).get()).data();
    if (!isStaffEntry(sender)) { await refuse(ref, 'Only an Owner or Admin can send to players.'); return; }

    if ((await ref.get()).get('processedAt') !== undefined) return; // the same trigger, delivered again

    const reach = await reachBeyondRoster(db, req);
    if (!reach) { await refuse(ref, 'That call is no longer on the calendar. Nothing was sent.'); return; }
    const people = (await db.collection('personnel').get()).docs.map(d => ({ id: d.id, data: d.data() }));
    // One read of every contact in the audience. A person request reads one.
    const contacts = new Map<string, unknown>();
    const wanted = req.audience === 'person' ? people.filter(p => p.id === req.personnelId) : people;
    if (wanted.length) {
      for (const c of await db.getAll(...wanted.map(p => db.doc(`personnelContacts/${p.id}`)))) contacts.set(c.id, c.get('email'));
    }
    const plan = planRecipients(req, people, id => contacts.get(id), reach.also);
    if (plan.send.length === 0 && plan.skipped.length === 0) { await refuse(ref, 'Nobody on the roster matched.'); return; }
    const wantsMail = req.email && plan.send.length > 0;
    const mails = wantsMail && await takeCap(db, plan.send.length);
    if (wantsMail && !mails && req.postId) {
      await refuse(ref, dailyLimitWords(Date.now(), ORG.timezone));
      return;
    }

    const now = Date.now();
    const senderName = typeof sender?.name === 'string' ? sender.name : '';
    const byId = new Map(people.map(p => [p.id, p.data]));
    const chosen = [...plan.send, ...plan.skipped, ...plan.shared];
    const expireAt = expireIn(RECORD_TTL_MS);
    const called = (id: string, name: string) => greetingName(byId.get(id) ?? {}) || name;
    // The plan, its counts (sent and failed at 0) and each player's row are
    // written BEFORE any mail: a verdict can land within seconds, and
    // memberMailStatus adds to the counts and the row it finds.
    const batch = db.batch();
    batch.update(ref, {
      status: 'queued', processedAt: now, expireAt,
      counts: mails || req.postId
        ? { send: plan.send.length, noAddress: plan.skipped.length, shared: plan.shared.length, sent: 0, failed: 0, ...(req.postId ? {} : { hub: chosen.length }) }
        : { send: 0, noAddress: 0, shared: 0, sent: 0, failed: 0, hub: chosen.length },
      ...(wantsMail && !mails ? { reason: pingLimitWords(now, ORG.timezone) } : {}),
    });
    const row = (id: string, data: object) => batch.create(ref.collection('to').doc(id), { ...data, updatedAt: now, expireAt });
    if (!req.postId) {
      for (const s of chosen) {
        batch.create(db.doc(`threads/${s.personnelId}/messages/${queueId}`), {
          from: 'staff', text: broadcastText(req, called(s.personnelId, s.name), reach.callName), at: now,
          byEmail: req.byEmail, byName: senderName.slice(0, 120) || 'The office', broadcastId: queueId,
        });
      }
    }
    if (mails) {
      for (const s of plan.send) row(s.personnelId, { name: s.name, state: 'queued' });
      for (const s of plan.skipped) row(s.personnelId, { name: s.name, state: 'no-address' });
      for (const s of plan.shared) row(s.personnelId, { name: s.name, state: 'shared', with: s.with });
    } else {
      for (const s of chosen) row(s.personnelId, { name: s.name, state: 'hub' });
    }
    await batch.commit();
    if (!mails) return;
    for (const s of plan.send) {
      const to = { to: s.to, recipientName: called(s.personnelId, s.name), orgName: ORG.orgFullName, now };
      const mail = req.postId
        ? buildBroadcastMail({ ...to, req, queueId, personnelId: s.personnelId, senderName, callName: reach.callName })
        : { ...buildNudgeMail({ ...to, url: hubLink(ORG.publicUrl) }), memberMail: { queueId, personnelId: s.personnelId } };
      await createOnce(db.doc(`mail/${queueId}_${s.personnelId}`), mail);
    }
  } catch (err) {
    console.error('memberMailSend failed:', errCode(err));
  }
}

/**
 * Send later (#send-later): every message whose time has come, in the last
 * SEND_LATE_LIMIT_MS, that nothing has claimed. A message is claimed in a
 * transaction (no status -> 'sending'), the same doc a Cancel deletes, so a
 * message is cancelled or sent, never both, and two sweeps never send one
 * twice. One older than the window is never sent: Sent reads it as not sent.
 */
export async function sendDue(db: Firestore, now: number): Promise<number> {
  const due = await db.collection('memberMailQueue')
    .where('sendAt', '<=', now).where('sendAt', '>', now - SEND_LATE_LIMIT_MS).get();
  let sent = 0;
  for (const d of due.docs) {
    if (d.get('status') !== undefined) continue;
    const claimed = await db.runTransaction(async tx => {
      const cur = await tx.get(d.ref);
      if (!cur.exists || cur.get('status') !== undefined) return null;
      tx.update(d.ref, { status: 'sending' });
      return cur.data() ?? null;
    });
    if (!claimed) continue;
    await deliver(db, d.ref, d.id, claimed);
    sent++;
  }
  return sent;
}

/**
 * The minute's sweep for messages to players set to send later, and for the
 * phone alerts of announcements set to go up later (announcementPush.ts). One at a time.
 * Exported only while the org's `features.sendLater` is on: a scheduled
 * function in a deploy fails EVERY function unless Cloud Scheduler is on in
 * the project and the deploying account may use it (#385). Off, this is
 * undefined, which the functions loader skips.
 */
export const memberMailScheduled = (ORG.features as { sendLater?: boolean }).sendLater === true
  ? runWith({ maxInstances: 1, timeoutSeconds: 300 }).pubsub
    .schedule('every 1 minutes')
    .onRun(async () => {
      // Announcements whose post time has come alert phones here too
      // (#announce-push), first: a full day's mail must not hold them up.
      try { await alertDuePosts(getFirestore(), Date.now()); }
      catch (err) { console.error('alertDuePosts failed:', errCode(err)); }
      try { await sendDue(getFirestore(), Date.now()); }
      catch (err) { console.error('memberMailScheduled failed:', errCode(err)); }
    })
  : undefined;

export const memberMailStatus = firestore
  .document('mail/{mailId}')
  .onUpdate(async change => {
    const delivery = change.after.data()?.delivery as { error?: unknown } | undefined;
    const verdict = mailVerdict(delivery);
    if (!verdict) return;
    const before = mailVerdict(change.before.data()?.delivery);
    if (before && before.sent === verdict.sent && before.error === verdict.error) return;
    const mm = change.after.data()?.memberMail as { queueId?: unknown; personnelId?: unknown } | undefined;
    if (!mm || !isDocId(mm.queueId) || !isDocId(mm.personnelId)) return; // not a broadcast: nothing claims it
    try {
      const db = getFirestore();
      const error = verdict.sent ? FieldValue.delete() : memberMailError(typeof delivery?.error === 'string' ? delivery.error : String(delivery?.error ?? ''));
      await db.doc(`memberMailQueue/${mm.queueId}/to/${mm.personnelId}`)
        .update({ state: verdict.sent ? 'sent' : 'failed', error, updatedAt: Date.now() })
        .catch(() => {}); // the Sent row may have expired since
      // The request's own tally, so its Sent line says what arrived without opening it.
      if (before?.sent === verdict.sent) return;
      await db.doc(`memberMailQueue/${mm.queueId}`).update({
        [`counts.${verdict.sent ? 'sent' : 'failed'}`]: FieldValue.increment(1),
        ...(before ? { [`counts.${before.sent ? 'sent' : 'failed'}`]: FieldValue.increment(-1) } : {}),
      }).catch(() => {});
    } catch (err) {
      console.error('memberMailStatus failed:', errCode(err));
    }
  });

export const officeMessageSent = firestore
  .document('threads/{personnelId}/messages/{messageId}')
  .onCreate(async (snap, ctx) => {
    try {
      const db = getFirestore();
      const personnelId = ctx.params.personnelId as string;
      const m = snap.data() as { from?: unknown; text?: unknown; contractId?: unknown; broadcastId?: unknown; email?: unknown };
      if (!isDocId(personnelId) || (m.from !== 'member' && m.from !== 'staff') || typeof m.text !== 'string') return;
      const now = Date.now();
      const person = (await db.doc(`personnel/${personnelId}`).get()).data() ?? {};
      const threadRef = db.doc(`threads/${personnelId}`);
      const who = { personnelId, name: String(person.name ?? '').slice(0, 120) };
      const last = { lastAt: now, lastFrom: m.from, lastText: preview(m.text) };
      // A message to many (`broadcastId`, server only) is new to the player and
      // no turn in the conversation: `broadcastAt` moves, and the last message
      // stays, so it never hides a player's message the office has not read.
      // A thread that holds nothing else moves both; the two being equal is how
      // the office's inbox leaves it out (officeCore onlyBroadcasts).
      if (m.broadcastId !== undefined) {
        await db.runTransaction(async tx => {
          const t = (await tx.get(threadRef)).data();
          const only = !t || t.lastAt === t.broadcastAt;
          tx.set(threadRef, { ...who, broadcastAt: now, ...(only ? last : {}), ...(t ? {} : { createdAt: now }) }, { merge: true });
        });
        return;
      }
      const thread = (await threadRef.get()).data();
      await threadRef.set({ ...who, ...last, ...(thread ? {} : { createdAt: now }) }, { merge: true });
      // The office's own devices hear every player's message, ticked or not (#office-push).
      if (m.from === 'member') await alertOfficeDevices(db, { key: `msg_${personnelId}_${snap.id}`, tag: `office-thread-${personnelId}`, kind: 'message', playerName: displayName(who.name) });
      // The writer did not tick the box: nobody is emailed (#email-opt-in).
      if (!asksEmail(m)) return;
      if (m.from === 'member') {
        await alertOffice(db, personnelId, `office_${personnelId}_${snap.id}`, person, 'message', now);
        return;
      }
      // Mark sent's line about a contract: the contract's own email tells them (memberContractMail).
      if (m.contractId !== undefined) return;

      // Ping only a player who can actually open the Hub: a member entry with a password set.
      const entries = await db.collection('directors').where('personnelId', '==', personnelId).limit(5).get();
      if (!signsInMember(entries.docs.map(d => d.data()))) return;
      const to = String((await db.doc(`personnelContacts/${personnelId}`).get()).get('email') ?? '').trim();
      if (!EMAIL_RE.test(to) || !(await takeCap(db, 1))) return;
      const mail = buildNudgeMail({ to, recipientName: greetingName(person) || 'there', orgName: ORG.orgFullName, url: hubLink(ORG.publicUrl), now });
      await createOnce(db.doc(`mail/nudge_${personnelId}_${snap.id}`), mail);
    } catch (err) {
      console.error('officeMessageSent failed:', errCode(err));
    }
  });

export const memberRequestFiled = firestore
  .document('memberRequests/{requestId}')
  .onCreate(async (snap, ctx) => {
    try {
      const db = getFirestore();
      const requestId = ctx.params.requestId as string;
      // The rules bind personnelId to the player's own entry; the name comes from the roster, never the request.
      const personnelId = snap.get('personnelId');
      if (!isDocId(requestId) || !isDocId(personnelId)) return;
      const sick = isSickNotice(snap.data()); // emails with no tick (#sick-notice)
      const person = (await db.doc(`personnel/${personnelId}`).get()).data() ?? {};
      await alertOfficeDevices(db, { key: `request_${requestId}`, kind: sick ? 'sick' : 'request', playerName: displayName(String(person.name ?? '')) }); // ticked or not (#office-push)
      if (!sick && !asksEmail(snap.data())) return; // the player did not tick the box (#email-opt-in)
      // Which call, from the calendar and never from the request's own label. A
      // read that fails leaves the line out: it never costs the email.
      const eventId = snap.get('eventId');
      const call = sick && isDocId(eventId) ? await db.doc(`events/${eventId}`).get().catch(() => undefined) : undefined;
      await alertOffice(db, personnelId, `office_request_${requestId}`, person, sick ? 'sick' : 'request', Date.now(),
        call?.exists ? contractLabel({ eventIds: [call.id] }, [{ id: call.id, ...call.data() }]) : undefined);
    } catch (err) {
      console.error('memberRequestFiled failed:', errCode(err));
    }
  });

/**
 * "Your contract is ready / was updated / was withdrawn" (#contract-mail,
 * Grant's call 2026-12-11): a person in the Hub makes a contract Sent (Mark
 * sent), changes a Sent one in what the player's page shows (the contract
 * sheet), or voids one the player was sent (`contractNotice`). Never for a
 * pass of the personnel sheet or the Hub's automatic doubling write: those
 * stamp `mailQuietAt` (quietWrite), so a sheet pass can never mail a roster.
 * To a player who can open the Hub (a password set), at the staff-confirmed
 * address, never an archived player. One mail per change: its id is the
 * contract and the write's own time, queued with its claim and its place on
 * the day's count (the broadcasts' line) by queueThrottled.
 *
 * At most one email every two hours per contract (`contractMail/{id}`, no
 * rule matches it), so a contract fixed field by field mails once: a second
 * change inside those two hours, a withdrawal included, sends NO email. That
 * is safe because the email never carries the contract, only the news that
 * there is something to read: the player's page always shows the contract as
 * it stands now.
 */
export const memberContractMail = firestore
  .document('contracts/{contractId}')
  .onWrite(async (change, ctx) => {
    try {
      const kind = contractNotice(change.before.data(), change.after.data());
      const contractId = ctx.params.contractId as string;
      if (!kind || !isDocId(contractId) || !change.after.updateTime) return;
      const db = getFirestore();
      const c = change.after.data()!;
      const personnelId = c.personnelId;
      if (!isDocId(personnelId)) return;
      const person = (await db.doc(`personnel/${personnelId}`).get()).data();
      if (playerEnded(person) || !person) return;
      const entries = await db.collection('directors').where('personnelId', '==', personnelId).limit(5).get();
      if (!signsInMember(entries.docs.map(d => d.data()))) return;
      const to = String((await db.doc(`personnelContacts/${personnelId}`).get()).get('email') ?? '').trim();
      if (!EMAIL_RE.test(to)) return;
      const ids = (Array.isArray(c.eventIds) ? c.eventIds : []).filter(isDocId).slice(0, 50);
      const events = ids.length ? (await db.getAll(...ids.map(id => db.doc(`events/${id}`)))).filter(d => d.exists).map(d => ({ id: d.id, ...d.data() })) : [];
      const now = Date.now();
      const mail = buildContractMail({
        to, recipientName: greetingName(person) || 'there', orgName: ORG.orgFullName, officeEmail: String(ORG.contactEmail ?? ''),
        what: contractLabel(c, events), kind, url: hubLink(ORG.publicUrl), now,
      });
      await queueThrottled(db, {
        stampRef: db.doc(`contractMail/${contractId}`),
        mailRef: db.doc(`mail/contract_${contractId}_${change.after.updateTime.toMillis()}`),
        mail, line: MAIL_LINE.broadcast, now,
      });
    } catch (err) {
      console.error('memberContractMail failed:', errCode(err));
    }
  });
