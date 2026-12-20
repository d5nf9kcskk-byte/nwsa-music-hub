import './personnel.css';
import { useMemo, useState } from 'react';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { usePersonnel } from '../hooks/usePersonnel';
import { useContracts } from '../hooks/useContracts';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { calledIds } from './personnelOrder';
import { concertPieces, contractFor } from './concertRoster';
import { withConcertChairs, withPrincipals } from '../../shared/memberView';
import { PartsView } from './PartsView';
import { formatDate, todayStr } from '../utils';

/**
 * The office's Assign panel in the parts reader (#office-assign; Grant, 2026-12-19: "for conductor, personnel and
 * librarian they will also need to be able to make part assignments directly from the part reader, just as if they
 * were principal"). Personnel → a concert → Parts, for the concert the part on the page is on: every chair of every
 * piece on it, every player the concert calls, the same rows, sheet and one-chair save (savePartHolder). The piece on
 * the page is open first. Offered only to the paid-roster levels (`seesPayroll`): no one else may read the roster,
 * the contracts or `concertPersonnel`.
 */
export default function OfficeParts({ path }: { path: string | undefined }) {
  const { events } = useEvents();
  const { pieces } = useRepertoire();
  const { personnel } = usePersonnel();
  const { contracts } = useContracts();
  const { concertDocs, savePartHolder } = useConcertPersonnel();
  const piece = path ? pieces.find(p => p.memberParts?.some(m => m.path === path)) : undefined;
  // The piece's concerts, by date: either side may link them (#part-assignment).
  const concerts = useMemo(() => (piece ? events
    .filter(e => e.type === 'Concert' && e.status !== 'Cancelled'
      && ((piece.eventIds ?? []).includes(e.id) || (e.pieceIds ?? []).includes(piece.id)))
    .sort((a, b) => a.date.localeCompare(b.date)) : []), [events, piece]);
  const [picked, setPicked] = useState<string>();
  const concert = concerts.find(c => c.id === picked) ?? concerts.find(c => c.date >= todayStr()) ?? concerts[concerts.length - 1];
  const cdoc = concert ? concertDocs.find(d => d.id === concert.id) : undefined;
  // As the Personnel screen works them out: who the contracts call, in this concert's chairs and principals.
  const led = useMemo(() => {
    if (!concert) return null;
    const called = calledIds(contracts, concert);
    return withPrincipals(withConcertChairs(personnel.filter(p => called.has(p.id)), cdoc?.chairs), cdoc?.doubles ?? [], cdoc?.principals);
  }, [concert, contracts, personnel, cdoc]);
  const program = useMemo(() => (concert ? concertPieces(pieces, concert) : []), [pieces, concert]);

  if (!piece) return <p className="pc-note">This is not a part the Hub posted, so there is nobody to assign.</p>;
  if (!concert || !led) return <p className="pc-note">{piece.title} is on no concert yet. Put it on a concert's program first.</p>;
  return (
    <>
      <h3>Who plays each part</h3>
      {concerts.length > 1 && (
        <label className="dir-member-principal-piece">
          <span>Concert</span>
          <select className="dir-input" value={concert.id} onChange={e => setPicked(e.target.value)}>
            {concerts.map(c => <option key={c.id} value={c.id}>{c.title || c.type} · {formatDate(c.date)}</option>)}
          </select>
        </label>
      )}
      <PartsView
        key={concert.id}
        pieces={program}
        people={led.people}
        doubles={led.doubles}
        holders={cdoc?.partHolders ?? []}
        draftIds={new Set(led.people.filter(p => contractFor(contracts, concert, p.id)?.status === 'Draft').map(p => p.id))}
        nameOf={id => personnel.find(p => p.id === id)?.name ?? 'Someone no longer on the roster'}
        onSave={change => savePartHolder(concert.id, change)}
        openId={piece.id}
      />
    </>
  );
}
