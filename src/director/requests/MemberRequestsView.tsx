import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CalendarX, CheckCircle2, FileMusic, Send, Trash2, Users, X } from 'lucide-react';
import { serviceLabel, useMemberRequests, type MemberRequest } from '../hooks/useMemberRequests';
import { useEvents } from '../hooks/useEvents';
import { usePersonnel } from '../hooks/usePersonnel';
import { useRepertoire } from '../hooks/useRepertoire';
import { fmtAt as fmtWhen } from '../office/useOffice';
import { TAX_ID_WORDS, hasTaxId } from '../office/officeCore';
import { orgClock } from '../../shared/memberView';
import { ORG } from '../../org';
import type { DirNavigate } from '../types-nav';
import { lastFirst } from '../../shared/personName';
import { partRequestConcert } from '../personnel/concertRoster';
import '../messages/messages.css';
import { GrowTextarea } from '../../shared/GrowTextarea';

/**
 * Requests in a personnel org (#member-requests): what players asked the
 * office for, in one list. Time off from a service, or a part. Approving time
 * off marks the player Excused on that service's roll; either answer reaches
 * the player as a message in their Hub thread. Loaded lazily by DirectorApp in
 * personnel builds only, in place of the school's RequestsView.
 *
 * Who asked and what for are read from the ids the answer acts on (the roster
 * row, the event, the piece), never from the name and label the player's
 * request carries; those show only as the player's own words.
 */
export default function MemberRequestsView({ onNavigate }: { onNavigate?: DirNavigate }) {
  const { requests, decide, remove } = useMemberRequests();
  const { events } = useEvents();
  const { personnel } = usePersonnel();
  const { pieces } = useRepertoire();
  const { today } = orgClock(ORG.timezone);
  const eventOf = (r: MemberRequest) => (r.kind === 'timeOff' ? events.find(e => e.id === r.eventId) : undefined);
  const about = (r: MemberRequest) => {
    if (r.kind === 'part') return pieces.find(p => p.id === r.pieceId)?.title ?? r.label;
    const e = eventOf(r);
    return e ? serviceLabel(e) : r.label;
  };
  /** The label the player sent, when it is not what the ids say (an older label without the time still matches). */
  const ownWords = (r: MemberRequest) => { const a = about(r); return r.label === a || a.startsWith(`${r.label} · `) ? '' : r.label; };
  const who = (r: MemberRequest) => personnel.find(p => p.id === r.personnelId)?.name ?? r.personnelName;
  const isToday = (r: MemberRequest) => eventOf(r)?.date === today;
  const navigate = useNavigate();
  /** A part request opens the Parts of the next concert that plays the piece. */
  const partsConcert = (r: MemberRequest) => (r.pieceId ? partRequestConcert(events, r.pieceId, pieces.find(p => p.id === r.pieceId), today) : undefined);
  const [show, setShow] = useState<'waiting' | 'answered'>('waiting');
  const [openId, setOpenId] = useState<string | null>(null);
  const [answering, setAnswering] = useState<{ id: string; status: 'approved' | 'declined' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [taxId, setTaxId] = useState(false);

  // Time off from a service today goes first: it is the one that cannot wait.
  const waiting = requests.filter(r => r.status === 'pending').sort((a, b) => Number(isToday(b)) - Number(isToday(a)));
  const shown = show === 'waiting' ? waiting : requests.filter(r => r.status !== 'pending');

  async function answer(r: MemberRequest, status: 'approved' | 'declined') {
    // The note goes to the player's thread, which cannot be deleted.
    if (hasTaxId(note)) { setTaxId(true); return; }
    setBusy(true);
    try {
      if (await decide(r, status, note, about(r))) { setAnswering(null); setNote(''); }
    } finally {
      setBusy(false);
    }
  }

  function row(r: MemberRequest) {
    const open = openId === r.id;
    const box = answering?.id === r.id ? answering.status : null;
    return (
      <article key={r.id} className={`dir-msg ${r.status === 'pending' ? 'unread' : ''}`}>
        <button className="dir-msg-head" onClick={() => setOpenId(open ? null : r.id)} aria-expanded={open}>
          {r.kind === 'timeOff' ? <CalendarX size={17} /> : <FileMusic size={17} />}
          <span className="dir-msg-from">{lastFirst(who(r))}</span>
          <span className="dir-msg-topic">{r.status === 'pending' && isToday(r) ? 'Today · ' : ''}{r.kind === 'timeOff' ? 'Time off' : 'Part'} · {about(r)}</span>
          {r.status !== 'pending' && (
            <span className="dir-msg-replied" style={r.status === 'approved' ? undefined : { background: '#fee2e2', color: '#991b1b' }}>
              {r.status === 'approved' ? 'Approved' : 'Declined'}
            </span>
          )}
          <span className="dir-msg-when">{fmtWhen(r.submittedAt)}</span>
        </button>
        {open && (
          <div className="dir-msg-body">
            <p className="dir-msg-text">{r.note || (r.kind === 'timeOff' ? 'No note.' : '')}</p>
            {(ownWords(r) || r.personnelName !== who(r)) && (
              <p className="dir-msg-meta">
                {ownWords(r) && `The player wrote it as “${ownWords(r)}”.`} {r.personnelName !== who(r) && `Signed “${r.personnelName}”.`}
              </p>
            )}
            {r.status !== 'pending' && (
              <p className="dir-msg-meta">
                {r.status === 'approved' ? 'Approved' : 'Declined'}{r.decidedBy ? ` by ${r.decidedBy}` : ''}{r.decidedAt ? `, ${fmtWhen(r.decidedAt)}` : ''}
                {r.decisionNote ? `: “${r.decisionNote}”` : ''}
              </p>
            )}
            {box && (
              <div style={{ flexBasis: '100%' }}>
                <label className="dir-msg-meta" htmlFor={`note-${r.id}`} style={{ display: 'block' }}>
                  {box === 'declined' ? 'Your note is sent to the player in their Hub messages.' : 'Optional note. The answer is sent to the player in their Hub messages.'}
                  {box === 'approved' && r.kind === 'part' && ' Approving does not post a part: assign it in Personnel, under the concert’s Parts.'}
                </label>
                <GrowTextarea id={`note-${r.id}`} className="dir-input" rows={3} maxLength={1000} value={note}
                  onChange={e => { setNote(e.target.value); setTaxId(false); }} autoFocus style={{ width: '100%', marginBottom: 8 }}
                  placeholder={box === 'declined' ? 'Why not, and what to do instead' : 'Anything they should know'} />
                {taxId && <p role="alert" className="dir-msg-meta" style={{ color: 'var(--dir-danger)' }}>{TAX_ID_WORDS}</p>}
              </div>
            )}
            <div className="dir-msg-actions">
              {r.status === 'pending' && !box && (
                <>
                  <button className="dir-tool-btn" onClick={() => { setAnswering({ id: r.id, status: 'approved' }); setNote(''); setTaxId(false); }}>
                    <CheckCircle2 size={15} /> {r.kind === 'timeOff' ? 'Approve and mark excused…' : 'Approve…'}
                  </button>
                  <button className="dir-tool-btn" onClick={() => { setAnswering({ id: r.id, status: 'declined' }); setNote(''); setTaxId(false); }}>
                    <X size={15} /> Decline…
                  </button>
                </>
              )}
              {box && (
                <>
                  <button className="dir-tool-btn" disabled={busy || (box === 'declined' && !note.trim())} onClick={() => void answer(r, box)}>
                    <Send size={15} /> {box === 'approved' ? 'Send approval' : 'Send decline'}
                  </button>
                  <button className="dir-tool-btn" onClick={() => setAnswering(null)}>Cancel</button>
                </>
              )}
              {r.kind === 'part' && (partsConcert(r) ? (
                <button className="dir-tool-btn" onClick={() => navigate(`/director/personnel?event=${encodeURIComponent(partsConcert(r)!.id)}&parts=1`)}>
                  <Users size={15} /> Assign parts for {partsConcert(r)!.title || 'the concert'}
                </button>
              ) : onNavigate && (
                <button className="dir-tool-btn" onClick={() => onNavigate('personnel')}>
                  <Users size={15} /> Open Personnel to assign parts
                </button>
              ))}
              {/* An answered request stays: the player was told, and an approval's Excused mark is on the roll. */}
              {r.status === 'pending' && (
                <button className="dir-tool-btn dir-msg-delete"
                  onClick={() => { if (window.confirm('Delete this request permanently?')) void remove(r); }}>
                  <Trash2 size={15} /> Delete
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  }

  const tab = (on: boolean) => `dir-tool-btn${on ? ' active' : ''}`;
  return (
    <div className="dir-messages">
      <div className="dir-messages-toolbar">
        <button className={tab(show === 'waiting')} onClick={() => setShow('waiting')}>Waiting{waiting.length ? ` (${waiting.length})` : ''}</button>
        <button className={tab(show === 'answered')} onClick={() => setShow('answered')}>Answered</button>
      </div>
      {shown.length === 0 && (
        <div className="dir-messages-empty">
          {show === 'answered' ? 'Nothing answered yet.' : 'Nothing waiting. Players ask from their Hub page: time off from a call, or a part.'}
        </div>
      )}
      {shown.map(row)}
    </div>
  );
}

/** The Requests nav badge in a personnel org: requests waiting on an answer. */
export function MemberRequestsBadge() {
  const n = useMemberRequests().requests.filter(r => r.status === 'pending').length;
  return n > 0 ? <span className="dir-nav-badge">{n}</span> : null;
}
