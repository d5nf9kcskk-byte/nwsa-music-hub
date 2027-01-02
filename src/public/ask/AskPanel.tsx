/**
 * Ask (#ask): the answer area of the public search. SearchOverlay draws the
 * box and the keyword results; this draws what stands between them.
 *
 * Nothing here writes a sentence about the school. The words come from
 * answerAsk() and the record, or from askStrings.ts, and the cards are the
 * ones the pages use. Four states that are never confused: looking, no
 * connection, nothing posted, and no answer. School builds only.
 */
import './ask.css';
import { Component, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { ORG } from '../../org';
import { ensembleDisplayName, formatTime, performingEnsembles } from '../../director/utils';
import { visibleAnnouncements, useMinuteTick } from '../../director/hooks/useAnnouncements';
import type { Student } from '../../director/types';
// Two pure one-line rules. Copying either is how they would come apart.
// eslint-disable-next-line no-restricted-imports
import { isCollegeSessionDay } from '../../director/collegeSchedule';
// eslint-disable-next-line no-restricted-imports
import { seatingChartPath } from '../../director/seating/seatingLink';
import { MDCPS_YEAR, MDC_YEAR, isMdcpsSchoolDay } from '../../shared/academicCalendars';
import { useOnline } from '../../shared/appStatus';
import { parseAsk, type AskReading } from '../../shared/ask/parse';
import { answerAsk, type AskAnswer, type AskAnswerBody, type AskCard, type AskData, type AskOptions } from '../../shared/ask/answer';
import { fmtLongDateInline } from '../../shared/dates';
import { normalizeText } from '../../shared/fuzzy';
import { getLang, t, useLang } from '../../shared/i18n';
import { forgetStudent, getIdentity, identityStore, rememberStudent } from '../../shared/identity';
import { orgClock } from '../../shared/memberView';
import { firstName } from '../../shared/personName';
import { studentDay } from '../../shared/studentDay';
import { sortStudents } from '../../director/scoreOrder';
import { AssignmentCard } from '../components/AssignmentCard';
import { IsThisYou } from '../components/IsThisYou';
import { LessonTimes } from '../components/LessonTimes';
import { PubAnnouncements } from '../components/PubAnnouncements';
import { PubEventCard } from '../components/PubEventCard';
import type { DateRange } from '../hooks/eventWindow';
import { PUBLIC_STUDENT_INFO } from '../publicStudentInfo';
import { getReceipt } from '../signupReceipt';
import { matchesQuery } from '../studentMatch';
import type { AskTurn } from './askEntry';
import {
  ASK_WAIT_MS, askDays, askLabel, askNames, askNeedsDays, askReadiness, askStarters, askSuggestions, chosen, dayLabel, forGroup,
  type AskReadiness, type AskWordsContext,
} from './askLogic';
import { ASK_PAGE_KEYS, askText, type ASK_STRINGS } from './askStrings';
import { useAskData } from './useAskData';

const HAS_CALENDAR = ORG.features.calendarSeed;
const isSchoolDay = (ymd: string, campus: 'hs' | 'college') => (campus === 'college' ? isCollegeSessionDay(ymd) : isMdcpsSchoolDay(ymd));
/** Is the high school in class, for choosing the starter chips. */
const inClass = (ymd: string) => {
  const weekday = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return weekday > 0 && weekday < 6 && (!HAS_CALENDAR || (ymd >= MDCPS_YEAR.from && ymd <= MDCPS_YEAR.to && isMdcpsSchoolDay(ymd)));
};
const USE: AskOptions['use'] = {
  time: formatTime, date: fmtLongDateInline, visibleAnnouncements, seatingChartPath,
  ...(HAS_CALENDAR ? { isSchoolDay, schoolYear: { hs: MDCPS_YEAR, college: MDC_YEAR } } : {}),
};
const FEATURES = { absenceReport: ORG.features.absenceReport, campusMap: ORG.features.campusMap, contactForm: ORG.features.contactForm };
const nextDay = (ymd: string) => new Date(Date.parse(`${ymd}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** Cards shown before "Show all". */
const FIRST_CARDS = 6;

interface Props {
  /** What is in the search box. */
  query: string;
  /** The question being answered; null while somebody is typing. */
  turn: AskTurn | null;
  /** Put a chip's question in the box and answer it. */
  onAsk: (text: string, reading: AskReading) => void;
  onClose: () => void;
  /** The ordinary search found something for these words. */
  hasMatches: boolean;
}

/** A record nobody expected must not take the page down with it: the search
 *  under this keeps working, and the next question starts afresh. */
class Guard extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(before: Props) {
    if (this.state.failed && before.turn !== this.props.turn) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return <Panel {...this.props} />;
    return this.props.turn && <div className="ask-panel"><div><div className="ask-answer"><p className="ask-sentence" role="status">{askText(getLang(), 'notUnderstood')}</p></div></div></div>;
  }
}

export default function AskPanel(props: Props): ReactNode {
  return <Guard {...props} />;
}

function Panel({ query, turn, onAsk, onClose, hasMatches }: Props): ReactNode {
  const lang = useLang();
  const online = useOnline();
  const now = useMinuteTick();
  const { today, now: time } = orgClock(ORG.timezone, new Date(now));
  const say = (key: keyof typeof ASK_STRINGS, params?: Record<string, string | number>) => askText(lang, key, params);

  // Somebody followed a link in an answer: the search is done.
  const { key: here } = useLocation();
  const opened = useRef(here);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (opened.current !== here) onClose(); }, [here, onClose]);

  /* Who is asking. `once` is somebody asked about a single time: it lives
   * here, in memory, and goes when the search closes. */
  useSyncExternalStore(identityStore.subscribe, identityStore.getSnapshot);
  const saved = PUBLIC_STUDENT_INFO ? getIdentity().students : [];
  const [once, setOnce] = useState<Student | null>(null);
  // "Not you?" was pressed under this question. Typing another one closes it.
  const [switchAt, setSwitchAt] = useState<string | null>(null);
  const ids = once ? [once.id] : saved.map(s => s.id);

  const [more, setMore] = useState<DateRange | null>(null);
  const data = useAskData(ids, more);
  const { ensembles, events, pieces, assignments, forms, locations } = data;
  const names = askNames({ ensembles, events, pieces, assignments, forms, locations }, today, now, ORG.vanitySlugs ?? []);
  const words: AskWordsContext = { lang, today, date: fmtLongDateInline, ...(HAS_CALENDAR ? { yearEnd: MDCPS_YEAR.to } : {}) };

  /* What was asked. Two or more readings, or one the parser is not sure of,
   * are offered and never answered. */
  const parsed = turn && !turn.reading ? parseAsk(turn.text, names) : null;
  const reading = turn?.reading ?? (parsed?.confident ? parsed : null);

  const arrived = askReadiness(data.sources, online, false);
  const records = data as unknown as AskData;
  const options: AskOptions = {
    lang, now, timeZone: ORG.timezone, saved: ids, use: USE, generalOnly: !PUBLIC_STUDENT_INFO, features: FEATURES,
    contact: ORG.contactEmail, sentFormIds: forms.filter(f => getReceipt(f.id)).map(f => f.id),
  };
  const run = (r: AskReading) => (arrived === 'ready' ? answerAsk(chosen(r), records, options) : null);
  const answer = reading ? run(reading) : null;
  // A word or two that the ordinary search found, nobody pressed Go, and no
  // answer: they are searching, not asking. Leave them to it.
  const searching = !!turn && !turn.sure && hasMatches && !reading && turn.text.split(/\s+/).length < 3;

  // The days this answer needs and nobody has loaded: load them, and until
  // they are here there is no answer.
  const dateOf = (c: AskCard) => (c.kind === 'event' ? events.find(e => e.id === c.id)?.date
    : c.kind === 'lesson' ? data.lessons.find(l => l.id === c.id)?.date : undefined);
  const needs = answer && reading ? askNeedsDays(answer, reading, data.loaded, today, dateOf) : null;
  if (needs && (needs.from !== more?.from || needs.to !== more?.to)) setMore(needs);
  const state: AskReadiness = needs ? askReadiness([data.moreStatus], online, false) : arrived;
  const late = useLate(state === 'loading' && !!turn);
  const shown: AskReadiness = state === 'loading' && late ? 'offline' : state;

  const ask = (r: AskReading) => onAsk(askLabel(r, words), r);
  const starters = askStarters({
    hour: +time.slice(0, 2), schoolToday: inClass(today), schoolTomorrow: inClass(nextDay(today)),
    concertToday: events.some(e => e.type === 'Concert' && e.date === today && e.status !== 'Cancelled'),
  });

  // What a screen reader is told: the sentence, not every card under it.
  let spoken = '';
  let body: ReactNode;
  if (switchAt === query) {
    body = (
      <WhoElse
        saved={once ? [] : saved} students={data.students} ensembles={ensembles} say={say}
        onPick={s => { setOnce(s); setSwitchAt(null); }} onDone={() => setSwitchAt(null)}
      />
    );
  } else if (!turn || searching) {
    const offers = askSuggestions(query, query.trim() ? parseAsk(query, names) : null, words);
    body = query.trim()
      ? offers.length > 0 && <Chips items={offers} onPick={o => onAsk(o.label, o.reading)} />
      : <><h2 className="ask-heading">{say('tryAsking')}</h2><Chips items={starters.map(r => ({ label: askLabel(r, words), reading: r }))} onPick={o => ask(o.reading)} /></>;
  } else if (shown === 'offline') {
    spoken = say('offline');
    body = (
      <div className="ask-answer">
        <p className="ask-sentence">{say('offline')}</p>
        <Chips items={[{ label: say('backToPage') }]} onPick={onClose} />
      </div>
    );
  } else if (shown === 'loading') {
    spoken = say('looking');
    body = <div className="ask-answer"><p className="ask-read">{turn.text}</p><p className="ask-sentence">{say('looking')}</p></div>;
  } else if (parsed && !parsed.confident && parsed.suggestions.length > 0) {
    spoken = say('didYouMean');
    body = (
      <div className="ask-answer">
        <p className="ask-sentence">{say('didYouMean')}</p>
        <Chips items={parsed.suggestions.map(r => ({ label: askLabel(r, words), reading: r })).filter(o => o.label)} onPick={o => ask(o.reading)} />
      </div>
    );
  } else if (!answer || !reading || (answer.state === 'notUnderstood' && !answer.showing)) {
    spoken = say('notUnderstood');
    body = (
      <div className="ask-answer">
        <p className="ask-sentence">{say('notUnderstood')}</p>
        <Chips items={starters.map(r => ({ label: askLabel(r, words), reading: r }))} onPick={o => ask(o.reading)} />
      </div>
    );
  } else {
    const said = askLabel(reading, words);
    const read = [said === turn.text ? '' : said, answer.showing ? askDays(answer.showing, words) : ''].filter(Boolean).join('\u00a0· ');
    const groups = performingEnsembles(ensembles)
      .map(g => ({ label: ensembleDisplayName(g), reading: forGroup(reading, g) }))
      .filter((g): g is { label: string; reading: AskReading } => !!g.reading && run(g.reading)?.state !== 'needsWho');
    spoken = answer.state === 'needsWho' ? say('whoAsking')
      : answer.forWho.kind === 'several' ? answer.forWho.each.map(a => `${a.student.name}: ${a.sentence}`).join(' ') : answer.sentence;
    body = (
      <div className="ask-answer">
        {read && <p className="ask-read">{read}</p>}
        {answer.state === 'needsWho' ? (
          <>
            <h2 className="ask-sentence">{say('whoAsking')}</h2>
            <FindMe
              students={data.students} ensembles={ensembles} hint={say('whoHint')} yes={say('yesMe')}
              onPick={s => rememberStudent({ id: s.id, name: s.name, ensembleIds: s.ensembleIds ?? [], instrument: s.instrument }, getIdentity().parentMode)}
            />
            {groups.length > 0 && <><h3 className="ask-heading">{say('whichGroup')}</h3><Chips items={groups} onPick={o => ask(o.reading)} /></>}
            <Chips items={[{ label: say('justVisiting') }]} onPick={() => ask({ intent: 'concert', when: 'next' })} />
          </>
        ) : (
          <>
            <div className="ask-who">
              <span>{whoFor(answer, say)}</span>
              {once
                ? <button type="button" className="ask-link" onClick={() => setOnce(null)}>{saved[0] ? say('backTo', { name: listOf(saved.map(s => firstName(s.name)), say('and')) }) : say('notYou')}</button>
                : answer.forWho.kind !== 'general' && <button type="button" className="ask-link" onClick={() => setSwitchAt(query)}>{say('notYou')}</button>}
            </div>
            {answer.forWho.kind === 'several'
              ? answer.forWho.each.map(a => (
                <section key={a.student.id} className="ask-child">
                  <h2 className="ask-heading">{a.student.name}</h2>
                  <Answered key={turn.text} body={a} studentId={a.student.id} data={data} now={now} say={say} />
                </section>
              ))
              : <Answered key={turn.text} body={answer as AskAnswerBody} studentId={answer.forWho.kind === 'one' ? answer.forWho.student.id : undefined} data={data} now={now} say={say} />}
            <Chips items={answer.followUps.map(r => ({ label: dayLabel(r, words), reading: r }))} onPick={o => ask(o.reading)} />
          </>
        )}
      </div>
    );
  }

  return (
    // A button that answers goes away when it is pressed. Without this the
    // keyboard would be back at the top of the page.
    <div
      className="ask-panel" ref={panel} tabIndex={-1}
      onClick={() => requestAnimationFrame(() => { if (document.activeElement === document.body) panel.current?.focus({ preventScroll: true }); })}
    >
      <p className="ask-spoken" aria-live="polite">{spoken}</p>
      <div>{body}</div>
      {hasMatches && turn && !searching && <h2 className="ask-heading">{say('alsoMatching')}</h2>}
    </div>
  );
}

type Say = (key: keyof typeof ASK_STRINGS, params?: Record<string, string | number>) => string;

/** True once `waiting` has been true for as long as anybody should be left
 *  looking at "Looking…". */
function useLate(waiting: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), ASK_WAIT_MS);
    return () => { clearTimeout(timer); setLate(false); };
  }, [waiting]);
  return late;
}

/** "Ada", "Ada and Ben", "Ada, Ben and Cy". */
const listOf = (names: string[], and: string) =>
  (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`);

function whoFor({ forWho }: AskAnswer, say: Say): string {
  if (forWho.kind === 'one') return say('forName', { name: forWho.student.name });
  if (forWho.kind === 'several') return say('forName', { name: listOf(forWho.each.map(a => a.student.name), say('and')) });
  return say('forEveryone');
}

function Chips<T extends { label: string }>({ items, onPick }: { items: T[]; onPick: (item: T) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="ask-chips">
      {items.map(o => <button key={o.label} type="button" className="ask-chip" onClick={() => onPick(o)}>{o.label}</button>)}
    </div>
  );
}

/* ── An answer ────────────────────────────────────────────────────────── */

function Answered({ body, studentId, data, now, say }: {
  body: AskAnswerBody; studentId?: string; data: ReturnType<typeof useAskData>; now: number; say: Say;
}) {
  const [all, setAll] = useState(false);
  const cards = all ? body.cards : body.cards.slice(0, FIRST_CARDS);
  const ensembleMap = useMemo(() => Object.fromEntries(data.ensembles.map(e => [e.id, e])), [data.ensembles]);
  const piecesById = useMemo(() => Object.fromEntries(data.pieces.map(p => [p.id, p])), [data.pieces]);
  const student = data.students.find(s => s.id === studentId);
  // How this student is on each event, from the one place that decides it.
  const mine = studentId ? new Map(studentDay(studentId, { now }, data).events.map(x => [x.event.id, x])) : null;
  // The pieces are cards of their own here: not listed twice.
  const ownPieces = body.cards.some(c => c.kind === 'piece');

  const row = (c: AskCard, title: string, sub?: string) => (
    <Link key={`${c.kind}-${c.id}`} to={c.route} className="pub-search-item">
      <span className="pub-search-item-label">{title}</span>
      {sub && <span className="pub-search-item-sub">{sub}</span>}
    </Link>
  );
  const draw = (c: AskCard): ReactNode => {
    switch (c.kind) {
      case 'event': {
        const e = data.events.find(x => x.id === c.id);
        const my = mine?.get(c.id);
        return e && (
          <PubEventCard
            key={c.id} event={e} ensembleMap={ensembleMap} showDate showNotes attendanceOnly={c.attendanceOnly}
            piecesById={ownPieces ? undefined : piecesById} studentInstrument={student?.instrument}
            ensembleIds={my?.exp.ensembleIds} isSub={my?.exp.isSub}
            onlyPieceIds={my ? new Set(my.pieces.map(p => p.id)) : undefined}
          />
        );
      }
      case 'piece': { const p = piecesById[c.id]; return p && row(c, p.title, p.composer); }
      case 'assignment': {
        const a = data.assignments.find(x => x.id === c.id);
        return a && <AssignmentCard key={c.id} assignment={a} ensembles={data.ensembles} withAnchor={false} />;
      }
      case 'lesson': {
        const l = data.lessons.find(x => x.id === c.id);
        return l && <LessonTimes key={c.id} lessons={[l]} studentName={student?.name} />;
      }
      case 'form': {
        const f = data.forms.find(x => x.id === c.id);
        return f && row(c, f.title, f.deadline && say('due', { date: fmtLongDateInline(f.deadline) }));
      }
      case 'group': { const g = ensembleMap[c.id]; return g && row(c, ensembleDisplayName(g), g.conductorName); }
      case 'place': return row(c, c.id, say('campusMap'));
      case 'seating': return row(c, data.charts.find(x => x.id === c.id)?.title ?? say('seatingChart'));
      case 'announcement': {
        const a = data.announcements.find(x => x.id === c.id);
        return a && <PubAnnouncements key={c.id} items={[a]} ensembleMap={ensembleMap} title="" collapseAfter={1} />;
      }
      case 'page': {
        const name = student ? firstName(student.name) : '';
        return row(c, c.id === 'concertTally' ? say('concertTally', { name }) : c.id === 'mySchedule' ? say('studentPage', { name }) : t(ASK_PAGE_KEYS[c.id]));
      }
    }
  };
  const prep = cards.findIndex(c => 'label' in c && c.label === 'preparingFor');
  const drawn = (list: AskCard[]) => <div className="ask-cards">{list.map(draw)}</div>;
  return (
    <>
      <p className="ask-sentence">{body.sentence}</p>
      {drawn(prep < 0 ? cards : cards.slice(0, prep))}
      {prep >= 0 && <><h3 className="ask-heading">{say('preparingFor')}</h3>{drawn(cards.slice(prep))}</>}
      {body.cards.length > cards.length && <Chips items={[{ label: say('showAll', { n: body.cards.length }) }]} onPick={() => setAll(true)} />}
    </>
  );
}

/* ── Who is asking ────────────────────────────────────────────────────── */

/** My Schedule's lookup, small: type a name, tap it, "Is this you?". The
 *  names are the ones that page lists. A name typed in the search box itself
 *  is never looked up. */
function FindMe({ students, ensembles, hint, yes, onPick, focus }: {
  students: Student[]; ensembles: ReturnType<typeof useAskData>['ensembles']; hint: string; yes: string; onPick: (s: Student) => void;
  focus?: boolean;
}) {
  const [q, setQ] = useState('');
  const [asking, setAsking] = useState<Student | null>(null);
  if (asking) {
    return <IsThisYou student={asking} ensembles={ensembles} asParent={getIdentity().parentMode} yes={yes} onYes={() => onPick(asking)} onNo={() => setAsking(null)} />;
  }
  const typed = normalizeText(q.trim());
  const found = typed.length < 2 ? [] : sortStudents(students.filter(s => s.status === 'Active' && matchesQuery(s, typed)), 'lastName').slice(0, 8);
  return (
    <>
      <p className="ask-read">{hint}</p>
      <input
        className="ask-name" value={q} onChange={e => setQ(e.target.value)} placeholder={t('lookup.typeYourName')} aria-label={t('lookup.typeYourName')}
        autoFocus={focus} autoComplete="off" autoCorrect="off" spellCheck={false}
      />
      {typed.length >= 2 && (
        <div className="pub-card pub-roster">
          {found.length === 0 ? <div className="pub-muted">{t('lookup.noMatches')}</div> : found.map(s => (
            <button key={s.id} type="button" className="pub-roster-row pub-lookup-row" onClick={() => setAsking(s)}>
              <span className="pub-roster-name">{s.name}</span>
              <span className="pub-roster-instr">{[s.instrument, s.grade].filter(Boolean).join('\u00a0· ')}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** "Not you?": ask as somebody else once, or stop remembering. */
function WhoElse({ saved, students, ensembles, say, onPick, onDone }: {
  saved: { id: string; name: string }[]; students: Student[]; ensembles: ReturnType<typeof useAskData>['ensembles'];
  say: Say; onPick: (s: Student) => void; onDone: () => void;
}) {
  return (
    <div className="ask-answer">
      <h2 className="ask-sentence">{say('askOnce')}</h2>
      <FindMe students={students} ensembles={ensembles} hint={say('askOnceHint')} yes={say('yesMe')} onPick={onPick} focus />
      <div className="ask-chips">
        {saved.map(s => (
          <button key={s.id} type="button" className="ask-chip" onClick={() => { forgetStudent(s.id); onDone(); }}>
            {say('forget', { name: firstName(s.name) })}
          </button>
        ))}
        <button type="button" className="ask-chip" onClick={onDone}>{say('keep')}</button>
      </div>
    </div>
  );
}
