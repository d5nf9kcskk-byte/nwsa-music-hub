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
 * (StepPicture, ORG.phonePictures), red circles on what to tap. For the Home
 * Screen, iOS 27's Share panel hides the item behind "View More"; an iPad has
 * its own list, Share being in Safari's top bar. Android: Chrome's More (three
 * dots, right of the address bar), "Install and create shortcut" (Chrome 124
 * says "Add to Home screen", then "Install" or "Create shortcut"), then
 * "Install". Hiding the steps is remembered on the device;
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

  // overflowWrap: the Hub's address is one long word; at 320px and Largest text it pushed the page sideways.
  const para = { fontSize: 'var(--m-15)', lineHeight: 1.45, margin: '0 0 8px', overflowWrap: 'anywhere' } as const;
  const list = { fontSize: 'var(--m-15)', lineHeight: 1.6, margin: '0 0 8px', paddingLeft: 20 } as const;
  const head = { fontSize: 'var(--m-15)', fontWeight: 700, margin: '14px 0 4px' } as const;
  const ios = platform === 'ios';
  // An iPad has Share in Safari's top bar. Told by screen size, not the user agent: an iPhone asking for the
  // desktop site reports a Mac, as an iPad does. Every iPhone's short side is under 500 points.
  const ipad = ios && Math.min(screen.width, screen.height) >= 600;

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
      {ipad ? (
        <ol style={list}>
          {/* iPad Safari's web address box is at the top, and its menu opens down (iPadOS 27 simulator, Dec 19). */}
          <li>
            Tap the small button with <strong>three lines</strong> at the left end of the web address box, at the top of the screen. Not there? Tap the <strong>Share</strong> button (a <strong>square with an arrow pointing up</strong>) at the top right instead.
            <StepPicture id="ipad-bookmark-menu" alt="The button with three lines, circled, at the left end of the web address box." />
          </li>
          <li>
            Tap <strong>Add Bookmark to…</strong> (or <strong>Add Bookmark</strong>).
            <StepPicture id="ipad-bookmark-add" alt="The menu that opens, with Add Bookmark to… circled." />
          </li>
          <li>
            Tap <strong>Save</strong>.
            <StepPicture id="ipad-bookmark-save" alt="The Add Bookmark panel, with Save circled at the top right." />
          </li>
        </ol>
      ) : ios ? (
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
      {ios && <StepPicture id={ipad ? 'ipad-bookmark-find' : 'ios-bookmark-find'} alt="Favorites, with the Hub's icon circled." />}

      <h3 style={head}>Optional: an icon on your Home Screen</h3>
      <p style={para}>
        {ios
          ? 'This puts a Hub icon beside your other apps. It keeps you signed in and keeps the parts you save on this phone. It is also the only way an iPhone can buzz you when a call changes on the day (iOS 16.4 or later). Without it, the Hub still shows every change and message whenever you open it.'
          : 'This puts a Hub icon beside your other apps, and opens the Hub full screen. It is not needed for alerts: on Android they work in Chrome too.'}
      </p>
      {ipad ? (
        <ol style={list}>
          {/* iPad Safari keeps Share in its top bar, so no menu first (iPadOS 27 simulator, Dec 19). */}
          <li>
            Tap the <strong>Share</strong> button (a <strong>square with an arrow pointing up</strong>) at the top right of the screen.
            <StepPicture id="ipad-home-share" alt="The Share button, circled, at the top right of the screen." />
          </li>
          <li>
            If you see <strong>View More</strong> (a round button with a down arrow), tap it.
            <StepPicture id="ipad-home-more" alt="The share panel, with View More circled." />
          </li>
          <li>
            Tap <strong>Add to Home Screen</strong>. Not in the list? Scroll down, and at the very bottom tap <strong>Edit Actions</strong> to find it.
            <StepPicture id="ipad-home-add" alt="The longer list, with Add to Home Screen circled." />
          </li>
          <li>
            Leave <strong>Open as Web App</strong> switched on, if you see it. Tap <strong>Add</strong> at the top right.
            <StepPicture id="ipad-home-confirm" alt="The Add to Home Screen panel, with Add circled and the Open as Web App switch boxed." />
          </li>
          <li>
            Go to your Home Screen, tap the new Hub icon, and sign in once more.
            <StepPicture id="ipad-home-icon" alt="The Home Screen, with the new Hub icon circled." />
          </li>
        </ol>
      ) : ios ? (
        <ol style={list}>
          <li>
            Tap the same button as in step 1 above: <strong>three lines</strong> at the left end of the web address box (or the three dots, or the square with an arrow, on other iPhones).
            <StepPicture id="ios-home-menu" alt="The button with three lines, circled, at the left end of the web address box." />
          </li>
          <li>
            Tap <strong>Share</strong>. If you tapped the square with an arrow, you are there already.
            <StepPicture id="ios-home-share" alt="The menu that opens, with Share circled." />
          </li>
          <li>
            If you see <strong>View More</strong> (a round button with a down arrow) at the bottom right, tap it.
            <StepPicture id="ios-home-more" alt="The share panel, with View More circled." />
          </li>
          <li>
            Tap <strong>Add to Home Screen</strong>. Not in the list? Scroll down, and at the very bottom tap <strong>Edit Actions</strong> to find it.
            <StepPicture id="ios-home-add" alt="The longer list, with Add to Home Screen circled." />
          </li>
          <li>
            Leave <strong>Open as Web App</strong> switched on, if you see it. Tap <strong>Add</strong> at the top right.
            <StepPicture id="ios-home-confirm" alt="The Add to Home Screen panel, with Add circled and the Open as Web App switch boxed." />
          </li>
          <li>
            Go to your Home Screen, tap the new Hub icon, and sign in once more.
            <StepPicture id="ios-home-icon" alt="The Home Screen, with the new Hub icon circled." />
          </li>
        </ol>
      ) : prompt ? (
        <>
          <button className="dir-tool-btn" onClick={() => { void prompt.prompt(); void prompt.userChoice.finally(consumeInstallPrompt); }}>
            Put the Hub on my Home Screen
          </button>
          <p style={{ ...para, margin: '8px 0 0' }}>Then tap <strong>Install</strong>.</p>
          <StepPicture id="android-home-confirm" alt="The Install app box, with Install circled." />
        </>
      ) : (
        <ol style={list}>
          {/* Words as Chrome 124 shows them (Android emulator, Dec 19); newer Chrome names the menu item
              "Install and create shortcut", as Google's help says. */}
          <li>
            Tap the <strong>three dots (⋮)</strong> at the top right of the screen.
            <StepPicture id="android-home-menu" alt="The three dots, circled, at the top right of the screen." />
          </li>
          <li>
            Tap <strong>Add to Home screen</strong>. On some phones it says <strong>Install and create shortcut</strong> or <strong>Install app</strong>.
            <StepPicture id="android-home-add" alt="Chrome's menu, with Add to Home screen circled." />
          </li>
          <li>
            If you are asked to choose, tap <strong>Install</strong> (not Create shortcut).
            <StepPicture id="android-home-install" alt="The choice between Install and Create shortcut, with Install circled." />
          </li>
          <li>
            Tap <strong>Install</strong>.
            <StepPicture id="android-home-confirm" alt="The Install app box, with Install circled." />
          </li>
          <li>
            If your phone asks where to put it, tap <strong>Add to home screen</strong>.
            <StepPicture id="android-home-place" alt="The phone asking to place the icon, with Add to home screen circled." />
          </li>
          <li>
            Find the new Hub icon on your Home screen and tap it.
            <StepPicture id="android-home-icon" alt="The Home screen, with the new Hub icon circled." />
          </li>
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
