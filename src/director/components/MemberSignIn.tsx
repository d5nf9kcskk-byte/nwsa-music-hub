import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebaseAuth';
import { ORG } from '../../org';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, PRIVACY_PATH, inAppBrowser, normaliseEmail, readSetupLink } from '../../shared/passwordSetupLink';
import { completePasswordSetup, requestPasswordLink } from '../passwordSetupClient';
// The player's type scale: Larger Text reaches this screen too.
import '../member/memberScale.css';
import { TextSizeChoice } from '../member/TextSize';
import { A_PERSON, PASSWORD_SAVED, PASSWORD_SET_RELOADED } from '../member/helpWords';
import { EmailText } from '../../shared/EmailText';

/**
 * The signed-out screen of a PERSONNEL org (#member-sign-in): players sign in
 * with their email and a password of their own; staff keep Google.
 *
 * Three screens, one component:
 *   sign in   email + password, the ordinary form a phone's password manager
 *             saves and fills;
 *   choose    opened from the emailed link (#setup=…): the player picks a
 *             password; the SERVER sets it (passwordSetup function). Choosing
 *             signs nobody in: it hands over to the sign-in form, so the
 *             password manager sees one ordinary sign-in;
 *   reset     "Set up or reset my password": emails a one-hour link. Same
 *             answer whether or not the address is listed.
 *
 * The app never creates an account and never sets a password itself.
 * Loaded only in a personnel build (AuthGate imports it lazily behind
 * __ORG_PERSONNEL__), so the school's bundle does not carry it.
 *
 * It is also the front page (#members-gate): signed out, every public address
 * comes here, so it says who the orchestra is and how to reach the office.
 */
const JUST_SET_KEY = 'hub.passwordJustSet';
function justSetEmail(): string {
  try { return sessionStorage.getItem(JUST_SET_KEY) ?? ''; } catch { return ''; }
}

export default function MemberSignIn({ onGoogle, googleError }: { onGoogle: () => void; googleError: string }) {
  const link = readSetupLink(window.location.hash);
  const [mode, setMode] = useState<'signin' | 'choose' | 'reset'>(link ? 'choose' : 'signin');
  const [typedEmail, setTypedEmail] = useState(justSetEmail);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  // "Show password": the password boxes show what is typed, and choosing a
  // password then needs it typed once. On by default when choosing one
  // (#tech-averse): one box, the typing in view, and no phone offering a
  // made-up password nobody will remember. Off again for signing in, so a
  // password manager offers to save it.
  const [show, setShow] = useState(!!link);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(justSetEmail() ? PASSWORD_SET_RELOADED : '');
  const [error, setError] = useState('');
  // A link tapped while the Hub is already open in this tab changes only the
  // hash: switch to "choose" then too.
  const [, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
      if (readSetupLink(window.location.hash)) { setError(''); setNote(''); setMode('choose'); }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  /** Take the link's code out of the address, so a reload does not reopen a spent link. */
  function forgetLink() {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  /** Leave the choose form for another one, carrying the link's address over. */
  function leaveChoose(to: 'signin' | 'reset') {
    setError('');
    setNote('');
    if (link?.email && !typedEmail) setTypedEmail(link.email);
    setMode(to);
  }

  async function choosePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    // Every check the server makes, made here first: the server uses the link
    // up before it looks at the password, so a refused password costs the link.
    if (password.length < MIN_PASSWORD_LENGTH) { setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`); return; }
    if (password.length > MAX_PASSWORD_LENGTH) { setError(`Use at most ${MAX_PASSWORD_LENGTH} characters.`); return; }
    if (!show && password !== again) { setError('The two passwords are not the same.'); return; }
    if (link && normaliseEmail(password) === link.email) { setError('Your email address cannot be your password.'); return; }
    setBusy(true);
    const answer = await completePasswordSetup(link?.token ?? '', password);
    setBusy(false);
    if (!answer.ok) {
      setError(answer.message ?? 'That link did not work. Ask for a new one.');
      // 400 only: the link is used or expired, so offer a new one by email.
      // A 429 or 503 leaves the link working, and it must stay in the address.
      if (answer.status === 400) { forgetLink(); setTypedEmail(link?.email ?? ''); setMode('reset'); }
      return;
    }
    try { sessionStorage.setItem(JUST_SET_KEY, answer.email ?? ''); } catch { /* private mode */ }
    forgetLink();
    setTypedEmail(answer.email ?? '');
    // The new password stays in its box: step 2 is one tap (#tech-averse).
    setAgain('');
    setShow(false);
    setNote(PASSWORD_SAVED);
    setMode('signin');
  }

  async function signInWithPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!auth) return;
    setError('');
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, normaliseEmail(typedEmail), password);
      try { sessionStorage.removeItem(JUST_SET_KEY); } catch { /* private mode */ }
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      setError(code === 'auth/too-many-requests'
        ? 'Too many tries. Wait a few minutes, or set a new password below.'
        : code === 'auth/network-request-failed'
          ? 'That did not reach the Hub. Check your internet and try again.'
          : 'That email and password do not match. Try again, or set a new password below.');
    }
    setBusy(false);
  }

  async function askForLink(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const answer = await requestPasswordLink(normaliseEmail(typedEmail));
    setBusy(false);
    if (!answer.ok) { setError(answer.message ?? 'That did not reach the Hub.'); return; }
    setNote(`If ${normaliseEmail(typedEmail)} is on the roster, a link is on its way. It works once, for one hour. Look in junk mail too. Nothing after a few minutes? The office may have a different address for you. Write to ${ORG.contactEmail}.`);
    setMode('signin');
  }

  const form: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, width: '100%', maxWidth: 340, textAlign: 'left' };
  const text: React.CSSProperties = { fontSize: 'var(--m-15)', maxWidth: 340, textAlign: 'center' };
  // .dir-btn is flex: 1 for button rows; in this column it must keep its own height.
  const btn: React.CSSProperties = { flex: 'none', paddingInline: 12 };
  // 16px or larger, or an iPhone zooms the page when a box is tapped.
  const box: React.CSSProperties = { fontSize: 'max(16px, var(--m-16))' };
  const alertText: React.CSSProperties = { ...text, color: '#b91c1c', margin: 0 };
  // A 44px row, so the box is easy to hit with a thumb.
  const showRow = (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 'var(--m-15)', cursor: 'pointer' }}>
      <input type="checkbox" className="tick" checked={show} onChange={e => setShow(e.target.checked)} style={{ width: 20, height: 20, margin: 0 }} />
      Show password
    </label>
  );
  // Above the button it is about, where a phone keyboard does not cover it.
  const errorLine = error && <p role="alert" style={alertText}>{error}</p>;
  const openIn = inAppBrowser(navigator.userAgent, window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const openInLine = openIn && (mode === 'signin' || mode === 'choose') && (
    <p role="note" style={{ ...text, color: 'var(--dir-text)', fontWeight: 600 }}>Open this page in {openIn} first to stay signed in.</p>
  );

  return (
    <div className="dir-auth dir-member-auth">
      <img src={`${import.meta.env.BASE_URL}${ORG.logoFile}`} className="dir-auth-logo" alt={ORG.orgShortName} />
      <h1>{ORG.appName}</h1>
      {/* Bigger words before anything else is read (#tech-averse); the page after sign-in keeps the choice. */}
      <TextSizeChoice />
      {mode === 'signin' && (
        <div style={{ display: 'grid', gap: 8, maxWidth: 340 }}>
          <p style={{ ...text, fontSize: 'var(--m-16)', color: 'var(--dir-text)' }}>The {ORG.orgFullName}.</p>
          <p style={text}>This is the private hub for {ORG.orgShortName} players and the office: calls, music and messages. Please sign in.</p>
        </div>
      )}

      {openInLine}
      {note && <p role="status" style={{ ...text, color: 'var(--dir-text)', fontWeight: 600 }}><EmailText>{note}</EmailText></p>}

      {mode === 'choose' && link ? (
        <form style={form} onSubmit={choosePassword}>
          <p style={{ ...text, fontWeight: 700, color: 'var(--dir-text)' }}>Step 1 of 2: choose a password</p>
          <p style={text}>Use at least {MIN_PASSWORD_LENGTH} characters. A short phrase you will remember works well, spaces and all.</p>
          {/* For the password manager only: it pairs the new password with this address. */}
          <input type="email" name="username" autoComplete="username" readOnly hidden value={link.email} />
          <label className="dir-field"><span className="dir-label">New password</span>
            <input className="dir-input" style={box} type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required />
          </label>
          {!show && (
            <label className="dir-field"><span className="dir-label">Type it again</span>
              <input className="dir-input" style={box} type="password" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} required />
            </label>
          )}
          {showRow}
          {errorLine}
          <button style={btn} className="dir-btn dir-btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save my password'}</button>
          <button style={btn} className="dir-btn dir-btn-ghost" type="button" onClick={() => leaveChoose('signin')}>I already have a password: sign in</button>
          <button style={btn} className="dir-btn dir-btn-ghost" type="button" onClick={() => leaveChoose('reset')}>Email me a new link</button>
        </form>
      ) : mode === 'reset' ? (
        <form style={form} onSubmit={askForLink}>
          <p style={text}>Type the email the office has for you. We will email you a link to choose a password.</p>
          <label className="dir-field"><span className="dir-label">Email</span>
            <input className="dir-input" style={box} type="email" autoComplete="username" autoFocus value={typedEmail} onChange={e => setTypedEmail(e.target.value)} required />
          </label>
          {errorLine}
          <button style={btn} className="dir-btn dir-btn-primary" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Email me the link'}</button>
          <button style={btn} className="dir-btn dir-btn-ghost" type="button" onClick={() => { setError(''); setMode('signin'); }}>Back to sign in</button>
        </form>
      ) : (
        <form style={form} onSubmit={signInWithPassword}>
          <p style={text}>Players: your calls, your parts, your contract and your pay.</p>
          <label className="dir-field"><span className="dir-label">Email</span>
            <input className="dir-input" style={box} type="email" name="username" autoComplete="username" value={typedEmail} onChange={e => setTypedEmail(e.target.value)} required />
          </label>
          <label className="dir-field"><span className="dir-label">Password</span>
            <input className="dir-input" style={box} type={show ? 'text' : 'password'} name="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
          </label>
          {showRow}
          {errorLine}
          <button style={btn} className="dir-btn dir-btn-primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <button style={btn} className="dir-btn dir-btn-ghost" type="button" onClick={() => { setError(''); setNote(''); setMode('reset'); }}>Set up or reset my password</button>
        </form>
      )}

      {mode === 'signin' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, borderTop: '1px solid var(--dir-border)', paddingTop: 16, width: '100%', maxWidth: 340 }}>
          <p style={{ ...text, fontSize: 'var(--m-13)' }}>Office only. Players: use your email and password above.</p>
          <button className="dir-google-btn" type="button" onClick={onGoogle}>Sign in with Google</button>
          {googleError && <p role="alert" style={alertText}>{googleError}</p>}
        </div>
      )}
      <p style={text}>
        Stuck, or have a question? Email the office at <a href={`mailto:${ORG.contactEmail}`} style={{ color: 'var(--dir-text)', overflowWrap: 'anywhere' }}><EmailText>{ORG.contactEmail}</EmailText></a>. {A_PERSON}
      </p>
      <p style={{ ...text, fontSize: 'var(--m-13)' }}>
        <Link to={`/${PRIVACY_PATH}`} style={{ color: 'var(--dir-text)' }}>What the Hub keeps about you</Link>
      </p>
    </div>
  );
}
