import './office.css';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User } from 'firebase/auth';
import { Bell } from 'lucide-react';
import { runsTheOffice } from '../scopedRoles';
import { useModalA11y } from '../../shared/useModalA11y';
import { backdropClose } from '../../shared/backdropClose';
import type * as PushClient from '../../shared/pushClient';
import { loadPushClient, memberAlertsId, refreshMemberAlerts, turnOffMemberAlerts, turnOnMemberAlerts } from '../member/memberPush';
import { ScreenTestRow } from './ScreenTest';

/**
 * Alerts on this device for an admin (#office-push, personnel orgs): a
 * player's message or request, or a Website form message, buzzes it
 * (functions/src/officePush.ts). Per device, so a phone, an iPad and a Mac are
 * each turned on once.
 *
 * As the Music Library row does, the RAIL row owns the panel and the refresh:
 * it stays mounted at every width, while the phone drawer unmounts as it
 * closes. The drawer's row and the hint in Messages only ask it to open.
 */
const OPEN_EVENT = 'hub:open-alerts';
const CHANGED_EVENT = 'hub:alerts-changed';
const openAlerts = () => window.dispatchEvent(new Event(OPEN_EVENT));

/** Is this device on, as it last knew? Follows the panel. */
function useAlertsOn(): boolean {
  const [on, setOn] = useState(() => !!memberAlertsId());
  useEffect(() => {
    const read = () => setOn(!!memberAlertsId());
    window.addEventListener(CHANGED_EVENT, read);
    return () => window.removeEventListener(CHANGED_EVENT, read);
  }, []);
  return on;
}

export function OfficeAlertsButton({ user, me, rail, onOpen }: { user: User; me: Parameters<typeof runsTheOffice>[0]; rail?: boolean; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const on = useAlertsOn();
  const mine = runsTheOffice(me);
  const email = user.email ?? '';
  useEffect(() => {
    if (!rail || !mine) return undefined;
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    // The sender forgets an address that stopped working, so a device that is on puts its record back.
    if (email && memberAlertsId()) void refreshMemberAlerts({ staffEmail: email }).catch(() => {}).then(() => window.dispatchEvent(new Event(CHANGED_EVENT)));
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, [rail, mine, email]);
  if (!mine) return null;
  return (
    <>
      <button className={rail ? 'dir-rail-item' : 'dir-menu-item'} onClick={() => { openAlerts(); onOpen?.(); }}>
        <Bell size={rail ? 18 : 19} /> Alerts on this device{on ? ': on' : ''}
      </button>
      <ScreenTestRow rail={rail} onOpen={onOpen} />
      {open && createPortal(<OfficeAlertsPanel user={user} onClose={() => setOpen(false)} />, document.querySelector('.dir-app') ?? document.body)}
    </>
  );
}

/** In Messages, while this device is off. */
export function OfficeAlertsHint() {
  const on = useAlertsOn();
  return on ? null : (
    <p className="off-hint" style={{ marginTop: 12 }}>
      This device does not alert you to new messages. <button className="dir-link-btn" onClick={openAlerts}>Turn on alerts</button>
    </p>
  );
}

const SUPPORT: Record<Exclude<PushClient.PushSupport, 'ok'>, string> = {
  'ios-needs-home-screen': 'An iPhone or iPad gets alerts only when the Hub is opened from its icon on the Home Screen. In Safari, tap the Share square (on newer iPhones, the three dots at the right end of the address box, then Share), then Add to Home Screen. Open the Hub from that icon, sign in, and come back here.',
  unsupported: 'This browser cannot get alerts. On a Mac, use Safari, Chrome, Edge or Firefox. A private window cannot get them either.',
  blocked: 'Notifications are blocked for the Hub on this device. Allow them in the device\'s Settings, under Notifications (or in the browser\'s settings for this site), then come back here.',
};
const ERROR: Record<string, string> = {
  permission: 'Notifications were not allowed. Press Turn on again and choose Allow.',
  'no-service-worker': 'The Hub is still installing on this device. Reload once, then try again.',
  'no-storage': 'This browser will not let the Hub remember its settings (a private window does this), so alerts cannot be turned on here.',
  unsupported: SUPPORT.unsupported,
};
const NO_SIGNAL = 'That did not reach the Hub. Check your connection and try again.';

function OfficeAlertsPanel({ user, onClose }: { user: User; onClose: () => void }) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const [client, setClient] = useState<typeof PushClient | null>(null);
  const on = useAlertsOn();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    let alive = true;
    loadPushClient().then(c => { if (alive) setClient(c); }, () => { if (alive) setMsg({ ok: false, text: NO_SIGNAL }); });
    return () => { alive = false; };
  }, []);
  const support = client ? client.pushSupport() : null;

  async function run(work: () => Promise<{ ok: boolean; text: string }>) {
    setBusy(true); setMsg(null);
    try { setMsg(await work()); }
    catch (err) { setMsg({ ok: false, text: ERROR[err instanceof Error ? err.message : ''] ?? NO_SIGNAL }); }
    finally { setBusy(false); window.dispatchEvent(new Event(CHANGED_EVENT)); }
  }
  const turnOn = () => run(async () => {
    await turnOnMemberAlerts({ staffEmail: user.email ?? '' });
    return { ok: true, text: 'Alerts are on. Send a test alert to be sure.' };
  });
  const turnOff = () => run(async () => {
    await turnOffMemberAlerts();
    return { ok: true, text: 'Alerts are off for this device.' };
  });
  const test = () => run(async () => {
    const r = await client!.sendTestAlertToThisDevice(await user.getIdToken(), memberAlertsId());
    return r.ok ? { ok: true, text: 'Sent. It should arrive within a few seconds.' } : { ok: false, text: r.message ?? 'The test alert did not go out.' };
  });

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label="Alerts on this device" tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title"><Bell size={16} style={{ verticalAlign: '-2px' }} /> Alerts on this device</span>
          <button className="dir-drawer-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="dir-drawer-body">
          <p style={{ marginTop: 0 }}>This device alerts you when a player writes to the office, sends a request or a sick notice, or someone uses the website form. The alert says who wrote, never what they wrote.</p>
          <p className="dir-field-hint">Turn it on once on each device: your phone, your iPad and your computer. Signing out turns it off on that device.</p>
          {support && support !== 'ok' && <div className="dir-card" role="status" style={{ margin: '12px 0' }}>{SUPPORT[support]}</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {on ? (<>
              <button className="dir-btn dir-btn-primary" style={{ flex: '0 0 auto' }} disabled={busy || !client} onClick={() => { void test(); }}>Send a test alert</button>
              <button className="dir-btn dir-btn-ghost" style={{ flex: '0 0 auto' }} disabled={busy} onClick={() => { void turnOff(); }}>Turn off</button>
            </>) : support === 'ok' ? (
              <button className="dir-btn dir-btn-primary" style={{ flex: '0 0 auto' }} disabled={busy} onClick={() => { void turnOn(); }}>{busy ? 'Turning on…' : 'Turn on alerts on this device'}</button>
            ) : null}
          </div>
          {msg && <p className="dir-field-hint" role={msg.ok ? 'status' : 'alert'} style={{ color: msg.ok ? undefined : 'var(--dir-danger)' }}>{msg.text}</p>}
        </div>
      </div>
    </div>
  );
}
