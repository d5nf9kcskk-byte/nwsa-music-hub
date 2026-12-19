import { useSyncExternalStore } from 'react';
import { Smartphone, X } from 'lucide-react';
import { ORG } from '../../org';
import { detectPlatform } from '../../public/platform';
import { getInstallPrompt, subscribeInstallPrompt, consumeInstallPrompt } from '../../pwa';
import { coachApplies, setCoachDismissed } from './playerPage';

/**
 * The phone steps for players (#member-sign-in, #phone-setup). On a phone in
 * a browser tab only. A player wrote on 2026-12-18 that she could not follow
 * "tap the square": newer Safari has no Share square in its bottom bar. So
 * the simplest choice comes first and needs no install at all: a bookmark,
 * or the link in the Hub's own emails (an office message sends one,
 * memberMessages.ts). The Home Screen is the optional second part, and says
 * truthfully what it adds: on an iPhone, alerts that buzz need it (iOS 16.4
 * or later); everywhere it keeps the sign-in (Safari forgets a tab's after
 * seven days unvisited) and the parts saved on the phone.
 *
 * Every button is named by what it looks like and where it is, one action a
 * step. iPhone menus as Apple's help shows them in Dec 2026: three lines at
 * the left end of the address box (iOS 27), three dots at its right end
 * (iOS 26), or the Share square in the bottom bar (older). On iOS 27 that
 * menu has "Add Bookmark to…" itself (seen on the simulator, Dec 19), so
 * Share is only the fallback. Each step can carry the org's picture of it
 * (StepPicture, ORG.phonePictures), red circles on what to tap. Android: Chrome's
 * More (three dots, right of the address bar), "Install and create
 * shortcut", then "Install". Hiding the steps is remembered on the device;
 * the page's footer brings them back.
 */
/**
 * The org's picture of one step (ORG.phonePictures, #phone-setup): what the
 * player's screen shows, with the place to tap circled. Nothing when the org
 * has none for that step. Lazy, and kept out of the precache (vite.config.ts).
 */
function StepPicture({ id, alt }: { id: string; alt: string }) {
  const file = ORG.phonePictures?.[id];
  if (!file) return null;
  return (
    <img src={`${import.meta.env.BASE_URL}${file}`} alt={alt} loading="lazy" decoding="async"
      style={{ display: 'block', width: 260, maxWidth: '100%', height: 'auto', margin: '6px 0 12px', border: '1px solid var(--dir-border)', borderRadius: 8 }} />
  );
}

export function InstallCoach({ onHide }: { onHide: () => void }) {
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt);
  const platform = detectPlatform();
  if (!coachApplies()) return null;

  function dismiss() {
    setCoachDismissed(true);
    onHide();
  }

  const para = { fontSize: 'var(--m-15)', lineHeight: 1.45, margin: '0 0 8px' } as const;
  const list = { fontSize: 'var(--m-15)', lineHeight: 1.6, margin: '0 0 8px', paddingLeft: 20 } as const;
  const head = { fontSize: 'var(--m-15)', fontWeight: 700, margin: '14px 0 4px' } as const;
  const ios = platform === 'ios';

  return (
    <section aria-labelledby="m-install" style={{ background: 'var(--dir-surface)', border: '1px solid var(--dir-border)', borderRadius: 'var(--dir-radius)', padding: 16, marginBottom: 12, position: 'relative' }}>
      <button type="button" onClick={dismiss} aria-label="Hide these steps" style={{ position: 'absolute', top: 4, right: 4, minWidth: 44, minHeight: 44, background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }}>
        <X size={16} />
      </button>
      <h2 id="m-install" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--m-15)', fontWeight: 600, margin: '0 40px 6px 0' }}>
        <Smartphone size={16} /> Using the Hub on your phone
      </h2>
      <p style={para}>
        You do not need to install anything. The Hub works right here in your phone&rsquo;s web browser, the way you are using it now.
      </p>

      <h3 style={head}>To find this page again</h3>
      <p style={para}>
        When the office writes to you, you also get an email with a link to the Hub. Tap that link and sign in. Or save a bookmark now:
      </p>
      {ios ? (
        <ol style={list}>
          {/* The step that differs most between iPhones: the button that opens the menu. */}
          <li>
            Look at the box that shows the web address (on most iPhones it is at the bottom of the screen). Tap the small button with <strong>three lines</strong> at its left end. Some iPhones show <strong>three dots (•••)</strong> at its right end instead. On an older iPhone, tap the <strong>square with an arrow pointing up</strong> in the bar at the bottom, then scroll down to <strong>Add Bookmark</strong>.
            <StepPicture id="ios-bookmark-menu" alt="The button with three lines, circled, at the left end of the web address box." />
          </li>
          <li>
            Tap <strong>Add Bookmark to…</strong> (or <strong>Add Bookmark</strong>). Not in the list? Tap <strong>Share</strong>, then scroll down to it.
            <StepPicture id="ios-bookmark-add" alt="The menu that opens, with Add Bookmark to… circled." />
          </li>
          <li>
            Tap <strong>Save</strong>.
            <StepPicture id="ios-bookmark-save" alt="The Add Bookmark screen, with Save circled at the top right." />
          </li>
        </ol>
      ) : (
        <ol style={list}>
          <li>Tap the <strong>three dots (⋮)</strong> at the top right of the screen, beside the web address.</li>
          <li>Tap the <strong>star (☆)</strong> at the top of the list that opens.</li>
        </ol>
      )}
      <p style={para}>
        {ios
          ? <>Next time, open <strong>Safari</strong> and tap the web address box: the Hub is in the list under <strong>Favorites</strong>. You can also type <strong>{ORG.publicUrlDisplay}</strong> there.</>
          : <>Next time, open <strong>Chrome</strong>, tap the <strong>three dots (⋮)</strong>, then <strong>Bookmarks</strong>, then the Hub. You can also type <strong>{ORG.publicUrlDisplay}</strong> in the address box.</>}
        {ios && ' If you have not opened it for a week or so, Safari may ask you to sign in again.'}
      </p>
      {ios && <StepPicture id="ios-bookmark-find" alt="Favorites, with the Hub's icon circled." />}

      <h3 style={head}>Optional: an icon on your Home Screen</h3>
      <p style={para}>
        {ios
          ? 'This puts a Hub icon beside your other apps. It keeps you signed in and keeps the parts you save on this phone. It is also the only way an iPhone can buzz you when a call changes on the day (iOS 16.4 or later). Without it, the Hub still shows every change and message whenever you open it.'
          : 'This puts a Hub icon beside your other apps, and opens the Hub full screen. It is not needed for alerts: on Android they work in Chrome too.'}
      </p>
      {ios ? (
        <ol style={list}>
          <li>Tap the small button beside the web address again, as in step 1 above, then <strong>Share</strong>.</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong>. Not in the list? At the very bottom, tap <strong>View More</strong> or <strong>Edit Actions</strong> to find it.</li>
          <li>Leave <strong>Open as Web App</strong> switched on, if you see it. Tap <strong>Add</strong>.</li>
          <li>Go to your Home Screen, tap the new Hub icon, and sign in once more.</li>
        </ol>
      ) : prompt ? (
        <button className="dir-tool-btn" onClick={() => { void prompt.prompt(); void prompt.userChoice.finally(consumeInstallPrompt); }}>
          Put the Hub on my Home Screen
        </button>
      ) : (
        <ol style={list}>
          <li>Tap the <strong>three dots (⋮)</strong> at the top right of the screen.</li>
          <li>Tap <strong>Install and create shortcut</strong> (on some phones it says <strong>Add to Home screen</strong> or <strong>Install app</strong>).</li>
          <li>Tap <strong>Install</strong>.</li>
        </ol>
      )}
      {/* The rest of the one-time set-up (reader plan, Phase 6): said here, when the device is being set up, and
          again on the concert-day card. A web app cannot read or set any of the three. */}
      <p style={{ ...para, margin: '10px 0 0' }}>
        Before your first concert on this device, once: learn where <strong>Do Not Disturb</strong> is, set <strong>Auto-Lock</strong> to Never for the concert, and have the battery above half. The Hub cannot check these for you. It reminds you on the day.
      </p>
    </section>
  );
}
