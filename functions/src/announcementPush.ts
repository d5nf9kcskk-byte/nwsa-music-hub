/**
 * A phone alert for every new announcement (#announce-push, personnel orgs).
 * Grant, 2026-12-26: "any post should push to the people it applies to if
 * specified. If not specified, it should push to everyone."
 *
 *   announcementPosted   a new `announcements` doc, whoever wrote it (the
 *                        form, a change's banner, a script): alert now, or
 *                        wait for its post time.
 *   announcementRemoved  a deleted post leaves a mark, so Undo, which makes
 *                        the same doc again, does not alert.
 *   alertDuePosts        the minute's sweep for posts set to go up later, run
 *                        by memberMailScheduled (memberMessages.ts).
 *
 * ONCE PER POST. `pushSent/ann_<post id>` is the only record: 'waiting' (its
 * time has not come), 'sent', 'closed' (it will never alert), or 'gone'
 * (deleted before it alerted; it may if Undo brings it back). It is moved
 * to 'sent' in a transaction BEFORE anything goes out, so a retried trigger or
 * a second sweep finds it taken. Only a create is watched, never an update, so
 * an edit, a pin, an archive or a restore cannot alert again, and a post that
 * was already up when this shipped has no way to alert (ALERTS_SINCE and
 * announcementRemoved cover one that is deleted and brought back).
 *
 * WHO. No audience: every player on the roster with alerts on. `sections`: the
 * players Write to players reaches for that section (inSection, extra seats
 * included). `ensembleId`: the players whose own page shows the post
 * (playerEnsembleIds). Both: the players in both. An archived player, never.
 * The audience limits the alert, not who may read the post.
 *
 * The decisions (whether, who, what it says) are pure, in memberPush.ts.
 * Logs an error code only: never a token, a name or a title.
 */
import { firestore } from 'firebase-functions/v1';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { MEMBER_CONTRACT_STATUSES, orgClock } from '../../src/shared/memberView.ts';
import { momentOf } from '../../src/shared/whenPick.ts';
import { errCode } from './memberMail.ts';
import { memberDevices, postPayload, postReach, postStep, type Post, type Roster, type Row } from './memberPush.ts';
import { sendAll, type PushDeps } from './pushSend.ts';
import { callWindow, nextDoubles } from './rosterReach.ts';

/** A phone that is off gets the alert within a day. */
const TTL_MS = 86_400_000;

/** Sending through Firebase Cloud Messaging, and forgetting a dead device. */
export type Fcm = Pick<PushDeps, 'send' | 'deleteSubscription'>;
export const fcm = (db: Firestore): Fcm => ({
  async send(messages) {
    const res = await getMessaging().sendEach(messages);
    return res.responses.map(r => ({ success: r.success, error: r.error ? { code: r.error.code } : undefined }));
  },
  async deleteSubscription(id) {
    await db.doc(`pushSubscriptions/${id}`).delete();
  },
});

const markOf = (db: Firestore, id: string) => db.doc(`pushSent/ann_${id}`);

/** Everything a post's reach is read from, and every device. */
async function readRoster(db: Firestore): Promise<Roster & { subs: Row[] }> {
  // ponytail: the whole roster, its contracts and every device, once a post
  // (a few hundred documents); narrow it if a roster grows past a few thousand.
  const rows = (q: { docs: { id: string; data(): Record<string, unknown> }[] }) => q.docs.map(d => ({ id: d.id, data: d.data() }));
  const [people, contracts, subs, window] = await Promise.all([
    db.collection('personnel').get().then(rows),
    db.collection('contracts').where('status', 'in', [...MEMBER_CONTRACT_STATUSES]).get().then(rows),
    db.collection('pushSubscriptions').get().then(rows),
    callWindow(db),
  ]);
  return { people, contracts: contracts.map(c => c.data), subs, window, doubles: await nextDoubles(db, window) };
}

/**
 * One post, at its create (`waited` false) or in the sweep (true). The roster
 * is read BEFORE the claim, so a read that fails leaves a waiting post waiting
 * for the next minute. Returns the devices the alert went to, or null when
 * none was due.
 */
export async function alertPost(db: Firestore, id: string, waited: boolean, now: number, out: Fcm = fcm(db)): Promise<number | null> {
  const { today } = orgClock(ORG.timezone, new Date(now));
  const ref = db.doc(`announcements/${id}`);
  const first = (await ref.get()).data() as Post | undefined;
  const roster = first && postStep(first, now, today, waited) === 'send' ? await readRoster(db) : null;

  const post = await db.runTransaction(async tx => {
    const [mark, cur] = await tx.getAll(markOf(db, id), ref);
    const state = mark.get('state');
    if (waited ? state !== 'waiting' : mark.exists && state !== 'gone') return null;
    if (!cur.exists) {
      // Deleted before it alerted. Kept as 'gone', not forgotten, so a late
      // announcementRemoved does not close it and Undo starts it again.
      tx.set(mark.ref, { state: 'gone', at: FieldValue.serverTimestamp() });
      return null;
    }
    const data = cur.data() as Post;
    const step = postStep(data, now, today, waited);
    if (step === 'wait') {
      if (!waited) tx.set(mark.ref, { state: 'waiting', at: FieldValue.serverTimestamp() });
      return null;
    }
    // Changed between the two reads to one that is due: the next sweep has it.
    if (step === 'send' && !roster) {
      if (!waited) tx.set(mark.ref, { state: 'waiting', at: FieldValue.serverTimestamp() });
      return null;
    }
    tx.set(mark.ref, { state: step === 'send' ? 'sent' : 'closed', at: FieldValue.serverTimestamp() });
    return step === 'send' ? data : null;
  });
  if (!post || !roster) return null;

  const devices = memberDevices(roster.subs, postReach(post, roster));
  const payload = postPayload(id, post, ORG.publicUrl);
  // Never delivered after the post is down.
  const down = post.expiresAt ?? (post.expiresOn ? momentOf(post.expiresOn, '23:59', ORG.timezone) : undefined) ?? Infinity;
  const ttl = String(Math.max(60, Math.floor(Math.min(TTL_MS, down - now) / 1000)));
  await sendAll({
    ...out, icon: ORG.icons.icon192,
    send: messages => out.send(messages.map(m => ({ ...m, webpush: { headers: { ...m.webpush.headers, TTL: ttl } } }))),
  }, devices.map(d => ({ id: d.id, token: d.data.token, payload })));
  return devices.length;
}

/** The sweep: every waiting post, sent if its time has come. One that fails
 *  leaves the others alone. */
export async function alertDuePosts(db: Firestore, now: number, out?: Fcm): Promise<void> {
  const waiting = await db.collection('pushSent').where('state', '==', 'waiting').get();
  for (const d of waiting.docs) {
    try { await alertPost(db, d.id.slice('ann_'.length), true, now, out); }
    catch (err) { console.error('alertDuePosts failed:', errCode(err)); }
  }
}

/** Mark a post that has no mark yet; one that has keeps it. */
async function markNew(db: Firestore, id: string, state: 'waiting' | 'closed'): Promise<void> {
  await markOf(db, id).create({ state, at: FieldValue.serverTimestamp() })
    .catch(err => { if ((err as { code?: number }).code !== 6) throw err; }); // ALREADY_EXISTS
}

/** A new post. A read that failed before the claim leaves it to the sweep. */
export async function postMade(db: Firestore, id: string, now: number, out?: Fcm): Promise<void> {
  try { await alertPost(db, id, false, now, out); }
  catch (err) {
    console.error('announcementPosted failed:', errCode(err));
    await markNew(db, id, 'waiting');
  }
}

/** A deleted post that never alerted never will, even once Undo brings it back.
 *  One still waiting is left to the sweep. */
export const closePost = (db: Firestore, id: string): Promise<void> => markNew(db, id, 'closed');

export const announcementPosted = firestore
  .document('announcements/{postId}')
  .onCreate(async (_snap, ctx) => {
    try { await postMade(getFirestore(), ctx.params.postId as string, Date.now()); }
    catch (err) { console.error('announcementPosted failed:', errCode(err)); }
  });

export const announcementRemoved = firestore
  .document('announcements/{postId}')
  .onDelete(async (_snap, ctx) => {
    try { await closePost(getFirestore(), ctx.params.postId as string); }
    catch (err) { console.error('announcementRemoved failed:', errCode(err)); }
  });
