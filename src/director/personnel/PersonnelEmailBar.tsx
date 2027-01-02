import { LineBox } from '../../shared/LineBox';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Mail, MessageSquare, Copy, Send, UserPlus, Share, Ellipsis } from 'lucide-react';
import { mailtoBatches, smsLink, copyList, isPhonish } from '../rosterEmail';
import { displayName } from '../../shared/personName';
import { usableEmail } from './concertRoster';
import { withoutExt } from './phoneFormat';
import { PersonnelMenu, MenuAction } from './PersonnelMenu';
import { selectedWords } from './ticks';
import type { Personnel, PersonnelContact } from '../types';
import { EmailText } from '../../shared/EmailText';

/**
 * The bar over ticked people (#personnel, #select-all): Email, Text, Export,
 * and More for Copy emails, Invite and Mark as sent. Email and Text open the
 * director's own mail or messages app with the people already in it (BCC, so
 * players do not get each other's addresses). "Mark as sent" shows the contract
 * to the player in the Hub; a player who has set up sign-in also gets the Hub's
 * short "your contract is ready" email (#contract-mail), with no terms or amounts.
 * Same rule as every mail in this app: pressing is the only thing that ever
 * sends, and what is asked first names who is in it, who is left out, and why.
 */

/** What "Mark as sent" does, said where it is asked. */
const SENT_NOTE = 'Each player then sees their contract and its fee in the Hub and can accept it. If they have set up sign-in, the Hub emails them that it is ready, with no terms or amounts.';

type Ask = 'email' | 'text' | 'invite' | 'sent';

interface Props {
  people: Personnel[];
  /** Who is on the screen: anyone ticked who is not is counted in the bar. */
  onScreen: ReadonlySet<string>;
  contacts: Record<string, PersonnelContact>;
  /** Ticked people's Draft contracts, as words. Ready ones have agreement text; Mark as sent leaves the bare ones. */
  readyDrafts: string[];
  bareDrafts: string[];
  /** A concert is on the screen: its contracts. On the whole roster, each player's newest. */
  onConcert: boolean;
  onMarkSent: () => void;
  /** Ticked people the Hub can invite: never invited, and invited but not signed in yet (#member-sign-in). */
  inviteNames: string[];
  againNames: string[];
  /** Ticked people left out of Invite, each with why. */
  notInvited: string[];
  onInvite: () => void;
  /** "Inviting 3 of 27…" while they go out. */
  inviting: string;
  /** What the last action did. The screen keeps both, so they outlive the ticks and a visit to Lists and export. */
  note: string;
  setNote: (s: string) => void;
  onExport: () => void;
  onClear: () => void;
  /** The typed subject, kept by the screen: Lists and export takes this bar's place for a while (#personnel-lists). */
  message: string;
  setMessage: (s: string) => void;
}

/** The first of each, compared by `key`: a shared address or phone is used once. */
const once = (xs: string[], key: (x: string) => string) => [...new Map(xs.map(x => [key(x), x] as const).reverse()).values()].reverse();
const players = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`;

export function PersonnelEmailBar({ people, onScreen, contacts, readyDrafts, bareDrafts, onConcert, onMarkSent, inviteNames, againNames, notInvited, onInvite, inviting, note, setNote, onExport, onClear, message, setMessage }: Props) {
  // Asked in the page: window.confirm returns Cancel unseen in embedded browsers (see 4ef872e).
  const [ask, setAsk] = useState<Ask | null>(null);
  /** The mail links already pressed, so a long list sent in parts is not started twice. */
  const [opened, setOpened] = useState<string[]>([]);
  // The bar can outlive its ticks (a note, a run of invitations): the next people ticked are not asked an old question.
  if (!people.length && ask) setAsk(null);
  const bar = useRef<HTMLDivElement>(null);
  const start = (a: Ask) => { setNote(''); setOpened([]); setAsk(a); };
  /** Close the question and put the focus back on the button that opened it. */
  const back = () => {
    const from = ask === 'email' || ask === 'text' ? `[data-ask="${ask}"]` : '[aria-haspopup="menu"]';
    setAsk(null);
    requestAnimationFrame(() => bar.current?.querySelector<HTMLElement>(from)?.focus());
  };

  const emailOf = (p: Personnel) => (contacts[p.id]?.email ?? '').trim();
  const phoneOf = (p: Personnel) => withoutExt((contacts[p.id]?.phone ?? '').trim());
  const withEmail = people.filter(p => usableEmail(emailOf(p)));
  const withPhone = people.filter(p => isPhonish(phoneOf(p)));
  const emails = once(withEmail.map(emailOf), e => e.toLowerCase());
  const numbers = once(withPhone.map(phoneOf), n => n.replace(/\D/g, ''));
  const mail = mailtoBatches(emails, message);
  const sms = smsLink(numbers, message);
  const names = (xs: Personnel[]) => xs.map(p => displayName(p.name)).join(', ');
  const noEmail = people.filter(p => !withEmail.includes(p)), noPhone = people.filter(p => !withPhone.includes(p));
  const leftOut = noEmail.length ? ` No email we can use: ${names(noEmail)}.` : '';
  const invites = inviteNames.length + againNames.length;

  async function copyEmails() {
    try { await navigator.clipboard.writeText(copyList(emails)); setNote(`${emails.length} ${emails.length === 1 ? 'email' : 'emails'} copied.${leftOut}`); }
    catch { setNote('The browser did not allow copying. Email opens your mail app with everyone in it.'); }
  }

  const question = (label: string, words: ReactNode, does: ReactNode) => (
    <div role="group" aria-label={label} className="pers-ask" onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); back(); } }}>
      {/* It takes the focus, so who is in it is read before anything can be pressed. A long list of names scrolls here. */}
      <div className="pers-ask-words" tabIndex={0} key={label} ref={el => { if (el && !el.dataset.read) { el.dataset.read = '1'; el.focus({ preventScroll: true }); } }}>{words}</div>
      {(ask === 'email' ? mail.length > 0 : ask === 'text' && sms) && (
        <LineBox className="dir-input" aria-label={ask === 'email' ? 'Subject' : 'Message'} placeholder={ask === 'email' ? 'Subject' : 'Message'} value={message}
          // Another subject would cut the parts in other places, and someone would be in none of them.
          readOnly={ask === 'email' && mail.length > 1 && opened.length > 0} onChange={e => setMessage(e.target.value)} />
      )}
      <div className="pers-bar-actions">{does}<button className="dir-tool-btn" onClick={back}>{ask === 'invite' || ask === 'sent' ? 'Cancel' : 'Close'}</button></div>
    </div>
  );

  return (
    <div className="pers-bar" id="pers-bar" tabIndex={-1} role="region" aria-label="Selected people" ref={bar}>
      {people.length > 0 && (
        <>
          <div className="pers-bar-head">
            <strong role="status">{selectedWords(people.map(p => p.id), onScreen)}</strong>
            <button className="pers-bar-clear" onClick={onClear}>Clear</button>
          </div>
          <div className="pers-bar-actions">
            <button className="dir-tool-btn" data-ask="email" aria-expanded={ask === 'email'} onClick={() => (ask === 'email' ? back() : start('email'))}><Mail size={16} /> Email</button>
            <button className="dir-tool-btn" data-ask="text" aria-expanded={ask === 'text'} onClick={() => (ask === 'text' ? back() : start('text'))}><MessageSquare size={16} /> Text</button>
            <button className="dir-tool-btn" onClick={onExport}><Share size={16} /> Export</button>
            <PersonnelMenu up icon={<Ellipsis size={16} />} label="More">
              <MenuAction icon={<Copy size={17} />} label="Copy emails" small={emails.length ? undefined : 'Nobody here has an email we can use'} onPick={() => { setAsk(null); if (emails.length) void copyEmails(); else setNote(leftOut.trim()); }} />
              {(invites > 0 || notInvited.length > 0) && !inviting && (
                <MenuAction icon={<UserPlus size={17} />} label={invites ? `Invite ${invites} to the Hub` : 'Invite to the Hub'} small={invites ? undefined : 'Nobody here to invite. See why'} onPick={() => start('invite')} />
              )}
              {readyDrafts.length + bareDrafts.length > 0 && (
                <MenuAction icon={<Send size={17} />} label={readyDrafts.length ? `Mark ${readyDrafts.length} ${readyDrafts.length === 1 ? 'contract' : 'contracts'} as sent` : 'Mark contracts as sent'} small={readyDrafts.length ? undefined : 'None can be sent yet. See why'} onPick={() => start('sent')} />
              )}
            </PersonnelMenu>
          </div>
          {ask === 'email' && question('Email', (
            <p>{mail.length ? `Email ${players(withEmail.length)} from your own mail app.${emails.length > 1 ? " They do not see each other's addresses." : ''}${mail.length > 1 ? ` That is too many for one email, so it opens as ${mail.length}.` : ''}` : 'Nobody here to email.'}{leftOut}</p>
          ), mail.map((href, i) => (
            <a key={href} className="dir-tool-btn main" href={href} onClick={() => setOpened(o => [...o, href])}>
              {mail.length > 1 ? `Open email ${i + 1} of ${mail.length}` : 'Open the email'}{opened.includes(href) ? ' (opened)' : ''}
            </a>
          )))}
          {ask === 'text' && question('Text', (
            <p>{sms ? `Text ${players(withPhone.length)} from your own messages app.${numbers.length > 1 ? " It is one group text, so they see each other's numbers." : ''}` : 'Nobody here to text.'}{noPhone.length > 0 && ` No phone number: ${names(noPhone)}.`}</p>
          ), sms && <a className="dir-tool-btn main" href={sms}>Open the text</a>)}
          {ask === 'invite' && question('Confirm invitations', (
            <>
              {/* First, because the names under it can run past the fold, and an iPhone shows no scroll bar. */}
              {invites > 0 && notInvited.length > 0 && <p><b>{invites} of the {people.length} selected.</b> {notInvited.length} left out: see the end for who and why.</p>}
              {inviteNames.length > 0 && <p>Email a Hub invitation to {players(inviteNames.length)}: {inviteNames.join(', ')}? Each gets a link to choose a password.</p>}
              {againNames.length > 0 && <p>{inviteNames.length ? 'And send another' : 'Send another invitation'} to {players(againNames.length)} invited before who {againNames.length === 1 ? 'has' : 'have'} not signed in: {againNames.join(', ')}?</p>}
              {notInvited.length > 0 && <p>{invites ? 'Not invited' : 'Nobody here to invite'}: <EmailText>{notInvited.join('; ')}</EmailText>.</p>}
            </>
          ), invites > 0 && <button className="dir-tool-btn main" onClick={() => { back(); onInvite(); }}>Send {invites} {invites === 1 ? 'invitation' : 'invitations'}</button>)}
          {ask === 'sent' && question('Confirm marking sent', (
            <>
              {readyDrafts.length > 0 && <p>Mark {readyDrafts.length} {readyDrafts.length === 1 ? 'contract' : 'contracts'} as sent: {readyDrafts.join('; ')}? {SENT_NOTE}</p>}
              {bareDrafts.length > 0 && <p>Not sent, because the contract has no agreement text: {bareDrafts.join('; ')}. Open it, press Edit and insert a template first.</p>}
              {people.length > readyDrafts.length + bareDrafts.length && <p>The other {players(people.length - readyDrafts.length - bareDrafts.length)} selected {people.length - readyDrafts.length - bareDrafts.length === 1 ? 'has' : 'have'} no {onConcert ? 'contract for this concert' : 'newest contract'} waiting to be sent.</p>}
              {!onConcert && <p>Only each player's newest contract is looked at here. For an older one, pick its concert first.</p>}
            </>
          ), readyDrafts.length > 0 && <button className="dir-tool-btn main" onClick={() => { back(); onMarkSent(); }}>Mark {readyDrafts.length} as sent</button>)}
        </>
      )}
      {(inviting || note) && (
        <div className="pers-note">
          <p role="status"><EmailText>{inviting || note}</EmailText></p>
          {!inviting && <button className="pers-bar-clear" onClick={() => { if (!people.length) onClear(); else { setNote(''); bar.current?.focus(); } }}>Close</button>}
        </div>
      )}
    </div>
  );
}
