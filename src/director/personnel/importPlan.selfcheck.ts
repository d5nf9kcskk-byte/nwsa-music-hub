/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/importPlan.selfcheck.ts
 *
 * The importer is the only thing standing between a spreadsheet and
 * personnelContacts.extra, which firestore.rules cannot look inside. Pins:
 * a taxpayer or bank column is refused (an account under any common heading
 * too, but a Zelle/Venmo/PayPal account is a handle), an SSN-shaped cell and
 * a bank-number-shaped cell (a phone-shaped one too) outside a phone or
 * payment-handle column are refused (naming the row and column), names
 * come out "Last, First", duplicates are skipped, money is whole cents, and
 * unknown columns survive as `extra`. Also: the personnel sheet's own layout
 * and the Hub's own Roster CSV import as they should, a second column never
 * replaces a first, and the preview's notes (near twins, shared emails,
 * surnames, sections taken from the instrument) are said.
 */
import { scoreOrderRank } from '../scoreOrder.ts';
import { planPersonnelImport, draftContractFor } from './importPlan.ts';
import { rosterCsv } from './personnelCsv.ts';
import { formatPhone, withPhones, withoutExt } from './phoneFormat.ts';
import { telHref } from './paperCalls.ts';
import { delimiterOf, parseDelimited } from '../roster/rosterCsv.ts';
import type { Personnel } from '../types.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const ok = planPersonnelImport(
  'Name,Instrument,Section,Seat,Email,Phone,Zelle,W-9,Fee,Services,Locker\n'
  + 'Rania Khoury,Flute,Flute,1,r@example.org,555-0101,r@example.org,yes,$110,4,12\n'
  + '"Okwuosa, Amara",Violin,Violin I,1,,,,no,150.50,,\n'
  + 'Rania Khoury,Flute,,,,,,,,,\n'
  + ',Oboe,,,,,,,,,\n'
  + 'Tobi Oyelaran,Oboe,,2,,,,,ten,,\n',
  ['Seo, Minjun'],
);
assert(!ok.refused, 'a clean file is not refused');
assert(ok.people.length === 3, `3 people, got ${ok.people.length}`);
const [r, a, t] = ok.people;
assert(r.name === 'Khoury, Rania', 'First Last becomes Last, First');
assert(a.name === 'Okwuosa, Amara', 'Last, First is left alone');
assert(r.payMethod === 'zelle' && r.payHandle === 'r@example.org', 'a Zelle column is a handle with the method implied');
assert(r.w9Status === 'on-file' && a.w9Status === 'not-requested', 'W-9 is a status');
assert(r.extra.Locker === '12', 'an unknown column is kept as extra');
assert(r.feeCents === 11000 && r.services === 4, 'fee in cents and services');
assert(a.feeCents === 15050, '150.50 is 15050 cents');
const dec = { id: 'k-dec', date: '2027-12-12', ensembleIds: ['orch'] };
const d = draftContractFor(r, dec)!;
assert(d.baseRateBasis === 'per-service' && d.baseRateQuantity === 4 && d.category === 'chair', 'fee with services is a per-service chair contract');
assert(draftContractFor(a, dec)!.baseRateBasis === 'flat', 'fee with no services is flat');
assert(draftContractFor(t, dec) === null && ok.notes.some(n => /Row 6: .*“ten” is not a dollar amount/.test(n)), 'an unreadable fee makes no draft and says so');
// The draft is for the concert picked on the screen, never every service of the ensemble forever.
assert(JSON.stringify(d.eventIds) === '["k-dec"]' && d.startDate === '2027-12-12' && d.endDate === '2027-12-12'
  && JSON.stringify(d.ensembleIds) === '["orch"]', 'an imported fee drafts a contract for the picked concert only');
assert(draftContractFor(r, null) === null, 'with no concert picked, a fee drafts nothing');
assert(ok.skipped.length === 2, 'a repeat and a blank name are skipped');

for (const header of ['SSN', 'Tax ID', 'EIN', 'Bank account number', 'Routing number', 'Taxpayer ID']) {
  const p = planPersonnelImport(`Name,${header}\nA B,x`, []);
  assert(p.refused && p.people.length === 0, `${header} column must be refused`);
}
assert(planPersonnelImport('Name,Notes\nA B,078-05-1120', []).refused, 'an SSN-shaped cell is refused');
assert(planPersonnelImport('Name,Notes\nA B,12-3456789', []).refused, 'an EIN-shaped cell is refused');
assert(!planPersonnelImport('Name,Phone\nA B,555-0101', []).refused, 'a phone number is not an SSN');
assert(planPersonnelImport('Instrument\nFlute', []).refused, 'no name column is refused');

// Bank details under the headings a manager actually types (pre-invitation review).
for (const header of ['Account', 'Acct #', 'Accounts', 'Banking', 'Bank info', 'Direct deposit', 'Direct Dep.', 'Checking', 'Savings', 'ABA', 'SWIFT', 'Zelle account number',
  'Acc #', 'Acc. No.', 'Dir. dep.', 'Dir dep', 'ACH', 'Transit #', 'Wire', 'Wire info', 'Beneficiary', 'Sort code']) {
  const p = planPersonnelImport(`Name,${header}\nA B,x`, []);
  assert(p.refused && p.people.length === 0, `${header} column must be refused`);
}
for (const header of ['Zelle account', 'Venmo acct', 'PayPal Account', 'Zelle acc', 'Accompanist', 'Notes', 'Payment', 'Coach', 'Director', 'Sort order', 'Section']) {
  assert(!planPersonnelImport(`Name,${header}\nA B,x`, []).refused, `${header} column is not a bank column`);
}
assert(planPersonnelImport('Name,Zelle account\nA B,004512345678', []).refused, 'a bank number in a Zelle account column is still refused');
const hidden = planPersonnelImport('Name,Notes\nA B,0045 1234 5678', []);
assert(hidden.refused && /“Notes”/.test(hidden.refused), 'a bank-number-shaped cell under any heading is refused, naming its column');
assert(!planPersonnelImport('Name,Phone,Emergency phone\nA B,404-555-0101,1 404 555 0199', []).refused, 'phone numbers are not bank numbers');
assert(!planPersonnelImport('Name,Zip,Seat,Fee,Services\nA B,30303,12,$1250.00,4', []).refused, 'a ZIP, a seat, a fee and a count are not bank numbers');
for (const v of ['4045550101', '1 404 555 0101', '404-555-0101']) {
  const p = planPersonnelImport(`Name,Notes\nA B,${v}`, []);
  assert(p.refused && /“Notes”/.test(p.refused), `outside a phone column, ${v} (phone-shaped) is refused as a possible account`);
}
assert(planPersonnelImport('Name,Info\nA B,4045550101', []).refused, 'under "Info" too');
assert(!planPersonnelImport('Name,Zelle\nA B,404-555-0101', []).refused, 'a Zelle handle may be a phone number');

// A refusal says where (pre-invitation review), and "Tin whistle" is an instrument.
const ssnAt = planPersonnelImport('Name,Zip\nA B,30303\nC D,303091234', []).refused ?? '';
assert(/row 3, column “Zip”/.test(ssnAt), `an SSN-shaped cell is refused naming its row and column, got: ${ssnAt}`);
assert(/row 2, column “Notes”/.test(hidden.refused ?? ''), 'a bank-number cell names its row too');
for (const header of ['TIN', 'TIN #', 'Payee TIN no.', 'TIN number', 'TIN on file', 'TIN (last 4)', 'Taxpayer TIN (required)']) {
  assert(planPersonnelImport(`Name,${header}\nA B,x`, []).refused, `${header} column must be refused`);
}
assert(!planPersonnelImport('Name,Tin whistle\nA B,yes', []).refused, 'a Tin whistle column is not a taxpayer id');

// Long digits: a phone column takes a phone number only, and no other cell
// takes a bank-number-length run of digits, even inside other words.
for (const header of ['Phone', 'Emergency phone']) {
  const p = planPersonnelImport(`Name,${header}\nA B,004512345678`, []).refused ?? '';
  assert(new RegExp(`row 2, column “${header}”`).test(p), `an account number under ${header} is refused, got: ${p}`);
}
for (const [header, v] of [['Doubles', '"Clarinet, 12345678"'], ['Seat', 'Part 12345678'], ['Notes', 'acct 0045 1234 5678']]) {
  const p = planPersonnelImport(`Name,${header}\nA B,${v}`, []).refused ?? '';
  assert(new RegExp(`row 2, column “${header}”`).test(p), `a digit run in ${header} (${v}) is refused, got: ${p}`);
}
const longOk = planPersonnelImport('Name,Paid,Address,Email,Seat\nA B,12/11/2026,"12 Main St, Atlanta GA 30303-1234",ab19871234@example.org,Part 150', []);
assert(!longOk.refused, `a date, a ZIP+4 and digits in an email are not bank numbers: ${longOk.refused}`);
// Dates and times are not bank numbers, written any of the usual ways; the
// digits next to one still are.
for (const v of ['2026-12-11', '2026-12-11T19:30', '2026-12-11 19:30:00', '12-11-2026', 'Dec 11 2026 19:30', '12/11/2026 1930']) {
  const p = planPersonnelImport(`Name,Paid\nA B,${v}`, []);
  assert(!p.refused, `a date or time (${v}) is not a bank number: ${p.refused}`);
}
for (const v of ['2026-12-11 12345678', '1234-56-78', '20261211']) {
  const p = planPersonnelImport(`Name,Notes\nA B,${v}`, []).refused ?? '';
  assert(/row 2, column “Notes”/.test(p), `a digit run beside or shaped like a date (${v}) is still refused, got: ${p}`);
}
assert(longOk.people[0].seat === undefined && longOk.people[0].extra.Seat === 'Part 150', 'a seat over 99 is kept as a note, not a seat');

// A chair contract needs an Instrument, or a section (own cell or heading)
// the ranking table reads as an instrument. A crew heading stays Staff.
const secOnly = planPersonnelImport('Name,Section,Fee\nA B,Bass,200\nC D,Stage crew,100', []).people;
assert(draftContractFor(secOnly[0], dec)?.category === 'chair', 'a Section naming an instrument drafts a chair contract');
assert(draftContractFor(secOnly[1], dec)?.category === 'staff', 'a Section naming a crew drafts a staff contract');
const heads = planPersonnelImport(',Part/Seat,Name,Payment\nFlute,2/2,,\n,1,Fay Fluter,200\nBasses,1/1,,\n,1,Bo Bassman,200\nStaff,1/1,,\n,,Lu Librarian,100\n', []).people;
assert(heads.length === 3 && draftContractFor(heads[0], dec)?.category === 'chair' && draftContractFor(heads[0], dec)?.position === 'Section', 'a player under a "Flute" heading drafts a chair contract');
assert(draftContractFor(heads[1], dec)?.category === 'chair', 'a player under a "Basses" heading drafts a chair contract');
assert(draftContractFor(heads[2], dec)?.category === 'staff', 'a row under a "Staff" heading drafts a staff contract');
const crew = planPersonnelImport(',Part/Seat,Name,Instrument,Payment\nStage crew,,,,\n,,Sam Rigger,,100\nHorn,1/1,,,\n,1,Hal Horner,Horn,250\n', []);
assert(crew.people[0].section === 'Stage crew' && draftContractFor(crew.people[0], dec)?.category === 'staff' && draftContractFor(crew.people[0], dec)?.position === 'Staff', 'a row under a crew heading is not a chair');
assert(draftContractFor(crew.people[1], dec)?.category === 'chair', 'a row with an Instrument is a chair');
// An archived row with a fee drafts nothing.
assert(draftContractFor(planPersonnelImport('Name,Instrument,Status,Fee\nA B,Flute,Archived,200', []).people[0], dec) === null, 'an archived row drafts no contract');

// The personnel sheet's own headings: Part/Seat, Payment, a second Email, and
// a row per section heading the players below it.
const sheet = planPersonnelImport(
  ',Part/Seat,Name,Email,Phone,Confirmed,Payment,Extra,Paid,Email 1,Category 2\n'
  + 'Violin 1,2/3,,,,,,,,,\n'
  + ',1,Ada Whitlock,ada@example.org,404-555-0101,Y,250,,,ada.home@example.net,Violin 1\n'
  + ',Viola 2,Bram Okafor,,,,,,,,\n'
  + 'Flute,1/1,,,,,,,,,\n'
  + ',1,Celia Brandt,celia@example.org,,,300,,,,Flute\n',
  [],
);
const [ada, bram, celia] = sheet.people;
assert(sheet.people.length === 3 && sheet.skipped.length === 0, `3 players and no skipped heading rows, got ${sheet.people.length} / ${sheet.skipped.join('; ')}`);
// A row with no name but anything else in it is a player left out, never a heading.
const noName = planPersonnelImport(',Part/Seat,Name,Email,Payment\nViolin 1,2/3,,,\n,1,Ada Whitlock,ada@example.org,250\nCello,2,,cello@example.org,250\n,3,Bram Okafor,,\n', []);
assert(noName.skipped.includes('Row 4 has no name'), `a nameless player row is said, got: ${noName.skipped.join('; ')}`);
assert(noName.people[1]?.section === 'Violin 1', 'and the rows below it keep the heading above');
assert(ada.section === 'Violin 1' && ada.seat === 1 && celia.section === 'Flute', 'a section heading row gives the rows below it their section');
assert(bram.section === 'Viola' && bram.seat === 2, '"Viola 2" in Part/Seat is a section and a seat');
assert(ada.feeCents === 25000 && celia.feeCents === 30000, 'Payment is the fee');
assert(ada.email === 'ada@example.org' && ada.extra['Email 1'] === 'ada.home@example.net', 'a second Email column never replaces the first; it is kept as a note');
assert(ada.extra.Confirmed === 'Y' && ada.extra['Category 2'] === 'Violin 1', 'Confirmed and Category 2 are kept as notes');
assert(sheet.headings.includes('Payment: fee') && sheet.headings.includes('Part/Seat: section and seat')
  && sheet.headings.includes('Email 1: a second email, kept as a note') && sheet.headings.includes('Paid: kept as a note'), `the preview says how each heading was read: ${sheet.headings.join(' · ')}`);

// The Hub's own Roster CSV imports back.
const back = planPersonnelImport(rosterCsv([
  { id: 'a', name: 'Khoury, Rania', preferredName: 'Ra', instrument: 'Flute', section: 'Flute', seat: 2, doubles: ['Piccolo', 'Alto Flute'], status: 'Contracted', ensembleIds: [] },
  { id: 'b', name: 'Okwuosa, Amara', instrument: 'Violin', section: 'Violin I', seat: 4, status: 'Inactive', ensembleIds: [] },
] as Personnel[], {
  a: { id: 'a', email: 'r@example.org', phone: '404-555-0101', emergencyName: 'Sami Khoury', emergencyPhone: '404-555-0199', w9Status: 'requested' },
  b: { id: 'b', w9Status: 'not-requested' },
}), []);
const [kr, ao] = back.people;
assert(!back.refused && back.people.length === 2, `the Roster CSV is not refused: ${back.refused}`);
assert(kr.seat === 2 && ao.seat === 4, `"Part 2" and "Stand 2, inside" are seats 2 and 4, got ${kr.seat} / ${ao.seat}`);
assert(kr.phone === '(404) 555-0101' && kr.emergencyPhone === '(404) 555-0199' && kr.emergencyName === 'Sami Khoury', 'Emergency phone never replaces Phone');
assert(kr.preferredName === 'Ra' && JSON.stringify(kr.doubles) === '["Piccolo","Alto Flute"]', 'Goes by and Doubles are read');
assert(Object.keys(kr.extra).length === 0, `nothing in the Hub's own CSV becomes a note: ${JSON.stringify(kr.extra)}`);
assert(kr.w9Status === 'requested' && ao.w9Status === 'not-requested', 'W-9 "not-requested" is not "requested"');
assert(ao.status === 'Inactive', 'an Archived status stays archived');
assert(planPersonnelImport('Name,W-9\nA B,Not requested', []).people[0].w9Status === 'not-requested', 'W-9 "Not requested" is not "requested"');

// ── One look for every phone number (#phone-format, phoneFormat.ts) ──
{
  const US = '(404) 555-0101';
  for (const v of ['4045550101', '404-555-0101', '404.555.0101', '404 555 0101', '(404)555-0101', ' (404) 555-0101 ', '404/555-0101', '404–555–0101', '404\u00a0555\u00a00101',
    '\u202a(404) 555-0101\u202c', '14045550101', '1-404-555-0101', '1 (404) 555-0101', '+1 404 555 0101', '+14045550101', '(+1) 404-555-0101', '+1 (404) 555-0101', US]) {
    assert(formatPhone(v) === US, `"${v}" is ${US}, got "${formatPhone(v)}"`);
  }
  for (const v of ['404-555-0101 x12', '4045550101x12', '(404) 555-0101, ext 12', '404.555.0101 Ext. 12', '1 404 555 0101 extension 12', '404 555 0101 #12', `${US} ext. 12`]) {
    assert(formatPhone(v) === `${US} ext. 12`, `"${v}" keeps its extension one way, got "${formatPhone(v)}"`);
  }
  // Another country's, too few or too many digits, two numbers, words: as typed, only trimmed.
  for (const v of ['', '555-0101', '404-555-010', '404-555-01011', '+44 20 7946 0958', '+65 6123 4567', '65 6123 45678', '01 23 45 67 89', '020 7946 0958', '+404 555 0101', '138 1234 5678', '+86 138 1234 5678',
    '404-555-0101 / 404-555-0102', '404-555-0101 or 404-555-0102', '555-0101 / 102', '555-0101, 102', '404-555-0101 home', 'cell 404-555-0101', '404-555-0101 x', '404-555-0101?', 'call me', '123-45-6789', '404555010112', '1'.repeat(200)]) {
    assert(formatPhone(v) === v && formatPhone(` ${v} `) === v, `"${v}" stays as typed, got "${formatPhone(v)}"`);
  }
  for (const v of ['4045550101 x7', '14045550101', '+44 20 7946 0958', ' 555-0101 ']) assert(formatPhone(formatPhone(v)) === formatPhone(v), `"${v}" twice is the same as once`);
  const c = withPhones({ phone: '4045550101', emergencyPhone: '', payHandle: '4045550101' });
  assert(c.phone === US && c.emergencyPhone === '' && c.payHandle === '4045550101', 'both phone boxes; blank stays blank; never the payment handle');
  assert(!('phone' in withPhones({ emergencyPhone: '1' })), 'a box that was not sent is not added');
  assert(withoutExt(`${US} ext. 12`) === US && telHref(`${US} ext. 12`) === 'tel:4045550101', 'Call dials the number, not the number and the extension run together');
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert(/if \(__ORG_PERSONNEL__\) data = withPhones\(data\);/.test(src('../hooks/usePersonnelContacts.ts')) && /withPhones\(d as/.test(src('./fixtureWrites.ts')), 'every save in the Hub goes through it, the sample build too');
  assert(!/^import/m.test(src('./phoneFormat.ts')), 'phoneFormat.ts has no imports: the functions and plain scripts load it');
}

// The preview counts the rows that say something else than the Hub holds
// for someone already on the roster, and an Instrument cell joins a section
// the ranking table reads as the same instrument before a new one is made.
import { differsFrom, sectionForInstrument } from './importPlan.ts';
import { readFileSync } from 'node:fs';
{
  const held = [
    { name: 'Khoury, Rania', section: 'Flute', seat: 1, status: 'Contracted' as const, instrument: 'Flute', email: 'r@example.org', phone: '555-010-1010' },
    { name: 'Okafor, Wynton', section: 'Horn', seat: 2, status: 'Contracted' as const, instrument: 'Horn' },
    { name: 'Achterberg, Leopold', section: 'Bass', status: 'Contracted' as const, instrument: 'Bass' },
  ];
  const plan = planPersonnelImport(
    'Name,Instrument,Seat,Email,Phone\n'
    + 'Rania Khoury,Flute,1,R@example.org,(555) 010-1010\n'
    + 'Wynton Okafor,Horn,3,,\n'
    + 'Ivo Brandt,Double Bass,,,\n'
    + 'Mina Sato,Basses,,,\n'
    + 'Ola Berg,Violin,,,\n',
    held.map(h => h.name), held);
  assert(plan.differ === 1 && plan.notes.includes('Row 3: the file\'s seat for Okafor, Wynton is not what the Hub holds. The import leaves them as they are: change them on their card.'),
    `one row differs (a seat); letter case and phone punctuation do not: ${plan.differ} ${plan.notes.join(' | ')}`);
  assert(plan.people.find(p => p.name === 'Brandt, Ivo')?.section === 'Bass' && plan.people.find(p => p.name === 'Sato, Mina')?.section === 'Bass',
    'Double Bass and Basses join the section Bass');
  assert(plan.notes.includes('Row 4: Brandt, Ivo\'s instrument “Double Bass” joins the section “Bass”.'), 'the join is said');
  assert(plan.people.find(p => p.name === 'Berg, Ola')?.section === 'Violin', 'no section reads as Violin: a new one');
  const none = { name: 'x', status: 'Contracted' as const, extra: {} };
  assert(differsFrom(none, held[0], false, undefined).length === 0, 'blank cells and a missing Status column say nothing');
  assert(differsFrom({ ...none, status: 'SubList' }, held[0], true, 'flute').join() === 'status', 'a typed status counts; a section in other letter case does not');
  assert(sectionForInstrument('Violin', ['Violin 1', 'Violin 2']) === 'Violin' && sectionForInstrument('Violin', ['Violin 2']) === 'Violin', 'a plain Violin cannot tell 1 from 2: a new section');
  // The ranking reads these pairs as one instrument; the part-book rule
  // (namesInstrument, #288 PAIRED) keeps them apart.
  assert(sectionForInstrument('Piccolo Trumpet', ['Piccolo']) === 'Piccolo Trumpet', 'a piccolo trumpet is not a piccolo');
  assert(sectionForInstrument('Double Bassoon', ['Bassoon']) === 'Double Bassoon', 'a double bassoon is not a bassoon');
  assert(sectionForInstrument('Double Bass', ['Bassoon', 'Bass']) === 'Bass' && sectionForInstrument('Basses', ['Bass']) === 'Bass'
    && sectionForInstrument('Bass', ['Double Bass']) === 'Double Bass' && sectionForInstrument('Basses', ['Double Bass']) === 'Double Bass'
    && scoreOrderRank('Bass') === scoreOrderRank('Double Bass'), 'a bass joins the bass section, whichever name it has');
  assert(sectionForInstrument('Violins', ['Violin 2']) === 'Violins' && sectionForInstrument('Oboes', ['Oboe']) === 'Oboe'
    && sectionForInstrument('Bassoons', ['Double Bassoon']) === 'Bassoons', 'a plural is read as its singular, and nothing more');
  assert(sectionForInstrument('Bassoon', ['Bass']) === 'Bassoon' && sectionForInstrument('Bass Clarinet', ['Clarinet']) === 'Bass Clarinet', 'another instrument never joins');
  assert(sectionForInstrument('Librarian', ['Stage crew']) === 'Librarian' && sectionForInstrument('flute', ['Flute']) === 'Flute', 'an unread name stands alone; the same name in other case joins');
  assert(planPersonnelImport('Name,Instrument\nA B,Flute', []).differ === undefined, 'nothing held, nothing to compare');
  const screen = readFileSync(new URL('./PersonnelImport.tsx', import.meta.url), 'utf8');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  assert(/planPersonnelImport\(text, existingNames, held\)/.test(screen) && /\{plan\.differ \? <> · <strong>\{plan\.differ\}<\/strong>/.test(screen)
    && /held=\{personnel\.map\(p => \(\{ \.\.\.contacts\[p\.id\], \.\.\.p \}\)\)\}/.test(mgr),
  'the Personnel screen hands the roster and its contact cards to the preview, which shows the count');
}

// Re-import, near twins, shared addresses, repeated headings, surnames, sections.
const again = planPersonnelImport(
  'Name,Instrument,Email\n'
  + 'Rania Khoury,Flute,r@example.org\n'
  + 'Perpetua Lindqvist Roy,Cello,p@example.org\n'
  + 'Name,Instrument,Email\n'
  + 'Sami Khoury,Flute,R@example.org\n'
  + 'Wynton Okafor Jr,Horn,\n'
  + 'Leopold van der Achterberg,Bass,\n'
  + 'Sami Khoury,Flute,\n',
  ['Khoury, Rania', 'Lindqvist-Roy, Perpetua'],
);
assert(again.skipped.includes('Row 2: Khoury, Rania is already on the roster. Nothing in this row was changed.'), 'a roster match says nothing was changed');
assert(again.skipped.includes('Row 8: Khoury, Sami is already on row 5 of this file.'), 'a repeat in the file names the row');
assert(again.skipped.includes('Row 4: the heading row again') && !again.people.some(p => p.name === 'Name'), 'a repeated heading row is no person');
assert(again.notes.some(n => /^Row 3: Roy, Perpetua Lindqvist looks like Lindqvist-Roy, Perpetua, who is already on the roster/.test(n)), 'a near twin of a roster name is noted');
const nearOnly = (csv: string, roster: string[]) => planPersonnelImport(csv, roster).notes.filter(n => n.includes(' looks like '));
assert(nearOnly('Name\nRania M. Khoury', ['Khoury, Rania']).length === 1, 'a middle initial is a near twin');
assert(nearOnly('Name\nMary Beth Smith\nPlayer Two Fictional', ['Smith, Mary Ann', 'Fictional, Player One']).length === 0, 'two given names that differ are two people');
assert(planPersonnelImport('Name,Email\nA One,x@example.org\nB Two,X@Example.org', []).notes.some(n => n === 'Row 3: Two, B has the same email as One, A on row 2. One address can sign in as only one player.'), 'a shared email is noted');
assert(again.notes.includes('Row 6: “Wynton Okafor Jr” will be stored as “Jr, Wynton Okafor”. To keep the surname whole, write “Okafor Jr, Wynton” in the file.'), 'a suffix is noted with the spelling that keeps it');
assert(again.notes.some(n => n.includes('write “van der Achterberg, Leopold”')), 'a surname particle is noted');
const caps = planPersonnelImport('Name\nChris Van Dyke\nAna Da Silva', []).notes;
assert(caps.some(n => n.includes('write “Van Dyke, Chris”')) && caps.some(n => n.includes('write “Da Silva, Ana”')), `a capitalized particle is noted too: ${caps.join(' | ')}`);
const pronouns = planPersonnelImport('Name,Preferred pronouns,Preferred name\nA B,they/them,Abe', []).people[0];
assert(pronouns.preferredName === 'Abe' && pronouns.extra['Preferred pronouns'] === 'they/them', 'Preferred pronouns is a note, Preferred name is Goes by');
assert(again.notes[0].startsWith('4 people have no section in the file, so their instrument is used'), `a section taken from the instrument is said: ${again.notes[0]}`);
assert(again.people.find(p => p.name === 'Khoury, Sami')?.section === 'Flute', 'and it is the instrument');
// A row is named by its row in the spreadsheet: blank rows count, and a
// quoted cell over two lines is still one row.
const gaps = planPersonnelImport('Name,Notes\r\n\r\nRania Khoury,"two\nlines"\n\n\nSami Khoury,\n,,\nRania Khoury,\n', []);
assert(gaps.skipped.includes('Row 8: Khoury, Rania is already on row 3 of this file.'), `blank rows are counted, got: ${gaps.skipped.join('; ')}`);
assert(planPersonnelImport('Name,Notes\n\nA B,1234567890123\n', []).refused?.includes('row 3, column “Notes”'), 'a refusal names the row past a blank one');
// A semicolon file (how Excel saves CSV in much of Europe) reads like a comma one.
const semi = planPersonnelImport('Name;Instrument;Email\nAda Whitlock;Violin;ada@example.org\n', []);
assert(!semi.refused && semi.people[0]?.name === 'Whitlock, Ada' && semi.people[0].instrument === 'Violin', `a semicolon file is read, got: ${semi.refused ?? JSON.stringify(semi.people)}`);
assert(planPersonnelImport('Name,"Notes; misc"\n"Whitlock, Ada","a; b"\n', []).people[0]?.name === 'Whitlock, Ada', 'a comma file with a semicolon in one cell stays a comma file');
// Delimiters are counted outside quoted cells only: two semicolons inside a
// quoted heading do not outvote the one comma that separates the columns.
{
  const rows = parseDelimited('Name,"a; b; c"\nAda,x\n');
  assert(rows[0].length === 2 && rows[0][1] === 'a; b; c' && rows[1].join('|') === 'Ada|x', `Name,"a; b; c" is a comma file, got: ${JSON.stringify(rows)}`);
  // One stray quote on the heading row cannot hide its separators: the
  // count stops at the first line, and an odd quote count counts them all.
  assert(delimiterOf('Name;Instru"ment;Email\nAda;Flute;a@x.test\n') === ';', 'a semicolon heading with a stray quote is still a semicolon file');
  assert(delimiterOf('"Name;Instrument;Email\nAda;Flute;a@x.test\n') === ';', 'a stray quote at the start of the heading does not zero the count');
  assert(delimiterOf('Name;Email\nAda, B, C, D;x\nEd, F, G;y\n') === ';', 'the count reads the first line only');
  assert(delimiterOf('Name,"a; b; c"') === ',', 'a one-line file with a quoted cell');
  const tabs = parseDelimited('Name\t"x, y, z"\nAda\tq\n');
  assert(tabs[0].length === 2 && tabs[0][1] === 'x, y, z', 'a tab file with commas inside a quoted heading stays a tab file');
}
console.log('importPlan self-check: ok');
