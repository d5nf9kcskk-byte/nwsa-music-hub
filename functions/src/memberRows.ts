/**
 * A roster row that has had a player's sign-in (#member-sign-in).
 *
 * Grant, 2026-12-14, asked whether only the Owner should be able to invite a
 * player whose row once had a sign-in: "Owner only". So AISO's rules let a
 * staff member who is not the Owner add a member entry only for a row with no
 * marker here (scripts/gate-rules.mjs, 9c). Before this, an Admin could add
 * an entry of their own for a row whose sign-in the Owner had just removed,
 * set it up first, and open that player's page, marks and library.
 *
 * The server writes the marker when a sign-in is used: in the password step's
 * own transaction (passwordSetupStore bind), and on a player's calls to the
 * member functions (personnelIndex signedInMember), which a Google sign-in
 * passes through on its first page load. bindGoogle is the school's own
 * function, so the Google step itself does not write it.
 * scripts/aiso-mark-member-rows.mjs marks the rows that had a sign-in before.
 *
 * The document holds nothing: it is there or it is not. It goes with the
 * roster row (scripts/aiso-after-concert.mjs).
 */
import type { Firestore } from 'firebase-admin/firestore';
import { isMemberEntry } from './memberToken.ts';

/** The marker's id for a roster id, or null for one no document id can be. */
export function rowId(personnelId: unknown): string | null {
  return typeof personnelId === 'string' && /^[^/]{1,700}$/.test(personnelId) && !/^\.\.?$/.test(personnelId) && !/^__.*__$/.test(personnelId)
    ? personnelId : null;
}

export const rowRef = (db: Firestore, id: string) => db.doc(`memberRows/${id}`);

/**
 * Mark every row that has a member entry with a sign-in in use. Answers how
 * many rows that is, and how many of them have two or more such entries
 * (one sign-in a row has been the rule since 2026-12-14; a row with two was
 * made before it).
 */
export async function markAll(db: Firestore): Promise<{ rows: number; doubled: number }> {
  const entries = await db.collection('directors').where('roles', '==', ['member']).get();
  const inUse = new Map<string, number>();
  for (const d of entries.docs) {
    const id = rowId(d.get('personnelId'));
    const bound = d.get('boundUid');
    if (id && isMemberEntry(d.data()) && typeof bound === 'string' && bound) inUse.set(id, (inUse.get(id) ?? 0) + 1);
  }
  const ids = [...inUse.keys()];
  for (let i = 0; i < ids.length; i += 400) {
    const batch = db.batch();
    for (const id of ids.slice(i, i + 400)) batch.set(rowRef(db, id), {}, { merge: true });
    await batch.commit();
  }
  return { rows: ids.length, doubled: [...inUse.values()].filter(n => n > 1).length };
}
