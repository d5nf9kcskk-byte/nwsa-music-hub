/**
 * What a player sees of their own paid-roster records (#member-sign-in).
 *
 * The ONE definition, used by the `memberHome` function (personnel orgs) and
 * by the fixture build's player home, so the two cannot drift.
 *
 * Why a projection and not a rules read: `personnel.notes`, `contracts.notes`
 * ("Never shown to the signer") and `payments.note` are the personnel
 * manager's own notes, and a Firestore rule cannot hide one field of a
 * document. So members get NO read on the pay tier at all; the function reads
 * with the Admin SDK and hands back only what is listed here. The same
 * reasoning as the student projection model (CLAUDE.md #privacy): a new
 * view with its own pinned allowlist, never a loosened read rule.
 * `memberView.selfcheck.ts` pins the allowlists.
 *
 * Bundled into a function, so its one import is zero-import too.
 */

import { namesInstrument } from './instrumentName.ts';

type Doc = Record<string, unknown>;
const sectionKey = (s?: string) => (s ?? '').trim().toLowerCase();

/** Fields of the player's own roster row. Not `notes`, not `pronunciation` (staff aids).
 *  `concertmaster` (#concertmaster) is how pieceParts, and so the memberPart
 *  guard, knows to hand them every string book; the page also names it. */
export const MEMBER_PERSON_KEYS = ['name', 'preferredName', 'instrument', 'doubles', 'section', 'seat', 'ensembleIds', 'status', 'concertmaster'] as const;
/** Their own contact details, which they may change themselves (#my-profile). Never more: no W-9 status, no emergency
 *  contact, no address waiting from the sheet. */
export const MEMBER_CONTACT_KEYS = ['email', 'phone', 'address', 'payMethod', 'payHandle'] as const;
/** Contract fields. Not `notes` (internal), not `updatedBy` and friends. */
export const MEMBER_CONTRACT_KEYS = [
  'personnelId', 'personnelName', 'category', 'position', 'section', 'seat', 'ensembleIds', 'eventIds',
  'startDate', 'endDate', 'season', 'baseRateCents', 'baseRateBasis', 'baseRateQuantity', 'lineItems',
  'termsText', 'status', 'signedAt', 'countersignedAt',
] as const;
/** Each of a contract's `lineItems`, field by field (ContractLineItem): nothing else on a line reaches the player. */
export const MEMBER_LINE_ITEM_KEYS = ['id', 'type', 'label', 'amountCents', 'basis', 'quantity'] as const;
/** Payment fields. Not `note` (internal). */
export const MEMBER_PAYMENT_KEYS = ['contractId', 'amountCents', 'paidOn', 'method', 'reference'] as const;
/** A Draft was never sent: the player never sees it. */
export const MEMBER_CONTRACT_STATUSES = ['Sent', 'Signed', 'Countersigned', 'Void'];

/**
 * The `code` on the member functions' one answer that a player's place on the
 * roster has ended (#roster-ended). The player page deletes its saved parts
 * on this code and on nothing else: never on a 403 alone.
 */
export const ROSTER_ENDED = 'roster-ended';

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

function pick(d: Doc, keys: readonly string[]): Doc {
  const out: Doc = {};
  for (const k of keys) if (d[k] !== undefined) out[k] = d[k];
  return out;
}

/** One extra seat a player doubles on, on one concert (#doubling): their own
 *  `concertPersonnel/{eventId}.doubles` entries and nothing else of that doc
 *  (never `saidYes`, `sections` or anyone else's seat). */
export const MEMBER_SEAT_KEYS = ['eventId', 'section', 'seat', 'principal'] as const;
export interface MemberSeat { eventId: string; section: string; seat?: number; principal?: true }

/** The player's roster row on one concert where it differs from the roster: a
 *  chair for that concert only (#concert-chair, `withConcertChairs`) or a
 *  principal mark (#section-principal, `withPrincipals`). `section` only when
 *  the concert seats them in another section, its seat there (absent = none),
 *  and `principal` when they lead their section. Absent = as on the roster.
 *  Never who else leads or sits where. */
export const MEMBER_CHAIR_KEYS = ['eventId', 'section', 'seat', 'principal'] as const;
export interface MemberChair { eventId: string; section?: string; seat?: number; principal?: true }

/** A part change on one concert (#part-assignment), as the player sees it:
 *  whether that part is theirs on that piece now. Never who else holds it. */
export const MEMBER_PART_CHANGE_KEYS = ['eventId', 'pieceId', 'label', 'mine'] as const;
export interface MemberPartChange { eventId: string; pieceId: string; label: string; mine: boolean }

export interface MemberView {
  personnelId: string;
  person: Doc | null;
  contact: Doc;
  contracts: Doc[];
  payments: Doc[];
  /** Absent from a function deployed before #doubling: read it as `[]`. */
  seats?: MemberSeat[];
  /** Absent from a function deployed before #part-assignment: read it as `[]`. */
  partChanges?: MemberPartChange[];
  /** Absent from a function deployed before #section-principal: read it as `[]`. */
  chairs?: MemberChair[];
  /** The calls the player is marked Excused from on the roll (#time-off-mark):
   *  event ids only, never who marked it or when. Approving time off writes
   *  that mark, so the call can say "Time off approved". Absent from a
   *  function deployed before it: read it as `[]`. */
  excused?: string[];
  /** A principal's own section on the concerts they lead (#principal-assign,
   *  src/shared/sectionLead.ts): who that concert seats in it and its part
   *  changes there. memberHome adds it; memberView never does, so the staff
   *  Player view has none. Absent: not a principal, or an older function. */
  sections?: import('./sectionLead.ts').MemberSection[];
}

/** A player's seats on one concert, from their own view: the roster row (moved
 *  by a principal mark when `chairs` says so) and their extra seats there. */
export function concertSeats(
  person: PlayerSeat | null | undefined, view: Pick<MemberView, 'seats' | 'chairs'> | null | undefined, eventId: string,
): PlayerSeat[] {
  const chair = view?.chairs?.find(c => c.eventId === eventId);
  let me = person;
  if (person && chair) {
    const { seat: _usual, ...rest } = person;
    me = { ...rest, ...(chair.section ? { section: chair.section } : {}), ...(chair.seat != null ? { seat: chair.seat } : {}) };
  }
  return playerSeats(me, (view?.seats ?? []).filter(s => s.eventId === eventId));
}

/**
 * The player's view. Every list is filtered to `personnelId` AGAIN here, so a
 * caller that passed too much still hands back only this person's rows.
 * Payments are kept only against contracts the player can see.
 */
export function memberView(
  personnelId: string,
  person: Doc | undefined,
  contact: Doc | undefined,
  contracts: { id: string; data: Doc }[],
  payments: { id: string; data: Doc }[],
  concerts: { id: string; data: Doc }[] = [],
  /** Roster rows of the concerts' principals (#section-principal), so a player
   *  moved out of chair 1 can be given the principal's usual seat. Only the
   *  principals' section and seat are read; nothing else reaches the view. */
  roster: { id: string; data: Doc }[] = [],
  /** Roll marks (`serviceAttendance`). Only this player's Excused ones are
   *  read, and only their event id reaches the view. */
  marks: { id: string; data: Doc }[] = [],
): MemberView {
  const mine = contracts.filter(c => c.data.personnelId === personnelId
    && MEMBER_CONTRACT_STATUSES.includes(String(c.data.status)));
  const shown = new Set(mine.map(c => c.id));
  const list = (v: unknown): Doc[] => (Array.isArray(v) ? v : []).filter((d): d is Doc => !!d && typeof d === 'object');
  const me = person ? { section: str(person.section), instrument: str(person.instrument), seat: typeof person.seat === 'number' ? person.seat : undefined } : null;
  const seatOf = (d: Doc) => (typeof d.seat === 'number' ? d.seat : undefined);
  const seats: MemberSeat[] = [];
  const chairs: MemberChair[] = [];
  const partChanges: MemberPartChange[] = [];
  for (const c of concerts) {
    const doubles = list(c.data.doubles).filter(d => typeof d.personnelId === 'string' && typeof d.section === 'string')
      .map(d => ({ personnelId: d.personnelId as string, section: d.section as string, seat: seatOf(d) }));
    const principals = list(c.data.principals).filter(x => typeof x.section === 'string' && typeof x.personnelId === 'string') as unknown as Principal[];
    const onlyHere = list(c.data.chairs).filter(d => typeof d.personnelId === 'string' && typeof d.section === 'string')
      .map(d => ({ personnelId: d.personnelId as string, section: d.section as string, seat: seatOf(d) }));
    // A principal's usual seat is needed only to seat whoever they move out of chair 1.
    const others = roster.filter(r => r.id !== personnelId && principals.some(x => x.personnelId === r.id))
      .map(r => ({ id: r.id, section: str(r.data.section), seat: seatOf(r.data) }));
    const lead = withPrincipals(withConcertChairs([...(me ? [{ id: personnelId, section: me.section, seat: me.seat }] : []), ...others], onlyHere), doubles, principals);
    const row = me ? lead.people[0] : undefined;
    if (row && (row.seat !== me?.seat || row.section !== me?.section || row.principal)) {
      chairs.push(pick({ eventId: c.id, section: row.section !== me?.section ? row.section : undefined, seat: row.seat, principal: row.principal }, MEMBER_CHAIR_KEYS) as unknown as MemberChair);
    }
    // One seat per section, as the staff screen counts chairs (seatRows): an
    // extra seat in the player's own section, or a second in one section,
    // adds no seat. Chairs only: pay (each extra seat's fee, sheetPush) and
    // the equipment tally count every extra seat as before.
    const sat = new Set(me ? [sectionKey(me.section)] : []);
    for (const d of lead.doubles) if (d.personnelId === personnelId && !sat.has(sectionKey(d.section))) {
      sat.add(sectionKey(d.section));
      seats.push(pick({ eventId: c.id, section: d.section, seat: d.seat, principal: d.principal }, MEMBER_SEAT_KEYS) as unknown as MemberSeat);
    }
    // A change reaches the player only when it touches them: the part is theirs
    // now, or it is one of their usual parts on that concert (and so taken away).
    const mySeats = concertSeats(me, { seats, chairs }, c.id);
    for (const h of list(c.data.partHolders)) {
      const { pieceId, label, personnelIds } = h;
      if (typeof pieceId !== 'string' || typeof label !== 'string' || !Array.isArray(personnelIds)) continue;
      const ch = { eventId: c.id, pieceId, label, mine: personnelIds.includes(personnelId) };
      if (ch.mine || mySeats.some(x => partIsMine({ label }, x))) partChanges.push(ch);
    }
  }
  return {
    personnelId,
    person: person ? pick(person, MEMBER_PERSON_KEYS) : null,
    contact: contact ? pick(contact, MEMBER_CONTACT_KEYS) : {},
    contracts: mine.map(c => {
      const k: Doc = { id: c.id, ...pick(c.data, MEMBER_CONTRACT_KEYS) };
      if (k.lineItems !== undefined) k.lineItems = !Array.isArray(k.lineItems) ? [] : (k.lineItems as unknown[]).map(l => pick(l && typeof l === 'object' ? l as Doc : {}, MEMBER_LINE_ITEM_KEYS));
      return k;
    }),
    payments: payments
      .filter(p => p.data.personnelId === personnelId && shown.has(String(p.data.contractId)))
      .map(p => ({ id: p.id, ...pick(p.data, MEMBER_PAYMENT_KEYS) })),
    seats,
    partChanges,
    chairs,
    excused: marks
      .filter(m => m.data.personnelId === personnelId && m.data.status === 'Excused' && typeof m.data.eventId === 'string')
      .map(m => m.data.eventId as string),
  };
}

/**
 * Is this library part the player's? (#member-sign-in) Matches a part's label
 * from the Bottega manifest ("Violins I", "Basses", "Flute 2", "Horn 3-4")
 * to the player's section/instrument and seat. Plural "s" is dropped, roman
 * numerals become numbers, and a numbered part must agree with the
 * section's number (Violin II) or, for winds and brass, the seat (Flute 2).
 * A score is nobody's chair: it is shown to staff, not here.
 *
 * The instrument is matched WHOLE, by the school's own rule
 * (`namesInstrument`, src/shared/instrumentName.ts): one shared word is not
 * enough (the review, 2026-12: "Horn in F 1" reached the first clarinet,
 * "Alto Flute" the alto sax, "Bass Flute" the double bass). So:
 * - a key is no instrument: "Horn in F", "Trumpet in C", "B♭ Clarinet";
 * - a two-word instrument is its own (Grant, 2026-12-08: Nessun dorma's
 *   "Bass Trombone (Tuba)" went to every bassist and every trombonist):
 *   Bass Trombone is neither a bass nor a trombone, nor English Horn a horn,
 *   Alto Flute a flute, Piccolo Trumpet a trumpet or Contrabassoon a bassoon;
 * - a number, a bracket or a mark ends a name, so the two instruments of
 *   "Flute 2 / Piccolo" are never read as one;
 * - a bracket on a NUMBERED book names what that chair doubles ("Flute 2
 *   (Clarinet)" is the second flute's, never a clarinetist's); on an
 *   unnumbered one, what else plays it or what it holds: "Bass Trombone
 *   (Tuba)" is the bass trombonist's and the tuba's.
 *
 * ponytail: word match, not a part-name dictionary. "Cor anglais" vs "English
 * horn", or a Clarinet in E♭ vs a B♭ clarinetist, are not told apart; give
 * those players their part by hand (a part change) until a real alias list
 * exists.
 */
const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4' };
/** A key ("in F", "B♭", "E-flat") names no instrument; nor do "and" ("Cello and
 *  Bass" is two), "solo" (read apart) or a lone letter ("S.D., B.D." in a
 *  percussion book: an "s" would end "bass"). */
const NOT_A_NAME = /^(?:in|[a-z]|[a-g]b|flat|sharp|and|solo|soloist)$/;
/** Two letters that name an instrument ("Ob./E.H.", "S.D., B.D."). Any other
 *  pair is two lone letters, and names nothing. */
const LETTERS: Record<string, string> = { eh: 'english horn', sd: 'snare drum', bd: 'bass drum' };
/** Short instrument names on parts ("Vln 1", "Fl. 2", "Hns. 3-4"), read as the
 *  instrument, here only: the school's `namesInstrument` never sees them. "Eng"
 *  is here so "Eng Hn" stays an English horn's, never a horn's, and "Picc" so
 *  "Picc Tpt" is a piccolo trumpet's and "Picc Fl" a piccolo's. "Eb Cl" is a
 *  clarinet's, as "Clarinet in Eb" is: a key is no instrument (#288), which is
 *  also why "Db" is never a double bass ("Trumpet in Db"). */
const SHORT: Record<string, string> = {
  vln: 'violin', vl: 'violin', vn: 'violin', vla: 'viola', vc: 'cello', vcl: 'cello', vlc: 'cello', celli: 'cello', cb: 'bass',
  fl: 'flute', ob: 'oboe', cl: 'clarinet', clar: 'clarinet', bsn: 'bassoon', cbsn: 'contrabassoon', cbn: 'contrabassoon', sax: 'saxophone',
  hn: 'horn', hrn: 'horn', tpt: 'trumpet', trp: 'trumpet', trpt: 'trumpet', tbn: 'trombone', trb: 'trombone', trbn: 'trombone', tromb: 'trombone',
  perc: 'percussion', timp: 'timpani', tymp: 'timpani', glock: 'glockenspiel', xyl: 'xylophone', xylo: 'xylophone', vib: 'vibraphone', vibe: 'vibraphone',
  cym: 'cymbal', dr: 'drum', sn: 'snare', tba: 'tuba', hp: 'harp', kbd: 'keyboard', pno: 'piano', cel: 'celesta',
  eng: 'english', picc: 'piccolo', pic: 'piccolo', alt: 'alto', bs: 'bass', bari: 'baritone', sop: 'soprano', ten: 'tenor',
};
/** A kind written after the instrument ("Cl. Bass", "Clarinet, Bass", "Fl.
 *  Alto", "Sax Alto") is read before it, so a bass clarinet book never reaches
 *  a bassist. Only when the kind ends the name (a number, a mark, "in" or the
 *  end follows), so "Trumpet, Tenor Trombone" stays two instruments. Not across
 *  a bracket or a slash: "Flute (Alto)" and "Vc. / Cb." keep their own reading.
 *  The instruments are read from SHORT, so every short name of one is here.
 *  Built on first use: a call at module level would land in the school's bundle. */
let kindAfter: RegExp | undefined;
function kindAfterRe(): RegExp {
  const takesKind = ['flute', 'clarinet', 'trombone', 'trumpet', 'saxophone'];
  return kindAfter ??= new RegExp(`\\b(${[...takesKind, ...Object.keys(SHORT).filter(k => takesKind.includes(SHORT[k]))].join('|')})`
    + '(?:\\.\\s*|,\\s*|\\s+)(alto|tenor|ten|bass|soprano|sop|baritone|bari)\\b\\.?(?=\\s*(?:$|[^a-z\\s]|in\\b))', 'g');
}
/** Words, as written, that say which kind of the next instrument: a full stop
 *  after one joins the two ("Picc. Tpt.", "Eng. Hn.", "Bass. Cl."). After any
 *  other word a full stop parts two names ("Tbn. Tuba" is both players'). */
const KIND = /^(?:pic|picc(?:olo)?|alt|alto|ten(?:or)?|eng(?:lish)?|bs|bass|bari(?:tone)?|sop(?:rano)?|sn|snare)$/;
/** A label or seat as the matcher reads it: its words, its numbers, its text
 *  for `namesInstrument` (a number, a key or any mark but a space becomes " / ";
 *  a double bass is a bass, as "Electric Bass" and "Basses" are; a celesta and
 *  a piano are the keyboard player's), and the instrument names that text holds. */
function readLabel(s: string): { words: string[]; nums: string[]; text: string; names: string[] } {
  const words: string[] = [];
  let mark = ''; // what stands between the last word and this one
  let raw = ''; // the last word as written
  // Accents fold away first: "Violín I" is "Violin I", never "viol" and "n".
  const text = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\b([a-z])\.\s?([a-z])\b\.?/g, (m, a: string, b: string) => LETTERS[a + b] ?? m)
    // "Bar" is a baritone only before a sax: "Bars 1-20" is a passage.
    .replace(/\bbar\b\.?\s*(?=sax)/g, 'baritone ')
    // A double bassoon is a contrabassoon: "Dbl. Bsn." is no bassoonist's.
    .replace(/\bdbl\.?\s*(?:bsn|bassoon)\b\.?/g, 'contrabassoon')
    .replace(kindAfterRe(), '$2 $1')
    .replace(/[a-z0-9]+|[^a-z0-9]+/g, t => {
    if (!/^[a-z0-9]/.test(t)) { mark = t; return /^\s+$/.test(t) || (/^\.\s*$/.test(t) && KIND.test(raw)) ? ' ' : ' / '; }
    raw = t;
    let w = ROMAN[t] ?? (/^[a-z]+sses$/.test(t) ? t.slice(0, -2) : /^[a-z]{3,}s$/.test(t) && !t.endsWith('ss') ? t.slice(0, -1) : t);
    const short = SHORT[w] ?? SHORT[w.replace(/s$/, '')] ?? SHORT[t.replace(/es$/, '')]; // "Saxes"
    // A letter and a full stop before a short name say which kind ("B. Cl.",
    // "A. Fl.", "E. Hn."): it is not read, so the book reaches no one rather
    // than the wrong player. "Bass Cl" and "Picc. Tpt." are read (PAIRED).
    if (short && !(/^\.\s*$/.test(mark) && /^[a-z]$/.test(words[words.length - 1] ?? ''))) w = short;
    words.push(w);
    return /^\d+$/.test(w) || NOT_A_NAME.test(w) ? ' / ' : w;
  }).replace(/\s+/g, ' ').replace(/\bdouble bass\b/g, 'bass').replace(/\b(?:contra|double) bassoon\b/g, 'contrabassoon')
    .replace(/\b(?:celesta|piano)\b/g, 'keyboard').replace(/\bpiccolo flute\b/g, 'piccolo')
    // An alto clarinet is its own instrument, here only (the school's PAIRED
    // lacks it): one word with no "clarinet" in it, so no clarinetist reads it.
    .replace(/\balto clarinet\b/g, 'altoclar')
    // So is each saxophone, whatever its kind ("Alto", "Bari", "C Melody"): it
    // never reaches a tenor player in a "Saxophone" section. "saxo", never
    // "sax": "A. Sax." would end in it.
    .replace(/\b([a-z]+) saxophone\b/g, '$1saxo')
    // A kind listed beside a saxophone is one too: "Alto/Tenor Sax", "Sax Alto & Tenor".
    .replace(/\b(alto|tenor|soprano|baritone)(?=(?:(?:\s*\/\s*)+(?:alto|tenor|soprano|baritone))*(?:\s*\/\s*)+[a-z]+saxo\b)/g, '$1saxo')
    .replace(/saxo(?:(?:\s*\/\s*)+(?:alto|tenor|soprano|baritone)\b)+/g, m => m.replace(/\b(alto|tenor|soprano|baritone)\b/g, '$1saxo'));
  return { words, nums: words.filter(w => /^\d+$/.test(w)), text, names: text.split('/').map(x => x.trim()).filter(Boolean) };
}
type Label = ReturnType<typeof readLabel>;
export function partIsMine(
  part: { label: string; role?: string },
  me: { section?: string; instrument?: string; seat?: number },
): boolean {
  if (part.role === 'score') return false;
  const brackets = /\([^)]*\)|\[[^\]]*\]/g;
  const whole = readLabel(part.label);
  const outside = readLabel(part.label.replace(brackets, ' / '));
  const section = readLabel(me.section || ''), instrument = readLabel(me.instrument || '');
  // A soloist's book is not the section's: "Solo Violin" goes only to a
  // player whose section or instrument says solo (or soloist).
  const solo = (ws: string[]) => ws.some(w => w === 'solo' || w === 'soloist');
  if (solo(whole.words) && !solo([...section.words, ...instrument.words])) return false;
  const mine = [...section.names, ...instrument.names];
  // A sax part that names no kind ("Sax", "Saxophone") is every saxophonist's.
  const named = (l: Label) => (l.names.includes('saxophone') && mine.some(n => /saxo(?:phone)?$/.test(n)))
    || mine.some(n => namesInstrument(l.text, n) || l.names.some(x => namesInstrument(n, x)));
  // "Horn 3-4" names two seats; any one of them is enough.
  const sectionNums = me.section ? section.nums : instrument.nums;
  const seated = (nums: string[]) => !nums.length
    || (sectionNums.length ? sectionNums.some(n => nums.includes(n)) : me.seat != null && nums.includes(String(me.seat)));
  // Numbered: the chair, its brackets only what it doubles.
  if (outside.nums.length) return named(outside) && seated(outside.nums);
  // Unnumbered: all of it, a bracket's number held to the names beside it
  // ("Tuba (Tbn. 3)" is the tuba's and the third trombone's).
  if (named(outside)) return true;
  const inside = readLabel((part.label.match(brackets) ?? []).join(' / '));
  return named(inside) && seated(inside.nums);
}

/**
 * A string book (#concertmaster): a part some violin, viola, cello or bass
 * chair reads as its own by `partIsMine`, whatever chair number it names. So
 * it is exactly what the plain rule would hand ANY string player: never a
 * score or a soloist's book, and never a Bass Trombone, Bass Clarinet or
 * Contrabassoon book (`namesInstrument` reads those as their own instruments).
 */
const STRINGS = ['violin', 'viola', 'cello', 'bass'];
export function isStringBook(part: { label: string; role?: string }): boolean {
  const seats = [undefined, ...readLabel(part.label).nums.map(Number)];
  return STRINGS.some(instrument => seats.some(seat => partIsMine(part, { instrument, seat })));
}

/**
 * A book of one section (#reader-layers; Grant, 2026-12-14: a principal has
 * "the parts of that section alone"): a part SOME chair of that section reads
 * as its own by `partIsMine`, whatever chair number it names. `led` is a seat
 * the principal leads (its section, or its instrument on a row with no
 * section); the seat number on it is ignored. So Flute 1 and Flute 2 are the
 * flute section's, Piccolo is not, and Violins II is never Violin I's. Never
 * a score or a soloist's book.
 */
export function isSectionBook(part: { label: string; role?: string }, led: { section?: string; instrument?: string }): boolean {
  if (!led.section?.trim() && !led.instrument?.trim()) return false;
  const seats = [undefined, ...readLabel(part.label).nums.map(Number)];
  // The section alone where there is one: a violinist who leads the violas for a concert leads no violin book (security review, 2026-12-14).
  const by = led.section?.trim() ? { section: led.section } : { instrument: led.instrument };
  return seats.some(seat => partIsMine(part, { ...by, seat }));
}

/** A player's chair on one concert only (#concert-chair; Grant, 2026-12-11):
 *  `concertPersonnel/{eventId}.chairs`, at most one per player. Staff seat a
 *  roster player in a section for one concert and their standing seat stays. */
export interface ConcertChair { personnelId: string; section: string; seat?: number }

/**
 * The roster rows as one concert seats them: a player with a chair there
 * takes its section and seat (no seat = none), everyone else is as on the
 * roster. The ONE answer, applied BEFORE `withPrincipals` everywhere it is
 * (the section cards, the Parts tab, the staff card, memberView and so the
 * player's page and memberPart). Returns copies; never the roster.
 */
export function withConcertChairs<P extends { id: string; section?: string; seat?: number }>(people: P[], chairs: ConcertChair[] = []): P[] {
  return people.map(p => {
    const c = chairs.find(x => x.personnelId === p.id);
    if (!c) return p;
    const moved = { ...p, section: c.section };
    if (c.seat != null) moved.seat = c.seat;
    else delete moved.seat;
    return moved;
  });
}

/** A section's principal on one concert (#section-principal):
 *  `concertPersonnel/{eventId}.principals`, at most one per section. */
export interface Principal { section: string; personnelId: string }

const secKey = (s?: string) => (s ?? '').trim().toLowerCase();

/**
 * The seats on one concert once its principals take chair 1 (#section-principal,
 * Grant 2026-12-08: "principal = chair 1"). The ONE answer, for the section
 * cards, the Parts tab, the staff card and the player's own page: a section's
 * principal sits in seat 1, and whoever usually sits in seat 1 takes the
 * principal's usual seat. Everyone else is as on the roster. A principal's row
 * is their roster row when their roster section is that section, else their
 * extra seat there; a principal with no row in the section changes nothing.
 * Returns copies, `principal: true` on the principal's row; never the roster.
 */
export function withPrincipals<
  P extends { id: string; section?: string; seat?: number },
  D extends { personnelId: string; section: string; seat?: number },
>(people: P[], doubles: D[], principals: Principal[] = []): { people: (P & { principal?: true })[]; doubles: (D & { principal?: true })[] } {
  const rows = [
    ...people.map(p => ({ id: p.id, section: p.section, seat: p.seat, isDouble: false })),
    ...doubles.map(d => ({ id: d.personnelId, section: d.section, seat: d.seat, isDouble: true })),
  ];
  const moved = new Map<string, { seat?: number; principal?: true }>();
  const at = (id: string, isDouble: boolean, section?: string) => `${isDouble ? 'd' : 'p'}|${id}|${secKey(section)}`;
  for (const pr of principals) {
    const inSec = rows.filter(r => secKey(r.section) === secKey(pr.section) && secKey(pr.section));
    const mine = inSec.find(r => r.id === pr.personnelId && !r.isDouble) ?? inSec.find(r => r.id === pr.personnelId);
    if (!mine) continue;
    if (mine.seat !== 1) for (const r of inSec) if (r.seat === 1 && r.id !== pr.personnelId) moved.set(at(r.id, r.isDouble, r.section), { seat: mine.seat });
    moved.set(at(mine.id, mine.isDouble, mine.section), { seat: 1, principal: true });
  }
  const apply = <T extends { seat?: number }>(row: T, k: string): T & { principal?: true } => {
    const m = moved.get(k);
    if (!m) return row;
    const { seat: _old, ...rest } = row;
    return { ...rest, ...(m.seat != null ? { seat: m.seat } : {}), ...(m.principal ? { principal: true as const } : {}) } as T & { principal?: true };
  };
  return {
    people: people.map(p => apply(p, at(p.id, false, p.section))),
    doubles: doubles.map(d => apply(d, at(d.personnelId, true, d.section))),
  };
}

/** One of a player's seats on a concert: their roster row, or a section they double in. */
export type PlayerSeat = { section?: string; instrument?: string; seat?: number };

/**
 * A player's seats on one concert: the roster row first (as is, so callers can
 * tell it apart by identity), then each extra seat. An extra seat carries no
 * instrument: a flutist doubling on Piccolo, seat 1, must not pick up Flute 1.
 */
export function playerSeats(person: PlayerSeat | null | undefined, doubles: { section: string; seat?: number }[]): PlayerSeat[] {
  return [...(person ? [person] : []), ...doubles.map(d => ({ section: d.section, seat: d.seat }))];
}

/**
 * The ONE answer to which parts of a piece a player gets (#doubling,
 * #part-assignment): each part once. `changes` are this piece's part changes
 * on this concert, as `{ label, mine }`; a part with a change goes by the
 * change alone (`assigned` when it is theirs that way), every other part by
 * the first of their seats it matches. The player's page, the staff player
 * card and the Parts view all ask this, so they cannot disagree. With only the
 * roster seat and no changes it is exactly `partIsMine`.
 *
 * `concertmaster` (#concertmaster, a standing mark on the roster row): every
 * other string book of the piece comes too, marked `bowing`, because the
 * concertmaster bows every string part. A part change never takes one away:
 * it says who PLAYS a part, and bowing is not playing.
 *
 * `led` (#reader-layers; Grant, 2026-12-14): the seats this player LEADS as a
 * section's principal on this concert. Every other book of such a section
 * comes too, marked `bowing` as well: a book to mark for the section, not to
 * play (`isSectionBook`). The page names it by what it is for.
 */
export function partsForPlayer<P extends { label: string; role?: string }>(
  parts: P[], seats: PlayerSeat[], changes: { label: string; mine: boolean }[] = [], concertmaster = false,
  led: readonly PlayerSeat[] = [],
): { part: P; seat?: PlayerSeat; assigned?: true; bowing?: true }[] {
  return parts.flatMap((part): { part: P; seat?: PlayerSeat; assigned?: true; bowing?: true }[] => {
    if (part.role === 'score') return [];
    const held = partChairs(part.label).map(chair => chairHeld(part.label, chair, seats, changes)).filter(x => x != null);
    const bySeat = held.find(x => x.seat);
    return bySeat ? [{ part, seat: bySeat.seat }] : held.length ? [{ part, assigned: true as const }]
      : (concertmaster && isStringBook(part)) || led.some(s => isSectionBook(part, s)) ? [{ part, bowing: true as const }] : [];
  });
}

/**
 * The seats a player LEADS on one concert (#section-principal): the roster
 * seat when the principal mark is on it, and each extra seat marked
 * principal. A second seat they only fill (a principal oboe who also covers
 * English horn) leads nothing.
 */
export function ledSeats(
  me: PlayerSeat | null, view: Pick<MemberView, 'seats' | 'chairs'>, eventId: string,
): PlayerSeat[] {
  return [
    ...((view.chairs ?? []).some(c => c.eventId === eventId && c.principal === true) ? concertSeats(me, { chairs: view.chairs, seats: [] }, eventId) : []),
    ...concertSeats(null, { seats: (view.seats ?? []).filter(s => s.principal === true) }, eventId),
  ];
}

/**
 * The chairs one part FILE carries (#parts-per-chair): "Flute 1-2" is Flute 1
 * and Flute 2, "Horn 1-2-3" three horns, "Horn 1-3" Horn 1 and Horn 3 (every
 * number is a chair; no AISO label uses a range), "Oboe 1 & 2" two oboes. A label with
 * one number or none is one chair, itself ("Violins I", "Harp"), so strings
 * stay one row. A part change is stored per CHAIR; one stored under the file's
 * own label (before chairs existed) still applies to every chair of that file
 * that has no change of its own.
 *
 * Numbers only: an unnumbered book that carries two chairs gets relabelled
 * "… 1-2" in the library, never a Hub-side override (agreed 2026-12-08).
 */
export function partChairs(label: string): string[] {
  const m = /\d+(?:\s*(?:[-–&,/+]|and)\s*\d+)+/.exec(label);
  if (!m) return [label];
  // A hyphen is a LIST, never a range (Copista's convention): "Horn 1-3" is Horn 1 and Horn 3.
  return [...new Set(m[0].match(/\d+/g) ?? [])].map(x => label.slice(0, m.index) + x + label.slice(m.index + m[0].length));
}

/**
 * Does this player hold this chair of this file? A change for the chair goes
 * first, then a change for the whole file, then their seats. `null` = no;
 * `{ seat }` = theirs as usual; `{}` = theirs by a change.
 */
export function chairHeld(
  file: string, chair: string, seats: PlayerSeat[], changes: { label: string; mine: boolean }[] = [],
): { seat?: PlayerSeat } | null {
  const own = changes.filter(x => x.label === chair);
  const c = own.length ? own : changes.filter(x => x.label === file);
  if (c.length) return c.some(x => x.mine) ? {} : null;
  const seat = seats.find(s => partIsMine({ label: chair }, s));
  return seat ? { seat } : null;
}

/** A call as the parts rule reads it: a CalendarEvent, or an `events` doc. */
/** `podium`: a podium contract of theirs calls them to it (`withPodium`): they conduct it, and get its scores. */
export type PartCall = { id: string; type?: string; status?: string; pieceIds?: unknown; podium?: boolean };

/** The org's date and "HH:MM", in its own timezone: the ONE clock of the
 *  player page and the memberPart guard (#parts-guard), so a phone in another
 *  zone, or the function in UTC, agrees on which calls are still to come. */
export function orgClock(timeZone: string, at: Date = new Date()): { today: string; now: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at);
  const v = (t: string) => parts.find(x => x.type === t)?.value ?? '';
  return { today: `${v('year')}-${v('month')}-${v('day')}`, now: `${v('hour')}:${v('minute')}` };
}

/** Over already: today, and its end (or its start, with no end) is behind the
 *  clock (orgClock's `now`). A call with no time stays all day. The page drops
 *  such a call (callPlan) and the guard serves nothing for it. */
export const isOver = (e: { date: string; startTime?: string; endTime?: string }, today: string, now: string) =>
  e.date === today && !!(e.endTime || e.startTime) && (e.endTime || e.startTime)! <= now;

/**
 * A contract write no person made in the Hub: a pass of the personnel sheet
 * (sheetPush) or the Hub's own automatic write (a removed extra seat's
 * doubling fee set to 0) stamps `mailQuietAt` with that write's `updatedAt`.
 * Any later write moves `updatedAt`, so the stamp never silences a person.
 */
export const quietWrite = (d: Doc) => typeof d.mailQuietAt === 'number' && d.mailQuietAt === d.updatedAt;

/** What a contract email says happened. */
export type ContractNotice = 'ready' | 'updated' | 'withdrawn';

/**
 * Does this contract write tell the player something (#contract-mail)? Only a
 * change a person makes in the Hub does (never a `quietWrite`): 'ready' when it
 * becomes Sent (or is made Sent), 'updated' when a Sent contract changes in a
 * field the player's page shows (MEMBER_CONTRACT_KEYS, so a staff note or a
 * stamp is no change), 'withdrawn' when a contract the player was sent (Sent,
 * Signed or Countersigned) is voided, else null. Signing and countersigning
 * are not a notice: the player did the first, and the page shows both. The
 * ONE answer for the contract email.
 */
export function contractNotice(before: Doc | undefined, after: Doc | undefined): ContractNotice | null {
  if (!after || quietWrite(after)) return null;
  if (after.status === 'Void') return ['Sent', 'Signed', 'Countersigned'].includes(String(before?.status)) ? 'withdrawn' : null;
  if (after.status !== 'Sent') return null;
  if (before?.status !== 'Sent') return 'ready';
  const moved = MEMBER_CONTRACT_KEYS.some(k => k !== 'status' && JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
  return moved ? 'updated' : null;
}

const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * What a contract is for, in words a notice can name: its first concert ("New
 * Year's Concert, Sun, Jan 3", "and 1 more" after it), else its first call,
 * else the season. `events` are the calendar docs its `eventIds` name; one
 * not found is skipped. Never an amount.
 */
export function contractLabel(c: Doc, events: readonly { id: string; type?: unknown; title?: unknown; date?: unknown }[]): string {
  const ids = Array.isArray(c.eventIds) ? c.eventIds.map(String) : [];
  const named = events.filter(e => ids.includes(e.id) && typeof e.date === 'string')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const concerts = named.filter(e => e.type === 'Concert');
  const list = concerts.length ? concerts : named;
  if (list.length) {
    const e = list[0];
    const what = str(e.title)?.trim() || (concerts.length ? 'the concert' : str(e.type) || 'your call');
    return `${what}, ${shortDay(String(e.date))}${list.length > 1 ? ` and ${list.length - 1} more` : ''}`;
  }
  if (ids.length) return 'your calls';
  const season = str(c.season)?.trim();
  return season ? `the ${season} season` : 'the season';
}

/** The line Mark sent posts in the player's office thread (#contract-mail). */
export const contractReadyLine = (what: string) =>
  `Your contract for ${what} is ready. Read it under Contract and pay on your page, and accept it there.`;

/** The last day the player page looks ahead to for calls (MemberApp's events
 *  window, `today` to this), and so the last a part is served for. */
export function callsUntil(today: string): string {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 180);
  return d.toISOString().slice(0, 10);
}

/**
 * The parts of one piece a player gets (#parts-guard): the ONE answer for the
 * player page's "My parts" and the `memberPart` guard (partAllowed), so the
 * page never lists a part the guard refuses and the guard never serves one the
 * page does not list. `calls` are the services the player is CALLED to
 * (`calledIds`, given the events, so a concert's rehearsals count) from today
 * on; a cancelled one gives nothing. A piece is on a call when EITHER side
 * links them (its `eventIds`, or the call's program `pieceIds`), as the
 * Program section reads it (`concertPieces`); a piece on no call gives nothing.
 *
 * Each called CONCERT the piece is on is asked on its own, with that concert's
 * seats, principals and part changes (a part change governs one part on one
 * piece at THAT concert), and a part is theirs when it is theirs on any of
 * them. A rehearsal carries no principal mark, and would hand chair 1 back to
 * the usual player, so rehearsals count only for a piece on no called concert:
 * each by the roster seat and its own changes.
 *
 * A concertmaster (`person.concertmaster`, #concertmaster) also gets every
 * string book of a piece on their calls, marked `bowing` (partsForPlayer).
 * The page lists those for bowing and leaves them out of the concert's part
 * book, which is what they play from; the guard serves them all.
 *
 * A section's principal on a called concert (#reader-layers; Grant,
 * 2026-12-14) gets every book of the section they lead the same way, to mark
 * its Section layer: the principal flute also opens Flute 2.
 *
 * A score is nobody's chair. The conductor (#conductor-scores; Grant,
 * 2026-12-14) gets every score of a piece on a call their podium contract
 * covers (`podium`, set by withPodium): their page lists the scores, their
 * concert book is every score in program order, and the guard serves them.
 *
 * Every other player called to the piece gets its scores to STUDY
 * (#study-scores; Grant, 2026-12-19: view it any time, never print or
 * download it), marked `study`. Same calls, so the same window as their
 * parts: a live contract that calls them, until the last such call is over.
 * The guard serves it like a part; the page opens it in the reader view only
 * and never keeps it, puts it in a book or hands it over.
 */
export function pieceParts<P extends { label: string; role?: string }>(
  view: Pick<MemberView, 'person' | 'seats' | 'partChanges' | 'chairs'> | null | undefined,
  piece: { id: string; eventIds?: unknown; memberParts?: P[] },
  calls: readonly PartCall[],
): { part: P; seat?: PlayerSeat; assigned?: true; bowing?: true; study?: true }[] {
  const linked = Array.isArray(piece.eventIds) ? piece.eventIds : [];
  const onCalls = calls.filter(e => e.status !== 'Cancelled'
    && ((Array.isArray(e.pieceIds) && e.pieceIds.includes(piece.id)) || linked.includes(e.id)));
  if (!view || !onCalls.length) return [];
  const p = view.person;
  const me = p ? { section: str(p.section), instrument: str(p.instrument), seat: typeof p.seat === 'number' ? p.seat : undefined } : null;
  const shows = onCalls.filter(e => e.type === 'Concert').map(e => e.id);
  const parts = piece.memberParts ?? [];
  const each = (shows.length ? shows : onCalls.map(e => e.id)).map(id => partsForPlayer(parts,
    shows.length ? concertSeats(me, view, id) : playerSeats(me, []),
    (view.partChanges ?? []).filter(c => c.pieceId === piece.id && c.eventId === id), p?.concertmaster === true,
    shows.length ? ledSeats(me, view, id) : []));
  const conducts = onCalls.some(e => e.podium === true);
  // Each part once: by a seat where one gives it, else by a change, else for bowing.
  return parts.flatMap(part => {
    if (part.role === 'score') return conducts ? [{ part }] : [{ part, study: true as const }];
    const got = each.map(r => r.find(x => x.part === part)).filter(x => x != null);
    return got.length ? [got.find(x => x.seat) ?? got.find(x => !x.bowing) ?? got[0]] : [];
  });
}

/**
 * May this player have this part file? (#parts-guard) The `memberPart`
 * function's one test, so the server hands over exactly what the player's
 * page lists and never another chair's part. Storage itself is staff-only.
 *
 * The path must be one of THIS piece's posted parts, under
 * `members/parts/<pieceId>/` (memberParts is staff-written, so a path pointing
 * anywhere else is refused, not served). Then pieceParts() must give it to
 * them over the calls they are called to. A score is nobody's chair, but a
 * player called to its piece may open it to study (`study`, view only).
 */
export function partAllowed(
  view: Pick<MemberView, 'person' | 'seats' | 'partChanges' | 'chairs'>,
  piece: { id: string; eventIds?: unknown; memberParts?: unknown },
  calls: readonly PartCall[],
  path: string,
): boolean {
  if (!piece.id || piece.id.includes('/') || path.includes('..') || !path.startsWith(`members/parts/${piece.id}/`)) return false;
  const part = (Array.isArray(piece.memberParts) ? piece.memberParts as Doc[] : [])
    .find(p => !!p && p.path === path && typeof p.label === 'string') as { label: string; role?: string } | undefined;
  if (!part) return false;
  return pieceParts(view, { id: piece.id, eventIds: piece.eventIds, memberParts: [part] }, calls).length > 0;
}

/**
 * May this player write the SECTION layer of this part (#reader-layers,
 * docs/reader-layers.md), and until which call? The date of the last call
 * that makes them its writer, or null. The `memberPart` function's one test
 * before it names them on the part's writers list, and the reader's before
 * it offers "Write on: Section", so the two cannot disagree.
 *
 * Who writes a Section layer (Grant, 2026-12-14): "the principal of each
 * section should only have access to the parts of that section alone, with
 * the exception of the concertmaster, who should have access to all of the
 * string parts." The part must be theirs to open at all (partAllowed's own
 * answer). Then:
 * a concertmaster writes every string book on their calls (#concertmaster:
 * they bow every string part); a principal (#section-principal, a mark on
 * one concert) writes every book of the section they lead on that concert
 * (`isSectionBook`), their own part by the roster seat they lead, and no
 * other: not a part that comes from a second seat
 * they only fill, and not another section's part a part change gives them
 * to play. A rehearsal carries no principal mark; it counts through
 * its concert, as in pieceParts.
 */
export function sectionWriterUntil(
  view: Pick<MemberView, 'person' | 'seats' | 'partChanges' | 'chairs'> | null | undefined,
  piece: { id: string; eventIds?: unknown; memberParts?: unknown },
  calls: readonly (PartCall & { date?: unknown })[],
  path: string,
): string | null {
  if (!view || !partAllowed(view, piece, calls, path)) return null;
  const part = (piece.memberParts as Doc[]).find(m => !!m && m.path === path) as { label: string; role?: string };
  const linked = Array.isArray(piece.eventIds) ? piece.eventIds : [];
  const onCalls = calls.filter(e => e.status !== 'Cancelled'
    && ((Array.isArray(e.pieceIds) && e.pieceIds.includes(piece.id)) || linked.includes(e.id)));
  const p = view.person;
  const me = p ? { section: str(p.section), instrument: str(p.instrument), seat: typeof p.seat === 'number' ? p.seat : undefined } : null;
  const led = p?.concertmaster === true && isStringBook(part) ? onCalls : onCalls.filter(e => {
    const seats = e.type === 'Concert' ? ledSeats(me, view, e.id) : [];
    // Their own book too, where the roster names it by instrument and the section by another word (Percussion and
    // Timpani, Flute and Piccolo): the part of the seat they lead, when that seat is their roster seat. A chair
    // into another section, or a part change, adds nothing (security review, 2026-12-14).
    return seats.some(s => isSectionBook(part, s) || (s.section === me?.section && partsForPlayer([part], [s]).length > 0));
  });
  const dates = led.map(e => e.date).filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return dates.at(-1) ?? null;
}
