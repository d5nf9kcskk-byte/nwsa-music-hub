/**
 * Alerts on THIS device for whoever is signed in: a player, or an admin
 * (#office-push, office/OfficeAlerts.tsx: `{ staffEmail }`, the school's staff
 * record, sent by functions/src/officePush.ts). A device has one address, so
 * one record and one stored id serve both, and Sign out turns off either.
 *
 * A player's own phone alerts (#player-push, personnel orgs; Grant,
 * 2026-12-11): turn them on and off for THIS device. The record is
 * `pushSubscriptions/<sha256(token)>` = { token, personnelId, createdAt,
 * updatedAt } (MEMBER_SUB_KEYS); the AISO rules accept it only from the
 * signed-in player whose roster row it names (pushMemberSub). The sender is
 * pushOnEventChange in functions/src/personnelIndex.ts.
 *
 * The push client and the messaging SDK load only here, on a tap or (once
 * alerts are on) when the card opens, so nobody else downloads them. The
 * device remembers its own record id in localStorage: the record itself is
 * unreadable by design, so a phone that cannot keep the id is refused
 * ('no-storage'), or Turn off and Sign out could never find the record again.
 */
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { app, db } from '../firebase';
import { subscriptionDocId, type MemberSubscriptionDoc, type PushSubscriptionDoc } from '../../shared/pushAlerts';
import type * as PushClient from '../../shared/pushClient';

const KEY = 'hub.push.member.v1';

/** Whose device: a player's roster id, or an admin's sign-in address. */
export type AlertsFor = string | { staffEmail: string };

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

/** Can this browser keep the record id? Synchronous, so it can run before the
 *  permission prompt. */
function canKeepId(): boolean {
  try { localStorage.setItem(`${KEY}.probe`, '1'); localStorage.removeItem(`${KEY}.probe`); return true; } catch { return false; }
}

/**
 * Write this phone's record for the token it has now, and only then keep its
 * id. There is no update rule for a player's device: whatever sits at this
 * address (this player's earlier record, or one left by someone who used this
 * phone before) goes first, and so does the record of an older token. A
 * delete is open by id.
 */
async function register(who: AlertsFor): Promise<void> {
  if (!db) throw new Error('not-configured');
  const token = await fcmToken();
  const id = await subscriptionDocId(token);
  const prev = memberAlertsId();
  await deleteDoc(doc(db, 'pushSubscriptions', id));
  if (prev && prev !== id) await deleteDoc(doc(db, 'pushSubscriptions', prev)).catch(() => {});
  const now = Date.now();
  const data: MemberSubscriptionDoc | PushSubscriptionDoc = typeof who === 'string'
    ? { token, personnelId: who, createdAt: now, updatedAt: now }
    : { token, studentIds: [], ensembleIds: [], lang: 'en', scope: 'all', createdAt: now, updatedAt: now, staffEmail: who.staffEmail };
  await setDoc(doc(db, 'pushSubscriptions', id), data);
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // A record this phone cannot find again could never be turned off.
    await deleteDoc(doc(db, 'pushSubscriptions', id)).catch(() => {});
    throw new Error('no-storage');
  }
}

/**
 * Turn alerts on for this phone, for this player. Throws an Error whose
 * message is 'permission', 'not-configured', 'unsupported', 'no-storage',
 * 'no-service-worker', or whatever Firebase raised.
 */
export async function turnOnMemberAlerts(who: AlertsFor): Promise<void> {
  if (!db || !who) throw new Error('not-configured');
  if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) throw new Error('unsupported');
  if (!canKeepId()) throw new Error('no-storage');
  // First, before any other await: iPhone asks only inside the tap itself.
  if (await Notification.requestPermission() !== 'granted') throw new Error('permission');
  await register(who);
}

let refreshing: Promise<boolean> | null = null;

/**
 * When the card opens on a phone that turned alerts on: write the record
 * again for the token the phone has now. The sender deletes a record whose
 * token FCM reports dead, and no one can read a record to see if it is still
 * there, so putting it back is the only way the card's "on" stays true.
 * Resolves false, turning alerts off, when the phone no longer allows
 * notifications. Rejects when it could not reach the Hub; the card then keeps
 * what this phone last knew. One at a time.
 */
export function refreshMemberAlerts(who: AlertsFor): Promise<boolean> {
  refreshing ??= (async () => {
    if (!memberAlertsId()) return false;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      await turnOffMemberAlerts().catch(() => {});
      return false;
    }
    await register(who);
    return true;
  })().finally(() => { refreshing = null; });
  return refreshing;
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
