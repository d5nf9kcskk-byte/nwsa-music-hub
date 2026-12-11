import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import type * as PushClient from '../../shared/pushClient';
import { loadPushClient, memberAlertsId, turnOffMemberAlerts, turnOnMemberAlerts } from './memberPush';

/** Why this phone, as it is open now, cannot turn alerts on (pushSupport). */
const SUPPORT: Record<Exclude<PushClient.PushSupport, 'ok'>, string> = {
  'ios-needs-home-screen': 'On iPhone and iPad, alerts reach only the Hub on your Home Screen. Put it there, open the Hub from its icon, and turn alerts on there.',
  unsupported: 'This browser cannot get alerts. On a phone, use the Hub from your Home Screen.',
  blocked: 'Notifications are blocked for the Hub on this phone. Allow them in Settings, then come back here.',
};
const ERROR: Record<string, string> = {
  permission: 'Notifications were not allowed. Tap Turn on again and choose Allow.',
  'no-service-worker': 'The Hub is still installing on this phone. Reload once, then try again.',
  unsupported: SUPPORT.unsupported,
};
const NO_SIGNAL = 'That did not reach the Hub. Check your connection and try again.';

/**
 * Alerts on this phone (#player-push): a same-day change or cancellation of a
 * call of the player's buzzes this phone with the office's note. The push
 * client loads when this card does and the messaging SDK only on a tap
 * (memberPush.ts). Not in Musician view: staff must never sign their own
 * phone up as a player.
 */
export function MemberAlerts({ personnelId, mutedStyle, onShowSteps }: {
  personnelId: string; mutedStyle: React.CSSProperties; onShowSteps: () => void;
}) {
  const [client, setClient] = useState<typeof PushClient | null>(null);
  const [on, setOn] = useState(() => !!memberAlertsId());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    let alive = true;
    loadPushClient().then(c => { if (alive) setClient(c); }, () => { /* offline: a tap says so */ });
    return () => { alive = false; };
  }, []);
  const support = client?.pushSupport() ?? 'ok';

  async function turnOn() {
    setBusy(true); setMsg(null);
    try {
      await turnOnMemberAlerts(personnelId);
      setOn(true);
      setMsg({ ok: true, text: 'Alerts are on. A change to one of your calls today will buzz this phone.' });
    } catch (err) {
      setMsg({ ok: false, text: ERROR[err instanceof Error ? err.message : ''] ?? NO_SIGNAL });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true); setMsg(null);
    try {
      await turnOffMemberAlerts();
      setOn(false);
      setMsg({ ok: true, text: 'Alerts are off for this phone.' });
    } catch {
      setMsg({ ok: false, text: NO_SIGNAL });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="m-alerts">
      <h2 id="m-alerts"><Bell size={16} aria-hidden /> Alerts on this phone</h2>
      <p style={mutedStyle}>When one of your calls today is changed or cancelled, this phone buzzes with the office&rsquo;s note.</p>
      {support !== 'ok' && <p style={{ fontSize: 15, margin: '8px 0 0' }}>{SUPPORT[support]}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        {on ? (
          <>
            <span style={{ fontSize: 15, fontWeight: 700 }}>Alerts are on for this phone.</span>
            <button className="dir-tool-btn" disabled={busy} onClick={() => { void turnOff(); }}>Turn off</button>
          </>
        ) : support === 'ok' ? (
          <button className="dir-btn dir-btn-primary" disabled={busy} onClick={() => { void turnOn(); }}>
            <Bell size={15} aria-hidden /> {busy ? 'Turning on…' : 'Turn on alerts on this phone'}
          </button>
        ) : support === 'ios-needs-home-screen' ? (
          <button className="dir-tool-btn" onClick={onShowSteps}>Show me how</button>
        ) : null}
      </div>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? undefined : 'dir-member-error'} style={{ fontSize: 15, marginTop: 8 }}>{msg.text}</p>
      )}
    </section>
  );
}
