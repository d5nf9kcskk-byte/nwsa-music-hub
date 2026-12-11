import { scoreOrderRank, lastName } from '../scoreOrder.ts';
import { partsForPlayer, type PlayerSeat } from '../../shared/memberView.ts';
import { calledIds } from './personnelOrder.ts';
import type { DoubleSeat } from './doubling.ts';
import { emailToConfirm } from './emailFromSheet.ts';
import type { CalendarEvent, ConcertPersonnel, Contract, PartHolder, Personnel, PersonnelContact, RepertoirePiece } from '../types.ts';

/**
 * The Personnel screen's arithmetic (#aiso-personnel,
 * docs/aiso-personnel-screen.md): which section cards a concert shows and in
 * what order, who sits where, which contract is "this concert's", and which
 * parts a player gets. Pure, so concertRoster.selfcheck.ts runs it under node.
 */

/** Something an invitation can go to. A name typed in the Email column is not. */
export const usableEmail = (s?: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((s ?? '').trim());

/** Can the Hub invite them: a usable address staff confirmed, and nothing from
 *  the sheet waiting (#sheet-email). A waiting address may say the Hub's one is
 *  wrong, so neither is used until someone settles it on the player's card. */
export const invitable = (c?: Pick<PersonnelContact, 'email' | 'emailFromSheet'> | null) => usableEmail(c?.email) && !emailToConfirm(c);

/** The bar's Invite: ticked people the Hub can invite who have no sign-in at
 *  that address yet, and how many were held back by an address to confirm. */
export function inviteList<P extends { id: string }>(ticked: P[], contacts: Record<string, Pick<PersonnelContact, 'email' | 'emailFromSheet'>>, invited: Set<string>): { invite: P[]; toConfirm: number } {
  const invite = ticked.filter(p => invitable(contacts[p.id]) && !invited.has((contacts[p.id]?.email ?? '').trim().toLowerCase()));
  return { invite, toConfirm: ticked.filter(p => emailToConfirm(contacts[p.id])).length };
}

const key = (s?: string) => (s ?? '').trim().toLowerCase();

/** A row on a section card. `extraSeat` (its n) marks a player's second seat
 *  on this concert (#doubling): the same person, in another section and seat. */
export type SeatRow = Personnel & { extraSeat?: number; principal?: true };

export interface SectionCard {
  /** '' is the closing card for people with no section (podium, staff). */
  name: string;
  needed?: number;
  people: SeatRow[];
}

/** Everyone on the concert plus a row per extra seat, so a player who doubles
 *  counts in each section's chairs. People are still counted from `people`. */
export function seatRows(people: SeatRow[], doubles: (DoubleSeat & { principal?: true })[] = []): SeatRow[] {
  const by = new Map(people.map(p => [p.id, p]));
  return [...people, ...doubles.flatMap(d => {
    const p = by.get(d.personnelId);
    if (!p) return [];
    const { principal: _roster, ...rest } = p;
    return [{ ...rest, section: d.section, seat: d.seat, extraSeat: d.n, ...(d.principal ? { principal: true as const } : {}) }];
  })];
}

const bySeat = (a: Personnel, b: Personnel) =>
  (a.seat ?? Number.MAX_SAFE_INTEGER) - (b.seat ?? Number.MAX_SAFE_INTEGER)
  || lastName(a.name).localeCompare(lastName(b.name));

const byScore = (a: string, b: string) => scoreOrderRank(a) - scoreOrderRank(b) || a.localeCompare(b);

/**
 * The cards, in order: the concert's stored sections (the sheet's order),
 * then any section a seated player has that the list lacks, in score order.
 * With nothing stored yet, the roster's other sections follow, empty, so a
 * brand-new concert already has somewhere to add people.
 */
export function sectionCards(
  people: SeatRow[], stored: ConcertPersonnel['sections'], rosterSections: string[] = [],
): SectionCard[] {
  const cards: SectionCard[] = [];
  const at = new Map<string, SectionCard>();
  const add = (name: string, needed?: number) => {
    if (!name.trim() || at.has(key(name))) return;
    const c: SectionCard = { name: name.trim(), ...(needed != null ? { needed } : {}), people: [] };
    at.set(key(name), c);
    cards.push(c);
  };
  for (const s of stored ?? []) add(s.name, s.needed);
  [...new Set(people.map(p => p.section?.trim() ?? '').filter(Boolean))].sort(byScore).forEach(n => add(n));
  if (!stored?.length) [...new Set(rosterSections.map(s => s.trim()).filter(Boolean))].sort(byScore).forEach(n => add(n));
  const none: SeatRow[] = [];
  for (const p of people) (at.get(key(p.section))?.people ?? none).push(p);
  for (const c of cards) c.people.sort(bySeat);
  if (none.length) cards.push({ name: '', people: none.sort(bySeat) });
  return cards;
}

/** "12/12", "9/12", "13/12 · 1 over", or "3 seated · chairs needed not set". */
export function fillLabel(c: SectionCard): string {
  const n = c.people.length;
  if (c.needed == null) return `${n} seated · chairs needed not set`;
  return `${n}/${c.needed}${n > c.needed ? ` · ${n - c.needed} over` : ''}`;
}

export const isOpen = (c: SectionCard) => c.name !== '' && c.needed != null && c.people.length < c.needed;

/** The chair a new player in this section takes: one past the last. A section
 *  that seats nobody by number (percussion) stays seatless. */
export function nextSeat(sectionPeople: Personnel[]): number | undefined {
  const seats = sectionPeople.map(p => p.seat).filter((s): s is number => s != null);
  if (sectionPeople.length && !seats.length) return undefined;
  return Math.max(0, ...seats) + 1;
}

/** This concert's contract for a person: the newest live one that calls them
 *  to it (`calledIds`, the service roll's own answer). */
export function contractFor(contracts: Contract[], concert: Pick<CalendarEvent, 'id' | 'date' | 'ensembleIds'>, personnelId: string): Contract | undefined {
  return contracts
    .filter(c => c.personnelId === personnelId && calledIds([c], concert).has(personnelId))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
}

type Service = Pick<CalendarEvent, 'id' | 'date' | 'ensembleIds'> & Partial<Pick<CalendarEvent, 'type' | 'status'>>;

/**
 * Said when a call reaches nobody (#reach): a contract that calls its player
 * to no service, or a service no contract calls. Both ask `calledIds`, given
 * the events, which is the player page's own question, so "nobody" here means
 * nothing on anyone's page. A warning, never a block. null when somebody is
 * called. A void contract and a cancelled service call nobody on purpose.
 */
export function contractReachNote(c: Contract, events: readonly Service[]): string | null {
  if (c.status === 'Void') return null;
  // A cancelled service calls nobody here, as in serviceReachNote.
  const reached = events.filter(e => calledIds([c], e, events).has(c.personnelId));
  if (reached.some(e => e.status !== 'Cancelled')) return null;
  if (reached.length) return 'Every service on this contract is cancelled.';
  return c.eventIds?.length || c.ensembleIds?.length
    ? 'This contract calls them to no service on the calendar, so their page shows no calls from it.'
    : 'This contract names no service, so it calls them to nothing and their page shows no calls from it.';
}

export function serviceReachNote(contracts: Contract[], service: Service, events: readonly Service[]): string | null {
  if (service.status === 'Cancelled' || calledIds(contracts, service, events).size) return null;
  return service.ensembleIds.length
    ? 'No player is called to this yet: no contract covers it, so it is on no player’s page.'
    : 'With no orchestra picked and no contract naming it, no player is called to this, so it is on no player’s page.';
}

/** The fee most of this concert's flat contracts carry, to pre-fill the add row. */
export function usualFeeCents(contracts: Contract[]): number | undefined {
  const n = new Map<number, number>();
  for (const c of contracts) if (c.baseRateBasis === 'flat' && c.baseRateCents > 0) n.set(c.baseRateCents, (n.get(c.baseRateCents) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
}

/** This concert's pieces, in program order (then any that name the concert). */
export function concertPieces<T extends Pick<RepertoirePiece, 'id' | 'eventIds'>>(pieces: T[], concert: Pick<CalendarEvent, 'id' | 'pieceIds'>): T[] {
  const order = concert.pieceIds ?? [];
  return pieces
    .filter(p => order.includes(p.id) || p.eventIds?.includes(concert.id))
    .sort((a, b) => (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999));
}

/** One page run of a player's part book: a part of theirs, or a TACET placeholder. */
export type BookEntry<P> = { part: P; pieceTitle: string } | { tacet: true; pieceTitle: string; composer?: string };

/**
 * A player's part book for one concert (#part-books): `program` is the
 * concert's pieces in order (`concertPieces`), `mine` this player's parts by
 * piece id. Their parts in program order, and a TACET placeholder where a
 * `tacet` piece falls, so the book shows where the orchestra sits out (Grant,
 * 2026-12-06). Empty when the player has no part on the concert: a book of
 * TACET pages alone is no book.
 */
export function partBookEntries<P>(
  program: Pick<RepertoirePiece, 'id' | 'title' | 'composer' | 'tacet'>[],
  mine: ReadonlyMap<string, P[]>,
): BookEntry<P>[] {
  const out = program.flatMap<BookEntry<P>>(p => p.tacet
    ? [{ tacet: true, pieceTitle: p.title, composer: p.composer }]
    : (mine.get(p.id) ?? []).map(part => ({ part, pieceTitle: p.title })));
  return out.some(e => 'part' in e) ? out : [];
}

/** The parts of this concert's pieces for this player's seats (`playerSeats`:
 *  roster row plus doubles), through the player page's own `partsForPlayer`. */
export function partsFor(
  pieces: Pick<RepertoirePiece, 'id' | 'title' | 'eventIds' | 'memberParts'>[],
  concert: Pick<CalendarEvent, 'id' | 'pieceIds'>,
  seats: PlayerSeat[],
  /** This concert's part changes (#part-assignment) and whose card this is. */
  changes: { holders?: PartHolder[]; personnelId: string } = { personnelId: '' },
): { piece: string; label: string; assigned?: true }[] {
  return concertPieces(pieces, concert)
    .flatMap(p => partsForPlayer(p.memberParts ?? [], seats, changesFor(changes.holders, p.id, changes.personnelId))
      .map(({ part, assigned }) => ({ piece: p.title, label: part.label, ...(assigned ? { assigned } : {}) })));
}

/** One piece's part changes as one player sees them: `{ label, mine }`. */
export function changesFor(holders: PartHolder[] | undefined, pieceId: string, personnelId: string) {
  return (holders ?? []).filter(h => h.pieceId === pieceId).map(h => ({ label: h.label, mine: h.personnelIds.includes(personnelId) }));
}
