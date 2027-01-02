import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { ORG } from '../../org';
import { EmailText } from '../../shared/EmailText';
import { LineBox } from '../../shared/LineBox';
import { Pick } from '../../shared/Pick';
import { payMethodChoices } from '../personnel/contractMoney';
import { PAY_METHODS, PAY_METHOD_LABEL, type PayMethod } from '../types';

/** What a player may change about themselves (#my-profile): these and nothing else. */
export interface ProfileFields { email: string; phone: string; address: string; payMethod: PayMethod | ''; payHandle: string }

const PAY_TO: Record<PayMethod, string> = {
  check: 'Name on the check, if it is not your own (optional)',
  zelle: 'Your Zelle email or phone',
  venmo: 'Your Venmo name',
  paypal: 'Your PayPal email or name',
};

// Set when the box is drawn, once: the button that was pressed is gone by then.
const landOnForm = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const landOnButton = (el: HTMLElement | null) => el?.focus();

/**
 * My profile (#my-profile; Grant, 2027-01-02: "all personnel needs to be able
 * to change their basic information, meaning email, phone number, mailing
 * address, and payment preferences just that"). The player's own copy of the
 * office's record, and one button to change it. Only what they changed is
 * sent, so an edit the office makes meanwhile stands; the Hub checks it and
 * its words show here when it refuses (functions/src/memberDetails.ts). The
 * staff Player view shows it and offers no button.
 */
export function MemberProfile({ contact, signInEmail, preview, mutedStyle, onSave }: {
  contact: Partial<ProfileFields>; signInEmail: string; preview?: boolean; mutedStyle: React.CSSProperties;
  onSave: (changed: Partial<ProfileFields>) => Promise<void>;
}) {
  const now: ProfileFields = { email: contact.email ?? '', phone: contact.phone ?? '', address: contact.address ?? '', payMethod: contact.payMethod ?? '', payHandle: contact.payHandle ?? '' };
  /** The open form: what it says, and what it said when it opened. */
  const [form, setForm] = useState<{ was: ProfileFields; say: ProfileFields } | null>(null);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  if (!form) {
    const rows: [string, React.ReactNode][] = [
      ['Email', now.email && <EmailText>{now.email}</EmailText>],
      ['Phone', now.phone],
      ['Mailing address', now.address],
      ['How you are paid', now.payMethod && `${PAY_METHOD_LABEL[now.payMethod] ?? now.payMethod}${now.payHandle ? `: ${now.payHandle}` : ''}`],
    ];
    return (
      <>
        <dl className="dir-member-profile">
          {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value || <span style={mutedStyle}>None yet</span>}</dd></div>)}
        </dl>
        {!preview && (
          <button type="button" ref={opened ? landOnButton : undefined} className="dir-tool-btn" style={{ minHeight: 44 }}
            onClick={() => { setForm({ was: now, say: now }); setOpened(true); setNote(''); }}>
            <Pencil size={15} aria-hidden /> Change my profile
          </button>
        )}
        <p role="status" style={{ ...mutedStyle, margin: note ? '10px 0 0' : 0 }}>{note}</p>
      </>
    );
  }

  const { was, say } = form;
  const set = (to: Partial<ProfileFields>) => { setForm({ was, say: { ...say, ...to } }); setNote(''); };
  async function save() {
    if (busy) return;
    const changed = Object.fromEntries(Object.entries(say).filter(([k, v]) => v !== was[k as keyof ProfileFields])) as Partial<ProfileFields>;
    if (Object.keys(changed).length === 0) { setForm(null); return; }
    setBusy(true);
    try {
      await onSave(changed);
      setForm(null); setNote('Saved. The office has it now.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Not saved. Try again.');
    }
    setBusy(false);
  }
  const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, resize: 'none' };
  const hint: React.CSSProperties = { ...mutedStyle, margin: '6px 0 0' };
  return (
    <form ref={landOnForm} tabIndex={-1} aria-label="Change my profile" className="dir-member-req-form" noValidate onSubmit={e => { e.preventDefault(); void save(); }}>
      <label htmlFor="m-pro-email" style={mutedStyle}>Email</label>
      <LineBox id="m-pro-email" className="dir-input" inputMode="email" autoComplete="email" style={field} value={say.email} onChange={e => set({ email: e.target.value })} />
      <p style={hint}>The office writes to you here. You still sign in with <EmailText>{signInEmail}</EmailText>.</p>
      <label htmlFor="m-pro-phone" style={mutedStyle}>Phone</label>
      <LineBox id="m-pro-phone" className="dir-input" inputMode="tel" autoComplete="tel" style={field} value={say.phone} onChange={e => set({ phone: e.target.value })} />
      <label htmlFor="m-pro-address" style={mutedStyle}>Mailing address</label>
      <LineBox id="m-pro-address" className="dir-input" autoComplete="street-address" style={field} value={say.address} onChange={e => set({ address: e.target.value })} />
      <label htmlFor="m-pro-pay" style={mutedStyle}>How you would like to be paid</label>
      <Pick id="m-pro-pay" className="dir-select" style={field} value={say.payMethod}
        // Another way to be paid is another name or number: an old Zelle phone never lands on a check.
        onChange={e => { const payMethod = e.target.value as PayMethod | ''; set({ payMethod, payHandle: payMethod === was.payMethod ? was.payHandle : '' }); }}>
        <option value="">Not chosen yet</option>
        {payMethodChoices(PAY_METHODS, ORG.payMethods, was.payMethod).map(m => <option key={m} value={m}>{PAY_METHOD_LABEL[m]}</option>)}
      </Pick>
      {say.payMethod && (
        <>
          <label htmlFor="m-pro-payto" style={mutedStyle}>{PAY_TO[say.payMethod]}</label>
          <LineBox id="m-pro-payto" className="dir-input" style={field} value={say.payHandle} onChange={e => set({ payHandle: e.target.value })} />
        </>
      )}
      <p style={hint}>Never type a bank account number or a Social Security number. After a concert, once you are paid, the Hub clears how you are paid.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        <button type="submit" className="dir-btn dir-btn-primary" style={{ minHeight: 44 }} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="dir-tool-btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => { setForm(null); setNote(''); }}>Cancel</button>
      </div>
      <p role="alert" style={{ ...mutedStyle, margin: note ? '10px 0 0' : 0, color: 'var(--dir-danger)' }}>{note}</p>
    </form>
  );
}
