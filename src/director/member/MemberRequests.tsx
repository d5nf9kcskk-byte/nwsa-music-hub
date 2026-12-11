import { useEffect, useState } from 'react';
import { Inbox, Send } from 'lucide-react';
import { serviceLabel, type useMyRequests } from '../hooks/useMemberRequests';
import { TAX_ID_WORDS, hasTaxId, type SendResult } from '../office/officeCore';
import type { CalendarEvent, RepertoirePiece } from '../types';

/**
 * A player's requests to the office (#member-requests): ask for time off from
 * a service they are called to, or for a part on their concerts, and see each
 * answer. The answer also arrives as a message from the office. `preview`
 * (staff Musician view) shows the list and no form: it writes nothing.
 * `ask`: "Ask for time off" on a call (#time-off-ask) opens the form on that
 * call, with the note box ready. The page holds the requests (`mine`), since
 * its calls show each one's answer too.
 */
const STATUS: Record<string, string> = { pending: 'Waiting', approved: 'Approved', declined: 'Declined' };
const ANSWER: Record<SendResult | 'taxId' | 'late', string> = {
  sent: 'Sent. The office will answer here and in your messages.',
  queued: 'Saved on this device. It will send when you are back online.',
  refused: 'The Hub did not accept this. Sign out and sign in again, then try once more.',
  failed: 'That did not send. Check your connection and try again.',
  taxId: TAX_ID_WORDS,
  late: 'Your last request did not go through, so it is back in the form. Send it again.',
};
const WARN = new Set(['refused', 'failed', 'taxId', 'late']);

export function MemberRequests({ mine: { requests, send }, ask, calls, pieces, preview, mutedStyle }: {
  mine: ReturnType<typeof useMyRequests>; ask?: { eventId: string; at: number } | null;
  calls: CalendarEvent[]; pieces: RepertoirePiece[]; preview?: boolean;
  mutedStyle: React.CSSProperties;
}) {
  const [kind, setKind] = useState<'timeOff' | 'part'>('timeOff');
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<keyof typeof ANSWER | null>(null);
  // A call's "Ask for time off": the form turns to that call (set while
  // rendering, React's pattern for state that follows a prop), then the note
  // box takes focus with the form in view.
  const [asked, setAsked] = useState(ask);
  if (ask !== asked) {
    setAsked(ask);
    if (ask) { setKind('timeOff'); setPick(ask.eventId); setSent(null); }
  }
  useEffect(() => {
    if (!ask) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('m-requests')?.closest('section')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    document.getElementById('m-req-note')?.focus({ preventScroll: true });
  }, [ask]);

  const pieceIds = new Set(calls.flatMap(e => e.pieceIds ?? []));
  const myPieces = pieces.filter(p => pieceIds.has(p.id) && !p.tacet); // a tacet placeholder has no part to ask for
  const options = kind === 'timeOff'
    ? calls.map(e => ({ id: e.id, label: serviceLabel(e) }))
    : myPieces.map(p => ({ id: p.id, label: p.title }));
  const chosen = options.find(o => o.id === pick);
  const ready = !!chosen && (kind === 'timeOff' || !!note.trim());

  async function submit() {
    if (!chosen) return;
    // A request is kept until the after-concert cleanup; a tax number never goes in one.
    if (hasTaxId(note)) { setSent('taxId'); return; }
    setSending(true);
    const was = { kind, pick, note };
    // A request that waited on this device and was refused later comes back into the form.
    const onLate = () => { setKind(was.kind); setPick(was.pick); setNote(was.note); setSent('late'); };
    const result = await send({ kind, label: chosen.label, note, ...(kind === 'timeOff' ? { eventId: chosen.id } : { pieceId: chosen.id }) }, onLate)
      .catch((): SendResult => 'failed');
    setSending(false);
    if (result === 'sent' || result === 'queued') { setPick(''); setNote(''); }
    setSent(result);
  }
  // A time-off request nobody answered before its service passed (or was
  // cancelled) is no longer waiting. While the calendar is still loading
  // `calls` is empty, so nothing is relabelled then.
  // ponytail: an empty `calls` after the season ends keeps "Waiting"; pass a loaded flag if that matters.
  const lapsed = (r: { kind: string; status: string; eventId?: string }) =>
    r.kind === 'timeOff' && r.status === 'pending' && calls.length > 0 && !calls.some(e => e.id === r.eventId);

  const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, marginBottom: 8 };
  return (
    <section aria-labelledby="m-requests">
      <h2 id="m-requests"><Inbox size={14} /> Requests</h2>
      {!preview && (
        <div style={{ marginBottom: 12 }}>
          <div role="group" aria-label="What are you asking for" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            {(['timeOff', 'part'] as const).map(k => (
              <button key={k} aria-pressed={kind === k} className={`dir-tool-btn${kind === k ? ' active' : ''}`} style={{ minHeight: 44 }}
                onClick={() => { setKind(k); setPick(''); setSent(null); }}>
                {k === 'timeOff' ? 'Time off' : 'A part'}
              </button>
            ))}
          </div>
          {options.length === 0 ? (
            <p style={mutedStyle}>{kind === 'timeOff' ? 'You have no calls coming up.' : 'No pieces on your coming calls yet.'}</p>
          ) : (
            <>
              <label htmlFor="m-req-pick" style={mutedStyle}>{kind === 'timeOff' ? 'Which call' : 'Which piece'}</label>
              <select id="m-req-pick" className="dir-input" style={field} value={pick} onChange={e => { setPick(e.target.value); setSent(null); }}>
                <option value="">Choose…</option>
                {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <label htmlFor="m-req-note" style={mutedStyle}>{kind === 'timeOff' ? 'Note (optional)' : 'What do you need?'}</label>
              <textarea id="m-req-note" className="dir-input" rows={3} maxLength={1000} style={field} value={note}
                onChange={e => { setNote(e.target.value); if (sent === 'taxId') setSent(null); }}
                placeholder={kind === 'timeOff' ? 'Why, and anything the office should know' : 'For example: a clean copy, the second part, a bowed copy'} />
              <button className="dir-tool-btn" style={{ minHeight: 44 }} disabled={!ready || sending} onClick={() => void submit()}>
                <Send size={14} /> {sending ? 'Sending…' : 'Send request'}
              </button>
              <p role={sent && WARN.has(sent) ? 'alert' : 'status'}
                style={{ ...mutedStyle, marginTop: 6, ...(sent && WARN.has(sent) ? { color: 'var(--dir-danger)' } : {}) }}>
                {sent ? ANSWER[sent] : 'Sending a request emails the office.'}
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
            <span className={`dir-contract-pill ${r.status === 'approved' ? 'Signed' : r.status === 'declined' || lapsed(r) ? 'Void' : 'Sent'}`}>{lapsed(r) ? 'Not answered' : STATUS[r.status]}</span>
          </div>
          {r.note && <div style={mutedStyle}>{r.note}</div>}
          {r.decisionNote && <div style={{ fontSize: 'var(--m-15)', marginTop: 4 }}>{r.decidedBy ? `${r.decidedBy}: ` : ''}{r.decisionNote}</div>}
        </div>
      ))}
    </section>
  );
}
