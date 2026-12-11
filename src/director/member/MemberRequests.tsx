import { useState } from 'react';
import { Inbox, Send } from 'lucide-react';
import { useMyRequests } from '../hooks/useMemberRequests';
import { formatDate } from '../utils';
import type { CalendarEvent, RepertoirePiece } from '../types';

/**
 * A player's requests to the office (#member-requests): ask for time off from
 * a service they are called to, or for a part on their concerts, and see each
 * answer. The answer also arrives as a message from the office. `preview`
 * (staff Musician view) shows the list and no form: it writes nothing.
 */
const serviceLabel = (e: CalendarEvent) =>
  `${e.title || e.type} · ${formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' })}`;

const STATUS: Record<string, string> = { pending: 'Waiting', approved: 'Approved', declined: 'Declined' };

export function MemberRequests({ personnelId, personnelName, calls, pieces, preview, mutedStyle }: {
  personnelId: string; personnelName: string; calls: CalendarEvent[]; pieces: RepertoirePiece[]; preview?: boolean;
  mutedStyle: React.CSSProperties;
}) {
  const { requests, send } = useMyRequests(personnelId, personnelName);
  const [kind, setKind] = useState<'timeOff' | 'part'>('timeOff');
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const pieceIds = new Set(calls.flatMap(e => e.pieceIds ?? []));
  const myPieces = pieces.filter(p => pieceIds.has(p.id) && !p.tacet); // a tacet placeholder has no part to ask for
  const options = kind === 'timeOff'
    ? calls.map(e => ({ id: e.id, label: serviceLabel(e) }))
    : myPieces.map(p => ({ id: p.id, label: p.title }));
  const chosen = options.find(o => o.id === pick);
  const ready = !!chosen && (kind === 'timeOff' || !!note.trim());

  async function submit() {
    if (!chosen) return;
    setSending(true);
    const ok = await send({ kind, label: chosen.label, note, ...(kind === 'timeOff' ? { eventId: chosen.id } : { pieceId: chosen.id }) });
    setSending(false);
    if (ok) { setPick(''); setNote(''); setSent(true); }
  }

  const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, marginBottom: 8 };
  return (
    <section aria-labelledby="m-requests">
      <h2 id="m-requests"><Inbox size={14} /> Requests</h2>
      {!preview && (
        <div style={{ marginBottom: 12 }}>
          <div role="radiogroup" aria-label="What are you asking for" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            {(['timeOff', 'part'] as const).map(k => (
              <button key={k} role="radio" aria-checked={kind === k} className={`dir-tool-btn${kind === k ? ' active' : ''}`} style={{ minHeight: 44 }}
                onClick={() => { setKind(k); setPick(''); setSent(false); }}>
                {k === 'timeOff' ? 'Time off' : 'A part'}
              </button>
            ))}
          </div>
          {options.length === 0 ? (
            <p style={mutedStyle}>{kind === 'timeOff' ? 'You have no calls coming up.' : 'No pieces on your coming calls yet.'}</p>
          ) : (
            <>
              <label htmlFor="m-req-pick" style={mutedStyle}>{kind === 'timeOff' ? 'Which call' : 'Which piece'}</label>
              <select id="m-req-pick" className="dir-input" style={field} value={pick} onChange={e => { setPick(e.target.value); setSent(false); }}>
                <option value="">Choose…</option>
                {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <label htmlFor="m-req-note" style={mutedStyle}>{kind === 'timeOff' ? 'Note (optional)' : 'What do you need?'}</label>
              <textarea id="m-req-note" className="dir-input" rows={3} maxLength={1000} style={field} value={note}
                onChange={e => setNote(e.target.value)}
                placeholder={kind === 'timeOff' ? 'Why, and anything the office should know' : 'For example: a clean copy, the second part, a bowed copy'} />
              <button className="dir-tool-btn" style={{ minHeight: 44 }} disabled={!ready || sending} onClick={() => void submit()}>
                <Send size={14} /> {sending ? 'Sending…' : 'Send request'}
              </button>
              <p role="status" style={{ ...mutedStyle, marginTop: 6 }}>
                {sent ? 'Sent. The office will answer here and in your messages.' : 'Sending a request emails the office.'}
              </p>
            </>
          )}
        </div>
      )}
      {requests.length === 0 ? (
        <p style={mutedStyle}>{preview ? 'No requests from this player.' : 'You have not asked for anything yet.'}</p>
      ) : requests.map(r => (
        <div key={r.id} style={{ padding: '8px 0', borderTop: '1px solid var(--dir-border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 'var(--m-15)' }}>{r.kind === 'timeOff' ? 'Time off' : 'Part'}: {r.label}</span>
            <span className={`dir-contract-pill ${r.status === 'approved' ? 'Signed' : r.status === 'declined' ? 'Void' : 'Sent'}`}>{STATUS[r.status]}</span>
          </div>
          {r.note && <div style={mutedStyle}>{r.note}</div>}
          {r.decisionNote && <div style={{ fontSize: 'var(--m-15)', marginTop: 4 }}>{r.decidedBy ? `${r.decidedBy}: ` : ''}{r.decisionNote}</div>}
        </div>
      ))}
    </section>
  );
}
