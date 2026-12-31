import type { ReactNode } from 'react';
import './office.css';

/** Under a box that is off because the day's emails are used up (`useMailLeft()` is 0). */
export const NO_MAIL_LEFT = 'No emails are left today, so this one cannot be ticked. They still see it in the Hub.';

/**
 * The one box that turns an email on (#email-opt-in; Grant, 2026-12-31: "it is
 * a box check ... that has to be done physically instead of automatically").
 * Every message, request and answer starts with it off, a send turns it off
 * again, and no draft keeps it. The email it asks for is a ping: it says there
 * is a message on the Hub, and holds none of it.
 */
export function EmailTick({ label, on, onChange, disabled, children }: {
  label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean; children?: ReactNode;
}) {
  return (
    <label className="tick-row off-email-tick">
      <input type="checkbox" className="tick" checked={on && !disabled} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span>
        {label}
        {children && <span className="off-hint" style={{ display: 'block', margin: '2px 0 0' }}>{children}</span>}
      </span>
    </label>
  );
}
