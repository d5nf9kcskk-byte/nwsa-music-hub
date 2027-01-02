/**
 * The standalone reader's one screen (docs/fair-copy/reader-standalone.md;
 * the plan is docs/fair-copy/standalone-app-plan.md, Phase 1).
 *
 * It is the reader alone, for one person with no orchestra: their own music
 * first, opened in the same reader an orchestra's players use (PartReader),
 * with the same library, setlists and scan (member/Library.tsx). Nothing here
 * is a copy of that code. This file is only the shell around it.
 *
 * Loaded only through main.tsx's `__ORG_STANDALONE__` ternary, so the
 * school's and an orchestra's bundles never hold it.
 *
 * Whose music: a personal account's own id owns the library and the marks
 * (ReaderSignIn.tsx signs in; the reader's rules let an account reach only
 * its own). The fixture preview has a sample person and no accounts
 * (`npm run dev` with VITE_ORG=reader VITE_FIXTURES=1, the "reader-fixtures"
 * entry in .claude/launch.json); add `?signedout` to see the sign-in screen.
 */
import '../director/director.css';
import '../director/uiUpdates.css';
import '../director/dirShell.css';
import '../director/hub2Staff.css';
import '../director/member/memberScale.css';
import '../director/member/member.css';
import './reader.css';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Library as LibraryIcon, LogOut } from 'lucide-react';
import { clearIndexedDbPersistence, terminate } from 'firebase/firestore';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { ORG } from '../org';
import { db, isFirebaseConfigured } from '../director/firebase';
import { auth } from '../director/firebaseAuth';
import { forgetStaffDevice, markClearPending, signOutSteps } from '../director/firestoreCache';
import { PARTS_DB, clearParts } from '../director/member/partStore';
import { FIXTURES_ON } from '../director/hooks/fixtures';
import { useSystemDark } from '../public/theme';
import { SkipToMain } from '../shared/SkipToMain';
import { DEVICE_OWNER_KEY, LINK_EMAIL_KEY, NOT_PROVEN, PARTS_CLEAR_KEY, deviceStep, keepCopy, mayHaveLibrary, signOutWords } from './readerAccount';
import { ask, tell } from '../shared/overlayBack';

/** The library's code loads once somebody is there to show it to. */
const Library = lazy(() => import('../director/member/Library'));
const ReaderSignIn = lazy(() => import('./ReaderSignIn'));
const AccountPanel = lazy(() => import('./AccountPanel'));
const PrivacyPage = lazy(() => import('./PrivacyPage'));
/** The privacy page's address, open signed in or not. */
const ON_PRIVACY = /\/privacy\/?$/.test(window.location.pathname);

/** The preview's person. A fixture build has no accounts. */
const FIXTURE_PERSON = { uid: 'fixture-reader', email: 'you@fair-copy.example' };
const PREVIEW = !isFirebaseConfigured && FIXTURES_ON;

const local = () => { try { return localStorage; } catch { return null; } };
const read = (key: string): string | null => { try { return local()?.getItem(key) ?? null; } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value) local()?.setItem(key, value); else local()?.removeItem(key); } catch { /* private mode */ }
};

/** Are the kept PDFs really gone? clearParts() also resolves when the browser refused or took too long. */
async function partsGone(): Promise<boolean> {
  try {
    const all = await indexedDB.databases?.();
    return !all || !all.some(d => d.name === PARTS_DB);
  } catch {
    return true;
  }
}

/** Sign out is under way: it reloads the page itself, once it has finished. */
let leaving = false;

/**
 * What this device keeps follows the account on it. The device keeps its
 * person's lists and marks (the staff device mark, firestoreCache.ts) and
 * the PDFs they opened (partStore.ts). When the account goes or changes:
 * the saved lists are marked for deletion at the next opening (which runs
 * on a device that is no longer marked), the PDFs are deleted now and again
 * at every sign-in event until the browser confirms it, and the page opens
 * again, so no tab goes on running on the last person's copy. Events are
 * handled one at a time, in order.
 */
async function settle(u: User | null): Promise<boolean> {
  const now = mayHaveLibrary(u) ? u!.uid : null;
  const step = deviceStep(read(DEVICE_OWNER_KEY), now);
  if (step.clear) {
    forgetStaffDevice();
    markClearPending();
    write(PARTS_CLEAR_KEY, '1');
  }
  if (read(PARTS_CLEAR_KEY)) {
    await clearParts();
    if (await partsGone()) write(PARTS_CLEAR_KEY, null);
  }
  // A link asked for by whoever was here before is no use to whoever is here now.
  if (now || step.clear) write(LINK_EMAIL_KEY, null);
  write(DEVICE_OWNER_KEY, now);
  // Never a loop: the page opens again only once the device says the new owner.
  if (step.clear && !leaving && read(DEVICE_OWNER_KEY) === now) { window.location.reload(); return false; }
  if (step.keep) keepCopy(local());
  return true;
}

/** The account on this device. `undefined` while Firebase has not said yet. */
function useAccount(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(auth ? undefined : null);
  useEffect(() => {
    if (!auth) return;
    let queue = Promise.resolve();
    return onAuthStateChanged(auth, u => {
      queue = queue.then(() => settle(u)).then(show => { if (show) setUser(u); }, () => setUser(u));
    });
  }, []);
  return user;
}

/** Sign out and clear the device. `asks`: false once the account itself is gone (Delete my account). */
async function leave(asks = true) {
  if (asks && !(await ask('Sign out? The music kept on this device is removed. It stays in your account.', 'Sign out'))) return;
  leaving = true;
  let problem: string | null = null;
  try {
    const fs = db, a = auth;
    if (!a) return;
    const problems = await signOutSteps({
      signOut: () => signOut(a),
      fs: fs ? { markPending: markClearPending, terminate: () => terminate(fs), clear: () => clearIndexedDbPersistence(fs) } : undefined,
    });
    problem = signOutWords(problems);
  } finally {
    if (problem) await tell(problem);
    window.location.reload();
  }
}

export default function ReaderApp() {
  const dark = useSystemDark();
  const account = useAccount();
  const signedOutPreview = PREVIEW && new URLSearchParams(window.location.search).has('signedout');
  const me = PREVIEW
    ? (signedOutPreview ? null : FIXTURE_PERSON)
    : mayHaveLibrary(account ?? null) ? { uid: account!.uid, email: account!.email ?? '' } : null;
  const asking = isFirebaseConfigured ? account === undefined : false;
  return (
    // The player page's own shell and classes, so every part of the look
    // reaches this screen with no rule of its own (see member.css).
    <div className="dir-app dir-member reader-home" data-dir-theme={dark ? 'dark' : undefined} style={{ display: 'flex' }}>
      <SkipToMain />
      <header className="dir-header">
        <div className="dir-header-brand">
          <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt="" className="dir-header-mark" />
          <div>
            <h1 className="dir-header-title">{ORG.appName}</h1>
            <div className="dir-header-sub">{me?.email || 'Your own music'}</div>
          </div>
        </div>
        {account && !PREVIEW && (
          <button type="button" className="dir-header-icon-btn dir-member-signout" onClick={() => { void leave(); }} aria-label="Sign out">
            <LogOut size={18} aria-hidden /> <span>Sign out</span>
          </button>
        )}
      </header>
      <div className="dir-content">
        <div className="dir-member-layout">
          <main id="main" tabIndex={-1} className="dir-member-main">
            {ON_PRIVACY ? (
              <Suspense fallback={null}><PrivacyPage /></Suspense>
            ) : me ? (
              <>
                <section aria-labelledby="r-library">
                  <h2 id="r-library"><LibraryIcon size={16} aria-hidden /> My music</h2>
                  <Suspense fallback={null}><Library key={me.uid} owner={me.uid} uid={me.uid} /></Suspense>
                </section>
                <Suspense fallback={null}><AccountPanel owner={me.uid} email={me.email} preview={PREVIEW} onGone={() => { void leave(false); }} /></Suspense>
              </>
            ) : asking ? (
              <p role="status" className="reader-note">Opening…</p>
            ) : account ? (
              <section aria-labelledby="r-unproven">
                <h2 id="r-unproven">Not confirmed</h2>
                <p className="reader-note">{NOT_PROVEN}</p>
              </section>
            ) : isFirebaseConfigured || signedOutPreview ? (
              <Suspense fallback={null}><ReaderSignIn auth={auth} /></Suspense>
            ) : (
              <section aria-labelledby="r-soon">
                <h2 id="r-soon">Not open yet</h2>
                <p className="reader-note">{ORG.appName} is not open for sign-in yet.</p>
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
