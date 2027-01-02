import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useState, useMemo, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Users, GraduationCap, Clock, CalendarDays, ClipboardList, CheckCheck, Phone, Mail, Copy, LayoutList, BarChart3, UserCog } from 'lucide-react';
import { useEnsembles } from '../hooks/useEnsembles';
import { useStudents } from '../hooks/useStudents';
import { useAttendance, useDayAttendance, useAllAttendance } from '../hooks/useAttendance';
import { useRosterOverrides } from '../hooks/useRosterOverrides';
import { usePlannedAbsences } from '../hooks/usePlannedAbsences';
import { useSchoolDayTardies } from '../hooks/useSchoolDayTardies';
import { useSeatingCharts } from '../hooks/useSeatingCharts';
import { useEvents } from '../hooks/useEvents';
import { useContacts } from '../hooks/useContacts';
import { resolveRoster, lessonsFor, overrideApplies, removedIds } from '../rosterResolver';
import { isSharedBlock } from '../../shared/sharedBlock';
import { seatsPlaying } from '../../shared/concertRosters';
import { useConcertExcusals } from '../hooks/useConcertExcusals';
import { QuickExcusalSheet } from '../schedule-changes/ConcertExcusal';
import { StudentCard } from './StudentCard';
import { StudentDetail } from '../roster/StudentDetail';
import { SortToggle } from '../components/SortToggle';
import { DirBack, DirPageHead, MoreRow } from '../quiet/DirPageHead';
import { sortStudents, type StudentSort } from '../scoreOrder';
import { lastFirst, lastName } from '../../shared/personName';
import { rosterRecipients, rosterNumbers } from '../rosterEmail';
import { todayStr, addDays, addMinutesToTime, toDateStr, parseDate, formatTimeRange, keepTimes, ensembleColor, musicEnsembles, takesRoll, plannedAbsenceAppliesToRoll } from '../utils';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import { recordActivity } from '../hooks/useActivityLog';
import type { AttendanceStatus, Student, StudentContact, Ensemble, CalendarEvent, RosterOverride } from '../types';
import { ATTENDANCE_STATUS_LABEL, isAbsentMark, isRollException } from '../attendanceStatus';
import { backdropClose } from '../../shared/backdropClose';
import { useModalA11y } from '../../shared/useModalA11y';
import { useLeaveForm } from '../useLeaveForm';
import { plainError } from '../../shared/plainError';
import { ask } from '../../shared/overlayBack';

interface Period {
  event: CalendarEvent | null;   // null = ad-hoc roll (no scheduled rehearsal)
  ensembleId: string;
}

/** A concert's roll carries no lesson pull-outs; one shared empty answer keeps
 *  the memo's identity stable. */
const NO_LESSONS: Record<string, RosterOverride> = {};

/** What a period is called under the ensemble's name: a concert says so and
 *  carries its title ("Concert — Midnight Ball"); a rehearsal keeps its own
 *  wording, so a rehearsal's row reads exactly as it did before concert roll. */
function concertTag(e: CalendarEvent | null): string {
  return e?.type === 'Concert' ? `Concert${e.title ? `: ${e.title}` : ''}` : '';
}

export function AttendanceView({ initialEnsembleId, initialDate, initialEventId, onNavigate, onTracker, allowedEnsembleIds, assistantMode }: {
  initialEnsembleId?: string | null;
  /** Open on this day (a "roll was never taken yesterday" nudge lands on
   *  yesterday, not today). */
  initialDate?: string;
  /** With `initialEnsembleId`: open this exact block, not merely that group's
   *  first one of the day — a concert night often has a dress rehearsal too. */
  initialEventId?: string;
  onNavigate?: import('../types-nav').DirNavigate;
  /** The director's: opens the Tracker, in this screen's place. */
  onTracker?: () => void;
  /** Restrict everything (periods, worklist, ad-hoc picker) to these
   *  ensembles — the Student Assistant's assigned set. Omitted = all. */
  allowedEnsembleIds?: string[];
  /** Student Assistant shell: skips the contacts listener (firestore.rules
   *  bars assistants from contact PII). */
  assistantMode?: boolean;
}) {
  const { ensembles: allEnsembles, loading: ensLoading } = useEnsembles();
  const { events, loading: eventsLoading } = useEvents();
  const [date, setDate] = useState(() => initialDate ?? todayStr());
  const [showCal, setShowCal] = useState(false);
  const [period, setPeriod] = useState<Period | null>(null);
  const [calCursor, setCalCursor] = useState(() => { const d = parseDate(initialDate ?? todayStr()); d.setDate(1); return d; });

  const ensembles = useMemo(
    () => allowedEnsembleIds ? allEnsembles.filter(e => allowedEnsembleIds.includes(e.id)) : allEnsembles,
    [allEnsembles, allowedEnsembleIds],
  );
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const isToday = date === todayStr();

  // Periods for the selected day: one per (roll-taking event × ensemble) —
  // rehearsals, sectionals, classes, and concerts (#concert-roll).
  const periods = useMemo<Period[]>(() => {
    const out: Period[] = [];
    for (const e of events) {
      if (e.date !== date) continue;
      if (!takesRoll(e)) continue;
      for (const ensId of e.ensembleIds) {
        if (allowedEnsembleIds && !allowedEnsembleIds.includes(ensId)) continue;
        out.push({ event: e, ensembleId: ensId });
      }
    }
    out.sort((a, b) => (a.event?.startTime ?? '99').localeCompare(b.event?.startTime ?? '99'));
    return out;
  }, [events, date, allowedEnsembleIds]);

  const [level1View, setLevel1View] = useState<'day' | 'list'>('day');
  // List view: every roll-taking event in a window (one row per ensemble)
  // with its roll status — a "what still needs roll" worklist across days.
  const rollWorklist = useMemo(() => {
    const from = addDays(todayStr(), -21), to = addDays(todayStr(), 90);
    const rows: { event: CalendarEvent; ensembleId: string }[] = [];
    for (const e of events) {
      if (!takesRoll(e)) continue;
      if (e.date < from || e.date > to) continue;
      for (const ensId of e.ensembleIds) {
        if (allowedEnsembleIds && !allowedEnsembleIds.includes(ensId)) continue;
        rows.push({ event: e, ensembleId: ensId });
      }
    }
    rows.sort((a, b) => a.event.date.localeCompare(b.event.date) || (a.event.startTime ?? '99').localeCompare(b.event.startTime ?? '99'));
    return rows;
  }, [events, allowedEnsembleIds]);

  // If arriving from a "Take Roll" jump, open that ensemble's period for the day
  // — but only after events have loaded, otherwise we'd land in ad-hoc (untagged)
  // roll even when a rehearsal IS scheduled, defeating per-period attendance.
  // With an event id the exact block opens; without one, the group's first.
  useEffect(() => {
    if (!initialEnsembleId || eventsLoading) return;
    setPeriod(prev => prev ?? (
      periods.find(x => x.ensembleId === initialEnsembleId && (!initialEventId || x.event?.id === initialEventId))
      ?? { event: null, ensembleId: initialEnsembleId }
    ));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEnsembleId, initialEventId, eventsLoading, periods.length]);

  if (ensLoading) return <div className="dir-loading">Loading…</div>;
  const trackerRow = onTracker && <MoreRow label="Tracker" note="Absences and lateness, by student" Icon={BarChart3} onClick={onTracker} />;
  if (ensembles.length === 0) {
    return (
      <>
        {onTracker && (
          <div className="dir-quiet-top">
            <DirPageHead
              title="Take Roll"
              more={<>
                {trackerRow}
              </>}
            />
          </div>
        )}
        <div className="dir-empty">
          <Users size={40} />
          <h3>No ensembles yet</h3>
          <p>Add ensembles and students in the Roster tab first.</p>
        </div>
      </>
    );
  }

  if (period) {
    return (
      <RollPeriod
        date={date}
        period={period}
        ensemble={ensembleMap[period.ensembleId]}
        onBack={() => setPeriod(null)}
        onNavigate={onNavigate}
        assistantMode={assistantMode}
      />
    );
  }

  // ── Level 1: pick a day, then a period ──
  const cells = (() => {
    const y = calCursor.getFullYear(), mo = calCursor.getMonth();
    const first = new Date(y, mo, 1).getDay();
    const n = new Date(y, mo + 1, 0).getDate();
    const out: (string | null)[] = [];
    for (let i = 0; i < first; i++) out.push(null);
    for (let d = 1; d <= n; d++) out.push(toDateStr(new Date(y, mo, d)));
    while (out.length % 7 !== 0) out.push(null);
    return out;
  })();
  const daysWithRehearsal = new Set(events
    .filter(e => takesRoll(e)
      && (!allowedEnsembleIds || e.ensembleIds.some(id => allowedEnsembleIds.includes(id))))
    .map(e => e.date));
  const dateLabel = parseDate(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  // Roll for a group with nothing scheduled: under More, or on the page when
  // the day is empty and it is the only thing to do.
  const anyGroup = (
    <div className="dir-ens-filter">
      <Pick
        className="dir-select dir-ens-filter-select"
        value=""
        aria-label="Take roll for an ensemble"
        onChange={e => { const id = e.target.value; if (id) setPeriod({ event: periods.find(p => p.ensembleId === id)?.event ?? null, ensembleId: id }); }}
      >
        <option value="">Choose an ensemble…</option>
        {musicEnsembles(ensembles).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
      </Pick>
    </div>
  );

  return (
    <div>
      {level1View === 'list' && <DirBack to="One day" title="List" onBack={() => setLevel1View('day')} />}
      {level1View === 'day' ? (
      <>
      <div className="dir-quiet-top">
        <DirPageHead
          title="Take Roll"
          more={<>
            {(periods.length > 0 || eventsLoading) && <div className="dir-more-field"><span>Take roll for any ensemble</span>{anyGroup}</div>}
            <MoreRow label="List" note="The last three weeks and what is ahead, with who took each roll" Icon={LayoutList} onClick={() => setLevel1View('list')} />
            {trackerRow}
            {onNavigate && <MoreRow label="Move a student" note="Subs and pull-outs" Icon={UserCog} onClick={() => onNavigate('scheduleChanges')} />}
          </>}
        />
      </div>
      {/* Date navigation — any date, both directions */}
      <div className="dir-cal-nav">
        <button className="dir-date-nav-btn" onClick={() => setDate(d => addDays(d, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
        <button className="dir-cal-month" onClick={() => setShowCal(s => !s)}>
          <CalendarDays size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
          {dateLabel}{isToday ? '' : ''}
        </button>
        <button className="dir-date-nav-btn" onClick={() => setDate(d => addDays(d, 1))} aria-label="Next day"><ChevronRight size={18} /></button>
      </div>
      {!isToday && (
        <button className="dir-link-btn" style={{ display: 'block', margin: '0 auto 6px' }} onClick={() => setDate(todayStr())}>Jump to today</button>
      )}

      {/* Month picker */}
      {showCal && (
        <div className="dir-cal" style={{ marginBottom: 10 }}>
          <div className="dir-cal-nav" style={{ padding: '4px 0' }}>
            <button className="dir-date-nav-btn" onClick={() => setCalCursor(c => new Date(c.getFullYear(), c.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
            <span className="dir-cal-month">{calCursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
            <button className="dir-date-nav-btn" onClick={() => setCalCursor(c => new Date(c.getFullYear(), c.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
          </div>
          <div className="dir-cal-weekdays">{['S','M','T','W','T','F','S'].map((d, i) => <div key={i} className="dir-cal-weekday">{d}</div>)}</div>
          <div className="dir-cal-grid">
            {cells.map((d, i) => d === null ? <div key={i} className="dir-cal-cell empty" /> : (
              <button key={i} className={`dir-cal-cell ${d === date ? 'selected' : ''} ${d === todayStr() ? 'today' : ''}`} onClick={() => { setDate(d); setShowCal(false); }}>
                <span className="dir-cal-day">{parseDate(d).getDate()}</span>
                <span className="dir-cal-dots">{daysWithRehearsal.has(d) && <span className="dir-cal-dot" style={{ background: 'var(--dir-blue)' }} />}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Periods for the day */}
      <div className="dir-form-section-label" style={{ padding: '4px 16px' }}>Rehearsals and concerts this day: tap to take roll</div>
      {periods.length === 0 ? (
        <div className="dir-empty-inline" style={{ margin: '0 16px 12px' }}>No rehearsals or concerts scheduled. Pick an ensemble below to take roll anyway.</div>
      ) : (
        <div style={{ padding: '0 16px' }}>
          {periods.map((p, i) => {
            const ens = ensembleMap[p.ensembleId];
            return (
              <button key={i} className="dir-ens-row dir-sc-pick" onClick={() => setPeriod(p)}>
                <span className="dir-ens-swatch" style={{ background: ens ? ensembleColor(ens) : '#94a3b8' }} />
                <div className="dir-ens-info">
                  <div className="dir-ens-name"><ClipboardList size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />{ens?.name ?? 'Ensemble'}</div>
                  <div className="dir-ens-sub">
                    {concertTag(p.event) && <>{concertTag(p.event)}{p.event?.startTime ? '\u00a0· ' : ''}</>}
                    {p.event?.startTime ? <><Clock size={11} style={{ verticalAlign: '-1px' }} /> {keepTimes(formatTimeRange(p.event.startTime, p.event.endTime))}</> : (concertTag(p.event) ? '' : 'Rehearsal')}
                    {p.event?.location ? `\u00a0· ${p.event.location}` : ''}
                  </div>
                  {p.event && isSharedBlock(p.event) && (
                    <div className="dir-ens-sub">
                      <span className="dir-shared-badge">⇄ Combined</span>{' '}
                      with {p.event.ensembleIds
                        .filter(id => id !== p.ensembleId)
                        .map(id => ensembleMap[id]?.name ?? id)
                        .join(', ')}
                    </div>
                  )}
                </div>
                <ChevronRight size={18} style={{ opacity: 0.45, flexShrink: 0 }} />
              </button>
            );
          })}
        </div>
      )}

      {periods.length === 0 && !eventsLoading && anyGroup}
      </>
      ) : (
        <div style={{ padding: '0 16px' }}>
          <div className="dir-form-section-label" style={{ padding: '4px 0' }}>Rehearsals and concerts: tap to take roll</div>
          {rollWorklist.length === 0 ? (
            <div className="dir-empty-inline">No rehearsals or concerts in this window.</div>
          ) : rollWorklist.map(({ event: e, ensembleId }, i) => {
            const ens = ensembleMap[ensembleId];
            const taken = e.rollTaken?.[ensembleId];
            return (
              <button key={i} className="dir-ens-row dir-sc-pick" onClick={() => { setDate(e.date); setPeriod({ event: e, ensembleId }); }}>
                <span className="dir-ens-swatch" style={{ background: ens ? ensembleColor(ens) : '#94a3b8' }} />
                <div className="dir-ens-info">
                  <div className="dir-ens-name">{ens?.name ?? 'Ensemble'}&nbsp;· {parseDate(e.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</div>
                  <div className="dir-ens-sub">
                    {concertTag(e) ? `${concertTag(e)}\u00a0· ` : ''}
                    {taken ? `✓ Roll taken${taken.by ? ` by ${taken.by}${taken.byRole === 'assistant' ? ' (Student Assistant)' : ''}` : ''}` : 'Not taken'}
                    {e.startTime ? `\u00a0· ${keepTimes(formatTimeRange(e.startTime, e.endTime))}` : ''}
                  </div>
                </div>
                <ChevronRight size={18} style={{ opacity: 0.45, flexShrink: 0 }} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Roll for one period = (date, ensemble, optional specific rehearsal event). */
function RollPeriod({ date, period, ensemble, onBack, onNavigate, assistantMode }: {
  date: string; period: Period; ensemble?: Ensemble; onBack: () => void;
  onNavigate?: import('../types-nav').DirNavigate;
  assistantMode?: boolean;
}) {
  const { students: allStudents } = useStudents();
  const { ensembles: allEnsembles } = useEnsembles();
  const { overrides, addOverride, deleteOverride } = useRosterOverrides();
  const { events, updateEvent } = useEvents();
  const { records: dayRecords } = useDayAttendance(date);
  const { records: historyRecords } = useAllAttendance();
  const { contacts } = useContacts(!assistantMode);
  const [showSummary, setShowSummary] = useState(false);
  const eventsById = useMemo(() => Object.fromEntries(events.map(e => [e.id, e])), [events]);
  const eventId = period.event?.id ?? null;
  const ensembleId = period.ensembleId;
  // A concert takes the same four marks as a rehearsal (#concert-roll). What
  // differs: no lesson pull-outs (those are rehearsal-time), and directors get
  // "Excuse…" — an advance, recorded excusal — for a concert still to come.
  // An assistant or applied teacher cannot file one (`canFile`), so for them
  // the row is simply the four marks.
  const isConcert = period.event?.type === 'Concert';
  const { canFile, fileExcusal } = useConcertExcusals();
  const canExcuse = isConcert && canFile && !!period.event && period.event.date >= todayStr();
  const [excusing, setExcusing] = useState<Student | null>(null);
  const { recordMap, toggleAttendance } = useAttendance(date, ensembleId, eventId);
  const { absences: plannedAbsences } = usePlannedAbsences();
  const { tardies } = useSchoolDayTardies();
  // Students removed from THIS roster today by a pull override (not lessons):
  // they must never just vanish — show who, why, and for how long.
  const pulledToday = useMemo(() => {
    const ctx = { ensembleId, date, eventId: eventId ?? undefined, eventsById };
    return overrides
      .filter(o => o.ensembleId === ensembleId && o.action === 'remove' && !o.kind && overrideApplies(o, ctx))
      .map(o => ({ o, student: allStudents.find(st => st.id === o.studentId) }));
  }, [overrides, ensembleId, date, eventId, eventsById, allStudents]);

  // #absence-report: a report naming specific ensembles only shows on THOSE
  // rolls. Absent/empty ensembleIds is the original button's meaning ("out
  // for the day") and both pre-existing writers never set the field at all,
  // so they keep showing on every roll for that student and date, exactly as
  // before this widening.
  const plannedByStudent = useMemo(() => Object.fromEntries(
    plannedAbsences
      .filter(a => a.date === date && a.status !== 'dismissed' && plannedAbsenceAppliesToRoll(a.ensembleIds, ensembleId))
      .map(a => [a.studentId, a]),
  ), [plannedAbsences, date, ensembleId]);

  // Late to school today (#tardies). Shown as a chip beside the name, never as
  // a mark: a student can be late to the building and still walk into this
  // rehearsal on time, and conflating the two is what this separates.
  const tardyByStudent = useMemo(() => Object.fromEntries(
    tardies.filter(t => t.date === date).map(t => [t.studentId, t]),
  ), [tardies, date]);

  const ctx = { ensembleId, date, eventId: eventId ?? undefined, eventsById };
  const resolved = useMemo(() => {
    const base = resolveRoster(allStudents, overrides, ctx);
    const seen = new Set(base.map(r => r.student.id));
    const extras = (period.event?.studentIds ?? [])
      .map(id => allStudents.find(s => s.id === id && s.status === 'Active'))
      .filter((s): s is Student => !!s && !seen.has(s.id))
      .map(student => ({ student, isSub: false }));
    return [...base, ...extras];
  }, [allStudents, overrides, ensembleId, date, eventId, eventsById, period.event?.studentIds]);
  const lessons = useMemo(
    () => (isConcert ? NO_LESSONS : lessonsFor(overrides, { ensembleId, date, eventId: eventId ?? undefined, eventsById })),
    [isConcert, overrides, ensembleId, date, eventId, eventsById],
  );

  const [toggleError, setToggleError] = useState('');
  // Status-strip highlight filter (redesign Phase 6). Dims non-matching rows
  // instead of removing them: the list must NEVER reflow under a pending tap
  // mid-roll (marked rows vanishing shifted the next tap onto the wrong
  // student). Attendance stays exception-only — Present is always derived.
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | 'Unmarked' | null>(null);
  const [lessonStudent, setLessonStudent] = useState<Student | null>(null);
  const [viewingStudentId, setViewingStudentId] = useState<string | null>(null);
  const [chartView, setChartView] = useState(false);
  const [sort, setSort] = useState<StudentSort>('scoreOrder');
  // Take Roll list order: score order (default) or last name, reusing the
  // app's shared sort logic — Violin I/II already rank distinctly there.
  // Chart view keeps its seating-chart section order and is left untouched.
  const orderedRoster = useMemo(() => {
    const subIds = new Set(resolved.filter(r => r.isSub).map(r => r.student.id));
    return sortStudents(resolved.map(r => r.student), sort)
      .map(student => ({ student, isSub: subIds.has(student.id) }));
  }, [resolved, sort]);
  const { charts } = useSeatingCharts(ensembleId);
  const latestChart = charts[0] ?? null;
  // On a concert, an excused student's seat must not still be there to tap
  // (#concert-roll). The chart itself is never edited — it is the ensemble's
  // audition order and serves every concert it is attached to — so the seat is
  // filtered on the way out, exactly as the printed program does it.
  const chartSections = useMemo(
    () => {
      if (!latestChart) return [];
      if (!isConcert) return latestChart.sections;
      return seatsPlaying(latestChart.sections, removedIds(overrides, { ensembleId, date, eventId: eventId ?? undefined, eventsById }));
    },
    [latestChart, isConcert, overrides, ensembleId, date, eventId, eventsById],
  );

  // Instrumentation-gap warning (#29): every player of an instrument is out.
  const gapWarning = useMemo(() => {
    const out = new Set(Object.values(recordMap)
      .filter(r => isAbsentMark(r.status))
      .map(r => r.studentId));
    const byInstr = new Map<string, { total: number; present: number }>();
    for (const { student } of resolved) {
      const k = student.instrument || 'Unknown';
      const e = byInstr.get(k) ?? { total: 0, present: 0 };
      e.total += 1;
      if (!out.has(student.id)) e.present += 1;
      byInstr.set(k, e);
    }
    const missing = [...byInstr.entries()].filter(([, v]) => v.total > 0 && v.present === 0).map(([k]) => k);
    return missing;
  }, [recordMap, resolved]);

  const lessonCount = Object.keys(lessons).length;
  const exceptionCount = Object.values(recordMap).filter(r => r.status !== 'Lesson').length;
  const statusCounts = useMemo(() => {
    const c = { Absent: 0, Late: 0, Excused: 0, LateExcused: 0 };
    for (const r of Object.values(recordMap)) {
      if (r.status in c) c[r.status as keyof typeof c] += 1;
    }
    return c;
  }, [recordMap]);
  const unmarkedCount = resolved.filter(({ student }) => !recordMap[student.id] && !lessons[student.id]).length;
  function rowMatchesFilter(studentId: string): boolean {
    if (!statusFilter) return true;
    if (statusFilter === 'Unmarked') return !recordMap[studentId] && !lessons[studentId];
    if (statusFilter === 'Lesson') return Boolean(lessons[studentId]) || recordMap[studentId]?.status === 'Lesson';
    return recordMap[studentId]?.status === statusFilter;
  }
  function toggleFilter(f: AttendanceStatus | 'Unmarked') {
    setStatusFilter(cur => (cur === f ? null : f));
  }

  // Same-day context from OTHER periods/ensembles (#25).
  const dayContext = useMemo(() => {
    const m: Record<string, { label: string; status: string }[]> = {};
    for (const r of dayRecords) {
      if (r.ensembleId === ensembleId && (r.eventId ?? null) === (eventId ?? null)) continue;
      (m[r.studentId] ??= []).push({ label: r.ensembleId, status: r.status });
    }
    return m;
  }, [dayRecords, ensembleId, eventId]);

  // Last-5-rehearsals mini-history dots per student (#25).
  const history5 = useMemo(() => {
    const byStudent: Record<string, string[]> = {};
    const mine = historyRecords
      .filter(r => r.ensembleId === ensembleId && r.date < date)
      .sort((a, b) => b.date.localeCompare(a.date));
    for (const r of mine) {
      (byStudent[r.studentId] ??= []);
      if (byStudent[r.studentId].length < 5) byStudent[r.studentId].push(r.status);
    }
    return byStudent;
  }, [historyRecords, ensembleId, date]);

  // Roll receipt (#22): stamp the event whenever the summary is opened —
  // including WHO finished roll, so the director side can show when it was
  // the Student Assistant.
  async function stampReceipt() {
    if (!period.event) return;
    const absent = Object.values(recordMap).filter(r => r.status === 'Absent').length;
    const by = currentDirectorName();
    try {
      await updateEvent(period.event.id, {
        rollTaken: {
          ...(period.event.rollTaken ?? {}),
          [ensembleId]: { at: Date.now(), absent, ...(by ? { by } : {}), byRole: currentDirectorRole() },
        },
      });
      recordActivity('attendance.save', ensemble?.name);
    } catch { /* non-fatal */ }
  }
  const dateLabel = parseDate(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const timeLabel = period.event?.startTime ? formatTimeRange(period.event.startTime, period.event.endTime) : '';
  // Existing receipt for this period — surfaces "roll taken by …" on any day.
  const receipt = period.event?.rollTaken?.[ensembleId];

  async function handleToggle(studentId: string, status: AttendanceStatus) {
    setToggleError('');
    // Silently record minutes-late for the Tracker (#25) when marking Late
    // (or Late Excused) today.
    let minutesLate: number | undefined;
    if ((status === 'Late' || status === 'LateExcused') && date === todayStr() && period.event?.startTime) {
      const [h, m] = period.event.startTime.split(':').map(Number);
      const now = new Date();
      minutesLate = Math.max(0, now.getHours() * 60 + now.getMinutes() - (h * 60 + m));
    }
    try { await toggleAttendance(studentId, status, minutesLate ? { minutesLate } : undefined); }
    catch (e) { setToggleError(plainError(e, 'Could not save. Try again.')); }
  }

  async function handleLessonTap(student: Student) {
    const existing = lessons[student.id];
    if (existing) {
      const win = existing.startTime && existing.endTime ? ` (${existing.startTime}–${existing.endTime})` : '';
      if (!(await ask(`Remove ${student.name}'s lesson pull-out${win}? They'll be expected for the full rehearsal.`, 'Remove'))) return;
      setToggleError('');
      try { await deleteOverride(existing.id); }
      catch (e) { setToggleError(plainError(e, 'Could not remove the lesson. Try again.')); }
      return;
    }
    if (recordMap[student.id]?.status === 'Lesson') { await handleToggle(student.id, 'Lesson'); return; }
    setLessonStudent(student);
  }

  async function saveLesson(start: string, end: string, note: string) {
    if (!lessonStudent) return;
    setToggleError('');
    try {
      await addOverride({
        studentId: lessonStudent.id, ensembleId, action: 'remove', scope: 'range',
        startDate: date, endDate: date, startTime: start,
        endTime: end <= start ? addMinutesToTime(start, 30) : end,
        kind: 'lesson', reason: note.trim() || undefined,
      });
      setLessonStudent(null);
    } catch (e) { setToggleError(plainError(e, 'Could not save the lesson. Try again.')); }
  }

  return (
    <div>
      <div className="dir-roll-sticky-top" data-event-type={period.event?.type}>
      <div className="dir-sc-panel-head">
        <button className="dir-drawer-back" onClick={onBack}><ChevronLeft size={18} /> Back</button>
        <div className="dir-sc-student" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="dir-ens-swatch" style={{ background: ensemble ? ensembleColor(ensemble) : '#94a3b8', height: 26 }} />
          <div>
            <div className="dir-sc-student-name" style={{ fontSize: 17 }}>{ensemble?.name ?? 'Roll'}</div>
            <div className="dir-ens-sub">{dateLabel}{timeLabel ? keepTimes(` · ${timeLabel}`) : ''}</div>
            {isConcert && <div className="dir-ens-sub dir-roll-concert">{concertTag(period.event)}</div>}
            {receipt?.by && (
              <div className="dir-ens-sub">
                ✓ Roll taken by {receipt.by}{receipt.byRole === 'assistant' ? ' (Student Assistant)' : ''}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="dir-att-summary dir-att-strip">
        <button className={`dir-att-chip${statusFilter === null ? ' on' : ''}`} onClick={() => setStatusFilter(null)}>
          <strong>{resolved.length}</strong> on roster
        </button>
        {exceptionCount === 0 && <span className="dir-att-allpresent">All present</span>}
        {statusCounts.Absent > 0 && (
          <button className={`dir-att-chip absent${statusFilter === 'Absent' ? ' on' : ''}`} onClick={() => toggleFilter('Absent')}>
            <strong>{statusCounts.Absent}</strong> Absent
          </button>
        )}
        {statusCounts.Late > 0 && (
          <button className={`dir-att-chip late${statusFilter === 'Late' ? ' on' : ''}`} onClick={() => toggleFilter('Late')}>
            <strong>{statusCounts.Late}</strong> Late
          </button>
        )}
        {statusCounts.Excused > 0 && (
          <button className={`dir-att-chip excused${statusFilter === 'Excused' ? ' on' : ''}`} onClick={() => toggleFilter('Excused')}>
            <strong>{statusCounts.Excused}</strong> Abs Exc
          </button>
        )}
        {statusCounts.LateExcused > 0 && (
          <button className={`dir-att-chip lateexcused${statusFilter === 'LateExcused' ? ' on' : ''}`} onClick={() => toggleFilter('LateExcused')}>
            <strong>{statusCounts.LateExcused}</strong> Late Exc
          </button>
        )}
        {lessonCount > 0 && (
          <button className={`dir-att-chip lesson${statusFilter === 'Lesson' ? ' on' : ''}`} onClick={() => toggleFilter('Lesson')}>
            <strong>{lessonCount}</strong> Lessons
          </button>
        )}
        {unmarkedCount > 0 && exceptionCount > 0 && (
          <button className={`dir-att-chip${statusFilter === 'Unmarked' ? ' on' : ''}`} onClick={() => toggleFilter('Unmarked')}>
            <strong>{unmarkedCount}</strong> Unmarked
          </button>
        )}
        {pulledToday.length > 0 && <>&nbsp;· <strong>{pulledToday.length}</strong> pulled</>}
        {onNavigate && (
          <button className="dir-link-btn" style={{ marginLeft: 'auto' }} onClick={() => onNavigate('scheduleChanges', { ensembleId })}>
            Move a Student
          </button>
        )}
      </div>
      </div>

      {/* Every pull is documented HERE, where roll is taken — name, why, how long. */}
      {pulledToday.length > 0 && (
        <div className="dir-pulled-strip">
          {pulledToday.map(({ o, student }) => (
            <div key={o.id} className="dir-pulled-row">
              <span className="dir-pulled-name">{student?.name ?? 'Student'}</span>
              <span className="dir-pulled-why">
                pulled {o.scope === 'event' ? 'for this event' : o.startDate === o.endDate ? 'today' : `${o.startDate} → ${o.endDate}`}
                {': '}{o.reason || 'no reason recorded'}
              </span>
              {onNavigate && (
                <button className="dir-link-btn" onClick={() => onNavigate('scheduleChanges', { ensembleId, studentId: o.studentId })}>
                  Adjust
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {toggleError && (
        <div className="dir-att-summary" style={{ color: 'var(--dir-danger)', background: 'var(--dir-absent-bg)' }}>⚠ {toggleError}</div>
      )}

      {gapWarning.length > 0 && (
        <div className="dir-gap-warning">🎺 Section gap: no {gapWarning.join(', ')} present today</div>
      )}

      {latestChart && (
        <div style={{ padding: '0 16px 8px' }}>
          <button className="dir-tool-btn" onClick={() => setChartView(v => !v)}>
            {chartView ? '📋 List view' : '🪑 Chart view'}
          </button>
        </div>
      )}

      {chartView && latestChart ? (
        <div className="dir-chart-roll">
          <div className="dir-field-hint" style={{ padding: '0 16px 8px' }}>
            Tap a chair: Present → Absent → Late → Present.
          </div>
          {chartSections.map((sec, i) => (
            <div key={i} className="dir-chart-section">
              <div className="dir-form-section-label" style={{ padding: '0 16px' }}>{sec.section}</div>
              <div className="dir-chart-seats">
                {sec.seats.map((seat, j) => {
                  const st = recordMap[seat.studentId]?.status;
                  const stu = allStudents.find(x => x.id === seat.studentId);
                  const cycle = () => {
                    if (!st) handleToggle(seat.studentId, 'Absent');
                    else if (st === 'Absent') handleToggle(seat.studentId, 'Late');
                    else handleToggle(seat.studentId, st as AttendanceStatus); // tapping current clears
                  };
                  return (
                    <div key={seat.studentId} className={`dir-chart-seat ${st ? st.toLowerCase() : 'present'}`}>
                      <button type="button" className="dir-chart-seat-main" onClick={cycle}>
                        <span className="dir-chart-seat-num">{j + 1}</span>
                        {/* A seat is too small for a whole name, so it is the
                            surname — through the one parser, not a split on
                            the comma, which printed the middle initial for
                            the roster's "First Last" records. */}
                        <span className="dir-chart-seat-name">{stu?.preferredName || (stu && lastName(stu.name)) || '—'}</span>
                        {st && <span className="dir-chart-seat-status">{ATTENDANCE_STATUS_LABEL[st]}</span>}
                      </button>
                      {stu && (
                        <button
                          type="button"
                          className="dir-chart-seat-open"
                          title={`Open ${stu.name}`}
                          onClick={() => setViewingStudentId(stu.id)}
                        >
                          i
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
      <>
      {resolved.length > 0 && (
        <div style={{ padding: '4px 16px 8px' }}>
          <SortToggle value={sort} onChange={setSort} />
        </div>
      )}
      <div className="dir-student-list">
        {resolved.length === 0 ? (
          <div className="dir-empty"><Users size={40} /><h3>No active students</h3><p>Add students to this ensemble in the Roster tab.</p></div>
        ) : (
          orderedRoster.map(({ student, isSub }) => (
            <div key={student.id} className={rowMatchesFilter(student.id) ? undefined : 'dir-roll-dim'}>
            <StudentCard
              student={student}
              record={recordMap[student.id]}
              onToggle={handleToggle}
              isSub={isSub}
              lesson={lessons[student.id]}
              onLesson={isConcert ? undefined : handleLessonTap}
              onExcuse={canExcuse ? setExcusing : undefined}
              plannedAbsence={plannedByStudent[student.id]}
              schoolTardy={tardyByStudent[student.id]}
              dayContext={dayContext[student.id]}
              history={history5[student.id]}
              onOpenStudent={setViewingStudentId}
            />
            </div>
          ))
        )}
      </div>
      </>
      )}

      <div className="dir-roll-sticky-bottom" style={{ padding: '8px 16px calc(8px + env(safe-area-inset-bottom))' }}>
        <button
          className="dir-btn dir-btn-primary"
          style={{ width: '100%' }}
          onClick={() => { stampReceipt(); setShowSummary(true); }}
        >
          <CheckCheck size={16} style={{ verticalAlign: '-3px' }} /> Finish roll: summary
        </button>
      </div>

      {showSummary && (
        <AbsenteeSummary
          records={Object.values(recordMap)}
          students={allStudents}
          contacts={contacts}
          ensembles={allEnsembles}
          ensembleName={ensemble?.name ?? ''}
          dateLabel={dateLabel}
          occasion={isConcert ? 'concert' : 'rehearsal'}
          onClose={() => setShowSummary(false)}
        />
      )}

      {excusing && period.event && (
        <QuickExcusalSheet
          student={excusing}
          event={period.event}
          students={allStudents}
          overrides={overrides}
          eventsById={eventsById}
          fileExcusal={fileExcusal}
          onClose={() => setExcusing(null)}
        />
      )}

      {lessonStudent && (
        <LessonSheet
          student={lessonStudent}
          defaultStart={period.event?.startTime || '15:00'}
          onClose={() => setLessonStudent(null)}
          onSave={saveLesson}
        />
      )}

      {viewingStudentId && (() => {
        const stu = allStudents.find(s => s.id === viewingStudentId);
        if (!stu) return null;
        return (
          <StudentDetail
            student={stu}
            students={allStudents}
            contact={contacts[stu.id] ?? null}
            ensembles={allEnsembles}
            onEdit={assistantMode ? undefined : () => {
              setViewingStudentId(null);
              onNavigate?.('roster', { studentId: stu.id, ensembleId });
            }}
            onClose={() => setViewingStudentId(null)}
          />
        );
      })()}
    </div>
  );
}

/** Small sheet: a lesson is a TIME WINDOW, not the whole rehearsal. */
function LessonSheet({ student, defaultStart, onClose, onSave }: {
  student: Student; defaultStart: string; onClose: () => void;
  onSave: (start: string, end: string, note: string) => Promise<void>;
}) {
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState(() => addMinutesToTime(defaultStart, 50));
  const [note, setNote] = useState('');
  const { typed, leave } = useLeaveForm({ start, end, note });
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(onClose), true, { closeOnBack: true });
  const [saving, setSaving] = useState(false);

  return (
    <div className="dir-drawer-overlay" data-typed={typed} {...backdropClose(() => leave(onClose))}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label="Lesson" tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title"><GraduationCap size={17} style={{ verticalAlign: '-3px' }} /> Lesson: {student.name}</span>
          <button className="dir-drawer-close" onClick={() => leave(onClose)}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-field-hint" style={{ marginBottom: 10 }}>
            The student is out only for this window and counts as present for the rest of rehearsal.
          </div>
          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Lesson starts</label>
              <input className="dir-input" type="time" value={start} onChange={e => setStart(e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label">Lesson ends</label>
              <input className="dir-input" type="time" value={end} onChange={e => setEnd(e.target.value)} />
            </div>
          </div>
          <div className="dir-field">
            <label className="dir-label">Reason *</label>
            <div className="dir-field-row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
              {['Applied lesson', 'Another ensemble', 'Released from school'].map(r => (
                <button key={r} type="button" className="dir-tool-btn" onClick={() => setNote(n => n.startsWith(r) ? n : `${r}${n ? `: ${n}` : ''}`)}>
                  {r}
                </button>
              ))}
            </div>
            <LineBox className="dir-input" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Applied lesson, Dr. Rivera" />
            <div className="dir-field-hint">Every pull-out is documented: this shows on the roll card and Who's Out.</div>
          </div>
        </div>
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={() => leave(onClose)}>Cancel</button>
          <button className="dir-btn dir-btn-primary" disabled={saving || !note.trim()}
            onClick={async () => { setSaving(true); try { await onSave(start, end, note); } finally { setSaving(false); } }}>
            {saving ? 'Saving…' : 'Save lesson'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Post-roll absentee summary (#23): who's out, one tap to act on it. */
function AbsenteeSummary({ records, students, contacts, ensembles, ensembleName, dateLabel, occasion, onClose }: {
  records: { studentId: string; status: string; startTime?: string; endTime?: string }[];
  students: Student[];
  contacts: Record<string, StudentContact>;
  ensembles: Ensemble[];
  ensembleName: string;
  dateLabel: string;
  /** What the roll was for — the email to a family names it ("…at today's
   *  Symphony concert"), and a concert absence must not read as a rehearsal. */
  occasion: 'rehearsal' | 'concert';
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const nameOf = (id: string) => students.find(s => s.id === id)?.name ?? 'Student';
  const flagged = records.filter(r => isRollException(r.status as AttendanceStatus));
  const absent = flagged.filter(r => r.status === 'Absent');
  const late = flagged.filter(r => r.status === 'Late');
  const absExc = flagged.filter(r => r.status === 'Excused');
  const lateExc = flagged.filter(r => r.status === 'LateExcused');

  function copyForTeams() {
    const lines = [
      `${ensembleName}: ${dateLabel}`,
      ...(absent.length ? [`Absent: ${absent.map(r => nameOf(r.studentId)).join(', ')}`] : []),
      ...(late.length ? [`Late: ${late.map(r => nameOf(r.studentId)).join(', ')}`] : []),
      ...(absExc.length ? [`Absent (Excused): ${absExc.map(r => nameOf(r.studentId)).join(', ')}`] : []),
      ...(lateExc.length ? [`Late (Excused): ${lateExc.map(r => nameOf(r.studentId)).join(', ')}`] : []),
      ...(flagged.length === 0 ? ['Everyone present ✅'] : []),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">Roll summary: {ensembleName}</span>
          <button className="dir-drawer-close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          {flagged.length === 0 ? (
            <div className="dir-empty-inline">🎉 Everyone present. Nothing to follow up.</div>
          ) : (
            flagged.map(r => {
              const stu = students.find(s => s.id === r.studentId);
              // Who to chase about THIS student's absence — the family for a
              // minor, the student themselves for an adult, decided in the one
              // place that decides it (#roster-contact). This used to be
              // `parentEmail || email`, which for a college student wrote to a
              // parent who does not exist.
              const to = stu
                ? rosterRecipients([stu], contacts, 'guardians', ensembles).addresses[0]
                : undefined;
              const call = stu
                ? rosterNumbers([stu], contacts, 'guardians', ensembles).numbers[0]
                : undefined;
              return (
                <div key={r.studentId} className="dir-sub-row">
                  <div className="dir-sub-info">
                    <div className="dir-sub-name">{lastFirst(nameOf(r.studentId))}</div>
                    <div className="dir-sub-instr">{ATTENDANCE_STATUS_LABEL[r.status as AttendanceStatus] ?? r.status}</div>
                  </div>
                  {call && (
                    <a className="dir-icon-btn" href={`tel:${call}`} aria-label="Call"><Phone size={15} /></a>
                  )}
                  {to && (
                    <a
                      className="dir-icon-btn"
                      aria-label="Email"
                      href={`mailto:${to}?subject=${encodeURIComponent(`${ensembleName} attendance: ${dateLabel}`)}&body=${encodeURIComponent(`Hello,\n\n${nameOf(r.studentId)} was marked ${ATTENDANCE_STATUS_LABEL[r.status as AttendanceStatus]?.toLowerCase() ?? r.status.toLowerCase()} at today's ${ensembleName} ${occasion} (${dateLabel}). `)}`}
                    >
                      <Mail size={15} />
                    </a>
                  )}
                </div>
              );
            })
          )}
        </div>
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={onClose}>Close</button>
          <button className="dir-btn dir-btn-primary" onClick={copyForTeams}>
            <Copy size={15} style={{ verticalAlign: '-2px' }} /> {copied ? 'Copied ✓' : 'Copy for Teams'}
          </button>
        </div>
      </div>
    </div>
  );
}
