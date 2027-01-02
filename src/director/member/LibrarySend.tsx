import { useState, type CSSProperties, type FormEvent } from 'react';
import { LineBox } from '../../shared/LineBox';
import { Check, Send, X } from 'lucide-react';
import { mb, sendable, type LibraryFile, type LibraryOffer } from '../../shared/library';
import { LibraryRefused, acceptOffer, declineOffer, sendFile } from './libraryStore';

/**
 * Sending a piece to a colleague, and taking one that was sent
 * (#reader-library, docs/reader-library.md). The Hub decides all of it
 * (`memberLibrary`): who may be sent to, what may be sent, and whether a
 * piece fits the library it is accepted into. This screen asks and shows the
 * Hub's answer. Nothing is copied until the person it was sent to accepts.
 */

declare const __ORG_READER__: 'on' | 'read-only' | 'off';
/** The reader is read-only for this orchestra (#reader-addon): nothing is sent or taken (the Hub refuses it too); an offer can still be declined. */
const LOCKED = __ORG_READER__ === 'read-only';

const NO_ANSWER = 'The Hub did not answer. Check your internet and try again.';
const said = (err: unknown) => (err instanceof LibraryRefused ? err.message : NO_ANSWER);

/** Why this piece has no Send, in the Hub's own terms. Empty: it may be sent. */
const notSendable = (f: LibraryFile): string =>
  sendable(f) ? '' : f.from ? 'A piece someone sent you cannot be sent on.' : f.hire ? 'Hire or rental music is never sent.' : 'This piece cannot be sent.';

/** Pieces colleagues have sent, waiting for an answer. Accept copies it into this library; No thanks drops the offer. */
export function Offers({ offers, muted, onTaken }: { offers: readonly LibraryOffer[]; muted: CSSProperties; onTaken: () => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  if (!offers.length) return null;
  const answer = async (o: LibraryOffer, take: boolean) => {
    setError('');
    setBusy(o.id);
    try {
      if (take) { await acceptOffer(o.id); onTaken(); } else await declineOffer(o.id);
    } catch (err) {
      setError(`${o.title}: ${said(err)}`);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="dir-library-offers">
      <div className="dir-member-sub">Sent to you</div>
      {offers.map(o => (
        <div key={o.id} className="dir-member-row">
          <div>
            <div className="dir-member-row-title">{o.title}</div>
            <div style={muted}>
              {[o.composer, `From ${o.fromName || 'a colleague'}`, mb(o.size), o.marks ? 'with their marks' : ''].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div className="dir-member-parts">
            {!LOCKED && (
              <button type="button" className="dir-tool-btn" disabled={busy === o.id} aria-label={`Accept ${o.title}`} onClick={() => { void answer(o, true); }}>
                <Check size={16} aria-hidden /> {busy === o.id ? 'Working…' : 'Accept'}
              </button>
            )}
            <button type="button" className="dir-tool-btn" disabled={busy === o.id} aria-label={`No thanks to ${o.title}`} onClick={() => { void answer(o, false); }}>
              <X size={16} aria-hidden /> No thanks
            </button>
          </div>
        </div>
      ))}
      {error && <p role="alert" className="dir-member-error">{error}</p>}
    </div>
  );
}

/**
 * Send one of my own pieces: the colleague's Hub email, and whether my marks
 * go with it. The Hub gives one answer whoever the address is, so the screen
 * cannot be used to learn who is on the roster.
 */
export function SendForm({ file, muted }: { file: LibraryFile; muted: CSSProperties }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [marks, setMarks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  if (LOCKED) return null;
  const why = notSendable(file);
  if (why) return <p style={muted}>{why}</p>;
  const id = `lib-${file.id}-to`;
  async function send(e: FormEvent) {
    e.preventDefault();
    setNote(null);
    // The box is a LineBox, so the browser no longer checks the shape of the address.
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setNote({ text: 'Type their whole email address.', bad: true }); return; }
    setBusy(true);
    try {
      const { message } = await sendFile(file.id, email.trim(), marks);
      setNote({ text: message, bad: false });
      setEmail('');
    } catch (err) {
      setNote({ text: said(err), bad: true });
    } finally {
      setBusy(false);
    }
  }
  if (!open) return <p><button type="button" className="dir-tool-btn" onClick={() => setOpen(true)}><Send size={16} aria-hidden /> Send to a colleague</button></p>;
  return (
    <form className="dir-library-send" onSubmit={e => { void send(e); }}>
      <label htmlFor={id} style={muted}>Their Hub email. They choose whether to take it; nothing is sent to anyone outside the roster.</label>
      <LineBox id={id} className="dir-input" inputMode="email" autoComplete="off" required maxLength={320} value={email} onChange={e => setEmail(e.target.value)} />
      <label className="dir-library-tick"><input type="checkbox" className="tick" checked={marks} onChange={e => setMarks(e.target.checked)} /> Send my marks too</label>
      {marks && <p style={muted}>Hidden layers and your layers’ names are not sent.</p>}
      <div className="dir-library-actions">
        <button type="submit" className="dir-tool-btn" disabled={busy}><Send size={16} aria-hidden /> {busy ? 'Sending…' : 'Send'}</button>
      </div>
      {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'dir-member-error' : undefined} style={note.bad ? undefined : muted}>{note.text}</p>}
    </form>
  );
}
