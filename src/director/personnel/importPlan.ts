import { parseDelimited } from '../roster/rosterCsv.ts';
import { parseCentsInput } from './contractMoney.ts';
import type { PayMethod, Personnel, PersonnelContact } from '../types.ts';
import { scoreOrderRank } from '../scoreOrder.ts';
import { namesInstrument } from '../../shared/instrumentName.ts';
import { formatPhone } from './phoneFormat.ts';

/**
 * Pure half of the personnel importer (#personnel): spreadsheet text in, a
 * plan out. No Firestore here, so the preview can show exactly what would be
 * written and the self-check can run it under plain node.
 *
 * THIS FILE IS THE ONLY GUARD against a taxpayer id or bank number arriving
 * by import. firestore.rules cannot look inside `extra` (a map of free text),
 * so any column that looks like one is refused outright (refusedHeader), and
 * so is any cell that is shaped like an SSN or EIN, or like a bank account
 * number (8 to 17 digits, phone-shaped ones included) outside a phone or
 * payment-handle column.
 */

export interface ImportPerson {
  /** "Last, First": the form the roster stores and sorts by. */
  name: string;
  preferredName?: string;
  instrument?: string;
  doubles?: string[];
  /** As it will be stored: the file's Section, the sheet's section heading
   *  row, or else the Instrument (said in `notes`). */
  section?: string;
  seat?: number;
  status: 'Contracted' | 'SubList' | 'Inactive';
  email?: string;
  phone?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  address?: string;
  payMethod?: PayMethod;
  payHandle?: string;
  w9Status?: NonNullable<PersonnelContact['w9Status']>;
  position?: string;
  /** Per-service rate in cents when `services` is given, else one flat sum. */
  feeCents?: number;
  services?: number;
  extra: Record<string, string>;
}

export interface ImportPlan {
  people: ImportPerson[];
  /** Rows left out (blank name, already on the roster, repeated in the file). */
  skipped: string[];
  /** Things worth saying that did not stop a row. */
  notes: string[];
  /** How each heading was read, e.g. "Payment: fee", "Shirt: kept as a note". */
  headings: string[];
  /** Set when the whole file is refused; `people` is then empty. */
  refused?: string;
  /** Rows naming someone already on the roster whose cells say something
   *  else than the Hub holds (the import changes nothing for them). */
  differ?: number;
}

/** What the Hub already holds about a person on the roster: the preview
 *  counts the rows that say otherwise, and an Instrument cell joins one of
 *  their sections. */
export type HeldPerson = Pick<Personnel, 'name' | 'section' | 'seat' | 'status' | 'instrument' | 'preferredName'>
  & Partial<Pick<PersonnelContact, 'email' | 'phone' | 'address'>>;

/** Which of a row's own cells say something else than the Hub holds for
 *  that person. A blank cell says nothing; a missing Status column says nothing. */
export function differsFrom(p: ImportPerson, held: HeldPerson, statusTyped: boolean, section: string | undefined): string[] {
  const same = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const digits = (v?: string) => (v ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return [
    section && !same(section, held.section) && 'section',
    p.seat != null && p.seat !== held.seat && 'seat',
    statusTyped && p.status !== held.status && 'status',
    p.instrument && !same(p.instrument, held.instrument) && 'instrument',
    p.preferredName && !same(p.preferredName, held.preferredName) && 'preferred name',
    p.email && !same(p.email, held.email) && 'email',
    p.phone && digits(p.phone) !== digits(held.phone) && 'phone',
    p.address && !same(p.address, held.address) && 'address',
  ].filter((x): x is string => !!x);
}

/** The section an Instrument cell puts a player in when the row names none:
 *  a section that exists already when the ranking table reads it as the
 *  same instrument ("Double Bass" joins "Bass", "Basses" too), else the
 *  instrument itself, a new section. The ranking alone is not enough: it
 *  reads "Piccolo Trumpet" as a piccolo and "Double Bassoon" as a bassoon,
 *  so one name must also name the other by the part-book rule
 *  (`namesInstrument`, #288 PAIRED), which keeps two-word instruments apart. */
export function sectionForInstrument(instrument: string, sections: string[]): string {
  const rank = (s: string) => Math.min(scoreOrderRank(s), scoreOrderRank(s.replace(/e?s$/i, '')));
  const r = rank(instrument);
  const i = instrument.trim().toLowerCase();
  // A plural read as its singular on both sides ("Basses" is a "Double Bass"); "Bass" itself keeps its s.
  const one = (s: string) => s.trim().toLowerCase().replace(/(?<=s)es$|(?<!s)s$/, '');
  const names = (s: string) => namesInstrument(i, s.trim().toLowerCase()) || namesInstrument(s.trim().toLowerCase(), i)
    || namesInstrument(one(instrument), one(s)) || namesInstrument(one(s), one(instrument));
  return sections.find(s => s.trim().toLowerCase() === i)
    ?? (r < 998 ? sections.find(s => rank(s) === r && names(s)) : undefined)
    ?? instrument;
}

const REFUSED_HEADER = /\b(ssn|social\s*sec\w*|ein|tax\s*(payer)?\s*(id|no|num)\w*|routing|aba|ach|swift|iban|transit|wire|beneficiary|sort\s*code|bank\w*|dir(ect)?\.?\s*dep\w*|account\s*(no|num)\w*|card\s*(no|num)\w*|credit\s*card|debit)\b/i;
/** "Account", "Acct #", "Acc. No.", "Checking", "Savings": a bank account
 *  by another name. Refused too, unless the column is a Zelle, Venmo or
 *  PayPal handle ("Zelle account"), whose every cell is checked by
 *  looksLikeAccount. */
const ACCOUNT_HEADER = /\b(acc(oun)?t\w*|acc|checking|savings)\b/i;
/** "TIN", "TIN on file", "Taxpayer TIN (required)": a taxpayer id. "Tin whistle" is not. */
const TIN_HEADER = /\btin\b(?!\s+whistle)/i;

/** A column heading that names a taxpayer id or a bank detail: the whole file is refused. */
export function refusedHeader(h: string): boolean {
  return REFUSED_HEADER.test(h) || TIN_HEADER.test(h) || (ACCOUNT_HEADER.test(h) && fieldFor(h) !== 'payHandle');
}
const SSN_SHAPE = /^\d{3}-?\d{2}-?\d{4}$/;
const EIN_SHAPE = /^\d{2}-\d{7}$/;

/** A value shaped like a Social Security or employer id: never stored. The
 *  importer refuses a file holding one; the Personnel card refuses the field. */
export function refusedCell(v: string): boolean {
  const t = v.trim();
  return SSN_SHAPE.test(t) || EIN_SHAPE.test(t);
}

/** Digits-only value of 8-17 that is not a phone number: a bank account.
 *  Shared by the Personnel card and the importer; firestore.rules mirrors it. */
export const looksLikeAccount = (v: string) => { const d = v.replace(/[\s-]/g, ''); return /^\d{8,17}$/.test(d) && !/^1?\d{10}$/.test(d); };
/** The same digits with no allowance for a phone number: in a column that is
 *  neither a phone nor a payment handle, a phone-shaped value may as well be
 *  an account, so it is refused too. */
const digitsLikeAccount = (v: string) => /^\d{8,17}$/.test(v.replace(/[\s-]/g, ''));
/** A run of 8 or more digits anywhere in a cell, single spaces allowed
 *  between groups ("Clarinet, 12345678", "acct 0045 1234 5678"). Any other
 *  mark ends a run, so a ZIP+4 (30303-1234) or a date (12/11/2026) is not one. */
const digitRun = (v: string) => (v.match(/\d+(?: \d+)*/g) ?? []).some(run => run.replace(/ /g, '').length >= 8);
/** A date (2026-12-11, 12-11-2026, 12/11/2026), with or without a time
 *  ("T19:30"), or a time alone. Masked out before the bank-number checks, so
 *  "2026-12-11" is not read as eight digits; the digits around it still are. */
const DATE_TIME = /(?:(?:19|20)\d\d[-/](?:0?[1-9]|1[0-2])[-/](?:0?[1-9]|[12]\d|3[01])|(?:0?[1-9]|1[0-2])[-/](?:0?[1-9]|[12]\d|3[01])[-/](?:19|20)\d\d)(?:[T ](?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?|\b(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?/g;

type Field =
  | 'name' | 'first' | 'last' | 'preferredName' | 'instrument' | 'doubles' | 'section' | 'seat' | 'partSeat'
  | 'status' | 'email' | 'phone' | 'emergencyName' | 'emergencyPhone' | 'address' | 'payMethod' | 'payHandle'
  | 'w9' | 'position' | 'fee' | 'services' | 'extra';

/** Which field a header names. Specific before general: "Pay method" must
 *  not fall into the fee column, nor "Emergency phone" into Phone. Reads the
 *  personnel sheet's own headings (Part/Seat, Payment) and the Hub's own
 *  Roster CSV (Goes by, Doubles, Emergency contact and phone). */
export function fieldFor(raw: string): Field {
  const h = raw.trim().toLowerCase();
  if (/pay(ment)?\s*(method|type)|paid\s*by|^method$/.test(h)) return 'payMethod';
  if (/handle|zelle|venmo|paypal|pay\s*(to|id)/.test(h)) return 'payHandle';
  if (/w-?9/.test(h)) return 'w9';
  if (/emergency/.test(h)) return /phone|cell|mobile|tel|number/.test(h) ? 'emergencyPhone' : 'emergencyName';
  if (/goes\s*by|preferred\s*name|nick\s*name/.test(h)) return 'preferredName';
  if (/^(full\s*)?name$|^player$|^musician$/.test(h)) return 'name';
  if (/first\s*name|^first$|given/.test(h)) return 'first';
  if (/last\s*name|^last$|surname|family/.test(h)) return 'last';
  if (/^doubl/.test(h)) return 'doubles';
  if (/instrument/.test(h)) return 'instrument';
  if (/^part\s*\/\s*seat$/.test(h)) return 'partSeat';
  if (/section|^part$/.test(h)) return 'section';
  if (/^(seat|chair|stand)$/.test(h)) return 'seat';
  if (/status|sub\s*list/.test(h)) return 'status';
  if (/e-?mail/.test(h)) return 'email';
  if (/phone|cell|mobile|^tel/.test(h)) return 'phone';
  if (/address/.test(h)) return 'address';
  if (/^(position|role)$/.test(h)) return 'position';
  if (/services|calls|# ?of/.test(h)) return 'services';
  if (/fee|rate|^pay$|^payment$|amount/.test(h)) return 'fee';
  return 'extra';
}

/** What the preview says each field is. */
const LABEL: Record<Field, string> = {
  name: 'name', first: 'first name', last: 'last name', preferredName: 'goes by', instrument: 'instrument',
  doubles: 'doubles', section: 'section', seat: 'seat', partSeat: 'section and seat', status: 'status',
  email: 'email', phone: 'phone', emergencyName: 'emergency contact', emergencyPhone: 'emergency phone',
  address: 'address', payMethod: 'pay method', payHandle: 'pay handle', w9: 'W-9', position: 'position',
  fee: 'fee', services: 'services', extra: 'kept as a note',
};

/** "3", "Part 3", "Stand 2, inside" (the Roster CSV's own words, seatLabel)
 *  as a seat number from 1 to 99. Strings sit two to a stand, outside first. */
const seatInRange = (n: number) => (n >= 1 && n <= 99 ? n : undefined);
function seatOf(v: string): number | undefined {
  const n = /^(?:part\s*)?(\d+)$/i.exec(v);
  if (n) return seatInRange(Number(n[1]));
  const s = /^stand\s*(\d+)\s*,?\s*(outside|inside)?$/i.exec(v);
  return s ? seatInRange(Number(s[1]) * 2 - (s[2]?.toLowerCase() === 'inside' ? 0 : 1)) : undefined;
}

const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;
const PARTICLE = /^(van|von|der|den|de|del|della|da|di|du|la|le|ter|ten|dos|das|bin|ibn|al)$/;
/** A typed "First Last" whose surname is more than its last word ("Wynton
 *  Okafor Jr", "Leopold van der Achterberg"): the "Last, First" to write
 *  instead, since toLastFirst takes the last word alone. Else null. */
function wholeSurname(typed: string): string | null {
  const parts = typed.trim().split(/\s+/);
  if (typed.includes(',') || parts.length < 3) return null;
  let i = parts.length - 1;
  if (SUFFIX.test(parts[i])) i--;
  while (i > 1 && PARTICLE.test(parts[i - 1].toLowerCase())) i--;
  return i === parts.length - 1 ? null : `${parts.slice(i).join(' ')}, ${parts.slice(0, i).join(' ')}`;
}

/** "Rania Khoury" -> "Khoury, Rania"; "Khoury, Rania" is left alone. */
export function toLastFirst(name: string): string {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n || n.includes(',')) return n;
  const parts = n.split(' ');
  if (parts.length < 2) return n;
  const last = parts.pop()!;
  return `${last}, ${parts.join(' ')}`;
}

/** The First name and Last name boxes as the one stored name, "Last, First" (#two-names).
 *  Only the first comma in a stored name means anything, so the last name may hold none.
 *  One box filled is a person with one name, or a whole name typed in one box. */
export function joinName(first: string, last: string): string {
  const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
  const f = tidy(first).replace(/^[,\s]+|[,\s]+$/g, ''), l = tidy(last).replace(/^[,\s]+|[,\s]+$/g, '');
  return f && l ? `${tidy(l.replace(/,/g, ' '))}, ${f}` : toLastFirst(f || l);
}

/** Why the two boxes cannot be saved yet, or ''. "Ochoa Rojas" alone as a last name would be
 *  read back as Ochoa, Rojas: nothing stored says where the last name starts. */
export function nameRefusal(first: string, last: string): string {
  if (!joinName(first, last)) return 'Type a name.';
  return !joinName(first, '') && !last.includes(',') && /\s/.test(last.trim()) ? 'Type the first name too, so the Hub knows where the last name starts.' : '';
}

const nameKey = (n: string) => toLastFirst(n).toLowerCase();
/** A slightly different spelling of one person: the same words in any order
 *  ("Lindqvist-Roy, Perpetua" / "Perpetua Lindqvist Roy"), or the same
 *  surname with one given name starting the other ("Khoury, Rania M."). */
function nearName(a: string, b: string): boolean {
  const words = (n: string) => n.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean).sort().join(' ');
  const parts = (n: string) => { const [s, g = ''] = toLastFirst(n).toLowerCase().split(','); return [s.replace(/[^\p{L}]/gu, ''), g.trim()]; };
  const [sa, ga] = parts(a), [sb, gb] = parts(b);
  return words(a) === words(b) || (sa === sb && !!ga && !!gb && (ga.startsWith(gb) || gb.startsWith(ga)));
}

function methodOf(v: string): PayMethod | undefined {
  const t = v.toLowerCase();
  return (['zelle', 'venmo', 'paypal', 'check'] as const).find(m => t.includes(m)) ?? (t.includes('cheque') ? 'check' : undefined);
}

export function planPersonnelImport(text: string, existingNames: string[], held: HeldPerson[] = []): ImportPlan {
  const out: ImportPlan = { people: [], skipped: [], notes: [], headings: [] };
  const rows = parseDelimited(text);
  if (rows.length < 2) { out.refused = 'Nothing to import: the first row should be the column headings, then one person per row.'; return out; }
  const headers = rows[0].map(h => h.trim());
  const bad = headers.find(refusedHeader);
  if (bad) {
    out.refused = `The column “${bad}” looks like a taxpayer id or bank number. The Hub never stores those. Remove the column and import again.`;
    return out;
  }
  const body = rows.slice(1);
  /** Where the first cell `bad` finds is: "row 4, column “Notes”". */
  const where = (isBad: (c: string, i: number) => boolean) => {
    for (const cells of body) {
      const i = cells.findIndex((c, i) => isBad((c ?? '').trim(), i));
      if (i >= 0) return `row ${cells.line}, column “${headers[i] || i + 1}”`;
    }
    return null;
  };
  const ssnAt = where(refusedCell);
  if (ssnAt) {
    out.refused = `The cell in ${ssnAt} is shaped like a Social Security or employer id number. The Hub never stores those. Remove it and import again.`;
    return out;
  }
  const fields = headers.map(fieldFor);
  const handleAt = where((c, i) => fields[i] === 'payHandle' && looksLikeAccount(c));
  if (handleAt) {
    out.refused = `The payment handle in ${handleAt} looks like a bank account number. The Hub never stores those. Use a Zelle email or phone, or a Venmo or PayPal name, and import again.`;
    return out;
  }
  // A phone column may hold a phone number (10 or 11 digits), never other long digits.
  const phoneCol = (i: number) => fields[i] === 'phone' || fields[i] === 'emergencyPhone';
  const phoneAt = where((c, i) => phoneCol(i) && looksLikeAccount(c));
  if (phoneAt) {
    out.refused = `The phone number in ${phoneAt} looks like a bank account number. The Hub never stores those. Remove it and import again.`;
    return out;
  }
  // Under any other heading too ("Notes", "Info", "Doubles", "Seat"): a bank
  // number never lands in `extra`, where nothing would show it, as the whole
  // cell or as a run of digits inside it. Only a phone column (and a payment
  // handle, checked above, which may be a Zelle phone) may hold a
  // phone-shaped number. An email address may hold a long digit run.
  const acctAt = where((c, i) => {
    if (phoneCol(i) || fields[i] === 'payHandle') return false;
    const m = c.replace(DATE_TIME, '|');
    return digitsLikeAccount(m) || (digitRun(m) && !(fields[i] === 'email' && c.includes('@')));
  });
  if (acctAt) {
    out.refused = `The cell in ${acctAt} looks like a bank account number. The Hub never stores those. Remove it and import again.`;
    return out;
  }
  if (!fields.includes('name') && !(fields.includes('first') && fields.includes('last'))) {
    out.refused = 'No name column found. Use a heading like “Name”, or “First name” and “Last name”.';
    return out;
  }
  // A second column for the same thing ("Email 1" after "Email") never
  // replaces the first: it is kept as a note.
  const use = fields.map((f, i) => (f !== 'extra' && fields.indexOf(f) < i ? 'extra' : f));
  out.headings = headers.flatMap((h, i) => (h ? [`${h}: ${use[i] === fields[i] ? LABEL[use[i]] : `a second ${LABEL[fields[i]]}, kept as a note`}`] : []));
  // The personnel sheet's layout: column A has no heading, and a row with
  // only column A filled heads the section the rows below it play in.
  const sectionRows = headers[0] === '' && !fields.includes('section');
  let heading = '';
  const roster = new Set(existingNames.map(nameKey));
  const heldBy = new Map(held.map(h => [nameKey(h.name), h]));
  const inFile = new Map<string, number>();
  const known: [name: string, said: string][] = existingNames.map(n => [n, `${n}, who is already on the roster`]);
  const emails = new Map<string, string>();
  let fromInstrument = 0;
  // A row is named by its row in the spreadsheet, blank rows counted.
  body.forEach(cells => {
    const at = `Row ${cells.line}`;
    if (headers.every((h, i) => (cells[i] ?? '').trim().toLowerCase() === h.toLowerCase())) { out.skipped.push(`${at}: the heading row again`); return; }
    const p: ImportPerson = { name: '', status: 'Contracted', extra: {} };
    let first = '', last = '', typed = '', feeText = '', impliedMethod: PayMethod | undefined;
    use.forEach((f, i) => {
      const v = (cells[i] ?? '').trim();
      if (!v) return;
      const note = () => { p.extra[headers[i] || `col${i + 1}`] = v.slice(0, 500); };
      switch (f) {
        case 'name': typed = v; p.name = toLastFirst(v); break;
        case 'first': first = v; break;
        case 'last': last = v; break;
        case 'preferredName': p.preferredName = v; break;
        case 'instrument': p.instrument = v; break;
        case 'doubles': p.doubles = v.split(/[;,]/).map(s => s.trim()).filter(Boolean); break;
        case 'section': p.section = v; break;
        case 'seat': p.seat = seatOf(v); if (p.seat == null) note(); break;
        case 'partSeat': {
          // "5", "Part 1", or "Violin I 5": a section and a chair.
          const split = seatOf(v) == null ? /^(.+?)\s+(\d+)$/.exec(v) : null;
          const seat = split ? Number(split[2]) : seatOf(v);
          if (seat == null || seat < 1) { note(); break; }
          p.seat ??= seat;
          if (split) p.section ??= split[1];
          break;
        }
        case 'status': p.status = /inactive|archiv/i.test(v) ? 'Inactive' : /sub/i.test(v) ? 'SubList' : 'Contracted'; break;
        case 'email': p.email = v; break;
        case 'phone': p.phone = formatPhone(v); break;
        case 'emergencyName': p.emergencyName = v; break;
        case 'emergencyPhone': p.emergencyPhone = formatPhone(v); break;
        case 'address': p.address = v; break;
        case 'payMethod': p.payMethod = methodOf(v); break;
        case 'payHandle': p.payHandle = v.slice(0, 120); impliedMethod = methodOf(headers[i]); break;
        case 'w9': p.w9Status = /^(y|yes|true|on.?file|received|x)$/i.test(v) ? 'on-file' : /request/i.test(v) && !/\bnot\b/i.test(v) ? 'requested' : 'not-requested'; break;
        case 'position': p.position = v; break;
        case 'fee': feeText = v; break;
        case 'services': if (/^\d+$/.test(v)) p.services = Number(v); else note(); break;
        case 'extra': note(); break;
      }
    });
    if (!p.name && first && last) p.name = `${last}, ${first}`;
    if (!p.name) {
      // A section heading holds column A and nothing else, but for the
      // sheet's "seated/needed" count under Part/Seat ("2/3"). A row with a
      // missing name and anything else in it is a player left out, said.
      const a = (cells[0] ?? '').trim();
      const onlyA = cells.every((c, i) => i === 0 || !(c ?? '').trim() || (fields[i] === 'partSeat' && /^\d+\s*\/\s*\d+$/.test((c ?? '').trim())));
      if (sectionRows && a && onlyA) heading = a;
      else out.skipped.push(`${at} has no name`);
      return;
    }
    const was = heldBy.get(nameKey(p.name));
    const differs = was ? differsFrom(p, was, use.some((f, i) => f === 'status' && !!(cells[i] ?? '').trim()), p.section ?? (heading || undefined)) : [];
    if (differs.length) {
      out.differ = (out.differ ?? 0) + 1;
      out.notes.push(`${at}: the file's ${differs.join(', ')} for ${p.name} ${differs.length === 1 ? 'is' : 'are'} not what the Hub holds. The import leaves them as they are: change them on their card.`);
    }
    const key = nameKey(p.name);
    if (roster.has(key)) { out.skipped.push(`${at}: ${p.name} is already on the roster. Nothing in this row was changed.`); return; }
    if (inFile.has(key)) { out.skipped.push(`${at}: ${p.name} is already on row ${inFile.get(key)} of this file.`); return; }
    inFile.set(key, cells.line);
    const like = known.find(([n]) => nearName(n, p.name))?.[1];
    if (like) out.notes.push(`${at}: ${p.name} looks like ${like}. If it is the same person, fix the name in the file, or they will be on the roster twice.`);
    known.push([p.name, `${p.name} on row ${cells.line}`]);
    const better = typed && wholeSurname(typed);
    if (better) out.notes.push(`${at}: “${typed}” will be stored as “${p.name}”. To keep the surname whole, write “${better}” in the file.`);
    if (p.email) {
      const prev = emails.get(p.email.toLowerCase());
      if (prev) out.notes.push(`${at}: ${p.name} has the same email as ${prev}. One address can sign in as only one player.`);
      else emails.set(p.email.toLowerCase(), `${p.name} on row ${cells.line}`);
    }
    if (!p.section && heading) p.section = heading;
    if (!p.section && p.instrument) {
      p.section = sectionForInstrument(p.instrument, [...held.flatMap(h => h.section ?? []), ...out.people.flatMap(x => x.section ?? [])]);
      if (p.section !== p.instrument) out.notes.push(`${at}: ${p.name}'s instrument “${p.instrument}” joins the section “${p.section}”.`);
      fromInstrument++;
    }
    if (!p.payMethod && impliedMethod) p.payMethod = impliedMethod;
    if (feeText) {
      const cents = parseCentsInput(feeText);
      if (cents == null) out.notes.push(`${at}: ${p.name}: “${feeText}” is not a dollar amount, so no contract draft was made`);
      else p.feeCents = cents;
    }
    out.people.push(p);
  });
  if (fromInstrument) {
    out.notes.unshift(`${fromInstrument} ${fromInstrument === 1 ? 'person has' : 'people have'} no section in the file, so their instrument is used as their section (see the list). Add a Section column to choose the sections yourself.`);
  }
  return out;
}

/** The concert an imported fee is for: the one picked on the import screen. */
export type ImportConcert = { id: string; date: string; ensembleIds: string[] };

/**
 * The contract draft's shape for a person, or null when they have no fee, are
 * archived, or no concert was picked. The draft names that one concert, the
 * same shape "+ Add player" and the sheet write, so it calls the player to
 * that concert and the rehearsals leading up to it (contractCovers), never to
 * every service of the ensemble forever. It is a chair when the row has an
 * Instrument, or when its section (its own cell or the heading above it)
 * names one, read by the ranking table ("Basses" as "Bass"). A crew or staff
 * heading the table cannot read stays Staff.
 */
export function draftContractFor(p: ImportPerson, concert: ImportConcert | null) {
  if (p.feeCents == null || !concert || p.status === 'Inactive') return null;
  const podium = /conductor|director/i.test(p.position ?? '');
  const sec = p.section ?? '';
  const plays = !!p.instrument || scoreOrderRank(sec) < 998 || scoreOrderRank(sec.replace(/e?s$/i, '')) < 998;
  return {
    category: podium ? 'podium' as const : plays ? 'chair' as const : 'staff' as const,
    position: p.position || (podium ? 'Conductor' : plays ? (p.status === 'SubList' ? 'Substitute' : 'Section') : 'Staff'),
    baseRateCents: p.feeCents,
    baseRateBasis: p.services ? 'per-service' as const : 'flat' as const,
    ...(p.services ? { baseRateQuantity: p.services } : {}),
    ensembleIds: concert.ensembleIds, eventIds: [concert.id], startDate: concert.date, endDate: concert.date,
  };
}
