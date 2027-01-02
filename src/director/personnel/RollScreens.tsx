import '../signups/signups.css'; // before personnel.css, which adds to it
import './personnel.css';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList } from 'lucide-react';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { usePersonnel } from '../hooks/usePersonnel';
import { useContracts } from '../hooks/useContracts';
import { useServiceAttendance } from '../hooks/useServiceAttendance';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { useCurrentDirector } from '../currentDirector';
import { scopedTab } from '../scopedRoles';
import { todayStr, addDays, toDateStr, parseDate, formatTimeRange, keepTimes } from '../utils';
import { lastFirst } from '../../shared/personName';
import { byScoreSectionSeat, byWhen, isRollMark, seatedAt } from './personnelOrder';
import { ServiceRoll } from './ServiceAttendanceSheet';
import type { DirNavigate } from '../types-nav';

/**
 * Take Roll and Who's Out for a personnel org (#aiso-roll, Dec 2026): the
 * school's two screens, on the paid roster. Both read `serviceAttendance`
 * (exception-only marks keyed `${eventId}__${personnelId}`); nothing here
 * touches pay.
 */

/** Take Roll: the roll at one service, the players `calledIds` returns. */
export function TakeRollPage({ initialEventId, initialDate }: { initialEventId?: string; initialDate?: string }) {
  const { ensembles } = useEnsembles();
  const { personnel, loading: peopleLoading } = usePersonnel();
  const { contracts, loading: contractsLoading } = useContracts();
  return (
    <div className="dir-tab-page">
      <div className="dir-page-body">
        <ServiceRoll personnel={personnel} contracts={contracts} ensembles={ensembles} rosterLoading={peopleLoading || contractsLoading} initialEventId={initialEventId} initialDate={initialDate} />
      </div>
    </div>
  );
}

const BADGE = { Late: 'late', Absent: 'absent', Excused: 'excused' } as const;

/** Who's Out: every mark on one day's services, or a month of counts. */
export function ServiceWhosOut({ initialDate, onNavigate }: { initialDate?: string; onNavigate: DirNavigate }) {
  const { events, loading: eventsLoading } = useEvents();
  const { personnel, loading: peopleLoading } = usePersonnel();
  const { records, loading: marksLoading } = useServiceAttendance();
  const { concertDocs: seating } = useConcertPersonnel();
  /** "No calls", "Nobody marked out" and "Everyone called is expected" are answers, so they wait for all three. */
  const loading = eventsLoading || peopleLoading || marksLoading;
  // Offered only where the screen is: the Executive Director has no Take Roll (#executive-view).
  const takesRoll = scopedTab(useCurrentDirector(), 'roll') === 'roll';
  const today = todayStr();
  const [date, setDate] = useState(initialDate ?? today);
  const [view, setView] = useState<'day' | 'month'>('day');
  const [calCursor, setCalCursor] = useState(() => parseDate(initialDate ?? today));

  const eventsById = useMemo(() => Object.fromEntries(events.map(e => [e.id, e])), [events]);
  const byId = useMemo(() => Object.fromEntries(personnel.map(p => [p.id, p])), [personnel]);
  const marks = useMemo(() => records.filter(r => isRollMark(r.status) && eventsById[r.eventId] && byId[r.personnelId]), [records, eventsById, byId]);
  const outByDate = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of marks) { const d = eventsById[r.eventId].date; m[d] = (m[d] ?? 0) + 1; }
    return m;
  }, [marks, eventsById]);
  const monthCells = useMemo(() => {
    const y = calCursor.getFullYear(), mo = calCursor.getMonth();
    const out: (string | null)[] = Array(new Date(y, mo, 1).getDay()).fill(null);
    for (let d = 1; d <= new Date(y, mo + 1, 0).getDate(); d++) out.push(toDateStr(new Date(y, mo, d)));
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [calCursor]);

  const services = events
    .filter(e => e.date === date && e.status !== 'Cancelled' && e.ensembleIds.length > 0)
    .sort(byWhen)
    .map(e => {
      const at = Object.fromEntries(seatedAt(personnel, e, events, seating).map(p => [p.id, p]));
      return { e, out: marks.filter(r => r.eventId === e.id).map(r => ({ r, p: at[r.personnelId] })).sort((a, b) => byScoreSectionSeat(a.p, b.p)) };
    });
  const totalOut = services.reduce((n, s) => n + s.out.length, 0);
  const dateLabel = parseDate(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="dir-tab-page">
      <div className="dir-mode-toggle">
        <button className={`dir-segment-btn ${view === 'day' ? 'active' : ''}`} onClick={() => setView('day')}>Day</button>
        <button className={`dir-segment-btn ${view === 'month' ? 'active' : ''}`} onClick={() => setView('month')}>Month</button>
      </div>

      {view === 'month' ? (
        <div className="dir-page-body">
          <div className="dir-cal">
            <div className="dir-cal-nav" style={{ padding: '4px 0' }}>
              <button className="dir-date-nav-btn" onClick={() => setCalCursor(c => new Date(c.getFullYear(), c.getMonth() - 1, 1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
              <span className="dir-cal-month">{calCursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
              <button className="dir-date-nav-btn" onClick={() => setCalCursor(c => new Date(c.getFullYear(), c.getMonth() + 1, 1))} aria-label="Next month"><ChevronRight size={16} /></button>
            </div>
            <div className="dir-cal-weekdays">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <div key={i} className="dir-cal-weekday">{d}</div>)}</div>
            <div className="dir-cal-grid">
              {monthCells.map((d, i) => d === null ? <div key={i} className="dir-cal-cell empty" /> : (
                <button key={i} className={`dir-cal-cell ${d === today ? 'today' : ''} ${d === date ? 'selected' : ''}`} onClick={() => { setDate(d); setView('day'); }}>
                  <span className="dir-cal-day">{parseDate(d).getDate()}</span>
                  <span className="dir-cal-dots">{outByDate[d] ? <span className="dir-heat-count">{outByDate[d]}</span> : null}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="dir-cal-nav">
            <button className="dir-date-nav-btn" onClick={() => setDate(d => addDays(d, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
            <button className="dir-cal-month" onClick={() => setDate(today)} title="Jump back to today">
              {dateLabel}{date === today && <span className="dir-today-badge">Today</span>}
            </button>
            <button className="dir-date-nav-btn" onClick={() => setDate(d => addDays(d, 1))} aria-label="Next day"><ChevronRight size={18} /></button>
          </div>
          <div className="dir-page-body">
            {loading ? <p className="dir-loading" role="status">Loading…</p> : (
              <div className="dir-att-summary" style={{ borderRadius: 10 }}>
                {services.length === 0 ? 'No calls on this day.'
                  : totalOut === 0 ? 'Nobody marked out (unmarked means here).'
                    : <><strong>{totalOut}</strong> marked</>}
              </div>
            )}
            {!loading && services.map(({ e, out }) => (
              <div key={e.id}>
                <div className="dir-section-head">
                  <span>{keepTimes([e.title || e.type, formatTimeRange(e.startTime, e.endTime)].filter(Boolean).join(' · '))}</span>
                  {takesRoll && <button className="dir-link-btn" onClick={() => onNavigate('roll', { eventId: e.id, date: e.date })}>
                    <ClipboardList size={13} /> Take Roll
                  </button>}
                </div>
                {out.length === 0 && <div className="dir-empty-inline">Everyone called is expected.</div>}
                {out.map(({ r, p }) => (
                    <button
                      key={r.id}
                      type="button"
                      className="dir-sub-row"
                      style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}
                      onClick={() => onNavigate('personnel', { studentId: p.id })}
                    >
                      <div className="dir-sub-info">
                        <div className="dir-sub-name">{lastFirst(p.name)}</div>
                        <div className="dir-sub-instr">{[p.section ?? p.instrument, p.seat != null ? `Chair ${p.seat}` : null].filter(Boolean).join('\u00a0· ')}</div>
                      </div>
                      <span className={`dir-status-badge ${BADGE[r.status as keyof typeof BADGE]}`}>{r.status}</span>
                    </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
