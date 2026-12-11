/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/contractMoney.selfcheck.ts
 *
 * contractMoney.ts decides every contract total and every "Paid in full" on
 * the Personnel screen and the player's own page. These pin its four
 * answers: how a typed amount becomes integer cents, what one line item
 * adds, what the contract adds up to, and where it stands on money.
 */
import { contractTotalCents, formatCents, lineItemTotalCents, paidCents, parseCentsInput, payState } from './contractMoney.ts';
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

console.log('contractMoney.selfcheck: ok');
