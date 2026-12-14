/**
 * Pins the part rights rules (#reader-addon). Run:
 *   npx tsx src/shared/partRights.selfcheck.ts
 *
 * Hire material must never reach a player without a publisher's permission
 * that is still in date, and nothing already posted may change.
 */
import { cleanRights, partRights, rightsBlock, rightsRefusal } from './partRights.ts';

function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }
const T = '2027-01-10';

// Fallback to the piece's licence; nothing at all = served as before.
assert(partRights({}, undefined) === undefined, 'no rights, no licence: unchanged');
assert(partRights({}, { status: 'public-domain' })?.c === 'pd', 'public-domain licence reads pd');
assert(partRights({}, { status: 'own' })?.c === 'owned' && partRights({}, { status: 'purchased' })?.c === 'owned', 'own/purchased read owned');
assert(partRights({}, { status: 'unknown' }) === undefined, 'other licence: unchanged');
assert(partRights({ rights: { c: 'owned', holder: 'X' } }, { status: 'public-domain' })?.c === 'owned', 'the part\'s own rights win');

// A damaged rights entry is held back.
assert(partRights({ rights: 'junk' })?.c === 'hire', 'unreadable rights read as hire');
assert(partRights({ rights: { c: 'free' } })?.c === 'hire', 'unknown class reads as hire');
assert(rightsBlock(partRights({ rights: { c: 'free' } }), T) !== null, 'and are blocked');
assert(partRights({ rights: { c: 'hire', permit: 'p', until: '10 Jan' } })?.until === undefined, 'a bad date is dropped');

assert(partRights({ rights: null })?.c === 'hire', 'rights: null is held back, not read as missing');
assert(partRights({}, { status: 'rental' })?.c === 'hire' && partRights({}, { status: 'cc-by-nc' })?.c === 'hire', 'a never-upload licence reads as hire');
assert(rightsBlock(partRights({}, { status: 'rental' }), T) !== null, 'and is blocked');
assert(partRights({ rights: { c: 'hire', permit: 'p', until: '2027-02-30' } })?.until === undefined, 'an impossible date is dropped');
// Blocking.
assert(rightsBlock(undefined, T) === null, 'unknown is served');
assert(rightsBlock({ c: 'pd', holder: '' }, T) === null && rightsBlock({ c: 'owned', holder: 'B&H' }, T) === null, 'pd and owned are served');
assert(rightsBlock({ c: 'hire', holder: 'B&H' }, T) !== null, 'hire with no permit is blocked');
assert(rightsBlock({ c: 'hire', holder: 'B&H', permit: 'email 1 Dec' }, T) !== null, 'hire with no end date is blocked');
assert(rightsBlock({ c: 'hire', holder: 'B&H', until: '2027-02-01' }, T) !== null, 'hire with an end date but no permit is blocked');
assert(rightsBlock({ c: 'hire', holder: 'B&H', permit: 'p', until: T }, T) === null, 'served through the end date itself');
assert(rightsBlock({ c: 'hire', holder: 'B&H', permit: 'p', until: '2027-01-09' }, T) !== null, 'blocked the day after');

// What a librarian may send.
assert(rightsRefusal(undefined, T) !== null && rightsRefusal({ c: 'rental' }, T) !== null, 'class required');
assert(rightsRefusal({ c: 'pd' }, T) === null, 'pd needs nothing else');
assert(rightsRefusal({ c: 'owned' }, T) !== null && rightsRefusal({ c: 'owned', holder: 'Bärenreiter' }, T) === null, 'owned needs a holder');
assert(rightsRefusal({ c: 'hire', holder: 'B&H' }, T) !== null, 'hire needs a permit');
assert(rightsRefusal({ c: 'hire', holder: 'B&H', permit: 'p' }, T) !== null, 'hire needs an end date');
assert(rightsRefusal({ c: 'hire', holder: 'B&H', permit: 'p', until: '2027-01-09' }, T) !== null, 'not an ended one');
assert(rightsRefusal({ c: 'hire', holder: 'B&H', permit: 'p', until: '2027-03-01' }, T) === null, 'hire with permit and date');
assert(rightsRefusal({ c: 'owned', holder: 'x'.repeat(201) }, T) !== null, 'length capped');
assert(rightsRefusal({ c: 'hire', holder: 'B', permit: 'p', until: '2027-99-99' }, T) !== null, 'not an impossible date');
assert(rightsRefusal({ c: 'hire', holder: 'B', permit: 'p', until: '2031-01-01' }, T) !== null && rightsRefusal({ c: 'hire', holder: 'B', permit: 'p', until: '2030-12-31' }, T) === null, 'not more than three years ahead');

// Stored shape.
assert(JSON.stringify(cleanRights({ c: 'pd' })) === '{"c":"pd","holder":"Public domain"}', 'pd stored');
assert(JSON.stringify(cleanRights({ c: 'owned', holder: ' B ', permit: 'stray', until: '2027-01-01', extra: 1 })) === '{"c":"owned","holder":"B"}', 'owned keeps no stray fields');
assert(JSON.stringify(cleanRights({ c: 'hire', holder: 'B', permit: 'p', until: '2027-03-01' })) === '{"c":"hire","holder":"B","until":"2027-03-01","permit":"p"}', 'hire stored');

console.log('partRights selfcheck: OK');
