/**
 * Pins the Student Assistant approval gate (#approvals). Five promises, each
 * one line to break by accident and each one a director would only discover
 * from the wrong thing happening on the public site:
 *
 *  1. Roll is NEVER gated — attendance is the assistant's job and cannot wait.
 *  2. A director's write is never diverted, or approving would queue itself.
 *  3. A cleared field survives the JSON round trip (undefined → CLEAR → undefined).
 *  4. An already-decided action produces no write, so approving twice cannot
 *     apply twice.
 *  5. Every gated collection names a capability that actually exists, so a
 *     proposal can never ask for something no capability grants.
 */
import {
  GATED_COLLECTIONS, GATED_COLLECTION_IDS, EVERY_ASSISTANT, isGatedCollection,
  encodeProposalData, decodeProposalData, CLEAR,
  proposalsApplyTo, applyPlan, pendingCount,
  type PendingAction,
  proposalRows,
} from './pendingActions';
import { ASSISTANT_CAPABILITIES } from './types';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

// 1. Roll — and everything sensitive — is not gated, because it is not routed.
assert(!isGatedCollection('attendance'), 'attendance must never be gated: roll cannot wait on an approval');
assert(!isGatedCollection('lessons') && !isGatedCollection('contacts') && !isGatedCollection('students'),
  'a proposal must never name a collection an assistant could not write anyway');
assert(GATED_COLLECTION_IDS.length === 5, 'the four capability collections plus Read-Aloud, no more');

// 5. Each gated collection maps to a real capability.
for (const [col, cap] of Object.entries(GATED_COLLECTIONS)) {
  assert(cap === EVERY_ASSISTANT || (ASSISTANT_CAPABILITIES as readonly string[]).includes(cap),
    `${col} maps to ${cap}, which is not an assistant capability`);
}

assert(GATED_COLLECTIONS.readAloudItems === EVERY_ASSISTANT,
  'any assistant may propose a talking point; it still waits for a director');

// 2. Who gets diverted.
assert(proposalsApplyTo(['assistant'], false), 'an assistant proposes');
assert(!proposalsApplyTo(['owner'], true), 'the owner writes for real — approving must not queue itself');
assert(!proposalsApplyTo(['director'], true), 'a director writes for real');
assert(!proposalsApplyTo(['director', 'assistant'], true),
  'a director who is also an assistant writes for real — staff wins');
assert(!proposalsApplyTo(['teacher'], false), 'an applied teacher is not on this gate');

// 3. A cleared field survives the round trip. This is the whole reason for the
//    sentinel: JSON.stringify DROPS an undefined value, and these hooks read a
//    dropped key as "leave the old value alone".
const cleared = encodeProposalData({ title: 'Trip', deadline: undefined });
assert(JSON.parse(cleared).deadline === CLEAR, 'a cleared field is encoded, not dropped');
const back = decodeProposalData(cleared);
assert('deadline' in back && back.deadline === undefined, 'CLEAR decodes back to undefined (= delete the field)');
assert(back.title === 'Trip', 'ordinary values ride through untouched');
assert(Object.keys(decodeProposalData('not json')).length === 0, 'unreadable JSON decodes to nothing, never throws');
assert(Object.keys(decodeProposalData('[1,2]')).length === 0, 'a non-object decodes to nothing');

// 4. Only a pending action applies, and only in a shape that makes sense.
const base: PendingAction = {
  id: 'p1', collection: 'announcements', op: 'create', dataJson: '{"title":"Hi"}',
  label: 'Add an announcement', byEmail: 'a@x.org', byName: 'A', submittedAt: 0, status: 'pending',
};
assert(applyPlan(base)?.data.title === 'Hi', 'a pending create applies');
assert(applyPlan({ ...base, status: 'approved' }) === null, 'an approved action never applies again');
assert(applyPlan({ ...base, status: 'declined' }) === null, 'a declined action never applies');
assert(applyPlan({ ...base, status: 'withdrawn' }) === null, 'a withdrawn action never applies');
assert(applyPlan({ ...base, op: 'update' }) === null, 'an update with no target doc is not applicable');
assert(applyPlan({ ...base, docId: 'x' }) === null, 'a create that names a doc id is malformed');
assert(applyPlan({ ...base, op: 'delete', docId: 'x', dataJson: '' })?.op === 'delete', 'a delete applies by id');
assert(applyPlan({ ...base, collection: 'contacts' as never }) === null,
  'an action naming an ungated collection never applies, whatever the rules let through');

// 5. What the director reads is words. It showed "createdAt 1767376400000" and "ensembleIds 2 items".
const said = (op: PendingAction['op'], data: Record<string, unknown>) => Object.fromEntries(
  proposalRows({ ...base, op, docId: op === 'update' ? 'x' : undefined, dataJson: encodeProposalData(data) }, id => (id === 'e1' ? 'Jazz Ensemble' : 'Symphony')).map(r => [r.key, r.value]));
const post = said('create', {
  title: 'Trip', ensembleId: null, createdAt: 1767376400000, createdBy: 'A', expiresOn: '2027-01-08', body: undefined, pinned: true, links: [{ label: 'The form', url: 'https://x.org' }],
});
assert(JSON.stringify(post) === JSON.stringify({ Title: 'Trip', Ensemble: 'Everyone', 'Expires on': 'Fri, Jan 8, 2027', Pinned: 'Yes', Links: 'The form' }),
  `a new post reads as words, without what was never filled in: ${JSON.stringify(post)}`);
const call = said('update', { ensembleIds: ['e1', 'e2'], startTime: '15:30', location: undefined, studentIds: ['a', 'b'], publishAt: 1767376400000 });
assert(call.Ensemble === 'Jazz Ensemble, Symphony' && call['Start time'] === '3:30 PM' && call.Location === '(cleared)' && call.Student === '2 chosen', `a change reads as words: ${JSON.stringify(call)}`);
assert(/^Jan \d, 2026, \d/.test(call['Publish at']), `a moment is a date and a time: ${call['Publish at']}`);
assert(said('delete', {}) && proposalRows({ ...base, op: 'delete', dataJson: '' }, String).length === 0, 'a delete lists nothing');

// The badge counts what is waiting, not what has been dealt with.
assert(pendingCount([base, { ...base, id: 'p2', status: 'approved' }]) === 1, 'only pending actions are counted');

console.log('pendingActions.selfcheck: OK');
