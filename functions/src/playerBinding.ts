/**
 * A player's Google tie leaves their password record alone (#member-sign-in;
 * owner's call, Dec 2026). Personnel orgs only: personnelIndex.ts builds its
 * bindGoogle over this, and the school's functions (index.ts) never load it.
 *
 * googleBindingStore.ts, the school's, marks every entry it ties
 * `passwordSet: false`. On a personnel org a player may tap "Sign in with
 * Google" too, and that write made the Hub treat a player who had chosen a
 * password as one who never had. This is googleBindingStore with that one
 * write changed: a MEMBER entry's `passwordSet` stays as it was. A staff
 * entry gets exactly the school's write, and everything else (the fresh
 * account, the claim, the checks) is googleBindingStore's own.
 */
import type { Firestore } from 'firebase-admin/firestore';
import type { BindDeps } from './googleBinding.ts';
import { isMemberEntry } from './memberToken.ts';

export function playerBindingStore(db: Firestore, store: BindDeps): BindDeps {
  return {
    ...store,
    tie: (email, googleSub, boundUid, now) => db.runTransaction(async tx => {
      const ref = db.doc(`directors/${email}`);
      const snap = await tx.get(ref);
      if (!snap.exists) return 'not-listed' as const;
      const existing = snap.get('googleSub');
      if (typeof existing === 'string' && existing && existing !== googleSub) return 'other-account' as const;
      // update(), never set(): this must not be able to put anyone ON the list.
      tx.update(ref, { googleSub, boundUid, boundAt: now, ...(isMemberEntry(snap.data()) ? {} : { passwordSet: false }) });
      return 'tied' as const;
    }),
  };
}
