import type { CalendarEvent, Contract } from '../types.ts';
import { playersCalled } from './personnelOrder.ts';
import { withoutExt } from './phoneFormat.ts';

/**
 * Paper for a player who would rather not use the Hub (#tech-averse). The
 * calls a printed sheet lists are the calls their own page shows from today
 * on: `playersCalled` over the contracts a player sees, given the events
 * (the ONE answer the page, alerts and messages use). A cancelled call is
 * left off paper: a sheet on a fridge cannot be crossed out later.
 */
export function paperCalls<E extends CalendarEvent>(personnelId: string, contracts: readonly Contract[], events: readonly E[], today: string): E[] {
  const mine = contracts.filter(c => c.personnelId === personnelId);
  return events
    .filter(e => e.date >= today && e.status !== 'Cancelled' && playersCalled(mine, e, events).has(personnelId))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.callTime || a.startTime || '99').localeCompare(b.callTime || b.startTime || '99'));
}

/** A phone number a phone can dial: digits and a leading plus only. Empty when there are too few digits to be a number. */
export function telHref(phone: string): string {
  const n = withoutExt(phone).replace(/[^\d+]/g, '');
  return n.replace(/\D/g, '').length >= 7 ? `tel:${n}` : '';
}
