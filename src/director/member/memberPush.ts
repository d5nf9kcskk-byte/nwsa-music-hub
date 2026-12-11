/**
 * A player's own phone alerts (#player-push, personnel orgs; Grant,
 * 2026-12-11): turn them on and off for THIS device. The record is
 * `pushSubscriptions/<sha256(token)>` = { token, personnelId, createdAt,
 * updatedAt } (MEMBER_SUB_KEYS); the AISO rules accept it only from the
 * signed-in player whose roster row it names (pushMemberSub). The sender is
 * pushOnEventChange in functions/src/personnelIndex.ts.
 *
 * The push client and the messaging SDK load only here, on a tap, so nobody
 * downloads them until then. The device remembers its own record id in
 * localStorage: the record itself is unreadable by design.
 */
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { app, db } from '../firebase';
import { subscriptionDocId, type MemberSubscriptionDoc } from '../../shared/pushAlerts';
import type * as PushClient from '../../shared/pushClient';

const KEY = 'hub.push.member.v1';

export const loadPushClient = () => import('../../shared/pushClient') as Promise<typeof PushClient>;

/**
 * This device's FCM token, against the app's own service worker: the same
 * steps as pushClient.ts's own (private) fcmToken. Written here rather than
 * exported from there because any new export changes the school's pushClient
 * chunk, and the school build must stay byte-identical.
 */
async function fcmToken(): Promise<string> {
  if (!app) throw new Error('not-configured');
  const { getMessaging, getToken, isSupported } = await import('../../shared/fcmLazy');
  if (!(await isSupported())) throw new Error('unsupported');
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no-service-worker')), 10_000)),
  ]);
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
  return getToken(getMessaging(app), { serviceWorkerRegistration: registration, ...(vapidKey ? { vapidKey } : {}) });
}

/** This device's record id, or '' when alerts are off here. */
export function memberAlertsId(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}

/**
 * Turn alerts on for this phone, for this player. Throws an Error whose
 * message is 'permission', 'not-configured', 'unsupported',
 * 'no-service-worker', or whatever Firebase raised.
 */
export async function turnOnMemberAlerts(personnelId: string): Promise<void> {
  if (!db || !personnelId) throw new Error('not-configured');
  // First, before any other await: iPhone asks only inside the tap itself.
  if (await Notification.requestPermission() !== 'granted') throw new Error('permission');
  const token = await fcmToken();
  const id = await subscriptionDocId(token);
  // There is no update rule for a player's device: whatever sits at this
  // address (this player's earlier record, or one left by someone who used
  // this phone before) goes first. A delete is open by id.
  const prev = memberAlertsId();
  await deleteDoc(doc(db, 'pushSubscriptions', id));
  if (prev && prev !== id) await deleteDoc(doc(db, 'pushSubscriptions', prev)).catch(() => {});
  const now = Date.now();
  const data: MemberSubscriptionDoc = { token, personnelId, createdAt: now, updatedAt: now };
  await setDoc(doc(db, 'pushSubscriptions', id), data);
  try { localStorage.setItem(KEY, id); } catch { /* private mode: the record still works, the device just forgets it */ }
}

/** Turn alerts off for this phone: its record, then its FCM token. Does
 *  nothing (and loads nothing) when alerts were never on here. The id is
 *  forgotten only once the record is gone, so a failed delete can be tried
 *  again. Also run when the session ends (AuthGate): a signed-out phone hears
 *  nothing. */
export async function turnOffMemberAlerts(): Promise<void> {
  const id = memberAlertsId();
  if (!id) return;
  if (db) await deleteDoc(doc(db, 'pushSubscriptions', id));
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
  if (!app) return;
  try {
    const { deleteToken, getMessaging } = await import('../../shared/fcmLazy');
    await deleteToken(getMessaging(app));
  } catch { /* the record is gone, which is what stops the sends */ }
}
