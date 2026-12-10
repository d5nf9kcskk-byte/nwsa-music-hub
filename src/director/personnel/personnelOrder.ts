import { scoreOrderRank, lastName } from '../scoreOrder.ts';
import type { CalendarEvent, Contract, Personnel, ServiceAttendanceStatus } from '../types.ts';

/** True when a section just repeats the instrument ("Flute" / "Flute"), so a
 *  person's line names it once. */
export function sectionIsInstrument(p: Pick<Personnel, 'section' | 'instrument'>): boolean {
  return !!p.section && p.section.trim().toLowerCase() === (p.instrument ?? '').trim().toLowerCase();
}

/** Score order by SECTION where the section is a known part ("Violin II"
 *  ranks after "Violin I"), else by instrument; then section, seat, surname.
 *  Ranking by instrument alone interleaved Violin I and II seat by seat. */
export function byScoreSectionSeat(a: Personnel, b: Personnel): number {
  const rank = (p: Personnel) => {
    const r = scoreOrderRank(p.section);
    return r < 998 ? r : scoreOrderRank(p.instrument);
  };
  return rank(a) - rank(b)
    || (a.section ?? '').localeCompare(b.section ?? '')
    || (a.seat ?? Number.MAX_SAFE_INTEGER) - (b.seat ?? Number.MAX_SAFE_INTEGER)
    || lastName(a.name).localeCompare(lastName(b.name));
}

const STRING_SECTION = /^(violin|viola|cello|violoncello|(double )?bass)\b/i;

/** Where a player sits, in words. Strings share stands, two to a stand: seat
 *  1 and 2 are stand 1 (odd = outside, nearest the audience, even = inside).
 *  Everyone else's seat is a part number. '' when there is no seat. */
export function seatLabel(p: Pick<Personnel, 'section' | 'instrument' | 'seat'>): string {
  if (p.seat == null) return '';
  if (STRING_SECTION.test(p.section ?? p.instrument ?? '')) {
    return `Stand ${Math.ceil(p.seat / 2)}, ${p.seat % 2 === 1 ? 'outside' : 'inside'}`;
  }
  return `Part ${p.seat}`;
}

type Service = Pick<CalendarEvent, 'id' | 'date' | 'ensembleIds'> & Partial<Pick<CalendarEvent, 'type' | 'status'>>;

/** Who a service calls, by contract: a contract that names services
 *  (`eventIds`) calls its person to exactly those; one that names none is a
 *  season contract and calls them to every service of its ensembles inside
 *  its dates (a contract with no ensemble calls nobody). Void contracts call nobody.
 *  A contract that names concerts only also calls its person to the
 *  rehearsals before each (`leadsUpTo`), which needs `events` to know what a
 *  named id is; without `events` every contract is taken as written. */
export function calledIds(contracts: Contract[], service: Service, events?: readonly Service[]): Set<string> {
  const out = new Set<string>();
  for (const c of contracts) if (contractCovers(c, service, events)) out.add(c.personnelId);
  return out;
}

/** Does this one contract call its player to this service? (calledIds' test.) */
export function contractCovers(c: Contract, service: Service, events?: readonly Service[]): boolean {
  if (c.status === 'Void') return false;
  if (c.eventIds?.length) return c.eventIds.includes(service.id) || (!!events && leadsUpTo(c.eventIds, service, events));
  return Boolean(c.ensembleIds?.some(id => service.ensembleIds.includes(id)))
    && (!c.startDate || c.startDate <= service.date)
    && (!c.endDate || service.date <= c.endDate);
}

/**
 * "+ Add player", a typed sheet row and the importer write a contract that
 * names the concert alone, and a player on one plays its rehearsals too. So
 * when EVERY named id is a concert in `events`, a rehearsal (the dress is a
 * rehearsal) of a concert's ensemble is covered when it falls after that
 * ensemble's previous concert and on or before the concert itself. A contract
 * naming any rehearsal, or an id `events` does not hold, is taken as written:
 * the office picked those services on purpose. Pay never reads this; a
 * contract's money is its own stored rate and quantity.
 */
function leadsUpTo(ids: readonly string[], service: Service, events: readonly Service[]): boolean {
  if (service.type !== 'Rehearsal') return false;
  const named = ids.map(id => events.find(e => e.id === id));
  if (named.some(k => k?.type !== 'Concert')) return false;
  return named.some(k => {
    const shares = (e: Service) => e.ensembleIds.some(id => k!.ensembleIds.includes(id));
    if (!shares(service) || service.date > k!.date) return false;
    const before = events.filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && e.date < k!.date && shares(e));
    return before.every(e => e.date < service.date);
  });
}

/** Would an invitation open onto an empty Hub? True when the player's
 *  contracts still to come (not Void, ending today or later, or undated)
 *  include a Draft and none the player can see (Sent or later). A player
 *  sees no Draft (memberView), so they would open no calls and no contract. */
export function waitsOnDraft(contracts: readonly Pick<Contract, 'status' | 'endDate'>[], today: string): boolean {
  const coming = contracts.filter(c => c.status !== 'Void' && (!c.endDate || c.endDate >= today));
  return coming.some(c => c.status === 'Draft') && coming.every(c => c.status === 'Draft');
}

/** The roll's marks (#aiso-roll): exception-only, unmarked is present. */
export const ROLL_MARKS: { status: ServiceAttendanceStatus; cls: string }[] = [
  { status: 'Late',    cls: 'svc-late' },
  { status: 'Absent',  cls: 'svc-absent' },
  { status: 'Excused', cls: 'svc-excused' },
];
/** A mark that is an exception (not the legacy explicit Present). */
export const isRollMark = (s?: ServiceAttendanceStatus) => s === 'Late' || s === 'Absent' || s === 'Excused';
