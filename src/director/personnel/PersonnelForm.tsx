import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useState } from 'react';
import { RichTextArea } from '../components/RichTextArea';
import type { Personnel, PersonnelContact, Ensemble, PayMethod } from '../types';
import { PAY_METHODS, PAY_METHOD_LABEL } from '../types';
import { payMethodChoices } from './contractMoney';
import { ORG } from '../../org';
import { useModalA11y } from '../../shared/useModalA11y';
import { musicEnsembles } from '../utils';
import { whenQueued } from '../writeStatus';
import { backdropClose } from '../../shared/backdropClose';
import { askToClose } from '../../shared/overlayBack';
import { formChanged } from '../schedule/formGuards';
import { GroupPicker } from '../components/GroupPicker';
import { displayName, parseName } from '../../shared/personName';
import { refusedCell, looksLikeAccount, joinName, nameRefusal } from './importPlan';
import { usableEmail } from './concertRoster';
import { InstrumentFields, type AddingInstrument } from './InstrumentFields';
import { plainError } from '../../shared/plainError';

/** The player card's own sentences, so both doors refuse a value the same way. */
const TAX_ID = 'That looks like a Social Security or employer id number. The Hub never stores those.';
const ACCOUNT = 'That looks like an account number. Use a Zelle email or phone, or a Venmo or PayPal name.';
const NOT_EMAIL = 'Not an email address, so no sign-in invitation can go out.';
const NOT_SEAT = 'A chair is a whole number, like 2.';
const NOT_ADDED = 'The new instrument is not added yet. Press Add, or Cancel, beside it.';
const isSeat = (v: string) => !v.trim() || /^\d+$/.test(v.trim());

/**
 * Add/edit one person on the paid roster (#personnel) — the StudentForm
 * pattern with the adult fields: no grade, no guardians, self-contact only.
 * Contact details save to the separate Owner/Director-only
 * `personnelContacts` doc, mirroring the students/contacts split.
 */

/** Editable contact draft — every key the rules allowlist accepts except
 *  `extra` (import leftovers are shown read-only via the detail sheet only
 *  once an importer exists; nothing writes them today). All strings stay
 *  defined so saving writes '' and clears a field, matching the hook's
 *  merge-write contract. `w9Status` is always one of the three legal values —
 *  firestore.rules rejects any other string. */
export interface PersonnelContactDraft {
  email: string;
  phone: string;
  address: string;
  emergencyName: string;
  emergencyPhone: string;
  unionLocal: string;
  payMethod: PayMethod | '';
  payHandle: string;
  w9Status: NonNullable<PersonnelContact['w9Status']>;
}

interface FormState {
  /** The stored `name` is one "Last, First" (joinName). */
  first: string;
  last: string;
  preferredName: string;
  pronunciation: string;
  instrument: string;
  doubles: string[];
  section: string;
  /** Kept as text in the input; a valid 1-based number saves, '' clears. */
  seat: string;
  sectionLeader: boolean;
  ensembleIds: string[];
  status: Personnel['status'];
  notes: string;
}

const BLANK: FormState = {
  first: '', last: '', preferredName: '', pronunciation: '', instrument: '', doubles: [],
  section: '', seat: '', sectionLeader: false, ensembleIds: [],
  status: 'Contracted', notes: '',
};

/** Collapse the draft into the stored shape. `seat` is present only when it
 *  is a whole number ≥ 1 — the caller turns an omitted seat into a
 *  deleteField() on edit, since updateDoc keeps keys the patch omits. */
function normalize(form: FormState): Omit<Personnel, 'id'> {
  const seatNum = /^\d+$/.test(form.seat.trim()) ? Number(form.seat.trim()) : undefined;
  return {
    name: joinName(form.first, form.last),
    preferredName: form.preferredName.trim(),
    pronunciation: form.pronunciation.trim(),
    instrument: form.instrument,
    doubles: form.doubles,
    section: form.section.trim(),
    sectionLeader: form.sectionLeader,
    ensembleIds: form.ensembleIds,
    status: form.status,
    notes: form.notes.trim(),
    ...(seatNum && seatNum >= 1 ? { seat: seatNum } : {}),
  };
}

interface Props {
  person: Personnel | null;
  contact: PersonnelContact | null;
  ensembles: Ensemble[];
  /** True once any contract points at this person — the roster doc then
   *  archives instead of deleting, so the contract never orphans. */
  hasContracts: boolean;
  /** Section names already on the roster, offered as the Section box's list. */
  sections: string[];
  /** Every instrument and double on the roster: the rest of the Instrument list (#instrument-list). */
  instruments: string[];
  /** Has a Hub sign-in, and the person editing may remove it (Owner or Admin). */
  hasSignIn: boolean;
  /** A new person: someone on the roster with this name or email, to ask about first. */
  findSame?: (name: string, email: string) => Personnel | undefined;
  /** Open that person's card instead. */
  onOpenExisting?: (id: string) => void;
  /** `removeSignIn`: archived here, and asked on Save to remove their sign-in too. */
  onSave: (data: Omit<Personnel, 'id'>, contact: PersonnelContactDraft, opts: { removeSignIn: boolean }) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

function draftFromContact(contact: PersonnelContact | null): PersonnelContactDraft {
  return {
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    address: contact?.address ?? '',
    emergencyName: contact?.emergencyName ?? '',
    emergencyPhone: contact?.emergencyPhone ?? '',
    unionLocal: contact?.unionLocal ?? '',
    payMethod: contact?.payMethod ?? '',
    payHandle: contact?.payHandle ?? '',
    w9Status: contact?.w9Status ?? 'not-requested',
  };
}

export function PersonnelForm({ person, contact, ensembles, hasContracts, sections, instruments, hasSignIn, findSame, onOpenExisting, onSave, onDelete, onClose }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(), true, { closeOnBack: true });
  // The drawer mounts fresh each time it opens (the manager renders it
  // conditionally), so props seed lazy initializers — no state-syncing
  // effect (react-hooks/set-state-in-effect, the same discipline as the
  // Step 2 hooks' derived `loading`).
  const [form, setForm] = useState<FormState>(() => person ? {
    ...parseName(person.name),
    preferredName: person.preferredName ?? '',
    pronunciation: person.pronunciation ?? '',
    instrument: person.instrument ?? '',
    doubles: person.doubles ?? [],
    section: person.section ?? '',
    seat: person.seat != null ? String(person.seat) : '',
    sectionLeader: person.sectionLeader ?? false,
    ensembleIds: person.ensembleIds ?? [],
    status: person.status,
    notes: person.notes ?? '',
  } : BLANK);
  const [contactForm, setContactForm] = useState<PersonnelContactDraft>(() => draftFromContact(contact));
  // If the contacts snapshot resolves only after the drawer opened (edit
  // tapped in the first beat after sign-in), seed the contact fields once
  // it lands — React's adjust-state-during-render pattern, guarded so it
  // never overwrites a draft the person's own doc already seeded.
  const [seededContact, setSeededContact] = useState(contact != null);
  if (!seededContact && contact != null) {
    setSeededContact(true);
    setContactForm(draftFromContact(contact));
  }
  const [adding, setAdding] = useState<AddingInstrument>(null);
  const [opened] = useState(form);
  /** Typed words are asked about before they go, as in New Event. A save still closes at once. */
  const typed = formChanged({ ...form, ...contactForm, adding: adding?.text }, { ...opened, ...draftFromContact(contact) });
  function leave() { askToClose(typed, onClose); }
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Archiving someone with a sign-in: Save asks first whether to remove it too. */
  const [archiveAsk, setArchiveAsk] = useState(false);
  /** A new person whose name or email is already on the roster: who, once asked. */
  const [same, setSame] = useState<Personnel | null>(null);
  const archiving = hasSignIn && form.status === 'Inactive' && person?.status !== 'Inactive';

  function set<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(f => ({ ...f, [k]: v }));
  }
  function setContact<K extends keyof PersonnelContactDraft>(k: K, v: PersonnelContactDraft[K]) {
    setContactForm(f => ({ ...f, [k]: v }));
  }

  /** The card's checks, run on every field: why the form cannot save, or ''. */
  function refusal(): string {
    const texts = [form.first, form.last, form.preferredName, form.pronunciation, form.instrument, ...form.doubles, form.section, form.seat, form.notes,
      contactForm.email, contactForm.phone, contactForm.address, contactForm.emergencyName, contactForm.emergencyPhone, contactForm.unionLocal, contactForm.payHandle];
    if (texts.some(refusedCell)) return TAX_ID;
    if (adding?.text.trim()) return NOT_ADDED;
    if (looksLikeAccount(contactForm.payHandle)) return ACCOUNT;
    if (contactForm.email.trim() && !usableEmail(contactForm.email)) return NOT_EMAIL;
    if (!isSeat(form.seat)) return NOT_SEAT;
    return nameRefusal(form.first, form.last);
  }

  async function handleSave(anyway = false, removeSignIn?: boolean) {
    const why = refusal();
    setSaveError(why);
    if (why) return;
    if (!person && !anyway && findSame) {
      const twin = findSame(joinName(form.first, form.last), contactForm.email.trim());
      if (twin) { setSame(twin); return; }
    }
    setSame(null);
    if (archiving && removeSignIn === undefined) { setArchiveAsk(true); return; }
    setArchiveAsk(false);
    setSaving(true);
    setSaveError('');
    try {
      await whenQueued(onSave(normalize(form), {
        ...contactForm,
        email: contactForm.email.trim(),
        phone: contactForm.phone.trim(),
        address: contactForm.address.trim(),
        emergencyName: contactForm.emergencyName.trim(),
        emergencyPhone: contactForm.emergencyPhone.trim(),
        unionLocal: contactForm.unionLocal.trim(),
        payHandle: contactForm.payHandle.trim(),
      }, { removeSignIn: archiving && removeSignIn === true }));
      onClose();
    } catch (e) {
      setSaving(false);
      setSaveError(plainError(e, 'Could not save. Try again.'));
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    setSaving(true);
    setSaveError('');
    try {
      await onDelete();
      onClose();
    } catch (e) {
      setSaving(false);
      setSaveError(plainError(e, 'Could not delete. Try again.'));
    }
  }

  return (
    <div className="dir-drawer-overlay" data-typed={typed ? '1' : undefined} {...backdropClose(leave)}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={person ? 'Edit person' : 'Add a person'} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{person ? 'Edit person' : 'Add a person'}</span>
          <button className="dir-drawer-close" aria-label="Close" onClick={leave}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label" htmlFor="pers-form-first">First name</label>
              <LineBox id="pers-form-first" className="dir-input" autoComplete="off" value={form.first} onChange={e => set('first', e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label" htmlFor="pers-form-last">Last name *</label>
              <LineBox id="pers-form-last" className="dir-input" autoComplete="off" value={form.last} onChange={e => set('last', e.target.value)} />
            </div>
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Goes by <span className="dir-label-hint">optional</span></label>
              <LineBox className="dir-input" value={form.preferredName} onChange={e => set('preferredName', e.target.value)} placeholder="e.g. Sam" />
            </div>
            <div className="dir-field">
              <label className="dir-label">Pronounced <span className="dir-label-hint">optional</span></label>
              <LineBox className="dir-input" value={form.pronunciation} onChange={e => set('pronunciation', e.target.value)} placeholder="MAH-rah" />
            </div>
          </div>

          <InstrumentFields
            instrument={form.instrument} doubles={form.doubles}
            stored={[person?.instrument ?? '', ...(person?.doubles ?? [])]} roster={instruments}
            onInstrument={v => set('instrument', v)} onDoubles={v => set('doubles', v)}
            adding={adding} onAdding={setAdding}
          />

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Section <span className="dir-label-hint">pick one, or type a new one</span></label>
              <input className="dir-input" list="pers-form-sections" value={form.section} onChange={e => set('section', e.target.value)} placeholder="e.g. Violin I" />
              <datalist id="pers-form-sections">{sections.map(x => <option key={x} value={x} />)}</datalist>
            </div>
            <div className="dir-field">
              <label className="dir-label">Chair <span className="dir-label-hint">1 = principal</span></label>
              <input className="dir-input" inputMode="numeric" value={form.seat} onChange={e => set('seat', e.target.value)} placeholder="e.g. 3" />
              {!isSeat(form.seat) && <span className="pc-field-err" role="alert">{NOT_SEAT}</span>}
            </div>
          </div>

          <div className="dir-field">
            <label className="pc-check">
              <input type="checkbox" className="tick" checked={form.sectionLeader} onChange={e => set('sectionLeader', e.target.checked)} />
              Section leader
            </label>
          </div>

          {musicEnsembles(ensembles).length > 0 && (
            <div className="dir-field">
              <label className="dir-label">Ensembles / series</label>
              <GroupPicker
                ensembles={musicEnsembles(ensembles)}
                value={form.ensembleIds}
                onChange={ids => setForm(f => ({ ...f, ensembleIds: ids }))}
                label="Ensembles and series they play"
                emptyLabel="None chosen. Tap to pick."
              />
            </div>
          )}

          <div className="dir-field">
            <label className="dir-label">Status</label>
            <Pick className="dir-select" value={form.status} onChange={e => set('status', e.target.value as Personnel['status'])}>
              <option value="Contracted">Contracted</option>
              <option value="SubList">Sub list</option>
              <option value="Inactive">Archived</option>
            </Pick>
          </div>

          <div className="dir-field">
            <label className="dir-label">Notes <span className="dir-label-hint">staff only; Preview shows the formatting</span></label>
            <RichTextArea value={form.notes} onChange={v => set('notes', v)} rows={2} placeholder="e.g. prefers early calls" />
          </div>

          <div className="dir-contact-note">🔒 Contact and paperwork details are visible to Admins and Personnel only. Nothing on this screen is ever public.</div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Email</label>
              <LineBox className="dir-input" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="off" value={contactForm.email} onChange={e => setContact('email', e.target.value)} placeholder="optional" />
            </div>
            <div className="dir-field">
              <label className="dir-label">Phone</label>
              <input className="dir-input" type="tel" inputMode="tel" autoComplete="off" value={contactForm.phone} onChange={e => setContact('phone', e.target.value)} placeholder="optional" />
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Mailing address <span className="dir-label-hint">for checks and 1099s</span></label>
            <LineBox className="dir-input" autoComplete="off" value={contactForm.address} onChange={e => setContact('address', e.target.value)} placeholder="optional" />
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Emergency contact</label>
              <LineBox className="dir-input" value={contactForm.emergencyName} onChange={e => setContact('emergencyName', e.target.value)} placeholder="name" />
            </div>
            <div className="dir-field">
              <label className="dir-label">Emergency phone</label>
              <input className="dir-input" type="tel" inputMode="tel" value={contactForm.emergencyPhone} onChange={e => setContact('emergencyPhone', e.target.value)} placeholder="optional" />
            </div>
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Union local</label>
              <LineBox className="dir-input" value={contactForm.unionLocal} onChange={e => setContact('unionLocal', e.target.value)} placeholder="e.g. Local 148" />
            </div>
            <div className="dir-field">
              {/* A status only, on purpose — the W-9 itself (and the TIN on
                  it) stays with the org's accountant, never in this app. */}
              <label className="dir-label">W-9</label>
              <Pick className="dir-select" value={contactForm.w9Status} onChange={e => setContact('w9Status', e.target.value as PersonnelContactDraft['w9Status'])}>
                <option value="not-requested">Not requested</option>
                <option value="requested">Requested</option>
                <option value="on-file">On file</option>
              </Pick>
            </div>
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Pay method</label>
              <Pick className="dir-select" value={contactForm.payMethod} onChange={e => setContact('payMethod', e.target.value as PersonnelContactDraft['payMethod'])}>
                <option value="">Not set</option>
                {payMethodChoices(PAY_METHODS, ORG.payMethods, contactForm.payMethod).map(m => <option key={m} value={m}>{PAY_METHOD_LABEL[m]}</option>)}
              </Pick>
            </div>
            <div className="dir-field">
              {/* A handle only. Never a bank, routing or card number: see PersonnelContact. */}
              <label className="dir-label">Pay to <span className="dir-label-hint">email, phone or @name</span></label>
              <LineBox className="dir-input" autoComplete="off" value={contactForm.payHandle} onChange={e => setContact('payHandle', e.target.value)} placeholder="not a bank number" />
            </div>
          </div>

          {contact?.extra && Object.keys(contact.extra).length > 0 && (
            <div className="dir-field">
              <span className="dir-label">Other columns from the import <span className="dir-label-hint">read only</span></span>
              <ul className="pc-list">
                {Object.entries(contact.extra).map(([k, v]) => <li key={k}><b>{k}:</b> {v}</li>)}
              </ul>
            </div>
          )}

          {person && (
            onDelete ? (
              confirmDelete ? (
                <div className="dir-field" role="alertdialog" aria-label={`Delete ${displayName(person.name)}`}>
                  <p className="dir-field-hint">
                    Delete {displayName(person.name)}? Their roster row and contact details go{hasSignIn ? ', and so does their Hub sign-in' : ''}. {contact?.emailFromSheet ? 'An email from the sheet is waiting on their card, so this cannot be undone.' : 'You can restore the row for a few seconds afterwards.'}
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button className="dir-btn dir-btn-danger" style={{ flex: '1 1 200px' }} onClick={handleDelete} disabled={saving}>
                      Delete {displayName(person.name)}
                    </button>
                    <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>
                  Delete person
                </button>
              )
            ) : hasContracts ? (
              <div className="dir-field-hint">
                Contracts point at this person, so the record cannot be deleted. Set the status to Archived instead.
              </div>
            ) : null
          )}
        </div>
        {saveError && (
          <div role="alert" style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        {archiveAsk && person && (
          <div className="pc-block pc-confirm" style={{ margin: '8px 16px 0' }} role="alertdialog" aria-label="Archive">
            <p className="pc-confirm-ask">Archive {displayName(person.name)}? They have a Hub sign-in. Remove it too, so they can no longer get in?</p>
            <div className="pc-row">
              <button className="dir-tool-btn" disabled={saving} onClick={() => void handleSave(true, true)}>Archive and remove the sign-in</button>
              <button className="dir-tool-btn" disabled={saving} onClick={() => void handleSave(true, false)}>Archive, keep the sign-in</button>
              <button className="dir-tool-btn" onClick={() => setArchiveAsk(false)}>Cancel</button>
            </div>
          </div>
        )}
        {same && (
          <div className="pc-block pc-confirm" style={{ margin: '8px 16px 0' }} role="alertdialog" aria-label="Already on the roster">
            <p className="pc-confirm-ask">{displayName(same.name)} is already on the roster{same.status === 'Inactive' ? ' (archived)' : ''}. Open their card?</p>
            <div className="pc-row">
              <button className="dir-tool-btn" onClick={() => { onOpenExisting?.(same.id); onClose(); }}>Open their card</button>
              <button className="dir-tool-btn" onClick={() => void handleSave(true)}>Add a new person anyway</button>
            </div>
          </div>
        )}
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={leave}>Cancel</button>
          <button className="dir-btn dir-btn-primary" onClick={() => void handleSave()} disabled={saving || !joinName(form.first, form.last)}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
