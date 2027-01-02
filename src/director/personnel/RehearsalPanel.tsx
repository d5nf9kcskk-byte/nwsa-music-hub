import { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import './rehearsal.css';
import { ORG } from '../../org';
import { orgClock } from '../../shared/memberView';
import { displayName } from '../../shared/personName';
import { plainError } from '../../shared/plainError';
import { Pick } from '../../shared/Pick';
import { NotesText } from '../../public/components/NotesText';
import { db } from '../firebase';
import { useCurrentDirector } from '../currentDirector';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { useContracts } from '../hooks/useContracts';
import { useEvents } from '../hooks/useEvents';
import { usePersonnel } from '../hooks/usePersonnel';
import { useRepertoire } from '../hooks/useRepertoire';
import { useServiceAttendance } from '../hooks/useServiceAttendance';
import { seesPayroll } from '../scopedRoles';
import { formatDate, formatTime, formatTimeRange, keepTimes } from '../utils';
import type { CalendarEvent, RepertoirePiece } from '../types';
import { rehearsalPieces } from './concertRoster';
import { byWhen, isRehearsal, isRollMark, peopleAt, rehearsalNow, seatLabel } from './personnelOrder';
import { askPlayers, keptPlayers, type RehearsalPlayer } from './rehearsalPeople';

/** The reader's own row for a piece: whether it is the one on the page, and the way to it when it can be opened from here. */
export type RowOf = (piece: { title: string; composer?: string }) => { here: boolean; go?: () => void } | undefined;

const day = (d: string) => formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * The conductor's Rehearsal panel in the reader (#rehearsal-panel; Grant, 2027-01-02: "during a rehearsal, be able to see
 * the rehearsal order and the personnel easily, not always on the screen, but be able to quickly find it with a one-button
 * push"). One button opens it, and both lists are on it: what is rehearsed, in order, and who is there, in score order. It
 * opens on the rehearsal going on now, else the next one; the name at the top picks another.
 *
 * `services`: the rehearsals it may show. `concerts`: where a rehearsal with no order of its own takes its program.
 * `people`: from the roster this person reads, undefined until it has come. `fetchPeople`: for one who may not, from the Hub.
 */
export function RehearsalPanel({ services, concerts, pieces, rowOf, people, fetchPeople }: {
  services: readonly CalendarEvent[]; concerts: readonly CalendarEvent[]; pieces: RepertoirePiece[]; rowOf: RowOf;
  people?: (service: CalendarEvent) => RehearsalPlayer[] | undefined; fetchPeople?: (eventId: string) => Promise<RehearsalPlayer[]>;
}) {
  const [picked, setPicked] = useState('');
  // The clock as the panel opened: a rehearsal that ends while it is read stays.
  const [clock] = useState(() => orgClock(ORG.timezone));
  const coming = services.filter(e => e.date >= clock.today).sort(byWhen);
  const at = coming.find(e => e.id === picked) ?? rehearsalNow(coming, clock.today, clock.now) ?? coming[coming.length - 1];

  const [told, setTold] = useState<{ id: string; players?: RehearsalPlayer[]; error?: string }>();
  const [round, setRound] = useState(0);
  const id = at?.id;
  useEffect(() => {
    if (!fetchPeople || !id) return;
    let live = true;
    fetchPeople(id).then(players => { if (live) setTold({ id, players }); })
      .catch(e => { if (live) setTold({ id, error: plainError(e instanceof Error && /^member|signed out/.test(e.message) ? null : e, 'The Hub did not answer. Check your connection and try again.') }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fetchPeople` is made anew on each draw of the page; the rehearsal is what is asked about
  }, [id, round]);

  if (!at) return <p className="dir-rehearsal-note">No rehearsal is coming up on the calendar.</p>;
  const answer = told?.id === at.id ? told : undefined;
  const players = people ? people(at) : answer?.players ?? keptPlayers(at.id);
  const order = rehearsalPieces(at, concerts.filter(c => c.ensembleIds?.some(x => at.ensembleIds?.includes(x))).sort(byWhen), pieces);
  const sections: { name: string; list: RehearsalPlayer[] }[] = [];
  for (const p of players ?? []) {
    const name = p.section?.trim() || p.instrument?.trim() || 'Others';
    const had = sections.find(s => s.name === name);
    if (had) had.list.push(p); else sections.push({ name, list: [p] });
  }
  return (
    <>
      <div className="dir-rehearsal-head">
        {coming.length > 1 ? (
          <Pick className="dir-select" aria-label="Rehearsal" value={at.id} onChange={e => setPicked(e.target.value)}>
            {coming.map(e => <option key={e.id} value={e.id}>{keepTimes([day(e.date), e.startTime && formatTime(e.startTime), e.title || e.type].filter(Boolean).join(' · '))}</option>)}
          </Pick>
        ) : <h3>{at.title || at.type} · {day(at.date)}</h3>}
        <p>{keepTimes([formatTimeRange(at.startTime, at.endTime) || 'Time TBA', at.location].filter(Boolean).join(' · '))}</p>
      </div>
      <div className="dir-rehearsal-lists">
        <section aria-labelledby="rehearsal-order">
          <h3 id="rehearsal-order">Rehearsal order</h3>
          {at.repertoire && <p className="dir-rehearsal-words">{at.repertoire}</p>}
          {order?.from && <p className="dir-rehearsal-note">{at.repertoire ? '' : 'No order is set for this rehearsal. '}This is the {order.from.title || 'concert'} program.</p>}
          {order ? (
            <ol className="dir-part-reader-list dir-part-reader-setlist">
              {order.list.map((p, i) => {
                const row = rowOf(p);
                return (
                  <li key={p.id}>
                    <button type="button" aria-current={row?.here || undefined} disabled={!row?.go} onClick={row?.go}>
                      <b className="dir-part-reader-setno" aria-hidden>{i + 1}</b>
                      <span>{p.title}{p.composer && <small>{p.composer}</small>}</span>
                      {row?.go && !row.here && <ChevronRight size={18} aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : !at.repertoire && <p className="dir-rehearsal-note">No pieces are listed for this rehearsal.</p>}
          {at.notes && <><h3>Notes</h3><div className="dir-rehearsal-words"><NotesText text={at.notes} /></div></>}
        </section>
        <section aria-labelledby="rehearsal-people">
          <h3 id="rehearsal-people">Personnel{players?.length ? ` (${players.length})` : ''}</h3>
          {!players ? (answer?.error
            ? <p className="dir-rehearsal-note" role="alert">{answer.error} <button type="button" className="dir-tool-btn" onClick={() => { setTold(undefined); setRound(n => n + 1); }}>Try again</button></p>
            : <p className="dir-rehearsal-note" role="status">Loading the players…</p>)
            : !players.length && <p className="dir-rehearsal-note">Nobody is on this rehearsal yet.</p>}
          <div className="dir-rehearsal-people">
            {sections.map(s => (
              <div key={s.name}>
                <h4>{s.name}</h4>
                <ul>
                  {s.list.map(p => (
                    <li key={p.id}>
                      <span>{displayName(p.name)}{p.preferredName && !`${displayName(p.name)} `.startsWith(`${p.preferredName} `) && ` (${p.preferredName})`}</span>
                      <span><small>{seatLabel(p)}</small>{isRollMark(p.mark) && <b>{p.mark}</b>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

/**
 * The same, from the office's own lists, at every office door to the reader: Player view, the Music Library and Repertoire.
 * Who is there is Take Roll's own answer (`peopleAt`), with its Late, Absent and Excused. A Librarian reads neither the
 * roster nor the contracts, so names and chairs come from the Hub.
 */
export default function OfficeRehearsal({ rowOf }: { rowOf: RowOf }) {
  const payroll = seesPayroll(useCurrentDirector()) || !db;
  const { events, loading } = useEvents();
  const { pieces } = useRepertoire();
  const { personnel, loading: rosterLoading } = usePersonnel();
  const { contracts, loading: contractsLoading } = useContracts();
  const { concertDocs } = useConcertPersonnel();
  const { records } = useServiceAttendance();
  // Every concert, a cancelled one too, as Take Roll asks: a contract that names one still calls its player to the rest.
  const concerts = useMemo(() => events.filter(e => e.type === 'Concert'), [events]);
  const services = useMemo(() => events.filter(e => isRehearsal(e) && e.ensembleIds.length > 0), [events]);
  if (loading || (payroll && (rosterLoading || contractsLoading))) return <p className="dir-rehearsal-note" role="status">Loading…</p>;
  return (
    <RehearsalPanel services={services} concerts={concerts} pieces={pieces} rowOf={rowOf}
      {...(payroll ? { people: (e: CalendarEvent) => (personnel.length ? peopleAt(e, concerts, personnel, contracts, concertDocs)
        .map(p => ({ ...p, mark: records.find(r => r.eventId === e.id && r.personnelId === p.id)?.status })) : undefined) }
        : { fetchPeople: (eventId: string) => askPlayers('memberLibrary', eventId) })} />
  );
}
