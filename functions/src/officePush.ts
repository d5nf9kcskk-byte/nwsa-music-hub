/**
 * Phone, tablet and computer alerts for the OFFICE (#office-push, personnel
 * orgs; Grant, 2026-12-31: "I'm not getting any notifications on my phone, on
 * my iPad, or on the Mac from getting new messages or anything").
 *
 * A player's message, a player's request (a sick notice too) and a Website
 * form message alert every device an Owner or Admin turned alerts on for
 * (director/office/OfficeAlerts.tsx). No tick is asked for: the tick is about
 * EMAIL (#email-opt-in), and this is not one. The device's record is the
 * school's staff record (STAFF_SUB_KEYS), which AISO's rules already take.
 *
 * WHO is asked again at every send: the record's `staffEmail` must still be an
 * Owner's or Admin's entry, so a removed admin hears nothing at once.
 * WHAT: who wrote and where to read it, never what they wrote. It shows on a
 * locked screen, and a message may mention pay or health.
 * ONCE: `pushSent/office_<key>` is created before anything goes out, so a
 * retried trigger sends nothing twice. Logs an error code only.
 */
import { firestore } from 'firebase-functions/v1';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import type { PushPayload } from '../../src/shared/pushAlerts.ts';
import { fcm, type Fcm } from './announcementPush.ts';
import { errCode, hubLink, isStaffEntry, type OfficeAlertKind } from './memberMail.ts';
import { sendAll } from './pushSend.ts';

/** A device that is off gets the alert within a day. */
const TTL = String(86_400);

export type OfficePushKind = OfficeAlertKind | 'website';

/** The words. It takes no text to put in, so it cannot carry any. */
export function officePayload(kind: OfficePushKind, playerName: string, tag: string, publicUrl: string): PushPayload {
  const who = [...playerName.trim()].slice(0, 80).join('') || 'A player';
  const title = kind === 'message' ? `New message from ${who}`
    : kind === 'sick' ? `Sick notice from ${who}`
    : kind === 'request' ? `New request from ${who}`
    : 'New message from the website form';
  return { title, body: 'Tap to read it in the Hub.', url: hubLink(publicUrl, kind === 'message' || kind === 'website' ? 'messages' : 'requests'), tag };
}

/**
 * Alert the office's devices. `key` names the one thing that happened; `tag`
 * is what a later alert replaces on the screen (one per player's thread).
 * Never throws: an alert that fails must not cost the thread or the email.
 */
export async function alertOfficeDevices(db: Firestore, a: { key: string; tag?: string; kind: OfficePushKind; playerName?: string }, out: Fcm = fcm(db)): Promise<void> {
  try {
    // ponytail: every device record, once a message (a few hundred at most); query on staffEmail if that grows.
    const subs = (await db.collection('pushSubscriptions').get()).docs
      .map(d => ({ id: d.id, token: d.get('token') as unknown, email: d.get('staffEmail') as unknown }))
      .filter((s): s is { id: string; token: string; email: string } => typeof s.token === 'string' && !!s.token && typeof s.email === 'string' && !!s.email);
    if (!subs.length) return;
    const emails = [...new Set(subs.map(s => s.email.toLowerCase()))];
    const entries = await db.getAll(...emails.map(e => db.doc(`directors/${e}`)));
    const office = new Set(entries.filter(e => isStaffEntry(e.data())).map(e => e.id));
    const to = subs.filter(s => office.has(s.email.toLowerCase()));
    if (!to.length) return;
    await db.doc(`pushSent/office_${a.key}`).create({ at: FieldValue.serverTimestamp() });
    const payload = officePayload(a.kind, a.playerName ?? '', a.tag ?? `office-${a.key}`, ORG.publicUrl);
    await sendAll({
      ...out, icon: ORG.icons.icon192,
      send: messages => out.send(messages.map(m => ({ ...m, webpush: { headers: { ...m.webpush.headers, TTL } } }))),
    }, to.map(s => ({ id: s.id, token: s.token, payload })));
  } catch (err) {
    if ((err as { code?: number }).code === 6) return; // ALREADY_EXISTS: this one went out.
    console.error('alertOfficeDevices failed:', errCode(err));
  }
}

/** A new Contact Us message (Messages, Website form). */
export const websiteMessageFiled = firestore
  .document('parentMessages/{messageId}')
  .onCreate((_snap, ctx) => alertOfficeDevices(getFirestore(), { key: `web_${ctx.params.messageId as string}`, kind: 'website' }));
