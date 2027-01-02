import type { Contract, ContractLineItem, Payment, PayMethod, RateBasis } from '../types';

/**
 * Money display for the paid roster (#personnel). Every function here takes
 * INTEGER CENTS — the only representation this module stores (see the
 * `ContractLineItem.amountCents` note in types.ts) — and formats at the edge.
 * Totals are integer arithmetic on cents; dollar floats never enter a sum.
 *
 * Shared by the personnel screens (read-only contract rows) and, next, the
 * contract surfaces themselves — keep it presentation-free and additive.
 */

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** "$1,234.56" (or "-$12.00" for a deduction). Input is integer cents. */
export function formatCents(cents: number): string {
  return USD.format(cents / 100);
}

/**
 * Parse a typed dollar amount ("1,234.56", "$85", "-40") into INTEGER CENTS.
 * Null for anything else — including more than two decimal places, so a
 * fractional cent can never be typed into existence. String arithmetic, not
 * parseFloat: 19.99 must become exactly 1999.
 */
export function parseCentsInput(text: string): number | null {
  const m = /^(-?)\$?\s*(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const dollars = Number(m[2].replace(/,/g, ''));
  const cents = Number((m[3] ?? '').padEnd(2, '0') || '0');
  return (m[1] ? -1 : 1) * (dollars * 100 + cents);
}

/** Short unit suffix for a per-unit basis; '' for a single agreed sum. */
export function basisSuffix(basis: RateBasis | 'one-time'): string {
  switch (basis) {
    case 'per-service': return '/service';
    case 'per-week':    return '/week';
    case 'hourly':      return '/hour';
    default:            return ''; // 'flat' and 'one-time' are one sum
  }
}

/**
 * One line item's contribution in cents — or null while a per-unit item has
 * no quantity yet. Unknown stays unknown; it never silently becomes ×1.
 */
export function lineItemTotalCents(li: ContractLineItem): number | null {
  if (li.basis === 'one-time' || li.basis === 'flat') return li.amountCents;
  return li.quantity == null ? null : li.amountCents * li.quantity;
}

/**
 * Estimated contract total in cents: base rate × expected quantity plus
 * every line item. Null when any per-unit piece is missing its quantity —
 * the ESTIMATE at issue time (types.ts); actual pay settles against the
 * services later.
 */
export function contractTotalCents(
  c: Pick<Contract, 'baseRateCents' | 'baseRateBasis' | 'baseRateQuantity' | 'lineItems'>,
): number | null {
  let total: number;
  if (c.baseRateBasis === 'flat') total = c.baseRateCents;
  else if (c.baseRateQuantity == null) return null;
  else total = c.baseRateCents * c.baseRateQuantity;
  for (const li of c.lineItems ?? []) {
    const t = lineItemTotalCents(li);
    if (t == null) return null;
    total += t;
  }
  return total;
}

/** One agreed sum: a flat base, and every extra flat or one-time. Anything
 *  priced by the service, week or hour is an estimate. The ONE test behind
 *  the player's "Fee" / "Estimated total" line (feeWords) and the
 *  compensation table's total. */
export const isFlatFee = (c: Pick<Contract, 'baseRateBasis' | 'lineItems'>): boolean =>
  c.baseRateBasis === 'flat' && (c.lineItems ?? []).every(li => li.basis === 'flat' || li.basis === 'one-time');

/** Sum of payments, integer cents. */
export function paidCents(payments: Pick<Payment, 'amountCents'>[]): number {
  return payments.reduce((n, p) => n + p.amountCents, 0);
}

/** The ONE answer to "does this contract take a payment": only an agreed one,
 *  Signed or Countersigned. A Draft was never sent, a Sent one is not agreed
 *  yet, and a Void one was replaced. "Mark paid" on the player card and on the
 *  contract sheet, and the manager's own guard behind both, all ask this. */
export const takesPayment = (c: Pick<Contract, 'status'>): boolean =>
  c.status === 'Signed' || c.status === 'Countersigned';

/** What the Pay tab and the contract sheet say instead of "Mark paid". */
export function noPaymentNote(c: Pick<Contract, 'status'>, pays = true): string | null {
  if (takesPayment(c)) return null;
  // For someone who only looks (#executive-view) the fact, without the button they do not have.
  if (!pays) return c.status === 'Void' ? 'This contract is void, so it takes no payment.' : c.status === 'Draft' ? 'Not sent yet, so it takes no payment.' : 'Not signed yet, so it takes no payment.';
  if (c.status === 'Draft') return 'A Draft is not sent yet, so it takes no payment. Mark paid appears once it is sent and signed.';
  if (c.status === 'Sent') return 'Not signed yet, so it takes no payment. Mark paid appears once it is signed.';
  return 'This contract is void, so it takes no payment.';
}

/** The question "Mark paid" asks before it records anything: how much, to
 *  whom, how and when, in plain words. Nothing is written until Record it. */
export const markPaidQuestion = (cents: number, who: string, how: string, when: string): string =>
  `Record ${formatCents(cents)} paid to ${who} by ${how} ${when}?`;

/** The question the contract sheet's trash icon asks before a payment is
 *  removed: "Remove the $370.00 payment of December 9 to Celeste Vanterpool?" */
export const removePaymentQuestion = (cents: number, when: string, who: string): string =>
  `Remove the ${formatCents(cents)} payment of ${when} to ${who}?`;

/** Where a contract stands on money, by the total test (sum >= total),
 *  whatever its status: the payments recorded are the payments made. Null
 *  while the total is unknown. Whether a contract may TAKE a payment is
 *  `takesPayment`, a separate question. */
export function payState(c: Pick<Contract, 'baseRateCents' | 'baseRateBasis' | 'baseRateQuantity' | 'lineItems'>,
  payments: Pick<Payment, 'amountCents'>[]): 'unpaid' | 'part' | 'paid' | null {
  const total = contractTotalCents(c);
  if (total == null) return null;
  const paid = paidCents(payments);
  return paid >= total ? 'paid' : paid > 0 ? 'part' : 'unpaid';
}

/** A payment's amount: whole cents, and more than nothing. A refund is not a
 *  payment (owner's call, Dec 2026); the /payments rule refuses the rest. */
export const payableCents = (cents: number | null | undefined): cents is number =>
  typeof cents === 'number' && Number.isInteger(cents) && cents > 0;

/** A real calendar date written YYYY-MM-DD, the rules' `calendarDate`: a
 *  round trip through Date refuses February 30th and April 31st. */
export function paidOnOk(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A payment as stored, without its id. */
export type PaymentData = Omit<Payment, 'id'>;

/**
 * The record a payment write leaves (#payment-log; owner's call, Dec 2026):
 * which payment, created, changed or deleted, the whole payment before and
 * after, when (`at`: the writer's server timestamp) and who. Written in the
 * SAME batch as the payment write: the /payments rule refuses a write that
 * comes without a new one, and the /paymentLog rule a record that does not
 * match its write.
 */
export function paymentRecord(paymentId: string, before: PaymentData | null, after: PaymentData | null,
  at: unknown, who: { byEmail?: string; byName?: string }) {
  const p = (after ?? before) as PaymentData;
  return {
    paymentId, contractId: p.contractId, personnelId: p.personnelId,
    action: !before ? 'create' : after ? 'update' : 'delete',
    before, after, at, ...who,
  };
}

/** A delete's record id: the payment's id and the `logId` of the write that
 *  made it, so every delete has its own. The /payments delete rule asks for
 *  exactly this id. */
export const deleteRecordId = (paymentId: string, logId?: string): string => `del_${paymentId}_${logId ?? ''}`;

/** The pay methods a screen offers: the org's own list (`payMethods` in
 *  config/orgs; absent = every method), plus the one already stored, so an
 *  old value still shows as itself. */
export function payMethodChoices(all: readonly PayMethod[], offered: readonly string[] | undefined, current?: string): PayMethod[] {
  const list = offered ? all.filter(m => offered.includes(m)) : [...all];
  const stored = all.find(m => m === current);
  return stored && !list.includes(stored) ? [...list, stored] : list;
}

/** The method "Mark paid" starts on: the player's own when the org offers
 *  it, else the org's first. */
export function startingPayMethod(all: readonly PayMethod[], offered: readonly string[] | undefined, stored?: string): PayMethod {
  const list = payMethodChoices(all, offered);
  return list.find(m => m === stored) ?? list[0] ?? 'check';
}
