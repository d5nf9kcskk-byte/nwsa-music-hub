import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { doc, getDoc } from 'firebase/firestore';
import { ChevronRight, Inbox, Send } from 'lucide-react';
import { db } from '../firebase';
import { ORG } from '../../org';
import { isOver, orgClock } from '../../shared/memberView';
import { serviceLabel, type MemberRequest, type useMyRequests } from '../hooks/useMemberRequests';
import { TAX_ID_WORDS, askedAlready, hasTaxId, lapsedWord, type SendResult } from '../office/officeCore';
import { requestOpens, requestRowId, type RequestOpens } from './playerPage';
import type { CalendarEvent, RepertoirePiece } from '../types';
import { GrowTextarea } from '../../shared/GrowTextarea';

/**
 * A player's requests to the office (#member-requests): ask for time off from
 * a service they are called to, or for a part on their concerts, and see each
 * answer. The answer also arrives as a message from the office. `preview`
 * (staff Musician view) shows the list and no form: it writes nothing.
 * `ask`: "Ask for time off" on a call (#time-off-ask) opens the form on that
 * call, with the note box ready. The page holds the requests (`mine`), since
 * its calls show each one's answer too. A request still waiting can be
 * withdrawn (firestore.rules lets the player delete only that), and a second
 * one for the same call or piece is refused while the first waits.
 * Each request opens what it is about (#request-rows, requestOpens): a time
 * off request its call's page, a part request the part (`onOpen`), or the
 * piece's row in My parts. `rows`: My parts' rows. `opening`: the part path
 * the page is opening, `openingWord` its progress. `partError`: why a part
 * opened from here did not open.
 */
const STATUS: Record<string, string> = { pending: 'Waiting', approved: 'Approved', declined: 'Declined' };
const ANSWER: Record<SendResult | 'taxId' | 'late' | 'dupCall' | 'dupPiece', string> = {
  sent: 'Sent. The office will answer here and in your messages.',
  queued: 'Saved on this device. It will send when you are back online.',
  refused: 'The Hub did not accept this. Sign out and sign in again, then try once more.',
  failed: 'That did not send. Check your connection and try again.',
  taxId: TAX_ID_WORDS,
  late: 'Your last request did not go through, so it is back in the form. Send it again.',
  dupCall: 'You already asked about this call. To change it, withdraw that request below, then ask again.',
  dupPiece: 'You already asked about this piece. To change it, withdraw that request below, then ask again.',
};
const WARN = new Set(['refused', 'failed', 'taxId', 'late', 'dupCall', 'dupPiece']);
const WITHDRAWN: Record<SendResult, string> = {
  sent: 'Withdrawn.',
  queued: 'Withdrawn on this device. The office will see it when you are back online.',
  refused: 'The office has already answered this request, so it stays.',
  failed: 'That did not go through. Check your connection and try again.',
};

export function MemberRequests({ mine: { requests, send, withdraw }, ask, calls, pieces, preview, mutedStyle, rows, onOpen, opening, openingWord, partError }: {
  mine: ReturnType<typeof useMyRequests>; ask?: { eventId: string; at: number } | null;
  calls: CalendarEvent[]; pieces: RepertoirePiece[]; preview?: boolean;
  mutedStyle: React.CSSProperties;
  rows: readonly { piece: { id: string; title: string }; parts: readonly { path: string }[] }[];
  onOpen: (to: RequestOpens & { to: 'part' | 'piece' }, el: HTMLElement) => void;
  opening: string; openingWord: string; partError: ReactNode;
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
    if (askedAlready(requests, kind, chosen.id)) { setSent(kind === 'timeOff' ? 'dupCall' : 'dupPiece'); return; }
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
  // A time-off request nobody answered before its call passed, or was
  // cancelled, is no longer waiting. A waiting one whose call is not among
  // the coming calls is checked against the call itself, read once: an empty
  // `calls` cannot tell "still loading" from "the season is over".
  const [lapsedOn, setLapsedOn] = useState<Record<string, string>>({});
  const offCalls = (r: MemberRequest) => r.kind === 'timeOff' && r.status === 'pending' && !!r.eventId && !calls.some(e => e.id === r.eventId);
  const unsure = [...new Set(requests.filter(r => offCalls(r) && !(r.eventId! in lapsedOn)).map(r => r.eventId!))].join();
  useEffect(() => {
    if (!unsure || !db) return;
    const dbRef = db;
    for (const id of unsure.split(',')) {
      getDoc(doc(dbRef, 'events', id)).then(s => {
        const e = s.exists() ? s.data() as CalendarEvent : null;
        const { today, now } = orgClock(ORG.timezone);
        const word = lapsedWord(e, !!e && (e.date < today || isOver(e, today, now)));
        if (word) setLapsedOn(m => ({ ...m, [id]: word }));
      }, () => {});
    }
  }, [unsure]);
  const lapsed = (r: MemberRequest) => (offCalls(r) && lapsedOn[r.eventId!]) || '';

  const [withdrawSaid, setWithdrawSaid] = useState<SendResult | null>(null);
  async function takeBack(r: MemberRequest) {
    if (!window.confirm(`Withdraw your request (${r.kind === 'timeOff' ? 'time off' : 'part'}: ${r.label})? The office will no longer see it.`)) return;
    const result = await withdraw(r, late => setWithdrawSaid(late)).catch((): SendResult => 'failed');
    setWithdrawSaid(result);
    if (result === 'sent' || result === 'queued') setSent(null); // "You already asked" no longer holds
  }

  const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, marginBottom: 8 };
  return (
    <section aria-labelledby="m-requests">
      <h3 id="m-requests"><Inbox size={14} /> Requests</h3>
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
              <GrowTextarea id="m-req-note" className="dir-input" rows={3} maxLength={1000} style={field} value={note}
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
      {withdrawSaid && (
        <p role={withdrawSaid === 'sent' || withdrawSaid === 'queued' ? 'status' : 'alert'}
          style={{ ...mutedStyle, ...(withdrawSaid === 'refused' || withdrawSaid === 'failed' ? { color: 'var(--dir-danger)' } : {}) }}>
          {WITHDRAWN[withdrawSaid]}
        </p>
      )}
      {requests.length === 0 ? (
        <p style={mutedStyle}>{preview ? 'No requests from this player.' : 'You have not asked for anything yet.'}</p>
      ) : requests.map(r => {
        const title = `${r.kind === 'timeOff' ? 'Time off' : 'Part'}: ${r.label}`;
        // What the request is about, one tap away while it is still on the player's calls (Grant, 2026-12-19: tapping did nothing).
        const to = requestOpens(r, calls, rows, preview);
        const busy = to?.to === 'part' && rows.find(x => x.piece.id === to.pieceId)?.parts[0]?.path === opening;
        const go = busy ? <span className="dir-member-req-go">{openingWord}</span> : <ChevronRight size={18} aria-hidden className="dir-member-req-go" />;
        return (
        <div key={r.id} id={requestRowId(r.id)} className="dir-member-req-row" style={{ padding: '8px 0', borderTop: '1px solid var(--dir-border)' }}>
          <div className="dir-member-req-head">
            {!to ? <span className="dir-member-req-title">{title}</span>
              : to.to === 'call' ? <Link className="dir-member-req-title dir-member-req-open" to={`/event/${to.eventId}`}><span>{title}</span>{go}</Link>
              : <button type="button" className="dir-member-req-title dir-member-req-open" disabled={busy} onClick={e => onOpen(to, e.currentTarget)}><span>{title}</span>{go}</button>}
            <span className={`dir-contract-pill ${r.status === 'approved' ? 'Signed' : r.status === 'declined' || lapsed(r) ? 'Void' : 'Sent'}`}>{lapsed(r) || STATUS[r.status]}</span>
          </div>
          {r.note && <div style={mutedStyle}>{r.note}</div>}
          {r.decisionNote && <div style={{ fontSize: 'var(--m-15)', marginTop: 4 }}>{r.decidedBy ? `${r.decidedBy}: ` : ''}{r.decisionNote}</div>}
          {r.status === 'pending' && !preview && (
            <button className="dir-tool-btn" style={{ minHeight: 44, marginTop: 6 }} onClick={() => void takeBack(r)}>Withdraw</button>
          )}
        </div>
        );
      })}
      {partError}
    </section>
  );
}
