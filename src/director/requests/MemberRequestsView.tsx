import { useState } from 'react';
import { ref as storageRef, getBlob } from 'firebase/storage';
import { storage } from '../firebaseAuth';
import { useNavigate } from 'react-router';
import { Bug, CalendarX, MessageSquare, CheckCircle2, FileMusic, Image as ImageIcon, Send, Trash2, Users, X } from 'lucide-react';
import { KIND_WORD, isAnswered, isBlocking, serviceLabel, shotPath, useMemberRequests, type MemberRequest } from '../hooks/useMemberRequests';
import { useEvents } from '../hooks/useEvents';
import { usePersonnel } from '../hooks/usePersonnel';
import { useRepertoire } from '../hooks/useRepertoire';
import { fmtAt as fmtWhen, useMailLeft } from '../office/useOffice';
import { EmailTick, NO_MAIL_LEFT } from '../office/EmailTick';
import { TAX_ID_WORDS, hasTaxId } from '../office/officeCore';
import { orgClock } from '../../shared/memberView';
import { ORG } from '../../org';
import type { DirNavigate } from '../types-nav';
import { lastFirst } from '../../shared/personName';
import { formatDate, formatTime, keepTimes } from '../utils';
import { partRequestConcert } from '../personnel/concertRoster';
import '../messages/messages.css';
import { GrowTextarea } from '../../shared/GrowTextarea';
import { ask } from '../../shared/overlayBack';

/**
 * Requests in a personnel org (#member-requests): what players asked the
 * office for, in one list. Sheet music for a piece, or an app issue
 * (#app-issue: the page, what they saw, the device facts, and a screenshot
 * opened with getBlob, never a download URL), or a sick notice (#sick-notice,
 * which has already emailed the office). Time off is no longer asked
 * (Grant, 2026-12-19); an older time-off request still shows, and approving
 * one still marks the player Excused on that service's roll. Every answer
 * reaches the player as a message in their Hub thread. Loaded lazily by DirectorApp in
 * personnel builds only, in place of the school's RequestsView.
 *
 * Who asked and what for are read from the ids the answer acts on (the roster
 * row, the event, the piece), never from the name and label the player's
 * request carries; those show only as the player's own words.
 */
export default function MemberRequestsView({ onNavigate }: { onNavigate?: DirNavigate }) {
  const { requests, loading, decide, remove } = useMemberRequests();
  const { events } = useEvents();
  const { personnel } = usePersonnel();
  const { pieces } = useRepertoire();
  const { today } = orgClock(ORG.timezone);
  const eventOf = (r: MemberRequest) => (r.kind === 'timeOff' || r.kind === 'sick' ? events.find(e => e.id === r.eventId) : undefined);
  const about = (r: MemberRequest) => {
    if (r.kind === 'part') return pieces.find(p => p.id === r.pieceId)?.title ?? r.label;
    if (r.kind === 'appIssue') return r.label;
    if (r.kind === 'other') return r.note;
    const e = eventOf(r);
    return e ? serviceLabel(e) : r.label;
  };
  /** The label the player sent, when it is not what the ids say (an older label without the time still matches).
   *  "Something else" has no label of the player's own: theirs is the note. */
  const ownWords = (r: MemberRequest) => { const a = about(r); return r.kind === 'other' || r.label === a || a.startsWith(`${r.label} · `) ? '' : r.label; };
  const who = (r: MemberRequest) => personnel.find(p => p.id === r.personnelId)?.name ?? r.personnelName;
  const isToday = (r: MemberRequest) => eventOf(r)?.date === today;
  const navigate = useNavigate();
  /** A part request opens the Parts of the next concert that plays the piece. */
  const partsConcert = (r: MemberRequest) => (r.pieceId ? partRequestConcert(events, r.pieceId, pieces.find(p => p.id === r.pieceId), today) : undefined);
  const [show, setShow] = useState<'waiting' | 'answered'>('waiting');
  const [openId, setOpenId] = useState<string | null>(null);
  const [answering, setAnswering] = useState<{ id: string; status: 'approved' | 'declined' } | null>(null);
  const [note, setNote] = useState('');
  const [email, setEmail] = useState(false); // off for every answer (#email-opt-in)
  const noMail = useMailLeft() === 0;
  const [busy, setBusy] = useState(false);
  const [taxId, setTaxId] = useState(false);
  // A report's screenshot, fetched through the signed-in session when asked for (#app-issue).
  const [shots, setShots] = useState<Record<string, string>>({});
  async function showShot(id: string) {
    if (!storage) return;
    setShots(m => ({ ...m, [id]: 'loading' }));
    const url = await getBlob(storageRef(storage, shotPath(id))).then(b => URL.createObjectURL(b), () => 'missing');
    setShots(m => ({ ...m, [id]: url }));
  }

  // A sick notice (or an older time-off request) for a service today goes first: it is the one that cannot wait.
  // An app issue that stops the player doing something goes first of all (#app-issue).
  const waiting = requests.filter(r => r.status === 'pending')
    .sort((a, b) => Number(isBlocking(b)) - Number(isBlocking(a)) || Number(isToday(b)) - Number(isToday(a)));
  const shown = show === 'waiting' ? waiting : requests.filter(r => r.status !== 'pending');

  async function answer(r: MemberRequest, status: 'approved' | 'declined') {
    // The note goes to the player's thread, which cannot be deleted.
    if (hasTaxId(note)) { setTaxId(true); return; }
    setBusy(true);
    try {
      if (await decide(r, status, note, about(r), email && !noMail)) { setAnswering(null); setNote(''); setEmail(false); }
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
          {r.kind === 'timeOff' || r.kind === 'sick' ? <CalendarX size={17} /> : r.kind === 'appIssue' ? <Bug size={17} /> : r.kind === 'other' ? <MessageSquare size={17} /> : <FileMusic size={17} />}
          <span className="dir-msg-from">{lastFirst(who(r))}</span>
          <span className="dir-msg-topic">{isBlocking(r) ? 'Stopping them\u00a0· ' : ''}{r.status === 'pending' && isToday(r) ? 'Today\u00a0· ' : ''}{KIND_WORD[r.kind] ?? 'Request'}{r.kind === 'other' ? '' : `\u00a0· ${about(r)}`}</span>
          {r.status !== 'pending' && (
            <span className="dir-msg-replied" style={r.status === 'approved' ? undefined : { background: '#fee2e2', color: '#991b1b' }}>
              {isAnswered(r) ? 'Answered' : r.status === 'approved' ? 'Approved' : 'Declined'}
            </span>
          )}
          <span className="dir-msg-when">{fmtWhen(r.submittedAt)}</span>
          {/* What a "Something else" says, on a line of its own, in ordinary letters: it was in the small capitals of the kind. */}
          {!open && r.kind === 'other' && <span style={{ flexBasis: '100%', fontSize: 14, fontWeight: 400 }}>{r.note}</span>}
        </button>
        {open && (
          <div className="dir-msg-body">
            <p className="dir-msg-text">{r.note || (r.kind === 'timeOff' || r.kind === 'sick' ? 'No note.' : '')}</p>
            {r.more && <p className="dir-msg-text" style={{ flexBasis: '100%' }}>Anything else: {r.more}</p>}
            {r.kind === 'appIssue' && (r.blocking || r.happenedAt || r.often) && (
              <p className="dir-msg-meta" style={{ flexBasis: '100%' }}>
                {keepTimes([r.blocking === 'yes' ? 'It is stopping them from doing something' : r.blocking === 'no' ? 'It is not stopping them' : '',
                  r.happenedAt ? `Happened ${formatDate(r.happenedAt.slice(0, 10), { weekday: 'short', month: 'short', day: 'numeric' })} at ${formatTime(r.happenedAt.slice(11, 16))}` : '',
                  r.often === 'once' ? 'Happened once' : r.often === 'always' ? 'Happens every time' : ''].filter(Boolean).join('\u00a0· '))}
              </p>
            )}
            {r.kind === 'appIssue' && (
              <p className="dir-msg-meta" style={{ flexBasis: '100%' }}>
                App version {r.appVersion || 'unknown'}&nbsp;· {r.homeScreen ? 'Home Screen app' : 'In the browser'}&nbsp;· Screen {r.screen || 'unknown'}
                <br />{r.agent || 'Browser unknown'}
              </p>
            )}
            {r.kind === 'appIssue' && r.shot && (
              <div style={{ flexBasis: '100%' }}>
                {!shots[r.id] || shots[r.id] === 'loading' ? (
                  <button className="dir-tool-btn" disabled={shots[r.id] === 'loading'} onClick={() => void showShot(r.id)}>
                    <ImageIcon size={15} /> {shots[r.id] === 'loading' ? 'Opening…' : 'Show screenshot'}
                  </button>
                ) : shots[r.id] === 'missing' ? (
                  <p className="dir-msg-meta">The screenshot did not arrive, or could not be opened.</p>
                ) : (
                  <img src={shots[r.id]} alt={`Screenshot from ${who(r)}`} style={{ maxWidth: '100%', maxHeight: '70vh', border: '1px solid var(--dir-border)', borderRadius: 8 }} />
                )}
              </div>
            )}
            {(ownWords(r) || r.personnelName !== who(r)) && (
              <p className="dir-msg-meta">
                {ownWords(r) && `The player wrote it as “${ownWords(r)}”.`} {r.personnelName !== who(r) && `Signed “${r.personnelName}”.`}
              </p>
            )}
            {r.status !== 'pending' && (
              <p className="dir-msg-meta">
                {isAnswered(r) ? 'Answered' : r.status === 'approved' ? 'Approved' : 'Declined'}{r.decidedBy ? ` by ${r.decidedBy}` : ''}{r.decidedAt ? `, ${fmtWhen(r.decidedAt)}` : ''}
                {r.decisionNote ? `: “${r.decisionNote}”` : ''}
              </p>
            )}
            {box && (
              <div style={{ flexBasis: '100%' }}>
                <label className="dir-msg-meta" htmlFor={`note-${r.id}`} style={{ display: 'block' }}>
                  {box === 'declined' || isAnswered(r) ? 'Your note is sent to the player in their Hub messages.' : 'Optional note. The answer is sent to the player in their Hub messages.'}
                  {box === 'approved' && r.kind === 'part' && ' Approving does not post a part: assign it in Personnel, under the concert’s Parts.'}
                </label>
                <GrowTextarea id={`note-${r.id}`} className="dir-input" rows={3} maxLength={1000} value={note}
                  onChange={e => { setNote(e.target.value); setTaxId(false); }} autoFocus style={{ width: '100%', marginBottom: 8 }}
                  placeholder={isAnswered(r) ? r.kind === 'sick' ? 'For example: Thank you, feel better' : 'What we found, or what to try' : box === 'declined' ? 'Why not, and what to do instead' : 'Anything they should know'} />
                {taxId && <p role="alert" className="dir-msg-meta" style={{ color: 'var(--dir-danger)' }}>{TAX_ID_WORDS}</p>}
                <EmailTick label="Also email them that they have a message" on={email} onChange={setEmail} disabled={noMail}>{noMail ? NO_MAIL_LEFT : 'The email does not show the answer.'}</EmailTick>
              </div>
            )}
            <div className="dir-msg-actions">
              {r.status === 'pending' && !box && (
                <>
                  <button className="dir-tool-btn" onClick={() => { setAnswering({ id: r.id, status: 'approved' }); setNote(''); setEmail(false); setTaxId(false); }}>
                    <CheckCircle2 size={15} /> {r.kind === 'timeOff' ? 'Approve and mark excused…' : isAnswered(r) ? 'Answer…' : 'Approve…'}
                  </button>
                  {!isAnswered(r) && (
                    <button className="dir-tool-btn" onClick={() => { setAnswering({ id: r.id, status: 'declined' }); setNote(''); setEmail(false); setTaxId(false); }}>
                      <X size={15} /> Decline…
                    </button>
                  )}
                </>
              )}
              {box && (
                <>
                  <button className="dir-tool-btn" disabled={busy || ((box === 'declined' || isAnswered(r)) && !note.trim())} onClick={() => void answer(r, box)}>
                    <Send size={15} /> {isAnswered(r) ? 'Send answer' : box === 'approved' ? 'Send approval' : 'Send decline'}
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
                  onClick={async () => { if (await ask('Delete this request permanently?', 'Delete')) void remove(r); }}>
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
      {loading ? <p className="dir-loading" role="status">Loading…</p> : shown.length === 0 && (
        <div className="dir-messages-empty">
          {show === 'answered' ? 'Nothing answered yet.' : 'Nothing waiting. Players ask from their Hub page: a sick notice, sheet music, an issue with the app, or something else.'}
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
