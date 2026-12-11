import { useState } from 'react';
import { Mail, MessageSquare, Copy, Send, X, UserPlus } from 'lucide-react';
import { mailtoBatches, smsLink, copyList, isPhonish } from '../rosterEmail';
import type { Personnel, PersonnelContact } from '../types';

/**
 * The bar over ticked rows (#personnel): email them, text them, copy the
 * list, and mark their draft contracts sent. Nothing here is sent by the Hub:
 * the links open the director's own mail or messages app with the people
 * already in it (BCC, so players do not get each other's addresses), and
 * "Mark sent" only records that the director did send. Same rule as every
 * mail in this app: pressing is the only thing that ever sends.
 */

interface Props {
  people: Personnel[];
  contacts: Record<string, PersonnelContact>;
  /** Selected people whose newest contract is a Draft with agreement text. */
  draftCount: number;
  /** Names on a selected Draft with no agreement text: Mark sent leaves it. */
  bareDrafts: string[];
  onMarkSent: () => void;
  /** Ticked people with an email and no Hub sign-in yet (#member-sign-in). */
  inviteCount: number;
  /** Ticked people held back: the sheet sent an email nobody has confirmed (#sheet-email). */
  toConfirm: number;
  /** Invite them; answers a line for the bar. */
  onInvite: () => Promise<string>;
  onClear: () => void;
}

export function PersonnelEmailBar({ people, contacts, draftCount, bareDrafts, onMarkSent, inviteCount, toConfirm, onInvite, onClear }: Props) {
  const [message, setMessage] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteNote, setInviteNote] = useState('');
  // In-page confirm: window.confirm returns Cancel unseen in embedded browsers (see 4ef872e).
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState('');
  const dedupe = (xs: string[], key: (x: string) => string) => {
    const seen = new Set<string>();
    return xs.filter(x => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; });
  };
  const emails = dedupe(
    people.map(p => (contacts[p.id]?.email ?? '').trim()).filter(e => e.includes('@')),
    e => e.toLowerCase(),
  );
  const numbers = dedupe(
    people.map(p => (contacts[p.id]?.phone ?? '').trim()).filter(isPhonish),
    n => n.replace(/\D/g, ''),
  );
  const mail = mailtoBatches(emails, message);
  const sms = smsLink(numbers, message);
  const noEmail = people.length - people.filter(p => (contacts[p.id]?.email ?? '').includes('@')).length;

  async function copy(label: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(''), 1500); } catch { /* the browser said no; the links still work */ }
  }

  return (
    <div className="pers-bar" role="region" aria-label="Selected people">
      <div className="pers-bar-head">
        <strong>{people.length} selected</strong>
        {noEmail > 0 && <span className="dir-field-hint"> · {noEmail} with no email</span>}
        <button className="dir-tool-btn pers-bar-clear" onClick={onClear} aria-label="Clear selection"><X size={14} /></button>
      </div>
      <input className="dir-input" aria-label="Subject, and the draft for a text" placeholder="Subject (and the draft for a text)" value={message} onChange={e => setMessage(e.target.value)} />
      <div className="pers-bar-actions">
        {mail.map((href, i) => (
          <a key={href} className="dir-tool-btn" href={href}>
            <Mail size={14} /> Email{mail.length > 1 ? ` (${i + 1} of ${mail.length})` : ''}
          </a>
        ))}
        {sms && <a className="dir-tool-btn" href={sms}><MessageSquare size={14} /> Text</a>}
        {emails.length > 0 && (
          <button className="dir-tool-btn" onClick={() => void copy('emails', copyList(emails))}><Copy size={14} /> {copied === 'emails' ? 'Copied' : 'Copy emails'}</button>
        )}
        {inviteCount > 0 && (
          <button className="dir-tool-btn" disabled={inviting || confirming} onClick={() => { setInviteNote(''); setConfirming(true); }}>
            <UserPlus size={14} /> {inviting ? 'Inviting…' : `Invite ${inviteCount} to the Hub`}
          </button>
        )}
        {draftCount > 0 && (
          <button className="dir-tool-btn" onClick={onMarkSent}><Send size={14} /> Mark {draftCount} sent</button>
        )}
      </div>
      {confirming && (
        <div role="alertdialog" aria-label="Confirm invitations" className="pers-bar-actions">
          <span className="dir-field-hint">Email a Hub invitation to {inviteCount} {inviteCount === 1 ? 'person' : 'people'}? Each gets a link to choose a password.</span>
          <button className="dir-tool-btn" onClick={() => { setConfirming(false); setInviting(true); void onInvite().then(setInviteNote).finally(() => setInviting(false)); }}>Send invitations</button>
          <button className="dir-tool-btn" onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      )}
      {inviteNote && <p className="dir-field-hint" role="status">{inviteNote}</p>}
      {toConfirm > 0 && (
        <p className="dir-field-hint">
          {toConfirm === 1 ? '1 is' : `${toConfirm} are`} not invited: the sheet sent a new email nobody has confirmed yet. Open their card to use it or keep the old one.
        </p>
      )}
      {draftCount > 0 && <p className="dir-field-hint">Mark sent records that you sent the contract. It sends nothing itself.</p>}
      {bareDrafts.length > 0 && (
        <p className="dir-field-hint">
          {bareDrafts.join(', ')}: the contract has no agreement text, so it stays Draft. Open it, press Edit and insert a template first.
        </p>
      )}
    </div>
  );
}
