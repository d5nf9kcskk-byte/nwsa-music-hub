import { Pick } from '../shared/Pick';
import { LineBox } from '../shared/LineBox';
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Link } from 'react-router';
import { Check, AlertTriangle, Music4 } from 'lucide-react';
import { usePublicEvents } from './hooks/usePublicEvents';
import { useStudentsPublic, usePublicOverrides } from './hooks/usePublicRoster';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { useRepertoire } from '../director/hooks/useRepertoire';
import { studentExpectation } from '../director/rosterResolver';
import { todayStr, musicEnsembles, ensembleDisplayName } from '../director/utils';
import { requiredAudienceEvents, audienceEnsembleIds } from '../shared/requiredAudience';
import { getIdentity, onIdentityChange } from '../shared/identity';
import { t, useLang } from '../shared/i18n';
import { PageHeader, SkeletonCards } from './components/PageHeader';
import { PubEventCard } from './components/PubEventCard';
import { emailProblem, domainsLabel } from '../shared/concertCheckin';
import { useCheckinSettings } from './hooks/useCheckinSettings';
import { fetchTally, rememberedEmail, type TallyAnswer } from './concertTallyFetch';
import { ORG } from '../org';
import { firstName } from '../shared/personName';
import type { CalendarEvent } from '../director/types';
import './checkin.css';

const MINE = '__mine';

/**
 * Required Attendance Concerts (#required-audience): every concert someone has
 * to sit in the audience for without playing, as ordinary concert cards. A
 * device with a saved student opens on THEIR list, answered by the same
 * `studentExpectation()` their schedule uses (so a senior the concert excuses
 * is not told to come, and a student who plays on it is not told to sit in
 * the audience); anyone else picks a group.
 *
 * Past concerts from this school year (from the first configured term's start)
 * list under "Past Required Concerts". A saved student can check, per concert,
 * whether it counted: the answer comes from the concertTally function behind
 * the same school-email gate as "Your concerts" on My Schedule, because
 * attendance is staff-only (#privacy) and the page cannot read it directly.
 */

/** Earliest configured term start: where "this school year" begins. */
const YEAR_START = (ORG.terms ?? []).map(t => t.start).sort()[0] ?? '';
export function RequiredConcertsPage() {
  useLang();
  const { events, loading } = usePublicEvents();
  const { ensembles } = useEnsembles();
  const { students } = useStudentsPublic();
  const { overrides } = usePublicOverrides();
  const { pieces } = useRepertoire();

  const [, bump] = useReducer(x => x + 1, 0);
  useEffect(() => onIdentityChange(bump), []);
  const saved = getIdentity().students;
  const [filter, setFilter] = useState(() => (getIdentity().students.length > 0 ? MINE : ''));
  const activeFilter = filter === MINE && saved.length === 0 ? '' : filter;

  const today = todayStr();
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const piecesById = useMemo(() => Object.fromEntries(pieces.map(p => [p.id, p])), [pieces]);
  const eventsById = useMemo(() => Object.fromEntries(events.map(e => [e.id, e])), [events]);

  const concerts = useMemo(
    () => requiredAudienceEvents(events.filter(e => e.type === 'Concert')),
    [events],
  );

  // Only groups that actually appear in an audience list are worth offering.
  const groups = useMemo(() => {
    const ids = new Set(concerts.flatMap(audienceEnsembleIds));
    return musicEnsembles([...ensembles].sort((a, b) => a.order - b.order)).filter(e => ids.has(e.id));
  }, [concerts, ensembles]);

  // The roster answer when the public roster has them; the saved groups until
  // it loads (or if the record is gone), so the page never blanks.
  const isAudienceFor = useCallback((s: { id: string; ensembleIds: string[] }, e: CalendarEvent): boolean => {
    if (students.some(st => st.id === s.id)) {
      return studentExpectation(s.id, e, students, overrides, eventsById).attendanceOnly;
    }
    return audienceEnsembleIds(e).some(id => s.ensembleIds.includes(id))
      || (e.attendanceStudentIds ?? []).includes(s.id);
  }, [students, overrides, eventsById]);

  const shown = useMemo(() => {
    if (activeFilter === MINE) {
      return concerts.filter(e => saved.some(s => isAudienceFor(s, e)));
    }
    return activeFilter ? requiredAudienceEvents(concerts, activeFilter) : concerts;
  }, [activeFilter, concerts, saved, isAudienceFor]);

  // "Did I get credit?" — one saved student at a time.
  const site = useCheckinSettings();
  const domains = site.emailDomains ?? [];
  const [creditFor, setCreditFor] = useState('');
  const checkStudent = saved.find(s => s.id === creditFor) ?? saved[0];
  const [email, setEmail] = useState(rememberedEmail);
  const [answer, setAnswer] = useState<{ studentId: string; tally: TallyAnswer } | null>(null);
  const [creditError, setCreditError] = useState('');
  const [busy, setBusy] = useState(false);

  async function checkCredit() {
    if (!checkStudent) return;
    setBusy(true);
    setCreditError('');
    try {
      setAnswer({ studentId: checkStudent.id, tally: await fetchTally(checkStudent.id, email) });
    } catch (err) {
      setAnswer(null);
      setCreditError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function creditLine(e: CalendarEvent) {
    const who = answer && saved.find(s => s.id === answer.studentId);
    if (!answer || !who || !answer.tally.credited || !isAudienceFor(who, e)) return null;
    if (answer.tally.credited.includes(e.id)) {
      return <p className="pub-credit-line yes"><Check size={15} aria-hidden /> {t('required.credit.yes')}</p>;
    }
    const half = answer.tally.incomplete.some(c => c.eventId === e.id);
    return (
      <p className="pub-credit-line no">
        <AlertTriangle size={15} aria-hidden /> {t(half ? 'required.credit.half' : 'required.credit.none')}
      </p>
    );
  }

  const upcoming = shown.filter(e => e.date >= today);
  const past = shown.filter(e => e.date < today && e.date >= YEAR_START).reverse();
  const mineName = saved.map(s => firstName(s.name)).filter(Boolean).join(', ');

  return (
    <div className="pub-page">
      <PageHeader title={t('required.title')} intro={t('required.intro')} />

      <Pick
        className="pub-ens-select"
        value={activeFilter}
        onChange={e => setFilter(e.target.value)}
        aria-label="Filter by ensemble"
      >
        {saved.length > 0 && <option value={MINE}>{t('required.mine', { name: mineName })}</option>}
        <option value="">{t('nav.allEnsembles')}</option>
        {groups.map(g => <option key={g.id} value={g.id}>{ensembleDisplayName(g)}</option>)}
      </Pick>

      {loading ? (
        <SkeletonCards n={3} slim />
      ) : (
        <>
          {upcoming.length === 0 && (
            <div className="pub-card pub-muted">
              {activeFilter === MINE ? t('required.noneMine') : t('required.none')}
            </div>
          )}
          {upcoming.map(e => (
            <PubEventCard key={e.id} event={e} ensembleMap={ensembleMap} piecesById={piecesById} showDate showNotes attendanceOnly />
          ))}

          {past.length > 0 && (
            <section className="pub-required-past">
              <h2 className="pub-section-title">{t('required.past')} ({past.length})</h2>

              <div className="pub-card pub-tally">
                <h3 className="pub-tally-head"><Music4 size={18} aria-hidden /> {t('required.credit.title')}</h3>
                {!checkStudent ? (
                  <p className="pub-checkin-hint"><Link to="/lookup">{t('required.credit.save')}</Link></p>
                ) : (
                  <>
                    <p className="pub-checkin-hint">
                      {t('required.credit.intro', { name: firstName(checkStudent.name) || checkStudent.name })}
                    </p>
                    {saved.length > 1 && (
                      <Pick
                        className="pub-ens-select"
                        value={checkStudent.id}
                        onChange={e => { setCreditFor(e.target.value); setAnswer(null); setCreditError(''); }}
                        aria-label={t('required.credit.who')}
                      >
                        {saved.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </Pick>
                    )}
                    <div className="pub-tally-ask">
                      <LineBox
                        className="pub-input"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder={t('ci.schoolEmailPh')}
                        value={email}
                        onChange={e => { setEmail(e.target.value); setCreditError(''); }}
                      />
                      <button
                        type="button"
                        className="pub-btn"
                        disabled={busy || Boolean(emailProblem(email, domains))}
                        onClick={checkCredit}
                      >
                        {busy ? t('tally.checking') : t('required.credit.check')}
                      </button>
                    </div>
                    {domains.length > 0 && (
                      <p className="pub-checkin-hint">{t('tally.mustEnd', { hint: domainsLabel(domains, t('misc.or')) })}</p>
                    )}
                    {creditError && (
                      <p className="pub-checkin-hint warn" role="alert">
                        <AlertTriangle size={14} aria-hidden /> {creditError}
                      </p>
                    )}
                  </>
                )}
              </div>

              {past.map(e => (
                <PubEventCard
                  key={e.id}
                  event={e}
                  ensembleMap={ensembleMap}
                  piecesById={piecesById}
                  showDate
                  attendanceOnly
                  footer={creditLine(e)}
                />
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
