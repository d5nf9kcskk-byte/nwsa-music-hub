import { Pick } from '../../shared/Pick';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { doc, getDoc } from 'firebase/firestore';
import { ChevronRight, Inbox, Send } from 'lucide-react';
import { db } from '../firebase';
import { ORG } from '../../org';
import { isOver, orgClock } from '../../shared/memberView';
import { ISSUE_PAGES, KIND_WORD, isAnswered, serviceLabel, SHOT_MAX, SHOT_TYPES, type NewMemberRequest, type MemberRequest, type useMyRequests } from '../hooks/useMemberRequests';
import { EmailTick } from '../office/EmailTick';
import { TAX_ID_WORDS, askedAlready, hasTaxId, lapsedWord, type SendResult } from '../office/officeCore';
import { requestOpens, requestRowId, type RequestOpens } from './playerPage';
import type { CalendarEvent, RepertoirePiece } from '../types';
import { GrowTextarea } from '../../shared/GrowTextarea';

/**
 * A player's requests to the office (#member-requests): ask for sheet music
 * for a piece on their concerts, or tell the office about a problem with the
 * app (#app-issue: the page they were on and what they saw, both required; a
 * screenshot, whether it stops them, when it happened (the org's clock, filled
 * with now) and whether it happened before, all optional), or something else
 * (`other`: its box is the request, so it is required), or that they are sick
 * (#sick-notice: the call and a word, both optional; the office is always
 * emailed, so there is no box to tick). Sheet music and app
 * issues end in an optional "Anything else?" box. Each answer also arrives as a message from the
 * office. Time off is not asked here any more (Grant, 2026-12-19); an older
 * time-off request still shows and can be withdrawn while it waits. `preview`
 * (staff Musician view) shows the list and no form: it writes nothing. A
 * request still waiting can be withdrawn (firestore.rules lets the player
 * delete only that), and a second one for the same piece is refused while the
 * first waits. Each request opens what it is about (#request-rows,
 * requestOpens): a sheet music request the part (`onOpen`), or the piece's
 * row in My parts. `rows`: My parts' rows. `opening`: the part path the page
 * is opening, `openingWord` its progress. `partError`: why a part opened from
 * here did not open.
 */
const STATUS: Record<string, string> = { pending: 'Waiting', approved: 'Approved', declined: 'Declined' };
const ANSWER: Record<SendResult | 'sick' | 'taxId' | 'late' | 'dupPiece' | 'noShot' | 'badShot', string> = {
  sent: 'Sent. The office will answer here and in your messages.',
  sick: 'Sent. The office is being emailed that you are sick, and will answer here and in your messages.',
  queued: 'Saved on this device. It will send when you are back online.',
  refused: 'The Hub did not accept this. Sign out and sign in again, then try once more.',
  failed: 'That did not send. Check your connection and try again.',
  taxId: TAX_ID_WORDS,
  late: 'Your last request did not go through, so it is back in the form. Send it again.',
  dupPiece: 'You already asked about this piece. To change it, withdraw that request below, then ask again.',
  noShot: 'Sent, but the screenshot did not go with it. The office can ask you for it.',
  badShot: 'Choose a picture (PNG, JPEG or WebP) of 10 MB or less.',
};
const WARN = new Set(['refused', 'failed', 'taxId', 'late', 'dupPiece', 'noShot', 'badShot']);
const WITHDRAWN: Record<SendResult, string> = {
  sent: 'Withdrawn.',
  queued: 'Withdrawn on this device. The office will see it when you are back online.',
  refused: 'The office has already answered this request, so it stays.',
  failed: 'That did not go through. Check your connection and try again.',
};

export function MemberRequests({ mine: { requests, send, withdraw }, calls, pieces, preview, mutedStyle, rows, onOpen, opening, openingWord, partError }: {
  mine: ReturnType<typeof useMyRequests>;
  calls: CalendarEvent[]; pieces: RepertoirePiece[]; preview?: boolean;
  mutedStyle: React.CSSProperties;
  rows: readonly { piece: { id: string; title: string }; parts: readonly { path: string }[] }[];
  onOpen: (to: RequestOpens & { to: 'part' | 'piece' }, el: HTMLElement) => void;
  opening: string; openingWord: string; partError: ReactNode;
}) {
  const [kind, setKind] = useState<'sick' | 'part' | 'appIssue' | 'other'>('part');
  const [blocking, setBlocking] = useState<NewMemberRequest['blocking']>();
  const [often, setOften] = useState<NewMemberRequest['often']>();
  const nowHere = () => { const c = orgClock(ORG.timezone); return `${c.today}T${c.now}`; };
  const [happenedAt, setHappenedAt] = useState(nowHere);
  const [more, setMore] = useState('');
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const [shot, setShot] = useState<File | null>(null);
  const shotInput = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState(false); // off for every request (#email-opt-in)
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<keyof typeof ANSWER | null>(null);

  const pieceIds = new Set(calls.flatMap(e => e.pieceIds ?? []));
  const myPieces = pieces.filter(p => pieceIds.has(p.id) && !p.tacet); // a tacet placeholder has no part to ask for
  const issue = kind === 'appIssue';
  const other = kind === 'other';
  const sick = kind === 'sick';
  const options = sick ? calls.map(e => ({ id: e.id, label: serviceLabel(e) })) : issue ? ISSUE_PAGES.map(p => ({ id: p, label: p })) : other ? [] : myPieces.map(p => ({ id: p.id, label: p.title }));
  // Something else has no choice to make: its box is the whole request.
  // A sick notice may name no call.
  const chosen = other ? { id: 'other', label: KIND_WORD.other } : options.find(o => o.id === pick) ?? (sick ? { id: '', label: 'no call named' } : undefined);
  // The others need their choice and their words; a sick notice is enough by itself.
  const ready = !!chosen && (sick || !!note.trim());

  function pickShot(f: File | undefined) {
    if (f && (!SHOT_TYPES.includes(f.type) || f.size >= SHOT_MAX)) { setShot(null); setSent('badShot'); if (shotInput.current) shotInput.current.value = ''; return; }
    setShot(f ?? null); if (sent === 'badShot') setSent(null);
  }

  async function submit() {
    if (!chosen) return;
    if (kind === 'part' && askedAlready(requests, kind, chosen.id)) { setSent('dupPiece'); return; }
    // A request is kept until the after-concert cleanup; a tax number never goes in one.
    if (hasTaxId(note) || (!other && !sick && hasTaxId(more))) { setSent('taxId'); return; }
    setSending(true);
    const was = { kind, pick, note, more };
    // A request that waited on this device and was refused later comes back into the form.
    const onLate = () => { setKind(was.kind); setPick(was.pick); setNote(was.note); setMore(was.more); setSent('late'); };
    const req: NewMemberRequest = { kind, label: chosen.label, note, ...(sick ? {} : { email }), ...(other || sick ? {} : { more }),
      ...(issue ? { blocking, often, happenedAt } : kind === 'part' ? { pieceId: chosen.id } : sick && chosen.id ? { eventId: chosen.id } : {}) };
    const { result, shotSent } = await send(req, onLate, issue ? shot : null)
      .catch(() => ({ result: 'failed' as SendResult, shotSent: false }));
    setSending(false);
    if (result === 'sent' || result === 'queued') {
      setPick(''); setNote(''); setShot(null); setMore(''); setBlocking(undefined); setOften(undefined); setHappenedAt(nowHere()); setEmail(false);
      if (shotInput.current) shotInput.current.value = '';
    }
    setSent(issue && shot && (result === 'sent' || result === 'queued') && !shotSent ? 'noShot' : sick && result === 'sent' ? 'sick' : result);
  }
  // A time-off request nobody answered before its call passed, or was
  // cancelled, is no longer waiting. A waiting one whose call is not among
  // the coming calls is checked against the call itself, read once: an empty
  // `calls` cannot tell "still loading" from "the season is over".
  const [lapsedOn, setLapsedOn] = useState<Record<string, string>>({});
  const offCalls = (r: MemberRequest) => (r.kind === 'timeOff' || r.kind === 'sick') && r.status === 'pending' && !!r.eventId && !calls.some(e => e.id === r.eventId);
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
    if (!window.confirm(`Withdraw your request (${KIND_WORD[r.kind] ?? 'Request'}: ${r.label})? ${r.kind === 'sick' ? 'The office may already have been emailed about it, so tell them in Messages if you are coming after all.' : 'The office will no longer see it.'}`)) return;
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
          <div role="group" aria-label="What is it about" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            {(['sick', 'part', 'appIssue', 'other'] as const).map(k => (
              <button key={k} id={`m-req-${k}`} aria-pressed={kind === k} className={`dir-tool-btn${kind === k ? ' active' : ''}`} style={{ minHeight: 44 }}
                onClick={() => { setKind(k); setPick(''); setSent(null); if (k === 'appIssue') setHappenedAt(nowHere()); }}>
                {k === 'sick' ? 'I am sick' : k === 'part' ? 'Sheet music' : k === 'appIssue' ? 'Issues with the app' : 'Something else'}
              </button>
            ))}
          </div>
          {options.length === 0 && !other && !sick ? (
            <p style={mutedStyle}>No pieces on your coming calls yet.</p>
          ) : (
            <>
              {!other && (
                <>
                  <label htmlFor="m-req-pick" style={mutedStyle}>{sick ? 'Which rehearsal or concert? (optional)' : issue ? 'Which page were you on? (required)' : 'Which piece'}</label>
                  <Pick id="m-req-pick" className="dir-select" style={field} value={pick} required={issue} onChange={e => { setPick(e.target.value); setSent(null); }}>
                    <option value="">{sick ? 'Not sure, or more than one' : 'Choose…'}</option>
                    {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </Pick>
                </>
              )}
              <label htmlFor="m-req-note" style={mutedStyle}>{issue ? 'What were you doing, and what do you see on the page? (required)' : other ? 'What do you need? (required)' : sick ? 'Anything the office should know? (optional)' : 'What do you need?'}</label>
              <GrowTextarea id="m-req-note" className="dir-input" rows={issue || other ? 5 : 3} maxLength={1000} style={field} value={note} required={issue || other}
                onChange={e => { setNote(e.target.value); if (sent === 'taxId') setSent(null); }}
                placeholder={issue ? 'For example: I tapped my part and the page stayed white' : other ? 'Anything you need from the office' : sick ? 'You do not need to say what is wrong' : 'For example: a clean copy, the second part, a bowed copy'} />
              {issue && (
                <>
                  <fieldset style={{ border: 0, padding: 0, margin: '0 0 8px' }}>
                    <legend style={mutedStyle}>Is this stopping you from doing something? (optional)</legend>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {(['yes', 'no'] as const).map(v => (
                        <button key={v} type="button" aria-pressed={blocking === v} className={`dir-tool-btn${blocking === v ? ' active' : ''}`} style={{ minHeight: 44 }}
                          onClick={() => setBlocking(blocking === v ? undefined : v)}>{v === 'yes' ? 'Yes' : 'No'}</button>
                      ))}
                    </div>
                  </fieldset>
                  <label htmlFor="m-req-when" style={mutedStyle}>When did this happen? (optional)</label>
                  <input id="m-req-when" type="datetime-local" className="dir-input" style={field} value={happenedAt} onChange={e => setHappenedAt(e.target.value)} />
                  <fieldset style={{ border: 0, padding: 0, margin: '0 0 8px' }}>
                    <legend style={mutedStyle}>Has this happened before? (optional)</legend>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {(['once', 'always'] as const).map(v => (
                        <button key={v} type="button" aria-pressed={often === v} className={`dir-tool-btn${often === v ? ' active' : ''}`} style={{ minHeight: 44 }}
                          onClick={() => setOften(often === v ? undefined : v)}>{v === 'once' ? 'Once' : 'Every time'}</button>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}
              {issue && (
                <>
                  <label htmlFor="m-req-shot" style={mutedStyle}>A screenshot of the problem (optional)</label>
                  <input id="m-req-shot" ref={shotInput} type="file" accept={SHOT_TYPES.join(',')} className="dir-input" style={field}
                    onChange={e => pickShot(e.target.files?.[0])} />
                  {shot && <p style={{ ...mutedStyle, marginTop: -4 }}>{shot.name} <button type="button" className="dir-tool-btn" style={{ minHeight: 44 }}
                    onClick={() => { setShot(null); if (shotInput.current) shotInput.current.value = ''; }}>Remove</button></p>}
                  <p style={mutedStyle}>The report also tells the office which version of the app you have, your browser and your screen size.</p>
                </>
              )}
              {!other && !sick && (
                <>
                  <label htmlFor="m-req-more" style={mutedStyle}>Anything else? (optional)</label>
                  <GrowTextarea id="m-req-more" className="dir-input" rows={2} maxLength={1000} style={field} value={more}
                    onChange={e => { setMore(e.target.value); if (sent === 'taxId') setSent(null); }} />
                </>
              )}
              {sick ? <p style={mutedStyle}><strong>The office will be emailed that you are sick.</strong> The email does not show what you write.</p> : (
                <EmailTick label="Also email the office that I asked" on={email} onChange={setEmail}>
                  Tick this if it cannot wait. At most one email goes every two hours.
                </EmailTick>
              )}
              <button className="dir-tool-btn" style={{ minHeight: 44 }} disabled={!ready || sending} onClick={() => void submit()}>
                <Send size={14} /> {sending ? 'Sending…' : sick ? 'Send sick notice' : issue ? 'Send report' : 'Send request'}
              </button>
              <p role={sent && WARN.has(sent) ? 'alert' : 'status'}
                style={{ ...mutedStyle, marginTop: 6, ...(sent && WARN.has(sent) ? { color: 'var(--dir-danger)' } : {}) }}>
                {sent ? ANSWER[sent] : 'The office sees this in the Hub.'}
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
        const title = r.kind === 'other' ? KIND_WORD.other : `${KIND_WORD[r.kind] ?? 'Request'}: ${r.label}`;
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
            <span className={`dir-contract-pill ${r.status === 'approved' ? 'Signed' : r.status === 'declined' || lapsed(r) ? 'Void' : 'Sent'}`}>{lapsed(r) || (isAnswered(r) && r.status !== 'pending' ? 'Answered' : STATUS[r.status])}</span>
          </div>
          {r.note && <div style={mutedStyle}>{r.note}</div>}
          {r.more && <div style={mutedStyle}>Also: {r.more}</div>}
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
