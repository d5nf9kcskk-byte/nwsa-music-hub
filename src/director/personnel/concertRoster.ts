import { scoreOrderRank, lastName } from '../scoreOrder.ts';
import { partsForPlayer, type PlayerSeat } from '../../shared/memberView.ts';
import { byAgreement, calledIds } from './personnelOrder.ts';
import { payState, takesPayment } from './contractMoney.ts';
import type { DoubleSeat } from './doubling.ts';
import { emailToConfirm } from './emailFromSheet.ts';
import { displayName } from '../../shared/personName.ts';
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

/** A player sign-in entry as this screen reads it (a `directors` member entry). */
export interface SignInEntry { email: string; personnelId: string; passwordSet?: boolean; googleSub?: string }

/** Has this sign-in been used: a password chosen, or a Google account tied. */
export const signsIn = (m: Pick<SignInEntry, 'passwordSet' | 'googleSub'>) => Boolean(m.passwordSet || m.googleSub);

/**
 * The bar's Invite: ticked people the Hub can invite. An invitation that was
 * never taken up is sent again. Left out, and named: anyone who already signs
 * in, on ANY address (inviting a new address would remove the sign-in they
 * use; that is the card's deliberate re-invite, never the bar's), anyone whose
 * address is another player's sign-in, anyone with no email the Hub can use,
 * and (counted) anyone with an address from the sheet to confirm.
 */
export function inviteList<P extends { id: string }>(
  ticked: P[], contacts: Record<string, Pick<PersonnelContact, 'email' | 'emailFromSheet'>>, signIns: SignInEntry[],
): { invite: P[]; toConfirm: number; noEmail: P[]; signedIn: { person: P; email: string }[]; shared: P[] } {
  const out = { invite: [] as P[], toConfirm: 0, noEmail: [] as P[], signedIn: [] as { person: P; email: string }[], shared: [] as P[] };
  for (const p of ticked) {
    const c = contacts[p.id];
    const own = signIns.find(m => m.personnelId === p.id && signsIn(m));
    if (own) { out.signedIn.push({ person: p, email: own.email }); continue; }
    if (emailToConfirm(c)) { out.toConfirm++; continue; }
    if (!invitable(c)) { out.noEmail.push(p); continue; }
    const at = signIns.find(m => m.email === (c?.email ?? '').trim().toLowerCase());
    if (at && at.personnelId !== p.id) out.shared.push(p);
    else out.invite.push(p);
  }
  return out;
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
 *  counts in each section's chairs. People are still counted from `people`.
 *  One row per player per section: an extra seat in a section they already
 *  sit in (their own, or an earlier extra seat, any case) adds no second
 *  chair there. */
export function seatRows(people: SeatRow[], doubles: (DoubleSeat & { principal?: true })[] = []): SeatRow[] {
  const by = new Map(people.map(p => [p.id, p]));
  const sat = new Set(people.map(p => `${p.id}|${key(p.section)}`));
  return [...people, ...doubles.flatMap(d => {
    const p = by.get(d.personnelId);
    if (!p || sat.has(`${p.id}|${key(d.section)}`)) return [];
    sat.add(`${p.id}|${key(d.section)}`);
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

const seatsOf = (xs: Pick<Personnel, 'seat'>[]) => xs.map(p => p.seat).filter((s): s is number => s != null);

/**
 * The chair a player added to this section takes: the lowest empty chair up
 * to the chairs `needed` (a sub replacing Oboe 1 takes chair 1, so the Oboe 1
 * parts reach them), else one past the last. On a concert, `seated` is who
 * sits there on THIS concert: a regular who is off it holds no chair on it,
 * so a sub for the absent Oboe 2 takes chair 2. `roster` (the section's
 * active roster) only tells whether the section seats anyone by number: one
 * that does not (percussion) stays seatless.
 */
export function nextSeat(seated: Pick<Personnel, 'seat'>[], needed?: number, roster: Pick<Personnel, 'seat'>[] = []): number | undefined {
  const taken = new Set(seatsOf(seated));
  if ((seated.length || roster.length) && !taken.size && !seatsOf(roster).length) return undefined;
  for (let s = 1; needed != null && s <= needed; s++) if (!taken.has(s)) return s;
  return Math.max(0, ...taken) + 1;
}

/**
 * The chair a player takes joining a concert's section: their own `usual`
 * seat while nobody on the concert sits in it, else `nextSeat`. Without a
 * usual seat (a newcomer to the section) it is `nextSeat` alone. A regular
 * added back to a concert whose chair a sub holds gets a free chair for that
 * concert, never the sub's.
 */
export function joinSeat(usual: number | undefined, seated: Pick<Personnel, 'seat'>[], needed?: number, roster: Pick<Personnel, 'seat'>[] = []): number | undefined {
  return usual != null && !seated.some(p => p.seat === usual) ? usual : nextSeat(seated, needed, roster);
}

/** A typed chair on a concert that another player there already holds: the
 *  line that refuses it, else null. `rows` are the section's rows on the
 *  concert; the player's own are skipped. */
export function chairTakenLine(rows: Pick<Personnel, 'id' | 'name' | 'seat'>[], selfId: string, section: string, seat: number | undefined): string | null {
  const holder = seat == null ? undefined : rows.find(p => p.id !== selfId && p.seat === seat);
  return holder ? `${displayName(holder.name)} has chair ${seat} in ${section} on this concert. Move them first.` : null;
}

/**
 * The usual (roster) seat for a player new to the section, whose chair on the
 * concert is `concertSeat`: that same seat when no active roster player in
 * the section holds it, else one past every roster seat there, on-concert
 * players' own included. The roster never holds two seat 2s (which would hand
 * both players that chair's part); where the two differ, the concert chair is
 * for that concert only.
 */
export function rosterSeat(sectionRoster: Pick<Personnel, 'seat'>[], concertSeat: number | undefined): number | undefined {
  if (concertSeat == null) return undefined;
  return seatsOf(sectionRoster).includes(concertSeat) ? nextSeat(sectionRoster) : concertSeat;
}

/** This concert's contract for a person: the live one that calls them to it
 *  (`calledIds`, the service roll's own answer), most agreed first, then
 *  newest (`byAgreement`, #row-status). */
export function contractFor(contracts: Contract[], concert: Pick<CalendarEvent, 'id' | 'date' | 'ensembleIds'>, personnelId: string): Contract | undefined {
  return contracts
    .filter(c => c.personnelId === personnelId && calledIds([c], concert).has(personnelId))
    .sort(byAgreement)[0];
}

/** What a concert row says about a player (#row-status; Grant, 2026-12-20:
 *  the unlabelled Sent pill, check and dollar had no key, and signed players
 *  showed nothing). Three labelled words, all from this concert's contract
 *  (`contractFor`) and its payments: Contract, Paid (only once the contract
 *  takes payment, `takesPayment`; the total test is `payState`), Said yes. */
export type RowStatus = { contract: string; paid: string; yes: string };
export const ROW_CONTRACT: Record<Contract['status'], string> = { Draft: 'Not sent', Sent: 'Sent', Signed: 'Signed', Countersigned: 'Counter\u00ADsigned', Void: 'Void' };
export function rowStatus(c: Contract | undefined, payments: { amountCents: number }[], saidYes: boolean): RowStatus {
  const state = c && takesPayment(c) ? payState(c, payments) : undefined;
  return {
    contract: c ? ROW_CONTRACT[c.status] : 'None',
    paid: state === 'paid' ? 'Paid' : state === 'part' ? 'Part paid' : state === 'unpaid' ? 'Unpaid' : state === null ? 'No total' : 'Not due',
    yes: saidYes ? 'Yes' : 'Not yet',
  };
}

type Service = Pick<CalendarEvent, 'id' | 'date' | 'ensembleIds'> & Partial<Pick<CalendarEvent, 'type' | 'status'>>;

/** The calls one contract covers, in the order they happen (#contract-calls):
 *  calledIds given the events, the roll's and the player page's own answer, so
 *  a concert contract lists that concert's rehearsals and dress too. A
 *  cancelled call is kept (its line says so); a Void contract covers none. */
export function contractCalls<E extends Service & Partial<Pick<CalendarEvent, 'startTime'>>>(c: Contract, events: readonly E[]): E[] {
  return events.filter(e => calledIds([c], e, events).has(c.personnelId))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
}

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
  const reached = contractCalls(c, events);
  if (reached.some(e => e.status !== 'Cancelled')) return null;
  if (reached.length) return 'Every call on this contract is cancelled.';
  return c.eventIds?.length || c.ensembleIds?.length
    ? 'This contract calls them to nothing on the calendar, so their page shows no calls from it.'
    : 'This contract names no call, so it calls them to nothing and their page shows no calls from it.';
}

export function serviceReachNote(contracts: Contract[], service: Service, events: readonly Service[]): string | null {
  if (service.status === 'Cancelled' || calledIds(contracts, service, events).size) return null;
  return service.ensembleIds.length
    ? 'No player is called to this yet: no contract covers it, so it is on no player’s page.'
    : 'With no orchestra picked and no contract naming it, no player is called to this, so it is on no player’s page.';
}

/** The fee most of this concert's flat contracts carry, to pre-fill the add
 *  row. Only when flat contracts are most of the concert's: one flat fee among
 *  per-service contracts is not this concert's usual fee. */
export function usualFeeCents(contracts: Contract[]): number | undefined {
  const n = new Map<number, number>();
  let flat = 0;
  for (const c of contracts) if (c.baseRateBasis === 'flat' && c.baseRateCents > 0) { flat++; n.set(c.baseRateCents, (n.get(c.baseRateCents) ?? 0) + 1); }
  if (flat * 2 <= contracts.length) return undefined;
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
}

/** This concert's pieces, in program order (then any that name the concert). */
export function concertPieces<T extends Pick<RepertoirePiece, 'id' | 'eventIds'>>(pieces: T[], concert: Pick<CalendarEvent, 'id' | 'pieceIds'>): T[] {
  const order = concert.pieceIds ?? [];
  return pieces
    .filter(p => order.includes(p.id) || p.eventIds?.includes(concert.id))
    .sort((a, b) => (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999));
}

/** What the Next rehearsal rehearses, as words: its own program in rehearsal
 *  order, else the program of the concert it leads up to (the first live
 *  concert on or after its day, `from`). A tacet placeholder is not
 *  repertoire. null: nothing to name. */
export function rehearsalPieces<P extends Pick<RepertoirePiece, 'id' | 'eventIds' | 'tacet'>>(
  rehearsal: CalendarEvent, calls: CalendarEvent[], pieces: P[],
): { list: P[]; from?: CalendarEvent } | null {
  const own = concertPieces(pieces, rehearsal).filter(p => !p.tacet);
  if (own.length) return { list: own };
  const from = calls.find(c => c.type === 'Concert' && c.status !== 'Cancelled' && c.date >= rehearsal.date);
  const list = from ? concertPieces(pieces, from).filter(p => !p.tacet) : [];
  return list.length ? { list, from } : null;
}

/** The concert a player's part request is about (Requests → that concert's
 *  Parts): the next one from `today` whose program holds the piece, by either
 *  side's link (as concertPieces reads it). A request names a piece, not a concert. */
export function partRequestConcert<E extends Pick<CalendarEvent, 'id' | 'type' | 'status' | 'date' | 'startTime' | 'pieceIds'>>(
  events: E[], pieceId: string, piece: Pick<RepertoirePiece, 'eventIds'> | undefined, today: string,
): E | undefined {
  return events
    .filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && e.date >= today
      && ((e.pieceIds ?? []).includes(pieceId) || !!piece?.eventIds?.includes(e.id)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''))[0];
}

/** One page run of a player's part book: a part of theirs, or a TACET placeholder.
 *  `pieceId`: which program piece the part is (a book a resumed note rebuilds has none). */
export type BookEntry<P> = { part: P; pieceTitle: string; pieceId?: string } | { tacet: true; pieceTitle: string; composer?: string };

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
    : (mine.get(p.id) ?? []).map(part => ({ part, pieceTitle: p.title, pieceId: p.id })));
  return out.some(e => 'part' in e) ? out : [];
}

/** The parts of this concert's pieces for this player's seats (`playerSeats`:
 *  roster row plus doubles), through the player page's own `partsForPlayer`. */
export function partsFor(
  pieces: Pick<RepertoirePiece, 'id' | 'title' | 'eventIds' | 'memberParts'>[],
  concert: Pick<CalendarEvent, 'id' | 'pieceIds'>,
  seats: PlayerSeat[],
  /** This concert's part changes (#part-assignment), whose card this is,
   *  whether they are the concertmaster (#concertmaster: every string book, `bowing`), and
   *  the seats they lead as a section's principal (#reader-layers: that section's other books, `bowing` too). */
  changes: { holders?: PartHolder[]; personnelId: string; concertmaster?: boolean; led?: PlayerSeat[] } = { personnelId: '' },
): { pieceId: string; piece: string; label: string; assigned?: true; bowing?: true }[] {
  return concertPieces(pieces, concert)
    .flatMap(p => partsForPlayer(p.memberParts ?? [], seats, changesFor(changes.holders, p.id, changes.personnelId), changes.concertmaster, changes.led)
      .map(({ part, assigned, bowing }) => ({ pieceId: p.id, piece: p.title, label: part.label, ...(assigned ? { assigned } : {}), ...(bowing ? { bowing } : {}) })));
}

/**
 * The day-of call list (#day-of-list): for each player, the calls they have on
 * the concert's day, by the contracts (calledIds given the events, the
 * service roll's own answer), earliest first. A cancelled call is no call.
 * Time is the call time, else the start.
 */
export function dayOfCalls<E extends Pick<CalendarEvent, 'id' | 'date' | 'ensembleIds' | 'type' | 'status' | 'title' | 'startTime' | 'callTime'>>(
  personIds: readonly string[], contracts: Contract[], events: E[], date: string,
): Map<string, { id: string; title: string; time?: string }[]> {
  const out = new Map<string, { id: string; title: string; time?: string }[]>(personIds.map(id => [id, []]));
  const day = events.filter(e => e.date === date && e.status !== 'Cancelled')
    .map(e => ({ e, time: e.callTime || e.startTime }))
    .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  for (const { e, time } of day) {
    const called = calledIds(contracts, e, events);
    for (const id of personIds) if (called.has(id)) out.get(id)!.push({ id: e.id, title: e.title || e.type || 'Call', ...(time ? { time } : {}) });
  }
  return out;
}

/** Has this concert any setup of its own yet: sections, principals, chairs for
 *  it only, or part changes. Said-yes and extra seats are not setup. */
export const hasSetup = (d?: Pick<ConcertPersonnel, 'sections' | 'principals' | 'chairs' | 'partHolders'>) =>
  Boolean(d?.sections?.length || d?.principals?.length || d?.chairs?.length || d?.partHolders?.length);

/** The concert to copy from (#copy-concert): the latest one before this one
 *  that has a setup. Undefined when there is none. */
export function lastSetup<D extends Pick<ConcertPersonnel, 'id' | 'sections' | 'principals' | 'chairs' | 'partHolders'>, C extends Pick<CalendarEvent, 'id' | 'date'>>(
  docs: D[], concerts: C[], concert: Pick<CalendarEvent, 'id' | 'date'>,
): { doc: D; concert: C } | undefined {
  return concerts
    .filter(c => c.id !== concert.id && c.date < concert.date)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(c => ({ doc: docs.find(d => d.id === c.id), concert: c }))
    .find((x): x is { doc: D; concert: C } => hasSetup(x.doc));
}

/**
 * "Copy from last concert" (#copy-concert; Grant, 2026-12-11): a new concert's
 * sections with the chairs each needs, its principals, chairs for that concert
 * only, and part changes on the pieces this concert also plays. Never
 * contracts, said-yes, payments, or extra seats (their pay is on a contract):
 * who plays is still the contracts. `copiedFrom` names the concert, which is
 * what lets the rules take its principals and chairs in one write.
 */
export function copiedSetup(from: Pick<ConcertPersonnel, 'id' | 'sections' | 'principals' | 'chairs' | 'partHolders'>, pieceIds: readonly string[]) {
  return {
    copiedFrom: from.id,
    sections: from.sections ?? [],
    principals: from.principals ?? [],
    chairs: from.chairs ?? [],
    partHolders: (from.partHolders ?? []).filter(h => pieceIds.includes(h.pieceId)),
  };
}

/** One piece's part changes as one player sees them: `{ label, mine }`. */
export function changesFor(holders: PartHolder[] | undefined, pieceId: string, personnelId: string) {
  return (holders ?? []).filter(h => h.pieceId === pieceId).map(h => ({ label: h.label, mine: h.personnelIds.includes(personnelId) }));
}

/** The toast after a delete: first name first, and honest about what Undo
 *  cannot bring back. Not `undoable` when the card held an email from the
 *  sheet waiting for staff (see deletePersonnel). */
export function deleteLabel(name: string, signInGone = false, undoable = true): string {
  const who = displayName(name);
  if (!undoable) return `Deleted ${who}. This cannot be undone: an email from the sheet was waiting on their card.`;
  return signInGone ? `Deleted ${who}. Undo brings them back, but not their sign-in.` : `Deleted ${who}. Restore?`;
}

/** What Undo writes back to a deleted person's contact card: the keys the
 *  rules let a client create, so not the sheet's waiting address. Null for
 *  an empty card. */
export function undoContact(c: PersonnelContact): Record<string, unknown> | null {
  const keys = ['email', 'phone', 'address', 'emergencyName', 'emergencyPhone', 'unionLocal', 'w9Status', 'payMethod', 'payHandle', 'extra'] as const;
  const back = Object.fromEntries(keys.filter(k => c[k] !== undefined).map(k => [k, c[k]]));
  return Object.keys(back).length ? back : null;
}
