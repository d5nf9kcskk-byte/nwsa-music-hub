/**
 * Synced page turns (#reader-longtail): what a leader writes, what a
 * follower believes, and which reader page a lead is on. Run:
 *   node --experimental-strip-types src/director/member/turns.selfcheck.ts
 */
import { bookSpans, wholePart } from './markings.ts';
import { LEAD_FRESH_MS, leadDoc, leadPage, leads, leadsPath, libraryFileOf, ownLeadAt, readLead } from './turns.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const PART = 'members/parts/pc/Flute 1.pdf';
const FILE = 'a1B2c3D4e5F6g7H8i9J0';
const MINE = `members/library/p1/${FILE}`;

// ── What a leader writes ──
check(leadsPath('k') === 'turns/k/leads', 'leads live under the part\'s key');
check(same(leadDoc(3, 1000.4, 'Ana Ruiz'), { page: 3, at: 1000, name: 'Ana Ruiz' }), 'a lead is the page, the time and the name, and nothing else');
check(same(ownLeadAt(PART, 'k', 'p1'), ['turns/k/leads', 'p1']), 'on a part, a leader\'s doc is their own id under the part\'s key');
check(same(ownLeadAt(MINE, 'k', 'p1'), ['library/p1/turns', FILE]), 'on a file of one\'s own library it is kept in that library, where only its owner reads');
check(same(ownLeadAt(MINE, 'k', 'p2'), ['turns/k/leads', 'p2']), 'another owner\'s library path is never treated as one\'s own');
check(libraryFileOf(MINE, 'p2') === '' && libraryFileOf(`members/library/p1/${FILE}/x`, 'p1') === '' && libraryFileOf('members/library/p1/short', 'p1') === '', 'never another owner\'s file, and never a path that is not a library file');
check(libraryFileOf(`members/library/staff:u1/${FILE}`, 'staff:u1') === FILE, 'staff have a library too');
check(leadDoc(0, 1, '').page === 1, 'a page is never under 1');

// ── What a follower believes ──
check(readLead('p1', PART, { page: 2, at: 9, name: 'Ana' })?.page === 2, 'a whole doc is a lead');
for (const bad of [null, undefined, 'x', {}, { page: '2', at: 9 }, { page: 2.5, at: 9 }, { page: 0, at: 9 }, { page: 2 }, { page: 2, at: NaN }]) check(readLead('p1', PART, bad) === null, `${JSON.stringify(bad)} is not a lead`);
check(readLead('p1', PART, { page: 2, at: 9, name: 7 })?.name === '' && readLead('p1', PART, { page: 2, at: 9, name: 'x'.repeat(500) })?.name.length === 100, 'a name that is not text is none, and a long one is cut');

const NOW = 10 * LEAD_FRESH_MS;
const docs = new Map([
  [PART, new Map<string, unknown>([['p1', { page: 4, at: NOW - 1000, name: 'Ana' }], ['p2', { page: 9, at: NOW - LEAD_FRESH_MS - 1, name: 'Ben' }], ['p3', { junk: true }], ['p4', { page: 1, at: NOW + 2 * LEAD_FRESH_MS, name: 'Clock' }]])],
  ['members/parts/pc/Flute 2.pdf', new Map<string, unknown>([['p1', { page: 2, at: NOW - 500, name: 'Ana' }], ['p5', { page: 1, at: NOW - 5000, name: 'Eve' }]])],
]);
{
  const got = leads(docs, NOW);
  check(got.map(l => l.leader).join() === 'p1,p5', 'stale leads, junk and a clock far ahead are left out; the newest turn is first');
  check(got[0].path.endsWith('Flute 2.pdf') && got[0].page === 2, 'a leader in a book is on the part of their latest turn');
  check(leads(new Map(), NOW).length === 0, 'nobody leads an empty list');
}

// ── Which reader page that is ──
{
  const one = wholePart(PART, 'sha');
  check(leadPage(one, { path: PART, page: 7 }) === 7, 'in a single part, the same page');
  check(leadPage(one, { path: 'other', page: 7 }) === 0, 'a lead on another file is nowhere here');
  const book = bookSpans([{ path: 'a', sha256: '', pages: 3 }, { pages: 1 }, { path: 'b', sha256: '', pages: 4 }]);
  check(leadPage(book, { path: 'a', page: 3 }) === 3 && leadPage(book, { path: 'b', page: 1 }) === 5 && leadPage(book, { path: 'b', page: 4 }) === 8, 'in a concert book, the part\'s page mapped past the parts and TACET pages before it');
  check(leadPage(book, { path: 'a', page: 4 }) === 0, 'a page past the end of the part (a longer copy on the leader\'s device) is nowhere');
}

if (failures) { console.error(`\nturns.selfcheck: ${failures} FAILED`); process.exit(1); }
console.log('turns.selfcheck: all checks passed');
