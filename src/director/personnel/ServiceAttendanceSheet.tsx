import { Pick } from '../../shared/Pick';
import { Fragment, useMemo, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Fold } from '../quiet/Fold';
import { useEvents } from '../hooks/useEvents';
import { useServiceAttendance } from '../hooks/useServiceAttendance';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { lastFirst } from '../../shared/personName';
import { ORG } from '../../org';
import { orgClock } from '../../shared/memberView';
import { useModalA11y } from '../../shared/useModalA11y';
import { todayStr, addDays, formatDate, formatTime, formatTimeRange, keepTimes } from '../utils';
import { byScoreSectionSeat, sectionIsInstrument, calledIds, ROLL_MARKS, isRollMark, byWhen, defaultService, rollStamp, withRollStamp, stillToCome, seatedAt } from './personnelOrder';
import { currentDirectorName, currentDirectorRole, useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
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
 * both in this drawer (Personnel → Take Roll) and as the Take Roll screen.
 */


// The date range opens on recent past + near future — enough to take roll at
// tonight's service or backfill last week's — and the director can widen it.
const WINDOW_BACK_DAYS = 21;
const WINDOW_AHEAD_DAYS = 35;

/** "Dec 11, 7:42 PM": when a roll mark was made, in the orchestra's zone. */
const markedAt = (ms: number) => new Date(ms).toLocaleString('en-US', {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: ORG.timezone,
});

interface Props {
  personnel: Personnel[];
  contracts: Contract[];
  ensembles: Ensemble[];
  /** The players or their contracts are still on their way. */
  rosterLoading: boolean;
  /** Start on this service instead of the nearest one (opened from Today). */
  initialEventId?: string;
  /** Its day, so the range reaches it: without it a call further off than the range opened the nearest call's roll. */
  initialDate?: string;
  onClose: () => void;
}

export function ServiceAttendanceSheet({ onClose, ...rest }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Take Roll">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">Take Roll</span>
          <button className="dir-drawer-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          <ServiceRoll {...rest} />
        </div>
      </div>
    </div>
  );
}

export function ServiceRoll({ personnel, contracts, ensembles, rosterLoading, initialEventId, initialDate = todayStr() }: Omit<Props, 'onClose'>) {
  const today = todayStr();
  const [from, setFrom] = useState(() => [addDays(today, -WINDOW_BACK_DAYS), initialDate].sort()[0]);
  const [to, setTo] = useState(() => [addDays(today, WINDOW_AHEAD_DAYS), initialDate].sort()[1]);
  const [everyone, setEveryone] = useState(false);
  const { events, loading: eventsLoading, updateEvent } = useEvents({ from, to });
  // Every concert, not just this window's: a concert-only contract calls its
  // player to the rehearsals before that concert (calledIds), which may be
  // weeks past the window's end.
  const { events: concerts, loading: concertsLoading } = useEvents({ types: ['Concert'] });

  // Services = anything called with an orchestra on it, in the order they
  // happen. Cancelled services take no roll.
  const services = useMemo(
    () => events.filter(e => e.status !== 'Cancelled' && e.ensembleIds.length > 0).sort(byWhen),
    [events],
  );

  // Default to the service not over yet (today's, else the next one), else
  // the most recent past one. The clock is read once, when the roll opens,
  // so a service ending while its roll is being taken does not swap it out.
  const [picked, setPicked] = useState<string | null>(initialEventId ?? null);
  const [openedAt] = useState(() => new Date().toTimeString().slice(0, 5));
  const service = (picked != null ? services.find(e => e.id === picked) : undefined)
    ?? defaultService(services, today, openedAt);
  /** A day still to come: nobody is "here" yet, and there is no roll to finish. */
  const ahead = !!service && service.date > today;
  /** A tap that waits for a yes: one that would take away an Excused mark, or
   *  one that marks a call still to come (#roll-ahead). `clears` is which of
   *  the two was asked, so a mark changed meanwhile cannot change the question. */
  const [waiting, setWaiting] = useState<{ id: string; status: ServiceAttendanceStatus; clears: boolean } | null>(null);

  const { records, loading, setStatus, clearMark } = useServiceAttendance();
  const recordMap = useMemo(
    () => Object.fromEntries(records.filter(r => r.eventId === service?.id && isRollMark(r.status)).map(r => [r.personnelId, r])),
    [records, service],
  );

  const ensembleName = (id: string) => ensembles.find(e => e.id === id)?.name ?? id;
  // A picker cannot wrap (#button-fit): when it starts and what it is, and
  // the ensemble only where the calls are not all one orchestra's.
  const oneGroup = new Set(services.map(e => e.ensembleIds.join())).size < 2;
  const serviceLabel = (e: typeof services[number], inPicker = false) =>
    [
      formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' }),
      (inPicker ? e.startTime && formatTime(e.startTime) : formatTimeRange(e.startTime, e.endTime)) || null,
      e.title || e.type,
      inPicker && oneGroup ? null : e.ensembleIds.map(ensembleName).join(' + '),
    ].filter(Boolean).join('\u00a0· ');

  // Who is called: the people whose contracts cover this service. A service no
  // contract covers (a roster not yet contracted) falls back to every active
  // member of its ensembles, sub list included, and says so.
  const called = useMemo(() => (service ? calledIds(contracts, service, concerts) : new Set<string>()), [contracts, service, concerts]);
  const byContract = !everyone && called.size > 0;
  const { concertDocs: seating } = useConcertPersonnel();
  const roster = useMemo(() => {
    if (!service) return [];
    return seatedAt(personnel, service, concerts, seating)
      .filter(p => p.status !== 'Inactive' && (byContract
        ? called.has(p.id)
        : p.ensembleIds?.some(id => service.ensembleIds.includes(id))))
      .sort(byScoreSectionSeat);
  }, [personnel, service, concerts, seating, called, byContract]);

  const n = (st: ServiceAttendanceStatus) => roster.filter(p => recordMap[p.id]?.status === st).length;
  const here = roster.filter(p => !recordMap[p.id] || recordMap[p.id].status === 'Late').length;

  // "Roll taken" (#roll-stamp): who finished it and when, on the call itself.
  const stamp = service ? rollStamp(service) : undefined;
  // The stamp is written on the event, which only an Owner or Admin may
  // change; Personnel take the roll and see the stamp, without the button.
  const canFinish = runsTheOffice(useCurrentDirector());
  async function finishRoll() {
    if (!service) return;
    const by = currentDirectorName();
    await updateEvent(service.id, { rollTaken: withRollStamp(service, { at: Date.now(), by, byRole: currentDirectorRole() }) });
  }

  return (
        <>
          {services.length === 0 ? (
            <div className="dir-empty-inline">
              {eventsLoading ? 'Loading calls…' : 'No calls on the calendar in these dates. Choose other dates below.'}
            </div>
          ) : (
            <div className="dir-field">
              <label className="dir-label" htmlFor="svc-call">Call</label>
              <Pick
                id="svc-call"
                className="dir-select"
                value={service?.id ?? ''}
                onChange={e => { setPicked(e.target.value); setWaiting(null); }}
              >
                {services.map(e => (
                  <option key={e.id} value={e.id}>{serviceLabel(e, true)}</option>
                ))}
              </Pick>
            </div>
          )}
          {/* Drawn with calls or without, so a date box keeps its place while the calls change. Fold never closes itself under a hand. */}
          <div className="dir-tmpl-tokens pers-dates">
            <Fold title="Other dates" open={!eventsLoading && services.length === 0}>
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
            </Fold>
          </div>
          {services.length > 0 && (rosterLoading || concertsLoading ? (
            // Before they arrive the roll would say that no contract covers the call.
            <p className="dir-loading" role="status">Loading the players…</p>
          ) : (
            <>
              <label className="pers-service">
                <input type="checkbox" className="tick" checked={byContract} disabled={called.size === 0} onChange={e => setEveryone(!e.target.checked)} />
                <span>Only people contracted for this call{called.size === 0 ? ' (no contract covers it, so everyone in the ensemble is listed)' : ''}</span>
              </label>

              {roster.length === 0 ? (
                <div className="dir-empty-inline">No active personnel in this call’s ensemble.</div>
              ) : (
                <>
                  <p className="dir-att-summary dir-svc-att-summary">
                    {/* One run of words: the row is a flex box, which would put a gap round every number. */}
                    <ClipboardList size={13} /> <span>
                      <strong>{here}</strong> of {roster.length} {ahead ? 'expected' : 'here'}
                      {ROLL_MARKS.map(({ status }) => n(status) > 0 && <span key={status}>&nbsp;· <strong>{n(status)}</strong> {status.toLowerCase()}</span>)}
                      {loading && '\u00a0· loading…'}
                    </span>
                  </p>
                  {/* The picker above says which call this is. A screen reader hears it from the list, end time and orchestra too. */}
                  <div className="pers-roll" role="group" aria-label={service && serviceLabel(service)}>
                  {roster.map((p, i) => {
                    const rec = recordMap[p.id];
                    const current = rec?.status;
                    const name = lastFirst(p.name);
                    const section = p.section || p.instrument || 'Other';
                    const prev = roster[i - 1];
                    const ask = waiting?.id === p.id ? waiting : null;
                    /** What the heading over the row leaves out. */
                    const words = [p.section && !sectionIsInstrument(p) ? p.instrument : null, p.seat != null ? `Chair ${p.seat}` : null].filter(Boolean).join('\u00a0· ');
                    return (
                      <Fragment key={p.id}>
                        {(!prev || (prev.section || prev.instrument || 'Other') !== section) && (
                          <div className="dir-section-head"><span>{section}</span></div>
                        )}
                        <div className="dir-svc-att-row">
                          <div className="dir-roster-info">
                            <div className="dir-roster-name">{name}</div>
                            {words && <div className="dir-roster-detail">{words}</div>}
                            {rec?.updatedBy && rec.updatedAt && (
                              <div className="dir-roster-detail">{rec.status} marked by {rec.updatedBy}, {markedAt(rec.updatedAt)}</div>
                            )}
                          </div>
                          <div className="dir-att-btns dir-svc-att-btns">
                            {ROLL_MARKS.map(({ status, cls }) => (
                              <button
                                key={status}
                                className={`dir-att-btn ${cls} ${current === status ? 'active' : ''}`}
                                aria-pressed={current === status}
                                onClick={() => {
                                  if (!service) return;
                                  // An Excused mark (often an approved request) is never lost to one stray tap.
                                  // Nor is a call still to come marked by one: the player's page says Excused at once (#roll-ahead).
                                  if (current === 'Excused' || (current !== status && stillToCome(service, orgClock(ORG.timezone)))) setWaiting({ id: p.id, status, clears: current === 'Excused' });
                                  else void setStatus(service.id, p.id, status);
                                }}
                              >
                                {status}
                              </button>
                            ))}
                          </div>
                        </div>
                        {ask && (
                          <div className="dir-signup-qedit-row">
                            <span className="dir-field-hint">
                              {!ask.clears ? `This call has not started yet. Mark ${name} ${ask.status}?${ask.status === 'Excused' ? ' Their own page will say Excused.' : ''}`
                                : ask.status === 'Excused' ? `Clear ${name}’s Excused mark? Unmarked means here.` : `Change ${name} from Excused to ${ask.status}?`}
                            </span>
                            <button className="dir-btn dir-btn-primary" onClick={() => {
                              if (ask.clears && ask.status === 'Excused') void clearMark(service!.id, p.id);
                              // setStatus is a toggle: a mark someone else made meanwhile is left, not cleared.
                              else if (current !== ask.status) void setStatus(service!.id, p.id, ask.status);
                              setWaiting(null);
                            }}>
                              {!ask.clears ? `Mark ${ask.status}` : ask.status === 'Excused' ? 'Clear it' : 'Change it'}
                            </button>
                            <button className="dir-tool-btn" onClick={() => setWaiting(null)}>{ask.clears ? 'Keep Excused' : 'Cancel'}</button>
                          </div>
                        )}
                      </Fragment>
                    );
                  })}
                  </div>
                  {service && (
                    <div className="dir-signup-qedit-row pers-roll-stamp">
                      <span className="dir-field-hint">
                        {stamp ? keepTimes(`Roll taken${stamp.by ? ` by ${stamp.by}` : ''}, ${markedAt(stamp.at)} · ${n('Absent')} absent`) : ahead ? 'This call has not started yet.' : canFinish ? 'Roll not finished yet.' : 'Roll not finished yet. An Owner or Admin finishes it.'}
                      </span>
                      {canFinish && !ahead && (
                        <button className="dir-btn dir-btn-primary" onClick={() => void finishRoll()}>
                          {stamp ? 'Finish roll again' : 'Finish roll'}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          ))}
        </>
  );
}
