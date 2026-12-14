import { useSyncExternalStore } from 'react';
import { Smartphone, X } from 'lucide-react';
import { detectPlatform } from '../../public/platform';
import { getInstallPrompt, subscribeInstallPrompt, consumeInstallPrompt } from '../../pwa';
import { coachApplies, setCoachDismissed } from './playerPage';

/**
 * Home Screen coaching for players (#member-sign-in). On a phone in a browser
 * tab only: the Home Screen app keeps its own sign-in (Safari forgets a tab's
 * after seven days unvisited) and opens full-screen with the parts offline.
 * Android gets Chrome's real install prompt when it has offered one. Hiding
 * it is remembered on the device; the page's footer brings it back.
 */
export function InstallCoach({ onHide }: { onHide: () => void }) {
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt);
  const platform = detectPlatform();
  if (!coachApplies()) return null;

  function dismiss() {
    setCoachDismissed(true);
    onHide();
  }

  return (
    <section aria-labelledby="m-install" style={{ background: 'var(--dir-surface)', border: '1px solid var(--dir-border)', borderRadius: 'var(--dir-radius)', padding: 16, marginBottom: 12, position: 'relative' }}>
      <button type="button" onClick={dismiss} aria-label="Hide these steps" style={{ position: 'absolute', top: 4, right: 4, minWidth: 44, minHeight: 44, background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }}>
        <X size={16} />
      </button>
      <h2 id="m-install" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--m-15)', fontWeight: 600, margin: '0 40px 6px 0' }}>
        <Smartphone size={16} /> Put the Hub on your Home Screen
      </h2>
      <p style={{ fontSize: 'var(--m-15)', lineHeight: 1.45, margin: '0 0 8px' }}>
        The Home Screen app stays signed in, opens full screen, and keeps every part you have opened on your phone.
      </p>
      {platform === 'ios' ? (
        <ol style={{ fontSize: 'var(--m-15)', lineHeight: 1.6, margin: 0, paddingLeft: 20 }}>
          <li>Open this page in <strong>Safari</strong>.</li>
          {/* Newer Safari (seen on iOS 27) has no Share square in the bottom
              bar; Share is inside the menu button there. Both are named. */}
          <li>Tap <strong>Share</strong> (the square with the arrow). No square? Tap the <strong>menu</strong> button (three lines) first, then <strong>Share</strong>.</li>
          {/* Current Safari folds it under View More. */}
          <li>Tap <strong>Add to Home Screen</strong>. Not in the list? Tap <strong>View More</strong> first. Then tap <strong>Add</strong>.</li>
          <li>Open the Hub from the new icon and sign in once more.</li>
        </ol>
      ) : prompt ? (
        <button className="dir-tool-btn" onClick={() => { void prompt.prompt(); void prompt.userChoice.finally(consumeInstallPrompt); }}>
          Install the Hub
        </button>
      ) : (
        <ol style={{ fontSize: 'var(--m-15)', lineHeight: 1.6, margin: 0, paddingLeft: 20 }}>
          <li>Open this page in <strong>Chrome</strong>.</li>
          <li>Tap the <strong>menu</strong> (three dots <span aria-hidden="true">⋮</span>, top right).</li>
          <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
        </ol>
      )}
      {/* The rest of the one-time set-up (reader plan, Phase 6): said here, when the device is being set up, and
          again on the concert-day card. A web app cannot read or set any of the three. */}
      <p style={{ fontSize: 'var(--m-15)', lineHeight: 1.45, margin: '10px 0 0' }}>
        Before your first concert on this device, once: learn where <strong>Do Not Disturb</strong> is, set <strong>Auto-Lock</strong> to Never for the concert, and have the battery above half. The Hub cannot check these for you. It reminds you on the day.
      </p>
    </section>
  );
}
