import { csvValueEscape } from '../../shared/csv.ts';
import { seatLabel } from './personnelOrder.ts';
import { contractTotalCents, paidCents, takesPayment } from './contractMoney.ts';
import { PAY_METHOD_LABEL } from '../types.ts';
import type { CalendarEvent, Contract, Payment, Personnel, PersonnelContact } from '../types.ts';

/**
 * The spreadsheets a personnel manager hands a bookkeeper (#personnel).
 * Pure: text out, so the self-check can run it under plain node. Amounts are
 * plain dollars ("110.00", no $ or commas) so a spreadsheet reads them as
 * numbers. Each file's table comes first, for Lists and export to show, sort
 * and hand on (personnelLists.ts); the file is that table as CSV.
 */
export interface FileTable { head: string[]; rows: (string | undefined)[][] }

const line = (cells: unknown[]) => cells.map(csvValueEscape).join(',');
const toCsv = (t: FileTable) => [t.head, ...t.rows].map(line).join('\r\n');
const dollars = (cents: number | null) => (cents == null ? '' : (cents / 100).toFixed(2));
const W9_LABEL: Record<NonNullable<PersonnelContact['w9Status']>, string> = { 'not-requested': 'Not requested', requested: 'Requested', 'on-file': 'On file' };
export const w9 = (c?: PersonnelContact) => W9_LABEL[c?.w9Status ?? 'not-requested'];
const PAY_TO = 'Pay to (Zelle, Venmo or PayPal name)';

export const rosterCsv = (...a: Parameters<typeof rosterTable>) => toCsv(rosterTable(...a));
export function rosterTable(people: Personnel[], contacts: Record<string, PersonnelContact>): FileTable {
  const head = ['Name', 'Goes by', 'Instrument', 'Section', 'Seat', 'Doubles', 'Status', 'Email', 'Phone',
    'Emergency contact', 'Emergency phone', 'W-9', 'Pay method', PAY_TO, 'Other (from the import)'];
  const rows = people.map(p => {
    const c = contacts[p.id];
    return [
      p.name, p.preferredName, p.instrument, p.section, seatLabel(p), (p.doubles ?? []).join('; '),
      p.status === 'SubList' ? 'Sub list' : p.status === 'Inactive' ? 'Archived' : 'Contracted',
      c?.email, c?.phone, c?.emergencyName, c?.emergencyPhone, w9(c),
      c?.payMethod ? PAY_METHOD_LABEL[c.payMethod] : '', c?.payHandle,
      Object.entries(c?.extra ?? {}).map(([k, v]) => `${k}: ${v}`).join('; '),
    ];
  });
  return { head, rows };
}

/** The calendar years payments were made in, newest first (#1099s). */
export function paymentYears(payments: Pick<Payment, 'paidOn'>[]): string[] {
  return [...new Set(payments.map(p => p.paidOn?.slice(0, 4)).filter((y): y is string => /^\d{4}$/.test(y ?? '')))].sort().reverse();
}

/**
 * The 1099 file (#1099s; Grant, 2026-12-11): one row per player paid in the
 * calendar year, by each payment's own date (`paidOn`), whatever concert or
 * contract it was for: name, mailing address, W-9, the year's total, and
 * every payment with its date. Never a tax number: the Hub has none.
 */
export const form1099Csv = (...a: Parameters<typeof form1099Table>) => toCsv(form1099Table(...a));
export function form1099Table(
  year: string, payments: Payment[], contacts: Record<string, PersonnelContact>,
  people: Pick<Personnel, 'id' | 'name'>[], contracts: Pick<Contract, 'personnelId' | 'personnelName'>[] = [],
): FileTable {
  const head = ['Name', 'Mailing address', 'W-9', `Total paid in ${year}`, 'Payments (date and amount)'];
  const paid = new Map<string, Payment[]>();
  for (const p of payments) if (p.paidOn?.startsWith(`${year}-`)) paid.set(p.personnelId, [...(paid.get(p.personnelId) ?? []), p]);
  const nameOf = (id: string) => people.find(p => p.id === id)?.name ?? contracts.find(c => c.personnelId === id)?.personnelName ?? 'A player no longer on the roster';
  const rows = [...paid].map(([id, ps]) => ({ id, name: nameOf(id), ps: ps.sort((a, b) => a.paidOn.localeCompare(b.paidOn)) }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ id, name, ps }) => [
      name, contacts[id]?.address, w9(contacts[id]), dollars(paidCents(ps)),
      ps.map(p => `${p.paidOn} ${dollars(p.amountCents)}`).join('; '),
    ]);
  return { head, rows };
}

/** One row per contract, Void ones only when money was paid on them: what is
 *  owed, what has been paid, and how to pay it. Balance is blank unless the
 *  contract takes payment (signed): a Draft or Sent one owes nothing yet. The concert names it calls the
 *  player to, or "Season", so rows from different concerts can be told apart.
 *  The mailing address rides along for checks and 1099s. */
export const payrollCsv = (...a: Parameters<typeof payrollTable>) => toCsv(payrollTable(...a));
export function payrollTable(
  contracts: Contract[], payments: Payment[], contacts: Record<string, PersonnelContact>,
  events: Pick<CalendarEvent, 'id' | 'title'>[] = [],
): FileTable {
  const head = ['Name', 'Position', 'Section', 'Concert', 'Date', 'Contract status', 'Estimated total', 'Paid', 'Balance', 'Last paid',
    'Pay method', PAY_TO, 'W-9', 'Email', 'Mailing address'];
  const titles = new Map(events.map(e => [e.id, e.title || 'Concert']));
  const rows = contracts.flatMap(c => {
    const mine = payments.filter(p => p.contractId === c.id);
    if (c.status === 'Void' && !mine.length) return [];
    const total = contractTotalCents(c);
    const paid = paidCents(mine);
    const k = contacts[c.personnelId];
    return [[
      c.personnelName, c.position, c.section,
      c.eventIds?.length ? c.eventIds.map(id => titles.get(id) ?? 'A call no longer on the calendar').join('; ') : 'Season',
      c.startDate, c.status, dollars(total), dollars(paid),
      dollars(total == null || !takesPayment(c) ? null : total - paid),
      mine.map(p => p.paidOn).sort().pop(),
      k?.payMethod ? PAY_METHOD_LABEL[k.payMethod] : '', k?.payHandle, w9(k), k?.email, k?.address,
    ]];
  });
  return { head, rows };
}
