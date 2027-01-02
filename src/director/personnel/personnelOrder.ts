import { scoreOrderRank, lastName } from '../scoreOrder.ts';
import { MEMBER_CONTRACT_STATUSES, withConcertChairs, withPrincipals } from '../../shared/memberView.ts';
import type { CalendarEvent, ConcertPersonnel, Contract, Personnel, ServiceAttendanceStatus } from '../types.ts';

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

const AGREED: Record<string, number> = { Countersigned: 3, Signed: 2, Sent: 1 };
/** Which of a player's contracts on one concert the office reads
 *  (#row-status): the most agreed first (Countersigned, Signed, Sent, Draft),
 *  then the newest. A newer Draft never hides a signed contract, which is how
 *  a signed player's row showed no mark. Personnel's `contractFor` and the
 *  Assign panel's `officeCalls` both sort with it. */
export const byAgreement = (a: Pick<Contract, 'status' | 'createdAt'>, b: Pick<Contract, 'status' | 'createdAt'>): number =>
  (AGREED[b.status] ?? 0) - (AGREED[a.status] ?? 0) || (b.createdAt ?? 0) - (a.createdAt ?? 0);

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

/**
 * The players a service calls, as each one's own page finds their calls:
 * `calledIds` given the events, over the contracts a player sees (memberView:
 * a Draft was never sent and calls nobody). The ONE answer for a player's
 * phone alert (functions/src/memberPush.ts), a message to "Players on one
 * call" (memberMailSend) and that message's preview on the Write screen.
 */
export function playersCalled<C extends { status?: unknown }>(contracts: readonly C[], service: Service, events: readonly Service[]): Set<string> {
  const seen = contracts.filter(c => MEMBER_CONTRACT_STATUSES.includes(String(c.status))) as unknown as Contract[];
  return calledIds(seen, service, events);
}

/** The orchestras whose office posts reach a player (#office-posts): their
 *  roster row's, their live contracts', and their calls'. A post for
 *  everyone (no orchestra) reaches every player through visibleAnnouncements.
 *  The phone alert for a post asks the same question (announcementPush.ts). */
export function playerEnsembleIds(
  person: Pick<Personnel, 'ensembleIds'> | null | undefined,
  contracts: readonly Pick<Contract, 'status' | 'ensembleIds'>[],
  calls: readonly Pick<CalendarEvent, 'ensembleIds'>[],
): string[] {
  return [...new Set([
    ...(person?.ensembleIds ?? []),
    ...contracts.filter(c => c.status !== 'Void').flatMap(c => c.ensembleIds ?? []),
    ...calls.flatMap(e => e.ensembleIds ?? []),
  ])];
}

/** The next concert not cancelled, from `today` on (earliest date, then
 *  start time): the concert whose extra seats (#doubling) a section message
 *  also reaches. */
export function nextConcert<E extends Service & Partial<Pick<CalendarEvent, 'startTime'>>>(events: readonly E[], today: string): E | undefined {
  return events
    .filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''))[0];
}

/**
 * The players as one call seats them: the concert's own chairs and principals (#concert-chair, #section-principal), and
 * at a rehearsal those of the next concert its orchestra plays. The roll and Who's Out said each one's usual chair.
 */
export function seatedAt<P extends { id: string; section?: string; seat?: number }>(
  people: P[], call: Service | undefined, concerts: readonly Service[], docs: readonly ConcertPersonnel[],
): P[] {
  const concert = !call || call.type === 'Concert' ? call
    : nextConcert(concerts.filter(c => c.ensembleIds?.some(id => call.ensembleIds?.includes(id))), call.date);
  const doc = docs.find(d => d.id === concert?.id);
  return doc ? withPrincipals(withConcertChairs(people, doc.chairs), doc.doubles ?? [], doc.principals).people : people;
}

/**
 * Who is at one service, as Take Roll lists them: the people its contracts call (`calledIds`; with none of them on it, or
 * `everyone`, all who play in its orchestras), nobody archived, each at the chair of its concert (`seatedAt`), in score
 * order. The roll, the reader's Rehearsal panel and the server's answer to it (#rehearsal-panel) all ask here.
 */
export function peopleAt(
  service: Service, concerts: readonly Service[], people: Personnel[], contracts: Contract[], docs: readonly ConcertPersonnel[], everyone = false,
): Personnel[] {
  const called = everyone ? new Set<string>() : calledIds(contracts, service, concerts);
  return seatedAt(people, service, concerts, docs)
    .filter(p => p.status !== 'Inactive' && (called.size ? called.has(p.id) : p.ensembleIds?.some(id => service.ensembleIds?.includes(id))))
    .sort(byScoreSectionSeat);
}

/**
 * The calls a podium contract of this person's covers, marked `podium`
 * (#conductor-scores): the conductor gets every score of those calls'
 * pieces (pieceParts). Given the same contracts and events as calledIds,
 * so the player page and the memberPart guard mark the same calls.
 */
export function withPodium<E extends Service>(calls: readonly E[], contracts: readonly Contract[], personnelId: string, events?: readonly Service[]): (E & { podium?: true })[] {
  const podium = contracts.filter(c => c.personnelId === personnelId && c.category === 'podium');
  return calls.map(e => (podium.some(c => contractCovers(c, e, events)) ? { ...e, podium: true as const } : e));
}

/** Does this one contract call its player to this service? (calledIds' test.) */
export function contractCovers(c: Contract, service: Service, events?: readonly Service[]): boolean {
  if (c.status === 'Void') return false;
  if (c.eventIds?.length) return c.eventIds.includes(service.id) || (!!events && leadsUpTo(c, service, events));
  return Boolean(c.ensembleIds?.some(id => (service.ensembleIds ?? []).includes(id)))
    && (!c.startDate || c.startDate <= service.date)
    && (!c.endDate || service.date <= c.endDate);
}

/**
 * "+ Add player", a typed sheet row and the importer write a contract that
 * names the concert alone, and a player on one plays its rehearsals too. So
 * when EVERY named id is a concert in `events`, a rehearsal (the dress is a
 * rehearsal) that shares an ensemble with a named concert is covered when it
 * falls on or before that concert and after the rehearsal's own ensembles'
 * previous concert. With no previous concert the window starts at the
 * contract's `startDate` when that is earlier than the concert (those writers
 * set it to the concert's own date, which is no floor), else
 * `LEAD_UP_FLOOR_DAYS` before the concert. A contract naming any rehearsal,
 * or an id `events` does not hold, is taken as written: the office picked
 * those services on purpose. Pay never reads this; a contract's money is its
 * own stored rate and quantity.
 */
// ponytail: a fixed 8 weeks; a first concert whose rehearsals start earlier
// loses the earliest ones. Upgrade: an org setting, or an earlier startDate.
export const LEAD_UP_FLOOR_DAYS = 56;

function daysBefore(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function leadsUpTo(c: Contract, service: Service, events: readonly Service[]): boolean {
  if (service.type !== 'Rehearsal') return false;
  const named = (c.eventIds ?? []).map(id => events.find(e => e.id === id));
  if (named.some(k => k?.type !== 'Concert')) return false;
  const mine = service.ensembleIds ?? [];
  const sharesMine = (e: Service) => (e.ensembleIds ?? []).some(id => mine.includes(id));
  return named.some(k => {
    if (!sharesMine(k!) || service.date > k!.date) return false;
    const before = events.filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && e.date < k!.date && sharesMine(e));
    if (before.length) return before.every(e => e.date < service.date);
    const floor = c.startDate && c.startDate < k!.date ? c.startDate : daysBefore(k!.date, LEAD_UP_FLOOR_DAYS);
    return service.date >= floor;
  });
}

/** Should Invite wait on a Draft? Only for a player with no sign-in yet: one
 *  who already has one keeps "Send the invitation again" and the new
 *  password link whatever their contracts say. */
export function draftBlocksInvite(contracts: readonly Pick<Contract, 'status' | 'endDate'>[], hasSignIn: boolean, today: string): boolean {
  return !hasSignIn && waitsOnDraft(contracts, today);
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

/** Has this call not started yet, by the orchestra's clock (orgClock)? A call
 *  with no start time counts as started on its own day. Take Roll opens on the
 *  next call, so a mark on one of these asks first (#roll-ahead). */
export const stillToCome = (e: Pick<CalendarEvent, 'date' | 'startTime'>, { today, now }: { today: string; now: string }) =>
  e.date > today || (e.date === today && !!e.startTime && e.startTime > now);

type Receipt = NonNullable<CalendarEvent['rollTaken']>[string];

/** "Roll taken" on a call (#roll-stamp): the school's own receipt,
 *  `rollTaken`, kept per ensemble. A call's stamp is its latest. */
export function rollStamp(service: Pick<CalendarEvent, 'rollTaken'>): Receipt | undefined {
  return Object.values(service.rollTaken ?? {}).sort((a, b) => b.at - a.at)[0];
}

/** The key a call with no ensembles keeps its stamp under. */
export const ROLL_CALL_KEY = '_call';

/** Finish roll: the same receipt under every ensemble on the call (or, on a
 *  call with none, under ROLL_CALL_KEY), the receipts of other ensembles kept
 *  as they are. Who and when only: players read events, so the stamp carries
 *  no absence count; the sheet counts the roll records instead. */
export function withRollStamp(
  service: Pick<CalendarEvent, 'rollTaken' | 'ensembleIds'>, stamp: Pick<Receipt, 'at' | 'by' | 'byRole'>,
): NonNullable<CalendarEvent['rollTaken']> {
  const { at, by, byRole } = stamp;
  const clean = { at, ...(by ? { by } : {}), ...(byRole ? { byRole } : {}) };
  const keys = service.ensembleIds.length ? service.ensembleIds : [ROLL_CALL_KEY];
  return { ...(service.rollTaken ?? {}), ...Object.fromEntries(keys.map(id => [id, clean])) };
}

/**
 * The service ids a contract names whose event is gone from the calendar,
 * so the form can offer to untick them. Only from a calendar that loaded:
 * while loading, or when the list came back empty (a listener that failed
 * leaves it empty), none is called deleted, so nothing is unticked by
 * mistake. The form never drops an id on its own either way.
 */
export function deletedServiceIds(eventIds: readonly string[], events: readonly Pick<CalendarEvent, 'id'>[], loading: boolean): string[] {
  if (loading || events.length === 0) return [];
  const known = new Set(events.map(e => e.id));
  return eventIds.filter(id => !known.has(id));
}

type Timed = Pick<CalendarEvent, 'date' | 'startTime' | 'endTime'>;

/** Services in the order they happen: by date, then start time. */
export const byWhen = (a: Timed, b: Timed) =>
  a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '');

/**
 * The service Take Roll opens on: the first one, in `byWhen` order, that is
 * not over yet (`now` is "HH:MM" on `today`), else the last one. A service
 * with no end time lasts until the next one that day starts, or the day
 * ends, so on concert day the 2:00 dress gives way to the 7:30 concert.
 */
export function defaultService<T extends Timed>(sorted: T[], today: string, now: string): T | undefined {
  return sorted.find((e, i) => {
    if (e.date !== today) return e.date > today;
    const next = sorted[i + 1];
    const ends = e.endTime || (next?.date === today && next.startTime) || '24:00';
    return ends > now;
  }) ?? sorted[sorted.length - 1];
}

/** What the Rehearsal panel shows (#rehearsal-panel): a rehearsal still on the calendar. Not a concert, nor a reception the orchestra is asked to. */
export const isRehearsal = (e: Pick<CalendarEvent, 'type' | 'status'>): boolean =>
  (e.type === 'Rehearsal' || e.type === 'Sectional') && e.status !== 'Cancelled';

/**
 * The rehearsal the conductor is in, else the next one. Rehearsals run over, so one that has ended stays for an hour,
 * unless one that goes on later has started. One with no time set gives way to any that day with a time. Undefined: none is left.
 */
export function rehearsalNow<T extends Timed>(services: readonly T[], today: string, now: string): T | undefined {
  const sorted = [...services].sort(byWhen), day = sorted.filter(e => e.date === today), timed = day.filter(e => e.startTime);
  const endOf = (e: T) => (e.endTime && e.endTime > e.startTime! ? e.endTime : ''); // an end past midnight is no end today
  const on = timed.find(e => {
    const ends = endOf(e);
    const next = timed.find(n => (ends ? (endOf(n) || '24:00') > ends : n.startTime! > e.startTime!))?.startTime ?? '24:00';
    return now < (ends || next) || (now < next && now < `${String(Number(ends.slice(0, 2)) + 1).padStart(2, '0')}${ends.slice(2)}`);
  }) ?? (timed.length ? undefined : day[0]);
  const later = sorted.filter(e => e.date > today);
  return on ?? (later.length ? rehearsalNow(later, later[0].date, '00:00') : undefined);
}
