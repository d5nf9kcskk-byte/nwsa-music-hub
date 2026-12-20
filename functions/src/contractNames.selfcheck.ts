/**
 * A contract names the person it points at (#contract-name). Run:
 *   node --experimental-strip-types functions/src/contractNames.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { nameFollows } from './contractNames.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

const contracts = [
  { id: 'draft', data: { status: 'Draft', personnelName: 'Old, Name' } },
  { id: 'sent', data: { status: 'Sent', personnelName: 'Old, Name' } },
  { id: 'signed', data: { status: 'Signed', personnelName: 'Old, Name', signature: 'Old, Name' } },
  { id: 'counter', data: { status: 'Countersigned', personnelName: 'Old, Name' } },
  { id: 'void', data: { status: 'Void', personnelName: 'Old, Name' } },
  { id: 'same', data: { status: 'Sent', personnelName: 'New, Name' } },
];
const p = nameFollows({ name: 'Old, Name' }, { name: 'New, Name' }, contracts, 7);
check([...p.keys()].sort().join() === 'draft,sent', 'a rename reaches Draft and Sent contracts only: never a signed, countersigned or void one, nor one already right');
check(p.get('sent')?.personnelName === 'New, Name' && p.get('sent')?.mailQuietAt === 7 && p.get('sent')?.updatedAt === 7, 'the write is quiet (no "was updated" email)');
check(nameFollows({ name: 'A' }, { name: 'A', section: 'Oboe' }, contracts, 1).size === 0, 'no rename, no write');
check(nameFollows(undefined, { name: 'A' }, contracts, 1).size === 0, 'a new person is no rename');
check(nameFollows({ name: 'A' }, { name: '  ' }, contracts, 1).size === 0, 'a blank name is never copied onto a contract');

// The signature is the contract's own name (contractAccept.ts), so it is only right while the name is.
const sent = { ...contracts[1].data, ...p.get('sent') } as Record<string, unknown>;
check(JSON.stringify(sent).includes('New, Name') && !JSON.stringify(sent).includes('Old, Name'), 'a followed contract carries only the new name');

const index = readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8');
check(/export const contractNameFollows = firestore\.document\('personnel\/\{id\}'\)\.onUpdate/.test(index), 'personnelIndex.ts exports the trigger, so the AISO deploy ships it');
if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('contractNames: ok');
