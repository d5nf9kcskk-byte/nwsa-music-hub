/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/importPlan.selfcheck.ts
 *
 * The importer is the only thing standing between a spreadsheet and
 * personnelContacts.extra, which firestore.rules cannot look inside. Pins:
 * a taxpayer or bank column is refused (an account under any common heading
 * too, but a Zelle/Venmo/PayPal account is a handle), an SSN-shaped cell and
 * a bank-number-shaped cell (a phone-shaped one too) outside a phone or
 * payment-handle column are refused, names
 * come out "Last, First", duplicates are skipped, money is whole cents, and
 * unknown columns survive as `extra`.
 */
import { planPersonnelImport, draftContractFor } from './importPlan.ts';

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
assert(draftContractFor(t, dec) === null && ok.notes.length === 1, 'an unreadable fee makes no draft and says so');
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
console.log('importPlan self-check: ok');
