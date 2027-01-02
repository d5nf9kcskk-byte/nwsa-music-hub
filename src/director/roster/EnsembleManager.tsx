import { LineBox } from '../../shared/LineBox';
import { useState } from 'react';
import { ChevronUp, ChevronDown, ChevronLeft, Pencil, Plus, CalendarDays } from 'lucide-react';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { ensembleColor, ENSEMBLE_PALETTE, toDateStr, parseDate, WEEKDAY_LABELS, isClassGroup } from '../utils';
import { useModalA11y } from '../../shared/useModalA11y';
import type { Ensemble } from '../types';
import { whenQueued } from '../writeStatus';

// Build-time literal (vite.config.ts `define`).
declare const __ORG_PERSONNEL__: boolean;

interface Props {
  onClose: () => void;
  /** Open straight into the "New Ensemble" form (Ensembles page shortcut). */
  startNew?: boolean;
  /** Default kind when creating from the Classes page. */
  defaultKind?: NonNullable<Ensemble['kind']>;
  /** Default college flag when creating from the College page. */
  defaultCollegeLevel?: boolean;
  /** Called with the new ensemble's id after a create, so the caller can
   *  jump straight to "add students" — the step directors kept missing. */
  onCreated?: (id: string) => void;
}

export function EnsembleManager({ onClose, startNew, defaultKind, defaultCollegeLevel, onCreated }: Props) {
  const { ensembles, addEnsemble, updateEnsemble, deleteEnsemble } = useEnsembles();
  const { addEvent } = useEvents();
  const [editing, setEditing] = useState<Ensemble | 'new' | null>(startNew ? 'new' : null);
  const [generating, setGenerating] = useState<Ensemble | null>(null);

  async function move(e: Ensemble, dir: -1 | 1) {
    const sorted = [...ensembles].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex(x => x.id === e.id);
    const swapWith = sorted[idx + dir];
    if (!swapWith) return;
    await Promise.all([
      updateEnsemble(e.id, { order: swapWith.order }),
      updateEnsemble(swapWith.id, { order: e.order }),
    ]);
  }

  if (editing) {
    return (
      <EnsembleForm
        ensemble={editing === 'new' ? null : editing}
        defaultKind={editing === 'new' ? defaultKind : undefined}
        defaultCollegeLevel={editing === 'new' ? defaultCollegeLevel : undefined}
        nextOrder={(ensembles.reduce((m, e) => Math.max(m, e.order), 0)) + 1}
        onSave={async data => {
          if (editing === 'new') {
            const id = await addEnsemble(data);
            if (id && onCreated) { onCreated(id); return; }
          } else {
            await updateEnsemble(editing.id, data);
          }
        }}
        onDelete={editing !== 'new' ? async () => deleteEnsemble(editing.id) : undefined}
        onBack={() => setEditing(null)}
        onClose={onClose}
      />
    );
  }

  if (generating) {
    return (
      <GenerateRehearsalsForm
        ensemble={generating}
        onGenerate={async events => {
          await Promise.all(events.map(e => addEvent(e)));
          setGenerating(null);
        }}
        onBack={() => setGenerating(null)}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">Manage Ensembles</span>
          <button className="dir-drawer-close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          {ensembles.map((e, i) => (
            <div key={e.id} className="dir-ens-row">
              <span className="dir-ens-swatch" style={{ background: ensembleColor(e) }} />
              <div className="dir-ens-info" onClick={() => setEditing(e)}>
                <div className="dir-ens-name">{e.name}</div>
                {e.defaultLocation && <div className="dir-ens-sub">{e.defaultLocation}</div>}
              </div>
              {/* One group, so on a phone all four drop under the name together. */}
              <div style={{ display: 'flex', gap: 10, marginLeft: 'auto' }}>
                <button className="dir-icon-btn" disabled={i === 0} onClick={() => move(e, -1)} aria-label="Move up">
                  <ChevronUp size={18} />
                </button>
                <button className="dir-icon-btn" disabled={i === ensembles.length - 1} onClick={() => move(e, 1)} aria-label="Move down">
                  <ChevronDown size={18} />
                </button>
                <button className="dir-icon-btn" onClick={() => setGenerating(e)} aria-label="Generate meetings" title="Generate meetings">
                  <CalendarDays size={16} />
                </button>
                <button className="dir-icon-btn" onClick={() => setEditing(e)} aria-label="Edit">
                  <Pencil size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-primary" onClick={() => setEditing('new')}>
            <Plus size={16} style={{ verticalAlign: '-3px' }} /> Add Ensemble
          </button>
        </div>
      </div>
    </div>
  );
}

interface FormProps {
  ensemble: Ensemble | null;
  defaultKind?: NonNullable<Ensemble['kind']>;
  defaultCollegeLevel?: boolean;
  nextOrder: number;
  onSave: (data: Omit<Ensemble, 'id'>) => Promise<void>;
  onDelete?: () => Promise<void>;
  onBack: () => void;
  onClose: () => void;
}

function EnsembleForm({ ensemble, defaultKind, defaultCollegeLevel, nextOrder, onSave, onDelete, onBack, onClose }: FormProps) {
  const [name, setName] = useState(ensemble?.name ?? '');
  const [conductorName, setConductorName] = useState(ensemble?.conductorName ?? '');
  const [color, setColor] = useState(ensemble?.color ?? '');
  const [location, setLocation] = useState(ensemble?.defaultLocation ?? '');
  const [startTime, setStartTime] = useState(ensemble?.defaultStartTime ?? '');
  const [endTime, setEndTime] = useState(ensemble?.defaultEndTime ?? '');
  const [kind, setKind] = useState<NonNullable<Ensemble['kind']>>(ensemble?.kind ?? defaultKind ?? 'ensemble');
  const [collegeLevel, setCollegeLevel] = useState(!!(ensemble?.collegeLevel ?? defaultCollegeLevel));
  const [courseCode, setCourseCode] = useState(ensemble?.courseCode ?? '');
  const [term, setTerm] = useState(ensemble?.term ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { typed, leave } = useLeaveForm({ name, conductorName, color, location, startTime, endTime, kind, collegeLevel, courseCode, term });
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(onBack), true, { closeOnBack: true });

  async function handleSave() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await whenQueued(onSave({
        name: name.trim(),
        conductorName: conductorName.trim() || undefined,
        kind,
        collegeLevel: collegeLevel ? true : undefined,
        // Empty string, not undefined: these hooks drop an undefined from the
        // update rather than clearing the field, so a course number or a
        // semester the director deletes would otherwise survive forever.
        courseCode: courseCode.trim(),
        term: term.trim(),
        order: ensemble?.order ?? nextOrder,
        color: color || undefined,
        defaultLocation: location || undefined,
        defaultStartTime: startTime || undefined,
        defaultEndTime: endTime || undefined,
        meetingDays: ensemble?.meetingDays,
      }));
      onBack();
    } catch {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    setSaving(true);
    try {
      await onDelete();
      onClose();
    } catch {
      setSaving(false);
    }
  }

  return (
    <div className="dir-drawer-overlay" data-typed={typed} {...backdropClose(() => leave(onClose))}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={ensemble ? 'Edit Ensemble' : 'New Ensemble'} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <button className="dir-drawer-back" onClick={() => leave(onBack)}><ChevronLeft size={18} /> Back</button>
          <span className="dir-drawer-title">{__ORG_PERSONNEL__ ? (ensemble ? 'Edit Ensemble' : 'New Ensemble') : ensemble ? 'Edit Group' : 'New Group'}</span>
          {ensemble && <ShareButton className="dir-link-btn" url={publicLink(`/ensemble/${ensemble.id}`)} title={ensemble.name} />}
          <button className="dir-drawer-close" onClick={() => leave(onClose)}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-field">
            <label className="dir-label">Name *</label>
            <LineBox className="dir-input" value={name} onChange={e => setName(e.target.value)} placeholder={__ORG_PERSONNEL__ ? 'e.g. Chamber Orchestra' : 'e.g. Jazz Ensemble'} />
          </div>

          {/* Personnel builds list performing groups only: a class or college
              group would vanish from every list there. */}
          {__ORG_PERSONNEL__ ? null : <div className="dir-field">
            <label className="dir-label">What kind of group</label>
            <div className="dir-segment">
              <button type="button" className={`dir-segment-btn ${kind === 'ensemble' ? 'active' : ''}`} onClick={() => setKind('ensemble')}>
                Ensemble
              </button>
              <button type="button" className={`dir-segment-btn ${kind === 'class' ? 'active' : ''}`} onClick={() => setKind('class')}>
                Class
              </button>
              <button type="button" className={`dir-segment-btn ${kind === 'masterclass' ? 'active' : ''}`} onClick={() => setKind('masterclass')}>
                Master class
              </button>
            </div>
            <div className="dir-field-hint">
              {kind === 'ensemble'
                ? 'Rehearses and performs: repertoire, concerts, the public ensembles list.'
                : kind === 'class'
                  ? 'Meets, has a roster, and takes roll. Covers units and chapters instead of repertoire, and never lands on a concert.'
                  : 'A class the students play in: each meeting picks who performs and what they bring. Rosters and roll, but no concerts.'}
            </div>
            <label className="dir-checkbox-row" style={{ marginTop: 8 }}>
              <input type="checkbox" className="tick" checked={collegeLevel} onChange={e => setCollegeLevel(e.target.checked)} />
              <span>
                {kind === 'ensemble' ? 'College ensemble' : 'College class'}
                {' '}
                <span className="dir-label-hint">
                  {kind === 'ensemble'
                    ? 'lists under College Ensembles, not All Ensembles'
                    : 'dual enrollment: lists under College Classes'}
                </span>
              </span>
            </label>
          </div>}

          <div className="dir-field">
            <label className="dir-label">
              Conductor <span className="dir-label-hint">{__ORG_PERSONNEL__ ? 'printed on concert programs' : 'printed on concert programs, e.g. "Dr. Hyunjee Chung"'}</span>
            </label>
            <LineBox className="dir-input" value={conductorName} onChange={e => setConductorName(e.target.value)} placeholder={__ORG_PERSONNEL__ ? 'Full name' : 'e.g. Hyunjee Chung'} />
          </div>

          {/* Shown on a class page beside the room and the time. A college
              student is registered under this number and is asked for it by
              everyone outside this building. */}
          {/* `collegeLevel ||`, not kind alone: College Chamber Orchestra and
              College Vocal Ensemble are kind:'ensemble', and a dual-enrollment
              ensemble has a catalog number and a semester like any other
              course. */}
          {(collegeLevel || kind !== 'ensemble') && (
            <div className="dir-field-row">
              <div className="dir-field">
                <label className="dir-label">
                  Course number <span className="dir-label-hint">optional, e.g. "MUH 3211"</span>
                </label>
                <LineBox className="dir-input" value={courseCode} onChange={e => setCourseCode(e.target.value)} placeholder="e.g. MUH 3211" />
              </div>
              <div className="dir-field">
                <label className="dir-label">
                  Semester <span className="dir-label-hint">optional, e.g. "Fall 2026"</span>
                </label>
                <LineBox className="dir-input" value={term} onChange={e => setTerm(e.target.value)} placeholder="e.g. Fall 2026" />
              </div>
            </div>
          )}

          <div className="dir-field">
            <label className="dir-label">Color</label>
            <div className="dir-swatch-group">
              {ENSEMBLE_PALETTE.map(c => (
                <button
                  key={c}
                  type="button"
                  className={`dir-swatch ${color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Default Location</label>
            <LineBox className="dir-input" value={location} onChange={e => setLocation(e.target.value)} placeholder={__ORG_PERSONNEL__ ? 'e.g. Rehearsal hall' : 'e.g. Band Room'} />
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Default Start</label>
              <input className="dir-input" type="time" value={startTime} onChange={e => setStartTime(e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label">Default End</label>
              <input className="dir-input" type="time" value={endTime} onChange={e => setEndTime(e.target.value)} />
            </div>
          </div>

          {ensemble && onDelete && (
            confirmDelete ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>Confirm Delete</button>
                <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            ) : (
              <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>Delete Ensemble</button>
            )
          )}
        </div>
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={() => leave(onBack)}>Back</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !name.trim()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Rehearsal generator ─────────────────────────────────────


import type { CalendarEvent } from '../types';
import { ShareButton } from '../../shared/ShareButton';
import { publicLink } from '../shareLink';
import { backdropClose } from '../../shared/backdropClose';
import { useLeaveForm } from '../useLeaveForm';

function GenerateRehearsalsForm({ ensemble, onGenerate, onBack, onClose }: {
  ensemble: Ensemble;
  onGenerate: (events: Omit<CalendarEvent, 'id'>[]) => Promise<void>;
  onBack: () => void;
  onClose: () => void;
}) {
  const today = toDateStr(new Date());
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState('');
  const [days, setDays] = useState<number[]>(ensemble.meetingDays ?? []);
  const [startTime, setStartTime] = useState(ensemble.defaultStartTime ?? '');
  const [endTime, setEndTime] = useState(ensemble.defaultEndTime ?? '');
  const [location, setLocation] = useState(ensemble.defaultLocation ?? '');
  const { typed, leave } = useLeaveForm({ fromDate, toDate, days, startTime, endTime, location });
  const panelRef = useModalA11y<HTMLDivElement>(() => leave(onBack), true, { closeOnBack: true });
  const [saving, setSaving] = useState(false);

  // A class generates meetings, an ensemble generates rehearsals — same form,
  // one noun so the labels never claim Music Theory is rehearsing.
  const noun = isClassGroup(ensemble) ? 'meeting' : 'rehearsal';
  const Noun = isClassGroup(ensemble) ? 'Meetings' : 'Rehearsals';

  function toggleDay(d: number) {
    setDays(ds => ds.includes(d) ? ds.filter(x => x !== d) : [...ds, d]);
  }

  /** Preview: list of dates that would be generated. */
  function previewDates(): string[] {
    if (!fromDate || !toDate || days.length === 0) return [];
    const result: string[] = [];
    const cursor = parseDate(fromDate);
    const end = parseDate(toDate);
    while (cursor <= end) {
      if (days.includes(cursor.getDay())) result.push(toDateStr(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return result;
  }

  const preview = previewDates();

  async function handleGenerate() {
    if (preview.length === 0) return;
    setSaving(true);
    try {
      const events: Omit<CalendarEvent, 'id'>[] = preview.map(date => ({
        // A class meets, it doesn't rehearse (#classes) — generating
        // 'Rehearsal' rows for Music Theory put it in rehearsal filters and
        // on the "next rehearsal" line of every class.
        type: isClassGroup(ensemble) ? 'Class' : 'Rehearsal',
        ensembleIds: [ensemble.id],
        date,
        startTime: startTime || undefined,
        endTime: endTime || undefined,
        location: location || undefined,
        status: 'Scheduled',
      }));
      await onGenerate(events);
    } catch {
      setSaving(false);
    }
  }

  return (
    <div className="dir-drawer-overlay" data-typed={typed} {...backdropClose(() => leave(onClose))}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={`Generate ${Noun}`} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <button className="dir-drawer-back" onClick={() => leave(onBack)}><ChevronLeft size={18} /> Back</button>
          <span className="dir-drawer-title">Generate {Noun}&nbsp;· {ensemble.name}</span>
          <button className="dir-drawer-close" onClick={() => leave(onClose)}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">From *</label>
              <input className="dir-input" type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label">To *</label>
              <input className="dir-input" type="date" value={toDate} onChange={e => setToDate(e.target.value)} />
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Rehearsal days *</label>
            <div className="dir-day-row">
              {WEEKDAY_LABELS.map((name, d) => (
                <button
                  key={d} type="button"
                  className={`dir-day-btn ${days.includes(d) ? 'active' : ''}`}
                  onClick={() => toggleDay(d)}
                >
                  {name.slice(0, 1)}
                </button>
              ))}
            </div>
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Start time</label>
              <input className="dir-input" type="time" value={startTime} onChange={e => setStartTime(e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label">End time</label>
              <input className="dir-input" type="time" value={endTime} onChange={e => setEndTime(e.target.value)} />
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Location</label>
            <LineBox className="dir-input" value={location} onChange={e => setLocation(e.target.value)} placeholder={__ORG_PERSONNEL__ ? 'e.g. Rehearsal hall' : 'e.g. Band Room'} />
          </div>

          {preview.length > 0 && (
            <div className="dir-gen-preview">
              <div className="dir-gen-preview-count">{preview.length} {noun}{preview.length === 1 ? '' : 's'} will be created</div>
              <div className="dir-gen-preview-dates">
                {preview.slice(0, 6).map(d => (
                  <span key={d} className="dir-gen-preview-date">
                    {parseDate(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                ))}
                {preview.length > 6 && <span className="dir-gen-preview-date dir-muted">+{preview.length - 6} more</span>}
              </div>
            </div>
          )}

          {fromDate && toDate && days.length > 0 && preview.length === 0 && (
            <div className="dir-empty-inline">No {noun}s fall on the selected days in this range.</div>
          )}
        </div>
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={() => leave(onBack)}>Back</button>
          <button
            className="dir-btn dir-btn-primary"
            onClick={handleGenerate}
            disabled={saving || preview.length === 0}
          >
            {saving ? 'Generating…' : `Generate ${preview.length > 0 ? preview.length : ''} ${Noun}`}
          </button>
        </div>
      </div>
    </div>
  );
}
