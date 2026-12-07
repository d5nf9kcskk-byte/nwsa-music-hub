/**
 * Where passwordSetup.ts keeps its things (#password-sign-in, #member-sign-in): the real
 * Firestore and sign-in service behind the pure rules in passwordSetup.ts.
 * Its own module, with the database and the sign-in service passed in, so
 * the Cloud Function and the emulator proof run exactly this code.
 *
 * Three server-only places, none of which any client may write (and only the
 * first of which a client may even read, on its own entry):
 *   directors/{email}.boundUid / .boundAt / .passwordSet   the record
 *     (+ .staffPassword on a staff entry, the school only)
 *   passwordSetup/{sha256 of the token}                    a link not yet used
 *   passwordSetupLimits/{hashed key}                       the rate-limit counters
 * and the short per-person claim it shares with the Google step
 * (signInLocks, entryLock.ts).
 */
import type { Firestore } from 'firebase-admin/firestore';
import { newToken, type SetupAuth, type SetupDeps } from './passwordSetup.ts';
import { entryLock } from './entryLock.ts';
import { isMemberEntry } from './memberToken.ts';

// ponytail: a link that is never opened, and every counter, stays in the
// database for good. Each is a few bytes and holds nothing usable (a hash, an
// address, a number). If that ever matters, put a Firestore TTL policy on
// `passwordSetup.expiresAt` rather than writing a sweeper.

const NOT_FOUND = 5; // gRPC status: the document does not exist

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
  return {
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
      // A staff entry also carries `staffPassword`, the mark the rules'
      // staff arm asks for (firestore.rules isBoundStaffPassword).
      try {
        await db.doc(`directors/${email}`).update({
          boundUid: uid, boundAt: now, passwordSet: true,
          ...(entries === 'staff' ? { staffPassword: true } : {}),
        });
        return true;
      } catch (e) {
        if ((e as { code?: unknown } | null)?.code === NOT_FOUND) return false;
        throw e;
      }
    },
    async saveToken(id, record) {
      await db.doc(`passwordSetup/${id}`).set(record);
    },
    async retireTokens(email) {
      const unused = await db.collection('passwordSetup').where('email', '==', email).get();
      await Promise.all(unused.docs.map(d => d.ref.delete()));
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
      // denied to every client.
      await db.collection('mail').add(mail);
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
}
