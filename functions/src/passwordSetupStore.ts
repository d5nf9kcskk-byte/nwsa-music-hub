/**
 * Where passwordSetup.ts keeps its things (#password-sign-in, #member-sign-in): the real
 * Firestore and sign-in service behind the pure rules in passwordSetup.ts.
 * Its own module, with the database and the sign-in service passed in, so
 * the Cloud Function and the emulator proof run exactly this code.
 *
 * Server-only places, none of which any client may write (and only the
 * first of which a client may even read, on its own entry):
 *   directors/{email}.boundUid / .boundAt / .passwordSet   the record
 *     (+ .staffPassword on a staff entry, the school only)
 *   passwordSetup/{sha256 of the token}                    a link not yet used
 *   passwordSetupLimits/{hashed key}                       the rate-limit counters
 *   memberMailCaps/{day} and /{day}_asked                  the Hub's one daily mail count
 *                                                          (memberMail.ts), and asking's share
 * and the short per-person claim it shares with the Google step
 * (signInLocks, entryLock.ts).
 */
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { STAFF_LINK_LIMIT, isInvite, limitKey, mailRoom, newToken, type SetupAuth, type SetupDeps } from './passwordSetup.ts';
import { entryLock } from './entryLock.ts';
import { isMemberEntry } from './memberToken.ts';
import { markRow } from './memberRows.ts';
import { MAIL_LINE, MAIL_TTL_MS, capDay, withinCap } from './memberMail.ts';

// ponytail: a link that is never opened, and every counter, stays in the
// database for good. Each is a few bytes and holds nothing usable (a hash, an
// address, a number). If that ever matters, put a Firestore TTL policy on
// `passwordSetup.expiresAt` rather than writing a sweeper.

/**
 * Has this roster row a sign-in in use on ANOTHER entry? Read inside the
 * caller's transaction. The one test both ways in share: choosing a password
 * (bind, below) and confirming a Google account (googleBindingStore tie). A
 * second entry for a row is any staff member's to write (the rules'
 * memberEntryOk), so the step that makes an entry a working sign-in is where
 * a row is held to one.
 */
export async function rowTaken(db: Firestore, tx: Transaction, email: string, personnelId: unknown): Promise<boolean> {
  if (typeof personnelId !== 'string' || !personnelId) return false;
  const row = await tx.get(db.collection('directors').where('personnelId', '==', personnelId));
  return row.docs.some(d => d.id !== email && isMemberEntry(d.data()) && typeof d.get('boundUid') === 'string' && !!d.get('boundUid'));
}

/**
 * `entries` says which kind of Directors entry the password steps may see,
 * and nothing else does. 'member' (the default, a personnel org's functions,
 * #member-sign-in): member entries only; staff keep Google. 'staff' (the
 * school's functions, #password-sign-in): staff entries only, never a
 * member's. An entry of the other kind is handed over as "not listed", so no
 * link is ever sent to, or used on, it.
 */
export function passwordSetupStore(
  db: Firestore, auth: SetupAuth, org: { publicUrl: string; appName: string },
  entries: 'member' | 'staff' = 'member',
): SetupDeps {
  const store: SetupDeps = {
    auth,
    entries,
    lock: entryLock(db),
    async getDirector(email) {
      const d = (await db.doc(`directors/${email}`).get()).data();
      if (!d) return undefined;
      return isMemberEntry(d) === (entries === 'member') ? d : undefined;
    },
    async bind(email, uid, now) {
      // update(), never set(): this must not be able to put anyone ON the list.
      // One sign-in a roster row (security review, 2026-12-14): an Admin may
      // write a second member entry for any row, at an address of their own,
      // and this step would then hand them that player's page, marks and
      // library. So a row that already has a bound sign-in takes no second
      // one: the office removes the old entry first (inviteMember does), which
      // the player notices. And the new sign-in leaves its receipt in the
      // Owner's Sign-in history here, not only when a member function is first
      // called: a sign-in used on Firestore and Storage alone left none.
      const ref = db.doc(`directors/${email}`);
      return db.runTransaction(async tx => {
        const me = await tx.get(ref);
        if (!me.exists) return false;
        // (#password-sign-in) A staff entry has no roster row. It also carries `staffPassword`, the mark the
        // rules' staff arm asks for (firestore.rules isBoundPassword).
        if (entries === 'staff') {
          if (isMemberEntry(me.data())) return false;
          tx.update(ref, { boundUid: uid, boundAt: now, passwordSet: true, staffPassword: true });
          return true;
        }
        if (await rowTaken(db, tx, email, me.get('personnelId'))) return false;
        // The row has had a sign-in: from here only the Owner adds another entry for it, and at its first
        // mark the row's other unused entries go (memberRows.ts).
        if (isMemberEntry(me.data())) await markRow(db, tx, email, me.get('personnelId'));
        tx.update(ref, { boundUid: uid, boundAt: now, passwordSet: true });
        const name: unknown = me.get('name');
        tx.set(db.doc(`loginEvents/member_${uid}_set_${now}`), { email, ...(typeof name === 'string' && name.trim() ? { name: name.trim().slice(0, 120) } : {}), role: 'member', at: now });
        return true;
      });
    },
    async saveToken(id, record) {
      await db.doc(`passwordSetup/${id}`).set(record);
    },
    async retireTokens(email, keepInvites = false) {
      const unused = await db.collection('passwordSetup').where('email', '==', email).get();
      const now = Date.now();
      await Promise.all(unused.docs.filter(d => !(keepInvites && isInvite(d.data(), now))).map(d => d.ref.delete()));
    },
    async peekToken(id) {
      const snap = await db.doc(`passwordSetup/${id}`).get();
      const email: unknown = snap.get('email');
      return snap.exists && typeof email === 'string' ? { email } : null;
    },
    async takeToken(id, now) {
      // One transaction: of several tries with the same link at the same
      // moment, exactly one finds it.
      return db.runTransaction(async tx => {
        const ref = db.doc(`passwordSetup/${id}`);
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        tx.delete(ref); // used up, whatever it turns out to be
        const d = snap.data() as { email?: unknown; expiresAt?: unknown };
        return typeof d.email === 'string' && typeof d.expiresAt === 'number' && d.expiresAt > now
          ? { email: d.email }
          : null;
      });
    },
    async sendMail(mail) {
      // The Trigger Email extension sends anything written here. `mail` is
      // denied to every client. It goes after MAIL_TTL_MS, as every member mail does.
      await db.collection('mail').add({ ...mail, expireAt: new Date(Date.now() + MAIL_TTL_MS) });
    },
    async takeMail(kind) {
      // The school keeps no daily mail count: its staff links have hourly caps of their own.
      if (entries === 'staff') return kind === 'notice' || store.allow(limitKey('all', `staff-${kind}`), STAFF_LINK_LIMIT.max, STAFF_LINK_LIMIT.windowMs);
      // The Hub's one daily mail count, and asking's own share of it, read
      // and written in ONE transaction: two sends at once cannot both take
      // the last place.
      const day = capDay(Date.now());
      const capRef = db.doc(`memberMailCaps/${day}`);
      const askedRef = db.doc(`memberMailCaps/${day}_asked`);
      // ONE read for both docs: a request is timed by its round trips
      // (REQUEST_WORST_OPS in passwordSetup.ts), so this reads once and
      // commits, like allow(). The asked count is its own doc because the
      // other writers set the whole cap doc.
      return db.runTransaction(async tx => {
        const [c, a] = await tx.getAll(capRef, askedRef);
        const used = Number(c.get('count') ?? 0);
        const asked = kind === 'asked' ? Number(a.get('count') ?? 0) : 0;
        if (!mailRoom(kind, used, asked)) return false;
        const expireAt = new Date(Date.now() + 3 * 86_400_000);
        tx.set(capRef, { count: used + 1, expireAt });
        if (kind === 'asked') tx.set(askedRef, { count: asked + 1, expireAt });
        return true;
      });
    },
    async alertOffice(mail, day) {
      if (entries === 'staff') return; // its words are the players' office's
      // One doc id per day, so a second ask finds it queued. Counted in the
      // Hub's one daily mail count, up to the office's line like its other
      // alerts, and written with the count in ONE transaction.
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.to[0] ?? '')) return;
      const mailRef = db.doc(`mail/askedLinksPaused-${day}`);
      const capRef = db.doc(`memberMailCaps/${capDay(Date.now())}`);
      await db.runTransaction(async tx => {
        const [m, c] = await tx.getAll(mailRef, capRef);
        const queued = m.exists;
        const next = withinCap(Number(c.get('count') ?? 0), 1, MAIL_LINE.office);
        if (queued || next === null) return;
        tx.set(capRef, { count: next, expireAt: new Date(Date.now() + 3 * 86_400_000) });
        tx.set(mailRef, { ...mail, expireAt: new Date(Date.now() + MAIL_TTL_MS) });
      });
    },
    async allow(key, max, windowMs) {
      return db.runTransaction(async tx => {
        const ref = db.doc(`passwordSetupLimits/${key}`);
        const d = (await tx.get(ref)).data() as { start?: unknown; count?: unknown } | undefined;
        const now = Date.now();
        const open = typeof d?.start === 'number' && now - d.start < windowMs;
        const count = open && typeof d?.count === 'number' ? d.count + 1 : 1;
        tx.set(ref, { start: open ? d!.start : now, count });
        return count <= max;
      });
    },
    newToken,
    now: () => Date.now(),
    sleepUntil: ms => new Promise(resolve => { setTimeout(resolve, Math.max(0, ms - Date.now())); }),
    publicUrl: org.publicUrl,
    appName: org.appName,
  };
  return store;
}
