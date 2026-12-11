/**
 * A player accepts their own contract in the Hub (#contract-accept, personnel
 * orgs). The ONE definition of what accepting checks, shared by the player's
 * page (MemberApp.tsx) and the `memberContractAccept` function
 * (functions/src/memberContractAccept.ts), so the two cannot disagree.
 *
 * The player is shown the projection (memberView.ts) and sends back `seen`:
 * the terms exactly as that projection showed them, every field they can read
 * but the lifecycle ones. The function reads the stored contract inside its
 * transaction and asks this module the same question, so an office edit
 * between showing and accepting is refused (409) instead of being signed
 * unread. Before this, the office typed the player's name as the signature.
 *
 * Zero imports but memberView.ts (itself zero imports): bundled into a
 * function and loaded under plain node by its self-check.
 */
import { MEMBER_CONTRACT_KEYS } from './memberView.ts';

type Doc = Record<string, unknown>;

/** The terms a player accepts: everything they are shown but the lifecycle. */
export const ACCEPT_TERMS_KEYS: readonly string[] = MEMBER_CONTRACT_KEYS
  .filter(k => k !== 'status' && k !== 'signedAt' && k !== 'countersignedAt');

/** Keys sorted at every depth, so a stored doc and its JSON copy read alike. */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canon((v as Doc)[k])]));
  return v;
}

/**
 * The terms as the player saw them, as one string. Taken through JSON first,
 * so the stored doc and the copy memberHome sent over the wire give the same
 * answer. The whole text, not a hash: equal means equal.
 */
export function termsSeen(c: Doc): string {
  const terms: Doc = {};
  for (const k of ACCEPT_TERMS_KEYS) if (c[k] !== undefined) terms[k] = c[k];
  return JSON.stringify(canon(JSON.parse(JSON.stringify(terms))));
}

/** Longest `seen` taken: the terms are a few thousand characters. */
export const MAX_SEEN = 200_000;

export const CHANGED = 'The office changed this contract. Read it again.';

export type AcceptAnswer =
  | { ok: true; signature: string }
  | { ok: false; status: 400 | 404 | 409; message: string };

/**
 * May this player accept this contract now? `contract` is the stored doc
 * (undefined when there is none). Yes only when it is theirs, Sent, carries
 * an agreement and a name, and reads exactly as `seen` says it did. The
 * signature is the contract's own name, never anything the player sends.
 */
export function acceptDecision(personnelId: string, contract: Doc | undefined, seen: unknown): AcceptAnswer {
  if (typeof seen !== 'string' || !seen || seen.length > MAX_SEEN) {
    return { ok: false, status: 400, message: 'That did not reach the Hub correctly. Reload the page and try again.' };
  }
  if (!personnelId || !contract || contract.personnelId !== personnelId) {
    return { ok: false, status: 404, message: 'That contract is not on your page any more. Reload the page.' };
  }
  if (contract.status === 'Signed' || contract.status === 'Countersigned') {
    return { ok: false, status: 409, message: 'This contract is already signed.' };
  }
  if (contract.status !== 'Sent') {
    return { ok: false, status: 409, message: 'The office took this contract back. Your page now shows what is current.' };
  }
  if (typeof contract.termsText !== 'string' || !contract.termsText.trim()) {
    return { ok: false, status: 409, message: 'The office has not attached the agreement yet.' };
  }
  if (typeof contract.personnelName !== 'string' || !contract.personnelName.trim()) {
    return { ok: false, status: 409, message: 'This contract has no name on it yet. Ask the office.' };
  }
  if (termsSeen(contract) !== seen) return { ok: false, status: 409, message: CHANGED };
  return { ok: true, signature: contract.personnelName };
}
