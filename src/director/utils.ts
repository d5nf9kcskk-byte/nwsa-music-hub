import type { Ensemble, EventType, EventStatus, RepertoirePiece, PiecePartLink, PieceMovement, CalendarEvent, SeatingChart, Student } from './types';
import { dateLocale, fmtDate } from '../shared/dates';
import { scoreOrderRank, lastName } from './scoreOrder';
import { isClassGroup, isMasterClass, isCollegeGroup, isAdultStudent } from './groupKind';
import { plannedAbsenceAppliesToRoll } from './plannedAbsenceScope';
declare const __ORG_PERSONNEL__: boolean;
import { takesAttendance, pieceEnsembleIds, isPublished, isAssignmentOpen, byDueDateOpenFirst, studentHasAssignment } from '../shared/pureRules';

// ── Date helpers (work in local time, store as YYYY-MM-DD) ──────────────────────

export function todayStr(): string {
  const d = new Date();
  return toDateStr(d);
}

export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parse a YYYY-MM-DD string into a local Date (noon avoids DST edge cases). */
export function parseDate(s: string): Date {
  return new Date(s + 'T12:00:00');
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function formatDate(s: string, opts?: Intl.DateTimeFormatOptions): string {
  return fmtDate(parseDate(s), opts ?? {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

/** "15:30" → "3:30 PM" ("3:30 p.m." in Spanish). Empty input returns "". */
export function formatTime(t?: string): string {
  if (!t) return '';
  const [hStr, mStr] = t.split(':');
  let h = Number(hStr);
  const m = mStr ?? '00';
  const es = dateLocale().startsWith('es');
  const ampm = h >= 12 ? (es ? 'p.m.' : 'PM') : (es ? 'a.m.' : 'AM');
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export function formatTimeRange(start?: string, end?: string): string {
  if (!start && !end) return '';
  if (start && end) return `${formatTime(start)} – ${formatTime(end)}`;
  return formatTime(start || end);
}

// Standard NWSA ensemble blocks — one-tap presets for schedule-time entry.
// Values are 24h "HH:MM" strings (the value format of <input type="time">);
// labels are hardcoded to the exact requested copy (12h, en-dash, no AM/PM).
// Choir blocks end/start earlier so bathroom breaks do not overlap instrumental.
export const TIME_BLOCKS = [
  { label: 'Block 1 · 1:10–2:25', start: '13:10', end: '14:25' },
  { label: 'Block 2 · 2:30–3:45', start: '14:30', end: '15:45' },
  { label: 'Choir 1 · 1:10–2:15', start: '13:10', end: '14:15' },
  { label: 'Choir 2 · 2:25–3:45', start: '14:25', end: '15:45' },
] as const;

// ── Music ensembles vs divisions ────────────────────────────────────────────
// Dance / Theater / Visual Arts are school "divisions" — calendar labels only,
// never selectable ensembles. Guard by name so a stray division can't surface
// in an ensemble picker or filter (mirrors the recovered app's migration guard).
const DIVISION_NAMES = new Set(['dance', 'theater', 'theatre', 'visual arts', 'visual']);

export function isDivision(e: Pick<Ensemble, 'name'>): boolean {
  return DIVISION_NAMES.has(e.name.trim().toLowerCase());
}

/** Filter an ensemble-like list down to music groups only (drops divisions).
 *  Includes CLASSES — anywhere that needs performing ensembles alone should
 *  use performingEnsembles() instead. */
export function musicEnsembles<T extends Pick<Ensemble, 'name'>>(list: T[]): T[] {
  return list.filter(e => !isDivision(e));
}

/** Weekday labels, Sun..Sat — indexed by Date.getDay(), the same convention
 *  as Ensemble.meetingDays and RosterOverride weekday filters. */
export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ── Ensembles vs. classes (#classes) ────────────────────────────────────
// One place decides what `kind` means, so the "absent = ensemble" default for
// every group created before the field existed is applied exactly once.

/** The two predicates that read `Ensemble.kind` live in `groupKind.ts` so that
 *  Node-side code (the feed generator) can import them without pulling in the
 *  org config. Re-exported here so this stays the one import site. */
export { isClassGroup, isMasterClass };
/** Same reason as above — plannedAbsenceScope.ts stays Node-importable. */
export { plannedAbsenceAppliesToRoll };

/** Music groups that actually rehearse and perform — the list that belongs in
 *  repertoire pickers, concert programs, and the public "our ensembles" grid. */
export function performingEnsembles<T extends Pick<Ensemble, 'name' | 'kind'>>(list: T[]): T[] {
  return list.filter(e => !isDivision(e) && !isClassGroup(e));
}

/** The classes, in the same order ensembles come in. */
export function classGroups<T extends Pick<Ensemble, 'name' | 'kind'>>(list: T[]): T[] {
  return list.filter(e => !isDivision(e) && isClassGroup(e));
}

/**
 * Every event a check-in station could belong to (#concert-checkin): concert
 * and Event-type items, but never something tied ONLY to a class — a theory
 * presentation is not a concert, and offering it a station would sweep a
 * class onto one. School-wide items (no ensembleIds) still qualify.
 * performingEnsembles(), not musicEnsembles() (#division-shortcut) — the ONE
 * definition, shared by the director's Concert Check-In list and the
 * announcement link picker's check-in step.
 */
export function checkinCandidateEvents<T extends Pick<CalendarEvent, 'type' | 'ensembleIds'>>(
  events: T[],
  ensembles: Ensemble[],
): T[] {
  const ids = new Set(performingEnsembles(ensembles).map(e => e.id));
  return events.filter(e =>
    (e.type === 'Concert' || e.type === 'Event')
    && (e.ensembleIds.length === 0 || e.ensembleIds.some(id => ids.has(id))));
}

/** College / dual-enrollment flag — ensembles and classes both use it to list
 *  under the College section rather than All Ensembles / All Classes, and it
 *  is what picks a group's academic calendar (#college-hs-calendar-deps).
 *  Defined in groupKind.ts; re-exported here so this stays the import site. */
export { isCollegeGroup };

/** Is this student their own contact, with no guardians on the record
 *  (#roster-contact)? Defined in `groupKind.ts` — the grade-email Cloud
 *  Function needs this exact answer and cannot reach `utils.ts` — and
 *  re-exported here so this stays the import site for everything that already
 *  reads it. */
export { isAdultStudent };

/** High-school performing ensembles (excludes College Chamber, College Vocal, …). */
export function highSchoolEnsembles<T extends Pick<Ensemble, 'name' | 'kind' | 'collegeLevel'>>(list: T[]): T[] {
  return performingEnsembles(list).filter(e => !isCollegeGroup(e));
}

/** College performing ensembles only. */
export function collegeEnsembles<T extends Pick<Ensemble, 'name' | 'kind' | 'collegeLevel'>>(list: T[]): T[] {
  return performingEnsembles(list).filter(isCollegeGroup);
}

/** High-school classes (excludes dual-enrollment college courses). */
export function highSchoolClasses<T extends Pick<Ensemble, 'name' | 'kind' | 'collegeLevel'>>(list: T[]): T[] {
  return classGroups(list).filter(e => !isCollegeGroup(e));
}

/** College / dual-enrollment classes only. */
export function collegeClasses<T extends Pick<Ensemble, 'name' | 'kind' | 'collegeLevel'>>(list: T[]): T[] {
  return classGroups(list).filter(isCollegeGroup);
}

/**
 * Which public index a group belongs to (#one-nav) — the ONE answer, so a
 * Back link, a menu row and a help page cannot send three different ways.
 * College wins over kind: a college class lists under College, not Classes.
 */
export function groupIndexPath(e?: Pick<Ensemble, 'name' | 'kind' | 'collegeLevel'> | null): string {
  if (!e) return '/ensembles';
  if (isCollegeGroup(e)) return '/college';
  return isClassGroup(e) ? '/classes' : '/ensembles';
}

/** Every college-flagged group (ensembles + classes), for calendar presets. */
export function collegeGroups<T extends Pick<Ensemble, 'name' | 'kind' | 'collegeLevel'>>(list: T[]): T[] {
  return musicEnsembles(list).filter(isCollegeGroup);
}

/** What a class is, in words: "class", "master class", and the college
 *  (dual-enrollment) variants. Empty string for a high-school performing
 *  ensemble; "college ensemble" when the college flag is on a performer.
 *  `collegeLevel` is display + filtering only — it never changes who may read
 *  anything. One spelling here so the director list and the public class list
 *  can never drift apart. */
export function groupKindLabel(e: Pick<Ensemble, 'kind' | 'collegeLevel'>): string {
  if (!isClassGroup(e)) return e.collegeLevel ? 'college ensemble' : '';
  const base = isMasterClass(e) ? 'master class' : 'class';
  return e.collegeLevel ? `college ${base}` : base;
}

/** These six live in src/shared/pureRules.ts (zero imports) so Node-side code — the feed
 *  generator, through src/shared/studentDay.ts — can load them without the org
 *  config. Re-exported here, the historic import site. */
export { takesAttendance, pieceEnsembleIds, isPublished, isAssignmentOpen, byDueDateOpenFirst, studentHasAssignment };

// ── Ensemble colors ─────────────────────────────────────────────────────

/** Concert gold, assignment violet, appointment slate — the three reserved
 *  semantic colors. Slate is deliberately the unsaturated one: a booked
 *  sign-up slot belongs to a PERSON rather than to an ensemble, so it should
 *  not read as "one more group" beside the palette. Never the only signal
 *  either — the row says what it is in words. */
export const CONCERT_COLOR = '#ca8a04';
export const ASSIGN_COLOR = '#7c3aed';
export const APPT_COLOR = '#475569';

// Gold (#ca8a04) is reserved for concerts, violet (#7c3aed) for assignment
// dots, and slate (#475569) for sign-up appointments — the auto palette
// avoids all three so an ensemble's dots can never be mistaken for any of them.
const PALETTE = typeof __ORG_PERSONNEL__ !== 'undefined' && __ORG_PERSONNEL__ ? [
  // AISO: the logo's wine, bronze and navy first, not blue (Grant, 2026-11-25).
  '#7E2A40', '#875A12', '#0E1B33', '#16a34a', '#0f766e', '#ea580c', '#db2777', '#dc2626',
] : [
  '#2563eb', // blue
  '#16a34a', // green
  '#0f766e', // teal
  '#ea580c', // orange
  '#0891b2', // cyan
  '#db2777', // pink
  '#65a30d', // olive
  '#dc2626', // red
];

/** A stable color for an ensemble: its own color, or a palette pick by order. */
export function ensembleColor(e?: Pick<Ensemble, 'color' | 'order'>): string {
  if (!e) return '#64748b';
  if (e.color) return e.color;
  const idx = ((e.order ?? 1) - 1) % PALETTE.length;
  return PALETTE[(idx + PALETTE.length) % PALETTE.length];
}

export const ENSEMBLE_PALETTE = PALETTE;

/**
 * An ensemble's display name, null-safe.
 *
 * Kept as a function after the per-record Spanish names were removed: every
 * caller already routes through it, so if a name ever needs decorating again
 * there is one place to do it rather than forty call sites to find.
 */
export function ensembleDisplayName(e?: Pick<Ensemble, 'name'> | null): string {
  return e?.name ?? '';
}

// ── Event type display ──────────────────────────────────────────────

// 'Class' sits next to Rehearsal — both are roll-taking meetings of an
// ensemble/section — with Concert/Event (no roll) after.
export const EVENT_TYPES: EventType[] = ['Rehearsal', 'Class', 'Sectional', 'Concert', 'Event'];

/** Lives in groupIcon.ts so that module — which upgrades a master class to its
 *  instrument — needs nothing from this one, and can therefore load under
 *  Node's type-stripping loader. Re-exported here, the historic import site. */
export { EVENT_TYPE_ICON } from './groupIcon';

/**
 * Events that appear on Take Roll (#concert-roll): everything `takesAttendance`
 * covers, plus concerts — missing one is grounds for failing the semester, and
 * until this the Hub kept no record of who did.
 *
 * A SEPARATE question from `takesAttendance` on purpose. That one also decides
 * what a standing rotation and a lesson conflict apply to, and neither says
 * anything about a performance: widening it would drop every Wed/Thu rotator
 * off a Jazz concert (rosterResolver.overrideApplies). A cancelled concert has
 * nobody to call.
 */
export function takesRoll(e: { type: EventType; status?: EventStatus }): boolean {
  return takesAttendance(e.type) || (e.type === 'Concert' && e.status !== 'Cancelled');
}

/**
 * Where Take Roll should open for an event. Straight onto its roll when one
 * group plays; onto that day's list when a concert has several (the Showcase
 * has nine), so each group's director picks their own rather than landing on
 * whichever group happens to be first. The date and event id go too, so a
 * "roll was never taken yesterday" nudge opens yesterday's roll and not
 * today's, and a day with two blocks for one group opens the right one.
 */
export function rollTarget(e: Pick<CalendarEvent, 'id' | 'date' | 'type' | 'ensembleIds'>): { date: string; eventId: string; ensembleId?: string } {
  const single = e.type !== 'Concert' || e.ensembleIds.length === 1;
  return { date: e.date, eventId: e.id, ...(single && e.ensembleIds[0] ? { ensembleId: e.ensembleIds[0] } : {}) };
}

// ── Repertoire helpers ─────────────────────────────────────────────────

/** A word that NAMES an instrument when it follows another word: in "bass
 *  trombone", "bass clarinet" or "bass drum" the first word only modifies it. */
const HEAD_NOUN = /^[\s-]+(trombone|clarinet|drums?|guitar|flute|sax(ophone)?|oboe|trumpet|tuba|horn|voice|recorder)\b/;

/** Two-word instruments, each its own instrument: "trombone" is not "bass
 *  trombone", nor "horn" "english horn". AISO's four (`PAIR`,
 *  src/shared/memberView.ts) plus Bass Trumpet (Korngold's Glück); add one
 *  when a card first carries it. */
const PAIRED = /\b(?:bass[\s-]+(?:trombone|clarinet|drum|trumpet)|english[\s-]+horn)$/;

/** A book carrying Trombone 3 among others: "Trombone 1, 2, 3 and Tuba". */
const CARRIES_TROMBONE_3 = /\btrombones? (?:[1-4](?:[\s,&-]|and)+)*3\b/;

/**
 * Does `hay` name the instrument `needle`? It may END a longer word ("cello" in
 * "violoncello", "bass" in "contrabass") or be plural ("basses"), but never
 * START one ("bass" is not "bassoon"), never merely modify another
 * instrument ("bass" is not "bass trombone") and never be the last word of a
 * two-word one ("trombone" is not "bass trombone"). Both already normalized.
 */
function namesInstrument(hay: string, needle: string): boolean {
  if (!needle) return false;
  const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(e?s)?(?![a-z])', 'g');
  for (const m of hay.matchAll(re)) {
    const at = m.index ?? 0;
    if (HEAD_NOUN.test(hay.slice(at + m[0].length))) continue;
    if (PAIRED.test(hay.slice(0, at) + needle) && !PAIRED.test(needle)) continue;
    return true;
  }
  return false;
}

/**
 * Find the part link matching a student's instrument. An exact name match wins;
 * otherwise names may contain each other as whole instruments ("Trumpet in B♭"
 * ↔ "Trumpet", "Cello" ↔ "Violoncello 1"; see `namesInstrument`, which is why a
 * Bass player is never handed a Bassoon or Bass Trombone book, nor a bassoonist
 * the Bass book) — but never across DIFFERENT part numbers, so a Violin II
 * student is never handed the Violin I part just because the names overlap.
 * `partForInstrument.selfcheck.ts` pins this against real card labels.
 */
export function findPartForInstrument(
  piece: Pick<RepertoirePiece, 'partsLinks'>,
  instrument?: string,
): PiecePartLink | undefined {
  if (!instrument) return undefined;
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const NUM: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, '1': 1, '2': 2, '3': 3, '4': 4 };
  /** "violin ii" → 2, "2nd violin" → 2, "viola" → null. */
  const partNo = (s: string): number | null => {
    const suffix = s.match(/\b(i{1,3}|iv|[1-4])(?:st|nd|rd|th)?$/);
    if (suffix) return NUM[suffix[1]] ?? null;
    const prefix = s.match(/^([1-4])(?:st|nd|rd|th)?\b/);
    return prefix ? NUM[prefix[1]] ?? null : null;
  };
  const baseOf = (s: string) =>
    s.replace(/\s*\b(i{1,3}|iv|[1-4])(?:st|nd|rd|th)?$/, '').replace(/^([1-4])(?:st|nd|rd|th)?\s+/, '').trim() || s;
  // Grant, 2026-12-08: "Trombone 3 is always Bass Trombone, 100% of the time."
  const canon = (s: string) => {
    const n = norm(s);
    return baseOf(n) === 'trombone' && partNo(n) === 3 ? 'bass trombone' : n;
  };

  const instr = canon(instrument);
  const links = piece.partsLinks ?? [];
  const exact = links.find(l => canon(l.instrument) === instr);
  if (exact) return exact;

  const iNo = partNo(instr);
  const iBase = baseOf(instr);
  return links.find(l => {
    const li = canon(l.instrument);
    if (instr === 'bass trombone' && CARRIES_TROMBONE_3.test(li)) return true;
    const lBase = baseOf(li);
    if (!(namesInstrument(lBase, iBase) || namesInstrument(iBase, lBase))) return false;
    const lNo = partNo(li);
    return lNo === null || iNo === null || lNo === iNo;
  });
}

/** One emoji per assignment type — shared so every list renders them alike. */
export function assignmentEmoji(type: string): string {
  return type === 'Playing Exam' ? '🎯'
    : type === 'Written Test' ? '📝'
    : type === 'Performance' ? '🎭'
    : '📌';
}

/** Sum movement durations, falling back to the piece's overall duration. */
export function pieceDuration(piece: Pick<RepertoirePiece, 'duration' | 'movements'>): number {
  const fromMovements = (piece.movements ?? []).reduce((s, m) => s + (m.duration ?? 0), 0);
  return piece.duration ?? fromMovements;
}

/**
 * The movements of `piece` actually performed on `event`, in PERFORMANCE
 * order — the stored list's own order, which the director can rearrange
 * (III before I on a concert). Absent `pieceMovements[piece.id]` = the whole
 * work in score order; an explicit `[]` = none (director cleared "All
 * movements"); otherwise the named indices, in the order named. A stored
 * index that no longer exists (a movement was deleted) is skipped.
 */
export function eventPieceMovements(
  event: Pick<CalendarEvent, 'pieceMovements'>,
  piece: Pick<RepertoirePiece, 'id' | 'movements'>,
): PieceMovement[] {
  const all = piece.movements ?? [];
  if (!Object.prototype.hasOwnProperty.call(event.pieceMovements ?? {}, piece.id)) return all;
  const sel = event.pieceMovements![piece.id] ?? [];
  return [...new Set(sel)]
    .filter(i => i >= 0 && i < all.length)
    .map(i => all[i]);
}

/** True when `event` does not perform every movement of `piece` (subset or none). */
export function eventRestrictsMovements(
  event: Pick<CalendarEvent, 'pieceMovements'>,
  piece: Pick<RepertoirePiece, 'id' | 'movements'>,
): boolean {
  const all = piece.movements ?? [];
  if (all.length === 0) return false;
  if (!Object.prototype.hasOwnProperty.call(event.pieceMovements ?? {}, piece.id)) return false;
  const sel = event.pieceMovements![piece.id] ?? [];
  const valid = new Set(sel.filter(i => i >= 0 && i < all.length));
  return valid.size < all.length;
}

/**
 * Duration of `piece` as programmed on `event`: the sum of the selected
 * movements' durations when the event performs a subset (and those movements
 * carry durations), otherwise the piece's normal full-work duration.
 */
export function eventPieceDuration(
  event: Pick<CalendarEvent, 'pieceMovements'>,
  piece: Pick<RepertoirePiece, 'id' | 'duration' | 'movements'>,
): number {
  if (eventRestrictsMovements(event, piece)) {
    const sum = eventPieceMovements(event, piece).reduce((s, m) => s + (m.duration ?? 0), 0);
    if (sum > 0) return sum;
  }
  return pieceDuration(piece);
}

/** "15:00" + 50 → "15:50" (clamped to the same day). */
export function addMinutesToTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return time;
  const total = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Reliable "find it" links built from composer + title. AI models hallucinate
 * exact IMSLP/YouTube URLs, so instead of storing a guessed deep link we store
 * a SEARCH url that always resolves to real results the user can pick from.
 */
export function imslpSearchUrl(composer: string | undefined, title: string): string {
  const q = [composer, title].filter(Boolean).join(' ');
  return `https://imslp.org/index.php?title=Special:Search&search=${encodeURIComponent(q)}&fulltext=Search`;
}
export function youtubeSearchUrl(composer: string | undefined, title: string): string {
  const q = [composer, title].filter(Boolean).join(' ');
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

// ── Seating sections (shared by the seating editor and the printed program's
//    roster pages — kept here, not in a component file, so public/shared code
//    can import it without dragging director UI into that bundle) ──────────

/** Section key for seating. Keeps Violin 1 vs Violin 2 distinct: the roster
 *  stores instrument as plain "Violin", so honor a part recorded in the
 *  student's `section` ("Violin 1" / "1" / "II"). Instruments already stored as
 *  "Violin I" / "Violin II" split on their own via scoreOrderRank (400 vs 402).
 *  Non-numeric section roles (e.g. "First Chair") never trigger a split. */
export function seatingSectionKey(s: Student): string {
  const instr = (s.instrument || 'Other').trim();
  if (/^violins?$/i.test(instr) && s.section) {
    if (/\b(2|ii)\b/i.test(s.section)) return 'Violin 2';
    if (/\b(1|i)\b/i.test(s.section)) return 'Violin 1';
  }
  return instr;
}

export function buildSections(roster: Student[]): SeatingChart['sections'] {
  const byInstr = new Map<string, Student[]>();
  for (const s of roster) {
    const key = seatingSectionKey(s);
    if (!byInstr.has(key)) byInstr.set(key, []);
    byInstr.get(key)!.push(s);
  }
  return [...byInstr.entries()]
    .sort((a, b) => scoreOrderRank(a[0]) - scoreOrderRank(b[0]) || a[0].localeCompare(b[0]))
    .map(([section, list]) => ({
      section,
      seats: list.sort((a, b) => lastName(a.name).localeCompare(lastName(b.name))).map(s => ({ studentId: s.id })),
    }));
}
