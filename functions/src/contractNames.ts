/**
 * A contract names the person it points at (#contract-name, Dec 2026).
 *
 * `contracts.personnelName` is a copy of the roster name taken when the
 * contract is made, and the player's typed signature is that copy
 * (`acceptDecision`). Renaming a roster row (the Hub card, or a Name cell on
 * the sheet) used to leave the copy behind, so a row re-used for another
 * person carried the old person's name on a contract the new person was sent
 * and signed: 11 of AISO's 59 contracts on 2026-12-19.
 *
 * This keeps every contract that has NOT been signed in step with its person.
 * A Signed or Countersigned contract is a record of who signed it and is
 * never rewritten here. The write is quiet (`mailQuietAt`, as every write no
 * person made), so the player gets no "was updated" email for a name fix.
 */
import type { Firestore } from 'firebase-admin/firestore';

type Doc = Record<string, unknown>;

/** Contracts a rename reaches: not signed, not void. */
const FOLLOWS = ['Draft', 'Sent'];

/** The patch for each contract (by id) whose name must follow `after.name`; empty when the name did not change. */
export function nameFollows(
  before: Doc | undefined, after: Doc | undefined, contracts: readonly { id: string; data: Doc }[], at: number,
): Map<string, Doc> {
  const out = new Map<string, Doc>();
  const name = typeof after?.name === 'string' ? after.name.trim() : '';
  if (!before || !name || before.name === after?.name) return out;
  for (const c of contracts) {
    if (!FOLLOWS.includes(String(c.data.status)) || c.data.personnelName === name) continue;
    out.set(c.id, { personnelName: name, updatedAt: at, mailQuietAt: at, updatedBy: 'Roster rename' });
  }
  return out;
}

export async function followName(db: Firestore, personnelId: string, before: Doc | undefined, after: Doc | undefined): Promise<number> {
  if (!before || !after || before.name === after.name) return 0;
  const snap = await db.collection('contracts').where('personnelId', '==', personnelId).get();
  const patches = nameFollows(before, after, snap.docs.map(d => ({ id: d.id, data: d.data() })), Date.now());
  if (!patches.size) return 0;
  const batch = db.batch();
  for (const [id, patch] of patches) batch.update(db.doc(`contracts/${id}`), patch);
  await batch.commit();
  return patches.size;
}
