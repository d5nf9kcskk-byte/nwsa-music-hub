import { useState } from 'react';
import { CalendarX, CheckCircle2, FileMusic, Send, Trash2, X } from 'lucide-react';
import { useMemberRequests, type MemberRequest } from '../hooks/useMemberRequests';
import { lastFirst } from '../../shared/personName';
import '../messages/messages.css';

/**
 * Requests in a personnel org (#member-requests): what players asked the
 * office for, in one list. Time off from a service, or a part. Approving time
 * off marks the player Excused on that service's roll; either answer reaches
 * the player as a message in their Hub thread. Loaded lazily by DirectorApp in
 * personnel builds only, in place of the school's RequestsView.
 */
function fmtWhen(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    + ' · ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export default function MemberRequestsView() {
  const { requests, decide, remove } = useMemberRequests();
  const [show, setShow] = useState<'waiting' | 'answered'>('waiting');
  const [openId, setOpenId] = useState<string | null>(null);
  const [answering, setAnswering] = useState<{ id: string; status: 'approved' | 'declined' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const waiting = requests.filter(r => r.status === 'pending');
  const shown = show === 'waiting' ? waiting : requests.filter(r => r.status !== 'pending');

  async function answer(r: MemberRequest, status: 'approved' | 'declined') {
    setBusy(true);
    try {
      if (await decide(r, status, note)) { setAnswering(null); setNote(''); }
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
          <span className="dir-msg-from">{lastFirst(r.personnelName)}</span>
          <span className="dir-msg-topic">{r.kind === 'timeOff' ? 'Time off' : 'Part'} · {r.label}</span>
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
                </label>
                <textarea id={`note-${r.id}`} className="dir-input" rows={3} maxLength={1000} value={note}
                  onChange={e => setNote(e.target.value)} autoFocus style={{ width: '100%', marginBottom: 8 }}
                  placeholder={box === 'declined' ? 'Why not, and what to do instead' : 'Anything they should know'} />
              </div>
            )}
            <div className="dir-msg-actions">
              {r.status === 'pending' && !box && (
                <>
                  <button className="dir-tool-btn" onClick={() => { setAnswering({ id: r.id, status: 'approved' }); setNote(''); }}>
                    <CheckCircle2 size={15} /> {r.kind === 'timeOff' ? 'Approve and mark excused…' : 'Approve…'}
                  </button>
                  <button className="dir-tool-btn" onClick={() => { setAnswering({ id: r.id, status: 'declined' }); setNote(''); }}>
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
              <button className="dir-tool-btn dir-msg-delete"
                onClick={() => { if (window.confirm('Delete this request permanently?')) void remove(r.id); }}>
                <Trash2 size={15} /> Delete
              </button>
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
