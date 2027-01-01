/**
 * Hub ⇄ personnel sheet: what to change on each side (#aiso-personnel steps 3
 * and 4, docs/aiso-personnel-screen.md). Pure: a grid of cell values, the
 * Hub's view of one concert, and what both sides agreed on last time in; the
 * edits for the sheet, the changes for the Hub, and the new agreement out.
 * sheetPush.ts reads both sides, calls this, and writes both;
 * sheetPlan.selfcheck.ts pins it.
 *
 * The sheet, as the personnel manager keeps it: a header row (Part/Seat, Name,
 * Email, Phone, Confirmed, Payment, Extra, Paid, …), then one block per
 * section: a header row with the section in column A and "seated/needed" in
 * the Part/Seat column, then one row per player. (Or a flat table with a
 * Section column.) A hidden "Hub ID" column ties a row to its player, so
 * sorting or moving rows inside a section is safe.
 *
 * A third layout, AISO's own (#aiso-merged-layout): the section is a column
 * ("Instrument") MERGED down each section's rows, and a row's status is its
 * COLOR, read against the tab's own legend (cells saying Confirmed, Pending
 * and Declined, in those colors). Then:
 *   • Every row of a merge is in that section (the API gives the value on
 *     its first row only, so the merges come in through `layout`).
 *   • Green/lavender is said yes or not. Declined takes the player off the
 *     concert and the row STAYS, colored, as the record; so does a row the
 *     Hub took off (it is painted Declined, never deleted). Painting a
 *     declined row back joins them again.
 *   • A declined name anywhere below the roster (the "said no" list) takes
 *     that player off too.
 *   • Row edits shift only the roster's own columns, so a table beside it
 *     (chairs needed, a legend) never moves. A new row copies the formats
 *     of the row above and the merge grows over it.
 *
 * ONE DOCUMENT, TWO VIEWS. Every pass is a three-way comparison per cell:
 * the sheet's value, the Hub's value, and `base`, the value both sides held
 * after the last pass. Whichever side moved away from `base` is the edit.
 * Both moved = a clash: the later edit wins (`sheetAt` for the sheet, the
 * player's `hubAt` for the Hub; a tie goes to the Hub). Because the pass
 * compares STATE rather than replaying events, it does not matter what woke
 * it, or whether a doorbell was missed: the next pass sees every difference.
 *
 * Rules, each pinned by the self-check:
 *   • A row that carries its Hub ID is that player. Each synced cell follows
 *     whichever side changed it.
 *   • A row with no Hub ID is matched once, inside its own section, by email
 *     or name (first meeting): the sheet fills what the Hub does not hold
 *     yet, and the Hub wins where both hold something.
 *   • A row the Hub cannot match is a player typed into the sheet: someone on
 *     the roster by that name (accents aside), once and only once, joins the
 *     concert in their STANDING roster section and chair (the sheet fills one
 *     only where the roster has none; a row elsewhere is moved, or listed on a
 *     merged tab). A name two people in the Hub share is listed and left
 *     alone (SAME_NAME), never a new person. Anyone else is a new player, and
 *     listed (NEW_PLAYER). (Only when the caller can make ids.) A row with an
 *     email and no name is listed and left alone.
 *   • A row carrying the Hub ID of a roster player who is not on this concert
 *     joins them, when the row is new since the last pass or on a first link
 *     (a tab copied from last concert's). Only a row both sides had agreed on
 *     and the Hub then took off is removed from the sheet. Any other text in
 *     the Hub ID cell is cleared and the row read by its name (UNKNOWN_ID).
 *   • A row deleted in the sheet takes that player off the concert (never off
 *     the roster). More than MAX_SHEET_OFFS at once is treated as an accident:
 *     the rows come back. A row the Hub took off goes.
 *   • A row moved into another section's block changes their section. More
 *     than MAX_SHEET_MOVES at once is a sort, not a decision: they go back.
 *   • A value the Hub refuses (a tax id's shape, a fee on a signed contract,
 *     a word in Seat, a blank Payment) is put back to the Hub's value, and
 *     counted. An amount reads "1,200.00" and "1.200,00" alike (moneyText);
 *     one that could be read two ways ("1,5", "1.200") is refused.
 *   • A heading a few characters off one the Hub reads ("Paid?", "Fee ($)")
 *     is listed (nearHeading), so a renamed column does not stop silently.
 *   • Paid records a payment from two things only (Grant's call, 2026-12-11):
 *     a date in the last 12 months, up to today, or a word from PAID_YES,
 *     which means paid today. A date with no year is this year's; one that
 *     lands after today is refused, never moved to another year. Anything
 *     else is refused. So is a cleared Paid cell: the sheet never deletes a
 *     payment (undo one in the Hub). A season contract's Paid is fixed
 *     (sheetPush.ts, SEASON_PAID): one concert's tab never pays it. Nor
 *     does it pay a contract naming another concert too (MULTI_PAID; its
 *     own rehearsals do not count), nor a Draft, Sent or Void one
 *     (UNSIGNED_PAID: only a signed contract takes a payment, the Hub's own
 *     `takesPayment`).
 *   • Paid is read only from a row both sides have already agreed on. On a
 *     first link, a row matched for the first time, or a row typed or pasted
 *     in, it is put back (NEW_ROW_PAID) and a typed-in player starts unpaid:
 *     a tab copied from last concert's carries last concert's payments.
 *   • On the first link of a tab that already carries Hub IDs (copied from
 *     another concert's), the Hub reads no status from it: a yes (Confirmed,
 *     or the green color) and a Declined row are that concert's answers.
 *     They are put back (COPIED_TAB) and nobody is booked or taken off. A tab
 *     the office made by hand (no Hub IDs) is read on its first link; once a
 *     tab is linked, every row is read.
 *   • Extra, Email 1 and Category 2 are the sheet's own; never read, never
 *     written on an existing row (a moved row carries them along).
 *   • A player in two sections (#doubling, personnel/doubling.ts) has a row in
 *     each. The extra row's Hub ID is `<id>#<n>`; its Pay is the doubling fee,
 *     and its name, email, phone, status and Paid follow the first row (typed
 *     there, they are put back). A row typed with the name of someone already
 *     on this concert, in a section they do not sit in, is an extra seat, never
 *     a second person. Declining the first row takes every seat off; declining
 *     the extra row takes only that seat.
 *   • Cartage has its own column when the tab has one ("Cartage"); without one
 *     the Hub keeps it inside Pay.
 *   • An Email the sheet typed or changed waits for staff to confirm it in the
 *     Hub (#sheet-email, src/director/personnel/emailFromSheet.ts): sheetPush.ts
 *     stores it apart from the address the Hub sends to. The Hub's view of the
 *     player's email is the waiting address, so the sheet keeps what was typed
 *     and nothing loops; the row is listed (EMAIL_WAITS) until it is settled.
 *   • A Phone is read in the Hub's one format (#phone-format, phoneFormat.ts)
 *     and the cell is written back in it. Two ways of writing one number are
 *     the same number, never a clash. A number both sides hold letter for
 *     letter is left as it is, whatever its format.
 */
import { refusedCell } from '../../src/director/personnel/importPlan.ts';
import { formatPhone } from '../../src/director/personnel/phoneFormat.ts';
import { ownerOf, isExtraSeat, seatN } from '../../src/director/personnel/doubling.ts';

export type Cell = string | number | boolean;

export interface SheetPlayer {
  id: string;
  section: string;
  seat?: number;
  name: string;
  email: string;
  phone: string;
  saidYes: boolean;
  /** Dollars; undefined when the Hub has no fee for this concert. */
  fee?: number;
  /** "Nov 20" when fully paid, '' otherwise. */
  paid: string;
  /** When the Hub last changed this player (ms); a clash goes to the later side. */
  hubAt?: number;
  /** The fee cannot change from the sheet: signed, void, or not a flat fee. */
  feeLocked?: boolean;
  /** Deleting their row cannot take them off (a season contract calls them). */
  offLocked?: boolean;
  /** Cartage in dollars; undefined = none, or the tab has no Cartage column. */
  cartage?: number;
  /** Cells the sheet may not change on this row, and why. */
  fixed?: Partial<Record<Synced, string>>;
  /** `email` came from the sheet and nobody in the Hub has confirmed it yet. */
  emailWaiting?: boolean;
}

export interface SheetModel {
  /** In the concert's order; `needed` is the "/12". */
  sections: { name: string; needed?: number }[];
  players: SheetPlayer[];
  /** Everyone on the roster who is NOT on this concert, for a typed-in row,
   *  with their standing section and chair (a join never changes those). */
  roster?: { id: string; name: string; section?: string; seat?: number }[];
}

export const SYNCED = ['section', 'seat', 'name', 'email', 'phone', 'confirmed', 'fee', 'paid', 'cartage'] as const;
/** What belongs to the person, not the seat: an extra seat's row only mirrors these. */
const PERSON: readonly Synced[] = ['name', 'email', 'phone', 'confirmed', 'paid'];
export type Synced = (typeof SYNCED)[number];
/** One player as both sides last agreed, every value as text. */
export type Vals = Record<Synced, string>;
export interface SheetBase { players: Record<string, Vals>; needed: Record<string, string> }

export type HubChange =
  /** `value` is the cell's text; for paid, a YYYY-MM-DD date or ''. */
  | { kind: 'set'; id: string; field: Synced; value: string }
  | { kind: 'new'; id: string; join: boolean; vals: Vals }
  | { kind: 'off'; id: string }
  /** A section's chairs needed ('' = not set), or a section the sheet added. */
  | { kind: 'section'; name: string; needed: string };

/** A Sheets color (the API leaves out a 0 component). */
export interface RGB { red?: number; green?: number; blue?: number }
export type RowStatus = 'confirmed' | 'pending' | 'declined';
/** What a values read cannot say: merged ranges (0-based, ends exclusive, as
 *  the API gives them) and each cell's background, for the merged layout. */
export interface Layout {
  merges?: { startRowIndex?: number; endRowIndex?: number; startColumnIndex?: number; endColumnIndex?: number }[];
  backgrounds?: (RGB | undefined)[][];
}

export interface SheetEdits {
  /** Cell writes on rows that already exist, 0-based [row, col]. */
  cells: { r: number; c: number; v: Cell }[];
  /** Whole rows to remove, 0-based. */
  deletes: number[];
  /** Rows to add after row `after` (0-based), in order. */
  inserts: Insert<Cell>[];
  /** Set when the Hub ID column is new: hide and protect it. */
  newIdCol?: number;
  /** Merged layout: row edits shift only columns [0, rangeCols), never whole rows. */
  rangeCols?: number;
  /** Merged layout: rows (as read) to color, and the columns a row's color covers [from, to). */
  paints?: { r: number; color: RGB }[];
  paintCols?: [number, number];
  /** Merged layout: the section column, which `mergeSpans` merge. */
  mergeCol?: number;
  /** What the sheet changed, for the Hub to write. */
  hub: HubChange[];
  /** What both sides hold once these edits land. */
  base: SheetBase;
  /** For the status line. */
  counts: { matched: number; added: number; removed: number; unknown: number; fromSheet: number; refused: number; clashes: number; restored: number };
  /** Rows to look at, numbered as the sheet reads AFTER these edits (1-based),
   *  with why. No cell values: this goes on the status line and the Hub tab. */
  problems: { row: number; why: string }[];
}

/** Rows to add after row `after`; merged layout: each row's color, and the
 *  section-column spans [first, last] (rows as they stand right after this
 *  insert) to merge again. */
export interface Insert<T> { after: number; rows: T[][]; colors?: RGB[]; mergeSpans?: [number, number][] }

export interface SyncOpts {
  base?: SheetBase;
  /** When the sheet last changed a player's row (ms), from the doorbell. */
  sheetAt?: Record<string, number>;
  /** Makes a Hub id for a player typed into the sheet. Absent = such rows are left alone. */
  newId?: () => string;
  /** YYYY-MM-DD; a word from PAID_YES in Paid means this day. */
  today?: string;
  /** Merges and colors, for the merged layout. Absent = values only. */
  layout?: Layout;
}

/** A sheet that loses more rows than this in one pass lost them by accident. */
export const MAX_SHEET_OFFS = 5;
/** More section moves than this in one pass is a sort. */
export const MAX_SHEET_MOVES = 3;

type Field = Synced | 'extra' | 'category' | 'id';

/** Which field a column heading names, by its words (the importPlan.ts
 *  fieldFor() approach), so a new tab laid out differently still maps.
 *  Specific before general; anything else is a column the Hub never writes. */
export function fieldOf(header: string): Field | null {
  const h = header.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!h) return null;
  if (h === 'hub id') return 'id';
  if (/^(e-?mail|email address)$/.test(h)) return 'email';
  if (/^(section|instrument|instrument section|part section)$/.test(h)) return 'section';
  if (/^(part ?\/ ?seat|seat|chair|part)$/.test(h)) return 'seat';
  if (/^(name|full name|player|musician)$/.test(h)) return 'name';
  if (/^(phone|cell|mobile|phone number)$/.test(h)) return 'phone';
  if (/^(confirmed|said yes|booked)$/.test(h)) return 'confirmed';
  if (/^(paid|paid on|date paid)$/.test(h)) return 'paid';
  if (/^(payment|fee|rate|pay)$/.test(h)) return 'fee';
  if (/^(cartage|cartage fee)$/.test(h)) return 'cartage';
  if (/^(extra|extras)$/.test(h)) return 'extra';
  if (/^category( 2)?$/.test(h)) return 'category';
  return null;
}

/** A heading that is not one the Hub reads but is close to one ("Paid?",
 *  "Fee ($)", "Seats"): the words the Hub would read, or null. */
export function nearHeading(header: string, known: (h: string) => unknown): string | null {
  const h = header.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!h || known(h)) return null;
  const loose = h.replace(/[^a-z0-9 -]/g, '').replace(/\s+/g, ' ').trim();
  const hit = [loose, loose.replace(/s$/, '')].find(x => x && x !== h && known(x));
  return hit ? hit[0].toUpperCase() + hit.slice(1) : null;
}
/** A column's letter, "A" for 0, for a problem row (never a cell's value). */
export const colLetter = (i: number): string => (i >= 26 ? colLetter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

/** Does the tab's header row name this column? The Hub's view depends on it
 *  before planning: without a Cartage column, cartage stays inside Pay. */
export function hasColumn(sheet: Cell[][], f: Field): boolean {
  const h = sheet.find(r => r.some(c => fieldOf(text(c)) === 'name') && r.some(c => fieldOf(text(c)) === 'email'));
  return !!h?.some(c => fieldOf(text(c)) === f);
}

const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4' };
/** "Violin I", "Violin 1" and "Violins 1" are one section. */
export function sectionKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .map(w => ROMAN[w] ?? (/^[a-z]{3,}s$/.test(w) ? w.slice(0, -1) : w)).join(' ');
}

/** "Khoury, Rania" and "Rania Khoury" are one name. */
export function nameKey(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ').toLowerCase();
  const [a, b] = t.split(/\s*,\s*/);
  return b ? `${b} ${a}` : t;
}

/** nameKey with the accents folded away, for MATCHING a typed name to a
 *  player ("Jose" finds "José"). Never for deciding a name changed. */
export const personKey = (s: string) => nameKey(s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

const text = (v: Cell | undefined) => (v == null || v === false ? '' : v === true ? 'TRUE' : String(v)).trim();
const usable = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const iso = (d: Date) => d.toISOString().slice(0, 10);
const WORDS: RowStatus[] = ['confirmed', 'pending', 'declined'];
const dist = (a: RGB, b: RGB) => ((a.red ?? 0) - (b.red ?? 0)) ** 2 + ((a.green ?? 0) - (b.green ?? 0)) ** 2 + ((a.blue ?? 0) - (b.blue ?? 0)) ** 2;
/** The tab's own legend: a cell saying Confirmed, Pending or Declined, in its color. All three or none. */
export function legendOf(grid: Cell[][], bg: (RGB | undefined)[][]): Record<RowStatus, RGB> | null {
  const found: Partial<Record<RowStatus, RGB>> = {};
  grid.forEach((row, r) => row.forEach((c, i) => {
    const w = text(c).toLowerCase() as RowStatus;
    const color = bg[r]?.[i];
    if (WORDS.includes(w) && color && dist(color, { red: 1, green: 1, blue: 1 }) > 0.001 && !found[w]) found[w] = color;
  }));
  return WORDS.every(w => found[w]) ? found as Record<RowStatus, RGB> : null;
}
/** A cell's color as a status: the nearest legend color, if it is near. */
function statusOf(color: RGB | undefined, legend: Record<RowStatus, RGB>): RowStatus | '' {
  if (!color) return '';
  const best = WORDS.map(w => [w, dist(color, legend[w])] as const).sort((a, b) => a[1] - b[1])[0];
  return best[1] < 0.01 ? best[0] : '';
}

/** The words that mark a Paid cell paid today. Anything that is neither one of these nor a date is refused. */
export const PAID_YES = ['yes', 'y', 'paid', 'x', '✓', '✔', '☑', '✅'];
/** Why Paid is not read from a row the Hub has only just met: a copied tab or a pasted row carries another concert's payments. */
export const NEW_ROW_PAID = 'is not read from a row the Hub has only just met, such as a copied tab (to record a payment, type it again)';
/** Why a copied tab's first link reads no yes and no Declined: they are another concert's answers. */
export const COPIED_TAB = 'is not read on the first link of a tab copied from another concert\'s (set it again to keep it)';
/** Listed on a row whose Email waits for staff (emailFromSheet.ts). */
export const EMAIL_WAITS = 'Email is waiting for someone in the Hub to confirm it (Personnel, the player\'s card). Nothing is sent to it until then.';
/** Why a season player's Paid cannot change from a concert's tab (sheetPush.ts sets it). */
export const SEASON_PAID = 'is for a season contract (record its payments in the Hub)';
/** Why Paid cannot change from one concert's tab when the contract covers others too: it would pay the whole contract. */
export const MULTI_PAID = 'is for a contract on more than one concert (record its payments in the Hub)';
/** Why Paid is refused on a Draft, Sent or Void contract: only a signed one takes a payment (`takesPayment`, contractMoney.ts), the Hub's own rule. */
export const UNSIGNED_PAID = 'is not recorded until the contract is signed';
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** A Paid cell as a day in the last 12 months, up to today: a Sheets date (a
 *  day number), "2026-11-20", "11/20/2026", "Nov 20, 2026", or with no year
 *  ("11/20", "Nov 20") this year's. Anything else is null, a day after today
 *  included: a year is never guessed, and month-day order is US. */
function paidDate(v: Cell | undefined, today: string): Date | null {
  let d: Date | null = null;
  if (typeof v === 'number') { if (v > 20000 && v < 80000) d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000); } else {
    const t = text(v).toLowerCase();
    const a = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t), b = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(t), c = /^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/.exec(t);
    const mon = c ? MONTHS.findIndex(m => m.startsWith(c[1])) + 1 : 0;
    const [y, m, day] = (a ? [a[1], +a[2], +a[3]] : b ? [b[3] ?? '', +b[1], +b[2]] : c && mon ? [c[3] ?? '', mon, +c[2]] : ['', 0, 0]) as [string, number, number];
    const x = new Date(Date.UTC(!y ? Number(today.slice(0, 4)) : y.length === 2 ? 2000 + Number(y) : Number(y), m - 1, day));
    if (m && x.getUTCMonth() === m - 1 && x.getUTCDate() === day) d = x; // "2/30" is no day
  }
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return d && iso(d) <= today && iso(d) > yearAgo ? d : null;
}

/** The day a Paid cell records (YYYY-MM-DD): its date, or today for a word from PAID_YES; '' for anything else. */
function paidDay(v: Cell | undefined, today: string): string {
  const d = paidDate(v, today);
  return d ? iso(d) : PAID_YES.includes(text(v).toLowerCase().replace(/\uFE0F/g, '')) ? today : '';
}

/** A dollar amount typed as text, as a plain number ("1200.5"); '' when
 *  blank; null when it cannot be read for sure. "1,200.00" and "1.200,00" are
 *  both 1200. "1,5" (one and a half, or fifteen) and "1.200" (1.2, or 1200)
 *  could be either, so they are refused rather than guessed. */
export function moneyText(v: string): string | null {
  const t = v.replace(/[$\s]/g, '');
  if (!t) return '';
  const m = /^(\d+|\d{1,3}(?:([.,])\d{3})+)(?:([.,])(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const [, whole, group, point, cents] = m;
  if (group && point === group) return null; // "1,200,50"
  if (point === ',' && !group) return null; // "1,5": a decimal comma, or a slip
  if (group === '.' && !point && whole.split('.').length === 2) return null; // "1.200"
  return String(Number(`${whole.replace(/[.,]/g, '')}${cents ? `.${cents}` : ''}`));
}

/** One cell as comparable text. */
function norm(f: Synced, v: Cell | undefined, today: string): string {
  if (f === 'confirmed') return v === true || /^(y|x|✓|✔|true)/i.test(text(v)) ? 'Y' : '';
  if (f === 'paid') { const d = paidDate(v, today); return d ? DAY.format(d) : text(v); }
  if ((f === 'fee' || f === 'cartage') && typeof v === 'string') return moneyText(v) ?? v.trim();
  return f === 'phone' ? formatPhone(text(v)) : text(v);
}

const same = (f: Synced, a: string, b: string | undefined) =>
  f === 'name' ? nameKey(a) === nameKey(b ?? '')
    : f === 'section' ? sectionKey(a) === sectionKey(b ?? '')
      : f === 'email' ? a.toLowerCase() === (b ?? '').toLowerCase()
        : f === 'phone' ? formatPhone(a) === formatPhone(b ?? '')
        : a === (b ?? '');

/** A row's Hub ID is text the Hub never agreed on. */
export const UNKNOWN_ID = 'This row\'s Hub ID is not one the Hub knows, so the Hub cleared it and read the row by its name and section.';
/** A typed name that two people in the Hub have. */
export const SAME_NAME = 'Two players in the Hub have this name, so the Hub left this row alone. Add the right one to this concert in the Hub.';
/** A typed name nobody in the Hub has. */
export const NEW_PLAYER = 'New player: the Hub added them to the roster, with a Draft contract for this concert.';
/** A typed row with no usable Payment: never a Draft at $0. */
export const NO_FEE = 'Payment is blank, so the Hub has not added this player yet. Type the fee (0 for no fee), and the Hub adds them with a Draft contract.';
export const NO_FEE_COLUMN = 'This tab has no Payment column, so the Hub does not add a player typed here. Add them in the Hub.';
/** A second seat whose person is not added yet. */
export const HELD_OWNER = 'This player\'s other row is not added yet, so the Hub left this one alone too.';
/** A join that would move a row while the tab looks sorted across sections. */
export const SORTED_WHY = 'Many rows here sit in another section\'s block at once, so the Hub moved none of them and left this row alone. Move it to that section, or add the player in the Hub.';

/** Why an extra seat's row cannot change a person's details. */
export const FIRST_ROW = "belongs on this player's first row, in their own section";

/** An extra seat's row: the person's details and cartage are the first row's. */
const lockOf = (p: SheetPlayer): Pick<SheetPlayer, 'feeLocked' | 'fixed'> => (isExtraSeat(p.id)
  ? { feeLocked: p.feeLocked, fixed: { ...Object.fromEntries([...PERSON, 'cartage'].map(f => [f, FIRST_ROW])), ...p.fixed } }
  : p);

const LABEL: Record<Synced, string> = { section: 'Section', seat: 'Seat', name: 'Name', email: 'Email', phone: 'Phone', confirmed: 'Confirmed', fee: 'Payment', paid: 'Paid', cartage: 'Cartage' };

/** Why the sheet may not put this value into the Hub; '' when it may. `day`: the row's paidDay(). */
function refusal(f: Synced, v: string, lock: Pick<SheetPlayer, 'feeLocked' | 'fixed'>, fee: string, day = ''): string {
  if (lock.fixed?.[f]) return lock.fixed[f]!;
  if (refusedCell(v)) return 'looks like a tax ID, which the Hub never keeps';
  if ((f === 'name' || f === 'section') && v === '') return 'cannot be blank';
  if (f === 'seat' && !(v === '' || (/^\d+$/.test(v) && Number(v) >= 1))) return 'takes a chair number';
  if (f === 'fee' && v === '') return 'cannot be blank (for no fee, type 0)';
  if ((f === 'fee' || f === 'cartage') && lock.feeLocked) return 'is fixed by a signed, void, season or several-concert contract (change it in the Hub)';
  if ((f === 'fee' || f === 'cartage') && !(v === '' || /^\d+(\.\d{1,2})?$/.test(v))) return 'takes an amount in dollars, such as 1200 or 1200.50';
  if (f === 'paid' && v === '') return 'cannot be cleared from the sheet (undo a payment in the Hub)';
  if (f === 'paid' && !day) return 'takes a date in the last 12 months, or "yes" for today';
  if (f === 'paid' && !(Number(fee) > 0)) return 'needs a Payment amount first';
  return '';
}

/** How a value is written into a cell. Display names are "First Last". */
function display(f: Synced, v: string): Cell {
  if ((f === 'seat' || f === 'fee' || f === 'cartage') && v !== '' && Number.isFinite(Number(v))) return Number(v);
  if (f === 'name' && v.includes(',')) return v.split(/\s*,\s*/).reverse().join(' ');
  return v;
}

/** The Hub's player as text. */
const hubVals = (p: SheetPlayer, today: string): Vals => ({
  section: p.section, seat: p.seat == null ? '' : String(p.seat), name: p.name, email: p.email, phone: p.phone,
  confirmed: p.saidYes ? 'Y' : '', fee: p.fee == null ? '' : String(p.fee), paid: norm('paid', p.paid, today),
  cartage: p.cartage == null ? '' : String(p.cartage),
});

export function planSheetSync(sheet: Cell[][], model: SheetModel, opts: SyncOpts = {}): SheetEdits {
  const { base, sheetAt = {} } = opts;
  const today = opts.today ?? iso(new Date());
  const out: SheetEdits = {
    cells: [], deletes: [], inserts: [], hub: [], base: { players: {}, needed: {} },
    counts: { matched: 0, added: 0, removed: 0, unknown: 0, fromSheet: 0, refused: 0, clashes: 0, restored: 0 },
    problems: [],
  };
  const problems: { r: number; why: string }[] = [];
  const h = sheet.findIndex(r => r.some(c => fieldOf(text(c)) === 'name') && r.some(c => fieldOf(text(c)) === 'email'));
  if (h < 0) throw new Error('No header row with Name and Email.');
  const col: Partial<Record<Field, number>> = {};
  sheet[h].forEach((c, i) => { const f = fieldOf(text(c)); if (f && col[f] == null) col[f] = i; });
  // A heading a few characters off one the Hub reads ("Paid?") would stop that column without a word.
  sheet[h].forEach((c, i) => {
    const near = nearHeading(text(c), fieldOf), f = near ? fieldOf(near) : null;
    if (f && col[f] == null) problems.push({ r: h, why: `Column ${colLetter(i)}'s heading is not one the Hub reads, so the Hub leaves that column alone. To sync it, rename the heading ${near}.` });
  });
  if (col.id == null) {
    // Past the run of headings (a table further right is not one of them), and
    // never over something: the first column there that is empty all the way down.
    col.id = sheet[h].findIndex(c => text(c));
    while (text(sheet[h][col.id])) col.id++;
    while (sheet.some(r => text(r[col.id!]))) col.id++;
    out.newIdCol = col.id;
    out.cells.push({ r: h, c: col.id, v: 'Hub ID' });
  }

  // The merged layout: every row of a section merge reads as that section.
  const lay = opts.layout ?? {};
  const sc = col.section;
  const secMerges = sc == null ? [] : (lay.merges ?? []).filter(m => (m.startColumnIndex ?? 0) <= sc && sc < (m.endColumnIndex ?? 0) && (m.startRowIndex ?? 0) > h);
  const mergedTab = secMerges.length > 0;
  const grid = mergedTab ? sheet.map(r => [...r]) : sheet;
  for (const m of secMerges) for (let r = (m.startRowIndex ?? 0) + 1; r < (m.endRowIndex ?? 0); r++) (grid[r] ??= [])[sc!] = sheet[m.startRowIndex ?? 0]?.[sc!] ?? '';
  /** One past the roster's last column (a Cartage column may sit past the Hub ID). */
  const rosterEnd = Math.max(...Object.values(col)) + 1;
  const legend = mergedTab ? legendOf(sheet, lay.backgrounds ?? []) : null;
  if (mergedTab && !legend) throw new Error('The tab merges its sections, so it needs a color key: three cells saying Confirmed, Pending and Declined, each in its color.');
  /** A row's status by the color of its Name cell; '' = no legend color. */
  const st = (r: number): RowStatus | '' => (legend ? statusOf(lay.backgrounds?.[r]?.[col.name!], legend) : '');
  if (mergedTab) {
    out.rangeCols = rosterEnd;
    out.paints = [];
    out.mergeCol = sc;
    out.paintCols = [sc === 0 ? 1 : 0, Math.max(...sheet[h].map((c, i) => (fieldOf(text(c)) ? i : -1))) + 1];
  }
  const paint = (r: number, s: RowStatus) => out.paints!.push({ r, color: legend![s] });
  const width = mergedTab ? rosterEnd : Math.max(col.id + 1, ...grid.map(r => r.length));
  const at = (r: number, f: Field) => (col[f] == null ? '' : grid[r]?.[col[f]!]);

  // Two layouts. Blocks: a section header row has column A filled and no
  // name. Flat: one table with a Section column. Blocks win when both exist.
  type Block = { label: string; key: string; header: number; last: number };
  const blocks: Block[] = [];
  const rowBlock: (Block | undefined)[] = [];
  let lastData = h;
  for (let r = h + 1; r < grid.length; r++) {
    const a = text(grid[r]?.[0]);
    if (grid[r]?.some(c => text(c))) lastData = r;
    // (Column A holds the section name of a block, so it cannot also be a flat table's Section column.)
    if (!mergedTab && col.section !== 0 && a && !text(at(r, 'name')) && !text(at(r, 'id'))) blocks.push({ label: a, key: sectionKey(a), header: r, last: r });
    else if (blocks.length && grid[r]?.some(c => text(c))) blocks[blocks.length - 1].last = r;
    rowBlock[r] = blocks[blocks.length - 1];
  }
  const flat = !blocks.length;
  if (flat && col.section == null) throw new Error('The tab needs a Section column, or a header row per section.');
  /** The section a row sits in, as written: its block, or its Section cell. */
  const label = (r: number) => (flat ? text(at(r, 'section')) : rowBlock[r]?.label ?? '');
  /** A first link of a tab the Hub already wrote IDs into: copied from another concert's. */
  const copiedTab = !base && grid.some((_, r) => r > h && !!text(at(r, 'id')));
  const cellOf = (r: number, f: Synced) => (f === 'section' ? label(r) : f === 'confirmed' && legend ? (st(r) === 'confirmed' ? 'Y' : '') : norm(f, at(r, f), today));
  let lastRoster = h;
  for (let r = h + 1; r < grid.length; r++) if (label(r) && text(at(r, 'name'))) lastRoster = r;

  const byId = new Map(model.players.map(p => [p.id, p]));
  const roster = new Map((model.roster ?? []).map(p => [p.id, p]));
  const paired = new Set<string>();
  const rowOf = new Map<string, number>();
  const firstMeeting = new Set<number>();
  const typedIn = new Map<number, { id: string; join: boolean }>();
  const copies = new Set<number>();
  // Declined (merged layout): off the concert, row kept. A season player cannot be: the color goes back.
  const offed = new Set<string>();
  const keepColor = new Set<number>();
  // An extra seat's n: one past any this person has held on either side.
  const lastN = new Map<string, number>();
  const nextN = (owner: string) => {
    const held = [...model.players.map(p => p.id), ...Object.keys(base?.players ?? {})].filter(id => isExtraSeat(id) && ownerOf(id) === owner).map(seatN);
    const n = Math.max(1, lastN.get(owner) ?? 0, ...held) + 1;
    lastN.set(owner, n);
    return n;
  };
  const decline = (id: string, r: number) => {
    if (copiedTab) { // another concert's answer: the player stays on this one
      out.counts.refused++;
      // One row per player. A roster row stays theirs, repainted (in another
      // section the Hub asks for it to be moved). A name on the said-no list
      // is not a roster row: it comes off the list and they get a row in
      // their section.
      if (label(r)) {
        paired.add(id); rowOf.set(id, r); keepColor.add(r);
        problems.push({ r, why: `Declined ${COPIED_TAB}, so the Hub put the color back.` });
      } else {
        (grid[r] ?? []).forEach((c, i) => { if (personKey(text(c)) === personKey(byId.get(id)!.name)) out.cells.push({ r, c: i, v: '' }); });
        if (text(at(r, 'id'))) out.cells.push({ r, c: col.id!, v: '' });
        problems.push({ r, why: `Declined ${COPIED_TAB}, so the Hub took the name off the said-no list and gave the player a row in their section.` });
      }
      return;
    }
    paired.add(id);
    if (label(r) && !text(at(r, 'id'))) { out.cells.push({ r, c: col.id!, v: id }); firstMeeting.add(r); } // matched by name in the roster
    if (byId.get(id)!.offLocked) {
      out.counts.refused++; keepColor.add(r); rowOf.set(id, r);
      problems.push({ r, why: isExtraSeat(id)
        ? 'Declined, but this seat\'s doubling fee is on a signed contract, so the Hub put the color back. Change it in the Hub.'
        : 'Declined, but a season contract calls this player, so the Hub put the color back. Take them off in the Hub.' });
    } else { offed.add(id); out.hub.push({ kind: 'off', id }); }
  };

  // Pass 1: rows that already carry a Hub ID.
  for (let r = h + 1; r < grid.length; r++) {
    const id = text(at(r, 'id'));
    if (!id) continue;
    if (st(r) === 'declined') {
      if (byId.has(id) && !paired.has(id)) {
        // Declined takes off a player both sides had on (or anyone, on the
        // first link of a tab made by hand; a copied tab's is another
        // concert's, see decline()). A declined row for someone the Hub has just put back on is the
        // Hub's to repaint, or a re-add would come straight off again.
        if (!base || base.players[id]) decline(id, r);
        else if (sectionKey(label(r)) === sectionKey(byId.get(id)!.section)) { paired.add(id); rowOf.set(id, r); keepColor.add(r); }
        else out.cells.push({ r, c: col.id, v: '' }); // an old record in another section: it lets go of the ID, they get a new row
      }
      continue;
    }
    if (byId.has(id)) {
      if (paired.has(id)) copies.add(r); // a copied row: matched afresh below
      else { paired.add(id); rowOf.set(id, r); }
    } else if (!base?.players[id] && roster.has(id) && text(at(r, 'name')) && label(r)) {
      // A roster player's row pasted in, or, on a first link (no agreement yet),
      // a tab copied from another concert: the row says they are on this one.
      typedIn.set(r, { id, join: true }); paired.add(id);
    } else if (base?.players[id]) { // both sides had them, and the Hub took them off
      if (mergedTab) { paint(r, 'declined'); out.counts.removed++; } // the row stays, as Declined
      else { out.deletes.push(r); out.counts.removed++; }
    } else {
      // Text the Hub never agreed on (a typo, a pasted row from elsewhere): never a reason to take anyone off.
      copies.add(r);
      problems.push({ r, why: UNKNOWN_ID });
    }
  }
  // Pass 2: rows without one, matched once inside their own section; the
  // rest are players typed into the sheet.
  const typedSeats: { owner: string; name: string; sec: string }[] = [];
  for (let r = h + 1; r < grid.length; r++) {
    if ((text(at(r, 'id')) && !copies.has(r)) || typedIn.has(r)) continue;
    const name = text(at(r, 'name'));
    if (st(r) === 'declined') {
      // A declined row is never a new player. In the roster: matched by name in
      // its section. Below it (the "said no" list): a name in any cell.
      const keys = new Set((label(r) ? [name] : (grid[r] ?? []).map(text)).filter(Boolean).map(personKey));
      const hit = model.players.filter(p => !paired.has(p.id) && keys.has(personKey(p.name))
        && (label(r) ? sectionKey(p.section) === sectionKey(label(r)) : !isExtraSeat(p.id)));
      if (hit.length === 1) decline(hit[0].id, r);
      continue;
    }
    if (!name || !label(r)) {
      if (copies.has(r)) out.cells.push({ r, c: col.id, v: '' });
      if (!name && text(at(r, 'email'))) { out.counts.unknown++; problems.push({ r, why: 'This row has an email but no name, so the Hub left it alone. Type the player\'s name.' }); }
      continue;
    }
    const email = text(at(r, 'email')).toLowerCase();
    const cands = model.players.filter(p => !paired.has(p.id) && sectionKey(p.section) === sectionKey(label(r)));
    const hit = [...new Set((usable(email) ? cands.filter(p => p.email.trim().toLowerCase() === email) : [])
      .concat(cands.filter(p => personKey(p.name) === personKey(name))))];
    if (hit.length === 1) { paired.add(hit[0].id); rowOf.set(hit[0].id, r); firstMeeting.add(r); continue; }
    if (!opts.newId) { out.counts.unknown++; problems.push({ r, why: 'The Hub does not know this row, so it left it alone.' }); if (copies.has(r)) out.cells.push({ r, c: col.id, v: '' }); continue; }
    // Someone already on this concert (or typed in above, this pass), typed into a section
    // they do not sit in: a second seat.
    const seats = [...model.players.map(p => ({ owner: ownerOf(p.id), name: p.name, sec: p.section })), ...typedSeats]
      .filter(x => personKey(x.name) === personKey(name));
    const owners = [...new Set(seats.map(x => x.owner))];
    if (owners.length === 1) {
      if (seats.some(x => sectionKey(x.sec) === sectionKey(label(r)))) {
        // Their name twice in one section: a pasted copy, not a second person.
        out.counts.unknown++; problems.push({ r, why: 'This player already has a row in this section, so the Hub left this one alone.' });
        if (copies.has(r)) out.cells.push({ r, c: col.id, v: '' });
        continue;
      }
      const id = `${owners[0]}#${nextN(owners[0])}`;
      typedIn.set(r, { id, join: false });
      typedSeats.push({ owner: owners[0], name, sec: label(r) });
      paired.add(id);
      continue;
    }
    const known = [...roster.values()].filter(p => !paired.has(p.id) && personKey(p.name) === personKey(name));
    if (owners.length > 1 || known.length > 1) {
      // Two people by this name: the Hub does not guess, and never makes a third.
      out.counts.unknown++; problems.push({ r, why: SAME_NAME });
      if (copies.has(r)) out.cells.push({ r, c: col.id, v: '' });
      continue;
    }
    const id = known.length === 1 ? known[0].id : opts.newId();
    typedIn.set(r, { id, join: known.length === 1 });
    typedSeats.push({ owner: id, name, sec: label(r) });
    paired.add(id);
  }

  // Players the sheet no longer shows: deleted there, or new in the Hub.
  const gone = model.players.filter(p => !paired.has(p.id) && base?.players[p.id]);
  const offs = gone.filter(p => !p.offLocked);
  out.counts.refused += gone.length - offs.length;
  const restore = new Set(offs.map(p => ownerOf(p.id))).size > MAX_SHEET_OFFS;
  if (restore) out.counts.restored = offs.length;
  else for (const p of offs) out.hub.push({ kind: 'off', id: p.id });
  // A player off the concert takes every seat of theirs with them.
  const offOwners = new Set([...offed, ...(restore ? [] : offs.map(p => p.id))].filter(id => !isExtraSeat(id)));
  for (const p of model.players) {
    if (!isExtraSeat(p.id) || !offOwners.has(ownerOf(p.id)) || offed.has(p.id)) continue;
    offed.add(p.id);
    const r = rowOf.get(p.id);
    if (r != null && !offs.includes(p)) { if (mergedTab) paint(r, 'declined'); else out.deletes.push(r); }
  }

  // A sort moves many rows across blocks at once: then the Hub keeps sections.
  let moves = 0;
  for (const [id, r] of rowOf) {
    const b = base?.players[id];
    if (b && !firstMeeting.has(r) && !same('section', label(r), b.section) && same('section', byId.get(id)!.section, b.section)) moves++;
  }
  // A roster player typed into another section's block moves too.
  for (const [r, { id, join }] of typedIn) {
    const sec = join ? roster.get(id)?.section : undefined;
    if (sec && !same('section', label(r), sec)) moves++;
  }
  const sorted = moves > MAX_SHEET_MOVES;

  const merged = new Map<string, Vals>();
  /** `why`: a problem for the row once it lands (block layout only). */
  type Add = { id: string; v: Vals; carry?: Cell[]; why?: string };
  const adds = new Map<string, Add[]>();
  const add = (x: Add) => { const k = sectionKey(x.v.section); adds.set(k, [...(adds.get(k) ?? []), x]); };

  // First seats before extra ones, so what the sheet changed on a person's
  // first row reaches their other rows in the same pass.
  const personWins = new Map<string, Partial<Vals>>();
  const hvOf = (p: SheetPlayer): Vals => ({ ...hubVals(p, today), ...(isExtraSeat(p.id) ? personWins.get(ownerOf(p.id)) : undefined) });
  for (const p of [...model.players].sort((a, b) => Number(isExtraSeat(a.id)) - Number(isExtraSeat(b.id)))) {
    if (offed.has(p.id)) continue;
    const hv = hvOf(p);
    const r = rowOf.get(p.id);
    if (r == null) {
      if (!offs.includes(p) || restore) { merged.set(p.id, hv); add({ id: p.id, v: hv }); }
      continue;
    }
    const b = firstMeeting.has(r) ? undefined : base?.players[p.id];
    const day = paidDay(at(r, 'paid'), today);
    const m = {} as Vals;
    const write: Synced[] = [];
    for (const f of SYNCED) {
      if (f !== 'section' && col[f] == null && !(f === 'confirmed' && legend)) { m[f] = hv[f]; continue; } // no such column on this tab
      const s = cellOf(r, f), hub = hv[f];
      if (f === 'confirmed' && keepColor.has(r)) { m[f] = hub; paint(r, hub ? 'confirmed' : 'pending'); continue; }
      const untidy = f === 'phone' && text(at(r, f)) !== s;
      if (same(f, s, hub)) {
        m[f] = hub;
        if (f !== 'phone' || text(at(r, f)) === hub) continue;
        // One number written two ways: both sides take the format. An extra seat's row only mirrors its first row.
        if (!isExtraSeat(p.id) && s !== hub) {
          m[f] = s;
          personWins.set(p.id, { ...personWins.get(p.id), [f]: s });
          out.hub.push({ kind: 'set', id: p.id, field: f, value: s });
        }
        if (text(at(r, f)) !== m[f]) write.push(f);
        continue;
      }
      let sheetWins: boolean;
      if (!b) sheetWins = hub === '' && s !== ''; // first meeting: the sheet fills what the Hub lacks
      else if (same(f, s, b[f])) sheetWins = false; // only the Hub moved
      else if (same(f, hub, b[f])) sheetWins = !(f === 'section' && sorted); // only the sheet moved
      else {
        out.counts.clashes++;
        sheetWins = (sheetAt[p.id] ?? 0) > (p.hubAt ?? 0);
        problems.push({ r, why: `${LABEL[f]} was changed here and in the Hub at once; the ${sheetWins ? 'sheet' : 'Hub'}'s edit was later, so it was kept.` });
      }
      const no = !sheetWins ? '' : f === 'paid' && !b ? NEW_ROW_PAID : f === 'confirmed' && copiedTab ? COPIED_TAB : refusal(f, s, lockOf(p), m.fee, day);
      if (no) { out.counts.refused++; sheetWins = false; problems.push({ r, why: `${LABEL[f]} ${no}, so the Hub put its value back.` }); }
      if (sheetWins) {
        m[f] = s;
        if (!isExtraSeat(p.id) && PERSON.includes(f)) personWins.set(p.id, { ...personWins.get(p.id), [f]: s });
        out.hub.push({ kind: 'set', id: p.id, field: f, value: f === 'paid' ? day : s });
        if (untidy) write.push(f);
      } else if (f === 'section' && mergedTab) {
        // ponytail: the Hub does not move a row between merged sections (unmerge, move, merge); it asks.
        m[f] = s;
        problems.push({ r, why: `The Hub has this player in ${hub}. Move the row to that section.` });
      } else { m[f] = hub; write.push(f); }
    }
    merged.set(p.id, m);
    out.counts.matched++;
    if (p.emailWaiting && !isExtraSeat(p.id) && same('email', m.email, hv.email)) problems.push({ r, why: EMAIL_WAITS });
    if (!flat && !same('section', label(r), m.section)) { out.deletes.push(r); add({ id: p.id, v: m, carry: grid[r] }); continue; }
    for (const f of write) {
      if (f === 'confirmed' && legend) paint(r, m.confirmed ? 'confirmed' : 'pending');
      else if (f !== 'section' || flat) out.cells.push({ r, c: col[f]!, v: display(f, m[f]) });
    }
    if (text(at(r, 'id')) !== p.id) out.cells.push({ r, c: col.id, v: p.id });
  }

  // Players typed into the sheet: their row is the record, minus what the Hub refuses.
  const held = new Set<string>();
  for (const [r, { id, join }] of typedIn) {
    const v = {} as Vals;
    // A second seat: the person's details are their first row's; the row gets those.
    const owner = isExtraSeat(id) ? byId.get(ownerOf(id)) : undefined;
    const ov = owner && hvOf({ ...owner, id });
    for (const f of SYNCED) {
      if (ov && PERSON.includes(f)) {
        v[f] = ov[f];
        if (f === 'phone' ? text(at(r, f)) === v[f] : same(f, cellOf(r, f), v[f])) continue;
        if (f === 'confirmed' && legend) paint(r, v[f] ? 'confirmed' : 'pending');
        else if (col[f] != null) out.cells.push({ r, c: col[f]!, v: display(f, v[f]) });
        continue;
      }
      let s = cellOf(r, f);
      const no = s === '' ? '' : f === 'paid' ? NEW_ROW_PAID : f === 'confirmed' && copiedTab ? COPIED_TAB : refusal(f, s, ov ? lockOf({ ...owner, id }) : {}, v.fee);
      if (no) {
        out.counts.refused++; problems.push({ r, why: `${LABEL[f]} ${no}, so the Hub cleared it.` }); s = '';
        if (f === 'confirmed' && legend) paint(r, 'pending');
        else if (f !== 'section') out.cells.push({ r, c: col[f]!, v: '' });
      } else if (f === 'phone' && text(at(r, f)) !== s) out.cells.push({ r, c: col[f]!, v: s });
      v[f] = s;
    }
    // A roster player joining keeps their standing section and chair: the
    // sheet fills one only where the roster has none, and never changes one.
    const std = join ? roster.get(id) : undefined;
    const hv: Vals = { ...v, ...(std?.section ? { section: std.section } : {}), ...(std?.seat != null ? { seat: String(std.seat) } : {}) };
    const moved = !same('section', v.section, hv.section), reseated = hv.seat !== v.seat && col.seat != null;
    const where = `${hv.section}${hv.seat ? `, chair ${hv.seat}` : ''}`;
    // Rows the Hub does not take yet: listed, and left as they are.
    const why = isExtraSeat(id) ? (held.has(ownerOf(id)) ? HELD_OWNER : '')
      : moved && sorted ? `On the roster this player is in ${where}. ${SORTED_WHY}`
      : v.fee === '' ? (col.fee == null ? NO_FEE_COLUMN : NO_FEE) : '';
    if (why) {
      held.add(id); out.counts.unknown++; problems.push({ r, why });
      if (copies.has(r)) out.cells.push({ r, c: col.id, v: '' });
      continue;
    }
    if (!join && !isExtraSeat(id)) problems.push({ r, why: NEW_PLAYER });
    out.hub.push({ kind: 'new', id, join, vals: hv });
    if (moved && !flat) {
      out.deletes.push(r);
      add({ id, v: hv, carry: grid[r], why: `On the roster this player is in ${where}, and a sheet does not change that, so the Hub moved the row there. Change a section or chair in the Hub.` });
      merged.set(id, hv);
      continue;
    }
    if (moved && mergedTab) problems.push({ r, why: `On the roster this player is in ${where}, and a sheet does not change that. Move the row to that section, or change it in the Hub.` });
    else if (moved || reseated) problems.push({ r, why: `On the roster this player is in ${where}, and a sheet does not change that, so the Hub wrote it here. Change a section or chair in the Hub.` });
    if (moved && !mergedTab) out.cells.push({ r, c: col.section!, v: hv.section });
    if (reseated) out.cells.push({ r, c: col.seat!, v: display('seat', hv.seat) });
    merged.set(id, moved && mergedTab ? { ...hv, section: v.section } : hv);
    if (text(at(r, 'id')) !== id) out.cells.push({ r, c: col.id, v: id });
  }

  // Chairs needed: per block, the same three-way question.
  const neededOf = (c: Cell | undefined) => /^\s*\d*\s*\/\s*(\d+)\s*$/.exec(text(c))?.[1] ?? '';
  const seatCol = col.seat ?? 1;
  const needed = new Map<string, string>();
  for (const s of model.sections) needed.set(sectionKey(s.name), s.needed == null ? '' : String(s.needed));
  for (const bl of blocks) {
    const s = neededOf(grid[bl.header]?.[seatCol]), hub = needed.get(bl.key), b = base?.needed[bl.key];
    if (hub == null) {
      // A section the sheet added: only once it holds a player or a count.
      const named = grid.slice(bl.header + 1, bl.last + 1).some(r => text(r[col.name!]));
      if (s || named) { out.hub.push({ kind: 'section', name: bl.label, needed: s }); needed.set(bl.key, s); }
      continue;
    }
    if (s !== hub && (b == null ? hub === '' && s !== '' : s !== b && hub === b)) { out.hub.push({ kind: 'section', name: bl.label, needed: s }); needed.set(bl.key, s); }
  }
  const counted = new Map<string, number>();
  for (const v of merged.values()) counted.set(sectionKey(v.section), (counted.get(sectionKey(v.section)) ?? 0) + 1);
  const countOf = (k: string) => (needed.get(k) ? `${counted.get(k) ?? 0}/${needed.get(k)}` : '');

  // Problems for rows the Hub adds: placed once every row edit is known.
  const late: { ins: Insert<Cell>; j: number; why: string }[] = [];
  const lateWhy = (ins: Insert<Cell>, list: Add[], from = 0) => list.forEach((x, j) => { if (x.why) late.push({ ins, j: from + j, why: x.why }); });
  const newRow = ({ id, v, carry }: Add, blockLabel: string): Cell[] => {
    const row: Cell[] = carry ? Array.from({ length: width }, (_, i) => carry[i] ?? '') : Array(width).fill('');
    for (const f of SYNCED) if (col[f] != null) row[col[f]!] = display(f, v[f]);
    row[col.id!] = id;
    if (col.category != null) row[col.category] = blockLabel;
    return row;
  };
  if (flat) {
    // New players go after the last row of their section, else at the end.
    // Merged: the section's merge then grows over them, and each is colored.
    const order = [...new Set([...model.sections.map(s => sectionKey(s.name)), ...adds.keys()])].filter(k => adds.has(k));
    const tail: Cell[][] = [], tailColors: RGB[] = [], tailSpans: [number, number][] = [];
    const end = mergedTab ? lastRoster : lastData;
    for (const k of order) {
      const list = adds.get(k)!;
      const rows = list.map(x => newRow(x, x.v.section));
      const colors = legend ? list.map(x => legend[x.v.confirmed ? 'confirmed' : 'pending']) : undefined;
      let last = -1, top = -1;
      for (let r = h + 1; r < grid.length; r++) if (sectionKey(label(r)) === k && text(at(r, 'name'))) { last = r; if (top < 0) top = r; }
      if (last >= 0) out.inserts.push({ after: last, rows, ...(mergedTab ? { colors, mergeSpans: [[top, last + rows.length]] } : {}) });
      else {
        if (mergedTab) { tailSpans.push([end + 1 + tail.length, end + tail.length + rows.length]); tailColors.push(...colors!); }
        tail.push(...rows);
      }
      out.counts.added += list.length;
    }
    if (tail.length) out.inserts.push({ after: end, rows: tail, ...(mergedTab ? { colors: tailColors, mergeSpans: tailSpans } : {}) });
  } else {
    for (const b of blocks) {
      const list = adds.get(b.key) ?? [];
      if (list.length) { const ins = { after: b.last, rows: list.map(x => newRow(x, b.label)) }; out.inserts.push(ins); lateWhy(ins, list); out.counts.added += list.length; }
      adds.delete(b.key);
      const want = countOf(b.key);
      if (want && text(grid[b.header]?.[seatCol]) !== want) out.cells.push({ r: b.header, c: seatCol, v: want });
    }
    // Sections with no block yet: a new block at the end, in the concert's order.
    const end = Math.max(h, ...blocks.map(b => b.last));
    const tail: Cell[][] = [];
    const tailIns: Insert<Cell> = { after: end, rows: tail };
    const order = [...model.sections.map(s => sectionKey(s.name)), ...adds.keys()];
    for (const k of [...new Set(order)].filter(x => adds.has(x))) {
      const list = adds.get(k)!;
      const label0 = model.sections.find(x => sectionKey(x.name) === k)?.name ?? list[0].v.section;
      const head: Cell[] = Array(width).fill('');
      head[0] = label0;
      if (countOf(k)) head[seatCol] = countOf(k);
      lateWhy(tailIns, list, tail.length + 1);
      tail.push(head, ...list.map(x => newRow(x, label0)));
      out.counts.added += list.length;
    }
    if (tail.length) out.inserts.push(tailIns);
  }

  out.counts.fromSheet = out.hub.length;
  // Where each problem row sits once the row edits land (deletes above it pull it up, inserts above push it down).
  // ponytail: a row moved to another block, or a season player's row put back, is not listed; the counts on the status line cover them.
  const after = (r: number) => r - out.deletes.filter(d => d < r).length + out.inserts.reduce((n, i) => n + (i.after < r ? i.rows.length : 0), 0);
  out.problems = [
    ...problems.filter(p => !out.deletes.includes(p.r)).map(p => ({ row: after(p.r) + 1, why: p.why })),
    // An added row's place: just above where the row it follows now reads, counted down.
    ...late.map(l => ({ row: after(l.ins.after + 1) - l.ins.rows.length + l.j + 1, why: l.why })),
  ].sort((a, b) => a.row - b.row).slice(0, 50);
  out.base = { players: Object.fromEntries(merged), needed: Object.fromEntries(needed) };
  return out;
}

/** The row edits in the order they must be sent: deepest row first, so an
 *  earlier edit never moves a row a later one points at. Cell writes go
 *  before any of these (they use the rows as read). */
export function rowOps<T = Cell>(e: { deletes: number[]; inserts: Insert<T>[] }): ({ kind: 'delete'; r: number } | ({ kind: 'insert' } & Insert<T>))[] {
  return [
    ...e.deletes.map(r => ({ kind: 'delete' as const, r, k: r })),
    ...e.inserts.map(i => ({ ...i, kind: 'insert' as const, k: i.after + 0.5 })),
  ].sort((a, b) => b.k - a.k).map(({ k, ...op }) => { void k; return op; });
}

/** What the sheet looks like after the edits: the self-check's stand-in for Google. */
export function applyEdits<T = Cell>(grid: T[][], e: { cells: { r: number; c: number; v: T }[]; deletes: number[]; inserts: Insert<T>[]; rangeCols?: number }): T[][] {
  const g = grid.map(r => [...r]);
  for (const { r, c, v } of e.cells) { while (g.length <= r) g.push([]); while (g[r].length <= c) g[r].push('' as T); g[r][c] = v; }
  // Merged layout: only columns [0, rangeCols) shift; whatever sits beside them stays put.
  const rc = e.rangeCols ?? Infinity;
  const left = g.map(r => r.slice(0, rc)), right = g.map(r => r.slice(rc));
  for (const op of rowOps(e)) {
    if (op.kind === 'delete') left.splice(op.r, 1);
    else left.splice(op.after + 1, 0, ...op.rows.map(x => x.slice(0, rc)));
  }
  if (rc === Infinity) return left;
  return Array.from({ length: Math.max(left.length, right.length) }, (_, i) => {
    const l = left[i] ?? [], r = right[i] ?? [];
    return r.length ? [...l, ...Array(rc - l.length).fill('' as T), ...r] : l;
  });
}
