import { byLastName, displayName, lastFirst } from '../../shared/personName.ts';
import { csvValueEscape } from '../../shared/csv.ts';
import { titleText } from '../../shared/printPopup.ts';
import { formatDate, formatTime } from '../utils.ts';
import { contractTotalCents, formatCents, isFlatFee, lineItemTotalCents, paidCents, takesPayment } from './contractMoney.ts';
import { contractFor, dayOfCalls, seatRows, usableEmail, type SeatRow, type SectionCard } from './concertRoster.ts';
import { cartageCents, type DoubleSeat } from './doubling.ts';
import { byAgreement, contractCovers, isRollMark, rollStamp, seatLabel, sectionIsInstrument, byWhen, LEAD_UP_FLOOR_DAYS } from './personnelOrder.ts';
import { form1099Table, payrollTable, rosterTable, w9, type FileTable } from './personnelCsv.ts';
import type { CalendarEvent, Contract, Payment, Personnel, PersonnelContact, ServiceAttendance } from '../types.ts';

/**
 * Lists and export (#personnel-lists): every list the Personnel screen can
 * show, sort and hand on. A list is ONE entry in LISTS: its name, its orders
 * and what it holds. The page, Share, PDF, CSV, Copy and Print all draw the
 * same `ListOut`, so a new list gets every way out by itself.
 *
 * Pure (personnelLists.selfcheck.ts): nothing here is stored, sent or logged.
 */

/** Money stays in cents until it is written, so a file gets a plain number. */
export interface Money { cents: number; est?: boolean }
export type Cell = string | Money;
export const isMoney = (c: Cell): c is Money => typeof c !== 'string';

export interface Col {
  h: string;
  /** Lines up on the right: money and counts. */
  right?: true;
  /** On a phone it sits under the name, so the money is never pushed off. */
  under?: true;
  /** In the CSV and Copy only: too much for a page. */
  file?: true;
  /** A line to write on. */
  blank?: true;
  /** What Share says before it; false leaves it out. */
  say?: string | false;
  /** The page's words for a file's own ("Countersigned" reads "Signed by both"); the file keeps its own. */
  words?: Record<string, string>;
}
export interface ListRow { cells: Cell[]; group: string }
export interface Total { label: string; cells: Cell[] }
export interface ListOut {
  title: string;
  /** Who is in it, in words. */
  who: string;
  /** The lines under the title. */
  notes: string[];
  private: boolean;
  cols: Col[];
  rows: ListRow[];
  totals: Total[];
  /** Said when there is nobody in it. */
  none: string;
  /** Printed above the headings, to fill in by hand. */
  fillIn?: string;
  /** One of the files that existed before: its columns and nothing after them. */
  plainFile?: boolean;
}

export type Order = 'name' | 'section' | 'largest' | 'contract';
export const ORDER_LABEL: Record<Order, string> = { name: 'A to Z', section: 'By section', largest: 'Largest first', contract: 'By contract' };

export interface ListData {
  /** Everyone on the concert (as it seats them), or on the roster view. */
  people: SeatRow[];
  /** The ticked ids; empty = nobody ticked. */
  chosen: ReadonlySet<string>;
  /** The ids on the screen. */
  shown: ReadonlySet<string>;
  /** The concert's extra seats (#doubling). */
  doubles: (DoubleSeat & { principal?: true })[];
  /** The section cards, in the concert's own order. */
  cards: SectionCard[];
  allPeople: Personnel[];
  contacts: Record<string, PersonnelContact>;
  contracts: Contract[];
  payments: Payment[];
  events: CalendarEvent[];
  concert: CalendarEvent | null;
  saidYes: ReadonlySet<string>;
  rollMarks: ServiceAttendance[];
  /** Owner or Admin: the 1099s. */
  office: boolean;
  /** YYYY-MM-DD. */
  today: string;
  /** The 1099s' year. */
  year: string;
  dayOfPhone?: { name: string; phone: string };
}

/** A row before it is sorted: what the orders read, beside its cells. */
interface Raw { name: string; section?: string; seat?: number; cents?: number | null; status?: string; first?: string; cells: Cell[] }
type Made = Omit<ListOut, 'title' | 'rows' | 'who' | 'notes' | 'private' | 'totals' | 'none'> & { raw: Raw[]; notes?: string[]; totals?: Total[]; who?: string; none?: string };

export interface ListDef {
  id: string;
  name: string;
  group: 'Pay' | 'Concert day' | 'People' | 'To chase' | 'Year end';
  /** The first is what it opens in. */
  orders: Order[];
  /** Pay, phones, addresses or attendance: "Keep this private". */
  private?: true;
  /** Has it anything to say here? Absent = always. */
  when?: (d: ListData) => boolean;
  /** No Share: a form to sign, or a whole file of columns. */
  noShare?: true;
  make: (d: ListData) => Made;
}

export const PRIVATE_LINE = 'Keep this private.';
const STAFF = 'Conductor and staff';
/** Not a section: the line under all of them. */
const LAST = '\uffff';
const key = (s?: string) => (s ?? '').trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sectionOf = (p: Pick<Personnel, 'section' | 'instrument'>) => p.section?.trim() || p.instrument?.trim() || STAFF;
const CONTRACT_WORD: Record<Contract['status'], string> = { Draft: 'Not sent', Sent: 'Sent', Signed: 'Signed', Countersigned: 'Signed by both', Void: 'Void' };
const CONTRACT_ORDER = ['No contract', 'Not sent', 'Sent', 'Signed', 'Signed by both', 'Void'];

/** Who a list is about: the ticked people, wherever they are; else everyone on the screen. */
export function whoIn(d: ListData): SeatRow[] {
  if (!d.chosen.size) return d.people.filter(p => d.shown.has(p.id));
  const here = d.people.filter(p => d.chosen.has(p.id));
  const ids = new Set(here.map(p => p.id));
  return [...here, ...d.allPeople.filter(p => d.chosen.has(p.id) && !ids.has(p.id))];
}
/** For a list that leaves people out: "6 of 27 players, everyone on the screen". */
const someOf = (d: ListData, rows: readonly unknown[]) => `${rows.length} of ${whoWords(d)}`;
export const whoWords = (d: ListData): string => {
  const n = whoIn(d).length;
  return d.chosen.size ? plural(n, 'selected player') : `${plural(n, 'player')}, everyone on the screen`;
};
/** Nobody ticked and nothing filtered out: the whole concert, or everyone not archived. */
const isEveryone = (d: ListData) => !d.chosen.size && (d.concert ? d.people : d.allPeople.filter(p => p.status !== 'Inactive')).every(p => d.shown.has(p.id));
/** Anyone with a section or an instrument. The conductor and staff are not on a stand. */
const players = (people: SeatRow[]) => people.filter(p => p.section || p.instrument);
const concertLine = (c: Pick<CalendarEvent, 'title' | 'date'>) => `${c.title || 'Concert'}, ${formatDate(c.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}`;
const sub = (p: Personnel) => (p.status === 'SubList' ? ' (sub)' : '');

// ── Pay ──

/** What a contract is for, when that is more than one concert; null = one concert. */
export function coversWords(c: Contract, events: ListData['events']): string | null {
  if (c.eventIds?.length) {
    const named = c.eventIds.map(id => events.find(e => e.id === id));
    const concerts = named.filter(e => !e || e.type === 'Concert');
    // Rehearsals alone, or one concert with its own rehearsals: one piece of work.
    if (concerts.length < 2) return null;
    const titles = concerts.map(e => e?.title || 'a concert no longer on the calendar');
    return `Covers ${titles.length} concerts: ${titles.join('; ')}`;
  }
  // No concert named: its dates and orchestra say. A short run with one concert in it is that concert's.
  const inside = events.filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && contractCovers({ ...c, status: 'Sent' }, e));
  const days = c.startDate && c.endDate ? (Date.parse(c.endDate) - Date.parse(c.startDate)) / 86_400_000 : Infinity;
  if (!c.season && inside.length === 1 && days <= LEAD_UP_FLOOR_DAYS) return null;
  return `Covers ${c.season ? `the season (${c.season})` : c.startDate && c.endDate
    ? `every call from ${formatDate(c.startDate, { month: 'short', day: 'numeric' })} to ${formatDate(c.endDate, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'the whole season'}`;
}

export interface PayRow {
  personId: string; name: string; section?: string; seat?: number;
  c?: Contract;
  /** Null: no contract, or no total yet. */
  promised: number | null;
  est: boolean;
  paid: number;
  /** Null until the contract takes a payment, or with no total. */
  left: number | null;
  /** More than one concert, in words. */
  covers: string | null;
  notes: string[];
  /** Holds a contract, but is not among the people on the screen: archived, or gone from the roster. */
  gone?: true;
}

/**
 * Promised pay (#promised-pay), one row per contract. On a concert: through
 * the PEOPLE, never the seat rows (a doubler would be paid twice), each one's
 * `contractFor`, and any other SIGNED contract for it (money owed is never
 * hidden behind a contract that is paid). On the whole roster: every contract
 * that is not Void, once by its id, never one concert's figures added to
 * another's.
 */
export function payRows(d: ListData): PayRow[] {
  const who = whoIn(d);
  const row = (p: { id: string; name: string; section?: string; instrument?: string; seat?: number }, c: Contract | undefined, more: string[] = []): PayRow => {
    const promised = c ? contractTotalCents(c) : null;
    const paid = c ? paidCents(d.payments.filter(x => x.contractId === c.id)) : 0;
    const over = promised != null && paid && paid > promised ? [`Paid ${formatCents(paid - promised)} more than promised`] : [];
    return {
      personId: p.id, name: p.name, section: sectionOf(p), seat: p.seat, c, promised, est: !!c && !isFlatFee(c), paid,
      left: c && promised != null && takesPayment(c) ? Math.max(0, promised - paid) : null,
      covers: c ? coversWords(c, d.events) : null, notes: [...more, ...over],
    };
  };
  const k = d.concert;
  // By id, so a contract is never counted twice; on a concert, the ones that call them to it.
  const mine = new Map<string, Map<string, Contract>>();
  const voided = new Map<string, number>();
  for (const c of d.contracts) {
    if (k && !contractCovers({ ...c, status: 'Sent' }, k)) continue;
    if (c.status === 'Void') voided.set(c.personnelId, (voided.get(c.personnelId) ?? 0) + paidCents(d.payments.filter(x => x.contractId === c.id)));
    else mine.set(c.personnelId, (mine.get(c.personnelId) ?? new Map()).set(c.id, c));
  }
  const of = (p: Parameters<typeof row>[0], more: string[] = []): PayRow[] => {
    const all = [...(mine.get(p.id)?.values() ?? [])].sort(byAgreement); // the first is `contractFor`'s answer
    const cs = k ? all.filter((c, i) => !i || takesPayment(c)) : all;
    const notes = [...more, ...(all.length > 1 ? ['Another contract on file'] : [])];
    const lost = voided.get(p.id) ? [`${formatCents(voided.get(p.id)!)} was paid on a void contract and is not counted here`] : [];
    return cs.length ? cs.map((c, i) => row(p, c, i ? notes : [...notes, ...lost])) : [row(p, undefined, [...notes, ...lost])];
  };
  const rows = who.flatMap(p => of(p));
  // Money promised to someone archived, or gone from the roster, is still promised.
  if (isEveryone(d)) {
    const listed = new Set(who.map(p => p.id));
    for (const [id, cs] of mine) if (!listed.has(id)) {
      const c = [...cs.values()][0];
      const p = d.allPeople.find(x => x.id === id) ?? { id, name: c.personnelName, section: c.section, seat: c.seat };
      rows.push(...of(p, ['Not on the roster now']).map(r => ({ ...r, gone: true as const })));
    }
  }
  return rows;
}

/** An estimate of nothing is nothing: paid in full reads $0.00. */
const money = (cents: number, est = false): Money => (est && cents ? { cents, est } : { cents });
const stage = (c: Contract) => (takesPayment(c) ? 0 : c.status === 'Sent' ? 1 : 2);
const STAGES = ['Agreed and signed', 'Sent, not signed', 'Not sent'];

/** The subtotals: agreed, sent, not sent, and the same three apart for contracts that cover more than one concert.
 *  Never one total over them. A contract with no total is counted, never $0. `cells(sum)` places the figures. */
export function payTotals(rows: PayRow[], cells: (promised: Money | '', paid: Money, left: Money | '') => Cell[], stages = [0, 1, 2]): Total[] {
  const out: Total[] = [];
  for (const wide of [false, true]) for (const s of stages) {
    const rs = rows.filter(r => r.c && r.promised != null && stage(r.c) === s && !!r.covers === wide);
    if (!rs.length) continue;
    const sum = (f: (r: PayRow) => number) => rs.reduce((n, r) => n + f(r), 0);
    const est = rs.some(r => r.est);
    out.push({
      label: `${STAGES[s]}${wide ? ', more than one concert' : ''}`,
      cells: cells(money(sum(r => r.promised!), est), money(sum(r => r.paid)), s === 0 ? money(sum(r => r.left ?? 0), est) : ''),
    });
  }
  const count = (label: string, rs: PayRow[]) => {
    if (rs.length) out.push({ label: `${label} (${plural(new Set(rs.map(r => r.personId)).size, 'person', 'people')})`, cells: cells('', money(rs.reduce((n, r) => n + r.paid, 0)), '') });
  };
  count('No total yet', rows.filter(r => r.c && r.promised == null && stages.includes(stage(r.c))));
  if (stages.length === 3) count('No contract', rows.filter(r => !r.c));
  return out;
}

const NO_TOTAL = 'No total yet';
const payWord = (r: PayRow) => (r.c ? CONTRACT_WORD[r.c.status] : 'No contract');
const payNotes = (r: PayRow) => [r.covers, ...r.notes].filter(Boolean).join('. ');
const payRaw = (r: PayRow, cells: Cell[], cents: number | null = r.promised): Raw => ({ name: r.name, section: r.section, seat: r.seat, cents, status: payWord(r), cells });
const whichContracts = (d: ListData) => [
  d.concert ? '' : 'Every contract the Hub still holds, each one counted once. Contracts are cleared some time after a concert, so this is not a full history.',
];
/** Who a pay list is about: the people it was asked for, and anyone it adds because money is still promised to them. */
const payWho = (d: ListData, rows: PayRow[], some = false) => {
  const n = (gone: boolean) => new Set(rows.filter(r => !!r.gone === gone).map(r => r.personId)).size;
  return `${some ? `${n(false)} of ` : ''}${whoWords(d)}${n(true) ? `, and ${n(true)} not on the roster now` : ''}`;
};
const estNote = (rows: PayRow[]) => (rows.some(r => r.est) ? '“est.” means the pay depends on how many calls are played.' : '');
const wideNote = (rows: PayRow[]) => (rows.some(r => r.covers) ? 'A contract for more than one concert shows its full amount and has its own subtotal. The Hub does not know how it divides between them.' : '');

function promisedPay(d: ListData): Made {
  const rows = payRows(d);
  return {
    cols: [
      { h: 'Name' }, { h: 'Section', under: true, say: false }, { h: 'Promised', right: true }, { h: 'Paid', right: true, say: 'paid' },
      { h: 'Left', right: true, say: 'left' }, { h: 'Contract', under: true }, { h: 'Notes', under: true },
    ],
    raw: rows.map(r => payRaw(r, [
      lastFirst(r.name), r.section ?? '', !r.c ? '' : r.promised == null ? NO_TOTAL : money(r.promised, r.est),
      r.c ? money(r.paid) : '', r.left == null ? '' : money(r.left, r.est), payWord(r), payNotes(r),
    ])),
    totals: payTotals(rows, (p, paid, left) => ['', '', p, paid, left, '', '']),
    notes: [...whichContracts(d), estNote(rows), wideNote(rows)],
    who: payWho(d, rows),
  };
}

/** Signed contracts with something left, or with no total to say so. */
const owedRows = (d: ListData) => payRows(d).filter(r => r.c && takesPayment(r.c) && (r.left == null || r.left > 0));

function stillToPay(d: ListData): Made {
  const rows = owedRows(d);
  return {
    cols: [
      { h: 'Name' }, { h: 'Section', under: true, say: false }, { h: 'Promised', right: true, say: 'promised' }, { h: 'Paid', right: true, say: 'paid' },
      { h: 'Still to pay', right: true, say: 'still to pay' }, { h: 'Notes', under: true },
    ],
    raw: rows.map(r => payRaw(r, [
      lastFirst(r.name), r.section ?? '', r.promised == null ? NO_TOTAL : money(r.promised, r.est), money(r.paid), r.left == null ? '' : money(r.left, r.est), payNotes(r),
    ], r.left)),
    totals: payTotals(rows, (p, paid, left) => ['', '', p, paid, left, ''], [0]),
    notes: ['Signed contracts only.', ...whichContracts(d), estNote(rows), wideNote(rows)],
    who: payWho(d, rows, true),
    none: 'Every signed contract is paid.',
  };
}

function checks(d: ListData): Made {
  const all = owedRows(d);
  const rows = all.filter(r => r.left != null);
  return {
    cols: [
      { h: 'Name' }, { h: 'Mailing address', under: true }, { h: 'Amount due', right: true }, { h: 'For', under: true, say: false },
      { h: 'Check number', blank: true, say: false }, { h: 'Date', blank: true, say: false },
    ],
    raw: rows.map(r => {
      const address = d.contacts[r.personId]?.address?.trim();
      return {
        ...payRaw(r, [displayName(r.name), address || 'No address on file', money(r.left!, r.est),
          r.covers ?? (d.concert?.title || r.c!.eventIds?.map(id => d.events.find(e => e.id === id)).find(e => e?.type === 'Concert')?.title || ''), '', ''], r.left),
        first: address ? 'Ready to write' : 'No address on file',
      };
    }),
    totals: payTotals(rows, (_p, _paid, left) => ['', '', left, '', '', ''], [0]),
    notes: [
      'Signed contracts with something left to pay.',
      all.length > rows.length ? `${plural(all.length - rows.length, 'signed contract')} left out: no total yet.` : '', estNote(rows), wideNote(rows),
    ],
    who: payWho(d, rows, true),
    none: 'No checks to write.',
  };
}

function costBySection(d: ListData): Made {
  const rows = payRows(d).filter(r => r.c && r.promised != null);
  const typed = (r: PayRow, type: string) => (r.c!.lineItems ?? []).filter(l => l.type === type).reduce((n, l) => n + (lineItemTotalCents(l) ?? 0), 0);
  const cells = (label: string, rs: PayRow[]): Cell[] => {
    const sum = (f: (r: PayRow) => number) => rs.reduce((n, r) => n + f(r), 0);
    const [total, doubling, cartage] = [sum(r => r.promised!), sum(r => typed(r, 'Doubling')), sum(r => cartageCents(r.c!.lineItems))];
    const est = rs.some(r => r.est);
    return [label, String(rs.length), money(total - doubling - cartage, est), money(doubling), money(cartage), money(total, est), money(sum(r => r.paid)),
      rs.some(r => takesPayment(r.c!)) ? money(sum(r => r.left ?? 0), est) : ''];
  };
  const one = rows.filter(r => !r.covers);
  const wide = rows.filter(r => r.covers);
  const sections = [...new Map(one.map(r => [key(r.section), r.section!])).values()];
  const none = ['', '', '', ''];
  return {
    cols: [{ h: 'Section' }, { h: 'Players', right: true, under: true, say: 'players:' }, { h: 'Playing fees', right: true, under: true, say: 'playing fees' }, { h: 'Doubling', right: true, under: true, say: 'doubling' },
      { h: 'Cartage', right: true, under: true, say: 'cartage' }, { h: 'Total', right: true, say: 'total' }, { h: 'Paid', right: true, say: 'paid' }, { h: 'Left', right: true, say: 'left' }],
    raw: [
      ...sections.map(s => {
        const rs = one.filter(r => key(r.section) === key(s));
        return { name: s, section: s, cents: rs.reduce((n, r) => n + r.promised!, 0), cells: cells(s, rs) };
      }),
      ...(wide.length ? [{ name: 'More than one concert', section: LAST, cents: -1, cells: cells('Contracts for more than one concert', wide) }] : []),
    ],
    totals: payTotals(payRows(d), (p, paid, left) => [...none, '', p, paid, left].slice(0, 8)),
    who: payWho(d, rows),
    notes: ['Every contract that is not void, signed or not. A player who doubles is counted once, in their own section. Left counts signed contracts only.', estNote(rows), wideNote(rows)],
  };
}

/** A file that existed before, as a list: its own columns, some of them in the file only. */
function fromFile(t: FileTable, cols: Record<string, Omit<Col, 'h'>>, raws: Omit<Raw, 'cells'>[], moneyCols: string[]): Made {
  return {
    cols: t.head.map(h => ({ h, ...(cols[h] ?? { file: true }) })),
    raw: t.rows.map((r, i) => ({
      ...raws[i],
      cells: r.map((c, j) => {
        const h = t.head[j];
        if (moneyCols.includes(h)) return c ? money(Math.round(Number(c) * 100)) : '';
        return c ?? '';
      }),
    })),
    plainFile: true,
    notes: ['The CSV and Copy have every column. The page and the PDF show the main ones.'],
  };
}

function payroll(d: ListData): Made {
  const k = d.concert;
  const ids = new Set(whoIn(d).map(p => p.id));
  const mine = k ? new Set(d.people.map(p => contractFor(d.contracts, k, p.id)?.id)) : null;
  const contracts = d.contracts
    .filter(c => !k || c.eventIds?.includes(k.id) || mine!.has(c.id))
    .filter(c => isEveryone(d) || ids.has(c.personnelId))
    .filter(c => c.status !== 'Void' || d.payments.some(p => p.contractId === c.id)); // payrollTable's own test, so rows and contracts line up
  const seat = new Map(d.people.map(p => [p.id, p]));
  return fromFile(payrollTable(contracts, d.payments, d.contacts, d.events),
    { Name: {}, Section: { under: true }, Concert: { under: true }, 'Contract status': { under: true, words: CONTRACT_WORD }, 'Estimated total': { right: true }, Paid: { right: true }, Balance: { right: true } },
    contracts.map(c => ({ name: c.personnelName, section: c.section?.trim() || (seat.get(c.personnelId) ? sectionOf(seat.get(c.personnelId)!) : STAFF), seat: c.seat, cents: contractTotalCents(c), status: CONTRACT_WORD[c.status] })),
    ['Estimated total', 'Paid', 'Balance']);
}

// ── Concert day ──

function signIn(d: ListData): Made {
  return {
    cols: [{ h: 'Name' }, { h: 'Chair', under: true }, { h: 'Signature', blank: true }],
    raw: players(whoIn(d)).map(p => ({ name: p.name, section: sectionOf(p), seat: p.seat, cells: [lastFirst(p.name) + sub(p), seatLabel(p), ''] })),
    fillIn: 'Rehearsal or concert: ______________________    Date: ______________',
  };
}

/** Principal: this concert's mark where the section has one, else the roster's section leader. */
function principals(people: SeatRow[]): (p: SeatRow) => boolean {
  const marked = new Set(people.filter(p => p.principal).map(p => key(p.section)));
  return p => Boolean(p.principal || (p.sectionLeader && p.extraSeat == null && !marked.has(key(p.section))));
}
/** Every chair they sit in: a player who doubles is in each section. */
const seats = (d: ListData) => seatRows(whoIn(d), d.doubles);
/** Asked of everyone on the concert, so ticking three players makes nobody a principal who is not. */
const isPrincipal = (d: ListData) => principals(seatRows(d.people, d.doubles));

function seating(d: ListData): Made {
  const lead = isPrincipal(d);
  return {
    cols: [{ h: 'Name' }, { h: 'Section', under: true, say: false }, { h: 'Chair', under: true }, { h: 'Notes', under: true }],
    raw: players(seats(d)).map(p => ({
      name: p.name, section: sectionOf(p), seat: p.seat,
      cells: [lastFirst(p.name), sectionOf(p), seatLabel(p), [
        lead(p) ? 'Principal' : '', p.doubles?.length ? `Also plays ${p.doubles.join(', ')}` : '',
        p.instrument && p.section && p.extraSeat == null && !sectionIsInstrument(p) && !key(p.section).startsWith(key(p.instrument)) ? p.instrument : '',
      ].filter(Boolean).join('. ')],
    })),
  };
}

function dayOf(d: ListData): Made {
  const k = d.concert!;
  const people = players(whoIn(d));
  const calls = dayOfCalls(people.map(p => p.id), d.contracts, d.events, k.date);
  return {
    cols: [{ h: 'Name' }, { h: 'Chair', under: true }, { h: 'Phone' }, { h: 'Calls that day' }],
    raw: people.map(p => ({
      name: p.name, section: sectionOf(p), seat: p.seat,
      cells: [lastFirst(p.name) + sub(p), seatLabel(p), d.contacts[p.id]?.phone || 'No phone on file',
        (calls.get(p.id) ?? []).map(c => `${c.title}, ${c.time ? formatTime(c.time) : 'time to be set'}`).join('; ') || 'No call that day'],
    })),
    notes: [
      [[k.location, k.venueAddress].filter(Boolean).join(', '), k.callTime && `Call ${formatTime(k.callTime)}`, k.startTime && `Starts ${formatTime(k.startTime)}`, k.dress && `Dress: ${k.dress}`].filter(Boolean).join(' · '),
      d.dayOfPhone ? `On the day, call ${d.dayOfPhone.name}: ${d.dayOfPhone.phone}` : '',
    ],
  };
}

/** The concert and the rehearsals that lead up to it, the roll's own window. */
function concertServices(d: ListData): CalendarEvent[] {
  const k = d.concert!;
  const only = { eventIds: [k.id], ensembleIds: k.ensembleIds, status: 'Sent' } as Contract;
  return d.events.filter(e => e.status !== 'Cancelled' && contractCovers(only, e, d.events)).sort(byWhen);
}

function attendance(d: ListData): Made {
  const services = concertServices(d);
  const day = (e: CalendarEvent) => formatDate(e.date, { month: 'short', day: 'numeric' });
  // Two calls on one day are told apart by their kind.
  const head = (e: CalendarEvent) => (services.filter(x => x.date === e.date).length > 1 ? `${day(e)}, ${e.startTime ? formatTime(e.startTime) : e.type}` : day(e));
  const mark = new Map(d.rollMarks.map(r => [`${r.eventId}|${r.personnelId}`, r.status]));
  const live = d.contracts.filter(c => c.status !== 'Void');
  const done = services.filter(e => rollStamp(e)).map(head);
  const open = services.filter(e => !rollStamp(e)).map(head);
  return {
    cols: [{ h: 'Name' }, { h: 'Section', under: true, say: false }, ...services.map(e => ({ h: head(e), say: `${head(e)}:` })), { h: 'In all' , under: true, say: false }],
    raw: players(whoIn(d)).map(p => {
      const mine = live.filter(c => c.personnelId === p.id);
      const cells = services.map(e => {
        const m = mark.get(`${e.id}|${p.id}`);
        return isRollMark(m) ? m! : mine.some(c => contractCovers(c, e, d.events)) ? '' : 'Not called';
      });
      const count = ['Absent', 'Late', 'Excused'].map(s => [cells.filter(c => c === s).length, s.toLowerCase()] as const).filter(([n]) => n).map(([n, s]) => `${n} ${s}`).join(', ');
      return { name: p.name, section: sectionOf(p), seat: p.seat, cells: [lastFirst(p.name), sectionOf(p), ...cells, count] };
    }),
    notes: [
      'A blank means no mark was made: they were there, or that roll is not finished.',
      `${done.length ? `Roll finished: ${done.join('; ')}.` : 'No roll is finished yet.'}${open.length && done.length ? ` Not finished: ${open.join('; ')}.` : ''}`,
    ],
  };
}

// ── People ──

const contact = (d: ListData): Made => ({
  cols: [{ h: 'Name' }, { h: 'Goes by', under: true, say: false }, { h: 'How to say it', under: true, say: false }, { h: 'Section', under: true, say: false }, { h: 'Phone' }, { h: 'Email', under: true }],
  raw: whoIn(d).map(p => {
    const c = d.contacts[p.id];
    return { name: p.name, section: sectionOf(p), seat: p.seat, cells: [lastFirst(p.name), p.preferredName ?? '', p.pronunciation ?? '', sectionOf(p), c?.phone ?? '', c?.email ?? ''] };
  }),
});

function program(d: ListData): Made {
  const lead = isPrincipal(d);
  return {
    cols: [{ h: 'Name' }, { h: 'Section', under: true, say: false }, { h: 'Role', under: true }],
    raw: seats(d).map(p => {
      const c = p.section || p.instrument ? undefined : contractFor(d.contracts, d.concert!, p.id);
      return {
        name: p.name, section: sectionOf(p), seat: p.seat,
        cells: [displayName(p.name), sectionOf(p), p.concertmaster && p.extraSeat == null ? 'Concertmaster' : lead(p) ? 'Principal' : c?.position ?? ''],
      };
    }),
    notes: ['A player with chairs in two sections is in both.'],
  };
}

function subs(d: ListData): Made {
  const people = (d.chosen.size ? whoIn(d) : d.allPeople).filter(p => p.status === 'SubList');
  const here = new Set(d.people.map(p => p.id));
  return {
    cols: [{ h: 'Name' }, { h: 'Section', under: true, say: false }, { h: 'Also plays', under: true, say: 'also plays' }, { h: 'Phone' }, { h: 'Email', under: true }, ...(d.concert ? [{ h: 'On this concert', say: 'on this concert:' }] : [])],
    raw: people.map(p => ({
      name: p.name, section: sectionOf(p), seat: p.seat,
      cells: [lastFirst(p.name), sectionOf(p), (p.doubles ?? []).join(', '), d.contacts[p.id]?.phone ?? '', d.contacts[p.id]?.email ?? '', ...(d.concert ? [here.has(p.id) ? 'Yes' : 'No'] : [])],
    })),
    ...(d.chosen.size ? {} : { who: `${plural(people.length, 'player')}, the whole sub list` }),
    notes: ['The Hub does not know who is free. Ask before you count on anyone.'],
    none: d.chosen.size ? 'Nobody selected is on the sub list.' : 'Nobody is on the sub list.',
  };
}

function roster(d: ListData): Made {
  const people = whoIn(d);
  return fromFile(rosterTable(people, d.contacts),
    { Name: {}, Section: { under: true }, Seat: { under: true }, Status: { under: true }, Phone: {}, Email: { under: true } },
    people.map(p => ({ name: p.name, section: sectionOf(p), seat: p.seat })), []);
}

// ── To chase ──

function waiting(d: ListData): Made {
  const k = d.concert!;
  const rows = whoIn(d).map(p => ({ p, c: contractFor(d.contracts, k, p.id), email: d.contacts[p.id]?.email, yes: d.saidYes.has(p.id) }))
    .filter(r => !r.c || !takesPayment(r.c) || !r.yes || !usableEmail(r.email));
  return {
    cols: [{ h: 'Name' }, { h: 'Section', under: true, say: false }, { h: 'Phone' }, { h: 'Email', under: true }, { h: 'Contract', say: 'contract:' }, { h: 'Said yes', say: 'said yes:' }],
    raw: rows.map(({ p, c, email, yes }) => {
      const word = c ? CONTRACT_WORD[c.status] : 'No contract';
      return { name: p.name, section: sectionOf(p), seat: p.seat, status: word, cells: [lastFirst(p.name), sectionOf(p), d.contacts[p.id]?.phone ?? '', usableEmail(email) ? email! : 'No email we can use', word, yes ? 'Yes' : 'Not yet'] };
    }),
    who: someOf(d, rows),
    notes: ['Not signed, has not said yes, or has no email we can use.'],
    none: 'Nothing to chase: everyone has signed, said yes and has an email.',
  };
}

function openChairs(d: ListData): Made {
  const named = d.cards.filter(c => c.name);
  const rows = named.map(c => ({ c, open: c.needed == null ? null : Math.max(0, c.needed - c.people.length) })).filter(r => r.open !== 0);
  const total = rows.reduce((n, r) => n + (r.open ?? 0), 0);
  return {
    cols: [{ h: 'Section' }, { h: 'Needed', right: true, say: 'needed' }, { h: 'Seated', right: true, say: 'seated' }, { h: 'Still open', right: true, say: 'still open' }],
    raw: rows.map(({ c, open }) => ({
      name: c.name, section: c.name, cents: open, first: open == null ? 'Chairs needed not set' : 'Open chairs',
      cells: [c.name, c.needed == null ? 'Not set' : String(c.needed), String(c.people.length), open == null ? '' : String(open)],
    })),
    totals: total ? [{ label: 'Still open in all', cells: ['', '', '', String(total)] }] : [],
    who: `The whole concert, ${plural(named.length, 'section')}`,
    none: 'Every section is full.',
  };
}

function noW9(d: ListData): Made {
  const year = d.today.slice(0, 4);
  const people = whoIn(d).filter(p => d.contacts[p.id]?.w9Status !== 'on-file');
  return {
    cols: [{ h: 'Name' }, { h: 'Email', under: true }, { h: 'Phone' }, { h: 'W-9' }, { h: 'Address', under: true, say: false },
      ...(d.office ? [{ h: `Paid in ${year}`, right: true as const, say: `paid in ${year}` }] : [])], // the 1099s' own figure: Owner and Admin only
    raw: people.map(p => {
      const c = d.contacts[p.id];
      const paid = paidCents(d.payments.filter(x => x.personnelId === p.id && x.paidOn?.startsWith(`${year}-`)));
      return { name: p.name, section: sectionOf(p), seat: p.seat, cells: [lastFirst(p.name), c?.email ?? '', c?.phone ?? '', w9(c), c?.address ?? '', ...(d.office ? [money(paid)] : [])] };
    }),
    who: someOf(d, people),
    notes: ['The Hub keeps only whether a W-9 is on file, never a tax number.'],
    none: 'Everyone here has a W-9 on file.',
  };
}

// ── Year end ──

function form1099(d: ListData): Made {
  const pays = d.chosen.size ? d.payments.filter(p => d.chosen.has(p.personnelId)) : d.payments;
  const t = form1099Table(d.year, pays, d.contacts, d.allPeople, d.contracts);
  const total = `Total paid in ${d.year}`;
  const sum = paidCents(pays.filter(p => p.paidOn?.startsWith(`${d.year}-`)));
  return {
    ...fromFile(t, { Name: {}, 'Mailing address': { under: true }, 'W-9': { under: true }, [total]: { right: true }, 'Payments (date and amount)': { under: true } },
      t.rows.map(r => ({ name: r[0] ?? '', cents: Math.round(Number(r[3]) * 100) })), [total]),
    totals: t.rows.length ? [{ label: `Paid to everyone here in ${d.year}`, cells: ['', '', '', money(sum), ''] }] : [],
    who: `${plural(t.rows.length, d.chosen.size ? 'selected player' : 'player')} paid in ${d.year}`,
    notes: ['By the day each payment was made, whatever concert it was for. The Hub has no tax numbers: add those from the W-9s.'],
    none: `No payments in ${d.year}.`,
  };
}

const onConcert = (d: ListData) => !!d.concert;
const PAY_ORDERS: Order[] = ['name', 'section', 'largest', 'contract'];
const BY_SECTION: Order[] = ['section', 'name'];
const BY_NAME: Order[] = ['name', 'section'];

/** Every list, in the picker's order. A new one is one more line here. */
export const LISTS: ListDef[] = [
  { id: 'promised', name: 'Promised pay', group: 'Pay', orders: PAY_ORDERS, private: true, make: promisedPay },
  { id: 'owed', name: 'Still to pay', group: 'Pay', orders: PAY_ORDERS, private: true, make: stillToPay },
  { id: 'checks', name: 'Checks to write', group: 'Pay', orders: ['name', 'largest'], private: true, make: checks },
  { id: 'cost', name: 'Cost by section', group: 'Pay', orders: ['section', 'largest'], private: true, when: onConcert, make: costBySection },
  { id: 'payroll', name: 'Payroll for the bookkeeper', group: 'Pay', orders: PAY_ORDERS, private: true, noShare: true, make: payroll },
  { id: 'signin', name: 'Sign-in sheet', group: 'Concert day', orders: BY_SECTION, noShare: true, make: signIn },
  { id: 'seating', name: 'Seating list', group: 'Concert day', orders: BY_SECTION, make: seating },
  { id: 'dayof', name: 'Day-of call list', group: 'Concert day', orders: BY_SECTION, private: true, when: onConcert, make: dayOf },
  { id: 'attendance', name: 'Attendance', group: 'Concert day', orders: BY_SECTION, private: true, when: onConcert, make: attendance },
  { id: 'contacts', name: 'Contact list', group: 'People', orders: BY_NAME, private: true, make: contact },
  { id: 'program', name: 'Names for the program', group: 'People', orders: BY_SECTION, when: onConcert, make: program },
  { id: 'subs', name: 'Sub list', group: 'People', orders: BY_SECTION, private: true, make: subs },
  { id: 'roster', name: 'Roster', group: 'People', orders: BY_NAME, private: true, noShare: true, make: roster },
  { id: 'waiting', name: 'Still waiting on', group: 'To chase', orders: ['contract', 'name', 'section'], private: true, when: onConcert, make: waiting },
  { id: 'open', name: 'Open chairs', group: 'To chase', orders: ['section', 'largest'], when: onConcert, make: openChairs },
  { id: 'w9', name: 'No W-9 on file', group: 'To chase', orders: BY_NAME, private: true, make: noW9 },
  { id: '1099', name: '1099s', group: 'Year end', orders: ['name', 'largest'], private: true, noShare: true, when: d => d.office, make: form1099 },
];
export const listsFor = (d: ListData) => LISTS.filter(l => !l.when || l.when(d));

/** Sort, and name each row's group. A list's own two-way split (`first`) always comes before the order picked. */
function arrange(raw: Raw[], order: Order, cards: SectionCard[]): ListRow[] {
  const place = new Map(cards.map((c, i) => [key(c.name || STAFF), i]));
  const at = (s?: string) => (s === LAST ? 2e6 : key(s) === key(STAFF) ? 1e6 : place.get(key(s)) ?? 1e5);
  const byName = (a: Raw, b: Raw) => byLastName(a.name, b.name);
  const by: Record<Order, (a: Raw, b: Raw) => number> = {
    name: byName,
    section: (a, b) => at(a.section) - at(b.section) || (a.section ?? '').localeCompare(b.section ?? '') || (a.seat ?? 1e9) - (b.seat ?? 1e9) || byName(a, b),
    largest: (a, b) => (b.cents ?? -1) - (a.cents ?? -1) || byName(a, b),
    contract: (a, b) => CONTRACT_ORDER.indexOf(a.status ?? '') - CONTRACT_ORDER.indexOf(b.status ?? '') || byName(a, b),
  };
  const firsts = ['No address on file', 'Ready to write', 'Open chairs', 'Chairs needed not set'];
  return [...raw].sort((a, b) => firsts.indexOf(a.first ?? '') - firsts.indexOf(b.first ?? '') || by[order](a, b))
    .map(r => ({ cells: r.cells, group: r.first ?? (order === 'section' ? r.section ?? '' : order === 'contract' ? r.status ?? '' : '') }));
}

export function buildList(def: ListDef, d: ListData, order: Order): ListOut {
  const { raw, notes = [], totals = [], who = whoWords(d), none = 'Nobody here.', ...rest } = def.make(d);
  const rows = arrange(raw, order, d.cards);
  // One line a section already: its name is the row, not a heading over it.
  if (def.id === 'cost') for (const r of rows) r.group = '';
  return {
    ...rest, rows, totals, who, none, private: !!def.private,
    title: def.id === '1099' ? `1099s for ${d.year}` : def.name,
    notes: [d.concert && def.id !== '1099' ? concertLine(d.concert) : def.id === '1099' ? '' : 'The whole roster', ...notes].filter(Boolean),
  };
}

// ── Ways out ──

/** The columns a page shows: a group's own name is its heading, not a column again. */
export function pageCols(l: ListOut): { col: Col; i: number }[] {
  const grouped = l.rows.length > 0 && l.rows.every(r => r.group);
  return l.cols.map((col, i) => ({ col, i })).filter(({ col, i }) => !col.file
    && !(grouped && i > 0 && l.rows.every(r => cellText(r.cells[i], col) === r.group))
    && !(col.h === 'Notes' && l.rows.every(r => !r.cells[i])));
}
/** "est." goes first, so the amounts line up on the right. */
export const cellText = (c: Cell, col?: Col): string => (isMoney(c) ? `${c.est ? 'est. ' : ''}${formatCents(c.cents)}` : col?.words?.[c] ?? c);

/** The whole table for a spreadsheet: every column, money a bare amount, "est." in a column of its own. */
function grid(l: ListOut, amount: (cents: number) => string): Record<'people' | 'totals', string[][]> {
  const est = l.rows.some(r => r.cells.some(c => isMoney(c) && c.est));
  const row = (cells: Cell[]) => cells.map(c => (isMoney(c) ? amount(c.cents) : c));
  const line = (cells: Cell[]) => [...row(cells), ...(est ? [cells.some(c => isMoney(c) && c.est) ? 'Yes' : ''] : [])];
  return {
    people: [[...l.cols.map(c => c.h), ...(est ? ['Estimate'] : [])], ...l.rows.map(r => line(r.cells))],
    totals: l.totals.map(t => line([t.label, ...t.cells.slice(1)])),
  };
}

/** The people first, so the file sorts and sums as it is; then, under a gap, the subtotals and what the list is. */
export function listCsv(l: ListOut): string {
  const plain = (cents: number) => (cents / 100).toFixed(2); // no $ or commas, so a spreadsheet reads a number
  const { people: lines, totals } = grid(l, plain);
  if (!l.plainFile) lines.push([], ...totals, [`${l.title}: ${l.who}`], ...l.notes.map(n => [n]), ...(l.private ? [[PRIVATE_LINE]] : []));
  return lines.map(r => r.map(csvValueEscape).join(',')).join('\r\n');
}

/** csvValueEscape's guard against a formula, without the quotes a CSV needs. */
const guarded = (s: string) => {
  if (/^-\$[\d,]+\.\d\d$/.test(s)) return s; // an amount taken back, not a formula
  const e = csvValueEscape(s.replace(/[\t\r\n]+/g, ' '));
  return e.startsWith('"') ? e.slice(1, -1).replace(/""/g, '"') : e;
};

/** Copy: tab-separated words, and the same as a real table for Mail and Sheets. */
export function listCopy(l: ListOut): { text: string; html: string } {
  const top = [`${l.title}: ${l.who}`, ...l.notes, ...(l.private ? [PRIVATE_LINE] : [])];
  const { people, totals } = grid(l, formatCents);
  const rows = [...people, ...totals].map(r => r.map(guarded));
  const side = (i: number) => (l.cols[i]?.right ? 'text-align:right;' : '');
  const td = (tag: string, r: string[]) => `<tr>${r.map((c, i) => `<${tag} style="border:1px solid #999;padding:3px 7px;${side(i) || 'text-align:left;'}">${titleText(c)}</${tag}>`).join('')}</tr>`;
  return {
    text: [...top.map(guarded), '', ...rows.map(r => r.join('\t'))].join('\n'),
    html: `${top.map(t => `<p>${titleText(t)}</p>`).join('')}<table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">${rows.map((r, n) => td(n ? 'td' : 'th', r)).join('')}</table>`,
  };
}

/** Share: one short line a person, for a text message or an email. Nothing owed or paid is not said. */
export function listWords(l: ListOut): string {
  const cols = pageCols(l);
  const say = (cells: Cell[]) => cols.slice(1).flatMap(({ col, i }) => {
    const c = cells[i];
    if (col.say === false || col.blank || !c || (isMoney(c) && c.cents === 0 && i !== cols.find(x => x.col.right)?.i)) return [];
    return [`${col.say ? `${col.say} ` : ''}${cellText(c, col)}`];
  }).join(', ');
  const line = (label: string, cells: Cell[]) => { const rest = say(cells); return rest ? `${label}: ${rest}` : label; };
  const out = [l.title, ...l.notes, l.who, ...(l.private ? [PRIVATE_LINE] : [])];
  let group = '';
  out.push('');
  for (const r of l.rows) {
    if (r.group !== group) { group = r.group; out.push(...(out[out.length - 1] ? [''] : []), group); }
    out.push(line(cellText(r.cells[0]), r.cells));
  }
  if (!l.rows.length) out.push(l.none);
  if (l.totals.length) out.push('', ...l.totals.map(t => line(t.label, t.cells)));
  return out.join('\n');
}

/** The print window's page: the headings print again at the top of every sheet. */
export function listPrint(l: ListOut, org: string): string {
  const cols = pageCols(l);
  const e = titleText;
  const n = cols.length;
  const cls = (c: Col) => (c.right ? ' class="pl-r"' : c.blank ? ' class="pers-print-sign"' : '');
  let group = '';
  const rows = l.rows.map(r => {
    const head = r.group && r.group !== group ? `<tr><th colspan="${n}" class="pers-print-caption">${e(r.group)}</th></tr>` : '';
    group = r.group;
    return `${head}<tr>${cols.map(({ col, i }) => `<td${cls(col)}>${e(cellText(r.cells[i], col))}</td>`).join('')}</tr>`;
  }).join('');
  return `<section class="signup-sheet pers-print pl-print"><header class="signup-sheet-head"><div class="signup-sheet-org">${e(org)}</div><h1>${e(l.title)}</h1>${
    [l.who, ...l.notes, ...(l.private ? [PRIVATE_LINE] : [])].map(x => `<p>${e(x)}</p>`).join('')}</header><table class="pers-print-table"><thead>${
    l.fillIn ? `<tr><th colspan="${n}" class="pers-print-line">${e(l.fillIn)}</th></tr>` : ''}<tr>${cols.map(({ col }) => `<th${col.right ? ' class="pl-r"' : ''}>${e(col.h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>${
    l.totals.length ? `<tbody class="pl-totals">${l.totals.map(t => `<tr>${cols.map(({ col, i }, j) => `<td${cls(col)}>${e(j ? cellText(t.cells[i]) : t.label)}</td>`).join('')}</tr>`).join('')}</tbody>` : ''}</table></section>`;
}

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** "promised-pay-new-years-concert-private-2026-12-31.pdf" */
export const listFileName = (l: ListOut, d: Pick<ListData, 'concert' | 'today'>, ext: string) =>
  [slug(l.title), l.title.startsWith('1099') || !d.concert ? '' : slug(d.concert.title || 'concert'), l.private ? 'private' : '', d.today].filter(Boolean).join('-') + `.${ext}`;
