import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { MESSAGE_MAX, TAX_ID_WORDS, hasTaxId, type SendResult, type ThreadMessage } from './officeCore';
import { fmtAt } from './useOffice';
import { linkify } from '../components/Linkify';
import { EmailTick, NO_MAIL_LEFT } from './EmailTick';
import './office.css';
import { GrowTextarea } from '../../shared/GrowTextarea';

/** What the box says after a press. A sent message needs no words: its bubble says "Sent". */
const ANSWER: Record<Exclude<SendResult, 'sent'> | 'taxId' | 'late', string> = {
  queued: 'Saved on this device. It will send when you are back online.',
  refused: 'The Hub did not accept this. Sign out and sign in again, then try once more.',
  failed: 'That did not send. Check your connection and try again.',
  taxId: TAX_ID_WORDS,
  late: 'Your last message did not go through, so it is back in the box. Send it again.',
};

/** One conversation (#messages): bubbles, oldest first, and a box to answer.
 *  The office's view and the player's are this one component; `mine` is
 *  whose side the screen is on. Messages are append-only, so there is no
 *  edit or delete here on purpose. `draftKey` keeps an unsent draft for this
 *  tab (sessionStorage), so a reload does not lose it. `emailLabel` and
 *  `emailHint` are the box that emails the other side (#email-opt-in): off for
 *  every message, never in the draft; no label, no box. */
export function ThreadPanel({ messages, mine, onSend, placeholder, empty, draftKey, emailLabel, emailHint, emailFull }: {
  messages: ThreadMessage[]; mine: 'staff' | 'member'; placeholder: string; empty: string; draftKey: string;
  emailLabel?: string; emailHint?: string;
  /** No emails left today: the box is off and says why. */
  emailFull?: boolean;
  onSend: (text: string, onLate: (r: 'refused' | 'failed') => void, email: boolean) => Promise<SendResult>;
}) {
  const [text, setTextRaw] = useState(() => { try { return sessionStorage.getItem(draftKey) ?? ''; } catch { return ''; } });
  const setText = (v: string) => {
    setTextRaw(v);
    try { if (v) sessionStorage.setItem(draftKey, v); else sessionStorage.removeItem(draftKey); } catch { /* private mode: no draft kept */ }
  };
  const [email, setEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<keyof typeof ANSWER | null>(null);
  // Scroll the thread box itself, never the page (scrollIntoView would drag the whole home screen down),
  // to where the NEWEST message starts: a long one is read from its top, not its last line. The box
  // stops at its end by itself, so a short newest message still lands at the bottom.
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const box = log.current;
    const newest = box?.lastElementChild;
    if (box && newest) box.scrollTop += newest.getBoundingClientRect().top - box.getBoundingClientRect().top - 4;
  }, [messages.length]);
  async function go() {
    if (!text.trim() || busy) return;
    // Messages cannot be deleted, so this one never leaves the box.
    if (hasTaxId(text)) { setAnswer('taxId'); return; }
    setBusy(true); setAnswer(null);
    const sent = text;
    // A message that waited on this device and was refused later comes back into the box.
    const onLate = () => {
      setTextRaw(cur => {
        const v = cur || sent;
        try { sessionStorage.setItem(draftKey, v); } catch { /* private mode: no draft kept */ }
        return v;
      });
      setAnswer('late');
    };
    const result = await onSend(text, onLate, !!emailLabel && !emailFull && email).catch((): SendResult => 'failed');
    setBusy(false);
    // Send greys out while it works and again once the box is empty, which
    // drops focus to the page; put it back in the box so a keyboard writer
    // carries on where they were. Not on a touch screen: focusing the box
    // there opens the phone's keyboard again after every send.
    const at = document.activeElement;
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    if (!touch && (!at || at === document.body || box.current?.parentElement?.contains(at))) box.current?.focus({ preventScroll: true });
    if (result === 'sent' || result === 'queued') { setText(''); setEmail(false); }
    setAnswer(result === 'sent' ? null : result);
  }
  const newestMine = [...messages].reverse().find(m => m.from === mine)?.id;
  return (
    <div>
      <div className="off-thread" role="log" aria-label="Messages" ref={log}>
        {messages.length === 0 && <p className="off-hint">{empty}</p>}
        {messages.map(m => (
          <div key={m.id} className={`off-bubble ${m.from === mine ? 'mine' : ''}`}>
            {m.from === 'member' && mine === 'member' && <span className="off-sr">You: </span>}
            {linkify(m.text)}
            <small>
              {m.from === 'staff' && m.byName ? `${m.byName}\u00a0· ` : ''}{fmtAt(m.at)}
              {m.pending ? '\u00a0· Not sent yet' : m.id === newestMine ? '\u00a0· Sent' : ''}
            </small>
          </div>
        ))}
      </div>
      <div className="off-compose">
        <GrowTextarea ref={box} className="dir-input" aria-label="Your message" rows={2} maxLength={MESSAGE_MAX} value={text} placeholder={placeholder}
          onChange={e => { setText(e.target.value); if (answer === 'taxId') setAnswer(null); }} />
        <button className="dir-btn dir-btn-primary off-send" disabled={!text.trim() || busy} onClick={() => { void go(); }}>
          <Send size={15} /> {busy ? 'Sending…' : 'Send'}
        </button>
      </div>
      {emailLabel && <EmailTick label={emailLabel} on={email} onChange={setEmail} disabled={emailFull}>{emailFull ? NO_MAIL_LEFT : emailHint}</EmailTick>}
      {text.length > MESSAGE_MAX - 200 && <p className="off-hint" aria-live="polite">{text.length} / {MESSAGE_MAX}</p>}
      {answer && <p role={answer === 'queued' ? 'status' : 'alert'} className={`off-hint${answer === 'queued' ? '' : ' off-warn'}`}>{ANSWER[answer]}</p>}
    </div>
  );
}
