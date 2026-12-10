import { useMemo, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { useEvents } from '../hooks/useEvents';
import { useServiceAttendance } from '../hooks/useServiceAttendance';
import { useModalA11y } from '../../shared/useModalA11y';
import { todayStr, addDays, formatDate, formatTimeRange } from '../utils';
import { byScoreSectionSeat, sectionIsInstrument, calledIds, ROLL_MARKS, isRollMark } from './personnelOrder';
import type { Contract, Ensemble, Personnel, ServiceAttendanceStatus } from '../types';
import { backdropClose } from '../../shared/backdropClose';

/**
 * Roll at ONE service, for the paid roster (#personnel — build-plan Step 5).
 * A service is a CalendarEvent (a called rehearsal or concert); pick the
 * service, mark the exceptions. Marks key on the EVENT, never the date, so
 * a dress rehearsal and its concert on the same day are independent —
 * switching the picker between them shows two separate rolls.
 *
 * Exception-only since Dec 2026 (#aiso-roll), like the school's Take Roll:
 * unmarked is present; a mark is Late, Absent or Excused. An old explicit
 * 'Present' record reads as present. `ServiceRoll` is the roll itself, shown
 * both in this drawer (Personnel → Attendance) and as the Take Roll screen.
 */


// The date range opens on recent past + near future — enough to take roll at
// tonight's service or backfill last week's — and the director can widen it.
const WINDOW_BACK_DAYS = 21;
const WINDOW_AHEAD_DAYS = 35;

interface Props {
  personnel: Personnel[];
  contracts: Contract[];
  ensembles: Ensemble[];
  /** Start on this service instead of the nearest one (opened from Today). */
  initialEventId?: string;
  onClose: () => void;
}

export function ServiceAttendanceSheet({ onClose, ...rest }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Service attendance">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">Service Attendance</span>
          <button className="dir-drawer-close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          <ServiceRoll {...rest} />
        </div>
      </div>
    </div>
  );
}

export function ServiceRoll({ personnel, contracts, ensembles, initialEventId }: Omit<Props, 'onClose'>) {
  const today = todayStr();
  const [from, setFrom] = useState(() => addDays(today, -WINDOW_BACK_DAYS));
  const [to, setTo] = useState(() => addDays(today, WINDOW_AHEAD_DAYS));
  const [everyone, setEveryone] = useState(false);
  const { events, loading: eventsLoading } = useEvents({ from, to });
  // Every concert, not just this window's: a concert-only contract calls its
  // player to the rehearsals before that concert (calledIds), which may be
  // weeks past the window's end.
  const { events: concerts } = useEvents({ types: ['Concert'] });

  // Services = anything called with an orchestra on it. Cancelled services
  // take no roll.
  const services = useMemo(
    () => events.filter(e => e.status !== 'Cancelled' && e.ensembleIds.length > 0),
    [events],
  );

  // Default to the nearest service: today's first, else the next upcoming,
  // else the most recent past one.
  const [picked, setPicked] = useState<string | null>(initialEventId ?? null);
  const defaultService = services.find(e => e.date >= today) ?? services[services.length - 1];
  const service = (picked != null ? services.find(e => e.id === picked) : undefined) ?? defaultService;

  const { records, loading, setStatus } = useServiceAttendance();
  const recordMap = useMemo(
    () => Object.fromEntries(records.filter(r => r.eventId === service?.id && isRollMark(r.status)).map(r => [r.personnelId, r])),
    [records, service],
  );

  const ensembleName = (id: string) => ensembles.find(e => e.id === id)?.name ?? id;
  const serviceLabel = (e: typeof services[number]) =>
    [
      formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' }),
      formatTimeRange(e.startTime, e.endTime) || null,
      e.title || e.type,
      e.ensembleIds.map(ensembleName).join(' + '),
    ].filter(Boolean).join(' · ');

  // Who is called: the people whose contracts cover this service. A service no
  // contract covers (a roster not yet contracted) falls back to every active
  // member of its ensembles, sub list included, and says so.
  const called = useMemo(() => (service ? calledIds(contracts, service, concerts) : new Set<string>()), [contracts, service, concerts]);
  const byContract = !everyone && called.size > 0;
  const roster = useMemo(() => {
    if (!service) return [];
    return personnel
      .filter(p => p.status !== 'Inactive' && (byContract
        ? called.has(p.id)
        : p.ensembleIds?.some(id => service.ensembleIds.includes(id))))
      .sort(byScoreSectionSeat);
  }, [personnel, service, called, byContract]);

  const n = (st: ServiceAttendanceStatus) => roster.filter(p => recordMap[p.id]?.status === st).length;
  const here = roster.filter(p => !recordMap[p.id] || recordMap[p.id].status === 'Late').length;

  return (
        <>
          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label" htmlFor="svc-from">From</label>
              <input id="svc-from" className="dir-input" type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label" htmlFor="svc-to">To</label>
              <input id="svc-to" className="dir-input" type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} />
            </div>
          </div>
          {services.length === 0 ? (
            <div className="dir-empty-inline">
              {eventsLoading ? 'Loading services…' : 'No services on the calendar in these dates. Widen the range above.'}
            </div>
          ) : (
            <>
              <div className="dir-field">
                <label className="dir-label">Service</label>
                <select
                  className="dir-select"
                  value={service?.id ?? ''}
                  onChange={e => setPicked(e.target.value)}
                >
                  {services.map(e => (
                    <option key={e.id} value={e.id}>{serviceLabel(e)}</option>
                  ))}
                </select>
              </div>

              <label className="pers-service">
                <input type="checkbox" checked={byContract} disabled={called.size === 0} onChange={e => setEveryone(!e.target.checked)} />
                <span>Only people contracted for this service{called.size === 0 ? ' (no contract covers it, so everyone in the ensemble is listed)' : ''}</span>
              </label>

              {roster.length === 0 ? (
                <div className="dir-empty-inline">No active personnel in this service’s ensemble.</div>
              ) : (
                <>
                  <p className="dir-att-summary dir-svc-att-summary">
                    <ClipboardList size={13} /> <strong>{here}</strong> of {roster.length} here
                    {ROLL_MARKS.map(({ status }) => n(status) > 0 && <span key={status}> · <strong>{n(status)}</strong> {status.toLowerCase()}</span>)}
                    {loading && ' · loading…'}
                  </p>
                  {roster.map(p => {
                    const current = recordMap[p.id]?.status;
                    return (
                      <div key={p.id} className="dir-svc-att-row">
                        <div className="dir-roster-info">
                          <div className="dir-roster-name">{p.name}</div>
                          <div className="dir-roster-detail">
                            {[p.section, sectionIsInstrument(p) ? null : p.instrument, p.seat != null ? `Seat ${p.seat}` : null]
                              .filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <div className="dir-att-btns dir-svc-att-btns">
                          {ROLL_MARKS.map(({ status, cls }) => (
                            <button
                              key={status}
                              className={`dir-att-btn ${cls} ${current === status ? 'active' : ''}`}
                              aria-pressed={current === status}
                              onClick={() => service && void setStatus(service.id, p.id, status)}
                            >
                              {status}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </>
          )}
        </>
  );
}
