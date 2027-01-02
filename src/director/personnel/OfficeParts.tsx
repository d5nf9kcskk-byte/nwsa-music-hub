import { plainError } from '../../shared/plainError';
import { Pick } from '../../shared/Pick';
import './personnel.css';
import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { usePersonnel } from '../hooks/usePersonnel';
import { useContracts } from '../hooks/useContracts';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { useCurrentDirector } from '../currentDirector';
import { editsPayroll } from '../scopedRoles';
import { call } from '../member/libraryStore';
import { calledIds } from './personnelOrder';
import { concertPieces, contractFor } from './concertRoster';
import { withConcertChairs, withPrincipals } from '../../shared/memberView';
import { PartsView } from './PartsView';
import { formatDate, todayStr } from '../utils';
import type { ConcertPersonnel, Personnel } from '../types';

/** One player of a concert, as the memberLibrary function's `calls` answers it (functions/src/officeCalls.ts). */
type Call = Pick<Personnel, 'id' | 'name' | 'preferredName' | 'instrument' | 'section' | 'seat' | 'status'> & { draft?: true };

/**
 * The office's Assign panel in the parts reader (#office-assign; Grant, 2026-12-19: "for conductor, personnel and
 * librarian they will also need to be able to make part assignments directly from the part reader, just as if they
 * were principal"). Personnel → a concert → Parts, for the concert the part on the page is on: every chair of every
 * piece on it, every player the concert calls, the same rows, editor and one-chair save (savePartHolder). The piece on
 * the page is open first.
 *
 * The paid-roster levels (`editsPayroll`) work it out from the roster and the contracts, as the Personnel screen does.
 * A Librarian may read neither (pay tier): who the concert calls comes from the memberLibrary function's `calls`
 * (names and seats only), the concert's setup from its one doc, which AISO's rules let a Librarian read, and the save
 * is the same transaction, never queued (the rules let a Librarian change `partHolders` and nothing else).
 */
export default function OfficeParts({ path }: { path: string | undefined }) {
  const { events } = useEvents();
  const { pieces } = useRepertoire();
  const { personnel } = usePersonnel();
  const { contracts } = useContracts();
  const { concertDocs, savePartHolder } = useConcertPersonnel();
  const payroll = editsPayroll(useCurrentDirector()) || !db;
  const piece = path ? pieces.find(p => p.memberParts?.some(m => m.path === path)) : undefined;
  // The piece's concerts, by date: either side may link them (#part-assignment).
  const concerts = useMemo(() => (piece ? events
    .filter(e => e.type === 'Concert' && e.status !== 'Cancelled'
      && ((piece.eventIds ?? []).includes(e.id) || (e.pieceIds ?? []).includes(piece.id)))
    .sort((a, b) => a.date.localeCompare(b.date)) : []), [events, piece]);
  const [picked, setPicked] = useState<string>();
  const concert = concerts.find(c => c.id === picked) ?? concerts.find(c => c.date >= todayStr()) ?? concerts[concerts.length - 1];
  const concertId = concert?.id;

  // A Librarian's two reads, for the concert on screen.
  const [calls, setCalls] = useState<{ id: string; players?: Call[]; error?: string }>();
  const [own, setOwn] = useState<{ id: string; doc?: ConcertPersonnel }>();
  useEffect(() => {
    if (payroll || !concertId) return;
    let live = true;
    call<{ players: Call[] }>('calls', { eventId: concertId })
      .then(a => { if (live) setCalls({ id: concertId, players: a.players }); })
      .catch(e => { if (live) setCalls({ id: concertId, error: plainError(e instanceof Error && /^memberLibrary|signed out/.test(e.message) ? null : e, 'The Hub did not answer. Check your connection and try again.') }); });
    return () => { live = false; };
  }, [payroll, concertId]);
  useEffect(() => {
    if (payroll || !concertId || !db) return;
    return onSnapshot(doc(db, 'concertPersonnel', concertId),
      s => setOwn({ id: concertId, doc: s.exists() ? { id: s.id, ...s.data() } as ConcertPersonnel : undefined }),
      () => setOwn({ id: concertId }));
  }, [payroll, concertId]);

  const cdoc = payroll ? concertDocs.find(d => d.id === concertId) : own?.id === concertId ? own.doc : undefined;
  const roster: (Personnel & { draft?: true })[] | undefined = useMemo(() => {
    if (!concert) return undefined;
    if (!payroll) return calls?.id === concert.id && calls.players ? calls.players as (Personnel & { draft?: true })[] : undefined;
    const called = calledIds(contracts, concert);
    return personnel.filter(p => called.has(p.id)).map(p => (contractFor(contracts, concert, p.id)?.status === 'Draft' ? { ...p, draft: true as const } : p));
  }, [payroll, calls, concert, contracts, personnel]);
  // As the Personnel screen seats them: this concert's chairs, then its principals.
  const led = useMemo(() => (roster ? withPrincipals(withConcertChairs(roster, cdoc?.chairs), cdoc?.doubles ?? [], cdoc?.principals) : null), [roster, cdoc]);
  const program = useMemo(() => (concert ? concertPieces(pieces, concert) : []), [pieces, concert]);

  if (!piece) return <p className="pc-note">This is not a part the Hub posted, so there is nobody to assign.</p>;
  if (!concert) return <p className="pc-note">{piece.title} is on no concert yet. Put it on a concert's program first.</p>;
  if (!payroll && calls?.id === concert.id && calls.error) return <p className="pc-note" role="alert">{calls.error}</p>;
  if (!led || !roster) return <p className="pc-note">Loading who plays…</p>;
  return (
    <>
      <h3>Who plays each part</h3>
      {concerts.length > 1 && (
        <label className="dir-member-principal-piece">
          <span>Concert</span>
          <Pick className="dir-select" value={concert.id} onChange={e => setPicked(e.target.value)}>
            {concerts.map(c => <option key={c.id} value={c.id}>{c.title || c.type} · {formatDate(c.date)}</option>)}
          </Pick>
        </label>
      )}
      <PartsView
        key={concert.id}
        pieces={program}
        people={led.people}
        doubles={led.doubles}
        holders={cdoc?.partHolders ?? []}
        draftIds={new Set(roster.filter(p => p.draft).map(p => p.id))}
        nameOf={id => roster.find(p => p.id === id)?.name ?? (payroll ? personnel.find(p => p.id === id)?.name : undefined) ?? 'Someone not on this concert'}
        onSave={change => savePartHolder(concert.id, change, !payroll)}
        openId={piece.id}
      />
    </>
  );
}
