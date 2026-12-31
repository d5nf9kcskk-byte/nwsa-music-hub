/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json --import ./scripts/vite-defines-shim.mjs src/director/personnel/personnelLists.selfcheck.ts
 * Pins Lists and export (#personnel-lists) on invented people: the promised-pay
 * sums (a doubler once, two concerts, a season, Draft, Sent, Void, no total,
 * part paid, two live contracts), who a list is about, that a list holds no
 * more than its reader should see, that every way out carries the same people,
 * and that nothing pasted or opened in a spreadsheet runs as a formula.
 */
import { LISTS, ORDER_LABEL, buildList, cellText, listCopy, listCsv, listFileName, listPrint, listWords, listsFor, pageCols, payRows, whoIn, whoWords, PRIVATE_LINE, type ListData, type ListOut, type Order } from './personnelLists.ts';
import { payrollCsv, rosterCsv } from './personnelCsv.ts';
import { sectionCards, seatRows } from './concertRoster.ts';
import { listPdf } from './listPdf.ts';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { CalendarEvent, Contract, Payment, Personnel } from '../types.ts';

function assert(cond: unknown, msg: string): asserts cond { if (!cond) throw new Error(msg); }
function same(got: unknown, want: unknown, msg: string) {
  assert(JSON.stringify(got) === JSON.stringify(want), `${msg}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
}

const event = (id: string, date: string, title: string, type: CalendarEvent['type'] = 'Concert') =>
  ({ id, date, title, type, ensembleIds: ['orch'], status: 'Scheduled', startTime: '19:30' }) as CalendarEvent;
const A = event('A', '2027-01-03', 'New Year');
const B = event('B', '2027-02-14', 'Winter');
const events = [event('R', '2027-01-02', 'Dress', 'Rehearsal'), A, B];

const person = (id: string, name: string, section?: string, more: Partial<Personnel> = {}): Personnel =>
  ({ id, name, status: 'Contracted', ensembleIds: ['orch'], ...(section ? { section, instrument: section } : {}), ...more }) as Personnel;
const people = [
  person('doubler', 'Dvořák, Ana', 'Flute', { seat: 1 }),
  person('two', 'Nguyễn, Minh', 'Oboe'),
  person('season', 'Łukasz, Piotr', 'Oboe'),
  person('draft', 'Draft, Dee', 'Horn'),
  person('sent', 'Sent, Sam', 'Horn'),
  person('void', 'Void, Vic', 'Horn'),
  person('nototal', 'Hourly, Hal', 'Harp'),
  person('part', 'Part, Pat', 'Violin I', { seat: 2, concertmaster: undefined }),
  person('both', 'Both, Bo', 'Violin I', { seat: 1, sectionLeader: true }),
  person('sub', '=SUM(A1), Eve', 'Violin I', { seat: 3, status: 'SubList' }),
];
const k = (id: string, cents: number, status: Contract['status'], more: Partial<Contract> = {}): Contract =>
  ({ id: `c-${id}`, personnelId: id, personnelName: people.find(p => p.id === id)?.name ?? 'Gone, Gail', category: 'chair', position: 'Section', eventIds: ['A'], ensembleIds: ['orch'],
    baseRateCents: cents, baseRateBasis: 'flat', status, createdAt: 1, ...more }) as Contract;
const contracts = [
  k('doubler', 25000, 'Countersigned', { lineItems: [
    { id: 'double-2', type: 'Doubling', amountCents: 5000, basis: 'one-time' }, { id: 'cartage', type: 'Cartage', amountCents: 2000, basis: 'one-time' }] as Contract['lineItems'] }), // 320
  k('two', 50000, 'Signed', { eventIds: ['A', 'B'] }),
  k('season', 220000, 'Signed', { eventIds: undefined, season: '2026-27', startDate: '2026-09-01', endDate: '2027-05-30' }),
  k('draft', 10000, 'Draft'),
  k('sent', 20000, 'Sent'),
  k('void', 99900, 'Void'),
  k('nototal', 5000, 'Signed', { baseRateBasis: 'hourly' as Contract['baseRateBasis'] }),
  k('part', 11000, 'Signed', { baseRateBasis: 'per-service', baseRateQuantity: 4 }), // 440 est.
  k('both', 25000, 'Signed'),
  { ...k('both', 30000, 'Draft'), id: 'c-both-new', createdAt: 9 },
  { ...k('doubler', 30000, 'Sent', { eventIds: ['B'] }), id: 'c-doubler-B' },
];
const pay = (contract: string, who: string, cents: number, paidOn = '2027-01-04'): Payment =>
  ({ id: `${contract}-${paidOn}`, contractId: contract, personnelId: who, amountCents: cents, paidOn, method: 'check' });
const payments = [pay('c-part', 'part', 14000), pay('c-both', 'both', 25000), pay('c-two', 'two', 10000)];
const doubles = [{ personnelId: 'doubler', n: 2, section: 'Piccolo' }];
const SECRET = { phone: '555-0101', email: 'someone@example.org', address: '1 Invented Way', handle: '@handle' };
const contacts = Object.fromEntries(people.map(p => [p.id, { id: p.id, phone: SECRET.phone, email: SECRET.email, payHandle: SECRET.handle, payMethod: 'check' as const, w9Status: p.id === 'part' ? 'on-file' as const : 'requested' as const, ...(p.id === 'two' ? {} : { address: SECRET.address }) }]));
const cards = sectionCards(seatRows(people, doubles), ['Violin I', 'Horn', 'Flute', 'Piccolo', 'Oboe', 'Harp'].map(name => ({ name, needed: name === 'Horn' ? 5 : name === 'Harp' ? undefined : 1 })), []);
const base: ListData = {
  people, chosen: new Set(), shown: new Set(people.map(p => p.id)), doubles, cards, allPeople: people, contacts, contracts, payments, events, concert: A,
  saidYes: new Set(['doubler', 'two', 'season', 'nototal', 'part', 'both']), rollMarks: [], office: true, today: '2027-01-05', year: '2027',
};
const roster: ListData = { ...base, concert: null, doubles: [], cards: sectionCards(people, undefined, []) };
const list = (id: string, d = base, order?: Order): ListOut => { const def = LISTS.find(l => l.id === id)!; return buildList(def, d, order ?? def.orders[0]); };
const totals = (l: ListOut) => Object.fromEntries(l.totals.map(t => [t.label, t.cells.slice(1).filter(Boolean).map(c => cellText(c))]));
const row = (l: ListOut, name: string) => l.rows.find(r => cellText(r.cells[0]).startsWith(name))!.cells.map(c => cellText(c));

// ── 1. Promised pay on one concert ──
{
  const l = list('promised');
  same(l.rows.length, people.length, 'one row a person: a doubler sits in two sections and is paid once');
  same(row(l, 'Dvořák').slice(2, 6), ['$320.00', '$0.00', '$320.00', 'Signed by both'], 'the doubler: base, doubling and cartage, one time');
  same(row(l, 'Part').slice(2, 5), ['est. $440.00', '$140.00', 'est. $300.00'], 'part paid, and an estimate says so');
  same(row(l, 'Both').slice(2, 7), ['$250.00', '$250.00', '$0.00', 'Signed', 'Another contract on file'], 'two live contracts: the agreed one counts, the other is named');
  same(row(l, 'Hourly').slice(2, 6), ['No total yet', '$0.00', '', 'Signed'], 'no total is never $0');
  same(row(l, 'Void').slice(2, 6), ['', '', '', 'No contract'], 'a Void contract promises nothing');
  same(row(l, 'Draft').slice(2, 6), ['$100.00', '$0.00', '', 'Not sent'], 'Left is blank until the contract takes a payment');
  assert(row(l, 'Nguyễn')[6] === 'Covers 2 concerts: New Year; Winter', `two concerts say so: ${row(l, 'Nguyễn')[6]}`);
  assert(row(l, 'Łukasz')[6].includes('the season (2026-27)'), 'a season says so');
  same(totals(l), {
    'Agreed and signed': ['est. $1,010.00', '$390.00', 'est. $620.00'], // 320 + 440 + 250
    'Sent, not signed': ['$200.00', '$0.00'],
    'Not sent': ['$100.00', '$0.00'],
    'Agreed and signed, more than one concert': ['$2,700.00', '$100.00', '$2,600.00'],
    'No total yet (1 person)': ['$0.00'],
    'No contract (2 people)': ['$0.00'],
  }, 'the subtotals, never one mixed total');
}
// ── 1b. No money owed is hidden (each of these was found by a reviewer) ──
{
  const older = { ...k('both', 7000, 'Signed'), id: 'c-both-old', createdAt: 0 };
  const two: ListData = { ...base, contracts: [...contracts, older] };
  same(list('promised', two).rows.filter(r => cellText(r.cells[0]).startsWith('Both')).length, 2, 'two signed contracts for one concert are two rows; the draft stays a note');
  same(totals(list('promised', two))['Agreed and signed'], ['est. $1,080.00', '$390.00', 'est. $690.00'], 'and both count');
  same(row(list('owed', two), 'Both')[4], '$70.00', 'the unpaid one is still to pay, though the newer is paid');
  assert(list('checks', two).rows.some(r => cellText(r.cells[0]) === 'Bo Both'), 'and there is a check to write');
  const gone: ListData = { ...base, contracts: [...contracts, k('gone', 7000, 'Signed')] };
  same(row(list('owed', gone), 'Gone')[4], '$70.00', 'someone gone from the roster is still owed, on a concert too');
  same(list('promised', gone).who, '10 players, everyone on the screen, and 1 not on the roster now', 'and the heading counts them');
  assert(!payRows({ ...gone, chosen: new Set(['part']) }).some(r => r.gone), 'not when somebody is ticked');
  assert(!payRows({ ...gone, contracts: [...contracts, k('gone', 7000, 'Signed', { eventIds: ['B'] })] }).some(r => r.gone), 'nor from another concert');
  const old = person('old', 'Old, Ona', 'Flute', { status: 'Inactive' });
  same(payRows({ ...roster, allPeople: [...people, old], contracts: [...contracts, k('old', 100, 'Signed')] }).find(r => r.personId === 'old')?.section, 'Flute', 'an archived player keeps their section');
  const paidVoid: ListData = { ...base, payments: [...payments, pay('c-void', 'void', 5000)] };
  for (const d of [paidVoid, { ...paidVoid, concert: null }]) assert(row(list('promised', d), 'Void')[6].includes('$50.00 was paid on a void contract'), 'money paid on a void contract is said');
  same(row(list('cost'), 'Horn').slice(5), ['$300.00', '$0.00', ''], 'a section with nothing signed has nothing left to pay, not $0');
  same(listCopy({ ...list('promised'), rows: [{ group: '', cells: ['x', '', { cents: -4000 }] }], totals: [] }).text.split('\n').at(-1)!.split('\t')[2], '-$40.00', 'an amount taken back copies as it is');
  assert(!list('w9', { ...base, office: false }).cols.some(c => c.h.startsWith('Paid')), 'what each was paid in the year is for the Owner and Admin');
}
// ── 2. The whole roster: every live contract once, never one concert added to another ──
{
  const l = list('promised', roster);
  same(l.rows.length, 12, 'ten live contracts, and two people with none');
  same(totals(l)['Agreed and signed, more than one concert'], ['$2,700.00', '$100.00', '$2,600.00'], 'two concerts and a season are counted once');
  same(totals(l)['Sent, not signed'], ['$500.00', '$0.00'], 'the February contract is here too');
  same(totals(l)['Not sent'], ['$400.00', '$0.00'], 'both drafts');
  assert(l.notes.join(' ').includes('not a full history'), 'the heading says it is what the Hub still holds');
  const twice = payRows({ ...roster, contracts: [...contracts, contracts[1]] }).filter(r => r.personId === 'two');
  same(twice.length, 1, 'the same contract id twice is one row');
  // Money promised to somebody archived or gone is still promised; the archived filter does not pull in the rest.
  const gone = [...contracts, k('gone', 7000, 'Signed')];
  assert(payRows({ ...roster, contracts: gone }).some(r => r.name === 'Gone, Gail'), 'a removed player still owed is listed');
  const old = person('old', 'Old, Ona', 'Horn', { status: 'Inactive' });
  const archived: ListData = { ...roster, allPeople: [...people, old], people: [old], shown: new Set(['old']) };
  same(payRows(archived).map(r => r.name), ['Old, Ona'], 'archived people only');
  same(list('payroll', archived).rows.length, 0, 'and none of the active players in their payroll file');
}
// ── 3. Who is in it ──
{
  const ticked: ListData = { ...base, chosen: new Set(['part', 'draft']), shown: new Set(['two']) };
  same(whoWords(base), '10 players, everyone on the screen', 'everyone');
  same(whoWords(ticked), '2 selected players', 'ticked people win over the screen');
  same(whoIn({ ...base, shown: new Set(['two']) }).map(p => p.id), ['two'], 'a search narrows it');
  for (const def of LISTS) {
    if (['open', 'subs', '1099', 'cost'].includes(def.id)) continue;
    const text = listCsv(buildList(def, ticked, def.orders[0]));
    assert(!/Nguyễn|Dvořák|Hourly/.test(text), `${def.name}: nobody but the ticked people`);
  }
  same(totals(list('promised', { ...base, chosen: new Set(['part']) })), { 'Agreed and signed': ['est. $440.00', '$140.00', 'est. $300.00'] }, 'the sums are of the people in it');
  assert(!list('seating', { ...base, chosen: new Set(['part']) }).rows[0].cells.join().includes('Principal'), 'ticking one player makes nobody a principal');
}
// ── 4. A list holds no more than its reader should see ──
{
  const figures = /\$|\d+\.\d\d\b|contract|fee|paid|owed/i;
  const everything = (l: ListOut) => [listCsv(l), listCopy(l).text, listCopy(l).html.replace(/<[^>]*>/g, ' '), listWords(l), listPrint(l, 'Org')].join('\n');
  for (const id of ['contacts', 'program', 'dayof', 'signin', 'seating', 'subs', 'attendance', 'open']) {
    for (const o of LISTS.find(l => l.id === id)!.orders) {
      const hit = everything(list(id, base, o)).match(figures);
      assert(!hit, `${id} has pay in it: ${hit?.[0]}`);
    }
  }
  for (const id of ['program', 'signin', 'seating', 'attendance', 'open', 'promised', 'owed', 'cost']) {
    const all = everything(list(id));
    for (const [what, v] of Object.entries(SECRET)) assert(!all.includes(v), `${id} has a ${what} in it`);
  }
  for (const id of ['contacts', 'dayof', 'subs', 'waiting']) {
    const all = everything(list(id));
    assert(!all.includes(SECRET.address) && !all.includes(SECRET.handle), `${id} has an address or a pay handle in it`);
  }
  // Anything with pay, a phone, an email or an address says to keep it private, on every way out and in the file's name.
  for (const def of LISTS) for (const d of [base, roster]) {
    if (def.when && !def.when(d)) continue;
    const l = buildList(def, d, def.orders[0]);
    const all = everything({ ...l, private: false });
    if (/\$|555-01|example\.org|Invented Way|\d+\.\d\d,/.test(all)) assert(def.private, `${def.name} is not marked private`);
    if (!def.private) continue;
    assert(listWords(l).includes(PRIVATE_LINE) && listPrint(l, '').includes(PRIVATE_LINE) && listCopy(l).text.includes(PRIVATE_LINE), `${def.name}: keep this private`);
    assert(l.plainFile || listCsv(l).includes(PRIVATE_LINE), `${def.name}: keep this private, in the CSV`);
    assert(listFileName(l, d, 'csv').includes('-private-'), `${def.name}: in the file name`);
  }
  assert(!listsFor({ ...base, office: false }).some(l => l.id === '1099'), 'the 1099s are for the Owner and Admin');
  same(listsFor(roster).filter(l => ['cost', 'dayof', 'attendance', 'program', 'waiting', 'open'].includes(l.id)).length, 0, 'a concert list needs a concert');
  same(LISTS[0].id, 'promised', 'promised pay comes first');
}
// ── 5. Today's files come out as they always did ──
{
  same(listCsv(list('roster', base, 'section')).split('\r\n').sort(), rosterCsv(people, contacts).split('\r\n').sort(), 'the roster file');
  const now = contracts.filter(c => c.eventIds?.includes('A') || c.id === 'c-season');
  same(listCsv(list('payroll')).split('\r\n').sort(), payrollCsv(now, payments, contacts, events).split('\r\n').sort(), "the bookkeeper's file");
  // Its rows and what they are sorted by stay together, a Void one with money on it included.
  const paidVoid = { ...base, payments: [...payments, pay('c-void', 'void', 500)] };
  for (const o of ['name', 'largest', 'contract'] as const) {
    const l = list('payroll', paidVoid, o);
    assert(l.rows.length === 10 && row(l, 'Void').includes('Void'), 'a voided contract with a payment stays in the file');
    if (o === 'contract') for (const r of l.rows) { const i = l.cols.findIndex(c => c.h === 'Contract status'); same(cellText(r.cells[i], l.cols[i]), r.group, 'sorted by its own status'); };
  }
}
// ── 6. The other lists ──
{
  same(list('owed').rows.map(r => cellText(r.cells[0])), ['Dvořák, Ana', 'Hourly, Hal', 'Łukasz, Piotr', 'Nguyễn, Minh', 'Part, Pat'], 'signed, with something left or no total to say so');
  same(list('owed').who, '5 of 10 players, everyone on the screen', 'a list that leaves people out says so');
  const checks = list('checks');
  same(checks.rows[0].group, 'No address on file', 'who stops a check comes first');
  assert(!checks.rows.some(r => /Hal|Draft|Sent|Both/.test(cellText(r.cells[0]))), 'a check only where a signed contract still owes a known amount');
  same(totals(checks), { 'Agreed and signed': ['est. $620.00'], 'Agreed and signed, more than one concert': ['$2,600.00'] }, 'the checks add up to what is left');
  assert(checks.notes.some(n => n.startsWith('1 signed contract left out')), 'and say who is left out');
  const cost = list('cost');
  same(row(cost, 'Flute'), ['Flute', '1', '$250.00', '$50.00', '$20.00', '$320.00', '$0.00', '$320.00'], 'the doubler costs one section once');
  assert(!cost.rows.some(r => r.cells[0] === 'Piccolo'), 'and the other section nothing');
  same(row(cost, 'Contracts for')[5], '$2,700.00', 'more than one concert has a line of its own');
  same(cost.rows.map(r => r.cells[0]), ['Violin I', 'Horn', 'Flute', 'Contracts for more than one concert'], "in the concert's own order; nobody's cost is guessed at where there is no total");
  same(list('seating').rows.filter(r => r.cells[0] === 'Dvořák, Ana').map(r => r.group), ['Flute', 'Piccolo'], 'a doubler is on the seating list in both sections');
  const open = list('open');
  same(open.rows.map(r => r.cells.map(c => cellText(c))), [['Horn', '5', '3', '2'], ['Harp', 'Not set', '1', '']], 'open chairs, and the sections nobody set apart');
  same(list('waiting').rows.map(r => cellText(r.cells[0])).sort(), ['=SUM(A1), Eve', 'Draft, Dee', 'Sent, Sam', 'Void, Vic'].sort(), 'still waiting on');
  same(list('program').rows.slice(0, 2).map(r => r.cells), [['Bo Both', 'Violin I', 'Principal'], ['Pat Part', 'Violin I', '']], 'first name first, principal marked');
  assert(!list('w9').rows.some(r => cellText(r.cells[0]).startsWith('Part')), 'a W-9 on file is not chased');
  same(totals(list('1099')), { 'Paid to everyone here in 2027': ['$490.00'] }, 'the year, by the day of each payment');
}
// ── 7. Every order and every way out ──
{
  same(list('promised', base, 'largest').rows.slice(0, 3).map(r => cellText(r.cells[2])), ['$2,200.00', '$500.00', 'est. $440.00'], 'largest first');
  same([...new Set(list('promised', base, 'section').rows.map(r => r.group))], ['Violin I', 'Horn', 'Flute', 'Oboe', 'Harp'], "the concert's section order, not score order");
  for (const d of [base, roster]) for (const def of listsFor(d)) for (const o of def.orders) {
    assert(ORDER_LABEL[o], o);
    const l = buildList(def, d, o);
    assert(l.rows.every(r => r.cells.length === l.cols.length) && l.totals.every(t => t.cells.length === l.cols.length), `${def.name}: a cell for every column`);
    assert(pageCols(l)[0].i === 0, `${def.name}: the name is never left out`);
    const names = l.rows.map(r => cellText(r.cells[0]));
    for (const out of [listWords(l), listPrint(l, '')]) for (const n of names) assert(out.includes(n), `${def.name}: ${n} is in every way out`);
    for (const text of [listCsv(l), listCopy(l).text]) assert(!/(^|[,\t\n"])=SUM/.test(text), `${def.name}: a name that looks like a formula is guarded`);
  }
  const words = listWords(list('promised'));
  assert(words.includes('Dvořák, Ana: $320.00, left $320.00, Signed by both'), `one short line a person:\n${words}`);
  const markup = listPrint({ ...list('promised'), title: '<b>&' }, 'x');
  assert(markup.includes('&#60;b&#62;&#38;'), 'words are never markup');
  assert(listCsv(list('promised')).includes('"Dvořák, Ana",Flute,320.00,0.00,320.00,Signed by both,,\r\n'), `money goes to a spreadsheet as a number:\n${listCsv(list('promised'))}`);
  same(listFileName(list('promised'), base, 'pdf'), 'promised-pay-new-year-private-2027-01-05.pdf', 'the file name');
}
// ── 8. The PDF: Letter paper, headings on every page, every name and amount on the paper ──
{
  // Node has no canvas, so a name Helvetica cannot write gets a blank picture here. A browser draws it.
  const dot = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
  const l = list('promised');
  const many = { ...l, rows: Array.from({ length: 100 }, (_, i) => ({ ...l.rows[i % l.rows.length], cells: [`Invented${i}, Very Long First Name`, ...l.rows[i % l.rows.length].cells.slice(1)] })) };
  const pdf = await getDocument({ data: await listPdf(many, 'Orchestra', 'January 5, 2027', () => ({ png: dot, width: 20, height: 10, up: 8 })) }).promise;
  assert(pdf.numPages > 1, 'a hundred people are more than one page');
  let all = '';
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const [, , w, h] = page.view;
    same([w, h].sort((a, b) => a - b), [612, 792], 'Letter paper');
    const items = (await page.getTextContent()).items.filter(i => 'str' in i && i.str.trim()) as { str: string; transform: number[]; width: number }[];
    for (const i of items) assert(i.transform[4] >= 0 && i.transform[4] + i.width <= w && i.transform[5] > 0 && i.transform[5] < h, `"${i.str}" is on the paper`);
    const words = items.map(i => i.str).join(' ');
    for (const c of ['Name', 'Promised', 'Left', PRIVATE_LINE, `Page ${n} of ${pdf.numPages}`]) assert(words.includes(c), `page ${n} says ${c}`);
    all += ` ${words}`;
  }
  for (let i = 0; i < 100; i++) assert(all.includes(`Invented${i},`), `player ${i} is in the PDF`);
  for (const t of l.totals) assert(all.includes(t.label), `${t.label} is in the PDF`);
}
console.log('personnelLists self-check: ok');
