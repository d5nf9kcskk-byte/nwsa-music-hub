import { scoreOrderRank, lastName } from '../scoreOrder.ts';
import { partsForPlayer, type PlayerSeat } from '../../shared/memberView.ts';
import { byAgreement, calledIds } from './personnelOrder.ts';
import { payState, takesPayment } from './contractMoney.ts';
import type { DoubleSeat } from './doubling.ts';
import { emailToConfirm } from './emailFromSheet.ts';
import { byLastName, displayName } from '../../shared/personName.ts';
import { scoreMatch } from '../../shared/fuzzy.ts';
import { QUIET_LEAD } from '../../shared/sheetQuiet.ts';
import { instrumentFamily } from '../../shared/instrumentFamily.ts';
import type { CalendarEvent, ConcertPersonnel, Contract, PartHolder, Personnel, PersonnelContact, RepertoirePiece, SheetLink } from '../types.ts';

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
 * and anyone with an address from the sheet to confirm. Two ticked players
 * with one address: the first is invited, the second is named (`sameAddress`),
 * so one inbox is never sent two invitations.
 */
export function inviteList<P extends { id: string }>(
  ticked: P[], contacts: Record<string, Pick<PersonnelContact, 'email' | 'emailFromSheet'>>, signIns: SignInEntry[],
): { invite: P[]; toConfirm: P[]; noEmail: P[]; signedIn: { person: P; email: string }[]; shared: P[]; sameAddress: P[] } {
  const out = { invite: [] as P[], toConfirm: [] as P[], noEmail: [] as P[], signedIn: [] as { person: P; email: string }[], shared: [] as P[], sameAddress: [] as P[] };
  const asked = new Set<string>();
  for (const p of ticked) {
    const c = contacts[p.id];
    const own = signIns.find(m => m.personnelId === p.id && signsIn(m));
    if (own) { out.signedIn.push({ person: p, email: own.email }); continue; }
    if (emailToConfirm(c)) { out.toConfirm.push(p); continue; }
    if (!invitable(c)) { out.noEmail.push(p); continue; }
    const email = (c?.email ?? '').trim().toLowerCase();
    const at = signIns.find(m => m.email === email);
    if (at && at.personnelId !== p.id) out.shared.push(p);
    else if (asked.has(email)) out.sameAddress.push(p);
    else { asked.add(email); out.invite.push(p); }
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
    const row: SeatRow = { ...p, section: d.section, seat: d.seat, extraSeat: d.n };
    delete row.principal;
    return [d.principal ? { ...row, principal: true as const } : row];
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

/** May this section's card come off the concert (#empty-section)? Nobody sits in it, no chair count is typed for it,
 *  and another section stays: an empty list would bring every roster section back (sectionCards). */
export const comesOff = (c: SectionCard, cards: SectionCard[]) =>
  c.name !== '' && !c.people.length && c.needed == null && cards.some(x => x.name !== '' && x !== c);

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

/** What a concert row says about a player (#row-status). One line of words
 *  under the name, contract · pay · said yes: Grant's choice of Dec 31, 2026, in
 *  place of the three labelled boxes he asked for on Dec 20 (before those, an
 *  unlabelled pill, check and dollar had no key and signed players showed
 *  nothing). No column titles, so each word stands on its own. All from this
 *  concert's contract (`contractFor`) and its payments; pay only once the
 *  contract takes payment (`takesPayment`; the total test is `payState`). */
export type RowStatus = { contract: string; paid: string; yes: string };
export const ROW_CONTRACT: Record<Contract['status'], string> = { Draft: 'Not sent', Sent: 'Sent', Signed: 'Signed', Countersigned: 'Signed by both', Void: 'Void' };
/** A contract's own pill says its status, but the office's word for the last one. The stored value stays. */
export const contractPill = (s: Contract['status']) => (s === 'Countersigned' ? 'Signed by both' : s);
export function rowStatus(c: Contract | undefined, payments: { amountCents: number }[], saidYes: boolean): RowStatus {
  const state = c && takesPayment(c) ? payState(c, payments) : undefined;
  return {
    contract: c ? ROW_CONTRACT[c.status] : 'No contract',
    paid: state === 'paid' ? 'Paid' : state === 'part' ? 'Part paid' : state === 'unpaid' ? 'Unpaid' : state === null ? 'No total' : 'Not due',
    yes: saidYes ? 'Said yes' : 'Has not said yes',
  };
}
/** Is there something to do about this status word? Only those are bold and coloured. */
export const rowNeeds = (word: string) => !['Signed', 'Signed by both', 'Paid', 'Not due', 'Said yes'].includes(word);

// ── What the View menu shows (#personnel-view) ──

export type ShowOnly = 'unsigned' | 'unpaid' | 'unconf' | 'noemail' | 'confirm' | 'open' | 'notinvited' | 'invited';
export type OrchestraPart = 'strings' | 'woodwind' | 'brass' | 'percussion' | 'other';
export type WhichList = 'all' | 'subs' | 'archived';
/** What is ticked in the View menu. Nothing ticked in a group is no limit from it. */
export interface PersonnelView { show: ShowOnly[]; parts: OrchestraPart[]; list: WhichList }
export const SHOW_EVERYONE: PersonnelView = { show: [], parts: [], list: 'all' };

/** `words`: how the "Showing 5 of 27" line says it. `on: 'concert'` needs a
 *  concert; `office` reads sign-ins, which only an Owner or Admin can. */
export const SHOW_ONLY: { id: ShowOnly; label: string; words: string; on?: 'concert'; office?: true }[] = [
  { id: 'unsigned', label: 'Contract not signed', words: 'contract not signed', on: 'concert' },
  { id: 'unpaid', label: 'Signed, still to pay', words: 'signed and still to pay', on: 'concert' },
  { id: 'unconf', label: 'Has not said yes', words: 'has not said yes', on: 'concert' },
  { id: 'noemail', label: 'No email we can use', words: 'no email we can use' },
  { id: 'confirm', label: 'Email to confirm', words: 'email to confirm' },
  { id: 'open', label: 'Open chairs', words: 'sections with open chairs', on: 'concert' },
  { id: 'notinvited', label: 'Not invited', words: 'not invited', office: true },
  { id: 'invited', label: 'Invited, not signed in', words: 'invited but not signed in', office: true },
];
export const showChoices = (concert: boolean, office: boolean) => SHOW_ONLY.filter(f => (concert || !f.on) && (office || !f.office));

export const ORCHESTRA_PARTS: { id: OrchestraPart; label: string; words: string }[] = [
  { id: 'strings', label: 'Strings', words: 'strings' }, { id: 'woodwind', label: 'Woodwinds', words: 'woodwinds' },
  { id: 'brass', label: 'Brass', words: 'brass' }, { id: 'percussion', label: 'Percussion', words: 'percussion' },
  { id: 'other', label: 'Everyone else', words: 'the other sections' },
];
/** Which part of the orchestra a row sits in: its section there, so a player who doubles is in both. */
export function orchestraPart(r: Pick<Personnel, 'section' | 'instrument'>): OrchestraPart {
  const f = instrumentFamily(r.section?.trim() || r.instrument);
  return f && f !== 'rhythm' && f !== 'voice' ? f : 'other';
}

/** Is this row in the view: any of the ticks within a group, and every group that has one. */
export const inView = (v: PersonnelView, part: OrchestraPart, has: (f: ShowOnly) => boolean) =>
  (!v.show.length || v.show.some(has)) && (!v.parts.length || v.parts.includes(part));

/** What "Show only" asks about one player. */
export interface PlayerFacts { contract?: Contract; payments: { amountCents: number }[]; saidYes: boolean; contact?: PersonnelContact | null; signIns: Pick<SignInEntry, 'passwordSet' | 'googleSub'>[] }
/** Is this player one of the "Show only" choices. The menu and the row's own
 *  words read the same contract, so they agree. 'open' is a section's, not a player's. */
export function playerIs(f: ShowOnly, x: PlayerFacts): boolean {
  const pays = !!x.contract && takesPayment(x.contract);
  switch (f) {
    case 'unsigned': return !pays;
    case 'unpaid': return pays && payState(x.contract!, x.payments) !== 'paid';
    case 'unconf': return !x.saidYes;
    case 'noemail': return !usableEmail(x.contact?.email);
    case 'confirm': return !!emailToConfirm(x.contact);
    case 'notinvited': return x.signIns.length === 0;
    case 'invited': return x.signIns.length > 0 && !x.signIns.some(signsIn);
    case 'open': return false;
  }
}

/** The cards on the screen, each with the rows View and the search leave. A
 *  section with nobody in it stays while no "Show only" is ticked (its part of
 *  the orchestra must be), or because its open chairs are what was asked for. */
export function shownSections(cards: SectionCard[], v: PersonnelView, has: (p: SeatRow, f: ShowOnly) => boolean, matches?: (p: SeatRow) => boolean): { card: SectionCard; rows: SeatRow[] }[] {
  return cards
    .map(card => ({ card, rows: card.people.filter(p => (!matches || matches(p)) && (v.list !== 'subs' || p.status === 'SubList')
      && inView(v, orchestraPart(p), f => (f === 'open' ? isOpen(card) : has(p, f)))) }))
    .filter(({ card, rows }) => rows.length || (!card.people.length && !matches && v.list === 'all' && card.name !== ''
      && inView(v, orchestraPart({ section: card.name }), f => f === 'open' && isOpen(card))));
}

/** The search box: every word typed is in their name, in any order, accents and commas aside (#two-names). */
export const nameFound = (p: Pick<Personnel, 'name' | 'preferredName'>, typed: string) =>
  scoreMatch(typed.replace(/,/g, ' '), `${displayName(p.name)} ${p.preferredName ?? ''}`) > 0;

// ── Arrange (#select-all): the same people, in other cards ──

export type Arrange = 'section' | 'az' | 'first' | 'contract' | 'pay';
/** `on: 'concert'` needs a concert's contracts and payments. */
export const ARRANGE: { id: Arrange; label: string; on?: 'concert' }[] = [
  { id: 'section', label: 'By section' }, { id: 'az', label: 'A to Z, last name' }, { id: 'first', label: 'A to Z, first name' },
  { id: 'contract', label: 'By contract', on: 'concert' }, { id: 'pay', label: 'By pay', on: 'concert' },
];
/** Every word rowStatus() can say, in the order its cards stand. */
export const CONTRACT_ORDER = ['No contract', 'Not sent', 'Sent', 'Signed', 'Signed by both', 'Void'];
export const PAY_ORDER = ['Unpaid', 'Part paid', 'No total', 'Not due', 'Paid'];

/** A row outside its section says where the player sits: `where`. */
export type ArrangedRow = SeatRow & { where?: string };
export interface ArrangedCard { title: string; card: SectionCard; rows: ArrangedRow[] }

/**
 * The cards on the screen in the order asked for. By section they are what
 * they were. Otherwise each person is ONE row, A to Z in every card, with all
 * their sections and chairs after the name, taken from `cards` (so View hiding
 * one of a doubler's sections does not hide it here). Only 'first' goes by
 * first name; every other card goes by last name. Only a view: it returns
 * new rows and writes no chair. A card with nobody in it is not made.
 */
export function arranged(how: Arrange, shown: { card: SectionCard; rows: SeatRow[] }[], cards: SectionCard[], status: (id: string) => RowStatus): ArrangedCard[] {
  if (how === 'section') return shown.map(x => ({ ...x, title: x.card.name || 'Podium, staff & unsectioned' }));
  const ids = new Set(shown.flatMap(x => x.rows.map(r => r.id)));
  const seats = new Map<string, SeatRow[]>();
  for (const r of cards.flatMap(c => c.people)) if (ids.has(r.id)) seats.set(r.id, [...(seats.get(r.id) ?? []), r]);
  const people = [...seats.values()].map((all): ArrangedRow => {
    // Their own chair first, then the ones they double on.
    const mine = [...all].sort((a, b) => (a.extraSeat ?? 0) - (b.extraSeat ?? 0));
    const where = mine.map(r => [r.section?.trim() || r.instrument?.trim(), r.seat].filter(x => x != null && x !== '').join(' ') + (r.principal ? ' · Principal' : '')).filter(Boolean).join(', ');
    return { ...mine[0], ...(where ? { where } : {}) };
  }).sort((a, b) => (how === 'first' ? displayName(a.name).localeCompare(displayName(b.name), undefined, { sensitivity: 'base' }) : byLastName(a.name, b.name)));
  const one = (title: string, rows: ArrangedRow[]): ArrangedCard[] => (rows.length ? [{ title, rows, card: { name: '', people: rows } }] : []);
  if (how === 'az') return one('Everyone, A to Z', people);
  if (how === 'first') return one('Everyone, A to Z by first name', people);
  const word = (id: string) => (how === 'contract' ? status(id).contract : status(id).paid);
  return (how === 'contract' ? CONTRACT_ORDER : PAY_ORDER).flatMap(w => one(w, people.filter(p => word(p.id) === w)));
}

/** What the page says of the Google Sheet while its box is shut (#personnel-view);
 *  '' when all is well. A good pass's note opens with its counts, up to "on the
 *  tab.": what follows (a voided contract, rows put back, values refused) is news,
 *  and news is never only in the menu. `quiet`: quietWords() between passes. */
export function sheetSays(sync: NonNullable<SheetLink['sync']> | undefined, quiet: string): string {
  if (!sync) return '';
  const TAB = ' on the tab.';
  const at = sync.note.indexOf(TAB);
  // The long lists of reasons, in brackets, stay in the sheet's own box.
  const brief = (s: string) => s.replace(/ \([^)]*\)/g, '').trim();
  const news = sync.ok ? brief((at < 0 ? sync.note : sync.note.slice(at + TAB.length)) + quiet) : `The Google Sheet has a problem: ${brief(sync.note + quiet)}`;
  const n = sync.problems?.length ?? 0;
  return [
    news.includes(QUIET_LEAD) ? news.replace(/, so edits made in the sheet wait.*$/, '.') : news,
    n ? `The Google Sheet has ${n} ${n === 1 ? 'note' : 'notes'} to read.` : '',
  ].filter(Boolean).join(' ');
}

/** How many things are set: the number on the View button. */
export const viewCount = (v: PersonnelView) => v.show.length + v.parts.length + (v.list === 'all' ? 0 : 1);

/** People, not rows: a player who doubles has a row in each section. */
export const countPeople = (rows: { id: string }[]) => new Set(rows.map(r => r.id)).size;

/** "Showing 5 of 27: contract not signed or no email we can use, in strings". '' when nothing is set. */
export function viewLine(v: PersonnelView, shown: number, total: number, search = ''): string {
  if (!viewCount(v)) return '';
  const words = <T extends string>(all: { id: T; words: string }[], on: T[]) => all.filter(x => on.includes(x.id)).map(x => x.words).join(' or ');
  const parts = words(ORCHESTRA_PARTS, v.parts);
  return `Showing ${shown} of ${total}: ${[
    words(SHOW_ONLY, v.show), v.list === 'subs' ? 'on the sub list' : v.list === 'archived' ? 'archived' : '', parts && `in ${parts}`, search && `named “${search}”`,
  ].filter(Boolean).join(', ')}`;
}

/** A concert's day in the picker: the year only when it is not this season's (July to June), so the words fit a small phone. */
export function pickerYear(date: string, today: string): boolean {
  const season = (d: string) => Number(d.slice(0, 4)) - (d.slice(5, 7) < '07' ? 1 : 0);
  return season(date) !== season(today);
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
 * `tacet` piece falls, so the book shows where they sit out (Grant,
 * 2026-12-06). The player page also passes as `tacet` the pieces its front
 * sheet calls TACET for this player (Grant, 2027-01-02). Empty when the player has no part on the concert: a book of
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
