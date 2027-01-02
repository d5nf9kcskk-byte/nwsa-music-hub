import { Pick } from '../../shared/Pick';
import { useState, useEffect, useMemo } from 'react';
import { RichTextArea } from '../components/RichTextArea';
import { todayStr } from '../utils';
import { recordActivity } from '../hooks/useActivityLog';
import { useModalA11y } from '../../shared/useModalA11y';
import { useLeaveForm } from '../useLeaveForm';
import type { ProgressNote, Student } from '../types';
import { whenQueued } from '../writeStatus';
import { backdropClose } from '../../shared/backdropClose';
import { plainError } from '../../shared/plainError';

interface Props {
  note: ProgressNote | null;
  students: Student[];
  defaultStudentId?: string;
  onSave: (data: Omit<ProgressNote, 'id'>) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

const CATEGORIES = ['General', 'Technique', 'Intonation', 'Rhythm', 'Sight-reading', 'Performance'];

export function NoteForm({ note, students, defaultStudentId, onSave, onDelete, onClose }: Props) {
  const [form, setForm] = useState<Omit<ProgressNote, 'id'>>({
    studentId: defaultStudentId ?? '',
    date: todayStr(),
    content: '',
    category: 'General',
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const opened = useMemo<Omit<ProgressNote, 'id'>>(() => {
    if (note) {
      const { id: _id, ...rest } = note;
      return rest;
    }
    return {
      studentId: defaultStudentId ?? students[0]?.id ?? '',
      date: todayStr(),
      content: '',
      category: 'General',
    };
  }, [note, defaultStudentId, students]);
  useEffect(() => { setForm(opened); }, [opened]);
  const { typed, leave } = useLeaveForm(form, opened);
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(onClose), true, { closeOnBack: true });

  function set<K extends keyof typeof form>(k: K, v: typeof form[K]) {
    setForm(f => ({ ...f, [k]: v }));
  }

  async function handleSave() {
    if (!form.studentId || !form.content.trim()) return;
    setSaving(true);
    setSaveError('');
    try {
      await whenQueued(onSave(form));
      recordActivity('notes.save', students.find(s => s.id === form.studentId)?.name);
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

  const activeStudents = students.filter(s => s.status === 'Active');

  return (
    <div className="dir-drawer-overlay" data-typed={typed} {...backdropClose(() => leave(onClose))}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={note ? 'Edit Note' : 'New Note'} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{note ? 'Edit Note' : 'New Note'}</span>
          <button className="dir-drawer-close" onClick={() => leave(onClose)}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-field">
            <label className="dir-label">Student *</label>
            <Pick className="dir-select" value={form.studentId} onChange={e => set('studentId', e.target.value)}>
              <option value="">Select student…</option>
              {activeStudents.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Pick>
          </div>

          <div className="dir-field">
            <label className="dir-label">Date</label>
            <input className="dir-input" type="date" value={form.date} onChange={e => set('date', e.target.value)} />
          </div>

          <div className="dir-field">
            <label className="dir-label">Category</label>
            <Pick className="dir-select" value={form.category ?? ''} onChange={e => set('category', e.target.value)}>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </Pick>
          </div>

          <div className="dir-field">
            <label className="dir-label">Note *</label>
            <RichTextArea
              value={form.content}
              onChange={v => set('content', v)}
              rows={6}
              placeholder="Progress observation, goal, or feedback…"
            />
          </div>

          {note && onDelete && (
            confirmDelete ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>Confirm Delete</button>
                <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            ) : (
              <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>Delete</button>
            )
          )}
        </div>
        {saveError && (
          <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={() => leave(onClose)}>Cancel</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !form.studentId || !form.content.trim()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
