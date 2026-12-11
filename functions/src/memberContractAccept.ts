/**
 * A player accepts one of their own contracts (#contract-accept, personnel
 * orgs). The `memberContractAccept` function (personnelIndex.ts) checks the
 * caller is a member, then asks this, with the entry's own personnelId and
 * sign-in address. The checks are acceptDecision() in
 * src/shared/contractAccept.ts, made inside ONE transaction, so an office edit
 * that lands between the read and the write retries the whole thing and is
 * then refused rather than signed.
 *
 * The write is Sent to Signed: the signature is the contract's own name, the
 * time is the server's, and `acceptedBy` records the sign-in that accepted.
 * firestore.rules keeps `acceptedBy` the server's alone: no client may set,
 * change or remove it.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { acceptDecision } from '../../src/shared/contractAccept.ts';

export type AcceptResult = { status: 200; signedAt: number } | { status: 400 | 404 | 409; message: string };

/** Firestore auto ids, and the fixture and importer ids, all fit. */
const CONTRACT_ID = /^[\w-]{1,128}$/;

export async function acceptContract(
  db: Firestore, personnelId: string, email: string, body: unknown, now: () => number = Date.now,
): Promise<AcceptResult> {
  const { contractId, seen } = (body && typeof body === 'object' ? body : {}) as { contractId?: unknown; seen?: unknown };
  if (typeof contractId !== 'string' || !CONTRACT_ID.test(contractId)) return { status: 400, message: 'Which contract?' };
  const ref = db.doc(`contracts/${contractId}`);
  return db.runTransaction(async (tx): Promise<AcceptResult> => {
    const snap = await tx.get(ref);
    const answer = acceptDecision(personnelId, snap.exists ? snap.data() : undefined, seen);
    if (!answer.ok) return { status: answer.status, message: answer.message };
    const at = now();
    tx.update(ref, { status: 'Signed', signature: answer.signature, signedAt: at, acceptedBy: email, updatedAt: at });
    return { status: 200, signedAt: at };
  });
}
