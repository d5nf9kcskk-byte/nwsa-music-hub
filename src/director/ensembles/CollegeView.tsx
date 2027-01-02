import { useMemo, useState } from 'react';
import { Plus, Settings2, UserPlus, ChevronRight, GraduationCap, Music } from 'lucide-react';
import { EnsembleManager } from '../roster/EnsembleManager';
import { EnsembleRosterEditor } from './EnsembleRosterEditor';
import { useEnsembles } from '../hooks/useEnsembles';
import { useStudents } from '../hooks/useStudents';
import { useEvents } from '../hooks/useEvents';
import {
  todayStr, parseDate, formatTimeRange, keepTimes, ensembleColor,
  collegeEnsembles, collegeClasses, groupKindLabel,
} from '../utils';
import { DirPageHead, MoreRow } from '../quiet/DirPageHead';
import type { DirNavigate } from '../types-nav';

/**
 * College area — dual-enrollment ensembles and classes in one place, kept
 * out of All Ensembles / All Classes so HS lists stay clean.
 */
export function CollegeView({ onNavigate }: { onNavigate: DirNavigate }) {
  const { ensembles } = useEnsembles();
  const { students } = useStudents();
  const { events } = useEvents();
  const [managing, setManaging] = useState<'list' | 'new-ensemble' | 'new-class' | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);

  const today = todayStr();
  const ens = useMemo(
    () => collegeEnsembles([...ensembles].sort((a, b) => a.order - b.order)),
    [ensembles],
  );
  const classes = useMemo(
    () => collegeClasses([...ensembles].sort((a, b) => a.order - b.order)),
    [ensembles],
  );
  const memberCount = (id: string) =>
    students.filter(s => s.status === 'Active' && s.ensembleIds?.includes(id)).length;
  const nextMeeting = (id: string) =>
    events
      .filter(e =>
        (e.type === 'Class' || e.type === 'Rehearsal')
        && e.status !== 'Cancelled'
        && e.date >= today
        && e.ensembleIds.includes(id),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99'))[0];

  const addingGroup = ensembles.find(e => e.id === addingTo);

  function row(e: (typeof ensembles)[number]) {
    const count = memberCount(e.id);
    const next = nextMeeting(e.id);
    const kind = groupKindLabel(e);
    return (
      <div key={e.id} className="dir-ens-row">
        <span className="dir-ens-swatch" style={{ background: ensembleColor(e) }} />
        <button
          className="dir-ens-info"
          style={{ background: 'none', border: 'none', textAlign: 'left', padding: 0, cursor: 'pointer' }}
          onClick={() => onNavigate('ensembleHub', { ensembleId: e.id })}
        >
          <div className="dir-ens-name">
            {e.name} <ChevronRight size={14} style={{ verticalAlign: '-2px', opacity: 0.5 }} />
          </div>
          <div className="dir-ens-sub">
            {e.courseCode ? `${e.courseCode}\u00a0· ` : ''}
            {kind ? `${kind}\u00a0· ` : ''}
            {count} student{count === 1 ? '' : 's'}
            {e.term ? `\u00a0· ${e.term}` : ''}
            {e.conductorName ? `\u00a0· ${e.conductorName}` : ''}
            {next && `\u00a0· next ${parseDate(next.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}${next.startTime ? ` ${keepTimes(formatTimeRange(next.startTime, next.endTime))}` : ''}`}
          </div>
        </button>
        <button
          className="dir-btn dir-btn-ghost dir-sc-small"
          style={{ flexShrink: 0 }}
          onClick={() => setAddingTo(e.id)}
        >
          <UserPlus size={14} style={{ verticalAlign: '-2px' }} /> Add students
        </button>
      </div>
    );
  }

  return (
    <div className="dir-tab-page">
      <div className="dir-page-body">
        <DirPageHead
          title="College"
          main={{ label: 'New College Class', Icon: Plus, onClick: () => setManaging('new-class') }}
          more={<>
            <MoreRow label="New College Ensemble" note="A group that rehearses and performs" Icon={Music} onClick={() => setManaging('new-ensemble')} />
            <MoreRow label="Edit / Reorder" note="Names, colors, terms and the order of the list" Icon={Settings2} onClick={() => setManaging('list')} />
          </>}
        />

        <h2 className="dir-section-title" style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Music size={16} /> College Ensembles
        </h2>
        {ens.length === 0 ? (
          <div className="dir-empty-inline">No college ensembles yet. Add one under More, or set up the whole college program on Setup and tools, in the menu.</div>
        ) : ens.map(row)}

        <h2 className="dir-section-title" style={{ marginTop: 22, display: 'flex', alignItems: 'center', gap: 8 }}>
          <GraduationCap size={16} /> College Classes
        </h2>
        {classes.length === 0 ? (
          <div className="dir-empty-inline">No college classes yet. Tap New College Class, or set up the whole college program on Setup and tools, in the menu.</div>
        ) : classes.map(row)}
      </div>

      {managing && (
        <EnsembleManager
          startNew={managing === 'new-ensemble' || managing === 'new-class'}
          defaultKind={managing === 'new-class' ? 'class' : 'ensemble'}
          defaultCollegeLevel
          onCreated={id => { setManaging(null); setAddingTo(id); }}
          onClose={() => setManaging(null)}
        />
      )}
      {addingGroup && (
        <EnsembleRosterEditor
          ensembleId={addingGroup.id}
          ensembleName={addingGroup.name}
          onNavigate={onNavigate}
          onClose={() => setAddingTo(null)}
        />
      )}
    </div>
  );
}
