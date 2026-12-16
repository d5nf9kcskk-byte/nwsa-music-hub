/**
 * A roster row that has had a player's sign-in (#member-sign-in).
 *
 * Grant, 2026-12-14, asked whether only the Owner should be able to invite a
 * player whose row once had a sign-in: "Owner only". So AISO's rules let a
 * staff member who is not the Owner add a member entry only for a row with no
 * mark here (scripts/gate-rules.mjs, 9c). Before this, an Admin could add an
 * entry of their own for a row whose sign-in the Owner had just removed, set
 * it up first, and open that player's page, marks and library.
 *
 * The server marks a row when a sign-in on it is used: in the password step's
 * own transaction (passwordSetupStore bind), and on a player's calls to the
 * member functions (personnelIndex signedInMember), which a Google sign-in
 * passes through on its first page load. bindGoogle is the school's own
 * function, so the Google step itself does not mark.
 *
 * At a row's FIRST mark the row's other member entries that are not in use go
 * (markRow): they were made before anyone signed in on the row, and once the
 * row is marked only the Owner could have made them. One left standing could
 * be set up the day the player's own sign-in is removed.
 *
 * A mark holds nothing and is never removed: a roster id the after-concert
 * run deletes can be made again, and the player's marks and library outlive
 * the row by up to 400 days (security review, 2026-12-14).
 * scripts/aiso-mark-member-rows.mjs marks the rows that had a sign-in before.
 */
import type { DocumentSnapshot, Firestore, Transaction } from 'firebase-admin/firestore';
import { isMemberEntry } from './memberToken.ts';

/** The mark's id for a roster id, or null for one no document id can be. */
export function rowId(personnelId: unknown): string | null {
  return typeof personnelId === 'string' && /^[^/]{1,700}$/.test(personnelId) && !/^\.\.?$/.test(personnelId) && !/^__.*__$/.test(personnelId)
    ? personnelId : null;
}

export const rowRef = (db: Firestore, id: string) => db.doc(`memberRows/${id}`);

/** A sign-in is in use on this entry: the server tied an account to it (the rules' delete test). */
const inUse = (d: DocumentSnapshot) => [d.get('boundUid'), d.get('googleSub')].some(v => typeof v === 'string' && v !== '');

/**
 * Mark the row inside the caller's transaction, after the caller's own reads
 * and before its writes. At the row's first mark, delete its other member
 * entries that are not in use (all but `keep`). Answers how many went.
 */
export async function markRow(db: Firestore, tx: Transaction, keep: string, personnelId: unknown): Promise<number> {
  const id = rowId(personnelId);
  if (!id) return 0;
  const mark = await tx.get(rowRef(db, id));
  if (mark.exists) return 0;
  const row = await tx.get(db.collection('directors').where('personnelId', '==', id));
  const unused = row.docs.filter(d => d.id !== keep && isMemberEntry(d.data()) && !inUse(d));
  for (const d of unused) tx.delete(d.ref);
  tx.set(rowRef(db, id), {});
  return unused.length;
}

/**
 * The one-off marking (scripts/aiso-mark-member-rows.mjs). Marks each roster
 * row with a sign-in in use, and each roster id that shows a sign-in was used
 * on it once (a record of parts handed, marks or a library of the player's
 * own), whether or not its row is still there.
 * Deletes nothing. Answers the counts it prints: rows marked, rows with two
 * sign-ins in use (one sign-in a row has been the rule since 2026-12-14), and
 * rows with an invitation nobody used beside a sign-in in use.
 */
export async function markAll(db: Firestore): Promise<{ rows: number; doubled: number; unused: number }> {
  const entries = await db.collection('directors').where('roles', '==', ['member']).get();
  const bound = new Map<string, number>(), idle = new Set<string>();
  for (const d of entries.docs) {
    const id = rowId(d.get('personnelId'));
    if (!id || !isMemberEntry(d.data())) continue;
    if (inUse(d)) bound.set(id, (bound.get(id) ?? 0) + 1);
    else idle.add(id);
  }
  // A roster row already deleted counts too: its id can be made again while the player's marks and library are
  // kept (security review, 2026-12-14). An office account's own space (staff:<uid>) is no roster row.
  const used = new Set<string>(bound.keys());
  for (const c of ['partFetches', 'markings', 'library']) {
    for (const ref of await db.collection(c).listDocuments()) if (rowId(ref.id) && !ref.id.startsWith('staff:')) used.add(ref.id);
  }
  const ids = [...used];
  for (let i = 0; i < ids.length; i += 400) {
    const batch = db.batch();
    for (const id of ids.slice(i, i + 400)) batch.set(rowRef(db, id), {}, { merge: true });
    await batch.commit();
  }
  return {
    rows: ids.length,
    doubled: [...bound.values()].filter(n => n > 1).length,
    unused: [...bound.keys()].filter(id => idle.has(id)).length,
  };
}
