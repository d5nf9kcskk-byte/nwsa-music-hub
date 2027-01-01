/**
 * The standalone reader's sign-in (docs/fair-copy/reader-standalone.md):
 * a personal account, with Google or with a link sent to an email address.
 * No password anywhere. Loaded by ReaderApp.tsx only, so no other build has
 * it, and it shares nothing with an orchestra's sign-in: one person's
 * account is the reader's alone.
 *
 * A sign-in link proves the address by arriving, as Google does for its
 * accounts, and the reader's rules ask for a proven address. On an iPhone a
 * link in Mail opens in Safari, not in the Home Screen app, so the link can
 * also be pasted here.
 */
import { useEffect, useState, type FormEvent } from 'react';
import {
  getRedirectResult, isSignInWithEmailLink, sendSignInLinkToEmail,
  signInWithEmailLink, signInWithPopup, signInWithRedirect, type Auth,
} from 'firebase/auth';
import { googleProvider } from '../shared/googleProvider';
import { LINK_EMAIL_KEY, looksLikeEmail, signInWords } from './readerAccount';

const codeOf = (e: unknown) => String((e as { code?: unknown } | null)?.code ?? '');
const stored = (): string => { try { return localStorage.getItem(LINK_EMAIL_KEY) ?? ''; } catch { return ''; } };
const store = (email: string | null) => {
  try { if (email) localStorage.setItem(LINK_EMAIL_KEY, email); else localStorage.removeItem(LINK_EMAIL_KEY); } catch { /* private mode */ }
};
/** Opened from the Home Screen, not in a browser tab. */
const homeScreenApp = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** The link on this page has been tried (React runs an effect twice while developing; a link works once). */
let autoTried = false;
/** The page's own address, with the link's codes taken off once they are used. */
const tidyAddress = () => { try { window.history.replaceState(null, '', window.location.pathname); } catch { /* nothing to tidy */ } };

/** `auth` null: a preview with no accounts, whose buttons only say so. */
export default function ReaderSignIn({ auth }: { auth: Auth | null }) {
  const arrived = !!auth && isSignInWithEmailLink(auth, window.location.href);
  /** A link opened on the device that asked for it: it signs in with no typing. */
  const auto = arrived && !!stored();
  const [email, setEmail] = useState(arrived ? stored() : '');
  // A link asked for on this device and not used yet: the paste box is still offered after a reload.
  const [sentTo, setSentTo] = useState(arrived ? '' : stored());
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(auto);
  const [error, setError] = useState('');
  /** A link opened here, from a browser that did not ask for it: the address is typed once more. */
  const [confirming, setConfirming] = useState(arrived && !stored());

  const fail = (e: unknown) => { const words = signInWords(codeOf(e)); if (words) setError(words); };
  const noAccounts = () => setError('This preview has no accounts. Sign-in works on the real site.');

  /**
   * Sign in with a link. A used link leaves no address on the device, and its
   * codes leave the address bar. A link opened with no typing that does not
   * match the address this device kept (someone else asked for a link here
   * before) asks for the address instead, with the link still in hand.
   */
  const complete = (link: string, address: string, typed = true) => auth
    ? signInWithEmailLink(auth, address.trim(), link)
      .then(() => { store(null); tidyAddress(); }, e => {
        if (!typed && codeOf(e) === 'auth/invalid-email') { store(null); setEmail(''); setConfirming(true); return; }
        fail(e); setConfirming(false); tidyAddress();
      })
      .finally(() => setBusy(false))
    : Promise.resolve();
  function finish(link: string, address: string) {
    if (!auth) return;
    setBusy(true);
    setError('');
    void complete(link, address);
  }

  // Once, when the page opens with a link this device asked for (once a page: a link works once).
  useEffect(() => {
    if (!auto || autoTried) return;
    autoTried = true;
    void complete(window.location.href, stored(), false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A Google sign-in that went by redirect (a Home Screen app that blocks the
  // window): success needs nothing, onAuthStateChanged has it; a failure is said.
  useEffect(() => {
    if (auth) getRedirectResult(auth).catch(fail);
  }, [auth]);

  async function google() {
    if (!auth) { noAccounts(); return; }
    setBusy(true);
    setError('');
    try {
      // A Home Screen app goes to Google's page and back: a window opened from one can be lost or never answer.
      // That works only while the sign-in helper is served from the reader's own address (Firebase Hosting, docs).
      if (homeScreenApp()) await signInWithRedirect(auth, googleProvider());
      else await signInWithPopup(auth, googleProvider());
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    if (!looksLikeEmail(email)) { setError('That email address does not look right. Check it and try again.'); return; }
    if (!auth) { noAccounts(); return; }
    setBusy(true);
    setError('');
    try {
      const address = email.trim();
      await sendSignInLinkToEmail(auth, address, { url: `${window.location.origin}${import.meta.env.BASE_URL}`, handleCodeInApp: true });
      store(address);
      setSentTo(address);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  function signInPasted(e: FormEvent) {
    e.preventDefault();
    const link = pasted.trim();
    if (!auth || !isSignInWithEmailLink(auth, link)) { setError('That is not a sign-in link. Copy the whole link from the email.'); return; }
    finish(link, sentTo || email);
  }

  if (confirming) {
    return (
      <section aria-labelledby="r-confirm">
        <h2 id="r-confirm">Finish signing in</h2>
        <form className="reader-signin" onSubmit={e => { e.preventDefault(); if (looksLikeEmail(email)) finish(window.location.href, email); else setError('That email address does not look right. Check it and try again.'); }}>
          <label htmlFor="r-confirm-email">The email address the link was sent to</label>
          <input id="r-confirm-email" className="dir-input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          <button type="submit" className="dir-tool-btn reader-signin-go" disabled={busy}>Sign in</button>
        </form>
        {error && <p role="alert" className="dir-member-error">{error}</p>}
      </section>
    );
  }

  return (
    <section aria-labelledby="r-signin">
      <h2 id="r-signin">Sign in</h2>
      <p className="reader-note">Your music, your marks and your setlists are kept in your own account, so they are on every device you sign in on. Nobody else can open them.</p>
      <button type="button" className="dir-tool-btn reader-signin-go" disabled={busy} onClick={() => { void google(); }}>Sign in with Google</button>
      {sentTo ? (
        <div className="reader-signin" role="status">
          <p className="reader-note">A sign-in link is on its way to <strong>{sentTo}</strong>. Open it on this device. It works once.</p>
          <form className="reader-signin" onSubmit={signInPasted}>
            <label htmlFor="r-paste">Did the link open in a different browser? Copy it from there and paste it here.</label>
            <input id="r-paste" className="dir-input" type="url" inputMode="url" autoComplete="off" value={pasted} onChange={e => setPasted(e.target.value)} />
            <button type="submit" className="dir-tool-btn" disabled={busy || !pasted.trim()}>Sign in with this link</button>
          </form>
          <button type="button" className="dir-tool-btn" disabled={busy} onClick={() => { store(null); setSentTo(''); setPasted(''); setError(''); }}>Use another email address</button>
        </div>
      ) : (
        <form className="reader-signin" onSubmit={e => { void sendLink(e); }}>
          <label htmlFor="r-email">Or sign in with your email address. A link comes by email: no password.</label>
          <input id="r-email" className="dir-input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          <button type="submit" className="dir-tool-btn" disabled={busy}>Email me a link</button>
        </form>
      )}
      {error && <p role="alert" className="dir-member-error">{error}</p>}
    </section>
  );
}
