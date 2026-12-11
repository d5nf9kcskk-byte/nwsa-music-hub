import { csvValueEscape } from '../../shared/csv.ts';
import { seatLabel } from './personnelOrder.ts';
import { contractTotalCents, paidCents, takesPayment } from './contractMoney.ts';
import { PAY_METHOD_LABEL } from '../types.ts';
import type { CalendarEvent, Contract, Payment, Personnel, PersonnelContact } from '../types.ts';

/**
 * The two spreadsheets a personnel manager hands a bookkeeper (#personnel).
 * Pure: text out, so the download is one line in the screen and the
 * self-check can run it under plain node. Amounts are plain dollars ("110.00",
 * no $ or commas) so a spreadsheet reads them as numbers.
 */

const line = (cells: unknown[]) => cells.map(csvValueEscape).join(',');
const dollars = (cents: number | null) => (cents == null ? '' : (cents / 100).toFixed(2));
const W9_LABEL: Record<NonNullable<PersonnelContact['w9Status']>, string> = { 'not-requested': 'Not requested', requested: 'Requested', 'on-file': 'On file' };
const w9 = (c?: PersonnelContact) => W9_LABEL[c?.w9Status ?? 'not-requested'];
const PAY_TO = 'Pay to (Zelle, Venmo or PayPal name)';

export function rosterCsv(people: Personnel[], contacts: Record<string, PersonnelContact>): string {
  const head = ['Name', 'Goes by', 'Instrument', 'Section', 'Seat', 'Doubles', 'Status', 'Email', 'Phone',
    'Emergency contact', 'Emergency phone', 'W-9', 'Pay method', PAY_TO, 'Other (from the import)'];
  const rows = people.map(p => {
    const c = contacts[p.id];
    return line([
      p.name, p.preferredName, p.instrument, p.section, seatLabel(p), (p.doubles ?? []).join('; '),
      p.status === 'SubList' ? 'Sub list' : p.status === 'Inactive' ? 'Archived' : 'Contracted',
      c?.email, c?.phone, c?.emergencyName, c?.emergencyPhone, w9(c),
      c?.payMethod ? PAY_METHOD_LABEL[c.payMethod] : '', c?.payHandle,
      Object.entries(c?.extra ?? {}).map(([k, v]) => `${k}: ${v}`).join('; '),
    ]);
  });
  return [line(head), ...rows].join('\r\n');
}

/** One row per contract, Void ones only when money was paid on them: what is
 *  owed, what has been paid, and how to pay it. Balance is blank unless the
 *  contract takes payment (signed): a Draft or Sent one owes nothing yet. The concert names it calls the
 *  player to, or "Season", so rows from different concerts can be told apart.
 *  The mailing address rides along for checks and 1099s. */
export function payrollCsv(
  contracts: Contract[], payments: Payment[], contacts: Record<string, PersonnelContact>,
  events: Pick<CalendarEvent, 'id' | 'title'>[] = [],
): string {
  const head = ['Name', 'Position', 'Section', 'Concert', 'Date', 'Contract status', 'Estimated total', 'Paid', 'Balance', 'Last paid',
    'Pay method', PAY_TO, 'W-9', 'Email', 'Mailing address'];
  const titles = new Map(events.map(e => [e.id, e.title || 'Concert']));
  const rows = contracts.flatMap(c => {
    const mine = payments.filter(p => p.contractId === c.id);
    if (c.status === 'Void' && !mine.length) return [];
    const total = contractTotalCents(c);
    const paid = paidCents(mine);
    const k = contacts[c.personnelId];
    return [line([
      c.personnelName, c.position, c.section,
      c.eventIds?.length ? c.eventIds.map(id => titles.get(id) ?? 'A service no longer on the calendar').join('; ') : 'Season',
      c.startDate, c.status, dollars(total), dollars(paid),
      dollars(total == null || !takesPayment(c) ? null : total - paid),
      mine.map(p => p.paidOn).sort().pop(),
      k?.payMethod ? PAY_METHOD_LABEL[k.payMethod] : '', k?.payHandle, w9(k), k?.email, k?.address,
    ])];
  });
  return [line(head), ...rows].join('\r\n');
}
