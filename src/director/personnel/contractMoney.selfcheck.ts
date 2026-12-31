/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/contractMoney.selfcheck.ts
 *
 * contractMoney.ts decides every contract total and every "Paid in full" on
 * the Personnel screen and the player's own page. These pin its four
 * answers: how a typed amount becomes integer cents, what one line item
 * adds, what the contract adds up to, and where it stands on money.
 */
import { readFileSync } from 'node:fs';
import { contractTotalCents, deleteRecordId, formatCents, lineItemTotalCents, paidCents, paidOnOk, parseCentsInput, payableCents, payMethodChoices, paymentRecord, payState, startingPayMethod, type PaymentData } from './contractMoney.ts';
import { PAY_METHODS } from '../types.ts';
import type { Contract, ContractLineItem } from '../types.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const eq = (got: unknown, want: unknown, what: string) =>
  assert(Object.is(got, want), `${what}: expected ${String(want)}, got ${String(got)}`);

// ── Typing an amount: string arithmetic to exact cents, or null ──────────
for (const [typed, cents] of [
  ['150', 15000], ['82.50', 8250], ['19.99', 1999], ['$85', 8500], ['1,234.56', 123456],
  ['-40', -4000], ['0.1', 10], ['  7 ', 700], ['0', 0], ['$ 12', 1200],
] as const) eq(parseCentsInput(typed), cents, `"${typed}"`);
for (const typed of ['.5', '5.', '1.234', '1,23', '12,34.00', '1e3', '+5', '5-', '1 000', '', 'abc', '$-5']) {
  eq(parseCentsInput(typed), null, `"${typed}" is refused`);
}

// ── One line item ─────────────────────────────────────────────────────────
const li = (amountCents: number, basis: ContractLineItem['basis'], quantity?: number): ContractLineItem =>
  ({ id: 'l', type: 'Cartage', amountCents, basis, ...(quantity != null ? { quantity } : {}) });
eq(lineItemTotalCents(li(7500, 'one-time', 3)), 7500, 'a one-time line ignores a stray count');
eq(lineItemTotalCents(li(2000, 'per-service', 4)), 8000, 'per service times its count');
eq(lineItemTotalCents(li(2000, 'per-week', 2)), 4000, 'per week times its count');
eq(lineItemTotalCents(li(2000, 'hourly', 0)), 0, 'a count of 0 is $0.00');
eq(lineItemTotalCents(li(2000, 'per-service')), null, 'per service with no count has no total');
eq(lineItemTotalCents(li(-4000, 'one-time')), -4000, 'a deduction is negative');

// ── The contract's total ──────────────────────────────────────────────────
type Money = Pick<Contract, 'baseRateCents' | 'baseRateBasis' | 'baseRateQuantity' | 'lineItems'>;
const k = (baseRateCents: number, baseRateBasis: Contract['baseRateBasis'], baseRateQuantity?: number, lineItems: ContractLineItem[] = []): Money =>
  ({ baseRateCents, baseRateBasis, baseRateQuantity, lineItems });
eq(contractTotalCents(k(250000, 'flat', 9)), 250000, 'flat ignores a stray count');
eq(contractTotalCents(k(11000, 'per-service', 4)), 44000, 'section player, 110.00 x 4');
eq(contractTotalCents(k(11000, 'per-service', 4, [li(2000, 'per-service', 4)])), 52000, 'doubling, 110.00 x 4 + 20.00 x 4');
eq(contractTotalCents(k(11000, 'per-service', 2, [li(7500, 'per-service', 2)])), 37000, 'cartage on two services');
eq(contractTotalCents(k(11000, 'per-service')), null, 'per service with no count has no total');
eq(contractTotalCents(k(11000, 'per-service', 4, [li(2000, 'per-service')])), null, 'a line with no count leaves the total unknown, never $0');
eq(contractTotalCents(k(11000, 'per-service', 0)), 0, 'a count of 0 is $0.00');
eq(contractTotalCents(k(3333, 'per-service', 3)), 9999, '33.33 x 3 is 99.99, no drift');
eq(contractTotalCents(k(50000, 'flat', undefined, [li(-4000, 'one-time')])), 46000, 'a deduction subtracts');
eq(contractTotalCents({ baseRateCents: 15000, baseRateBasis: 'hourly', baseRateQuantity: 10 }), 150000, 'no line items at all');

// ── Payments and where a contract stands ─────────────────────────────────
eq(paidCents([]), 0, 'nothing paid');
eq(paidCents([{ amountCents: 20000 }, { amountCents: 34000 }]), 54000, 'two payments add');
const fee = k(54000, 'flat');
eq(payState(fee, []), 'unpaid', 'no payment is unpaid');
eq(payState(fee, [{ amountCents: 26000 }]), 'part', 'some paid is part');
eq(payState(fee, [{ amountCents: 20000 }, { amountCents: 34000 }]), 'paid', 'two payments to the total is paid');
eq(payState(fee, [{ amountCents: 60000 }]), 'paid', 'overpaid counts as paid');
eq(payState(fee, [{ amountCents: 30000 }, { amountCents: -30000 }]), 'unpaid', 'a refund that nets to zero is unpaid');
eq(payState(k(11000, 'per-service'), [{ amountCents: 100 }]), null, 'an unknown total has no state');
eq(payState(k(0, 'flat'), []), 'paid', 'a $0 fee owes nothing');

// ── Display ───────────────────────────────────────────────────────────────
eq(formatCents(123456), '$1,234.56', 'cents print as dollars');
eq(formatCents(-4000), '-$40.00', 'a deduction prints with a minus');

// ── A payment is more than nothing (owner's call, Dec 2026) ───────────────
for (const c of [1, 100, 54000]) assert(payableCents(c), `${c} cents is a payment`);
for (const c of [0, -1, -4000, 0.5, NaN, Infinity, null, undefined]) assert(!payableCents(c), `${String(c)} is not a payment`);
{
  const rules = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
  const payments = rules.slice(rules.indexOf('match /payments/{doc}'), rules.indexOf('match /paymentLog/{logId}'));
  assert(payments.includes('&& request.resource.data.amountCents > 0'), 'the /payments rule refuses a payment of $0 or less');
  const sheet = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  assert(/const bad = !payableCents\(typed\)/.test(sheet), 'the Mark paid form refuses what the rule refuses');
  const hook = readFileSync(new URL('../hooks/usePayments.ts', import.meta.url), 'utf8');
  assert(hook.includes('if (!payableCents(data.amountCents))'), 'and so does the write');
}

// ── Every payment write keeps a record, in the same batch (#payment-log) ──
{
  const pay: PaymentData = { contractId: 'c1', personnelId: 'p1', amountCents: 5000, paidOn: '2026-12-11', method: 'check', logId: 'L1' };
  const at = { stamp: 1 };
  const made = paymentRecord('pay1', null, pay, at, { byEmail: 'boss@x', byName: 'Boss' });
  eq(JSON.stringify(made), JSON.stringify({ paymentId: 'pay1', contractId: 'c1', personnelId: 'p1', action: 'create', before: null, after: pay, at, byEmail: 'boss@x', byName: 'Boss' }),
    'a create: nothing before, the whole payment after, when and who');
  const changed = { ...pay, amountCents: 6000, logId: 'L2' };
  eq(paymentRecord('pay1', pay, changed, at, {}).action, 'update', 'both sides: a change');
  const gone = paymentRecord('pay1', changed, null, at, {});
  eq(`${gone.action} ${gone.contractId} ${String(gone.after)}`, 'delete c1 null', 'nothing after: a delete, still filed under its contract');
  eq(deleteRecordId('pay1', 'L2'), 'del_pay1_L2', "a delete's record is named for the write it undoes");
  eq(deleteRecordId('pay1'), 'del_pay1_', 'a payment from before the log');
  const rules = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
  const block = rules.slice(rules.indexOf('match /payments/{doc}'), rules.indexOf('// What a concert needs from the personnel manager'));
  assert(block.includes("paymentRecorded(doc, request.resource.data.get('logId', ''))"), 'a create or change brings a new record');
  assert(block.includes("paymentRecorded(doc, 'del_' + doc + '_' + resource.data.get('logId', ''))"), "a delete brings the record deleteRecordId() names");
  assert(/match \/paymentLog\/\{logId\} \{[\s\S]*?allow update, delete: if false;/.test(block), 'a record is never edited or deleted from a client');
  assert(block.includes('request.resource.data.at == request.time') && block.includes('request.resource.data.byEmail == request.auth.token.email'),
    'the record carries the server time and the signed-in address');
  const aisoRules = readFileSync(new URL('../../../firestore.aiso.rules', import.meta.url), 'utf8');
  assert([rules, aisoRules].every(r => r.includes("(d.action == 'update' && d.before != d.after")),
    'a change record must show a change, on both rules files: never a record filed with nothing changed');
  const hook = readFileSync(new URL('../hooks/usePayments.ts', import.meta.url), 'utf8');
  assert(!/addDoc|updateDoc|deleteDoc|offerUndo/.test(hook), 'no payment write outside a batch with its record');
  assert(hook.split('\n').filter(l => l.includes('batch.set(') && l.includes('paymentRecord(')).length === 2,'both payment writes add their record');
  const sheetPush = readFileSync(new URL('../../../functions/src/sheetPush.ts', import.meta.url), 'utf8');
  assert(/creates\.push\(\[ref, payment\], \[log, paymentRecord\(ref\.id, null, payment,/.test(sheetPush), "the sheet's Paid writes its record too");
}

// ── Pay methods: the org's list, plus what is already stored ─────────────
eq(payMethodChoices(PAY_METHODS, ['check']).join(), 'check', 'an org offering check offers only check');
eq(payMethodChoices(PAY_METHODS, ['check'], 'zelle').join(), 'check,zelle', 'a stored Zelle still shows as itself');
eq(payMethodChoices(PAY_METHODS, ['check'], 'check').join(), 'check', 'no repeat');
eq(payMethodChoices(PAY_METHODS, ['check'], '').join(), 'check', '"Not set" adds nothing');
eq(payMethodChoices(PAY_METHODS, undefined).join(), PAY_METHODS.join(), 'no list: every method');
eq(startingPayMethod(PAY_METHODS, ['check'], 'venmo'), 'check', 'Mark paid starts on an offered method');
eq(startingPayMethod(PAY_METHODS, undefined, 'venmo'), 'venmo', "and on the player's own when it is offered");
eq(startingPayMethod(PAY_METHODS, ['check'], undefined), 'check', 'none stored: the first offered');
{
  const aiso = JSON.parse(readFileSync(new URL('../../../config/orgs/aiso.json', import.meta.url), 'utf8'));
  eq(JSON.stringify(aiso.payMethods), '["check"]', 'AISO pays by check only for now');
  for (const f of ['PlayerCard.tsx', 'ContractSheet.tsx', 'PersonnelForm.tsx']) {
    const src = readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
    assert(!src.includes('PAY_METHODS.map('), `${f} offers the org's methods, never the whole list`);
    assert(src.includes('payMethodChoices(PAY_METHODS, ORG.payMethods'), `${f} asks payMethodChoices`);
  }
}

// ── The day a payment was made: a real date, as the rules' calendarDate ──
for (const ok of ['2027-01-31', '2028-02-29', '2027-04-30', '2027-12-01']) assert(paidOnOk(ok), `${ok} is a date`);
for (const no of ['2027-02-30', '2027-02-29', '2027-04-31', '2027-06-31', '2027-09-31', '2027-11-31', '2027-13-01', '2027-00-10', '2027-1-5', '01/03/2027', '']) {
  assert(!paidOnOk(no), `${no || 'blank'} is refused`);
}
{
  // The rules may accept February 29th in any year; past that, a date the
  // screen takes is one the rules take, and one the screen refuses they refuse.
  const rules = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
  const fn = rules.match(/function calendarDate\(s\) \{([\s\S]*?)\n {6}\}/)?.[1] ?? '';
  const [shape, ...short] = [...fn.matchAll(/s\.matches\('([^']+)'\)/g)].map(m => new RegExp(m[1]));
  assert(shape && short.length === 2, 'calendarDate reads a shape and two short-month patterns');
  const ruled = (d: string) => shape.test(d) && !short.some(r => r.test(d));
  for (const y of ['2027', '2028']) for (let m = 0; m <= 13; m++) for (let day = 0; day <= 32; day++) {
    const d = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const leapless = d === '2027-02-29';
    assert(leapless ? ruled(d) && !paidOnOk(d) : ruled(d) === paidOnOk(d), `${d}: rules and screen agree`);
  }
  assert(readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8').includes('const bad = !payableCents(typed) || !paidOnOk(paidOn);'),
    'Mark paid asks paidOnOk before it records a date');
  // The rules compiler limits how many functions one scope declares, and the
  // database scope is at that edge: these helpers live inside the match
  // block that uses them, never beside the shared ones.
  const inBlock = (block: string, names: string[]) => {
    const body = rules.slice(rules.indexOf(`    match /${block}/{doc} {\n`), rules.indexOf('\n    }\n', rules.indexOf(`    match /${block}/{doc} {\n`)));
    for (const n of names) assert(body.includes(`\n      function ${n}(`) && !rules.includes(`\n    function ${n}(`), `${n} is declared inside match /${block}`);
  };
  inBlock('contracts', ['contractStepOk', 'contractStampsOk', 'contractMoveOk', 'signatureRecorded']);
  inBlock('payments', ['calendarDate']);
}

// ── A contract write the rules refuse: reload, never Retry ──
{
  const status = readFileSync(new URL('../writeStatus.ts', import.meta.url), 'utf8');
  assert(status.includes("export const OUT_OF_DATE = 'This copy of the Hub is out of date. Reload the page, then try again.';"), 'the tray words');
  assert(status.includes("if (refusedMeansReload && (e as { code?: unknown } | null)?.code === 'permission-denied') reportWriteError(OUT_OF_DATE);"),
    'a refusal by the rules says OUT_OF_DATE and offers no Retry');
  const hook = readFileSync(new URL('../hooks/useContracts.ts', import.meta.url), 'utf8');
  assert(hook.includes('const REFUSED_RELOADS = __ORG_PERSONNEL__;'), 'personnel builds only');
  const writes = hook.match(/trackWrite\(/g)?.length ?? 0;
  const reloads = hook.match(/, REFUSED_RELOADS\);/g)?.length ?? 0;
  assert(writes === 7 && reloads === writes, `every contract write asks for the reload words (${reloads} of ${writes})`);
  assert(!/\bawait (addDoc|updateDoc|deleteDoc)\(/.test(hook), 'no contract write goes around trackWrite');
  // Mark sent's own batch (PersonnelManager) takes the step from Draft too:
  // it carries the sent stamp the rules ask for, and asks for the reload words.
  const manager = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  const markSent = manager.slice(manager.indexOf('async function markSent('));
  assert(markSent.includes("...(c.status === 'Draft' ? { sentAt: at, sentBy: currentDirectorName() } : {})"), 'Mark sent stamps a Draft it sends');
  assert(/return b\.commit\(\);\n {2}\}, true\)/.test(markSent), 'Mark sent asks for the reload words');
  // 27 at once was refused whole: 20 lookups to a batch, one of them the signer's own entry (#select-all).
  assert(Number(/const SENT_BATCH = (\d+);/.exec(manager)?.[1]) <= 15 && /for \(const c of group\) \{/.test(markSent), 'Mark sent never puts more players in a batch than the rules can look up');
}

// ── A contract's fee is never below zero: the rules and the form both say so ──
{
  const rules = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
  const shape = rules.slice(rules.indexOf('function contractShapeOk() {'), rules.indexOf('match /contracts/{doc}'));
  assert(shape.includes('request.resource.data.baseRateCents is int && request.resource.data.baseRateCents >= 0'), 'the rules refuse a base rate below zero');
  const form = readFileSync(new URL('./ContractForm.tsx', import.meta.url), 'utf8');
  assert(form.includes("if (form.baseRate.trim().startsWith('-')) return 'Base rate cannot be below zero."), 'the contract form refuses a minus sign in the base rate');
}

console.log('contractMoney.selfcheck: ok');
