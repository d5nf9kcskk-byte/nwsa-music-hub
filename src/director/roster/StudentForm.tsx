import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Student, StudentContact, Guardian, Ensemble } from '../types';
import { useModalA11y } from '../../shared/useModalA11y';
import { useLeaveForm } from '../useLeaveForm';
import { isAdultStudent, musicEnsembles } from '../utils';
import { whenQueued } from '../writeStatus';
import { backdropClose } from '../../shared/backdropClose';
import { GroupPicker } from '../components/GroupPicker';
import { plainError } from '../../shared/plainError';

/** Editable contact: the student's own email and phone, plus an unlimited list
 *  of guardians and any extra columns carried over from the spreadsheet
 *  import. */
export interface ContactDraft {
  email: string;
  studentPhone: string;
  guardians: Guardian[];
  extra: Record<string, string>;
}

/** Collapse a draft into the stored shape: trim, drop empty guardians, and keep
 *  the flat parentEmail/phone in sync with guardian #1 so the many readers of
 *  those back-compat fields (search, checklists, "missing info" view) keep
 *  working. Never emits `undefined` values (Firestore rejects them). */
function normalizeContact(draft: ContactDraft): Omit<StudentContact, 'id'> {
  const guardians: Guardian[] = draft.guardians
    .map(g => {
      const o: Guardian = {};
      if (g.name?.trim()) o.name = g.name.trim();
      if (g.relation?.trim()) o.relation = g.relation.trim();
      if (g.email?.trim()) o.email = g.email.trim();
      if (g.phone?.trim()) o.phone = g.phone.trim();
      return o;
    })
    .filter(g => g.name || g.relation || g.email || g.phone);
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(draft.extra)) {
    if (v.trim()) extra[k] = v.trim();
  }
  const g0 = guardians[0];
  return {
    email: draft.email.trim(),
    // The student's OWN number, which has nowhere else to live: `phone` is
    // and stays the guardian mirror (see StudentContact).
    studentPhone: draft.studentPhone.trim(),
    parentEmail: g0?.email ?? '',
    phone: g0?.phone ?? '',
    guardians,
    extra,
  };
}

interface Props {
  student: Student | null;
  contact: StudentContact | null;
  ensembles: Ensemble[];
  onSave: (data: Omit<Student, 'id'>, contact: Omit<StudentContact, 'id'>) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

const BLANK: Omit<Student, 'id'> = {
  name: '',
  preferredName: '',
  pronunciation: '',
  ensembleIds: [],
  instrument: '',
  section: '',
  grade: '',
  status: 'Active',
};

const BLANK_CONTACT: ContactDraft = { email: '', studentPhone: '', guardians: [], extra: {} };

export function StudentForm({ student, contact, ensembles, onSave, onDelete, onClose }: Props) {
  const [form, setForm] = useState<Omit<Student, 'id'>>(BLANK);
  const [contactForm, setContactForm] = useState<ContactDraft>(BLANK_CONTACT);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const opened = useMemo(() => {
    const { id: _id, ...rest } = student ?? { id: '' };
    const contactForm: ContactDraft = {
      email: contact?.email ?? '',
      studentPhone: contact?.studentPhone ?? '',
      // Prefer the imported guardians[]; fall back to synthesizing one guardian
      // from the legacy flat parentEmail/phone for pre-import records.
      guardians: contact?.guardians?.length
        ? contact.guardians.map(g => ({ ...g }))
        : (contact?.parentEmail || contact?.phone)
          ? [{ email: contact.parentEmail ?? '', phone: contact.phone ?? '' }]
          : [],
      extra: contact?.extra ? { ...contact.extra } : {},
    };
    return { form: { ...BLANK, ...rest }, contactForm };
  }, [student, contact]);
  useEffect(() => { setForm(opened.form); setContactForm(opened.contactForm); }, [opened]);
  const { typed, leave } = useLeaveForm({ form, contactForm }, opened);
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(onClose), true, { closeOnBack: true });

  function set<K extends keyof typeof form>(k: K, v: typeof form[K]) {
    setForm(f => ({ ...f, [k]: v }));
  }

  function setGuardian(i: number, k: keyof Guardian, v: string) {
    setContactForm(f => ({ ...f, guardians: f.guardians.map((g, gi) => gi === i ? { ...g, [k]: v } : g) }));
  }
  function addGuardian() {
    setContactForm(f => ({ ...f, guardians: [...f.guardians, {}] }));
  }
  function removeGuardian(i: number) {
    setContactForm(f => ({ ...f, guardians: f.guardians.filter((_, gi) => gi !== i) }));
  }
  function setExtra(key: string, v: string) {
    setContactForm(f => ({ ...f, extra: { ...f.extra, [key]: v } }));
  }

  /**
   * Changing status stamps the archive metadata, because setting it by hand
   * and stamping it by hand are not two separate decisions (#roster).
   *
   * Only the bulk "graduate the seniors" flow used to stamp `archivedAt`, so a
   * student withdrawn through this form went Inactive carrying no date and no
   * reason, and the archive could not say when they left or why. Going back to
   * Active clears both rather than leaving a stale date on a current student.
   */
  function setStatus(status: Student['status']) {
    setForm(f => ({
      ...f,
      status,
      // Going back to Active empties the boxes here; the stored fields are
      // deleted by `updateStudent`, because `undefined` cannot clear a
      // Firestore field under ignoreUndefinedProperties.
      ...(status === 'Active'
        ? { archivedAt: undefined, archivedLabel: undefined }
        : { archivedAt: f.archivedAt ?? Date.now() }),
    }));
  }

  /** Adults are their own contact and have no guardian section. Derived from
   *  the groups they are in, until a director says otherwise — after which
   *  the stored flag wins, both ways. */
  const isAdult = isAdultStudent(form, ensembles);

  async function handleSave() {
    if (!form.name.trim()) return;
    setSaving(true);
    setSaveError('');
    try {
      await whenQueued(onSave(form, normalizeContact(contactForm)));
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
    <div className="dir-drawer-overlay" data-typed={typed} {...backdropClose(() => leave(onClose))}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={student ? 'Edit student' : 'New student'} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{student ? 'Edit Student' : 'Add Student'}</span>
          <button className="dir-drawer-close" onClick={() => leave(onClose)}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-field">
            <label className="dir-label">Name *</label>
            <LineBox className="dir-input" value={form.name} onChange={e => set('name', e.target.value)} placeholder="Full name" />
          </div>

          <div className="dir-field">
            <label className="dir-label">Ensembles &amp; classes</label>
            <GroupPicker
              ensembles={musicEnsembles(ensembles)}
              value={form.ensembleIds}
              onChange={ids => setForm(f => ({ ...f, ensembleIds: ids }))}
              label="Ensembles and classes this student is in"
            />
          </div>

          <div className="dir-field">
            <label className="dir-label">Instrument</label>
            <LineBox className="dir-input" value={form.instrument} onChange={e => set('instrument', e.target.value)} placeholder="e.g. Violin" />
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Goes by <span className="dir-label-hint">optional</span></label>
              <LineBox className="dir-input" value={form.preferredName ?? ''} onChange={e => set('preferredName', e.target.value)} placeholder="e.g. Alex" />
            </div>
            <div className="dir-field">
              <label className="dir-label">Pronounced <span className="dir-label-hint">optional</span></label>
              <LineBox className="dir-input" value={form.pronunciation ?? ''} onChange={e => set('pronunciation', e.target.value)} placeholder="see-oh-MAH-rah" />
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Section / Role</label>
            <LineBox className="dir-input" value={form.section ?? ''} onChange={e => set('section', e.target.value)} placeholder="e.g. First Chair" />
          </div>

          <div className="dir-field">
            <label className="dir-label">Grade</label>
            <LineBox className="dir-input" value={form.grade ?? ''} onChange={e => set('grade', e.target.value)} placeholder="e.g. 10th" />
          </div>

          <div className="dir-field">
            <label className="dir-label">Status</label>
            <Pick className="dir-select" value={form.status} onChange={e => setStatus(e.target.value as Student['status'])}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Graduated">Graduated</option>
            </Pick>
          </div>

          {form.status !== 'Active' && (
            <div className="dir-field">
              <label className="dir-label">Why they left</label>
              <LineBox
                className="dir-input"
                value={form.archivedLabel ?? ''}
                onChange={e => set('archivedLabel', e.target.value)}
                placeholder="e.g. Withdrew September 2026"
              />
              <div className="dir-field-hint">
                Shown beside their name in the archive. Leaving it blank records only the
                status, so a year from now nobody can tell a withdrawal from a transfer.
                They come off every active roster either way, this quarter&rsquo;s grade
                report included.
              </div>
            </div>
          )}

          <div className="dir-contact-note">🔒 Visible to signed-in directors here in the roster. Never shown on the public site.</div>

          <label className="dir-checkbox-row">
            <input
              type="checkbox" className="tick"
              checked={isAdult}
              onChange={e => set('adult', e.target.checked)}
            />
            <span>
              Adult student, their own contact
              <span className="dir-field-hint" style={{ display: 'block', marginTop: 2 }}>
                {form.adult === undefined
                  ? 'Ticked automatically for anyone in a college group. Tick or untick to decide it yourself.'
                  : 'Set by hand. The email and phone below are theirs, and no parent or guardian is recorded.'}
              </span>
            </span>
          </label>

          <div className="dir-field">
            <label className="dir-label">Student Email</label>
            <LineBox className="dir-input" inputMode="email" autoComplete="email" value={contactForm.email} onChange={e => setContactForm(f => ({ ...f, email: e.target.value }))} placeholder="optional" />
          </div>

          <div className="dir-field">
            <label className="dir-label">Student Phone</label>
            <input
              className="dir-input"
              type="tel"
              inputMode="tel"
              value={contactForm.studentPhone}
              onChange={e => setContactForm(f => ({ ...f, studentPhone: e.target.value }))}
              placeholder="optional"
            />
            <div className="dir-field-hint">Theirs, not a parent's: this is the number a text to the class goes to.</div>
          </div>

          {/* An adult has no guardian section. Records already on the doc stay
              visible so nothing is trapped where it cannot be removed. */}
          <div className="dir-field" hidden={isAdult && contactForm.guardians.length === 0}>
            <label className="dir-label">Parents / Guardians</label>
            {isAdult && contactForm.guardians.length > 0 && (
              <div className="dir-field-hint" style={{ marginBottom: 6 }}>
                Not used for an adult student: nothing here is written to. Remove any that
                aren't theirs.
              </div>
            )}
            {!isAdult && contactForm.guardians.length === 0 && (
              <div className="dir-field-hint" style={{ marginBottom: 6 }}>No parents or guardians on file yet.</div>
            )}
            {contactForm.guardians.map((g, i) => (
              <div key={i} className="dir-guardian-edit">
                <div className="dir-guardian-edit-head">
                  <span className="dir-guardian-edit-num">Parent / Guardian {i + 1}</span>
                  <button type="button" className="dir-guardian-remove" onClick={() => removeGuardian(i)} aria-label={`Remove parent or guardian ${i + 1}`}>
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
                <div className="dir-field-row">
                  <div className="dir-field">
                    <label className="dir-label">Name</label>
                    <LineBox className="dir-input" value={g.name ?? ''} onChange={e => setGuardian(i, 'name', e.target.value)} placeholder="e.g. Maria Alvarez" />
                  </div>
                  <div className="dir-field">
                    <label className="dir-label">Relationship</label>
                    <LineBox className="dir-input" value={g.relation ?? ''} onChange={e => setGuardian(i, 'relation', e.target.value)} placeholder="e.g. Mother" />
                  </div>
                </div>
                <div className="dir-field-row">
                  <div className="dir-field">
                    <label className="dir-label">Email</label>
                    <LineBox className="dir-input" inputMode="email" value={g.email ?? ''} onChange={e => setGuardian(i, 'email', e.target.value)} placeholder="optional" />
                  </div>
                  <div className="dir-field">
                    <label className="dir-label">Phone</label>
                    <input className="dir-input" type="tel" inputMode="tel" value={g.phone ?? ''} onChange={e => setGuardian(i, 'phone', e.target.value)} placeholder="optional" />
                  </div>
                </div>
              </div>
            ))}
            {!isAdult && (
              <button type="button" className="dir-btn dir-btn-ghost dir-guardian-add" onClick={addGuardian}>
                <Plus size={14} /> Add parent / guardian
              </button>
            )}
          </div>

          {Object.keys(contactForm.extra).length > 0 && (
            <div className="dir-field">
              <label className="dir-label">Other imported details</label>
              {Object.entries(contactForm.extra).map(([k, v]) => (
                <div key={k} className="dir-field dir-extra-field">
                  <label className="dir-label dir-label-hint">{k}</label>
                  <LineBox className="dir-input" value={v} onChange={e => setExtra(k, e.target.value)} />
                </div>
              ))}
            </div>
          )}

          {student && onDelete && (
            confirmDelete ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>
                  Confirm Delete
                </button>
                <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            ) : (
              <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>
                Delete Student
              </button>
            )
          )}
        </div>
        {saveError && (
          <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={() => leave(onClose)}>Cancel</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !form.name.trim()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
