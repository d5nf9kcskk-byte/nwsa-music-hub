import { useMemo, useState } from 'react';
import { usePersonnel } from '../hooks/usePersonnel';
import { useContracts } from '../hooks/useContracts';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { useServiceAbsences } from '../hooks/useServiceAttendance';
import { ServiceAttendanceSheet } from './ServiceAttendanceSheet';
import { formatDate, formatTimeRange, todayStr } from '../utils';

/**
 * Take Roll and Who's Out for a personnel org (#service-roll). Both read the
 * `serviceAttendance` collection the Personnel screen's service roll already
 * writes: one mark per person per SERVICE (an event), Present / Absent /
 * Excused. No new collection and no rules change. The school's Take Roll and
 * Who's Out (students, exception-only marks) are untouched.
 */

export function ServiceRollPage({ initialEventId }: { initialEventId?: string }) {
  const { personnel } = usePersonnel();
  const { contracts } = useContracts();
  const { ensembles } = useEnsembles();
  return <ServiceAttendanceSheet page personnel={personnel} contracts={contracts} ensembles={ensembles} initialEventId={initialEventId} onClose={() => {}} />;
}

/** Who's Out: every service in a month with an Absent or Excused mark, and who. */
export function ServiceWhosOut() {
  const [month, setMonth] = useState(() => todayStr().slice(0, 7));
  const from = `${month}-01`;
  const to = `${month}-31`; // string bounds: a 30-day month simply has no day 31
  const { events } = useEvents({ from, to });
  const { personnel } = usePersonnel();
  const absences = useServiceAbsences();

  const name = useMemo(() => new Map(personnel.map(p => [p.id, p])), [personnel]);
  const services = useMemo(() => events
    .map(e => ({ e, out: absences.filter(a => a.eventId === e.id) }))
    .filter(x => x.out.length)
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || (a.e.startTime ?? '').localeCompare(b.e.startTime ?? '')),
  [events, absences]);

  return (
    <div style={{ padding: '0 16px 16px' }}>
      <div className="dir-field" style={{ maxWidth: 220 }}>
        <label className="dir-label" htmlFor="wo-month">Month</label>
        <input id="wo-month" className="dir-input" type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
      </div>
      {services.length === 0 ? (
        <div className="dir-empty">No one marked out of a service this month.</div>
      ) : services.map(({ e, out }) => (
        <div key={e.id} className="dir-card" style={{ marginBottom: 12 }}>
          <div style={{ fontWeight: 700 }}>{e.title || e.type}</div>
          <div className="dir-roster-detail">
            {formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' })} · {formatTimeRange(e.startTime, e.endTime)}
          </div>
          <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
            {out.map(a => {
              const p = name.get(a.personnelId);
              return (
                <li key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 0', borderTop: '1px solid var(--dir-border)' }}>
                  <span>{p?.name ?? 'Former player'}{p?.section ? <span className="dir-roster-detail"> · {p.section}</span> : null}</span>
                  <strong style={{ color: a.status === 'Absent' ? 'var(--dir-danger)' : 'var(--dir-text-muted)' }}>{a.status}</strong>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
