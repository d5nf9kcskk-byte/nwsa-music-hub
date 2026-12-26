import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import type * as PushClient from '../../shared/pushClient';
import { loadPushClient, memberAlertsId, refreshMemberAlerts, turnOffMemberAlerts, turnOnMemberAlerts } from './memberPush';

/** Why this phone, as it is open now, cannot turn alerts on (pushSupport). */
const SUPPORT: Record<Exclude<PushClient.PushSupport, 'ok'>, string> = {
  // #phone-setup: say what a player keeps without it, so a bookmark still reads as enough.
  'ios-needs-home-screen': 'An iPhone or iPad can buzz you only when the Hub is opened from an icon on your Home Screen (iOS 16.4 or later). Put it there, open the Hub from that icon, and turn alerts on there. You do not need this to read your messages: when the office writes to you, you also get an email saying so, and the Hub shows every change whenever you open it.',
  unsupported: 'This browser cannot get alerts. On a phone, use the Hub from your Home Screen.',
  blocked: 'Notifications are blocked for the Hub on this phone. Allow them in Settings, then come back here.',
};
const ERROR: Record<string, string> = {
  permission: 'Notifications were not allowed. Tap Turn on again and choose Allow.',
  'no-service-worker': 'The Hub is still installing on this phone. Reload once, then try again.',
  'no-storage': 'This browser will not let the Hub remember its settings (a private window does this), so alerts cannot be turned on here. Open the Hub from your Home Screen and try again.',
  unsupported: SUPPORT.unsupported,
};
const NO_SIGNAL = 'That did not reach the Hub. Check your connection and try again.';

/**
 * Alerts on this phone (#player-push): a new announcement for this player
 * (#announce-push), and a same-day change or cancellation of a call of theirs,
 * buzz this phone. The push
 * client loads when this card does, and the messaging SDK on a tap or when
 * alerts are already on here (memberPush.ts). No button until the push client
 * has said what this phone can do, and "on" only once the record has been put
 * back for this phone's current token (refreshMemberAlerts). Not in the staff
 * Player view: staff must never sign their own phone up as a player.
 */
export function MemberAlerts({ personnelId, mutedStyle, onShowSteps }: {
  personnelId: string; mutedStyle: React.CSSProperties; onShowSteps: () => void;
}) {
  const [client, setClient] = useState<typeof PushClient | null>(null);
  // null: this phone had alerts on and the record is being put back.
  const [on, setOn] = useState<boolean | null>(() => (memberAlertsId() ? null : false));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    let alive = true;
    loadPushClient().then(c => { if (alive) setClient(c); }, () => { /* offline: no button until it loads */ });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    if (memberAlertsId()) {
      refreshMemberAlerts(personnelId).then(
        ok => { if (alive) setOn(ok); },
        () => { if (alive) setOn(!!memberAlertsId()); }, // no signal: keep what this phone last knew
      );
    }
    return () => { alive = false; };
  }, [personnelId]);
  const support = client ? client.pushSupport() : null;

  async function turnOn() {
    setBusy(true); setMsg(null);
    try {
      await turnOnMemberAlerts(personnelId);
      setOn(true);
      setMsg({ ok: true, text: 'Alerts are on. A new announcement, or a change to one of your calls today, will buzz this phone.' });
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
      <h3 id="m-alerts"><Bell size={16} aria-hidden /> Alerts on this phone</h3>
      <p style={mutedStyle}>This phone buzzes when the office posts an announcement for you, and when one of your calls today is changed or cancelled.</p>
      {support && support !== 'ok' && <p style={{ fontSize: 'var(--m-15)', margin: '8px 0 0' }}>{SUPPORT[support]}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        {on === null ? null : on ? (
          <>
            <span style={{ fontSize: 'var(--m-15)', fontWeight: 700 }}>Alerts are on for this phone.</span>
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
        <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? undefined : 'dir-member-error'} style={{ fontSize: 'var(--m-15)', marginTop: 8 }}>{msg.text}</p>
      )}
    </section>
  );
}
