/**
 * Self-check for the Ask screen's own decisions (#ask).
 * Run: node src/public/ask/askLogic.selfcheck.ts
 *
 * The parser and the answers have their own checks in src/shared/ask/. This
 * one pins what stands between them and a person:
 *   1. the names a question can be about, with nothing hidden among them, and
 *      the parser's corpus run against a kit THIS file's code built: still no
 *      wrong answer given with confidence
 *   2. the readiness gate: with any one list not arrived, nothing is answered
 *   3. "what is next" and "nothing" are never said over days nobody loaded
 *   4. every chip's label, in both languages, says what the chip answers
 *   5. the starter chips and the suggestions
 *   6. the source: which collections the screen reads, that it writes,
 *      sends and keeps nothing, that it is folded out of a personnel build,
 *      and that announcements stay first on Home
 *
 * Every person here is invented (#privacy).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { ASK_CORPUS } from '../../shared/ask/corpus.ts';
import { parseAsk, type AskReading } from '../../shared/ask/parse.ts';
import { ASK_ANSWERS, answerAsk, type AskAnswer, type AskData, type AskOptions } from '../../shared/ask/answer.ts';
import { NAMES, anyFailed, runCorpus } from '../../shared/ask/askKit.selfcheck.ts';
import type { AskIntent, AskWhen } from '../../shared/ask/corpus.ts';
import {
  ASK_TERMS, askDays, askLabel, askNames, askNeedsDays, askReadiness, askStarters, askSuggestions, chosen, forGroup, roomName, shortNames,
  type AskNameSources, type AskSource, type AskWordsContext,
} from './askLogic.ts';
import { ASK_PAGE_KEYS, ASK_QUESTIONS, ASK_STRINGS, askText } from './askStrings.ts';

let failures = 0;
let ran = 0;
const check = (label: string, ok: boolean, detail = '') => {
  ran++;
  if (ok) return;
  failures++;
  console.error(`FAIL  ${label}${detail ? `\n      ${detail}` : ''}`);
};
const eq = (label: string, got: unknown, want: unknown) =>
  check(label, JSON.stringify(got) === JSON.stringify(want), `got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`);
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
/** The code without its comments, so a rule named in a comment proves nothing. */
const code = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const TODAY = '2026-10-05'; // a Monday
const NOW = Date.UTC(2026, 9, 5, 14, 0); // 10:00 in Miami
const LATER = NOW + 86_400_000;
const as = <T>(x: unknown) => x as T;
const slugs = (JSON.parse(read('../../../config/orgs/nwsa.json')) as { vanitySlugs: { slug: string; match: string[] }[] }).vanitySlugs;

/* ── 1. The names ─────────────────────────────────────────────────────── */

const of = (kind: string) => NAMES.filter(n => n.kind === kind);
const course = /^[A-Z]{3} \d{4}/;
const rooms = of('room').map(n => n.name);
const live: AskNameSources = {
  ensembles: of('group').map((n, i) => ({
    id: `g${i}`, name: n.name, conductorName: n.by?.[0],
    courseCode: n.also?.filter(a => course.test(a)).join(' / ') || undefined,
  })),
  events: as([
    ...of('concert').map((n, i) => ({ id: `c${i}`, type: 'Concert', title: n.name, date: '2026-11-01', location: of('venue')[i % of('venue').length].name })),
    ...rooms.map((location, i) => ({ id: `r${i}`, type: 'Rehearsal', title: 'POISON', date: '2026-10-06', location })),
  ]),
  pieces: of('piece').map((n, i) => ({ id: `p${i}`, title: n.name, composer: n.by?.[0] })),
  assignments: as(of('assignment').map((n, i) => ({ id: `a${i}`, title: n.name, type: 'Playing Exam', dueDate: '2026-10-20', ensembleIds: [] }))),
  forms: as(of('form').map((n, i) => ({ id: `f${i}`, title: n.name, ensembleIds: [], families: [], questions: [] }))),
  locations: [],
};
const kit = askNames(live, TODAY, NOW, slugs);
for (const n of NAMES) {
  const got = kit.find(k => k.kind === n.kind && k.name === n.name);
  check(`1. the kit has the ${n.kind} "${n.name}"`, !!got);
  for (const a of n.also ?? []) {
    if (n.kind === 'group') check(`1. "${a}" is another name for ${n.name}`, !!got?.also?.some(x => x.toLowerCase() === a.toLowerCase()), JSON.stringify(got?.also));
  }
}
check('1. an event that is not a concert is no concert', !kit.some(k => k.name === 'POISON'));
check('1. every name but a term, a room and a hall carries its record', kit.every(k => !!k.id || ['term', 'room', 'venue'].includes(k.kind)));

// The whole public corpus, against a kit this code built.
// "Chapman" alone is a short name somebody wrote into the check's kit by hand.
// No record holds it, so here it may only be offered, never believed.
const byHand = (q: string) => /\bchapman\b/i.test(q);
const corpus = ASK_CORPUS.filter(c => c.who !== 'staff');
runCorpus('The corpus, through the screen’s own names', corpus.filter(c => !byHand(c.q)), q => parseAsk(q, kit));
check('1. no corpus line lost its answer or is answered wrongly', !anyFailed());
for (const c of corpus.filter(x => byHand(x.q))) check(`1. "${c.q}" is offered, not answered`, !parseAsk(c.q, kit).confident);

const short = shortNames([
  { id: 'so', name: 'Symphony Orchestra' }, { id: 'we', name: 'Wind Ensemble' }, { id: 'cw', name: 'Chamber Winds' },
  { id: 'jt', name: 'Jazz Theory' }, { id: 'je', name: 'Jazz Ensemble' }, { id: 'cam', name: 'Camerata String Orchestra' }, { id: 'cco', name: 'College Chamber Orchestra' },
], slugs);
eq('1. a short name fits one group', Object.fromEntries([...short].map(([id, names]) => [id, [...names].sort()])),
  { so: ['SO', 'Symphony'], we: ['WE'], cam: ['Cam', 'Camerata'], cco: ['CCO'] });
{
  const twice = askNames({
    ...live, ensembles: [], pieces: [],
    events: as([
      { id: 'last', type: 'Concert', title: 'Fall Concert', date: '2025-10-11' },
      { id: 'late', type: 'Concert', title: 'Fall Concert', date: '2027-10-11' },
      { id: 'next', type: 'Concert', title: 'Fall Concert', date: '2026-10-11', location: 'Old Hall' },
      { id: 'reh', type: 'Rehearsal', date: '2026-10-11', location: '4302' },
      { id: 'reh2', type: 'Rehearsal', date: '2026-10-12', location: 'Room 4302' },
      { id: 'cal', type: 'Event', title: 'Teacher Planning Day', date: '2026-10-12', location: 'Online' },
    ]),
    assignments: as([{ id: 'a', title: 'Shown' }, { id: 'b', title: 'HIDDEN', publishAt: LATER }]),
    forms: as([
      { id: 'f', title: 'Open form' }, { id: 'g', title: 'HIDDEN', closed: true }, { id: 'h', title: 'HIDDEN', publishAt: LATER },
      { id: 'i', title: 'HIDDEN', audienceMode: 'students' }, { id: 'j', title: 'HIDDEN', deadline: '2026-10-04' },
    ]),
    locations: [{ room: '4302', label: 'Rehearsal Hall' }],
  }, TODAY, NOW, slugs);
  eq('1. one entry per name, the concert still to come', twice.filter(n => n.kind === 'concert'), [{ kind: 'concert', name: 'Fall Concert', id: 'next' }]);
  eq('1. two spellings of a room are one room', twice.filter(n => n.kind === 'room'), [{ kind: 'room', name: 'Room 4302', also: ['4302', 'Rehearsal Hall'] }]);
  eq('1. a hall', twice.filter(n => n.kind === 'venue').map(n => n.name), ['Old Hall']);
  check('1. nothing hidden, closed or by invitation has a name', !twice.some(n => n.name === 'HIDDEN'), JSON.stringify(twice.map(n => n.name)));
  // Two of one title that are not a concert's dates: no telling which was meant.
  const twins = askNames({
    ...live, events: [], locations: [],
    ensembles: as([{ id: 'x', name: 'Quartet' }, { id: 'y', name: 'quartet ' }, { id: 'z', name: 'Octet' }]),
    pieces: as([{ id: 'p', title: 'Fifth Symphony', composer: 'A' }, { id: 'q', title: 'Fifth Symphony', composer: 'B' }, { id: 'r', title: 'Sixth Symphony' }]),
    assignments: as([{ id: 'a', title: 'Exam 1' }, { id: 'b', title: 'Exam 1' }, { id: 'c', title: 'Exam 2' }, { id: 'd', title: 'Exam 2', publishAt: LATER }]),
    forms: as([{ id: 'f', title: 'Trip' }, { id: 'g', title: 'Trip' }, { id: 'h', title: 'Bus' }]),
  }, TODAY, NOW, slugs);
  eq('1. a title two records share names neither, and one held back does not count',
    twins.filter(n => n.id).map(n => n.name), ['Octet', 'Sixth Symphony', 'Exam 2', 'Bus']);
  check('1. what is posted has one', twice.some(n => n.name === 'Shown') && twice.some(n => n.name === 'Open form'));
}
eq('1. only a bare number is given the word Room', ['4302', ' 4302A ', 'Room 4302', 'Old Hall', '12'].map(roomName), ['Room 4302', 'Room 4302A', 'Room 4302', 'Old Hall', '12']);
{
  const guide = read('../StartGuide.tsx');
  for (const t of ASK_TERMS) check(`1. "${t.name}" is in the Start Guide's glossary`, guide.includes(`term: '${t.name}'`));
  eq('1. and every glossary term is here', [...guide.matchAll(/^ {4}term: '(.+)',$/gm)].map(m => m[1]).sort(), ASK_TERMS.map(t => t.name).sort());
}

/* ── 2. When it is safe to answer ─────────────────────────────────────── */

const all: AskSource[] = Array.from({ length: 12 }, () => 'server');
eq('2. everything from the server, and online', askReadiness(all, true, false), 'ready');
eq('2. still ready after a long wait', askReadiness(all, true, true), 'ready');
eq('2. no connection is offline, whatever was loaded before', askReadiness(all, false, false), 'offline');
for (let i = 0; i < all.length; i++) {
  const but = (s: AskSource) => all.map((x, k) => (k === i ? s : x));
  eq(`2. list ${i} not arrived`, askReadiness(but('waiting'), true, false), 'loading');
  eq(`2. list ${i} only from this device`, askReadiness(but('cache'), true, false), 'loading');
  eq(`2. list ${i} not arrived for a long time`, askReadiness(but('waiting'), true, true), 'offline');
  eq(`2. list ${i} only from this device for a long time`, askReadiness(but('cache'), true, true), 'offline');
  eq(`2. list ${i} failed`, askReadiness(but('failed'), true, false), 'offline');
}

/* ── 3. Never over days nobody loaded ─────────────────────────────────── */

const WINDOW = { from: '2026-09-28', to: '2026-11-19' }; // 7 days back, 45 on
const YEAR = { from: '2026-11-19', to: '2027-10-05' };
const ensembles = as<AskData['ensembles']>([{ id: 'sym', name: 'Symphony Orchestra' }, { id: 'cham', name: 'Chamber Players' }]);
const student = (id: string, name: string, ensembleIds: string[]) => as<AskData['students'][number]>({ id, name, ensembleIds, status: 'Active', grade: '10' });
const students = [student('ada', 'Ada Example', ['sym']), student('ben', 'Ben Sample', ['cham'])];
const ev = (id: string, date: string, type: string, ensembleIds: string[], extra: object = {}) =>
  as<AskData['events'][number]>({ id, date, type, ensembleIds, status: 'Scheduled', startTime: '14:10', location: 'Room 1', ...extra });
const soon = ev('r1', '2026-10-06', 'Rehearsal', ['sym']);
const spring = ev('c1', '2027-05-01', 'Concert', ['sym', 'cham'], { title: 'Spring Concert' });
const use: AskOptions['use'] = { time: t => t, date: d => d, visibleAnnouncements: l => l, seatingChartPath: id => `/seating/${id}` };
const base: AskOptions = { lang: 'en', now: NOW, timeZone: 'America/New_York', saved: [], use };
const data = (events: AskData['events']): AskData => ({ students, events, overrides: [], ensembles });
const needs = (reading: AskReading, events: AskData['events'], saved: string[] = ['ada'], ...more: typeof WINDOW[]) => {
  const a: AskAnswer = answerAsk(chosen(reading), data(events), { ...base, saved });
  return askNeedsDays(a, reading, [WINDOW, ...more], TODAY, c => events.find(e => e.id === c.id)?.date);
};
eq('3. "what do I have tomorrow" is loaded', needs({ intent: 'myDay', when: 'tomorrow' }, []), null);
eq('3. a day in March is not', needs({ intent: 'myDay', when: 'date:03-15' }, []), { from: '2027-03-15', to: '2027-03-15' });
eq('3. nor is the whole of March', needs({ intent: 'playing', when: 'month:03' }, []), { from: '2027-03-01', to: '2027-03-31' });
eq('3. and once it is loaded it is', needs({ intent: 'myDay', when: 'date:03-15' }, [], ['ada'], { from: '2027-03-15', to: '2027-03-15' }), null);
eq('3. a week that runs past what is loaded', needs({ intent: 'myDay', when: 'date:11-19' }, []), null);
eq('3. nor is a day the other side of a loaded one', needs({ intent: 'myDay', when: 'date:03-16' }, [], ['ada'], { from: '2027-03-15', to: '2027-03-15' }), { from: '2027-03-16', to: '2027-03-16' });
for (const intent of ['myDay', 'where', 'cancelled'] as AskIntent[]) {
  eq(`3. ${intent}: next, and it is tomorrow`, needs({ intent, when: 'next' }, [soon, spring]), null);
  eq(`3. ${intent}: next, and the only thing found is a concert in May`, needs({ intent, when: 'next' }, [spring]), YEAR);
  eq(`3. ${intent}: with no day said, the same`, needs({ intent }, [spring]), YEAR);
  eq(`3. ${intent}: nothing found at all`, needs({ intent }, []), YEAR);
  eq(`3. ${intent}: nothing found, and the year is loaded`, needs({ intent }, [], ['ada'], YEAR), null);
  eq(`3. ${intent}: one child has something next, the other does not`, needs({ intent }, [soon], ['ada', 'ben']), YEAR);
  eq(`3. ${intent}: a concert by name`, needs({ intent, about: 'Spring Concert', match: { kind: 'concert', name: 'Spring Concert', id: 'c1' } }, [spring]), null);
}
{
  // A cancelled rehearsal soon is not what comes next, and it IS what "is the
  // next one still on" asks about.
  const off = { ...soon, status: 'Cancelled' } as typeof soon;
  eq('3. what comes next is looked for past a cancelled one', needs({ intent: 'myDay', when: 'next' }, [off]), YEAR);
  eq('3. is the next one on: the cancelled one is the answer', needs({ intent: 'cancelled', when: 'next' }, [off]), null);
}
eq('3. a concert program needs no rehearsals', needs({ intent: 'playing', when: 'next' }, [spring]), null);
eq('3. nor does the next concert', needs({ intent: 'concert', when: 'next' }, [spring]), null);
eq('3. nor what is due', needs({ intent: 'due' }, []), null);
eq('3. "my music", with none found', needs({ intent: 'parts' }, []), YEAR);
eq('3. nobody saved is asked who first', needs({ intent: 'myDay', when: 'date:03-15' }, [], []), null);

/* ── 4. The labels ────────────────────────────────────────────────────── */

const en: AskWordsContext = { lang: 'en', today: TODAY, date: d => `<${d}>`, yearEnd: '2027-06-03' };
const es: AskWordsContext = { ...en, lang: 'es' };
const G = { kind: 'group', name: 'Symphony Orchestra', id: 'sym' } as const;
const C = { kind: 'concert', name: 'Fall Concert', id: 'c' } as const;
for (const [r, wantEn, wantEs] of [
  [{ intent: 'playing', when: 'today' }, 'What am I rehearsing today?', '¿Qué ensayamos hoy?'],
  [{ intent: 'playing', when: 'next' }, 'What am I playing at the next concert?', '¿Qué tocamos en el próximo concierto?'],
  [{ intent: 'playing', about: C.name, match: C }, 'Fall Concert: What am I playing?', 'Fall Concert: ¿Qué tocamos?'],
  [{ intent: 'myDay', when: 'tomorrow', about: G.name, match: G }, 'Symphony Orchestra: What do I have tomorrow?', 'Symphony Orchestra: ¿Qué tengo mañana?'],
  [{ intent: 'myDay', when: 'weekday:fri' }, 'What do I have on <2026-10-09>?', '¿Qué tengo el <2026-10-09>?'],
  [{ intent: 'noSchool', when: 'date:12-09' }, 'Is there school on <2026-12-09>?', '¿Hay clases el <2026-12-09>?'],
  [{ intent: 'concert', when: 'month:03' }, 'When is the concert in March?', '¿Cuándo es el concierto en marzo?'],
  [{ intent: 'callTime', when: 'next' }, 'When is call time for the next concert?', '¿A qué hora hay que llegar al próximo concierto?'],
  [{ intent: 'callTime', about: C.name, match: C }, 'Fall Concert: When is call time?', 'Fall Concert: ¿A qué hora hay que llegar?'],
  [{ intent: 'myDay', when: 'thisWeek', about: 'sectional' }, 'Sectional: What do I have this week?', 'Seccional: ¿Qué tengo esta semana?'],
  [{ intent: 'cancelled', when: 'next', about: 'concert' }, 'Is the concert cancelled?', '¿Se canceló el concierto?'],
  [{ intent: 'cancelled', when: 'tomorrow', about: 'show' }, 'Is the show cancelled tomorrow?', '¿Se canceló el concierto mañana?'],
  [{ intent: 'concert', about: 'winter' }, 'When is the winter concert?', '¿Cuándo es el concierto de invierno?'],
  // Typed in Spanish on an English page, and without its ñ.
  [{ intent: 'concert', about: 'otono' }, 'When is the fall concert?', '¿Cuándo es el concierto de otoño?'],
  // A concert has its own date, which is not today's.
  [{ intent: 'cancelled', when: 'today', about: C.name, match: C }, 'Fall Concert: Did anything change?', 'Fall Concert: ¿Hay cambios?'],
  [{ intent: 'cancelled', when: 'today', about: G.name, match: G }, 'Symphony Orchestra: Did anything change today?', 'Symphony Orchestra: ¿Hay cambios hoy?'],
] as [AskReading, string, string][]) {
  eq('4. a label', askLabel(r, en), wantEn);
  eq('4. a label in Spanish', askLabel(r, es), wantEs);
}
for (const intent of ASK_ANSWERS) {
  for (const c of [en, es]) {
    for (const when of [undefined, 'next', 'today', 'thisWeek', 'date:12-09'] as (AskWhen | undefined)[]) {
      const label = askLabel({ intent, ...(when ? { when } : {}) }, c);
      check(`4. "${intent}" (${when ?? 'no day'}) has a label in ${c.lang}`, label.length > 0 && !/[{}]/.test(label), label);
      // A day that was read and is missing from the label would be an answer
      // about one day under a question about another.
      if (when?.startsWith('date') && ASK_QUESTIONS[intent]?.[c.lang].includes('{w}')) check(`4. "${intent}" says its day`, label.includes('<2026-12-09>'), label);
    }
  }
}
eq('4. the days, for "today"', askDays({ when: 'today', from: TODAY, to: TODAY }, en), `<${TODAY}>`);
eq('4. the days, for a week', askDays({ when: 'thisWeek', from: TODAY, to: '2026-10-11' }, en), `<${TODAY}> to <2026-10-11>`);
eq('4. the days, for a week in Spanish', askDays({ when: 'thisWeek', from: TODAY, to: '2026-10-11' }, es), `del <${TODAY}> al <2026-10-11>`);
eq('4. a date already in the question is not said twice', askDays({ when: 'date:12-09', from: '2026-12-09', to: '2026-12-09' }, en), '');
eq('4. "next" has no days', askDays({ when: 'next', from: TODAY }, en), '');

// Somebody who tapped "What am I rehearsing today?" types those words the next
// time. Each chip, typed, is the question the chip asked, in both languages.
{
  const spoken = (lang: 'en' | 'es'): AskWordsContext => ({
    ...(lang === 'en' ? en : es),
    date: d => new Intl.DateTimeFormat(`${lang}-US`, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00Z`)),
  });
  // These three say the thing's own name, so there is nothing to type back.
  const bare = ASK_ANSWERS.filter(i => !['group', 'piece', 'glossary'].includes(i));
  // A chip with no `{w}` never carries a day.
  const days = (i: AskIntent) => (ASK_QUESTIONS[i]!.en.includes('{w}') ? [undefined, 'next', 'today', 'tomorrow', 'thisWeek', 'date:12-09'] as const : [undefined]);
  // A word in place of a record: "the concert", "the winter concert".
  const ofWord: AskReading[] = [
    ...['concert', 'show', 'performance', 'recital'].flatMap(about => (['next', 'tomorrow', 'date:12-09'] as const).map(when => ({ intent: 'cancelled' as const, when, about }))),
    ...['winter', 'spring', 'fall', 'autumn', 'summer', 'holiday', 'christmas'].map(about => ({ intent: 'concert' as const, about })),
  ];
  for (const lang of ['en', 'es'] as const) for (const r of ofWord) {
    const label = askLabel(r, spoken(lang));
    const got = parseAsk(label, []);
    check('4. a chip about a word, typed, is understood as itself',
      got.confident && got.intent === r.intent && !!got.about && (got.when ?? 'next') === (r.when ?? 'next'), `${label} ${JSON.stringify(got)}`);
  }
  for (const lang of ['en', 'es'] as const) for (const intent of bare) for (const when of days(intent)) {
    const label = askLabel({ intent, ...(when ? { when } : {}) }, spoken(lang));
    const got = parseAsk(label, NAMES);
    check('4. a chip, typed, is understood as itself', got.confident && got.intent === intent && (got.when ?? 'next') === (when ?? 'next'), `${intent} ${when ?? ''}: ${label}`);
  }
}

/* ── 5. The chips ─────────────────────────────────────────────────────── */

const starters = (m: Partial<Parameters<typeof askStarters>[0]>) =>
  askStarters({ hour: 10, schoolToday: true, schoolTomorrow: true, concertToday: false, ...m }).map(r => `${r.intent}/${r.when ?? ''}`);
eq('5. a school morning', starters({}), ['playing/today', 'due/', 'concert/next', 'cancelled/today']);
eq('5. the evening before a school day', starters({ hour: 17 }), ['playing/tomorrow', 'due/', 'concert/next', 'cancelled/tomorrow']);
eq('5. a break', starters({ schoolToday: false, schoolTomorrow: false }), ['myDay/next', 'playing/next', 'due/', 'concert/next']);
eq('5. a concert day', starters({ concertToday: true }), ['playing/today', 'due/', 'callTime/next', 'dress/next', 'cancelled/today']);
for (const m of [{}, { hour: 20 }, { schoolToday: false, schoolTomorrow: false }, { concertToday: true }]) {
  const readings = askStarters({ hour: 10, schoolToday: true, schoolTomorrow: true, concertToday: false, ...m });
  for (const r of readings) {
    const a = answerAsk(chosen(r), data([soon, spring]), { ...base, saved: ['ada'] });
    check(`5. the chip ${r.intent} is one Ask can answer`, a.state !== 'notUnderstood', a.sentence);
  }
}
const offered = (typed: string, c = en) => askSuggestions(typed, parseAsk(typed, kit), c).map(s => s.label);
check('5. "wear" is enough to be shown the question', offered('wear').includes('What do I wear to the next concert?'), offered('wear').join(' / '));
check('5. a full question offers its own reading first', offered('what do i have tomorrow')[0] === 'What do I have tomorrow?', offered('what do i have tomorrow').join(' / '));
check('5. in Spanish too', offered('que tengo manana', es)[0] === '¿Qué tengo mañana?', offered('que tengo manana', es).join(' / '));
check('5. nonsense offers nothing', offered('zxqv blorp').length === 0);
check('5. a question about somebody offers nothing', offered('is zelda absent today').length === 0, offered('is zelda absent today').join(' / '));
check('5. at most four', offered('what').length <= 4 && offered('what').length > 0);
eq('5. a group in place of a name', forGroup({ intent: 'myDay', when: 'today' }, { id: 'sym', name: 'Symphony Orchestra' }), { intent: 'myDay', when: 'today', about: 'Symphony Orchestra', match: G });
eq('5. never over a thing already named', forGroup({ intent: 'myDay', about: 'sectional' }, { id: 'sym', name: 'Symphony Orchestra' }), null);
check('5. a group answers a day for somebody with no name saved',
  answerAsk(chosen(forGroup({ intent: 'myDay', when: 'tomorrow' }, { id: 'sym', name: 'Symphony Orchestra' })!), data([soon]), base).state === 'answered');

/* ── 6. The source ────────────────────────────────────────────────────── */

for (const [key, said] of Object.entries(ASK_STRINGS)) {
  const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join();
  check(`6. "${key}" is written in both languages, with the same blanks`, !!said.en && !!said.es && holes(said.en) === holes(said.es));
  check(`6. "${key}" has no em dash`, !/[—–]/.test(said.en + said.es));
}
eq('6. a blank is filled', askText('en', 'forName', { name: 'Ada' }), 'For Ada');
{
  const table = read('../../shared/translations.ts');
  for (const key of Object.values(ASK_PAGE_KEYS)) check(`6. ${key} is in the menu's own table`, table.includes(`'${key}'`));
}
{
  const here = readdirSync(new URL('.', import.meta.url)).filter(f => /\.tsx?$/.test(f) && !f.includes('selfcheck'));
  check('6. this folder has its files', here.length >= 5, here.join());
  const PUBLIC = [
    'ensembles', 'events', 'repertoire', 'assignments', 'announcements', 'signupForms', 'seatingCharts', 'locations',
    'studentsPublic', 'rosterOverridesPublic', 'lessonsPublic', 'signupSlotBookings',
  ];
  const named = here.flatMap(f => [...code(`./${f}`).matchAll(/collection\(\s*\w+\s*,\s*([^)]+)\)/g)].map(m => m[1].trim()));
  check('6. every collection is written out by name', named.length > 0 && named.every(n => /^'\w+'$/.test(n)), named.join());
  eq('6. it reads the public collections and no other', [...new Set(named.map(n => n.slice(1, -1)))].sort(), [...PUBLIC].sort());
  for (const f of here) {
    const src = code(`./${f}`);
    // Nothing typed is logged, stored or sent. The one thing kept is the
    // student somebody confirms, through identity.ts, as on My Schedule.
    check(`6. ${f} writes, sends and keeps nothing`,
      !/\b(?:addDoc|setDoc|updateDoc|deleteDoc|writeBatch|runTransaction|httpsCallable|fetch|sendBeacon|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie|console\.)/.test(src));
    check(`6. ${f} moves nothing of its own`, !/\.animate\(|useDissolvedState|startViewTransition/.test(src));
  }
  const css = read('./ask.css').replace(/\/\*[\s\S]*?\*\//g, '');
  check('6. nor does its stylesheet', !/\b(?:animation|transition|@keyframes|opacity|filter)\b/.test(css));
  const hook = code('./useAskData.ts');
  check('6. every listener asks to be told when the server has confirmed', /includeMetadataChanges:\s*true/.test(hook) && (hook.match(/onSnapshot\(/g) ?? []).length === 1);
  check('6. what came from this device is not taken for the server’s', /fromCache\s*\?\s*'cache'\s*:\s*'server'/.test(hook));
  const panel = code('./AskPanel.tsx');
  check('6. the one call for an answer waits for the gate', /arrived === 'ready' \? answerAsk\(/.test(panel) && (panel.match(/answerAsk\(/g) ?? []).length === 1);
  check('6. and "arrived" is the gate, over every list', /const arrived = askReadiness\(data\.sources, online, false\);/.test(panel));
  check('6. "no connection" and "looking" are drawn before any answer or "no answer"',
    panel.indexOf("shown === 'offline'") > 0 && panel.indexOf("shown === 'offline'") < panel.indexOf("shown === 'loading'")
    && panel.indexOf("shown === 'loading'") < panel.indexOf("say('didYouMean')") && panel.indexOf("shown === 'loading'") < panel.indexOf("say('notUnderstood')")
    && panel.indexOf("shown === 'loading'") < panel.indexOf('<Answered'));

  const overlay = code('../components/SearchOverlay.tsx');
  check('6. if Ask cannot load, Enter opens the first result again',
    /catch\(\(\) => \{ askFailed = true;/.test(overlay) && /if \(askFailed\) \{ if \(flat\[0\]\) select\(flat\[0\]\); return; \}\s*ask\?\.\[1\]\(q\)/.test(overlay));
  check('6. while it loads, the search says it is looking', /<Suspense fallback=\{q\.length >= 2 \? <div[^>]*>\{ASK_LOOKING\[lang\]\}/.test(overlay));
  check('6. a record nobody expected does not take the page down', /return <Guard \{\.\.\.props\} \/>;/.test(panel) && /getDerivedStateFromError/.test(panel) && (hook.match(/\?\? \[\]/g) ?? []).length >= 4);
  check('6. the panel loads only on a school build, and only when the search opens', /__ORG_PERSONNEL__\s*\?\s*null\s*:\s*lazy\(\(\)\s*=>\s*import\('\.\.\/ask\/AskPanel'\)/.test(overlay));
  for (const f of ['../PublicLayout.tsx', '../PublicHome.tsx', '../components/SearchOverlay.tsx']) {
    check(`6. ${f} imports no Ask styles`, !/ask\.css/.test(code(f)));
  }
  const home = code('../PublicHome.tsx');
  const at = home.indexOf('<AskField');
  check('6. announcements stay first on Home, with Ask right under them', at > 0 && home.lastIndexOf('<PubAnnouncements', at) > 0
    && home.indexOf('<AskField', at + 1) < 0 && at < home.lastIndexOf('<WelcomeHubBanner') && home.lastIndexOf('<PubAnnouncements', at) > home.indexOf('pub-hero-date'));
}

if (failures > 0) {
  console.error(`\naskLogic.selfcheck: ${failures} failed`);
  process.exit(1);
}
console.log(`askLogic.selfcheck: ok (${ran} checks)`);
