import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList } from 'lucide-react';
import { useEnsembles } from '../hooks/useEnsembles';
import { useStudents } from '../hooks/useStudents';
import { useEvents } from '../hooks/useEvents';
import { useRosterOverrides } from '../hooks/useRosterOverrides';
import { useDayAttendance, useAllAttendance } from '../hooks/useAttendance';
import { usePlannedAbsences } from '../hooks/usePlannedAbsences';
import { useBulletinQueue } from '../hooks/useBulletinQueue';
import { useAbsenceEmailQueue } from '../hooks/useAbsenceEmailQueue';
import { lastFirst } from '../../shared/personName';
import { lessonsFor, resolveRoster, overrideApplies } from '../rosterResolver';
import { todayStr, addDays, toDateStr, parseDate, formatTimeRange, keepTimes, ensembleColor, musicEnsembles } from '../utils';
import { EnsembleFilter } from '../components/EnsembleFilter';
import type { DirNavigate } from '../types-nav';
import { emptyWhosOutLine } from '../../shared/whimsy';
import { isRollException, ATTENDANCE_STATUS_LABEL } from '../attendanceStatus';
import { ABSENCE_CATEGORY_LABEL } from '../types';

/**
 * Who's Out (replaces the printable "sub sheet"): one live page answering
 * "who is out today, and why" — attendance marks, parent-reported absences
 * (with one-tap Excuse / Dismiss), lesson pull-outs, and guest players —
 * for any date, filterable by ensemble.
 */
export function WhosOutView({ initialDate, initialEnsembleId = '', onNavigate }: {
  initialDate?: string;
  initialEnsembleId?: string;
  onNavigate: DirNavigate;
}) {
  const { ensembles } = useEnsembles();
  const { students } = useStudents();
  const { events } = useEvents();
  const { overrides } = useRosterOverrides();
  const { absences: plannedAbsences } = usePlannedAbsences();

  const [date, setDate] = useState(initialDate ?? todayStr());
  const [ensembleId, setEnsembleId] = useState(initialEnsembleId);
  const [view, setView] = useState<'day' | 'month'>('day');
  const [calCursor, setCalCursor] = useState(() => parseDate(initialDate ?? todayStr()));
  const { records } = useDayAttendance(date);
  const { records: allAtt } = useAllAttendance();
  const { pending: bulletinPending, dismiss: dismissBulletin } = useBulletinQueue(date);
  const { pending: absenceEmailPending, dismiss: dismissAbsenceEmail } = useAbsenceEmailQueue(date);

  const today = todayStr();

  // Month heatmap: roll exceptions per day, optionally scoped to
  // the selected ensemble, plus which days have parent-reported absences.
  const outByDate = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of allAtt) {
      if (!isRollException(r.status)) continue;
      if (ensembleId && r.ensembleId !== ensembleId) continue;
      m[r.date] = (m[r.date] ?? 0) + 1;
    }
    return m;
  }, [allAtt, ensembleId]);
  const plannedByDate = useMemo(() => {
    const s = new Set<string>();
    for (const a of plannedAbsences) if (a.status !== 'dismissed') s.add(a.date);
    return s;
  }, [plannedAbsences]);
  const monthCells = useMemo(() => {
    const y = calCursor.getFullYear(), mo = calCursor.getMonth();
    const first = new Date(y, mo, 1).getDay();
    const n = new Date(y, mo + 1, 0).getDate();
    const out: (string | null)[] = [];
    for (let i = 0; i < first; i++) out.push(null);
    for (let d = 1; d <= n; d++) out.push(toDateStr(new Date(y, mo, d)));
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [calCursor]);
  const studentsById = useMemo(() => Object.fromEntries(students.map(s => [s.id, s])), [students]);
  const eventsById = useMemo(() => Object.fromEntries(events.map(e => [e.id, e])), [events]);
  const dayEvents = useMemo(() => events.filter(e => e.date === date), [events, date]);
  const orderedEnsembles = useMemo(
    () => musicEnsembles([...ensembles].sort((a, b) => a.order - b.order)).filter(e => !ensembleId || e.id === ensembleId),
    [ensembles, ensembleId],
  );

  // Parent/student-reported absences for this date (pending ones are actionable).
  const reported = useMemo(
    () => plannedAbsences
      .filter(a => a.date === date && a.status !== 'dismissed')
      .sort((a, b) => a.studentName.localeCompare(b.studentName)),
    [plannedAbsences, date],
  );

  // Per-ensemble picture: marks, lesson pull-outs, guest players.
  const sections = useMemo(() => orderedEnsembles.map(ens => {
    const marks = records
      .filter(r => r.ensembleId === ens.id && isRollException(r.status))
      .map(r => ({ ...r, student: studentsById[r.studentId] }))
      .filter(r => r.student)
      .sort((a, b) => a.student!.name.localeCompare(b.student!.name));
    const lessons = Object.values(lessonsFor(overrides, { ensembleId: ens.id, date, eventsById }))
      .map(o => ({ ...o, student: studentsById[o.studentId] }))
      .filter(o => o.student);
    const guests = resolveRoster(students, overrides, { ensembleId: ens.id, date, eventsById })
      .filter(r => r.isSub);
    const pulls = overrides
      .filter(o => o.ensembleId === ens.id && o.action === 'remove' && !o.kind && overrideApplies(o, { ensembleId: ens.id, date, eventsById }))
      .map(o => ({ ...o, student: studentsById[o.studentId] }))
      .filter(o => o.student);
    const rehearsal = dayEvents.find(e => e.ensembleIds.includes(ens.id) && e.status !== 'Cancelled');
    return { ens, marks, lessons, guests, pulls, rehearsal };
  }).filter(s => s.marks.length > 0 || s.lessons.length > 0 || s.guests.length > 0 || s.pulls.length > 0 || s.rehearsal),
  [orderedEnsembles, records, studentsById, overrides, date, eventsById, students, dayEvents]);

  const totalOut = sections.reduce((n, s) => n + s.marks.length, 0);
  const totalLessons = sections.reduce((n, s) => n + s.lessons.length, 0);
  const dateLabel = parseDate(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="dir-tab-page">
      {/* View mode: a single day, or a month heatmap of who's out */}
      <div className="dir-mode-toggle">
        <button className={`dir-segment-btn ${view === 'day' ? 'active' : ''}`} onClick={() => setView('day')}>Day</button>
        <button className={`dir-segment-btn ${view === 'month' ? 'active' : ''}`} onClick={() => setView('month')}>Month</button>
      </div>

      {/* Ensemble filter (both views) */}
      {ensembles.length > 1 && (
        <EnsembleFilter ensembles={ensembles} value={ensembleId} onChange={setEnsembleId} />
      )}

      {view === 'month' ? (
        <div className="dir-page-body">
          <div className="dir-cal">
            <div className="dir-cal-nav" style={{ padding: '4px 0' }}>
              <button className="dir-date-nav-btn" onClick={() => setCalCursor(c => new Date(c.getFullYear(), c.getMonth() - 1, 1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
              <span className="dir-cal-month">{calCursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
              <button className="dir-date-nav-btn" onClick={() => setCalCursor(c => new Date(c.getFullYear(), c.getMonth() + 1, 1))} aria-label="Next month"><ChevronRight size={16} /></button>
            </div>
            <div className="dir-cal-weekdays">{['S','M','T','W','T','F','S'].map((d, i) => <div key={i} className="dir-cal-weekday">{d}</div>)}</div>
            <div className="dir-cal-grid">
              {monthCells.map((d, i) => d === null ? <div key={i} className="dir-cal-cell empty" /> : (
                <button key={i} className={`dir-cal-cell ${d === today ? 'today' : ''} ${d === date ? 'selected' : ''}`} onClick={() => { setDate(d); setView('day'); }}>
                  <span className="dir-cal-day">{parseDate(d).getDate()}</span>
                  <span className="dir-cal-dots">
                    {outByDate[d] ? <span className="dir-heat-count">{outByDate[d]}</span> : null}
                    {plannedByDate.has(d) && <span className="dir-cal-dot" style={{ background: '#7c3aed' }} />}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="dir-field-hint">
            Number = students marked out that day{ensembleId ? ' for this ensemble' : ''}; the violet dot flags parent-reported absences. Tap a day for the full breakdown.
          </div>
        </div>
      ) : (
      <>
      {/* Date navigation */}
      <div className="dir-cal-nav">
        <button className="dir-date-nav-btn" onClick={() => setDate(d => addDays(d, -1))} aria-label="Previous day">
          <ChevronLeft size={18} />
        </button>
        <button className="dir-cal-month" onClick={() => setDate(today)} title="Jump back to today">
          {dateLabel}{date === today && <span className="dir-today-badge">Today</span>}
        </button>
        <button className="dir-date-nav-btn" onClick={() => setDate(d => addDays(d, 1))} aria-label="Next day">
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="dir-page-body">
        <div className="dir-att-summary" style={{ borderRadius: 10 }}>
          {totalOut === 0 && reported.length === 0 && totalLessons === 0
            ? <>{emptyWhosOutLine()}</>
            : <>
                <strong>{totalOut}</strong> marked out
                {reported.length > 0 && <>&nbsp;· <strong>{reported.length}</strong> reported ahead</>}
                {totalLessons > 0 && <>&nbsp;· <strong>{totalLessons}</strong> at lessons</>}
              </>}
        </div>

        {/* Reported ahead of time — actionable before or during roll */}
        {reported.length > 0 && (
          <>
            <div className="dir-section-head"><span>Reported ahead of time</span></div>
            {reported.map(a => (
              <div key={a.id} className="dir-sub-row">
                <div className="dir-sub-info">
                  <div className="dir-sub-name">
                    {lastFirst(a.studentName)}
                    {a.category && <span className="dir-office-badge">{ABSENCE_CATEGORY_LABEL[a.category]}</span>}
                    {a.status === 'approved'
                      ? <span className="dir-status-badge excused" style={{ marginLeft: 8 }}>Excused</span>
                      : a.status === 'declined'
                        ? <span className="dir-status-badge absent" style={{ marginLeft: 8 }}>Declined</span>
                        : <span className="dir-status-badge late" style={{ marginLeft: 8 }}>Pending</span>}
                  </div>
                  <div className="dir-sub-instr">
                    {a.reason}
                    {a.ensembleIds && a.ensembleIds.length > 0 && (
                      <>&nbsp;· {a.ensembleIds.map(id => ensembles.find(e => e.id === id)?.name).filter(Boolean).join(', ')}</>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </>
        )}

        {bulletinPending.length > 0 && (
          <>
            <div className="dir-section-head"><span>Office bulletin: needs a name check</span></div>
            {bulletinPending.map(b => (
              <div key={b.id} className="dir-sub-row">
                <div className="dir-sub-info">
                  <div className="dir-sub-name">
                    {b.bulletinName}
                    <span className="dir-office-badge">Office</span>
                  </div>
                  <div className="dir-sub-instr">
                    {b.category}{b.grade ? `\u00a0· grade ${b.grade}` : ''}{b.time ? `\u00a0· ${b.time}` : ''}
                    {b.candidateIds.length > 1 ? '\u00a0· matched more than one music student' : '\u00a0· name unclear on the music roster'}
                    {': mark roll by hand, then dismiss'}
                  </div>
                </div>
                <button type="button" className="dir-link-btn" onClick={() => dismissBulletin(b.id)}>Dismiss</button>
              </div>
            ))}
          </>
        )}

        {absenceEmailPending.length > 0 && (
          <>
            <div className="dir-section-head"><span>Absence email: needs a look</span></div>
            {absenceEmailPending.map(e => (
              <div key={e.id} className="dir-sub-row">
                <div className="dir-sub-info">
                  <div className="dir-sub-name">
                    {e.candidateNames.length > 0 ? e.candidateNames.join(' or ') : e.subject || 'Absence email'}
                    <span className="dir-office-badge">Email</span>
                  </div>
                  <div className="dir-sub-instr">
                    {e.reason}: "{e.snippet}"
                    {', from '}{e.from || 'unknown sender'}
                  </div>
                </div>
                <button type="button" className="dir-link-btn" onClick={() => dismissAbsenceEmail(e.id)}>Dismiss</button>
              </div>
            ))}
          </>
        )}

        {/* Per-ensemble: who's out and why */}
        {sections.map(({ ens, marks, lessons, guests, pulls, rehearsal }) => (
          <div key={ens.id}>
            <div className="dir-section-head">
              {/* The heading opens the ensemble's hub, and its time opens the
                  rehearsal itself — the same "tap what you see" rule the rows
                  below already follow. */}
              <span className="dir-head-group">
                <button type="button" className="dir-head-link" onClick={() => onNavigate('ensembleHub', { ensembleId: ens.id })}>
                  <span className="dir-menu-dot" style={{ background: ensembleColor(ens), marginRight: 6 }} />
                  {ens.name}
                </button>
                {rehearsal?.startTime && (
                  <button
                    type="button"
                    className="dir-link-btn"
                    style={{ fontWeight: 500 }}
                    onClick={() => onNavigate('schedule', { date: rehearsal.date, eventId: rehearsal.id })}
                  >
                    {keepTimes(formatTimeRange(rehearsal.startTime, rehearsal.endTime))}
                  </button>
                )}
              </span>
              <button className="dir-link-btn" onClick={() => onNavigate('roll', { ensembleId: ens.id })}>
                <ClipboardList size={13} /> Open roll
              </button>
            </div>

            {marks.length === 0 && lessons.length === 0 && guests.length === 0 && pulls.length === 0 && (
              <div className="dir-empty-inline">Everyone expected, nobody marked out.</div>
            )}

            {marks.map(r => (
              <button
                key={r.id}
                type="button"
                className="dir-sub-row"
                style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}
                onClick={() => onNavigate('roster', { studentId: r.student!.id })}
              >
                <div className="dir-sub-info">
                  <div className="dir-sub-name">
                    {lastFirst(r.student!.name)}
                    {r.source === 'office' && <span className="dir-office-badge">Office</span>}
                  </div>
                  <div className="dir-sub-instr">
                    {r.student!.instrument}
                    {(r.status === 'Late' || r.status === 'LateExcused') && r.minutesLate ? `\u00a0· ${r.minutesLate} min late` : ''}
                    {r.source === 'office' && r.reason ? `\u00a0· ${r.reason}` : ''}
                  </div>
                </div>
                <span className={`dir-status-badge ${r.status.toLowerCase()}`}>{ATTENDANCE_STATUS_LABEL[r.status]}</span>
              </button>
            ))}

            {lessons.map(o => (
              <button
                key={o.id}
                type="button"
                className="dir-sc-ov lesson"
                style={{ width: '100%', textAlign: 'left', cursor: 'pointer', border: 'none' }}
                onClick={() => onNavigate('roster', { studentId: o.studentId })}
              >
                <div className="dir-sc-ov-body">
                  <div className="dir-sc-ov-title">{o.student!.name}</div>
                  <div className="dir-sc-ov-meta">
                    Lesson pull-out{o.startTime && o.endTime ? `\u00a0· ${keepTimes(formatTimeRange(o.startTime, o.endTime))}` : ''}
                    {o.reason ? `\u00a0· ${o.reason.trim().replace(/\.$/, '')}` : ''}, back after
                  </div>
                </div>
              </button>
            ))}

            {pulls.map(o => (
              <button
                key={o.id}
                type="button"
                className="dir-sub-row"
                style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}
                onClick={() => onNavigate('roster', { studentId: o.studentId })}
              >
                <div className="dir-sub-info">
                  <div className="dir-sub-name">{lastFirst(o.student!.name)}</div>
                  <div className="dir-sub-instr">
                    Pulled{o.startDate === o.endDate ? '' : ` ${o.startDate} → ${o.endDate}`}: {o.reason || 'no reason recorded'}
                  </div>
                </div>
                <span className="dir-status-badge absent">Pulled</span>
              </button>
            ))}

            {guests.map(({ student }) => (
              <button
                key={student.id}
                type="button"
                className="dir-sub-row"
                style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}
                onClick={() => onNavigate('roster', { studentId: student.id })}
              >
                <div className="dir-sub-info">
                  <div className="dir-sub-name">{lastFirst(student.name)}</div>
                  <div className="dir-sub-instr">{student.instrument}&nbsp;· guest today (schedule change)</div>
                </div>
                <span className="dir-status-badge excused">Guest</span>
              </button>
            ))}
          </div>
        ))}

        <div className="dir-field-hint">
          This page is read-only. Every change happens in one place: <strong>Take Roll</strong>{' '}
          (marks, lessons, accepting reported absences) and its <strong>Move a Student</strong> tool.
        </div>
      </div>
      </>
      )}
    </div>
  );
}
