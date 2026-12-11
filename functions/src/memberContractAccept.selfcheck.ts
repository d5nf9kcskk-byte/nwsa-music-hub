/**
 * A player accepts their own contract (#contract-accept). Run:
 *   node --experimental-strip-types functions/src/memberContractAccept.selfcheck.ts
 *
 * Pins acceptDecision() and termsSeen() (src/shared/contractAccept.ts) and the
 * transaction around them (memberContractAccept.ts) on a stand-in Firestore:
 * the player's page and the function read the terms the same way; a contract
 * is signed only while it is theirs, Sent, with an agreement, and unchanged
 * since they were shown it; the signature is the contract's own name and
 * nothing else on it moves. Then the wiring in personnelIndex.ts and the
 * rules clause that keeps `acceptedBy` the server's (the emulator check,
 * scripts/personnel-rules.emulator-check.mjs, asks the real rules).
 */
import { readFileSync } from 'node:fs';
import type { Firestore } from 'firebase-admin/firestore';
import { ACCEPT_TERMS_KEYS, CHANGED, acceptDecision, termsSeen } from '../../src/shared/contractAccept.ts';
import { MEMBER_CONTRACT_KEYS, memberView } from '../../src/shared/memberView.ts';
import { acceptContract } from './memberContractAccept.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

type Doc = Record<string, unknown>;
const SENT: Doc = {
  personnelId: 'p1', personnelName: 'Kowalczyk, Dominik', category: 'chair', position: 'Section',
  section: 'Flute', seat: 2, ensembleIds: ['orchestra'], startDate: '2027-03-01', endDate: '2027-03-21', season: 'Spring 2027',
  baseRateCents: 11000, baseRateBasis: 'per-service', baseRateQuantity: 6,
  lineItems: [{ id: 'doubling', type: 'Doubling', label: 'Piccolo', amountCents: 2000, basis: 'per-service', quantity: 6 }],
  termsText: '{{orgName}} engages {{name}} at {{baseRate}}.', templateId: 't1', templateVersion: 1,
  status: 'Sent', notes: 'Office only.', createdAt: 1, updatedAt: 2, updatedBy: 'Office', updatedByRole: 'director',
};
/** What the player's page holds: memberHome's projection, as it arrives over the wire. */
const shown = (d: Doc, id = 'c1') => JSON.parse(JSON.stringify(memberView('p1', {}, {}, [{ id, data: d }], []))).contracts[0] as Doc;

// ── The terms: the same answer from the page and from the stored doc ──
check(termsSeen(shown(SENT)) === termsSeen(SENT), 'the projection the page holds and the stored doc give the same terms');
check(ACCEPT_TERMS_KEYS.every(k => (MEMBER_CONTRACT_KEYS as readonly string[]).includes(k)), 'the terms are only fields the player is shown');
check(['status', 'signedAt', 'countersignedAt'].every(k => !ACCEPT_TERMS_KEYS.includes(k)), 'the lifecycle is not part of the terms');
for (const k of ACCEPT_TERMS_KEYS) {
  check(termsSeen({ ...SENT, [k]: k === 'lineItems' ? [] : k.endsWith('Cents') || k === 'seat' || k.endsWith('Quantity') ? 1 : ['x'] }) !== termsSeen(SENT),
    `a change to ${k} changes the terms`);
}
check(termsSeen({ ...SENT, notes: 'Changed.', updatedBy: 'Someone else', templateVersion: 9 }) === termsSeen(SENT), 'office-only fields are not part of what the player accepts');
const reordered = { ...SENT, lineItems: [{ quantity: 6, basis: 'per-service', amountCents: 2000, label: 'Piccolo', type: 'Doubling', id: 'doubling' }] };
check(termsSeen(reordered) === termsSeen(SENT), 'key order inside a line item does not count as a change');

// ── The decision ──
const seen = termsSeen(shown(SENT));
const yes = acceptDecision('p1', SENT, seen);
check(yes.ok && yes.signature === 'Kowalczyk, Dominik', 'theirs, Sent, unchanged: yes, signed with the contract\'s own name');
const no = (d: Doc | undefined, s: unknown = seen, who = 'p1') => { const a = acceptDecision(who, d, s); return a.ok ? 0 : a.status; };
check(no(SENT, '') === 400 && no(SENT, null) === 400 && no(SENT, 7) === 400 && no(SENT, 'x'.repeat(200_001)) === 400, 'no terms sent, or too much: refused as a bad request');
check(no(undefined) === 404, 'no such contract: not found');
check(no(SENT, seen, 'p2') === 404 && no(SENT, seen, '') === 404, 'another player\'s contract: the same not found');
check(no({ ...SENT, status: 'Signed' }) === 409 && no({ ...SENT, status: 'Countersigned' }) === 409, 'already signed: refused');
check(no({ ...SENT, status: 'Draft' }) === 409 && no({ ...SENT, status: 'Void' }) === 409, 'taken back or replaced: refused');
check(no({ ...SENT, termsText: '  ' }) === 409 && no({ ...SENT, termsText: undefined }) === 409, 'no agreement attached: refused');
check(no({ ...SENT, personnelName: ' ' }) === 409, 'no name to sign with: refused');
const changed = acceptDecision('p1', { ...SENT, baseRateCents: 10000 }, seen);
check(!changed.ok && changed.status === 409 && changed.message === CHANGED, 'the office changed the rate after it was shown: 409, "changed"');
check(no({ ...SENT, termsText: `${SENT.termsText} More.` }) === 409, 'the office changed the words: 409');
check(acceptDecision('p1', { ...SENT, notes: 'New note.' }, seen).ok, 'a new office note changes nothing the player accepts');

// ── The transaction, on a stand-in Firestore ──
const store = new Map<string, Doc>();
const db = {
  doc: (path: string) => ({ path }),
  runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
    const writes: [string, Doc][] = [];
    const tx = {
      get: async (ref: { path: string }) => ({ exists: store.has(ref.path), data: () => structuredClone(store.get(ref.path)) }),
      update: (ref: { path: string }, d: Doc) => { writes.push([ref.path, d]); },
    };
    const out = await fn(tx);
    for (const [p, d] of writes) store.set(p, { ...store.get(p), ...d });
    return out;
  },
} as unknown as Firestore;
const at = () => 1_800_000_000_000;
store.set('contracts/c1', structuredClone(SENT));
store.set('contracts/c2', { ...structuredClone(SENT), personnelId: 'p2', personnelName: 'Someone Else' });

const before = structuredClone(store.get('contracts/c1'));
check((await acceptContract(db, 'p1', 'dominik@orchestra.test', { contractId: 'c1', seen: termsSeen(shown({ ...SENT, baseRateCents: 9000 })) }, at)).status === 409,
  'shown one rate, stored another: refused');
check(JSON.stringify(store.get('contracts/c1')) === JSON.stringify(before), 'and nothing was written');
check((await acceptContract(db, 'p1', 'dominik@orchestra.test', { contractId: 'c2', seen: termsSeen(store.get('contracts/c2')!) }, at)).status === 404,
  'another player\'s contract, even with its own terms: not found');
check(store.get('contracts/c2')!.status === 'Sent', 'and it stays Sent');
for (const body of [{ contractId: '../c1', seen }, { contractId: '', seen }, { contractId: 7, seen }, null, 'c1']) {
  check((await acceptContract(db, 'p1', 'dominik@orchestra.test', body, at)).status === 400, `a malformed request is refused (${JSON.stringify(body)})`);
}

const ok = await acceptContract(db, 'p1', 'dominik@orchestra.test', { contractId: 'c1', seen: termsSeen(shown(store.get('contracts/c1')!)) }, at);
const after = store.get('contracts/c1')!;
check(ok.status === 200 && 'signedAt' in ok && ok.signedAt === at(), 'accepted: answers the server\'s time');
check(after.status === 'Signed' && after.signature === 'Kowalczyk, Dominik' && after.signedAt === at() && after.updatedAt === at(),
  'the contract is Signed, with its own name as the signature, at the server\'s time');
check(after.acceptedBy === 'dominik@orchestra.test', 'acceptedBy is the sign-in that accepted');
const moved = Object.keys({ ...before, ...after }).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k])).sort().join();
check(moved === 'acceptedBy,signature,signedAt,status,updatedAt', `nothing else on the contract moves (${moved})`);
check((await acceptContract(db, 'p1', 'dominik@orchestra.test', { contractId: 'c1', seen: termsSeen(shown(SENT)) }, () => 2)).status === 409
  && store.get('contracts/c1')!.signedAt === at(), 'a second tap is refused and the first signature stands');

// ── The wiring ──
const squash = (s: string) => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/\s+/g, ' ');
const index = squash(readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8'));
const fn = index.slice(index.indexOf('export const memberContractAccept'));
check(fn.length > 0 && index.includes('export const memberContractAccept'), 'personnelIndex.ts exports memberContractAccept, so the AISO deploy ships it');
const signedIn = index.slice(index.indexOf('async function signedInMember'), index.indexOf('const isStaffDoc'));
check(/const member = await signedInMember\(idToken\);/.test(fn)
  && /const claims = await getAuth\(\)\.verifyIdToken\(idToken\)\.catch\(\(\) => null\);/.test(signedIn)
  && /const member = claims \? await memberFromToken\(claims, loadDirector\)\.catch\(\(\) => null\) : null;/.test(signedIn)
  && fn.indexOf("if (!member) { refuse(401") < fn.indexOf('acceptContract('), 'nothing is read until the token is a member sign-in the rules would honour');
check(/acceptContract\(getFirestore\(\), personnelId, member\.email, req\.body\)/.test(fn) && /const personnelId = member\.director\.personnelId;/.test(fn),
  'the person is the entry\'s personnelId and the address the sign-in\'s; the caller sends only the contract and what they saw');
check(!readFileSync(new URL('./index.ts', import.meta.url), 'utf8').includes('memberContractAccept'), 'the school\'s functions (index.ts) know nothing of it');
const accept = readFileSync(new URL('./memberContractAccept.ts', import.meta.url), 'utf8');
check(!/console\./.test(accept), 'memberContractAccept.ts logs nothing');
check(/db\.runTransaction\(/.test(accept) && /tx\.get\(ref\)/.test(accept) && /tx\.update\(ref,/.test(accept), 'the read and the write are one transaction');

// ── The rules: acceptedBy is the server's ──
const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const contracts = squash(rules.slice(rules.indexOf('match /contracts/{doc}'), rules.indexOf('allow delete', rules.indexOf('match /contracts/{doc}'))));
check(/'acceptedBy',[^\]]*\]\)/.test(squash(rules.slice(rules.indexOf('function contractShapeOk()'), rules.indexOf('match /contracts/{doc}')))), 'contractShapeOk lists acceptedBy, so a staff countersign on an accepted contract still saves');
check(contracts.includes("allow create: if isStaff() && contractShapeOk() && request.resource.data.status in ['Draft', 'Sent'] && !request.resource.data.keys().hasAny(['acceptedBy',"), 'no client creates a contract carrying acceptedBy');
check(contracts.includes("allow update: if isStaff() && contractShapeOk() && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['acceptedBy'])"), 'no client sets, changes or removes acceptedBy');

if (failures) { console.error(`memberContractAccept self-check: ${failures} failed`); process.exit(1); }
console.log('memberContractAccept self-check OK');
