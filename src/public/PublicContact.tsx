import { Pick } from '../shared/Pick';
import { LineBox } from '../shared/LineBox';
import { useEffect, useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { Link } from 'react-router';
import { collection, addDoc } from 'firebase/firestore';
import { db } from '../director/firebase';
import { t, useLang } from '../shared/i18n';
import { ORG } from '../org';
import { PARENT_MESSAGE_TOPICS, type ParentMessageTopic } from '../director/types';
import { OFFICE_TOPICS, OFFICE_TOPIC_LABELS } from '../shared/labels';
import { useHoneypot } from './components/Honeypot';
import './publicContact.css';
import { GrowTextarea } from '../shared/GrowTextarea';
import { EmailText } from '../shared/EmailText';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx.
declare const __ORG_PERSONNEL__: boolean;

/**
 * Parent→staff contact form (#parent-messages). Create-only public write —
 * firestore.rules enforces the exact shape (same posture as the planned-
 * absence form this is modeled on); staff read and reply from the director
 * Messages inbox. The hidden "website" field is a honeypot: humans never
 * see it, bots that fill it produce a payload the rules reject.
 *
 * In a personnel org the same form reads "Message the office" and asks an
 * adult for their own name and email (#adult-cleanup). The stored shape is
 * the one above, because the rules pin it: the sender's name goes in
 * `parentName` (the one required name key), `studentName` is optional and is
 * simply never sent, and the topics are four of the same stored values under
 * adult labels (OFFICE_TOPICS).
 */

const TOPIC_LABELS: Record<ParentMessageTopic, string> = {
  attendance: 'Attendance / absence',
  schedule: 'Schedules & rehearsals',
  lessons: 'Lessons & coaching',
  concerts: 'Concerts & tickets',
  volunteer: 'Volunteering',
  enrollment: 'Joining / auditions',
  other: 'Something else',
};

/** Per-device double-send guard; real rate limiting is server-side work
 *  deferred with the plannedAbsences stance (docs/security-recommendations.md). */
const COOLDOWN_KEY = 'pub.contact.lastSent';
const COOLDOWN_MS = 60_000;

function cooledDown(): boolean {
  try {
    const last = Number(localStorage.getItem(COOLDOWN_KEY) ?? 0);
    return Date.now() - last > COOLDOWN_MS;
  } catch { return true; }
}

/** AISO: what was typed and not sent yet, kept while another page is looked at (never on the device). */
const UNSENT = { parentName: '', email: '', message: '' };

export function PublicContact() {
  useLang();
  const [parentName, setParentName] = useState(__ORG_PERSONNEL__ ? UNSENT.parentName : '');
  const [email, setEmail] = useState(__ORG_PERSONNEL__ ? UNSENT.email : '');
  const [studentName, setStudentName] = useState('');
  const [topic, setTopic] = useState<ParentMessageTopic>('other');
  const [message, setMessage] = useState(__ORG_PERSONNEL__ ? UNSENT.message : '');
  const honeypot = useHoneypot();
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  if (__ORG_PERSONNEL__) useEffect(() => { Object.assign(UNSENT, { parentName, email, message: state === 'done' ? '' : message }); }, [parentName, email, message, state]);
  const [error, setError] = useState('');

  const valid = parentName.trim().length >= 2
    && /.+@.+\..+/.test(email.trim())
    && message.trim().length >= 10;

  async function submit() {
    if (!db || !valid || state === 'saving') return;
    if (!cooledDown()) {
      setError('Please wait a minute before sending another message.');
      setState('error');
      return;
    }
    setState('saving'); setError('');
    try {
      await addDoc(collection(db, 'parentMessages'), {
        parentName: parentName.trim().slice(0, 120),
        email: email.trim().slice(0, 254),
        ...(studentName.trim() ? { studentName: studentName.trim().slice(0, 120) } : {}),
        topic,
        message: message.trim().slice(0, 1000),
        submittedAt: Date.now(),
        status: 'new',
        // Honeypot: only present when a BOT filled the hidden field —
        // keys().hasOnly in the rules rejects the create. A browser autofill
        // of the decoy is discarded in Honeypot.tsx.
        ...honeypot.botFields(),
      });
      try { localStorage.setItem(COOLDOWN_KEY, String(Date.now())); } catch { /* private mode */ }
      setState('done');
    } catch {
      setState('error');
      setError(__ORG_PERSONNEL__ ? `Could not send right now. Check your connection and try again, or email ${ORG.contactEmail}.` : `Could not send right now — check your connection and try again, or email ${ORG.contactEmail}.`);
    }
  }

  if (state === 'done') {
    return (
      <div className="pub-contact-page">
        <div className="pub-contact-done">
          <div className="pub-contact-done-mark">✓</div>
          <h1>Message sent</h1>
          <p>
            Thanks, {parentName.trim().split(' ')[0]}{__ORG_PERSONNEL__ ? '. Your message is in the' : ' — your message is in the'}
            {' '}{ORG.orgShortName} inbox. Someone will reply to{' '}
            <strong><EmailText>{email.trim()}</EmailText></strong> if a response is needed.
          </p>
          <button
            className="pub-contact-send"
            onClick={() => {
              setState('idle'); setMessage(''); setTopic('other');
            }}
          >
            Send another message
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pub-contact-page">
      <header className="pub-contact-head">
        <h1><Mail size={22} /> {t(__ORG_PERSONNEL__ ? 'contact.officeTitle' : 'nav.contact')}</h1>
        {__ORG_PERSONNEL__ ? (
        <p>
          A question or something the {ORG.orgShortName} office should know.
          Players: you can also write to the office under Messages on{' '}
          <Link to="/director">your own page</Link>, and the answer comes back there.
        </p>
        ) : (
        <p>
          A question, a heads-up, or something we should know — this goes
          straight to the {ORG.orgShortName} staff. For a planned absence on a
          specific date, you can also use the button on your student’s
          schedule page.
        </p>
        )}
      </header>

      <div className="pub-contact-card">
        <label className="pub-absence-label" htmlFor="pc-name">Your name</label>
        <LineBox id="pc-name" className="pub-absence-input" value={parentName}
          onChange={e => setParentName(e.target.value)} maxLength={120}
          placeholder="e.g. Jordan Rivera" autoComplete="name" />

        <label className="pub-absence-label" htmlFor="pc-email">Your email</label>
        <LineBox id="pc-email" className="pub-absence-input" value={email}
          onChange={e => setEmail(e.target.value)} maxLength={254}
          placeholder="you@example.com" autoComplete="email" inputMode="email" spellCheck={false} autoCapitalize="off" />

        {!__ORG_PERSONNEL__ && (
          <label className="pub-absence-label" htmlFor="pc-student">
            Student’s name <span className="pub-contact-optional">(optional)</span>
          </label>
        )}
        {!__ORG_PERSONNEL__ && (
          <LineBox id="pc-student" className="pub-absence-input" value={studentName}
            onChange={e => setStudentName(e.target.value)} maxLength={120}
            placeholder="If your question is about a student in the program" />
        )}

        <label className="pub-absence-label" htmlFor="pc-topic">What’s this about?</label>
        <Pick id="pc-topic" className="pub-absence-input" value={topic}
          onChange={e => setTopic(e.target.value as ParentMessageTopic)}>
          {__ORG_PERSONNEL__
            ? OFFICE_TOPICS.map(k => <option key={k} value={k}>{OFFICE_TOPIC_LABELS[k]}</option>)
            : PARENT_MESSAGE_TOPICS.map(k => (
              <option key={k} value={k}>{TOPIC_LABELS[k]}</option>
            ))}
        </Pick>

        <label className="pub-absence-label" htmlFor="pc-message">Your message</label>
        <GrowTextarea id="pc-message" className="pub-absence-input pub-contact-textarea"
          value={message} onChange={e => setMessage(e.target.value)}
          maxLength={1000} rows={6}
          placeholder={__ORG_PERSONNEL__ ? 'A sentence or two is enough.' : 'At least a sentence or two, so staff can help without a round trip.'} />
        <div className="pub-contact-count">{message.trim().length}/1000</div>

        {/* Honeypot — hidden from humans (and from assistive tech). */}
        {honeypot.field}

        {error && <div className="pub-absence-error">⚠ <EmailText>{error}</EmailText></div>}

        <button className="pub-contact-send" disabled={!valid || state === 'saving'} onClick={submit}>
          <Send size={16} /> {state === 'saving' ? 'Sending…' : 'Send message'}
        </button>
        {__ORG_PERSONNEL__ && !valid ? <p className="pub-contact-privacy">To send, fill in your name, your email and a sentence or two.</p> : <p className="pub-contact-privacy">
          Your message is only visible to {ORG.orgShortName} staff.
        </p>}
      </div>
    </div>
  );
}
