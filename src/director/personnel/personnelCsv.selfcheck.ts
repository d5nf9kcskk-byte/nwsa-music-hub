/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/personnelCsv.selfcheck.ts
 * Pins the payroll arithmetic (integer cents to plain dollars), that a name
 * which looks like a formula is neutralized, a pay handle and a phone keep
 * the apostrophe and a plain number does not, that a Void contract is left out
 * unless money was paid on it, the concert column, the W-9 words, and the
 * stand and inside/outside wording.
 */
import { payrollCsv, rosterCsv, form1099Csv, paymentYears } from './personnelCsv.ts';
import { csvValueEscape } from '../../shared/csv.ts';
import { seatLabel, calledIds, draftBlocksInvite, isRollMark, waitsOnDraft, rollStamp, withRollStamp, ROLL_CALL_KEY } from './personnelOrder.ts';
import { readFileSync } from 'node:fs';
import type { Contract, Payment } from '../types.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const c = (id: string, name: string, status: Contract['status']): Contract => ({
  id, personnelId: `p-${id}`, personnelName: name, category: 'chair', position: 'Section', section: 'Violin I',
  baseRateCents: 11000, baseRateBasis: 'per-service', baseRateQuantity: 4,
  lineItems: [{ id: 'l', type: 'Cartage', amountCents: 2550, basis: 'per-service', quantity: 4 }], status,
});
const pay = (contractId: string, amountCents: number, paidOn: string): Payment =>
  ({ id: `${contractId}${paidOn}`, contractId, personnelId: `p-${contractId}`, amountCents, paidOn, method: 'zelle' });

const csv = payrollCsv(
  [c('a', 'Khoury, Rania', 'Countersigned'), c('b', '=HYPERLINK("x")', 'Signed'), c('v', 'Void, Vic', 'Void')],
  [pay('a', 20000, '2027-01-01'), pay('a', 24200, '2027-01-03')],
  { 'p-a': { id: 'p-a', payMethod: 'zelle', payHandle: 'r@example.org', w9Status: 'on-file' } },
);
const lines = csv.split('\r\n');
assert(lines.length === 3, `header + 2 rows (void left out), got ${lines.length}`);
assert(lines[1].includes('542.00,442.00,100.00,2027-01-03'), `total 542.00, paid 442.00, owed 100.00, last paid: ${lines[1]}`);
assert(lines[1].includes('Zelle,r@example.org,On file'), `pay method, handle and the W-9 in words ride along: ${lines[1]}`);
assert(lines[0].includes(',Concert,Date,Contract status,') && lines[1].includes(',Season,,Countersigned,'), `a contract with no concert reads Season: ${lines[1]}`);
{
  // Money paid on a contract later voided stays in the bookkeeper's file, under its concert's name.
  const voided = payrollCsv([{ ...c('v', 'Void, Vic', 'Void'), eventIds: ['nyc'], startDate: '2027-01-03' }], [pay('v', 5000, '2027-01-02')], {}, [{ id: 'nyc', title: 'New Year' }]).split('\r\n');
  assert(voided.length === 2 && voided[1].includes(',New Year,2027-01-03,Void,') && voided[1].includes(',50.00,'), `a voided contract with a payment stays: ${voided[1]}`);
  assert(voided[1].includes(',542.00,50.00,,2027-01-02,'), `a voided contract owes nothing: ${voided[1]}`);
  // Draft and Sent take no payment yet, so their Balance is blank, never owed.
  const unsigned = payrollCsv([c('d', 'Draft, Dee', 'Draft'), c('s', 'Sent, Sam', 'Sent')], [], {}).split('\r\n');
  assert(unsigned.slice(1).every(r => r.includes(',542.00,0.00,,')), `unsigned contracts have no balance: ${unsigned.slice(1).join(' | ')}`);
}
assert(lines[2].startsWith(`"'=HYPERLINK`), `a formula-shaped name is neutralized: ${lines[2]}`);
assert(lines[2].includes('542.00,0.00,542.00'), 'unpaid contract owes the full total');

// A plain number stays a number (R2-COV-D-01). Pay handles, phones and
// formulas keep the apostrophe: Excel strips CSV quotes before it reads a
// cell, so a quoted "@name" still opens as #NAME?.
// An overpaid contract's balance is the one negative number in the payroll.
const over = payrollCsv(
  [c('o', 'Over, Paid', 'Countersigned')],
  [pay('o', 58200, '2027-01-02')],
  { 'p-o': { id: 'p-o', payMethod: 'venmo', payHandle: '@dominik-k.2', w9Status: 'on-file' } },
).split('\r\n')[1];
assert(over.includes(',542.00,582.00,-40.00,2027-01-02,'), `an overpaid balance stays a number: ${over}`);
assert(over.includes(",'@dominik-k.2,"), `a pay handle stays guarded: ${over}`);
const phoneRow = rosterCsv([{ id: 'ph', name: 'Ph, One', status: 'Contracted' }], { ph: { id: 'ph', phone: '+44 20 7946 0958', emergencyPhone: '+1 (404) 555-0100' } });
assert(phoneRow.includes(",'+44 20 7946 0958,,'+1 (404) 555-0100,"), `phones stay guarded: ${phoneRow}`);
for (const [raw, want] of [['-40.00', '-40.00'], ['40.00', '40.00'], ['12', '12']]) {
  assert(csvValueEscape(raw) === want, `${raw} passes as a number: ${csvValueEscape(raw)}`);
}
for (const f of ['@dominik-k.2', '@name', '+44 20 7946 0958', '+15551234567', '+5', '-1,200.50', '=HYPERLINK("http://x","y")', '+HYPERLINK("http://x")', '-1+cmd|\' /C calc\'!A0', '@SUM(A1:A9)', '-2+3', '+1-2*3', '@x|y', '=1+1', '\t=1']) {
  assert(csvValueEscape(f).replace(/^"/, '').startsWith("'"), `${JSON.stringify(f)} stays guarded: ${csvValueEscape(f)}`);
}

assert(seatLabel({ section: 'Violin I', seat: 3 }) === 'Stand 2, outside', 'seat 3 is stand 2 outside');
assert(seatLabel({ section: 'Violin II', seat: 4 }) === 'Stand 2, inside', 'seat 4 is stand 2 inside');
assert(seatLabel({ section: 'Oboe', seat: 2 }) === 'Part 2', 'winds have parts, not stands');
assert(seatLabel({ section: 'Bassoon', seat: 1 }) === 'Part 1', 'a bassoon is not a bass');
assert(seatLabel({ section: 'Bass', seat: 1 }) === 'Stand 1, outside', 'a bass is');
assert(seatLabel({ section: 'Harp' }) === '', 'no seat, no label');
assert(rosterCsv([{ id: 'x', name: 'A, B', status: 'SubList', section: 'Cello', seat: 1 }], {}).includes('"Stand 1, outside",,Sub list'), 'roster row');
const svc = { id: 'e2', date: '2027-01-02', ensembleIds: ['orch'] };
const base = { category: 'chair' as const, position: 'Section', baseRateCents: 0, baseRateBasis: 'flat' as const, status: 'Draft' as const };
const called = calledIds([
  { ...base, id: '1', personnelId: 'named', personnelName: 'n', eventIds: ['e2'] },
  { ...base, id: '2', personnelId: 'other-service', personnelName: 'o', eventIds: ['e9'], ensembleIds: ['orch'] },
  { ...base, id: '3', personnelId: 'season', personnelName: 's', ensembleIds: ['orch'], startDate: '2027-01-01', endDate: '2027-01-03' },
  { ...base, id: '4', personnelId: 'too-early', personnelName: 't', ensembleIds: ['orch'], endDate: '2026-12-31' },
  { ...base, id: '5', personnelId: 'void', personnelName: 'v', ensembleIds: ['orch'], status: 'Void' as const },
  { ...base, id: '6', personnelId: 'no-ensemble', personnelName: 'x' },
], svc);
assert([...called].sort().join() === 'named,season', `called: ${[...called]}`);

// A concert-only contract ("+ Add player", a sheet row, an import) calls its
// player to that concert's rehearsals and dress, after the previous concert.
const ev = (id: string, date: string, type: 'Rehearsal' | 'Concert', ensembleIds = ['orch'], status?: 'Cancelled') =>
  ({ id, date, type, ensembleIds, ...(status ? { status } : {}) });
const season = [
  ev('k-nov', '2027-11-20', 'Concert'), ev('r-nov', '2027-11-18', 'Rehearsal'),
  ev('r1', '2027-12-01', 'Rehearsal'), ev('r2', '2027-12-08', 'Rehearsal'), ev('dress', '2027-12-12', 'Rehearsal'),
  ev('k-dec', '2027-12-12', 'Concert'), ev('r-jan', '2028-01-05', 'Rehearsal'), ev('k-jan', '2028-01-10', 'Concert'),
  ev('other-r', '2027-12-08', 'Rehearsal', ['choir']), ev('k-gone', '2027-12-05', 'Concert', ['orch'], 'Cancelled'),
];
const onDec = { ...base, id: 'd', personnelId: 'dec', personnelName: 'd', eventIds: ['k-dec'], ensembleIds: ['orch'] };
const covers = (k: Contract) => season.filter(s => calledIds([k], s, season).has(k.personnelId)).map(s => s.id).sort().join();
assert(covers(onDec) === 'dress,k-dec,r1,r2', `concert-only takes its own rehearsals and dress, not November's, January's or the choir's (a cancelled concert is no boundary): ${covers(onDec)}`);
assert(calledIds([onDec], season[2]).size === 0, 'without the events a contract is taken as written');
const harp = { ...onDec, personnelId: 'harp', eventIds: ['dress', 'k-dec'] };
assert(covers(harp) === 'dress,k-dec', `a contract that names a rehearsal is taken as written: ${covers(harp)}`);
const lost = { ...onDec, personnelId: 'lost', eventIds: ['k-dec', 'not-loaded'] };
assert(covers(lost) === 'k-dec', `an id the events do not hold is taken as written: ${covers(lost)}`);
const two = { ...onDec, personnelId: 'two', eventIds: ['k-nov', 'k-dec'] };
assert(covers(two) === 'dress,k-dec,k-nov,r-nov,r1,r2', `two concerts take both runs: ${covers(two)}`);
assert(covers({ ...onDec, status: 'Void' as const }) === '', 'a void contract calls nobody');

// The window is the REHEARSAL's own ensembles' previous concert: a choir-only
// concert does not cut off the orchestra's rehearsals for a joint concert.
const spring = [
  ev('k-jan', '2028-01-10', 'Concert'), ev('k-choir', '2028-03-01', 'Concert', ['choir']),
  ev('r-orch', '2028-02-25', 'Rehearsal'), ev('r-choir', '2028-02-25', 'Rehearsal', ['choir']),
  ev('k-joint', '2028-03-10', 'Concert', ['orch', 'choir']),
];
const joint = { ...onDec, personnelId: 'joint', eventIds: ['k-joint'], startDate: '2028-03-10', endDate: '2028-03-10' };
const inSpring = spring.filter(s => calledIds([joint], s, spring).has('joint')).map(s => s.id).sort().join();
assert(inSpring === 'k-joint,r-orch', `each rehearsal is bounded by its own ensembles' previous concert: ${inSpring}`);

// With no previous concert the window has a floor: an earlier startDate, else
// LEAD_UP_FLOOR_DAYS (56) before the concert. A startDate ON the concert (what
// "+ Add player", the sheet and the importer write) is no floor at all.
const first = [
  ev('r-old', '2027-08-01', 'Rehearsal'), ev('r-near', '2027-09-01', 'Rehearsal'), ev('k-first', '2027-10-10', 'Concert'),
  { id: 'no-ens', date: '2027-09-15', type: 'Concert' as const } as unknown as ReturnType<typeof ev>,
];
const coversIn = (k: Contract, list: typeof first) => list.filter(s => calledIds([k], s, list).has(k.personnelId)).map(s => s.id).sort().join();
const onFirst = { ...onDec, personnelId: 'first', eventIds: ['k-first'], startDate: '2027-10-10', endDate: '2027-10-10' };
assert(coversIn(onFirst, first) === 'k-first,r-near', `56 days back, not forever (and an event with no ensembles does not throw): ${coversIn(onFirst, first)}`);
assert(coversIn({ ...onFirst, startDate: '2027-07-15' }, first) === 'k-first,r-near,r-old', 'an earlier startDate is the floor');
assert(coversIn({ ...onFirst, startDate: '2027-09-10' }, first) === 'k-first', 'a later startDate is the floor too');

// Invite waits while the only coming contract is a Draft (the player would see nothing).
assert(waitsOnDraft([{ status: 'Draft', endDate: '2027-12-12' }], '2027-12-01'), 'a coming Draft alone waits');
assert(!waitsOnDraft([{ status: 'Draft', endDate: '2027-12-12' }, { status: 'Sent', endDate: '2028-01-10' }], '2027-12-01'), 'a Sent one beside it does not');
assert(waitsOnDraft([{ status: 'Draft', endDate: '2027-12-12' }, { status: 'Signed', endDate: '2027-11-20' }], '2027-12-01'), 'a finished Signed one does not help');
assert(waitsOnDraft([{ status: 'Draft' }, { status: 'Void', endDate: '2028-01-10' }], '2027-12-01'), 'an undated Draft is still coming; a Void one shows no calls');
assert(!waitsOnDraft([], '2027-12-01') && !waitsOnDraft([{ status: 'Draft', endDate: '2027-11-20' }], '2027-12-01'), 'no contract, or only a past Draft, does not wait');
// Only a FIRST invitation waits: a player who has a sign-in keeps "send again" and the password link.
assert(draftBlocksInvite([{ status: 'Draft', endDate: '2027-12-12' }], false, '2027-12-01'), 'a Draft blocks a first invitation');
assert(!draftBlocksInvite([{ status: 'Draft', endDate: '2027-12-12' }], true, '2027-12-01'), 'a Draft does not block a player who has a sign-in');
// The roll is exception-only (#aiso-roll): an old explicit Present is not a mark.
assert(isRollMark('Late') && isRollMark('Absent') && isRollMark('Excused') && !isRollMark('Present') && !isRollMark(undefined), 'roll marks');
// The 1099 file (#1099s): by each payment's own date, one row per player, never a tax number.
{
  const pay = (id: string, pid: string, cents: number, on: string): Payment => ({ id, contractId: `k-${pid}`, personnelId: pid, amountCents: cents, paidOn: on, method: 'check' });
  const pays = [pay('1', 'ann', 25000, '2026-03-01'), pay('2', 'ann', 12550, '2026-12-31'), pay('3', 'ann', 9900, '2027-01-02'), pay('4', 'gone', 5000, '2026-06-01'), pay('5', 'bo', 100, '2025-12-31')];
  const csv = form1099Csv('2026', pays,
    { ann: { id: 'ann', address: '1 Main St, Alpharetta, GA', w9Status: 'on-file', payHandle: '=evil', emergencyPhone: '555' } },
    [{ id: 'ann', name: 'Zed, Ann' }, { id: 'bo', name: 'Able, Bo' }], [{ personnelId: 'gone', personnelName: 'Past, Player' }]);
  const rows = csv.split('\r\n');
  assert(rows[0] === 'Name,Mailing address,W-9,Total paid in 2026,Payments (date and amount)', `1099 head: ${rows[0]}`);
  assert(rows.length === 3, `only players paid in the year, by paidOn: ${rows.length - 1} rows`);
  assert(rows[1] === 'Past, Player,,Not requested,50.00,2026-06-01 50.00'.replace('Past, Player', '"Past, Player"'), `a player no longer on the roster keeps a row under their contract name: ${rows[1]}`);
  assert(rows[2] === '"Zed, Ann","1 Main St, Alpharetta, GA",On file,375.50,2026-03-01 250.00; 2026-12-31 125.50', `the year's total and every payment in it, a January payment left for next year: ${rows[2]}`);
  assert(!/evil|555|tax|SSN|EIN/i.test(csv), 'no pay handle, no emergency phone, no tax number');
  assert(paymentYears(pays).join() === '2027,2026,2025', 'years with payments, newest first');
}

// "Roll taken" on a call (#roll-stamp): the school's receipt, per ensemble.
{
  const svc = { ensembleIds: ['orch', 'winds'], rollTaken: { band: { at: 5, absent: 0 }, orch: { at: 1, absent: 2 } } };
  const stamp = { at: 9, absent: 1, by: 'Pat Office', byRole: 'director' as const };
  const next = withRollStamp(svc, stamp);
  assert(JSON.stringify(next.orch) === '{"at":9,"by":"Pat Office","byRole":"director"}' && next.winds === next.orch && next.band.at === 5,
    'finishing stamps every ensemble on the call and keeps the others');
  assert(Object.values(next).filter(r => r !== svc.rollTaken.band).every(r => !('absent' in r)),
    'the stamp is who and when only: players read events, so no absence count rides on it');
  assert(rollStamp({ rollTaken: next })?.by === 'Pat Office' && rollStamp(svc)?.at === 5 && rollStamp({}) === undefined, 'the call shows its latest stamp, none before roll is finished');
  const bare = withRollStamp({ ensembleIds: [] }, { at: 3 });
  assert(JSON.stringify(bare) === `{"${ROLL_CALL_KEY}":{"at":3}}` && rollStamp({ rollTaken: bare })?.at === 3,
    'a call with no ensembles still keeps its stamp, under one key of its own');
  const sheet = readFileSync(new URL('./ServiceAttendanceSheet.tsx', import.meta.url), 'utf8');
  assert(/const canFinish = runsTheOffice\(useCurrentDirector\(\)\);/.test(sheet) && /\{canFinish && !ahead && \(\s*<button[^>]*onClick=\{\(\) => void finishRoll\(\)\}/.test(sheet),
    'Finish roll shows only to an Owner or Admin: the rules let only them change an event');
  assert(/\$\{n\('Absent'\)\} absent/.test(sheet) && !/stamp\.absent/.test(sheet), 'the absences shown are counted from the roll records');
}

console.log('personnelCsv self-check: ok');
