/**
 * What the Ask screen decides, with no React in it (#ask): the names a
 * question can be about, when it is safe to answer, whether enough of the
 * calendar is loaded, the starter chips, and a question put back in words.
 * The reading itself is src/shared/ask/parse.ts and the answer is answer.ts.
 *
 * Pure and loadable by plain Node (relative imports carry `.ts`).
 * askLogic.selfcheck.ts pins every rule here.
 */
import type { AskIntent, AskWhen } from '../../shared/ask/corpus.ts';
import type { AskName, AskReading } from '../../shared/ask/parse.ts';
import { askRange, type AskAnswer, type AskCard } from '../../shared/ask/answer.ts';
import { normalizeText } from '../../shared/fuzzy.ts';
import { isPublished } from '../../shared/pureRules.ts';
import { signupIsOpen, signupShowsInIndex } from '../../shared/signupEligibility.ts';
import type { Assignment, CalendarEvent, CampusLocation, Ensemble, RepertoirePiece, SignupForm } from '../../director/types.ts';
import type { DateRange } from '../hooks/eventWindow.ts';
import {
  ASK_BARE_IS_NEXT, ASK_NEXT, ASK_NO_THING, ASK_OF_WORD, ASK_PROGRAM, ASK_QUESTIONS, ASK_WHEN, ASK_WORDS_EN, ASK_WORDS_ES, type AskLang,
} from './askStrings.ts';

/* ── The names ────────────────────────────────────────────────────────── */

/** The Start Guide's glossary (GLOSSARY in src/public/StartGuide.tsx), which
 *  is where "what does ... mean" is answered. The self-check reads that file
 *  and fails if a term here is not in it. */
export const ASK_TERMS: readonly AskName[] = [
  'Call time', 'Pull-out', 'Sub', 'Sectional', 'Class', 'Score order', 'Seating / chair', 'Downbeat', 'Principal',
].map(name => ({ kind: 'term', name, ...(name.includes('/') ? { also: ['Seating', 'Chair'] } : {}) }));

/** A room stored as its bare number is "Room 4302", so the two spellings on
 *  the calendar are one room. Anything else is left exactly as it is. */
export const roomName = (s: string) => (/^\d{3,5}[A-Za-z]?$/.test(s.trim()) ? `Room ${s.trim()}` : s);

/**
 * The short names a group is known by ("Camerata", "SO"), from the org's own
 * printed short links (`vanitySlugs`). Only one that fits a single group:
 * "jazz" fits several, so it is never believed, only offered by the parser.
 */
export function shortNames(groups: readonly { id: string; name: string }[], slugs: readonly { slug: string; match: string[] }[]): Map<string, string[]> {
  const words = (s: string) => normalizeText(s).split(/[^a-z0-9]+/).filter(Boolean);
  const out = new Map<string, string[]>();
  const add = (hits: readonly { id: string; name: string }[], short: string) => {
    if (hits.length !== 1) return;
    const had = out.get(hits[0].id) ?? [];
    if (!had.some(h => normalizeText(h) === normalizeText(short))) out.set(hits[0].id, [...had, short]);
  };
  for (const { slug, match } of slugs) {
    for (const w of new Set([slug, ...match])) {
      if (w.length >= 3) add(groups.filter(g => words(g.name).some(x => x.startsWith(normalizeText(w)))), w[0].toUpperCase() + w.slice(1));
    }
    add(groups.filter(g => words(g.name).map(x => x[0]).join('') === slug), slug.toUpperCase());
  }
  return out;
}

export interface AskNameSources {
  ensembles: readonly Pick<Ensemble, 'id' | 'name' | 'courseCode' | 'conductorName'>[];
  events: readonly Pick<CalendarEvent, 'id' | 'type' | 'title' | 'date' | 'location'>[];
  pieces: readonly Pick<RepertoirePiece, 'id' | 'title' | 'composer'>[];
  assignments: readonly Assignment[];
  forms: readonly SignupForm[];
  locations: readonly Pick<CampusLocation, 'room' | 'label'>[];
}

/**
 * Everything a question can name. Nothing hidden is in it: an assignment or a
 * form that has not posted, is closed or is by invitation is left out, so its
 * title cannot even be offered as "did you mean". One entry per concert title:
 * the one still to come (answer.ts finds its other dates). Two groups, pieces,
 * assignments or forms with one title are left out: "Playing Exam 1" for two
 * groups has two due dates, and there is no telling which was meant.
 */
export function askNames(s: AskNameSources, today: string, now: number, slugs: readonly { slug: string; match: string[] }[]): AskName[] {
  const seen = new Set<string>();
  const out: AskName[] = [];
  const add = (kind: AskName['kind'], name: string | undefined, id?: string, also: (string | undefined)[] = [], by?: string) => {
    const clean = name?.trim();
    const key = `${kind} ${normalizeText(clean ?? '')}`;
    if (!clean || seen.has(key)) return;
    seen.add(key);
    const others = also.map(a => a?.trim()).filter((a): a is string => !!a && normalizeText(a) !== normalizeText(clean));
    out.push({ kind, name: clean, ...(id ? { id } : {}), ...(others.length ? { also: others } : {}), ...(by?.trim() ? { by: [by.trim()] } : {}) });
  };

  const alone = <T,>(list: readonly T[], nameOf: (x: T) => string | undefined): T[] => {
    const count = new Map<string, number>();
    const key = (x: T) => normalizeText(nameOf(x)?.trim() ?? '');
    for (const x of list) count.set(key(x), (count.get(key(x)) ?? 0) + 1);
    return list.filter(x => count.get(key(x)) === 1);
  };

  const short = shortNames(s.ensembles, slugs);
  for (const g of alone(s.ensembles, x => x.name)) add('group', g.name, g.id, [...(short.get(g.id) ?? []), ...(g.courseCode?.split('/') ?? [])], g.conductorName);
  const concerts = s.events.filter(e => e.type === 'Concert');
  const soonest = (a: { date: string }, b: { date: string }) =>
    Number(a.date < today) - Number(b.date < today) || a.date.localeCompare(b.date);
  for (const e of [...concerts].sort(soonest)) add('concert', e.title, e.id);
  for (const p of alone(s.pieces, x => x.title)) add('piece', p.title, p.id, [], p.composer);
  for (const a of alone(s.assignments.filter(x => isPublished(x, now)), x => x.title)) add('assignment', a.title, a.id);
  for (const f of alone(s.forms.filter(x => signupIsOpen(x, today, now) && signupShowsInIndex(x)), x => x.title)) add('form', f.title, f.id);

  // A room is in the school's directory, or we rehearse in it. A hall that is
  // only ever on a concert or an outing is a venue.
  const number = (room: string) => room.match(/^room\s+(\d{3,5}[a-z]?)$/i)?.[1];
  for (const l of s.locations) add('room', roomName(l.room), undefined, [number(roomName(l.room)), l.label]);
  const rehearsed = new Set(s.events.filter(e => e.type !== 'Concert' && e.type !== 'Event').map(e => normalizeText(roomName(e.location ?? '').trim())));
  for (const e of s.events) {
    const at = roomName(e.location ?? '').trim();
    if (!at || seen.has(`room ${normalizeText(at)}`)) continue;
    if (number(at) || rehearsed.has(normalizeText(at))) add('room', at, undefined, [number(at)]);
    else if (e.type === 'Concert') add('venue', at);
  }
  return [...out, ...ASK_TERMS];
}

/* ── When it is safe to answer ────────────────────────────────────────── */

/** Where one list stands. `cache` is what this device already had, which can
 *  be old, or empty because it never arrived. Only `server` is known. */
export type AskSource = 'waiting' | 'cache' | 'server' | 'failed';
export type AskReadiness = 'ready' | 'loading' | 'offline';
/** How long "Looking…" stands before it is called no connection. */
export const ASK_WAIT_MS = 8000;

/**
 * May a question be answered yet? ALL of the lists or none: "Nothing is on
 * your schedule tomorrow" over a list that has not arrived is the one
 * mistake this screen may not make, and any one list can cause it.
 */
export function askReadiness(sources: readonly AskSource[], online: boolean, waitedLong: boolean): AskReadiness {
  if (!online || sources.includes('failed')) return 'offline';
  if (sources.every(s => s === 'server')) return 'ready';
  return waitedLong ? 'offline' : 'loading';
}

/** The answers that read rehearsals and classes. The rest read concerts
 *  (loaded for the whole year), or no event at all. */
const DENSE: ReadonlySet<AskIntent> = new Set(['myDay', 'where', 'cancelled', 'playing', 'parts']);
/** A year on: past the end of any school year. */
const yearOn = (today: string) => `${+today.slice(0, 4) + 1}${today.slice(4) === '-02-29' ? '-03-01' : today.slice(4)}`;

/**
 * The days of rehearsals this answer needs and does not have, or null. The
 * calendar is loaded some weeks ahead; a question about March, or "what is
 * next" when the next thing is a concert in May, would otherwise be answered
 * over days nobody has read. `loaded` is every range that has arrived, the
 * live window first.
 */
export function askNeedsDays(
  answer: AskAnswer, reading: AskReading, loaded: readonly DateRange[], today: string,
  dateOf: (card: AskCard) => string | undefined,
): DateRange | null {
  const { showing, forWho } = answer;
  if (!showing || !DENSE.has(showing.intent) || forWho.kind === 'nobody') return null;
  const kind = reading.match?.kind;
  if (kind === 'concert' || kind === 'piece') return null;
  const has = (want: DateRange) => loaded.some(l => l.from <= want.from && l.to >= want.to);
  if (showing.to) {
    const want = { from: showing.from, to: showing.to };
    return has(want) ? null : want;
  }
  // No day named. A concert's program and a room itself need no rehearsals.
  if (showing.intent === 'playing' || kind === 'room' || kind === 'venue') return null;
  const end = loaded[0].to;
  // "The next one" is believed only when it falls inside the live window.
  const bodies = forWho.kind === 'several' ? forWho.each : [answer];
  const counts = (c: AskCard) => showing.intent === 'parts'
    // A cancelled one is what "is it still on" asks for, and is not what comes next.
    || ((dateOf(c) ?? '9999') <= end && (showing.intent === 'cancelled' || !('status' in c) || c.status !== 'Cancelled'));
  if (bodies.every(b => b.cards.some(counts))) return null;
  const rest = { from: end, to: yearOn(today) };
  return has(rest) ? null : rest;
}

/* ── A question in words ──────────────────────────────────────────────── */

export interface AskWordsContext {
  lang: AskLang;
  today: string;
  /** `fmtLongDateInline`: a date inside a sentence. */
  date: (ymd: string) => string;
  /** The last day of the school year, as answer.ts reads it. */
  yearEnd?: string;
}

function whenWords(when: AskWhen | undefined, c: AskWordsContext): string {
  if (!when || when === 'next') return '';
  if (when in ASK_WHEN) return ASK_WHEN[when as keyof typeof ASK_WHEN][c.lang];
  const range = askRange(when, c.today, c.yearEnd);
  if (!range) return '';
  if (when.startsWith('month:')) {
    const month = new Intl.DateTimeFormat(c.lang === 'es' ? 'es-US' : 'en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(`${range.from}T12:00:00Z`));
    return c.lang === 'es' ? ` en ${month}` : ` in ${month}`;
  }
  return c.lang === 'es' ? ` el ${c.date(range.from)}` : ` on ${c.date(range.from)}`;
}

/** The label of a chip: the question this reading answers. Built from fixed
 *  tables and the named record, never from what was typed. '' = no label. */
export function askLabel(r: AskReading, c: AskWordsContext): string {
  const ofConcert = r.match?.kind === 'concert';
  const bare = !r.when || r.when === 'next';
  const said = r.intent === 'playing' && ofConcert && bare ? ASK_PROGRAM
    : !r.match && r.about && ASK_OF_WORD[r.intent] ? ASK_OF_WORD[r.intent]
    : (r.when === 'next' || (bare && ASK_BARE_IS_NEXT.has(r.intent))) && !ofConcert ? ASK_NEXT[r.intent] ?? ASK_QUESTIONS[r.intent]
      : ASK_QUESTIONS[r.intent];
  if (!said) return '';
  // The parser reads "is it cancelled" as today; a concert has its own date.
  const when = ofConcert && r.intent === 'cancelled' && r.when === 'today' ? undefined : r.when;
  const q = said[c.lang].replace('{w}', whenWords(when, c));
  const word = r.match ? r.match.name : r.about;
  const thing = !word ? '' : r.match ? word : (c.lang === 'en' ? ASK_WORDS_EN : ASK_WORDS_ES)[word] ?? word;
  if (q.includes('{t}')) return q.replace('{t}', thing || ASK_NO_THING[c.lang]);
  if (!thing) return q;
  return `${thing[0].toUpperCase()}${thing.slice(1)}: ${q}`;
}

/** The days an answer is about, as dates, for the line above it. "saturday
 *  dec 9" is read as December 9, so the day that was read is always shown. */
export function askDays(showing: { when?: AskWhen; from: string; to?: string }, c: AskWordsContext): string {
  if (!showing.when || showing.when === 'next' || !showing.to) return '';
  // A single named day already carries its date in the question itself.
  if (showing.from === showing.to) return showing.when in ASK_WHEN ? c.date(showing.from) : '';
  return c.lang === 'es' ? `del ${c.date(showing.from)} al ${c.date(showing.to)}` : `${c.date(showing.from)} to ${c.date(showing.to)}`;
}

/* ── The chips ────────────────────────────────────────────────────────── */

/**
 * The questions offered before anything is typed, chosen by the moment: today
 * while the school day is on, tomorrow from five o'clock, and "next" when
 * neither is a school day. A concert today adds its call time and dress.
 */
export function askStarters(m: { hour: number; schoolToday: boolean; schoolTomorrow: boolean; concertToday: boolean }): AskReading[] {
  const when: AskWhen = m.schoolToday && m.hour < 17 ? 'today' : m.schoolTomorrow ? 'tomorrow' : 'next';
  return [
    ...(when === 'next' ? [{ intent: 'myDay', when } as const] : []),
    { intent: 'playing', when },
    { intent: 'due' },
    ...(m.concertToday ? [{ intent: 'callTime', when: 'next' }, { intent: 'dress', when: 'next' }] as const : [{ intent: 'concert', when: 'next' }] as const),
    ...(when === 'next' ? [] : [{ intent: 'cancelled', when } as const]),
  ];
}

/** Questions offered while somebody types, when the parser has none of its
 *  own yet: "wear" is enough to be shown "What do I wear". */
export const ASK_COMMON: readonly AskReading[] = [
  { intent: 'myDay', when: 'today' }, { intent: 'myDay', when: 'tomorrow' }, { intent: 'myDay', when: 'thisWeek' },
  { intent: 'playing', when: 'today' }, { intent: 'where', when: 'today' }, { intent: 'cancelled', when: 'today' },
  { intent: 'due' }, { intent: 'lesson' }, { intent: 'concert', when: 'next' }, { intent: 'callTime', when: 'next' },
  { intent: 'dress', when: 'next' }, { intent: 'pickup', when: 'next' }, { intent: 'required' }, { intent: 'noSchool', when: 'tomorrow' },
  { intent: 'forms' }, { intent: 'seat' }, { intent: 'parts' }, { intent: 'news' },
  { intent: 'howAbsence' }, { intent: 'howSubmit' }, { intent: 'howCheckin' }, { intent: 'howCopy' }, { intent: 'howAlerts' },
];

/** What to offer under the box: the parser's own reading or readings, then
 *  the common questions that hold every word typed. At most `max`, no label
 *  twice, none that repeats what is already in the box. */
export function askSuggestions(
  typed: string, parsed: { confident: boolean; suggestions: AskReading[] } & AskReading | null, c: AskWordsContext, max = 4,
): { label: string; reading: AskReading }[] {
  const words = normalizeText(typed).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length === 0) return [];
  const starts = (label: string) => {
    const has = normalizeText(label).split(/[^a-z0-9]+/);
    return words.every(w => has.some(h => h.startsWith(w)));
  };
  const own = !parsed ? [] : parsed.confident ? [readingOf(parsed)] : parsed.suggestions;
  const out = new Map<string, AskReading>();
  for (const r of own) out.set(askLabel(r, c), r);
  for (const r of ASK_COMMON) {
    const label = askLabel(r, c);
    if (starts(label) && !out.has(label)) out.set(label, r);
  }
  out.delete('');
  out.delete(typed.trim());
  return [...out].slice(0, max).map(([label, reading]) => ({ label, reading }));
}

/** A parse, as the plain reading a chip carries. */
export const readingOf = ({ intent, when, about, match }: AskReading): AskReading =>
  ({ intent, ...(when ? { when } : {}), ...(about ? { about } : {}), ...(match ? { match } : {}) });

/** A tapped chip is certain: the person chose the reading. */
export const chosen = (r: AskReading) => ({ ...r, confident: true, suggestions: [] as AskReading[] });

/** The same question about a group, for somebody who picks "Which group?"
 *  and not a name. null when the question already names something. */
export function forGroup(r: AskReading, group: { id: string; name: string }): AskReading | null {
  if (r.match || r.about) return null;
  return { ...r, about: group.name, match: { kind: 'group', name: group.name, id: group.id } };
}

/** A follow-up chip changes the day and nothing else, so it says only the
 *  day: "Tomorrow", "This week". */
export function dayLabel(r: AskReading, c: AskWordsContext): string {
  const said = whenWords(r.when, c).trim();
  return said ? said[0].toUpperCase() + said.slice(1) : askLabel(r, c);
}
