import { useMemo, useState } from 'react';
import { Plus, Settings2, UserPlus, ChevronRight } from 'lucide-react';
import { EnsembleManager } from '../roster/EnsembleManager';
import { EnsembleRosterEditor } from './EnsembleRosterEditor';
import { useEnsembles } from '../hooks/useEnsembles';
import { useStudents } from '../hooks/useStudents';
import { useEvents } from '../hooks/useEvents';
import { todayStr, parseDate, formatTimeRange, keepTimes, ensembleColor, highSchoolClasses, isClassGroup, groupKindLabel } from '../utils';
import { DirPageHead, MoreRow } from '../quiet/DirPageHead';
import type { DirNavigate } from '../types-nav';

declare const __ORG_PERSONNEL__: boolean;

/**
 * All Classes — high-school classes only (#classes, #college). College
 * dual-enrollment courses live on the College tab.
 */
export function ClassesView({ onNavigate }: { onNavigate: DirNavigate }) {
  const { ensembles } = useEnsembles();
  const { students } = useStudents();
  const { events } = useEvents();
  const [managing, setManaging] = useState<'list' | 'new' | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);

  const today = todayStr();
  const classes = useMemo(
    () => highSchoolClasses([...ensembles].sort((a, b) => a.order - b.order)),
    [ensembles],
  );
  const memberCount = (id: string) =>
    students.filter(s => s.status === 'Active' && s.ensembleIds?.includes(id)).length;
  const nextMeeting = (id: string) =>
    events
      .filter(e => (e.type === 'Class' || e.type === 'Rehearsal') && e.status !== 'Cancelled' && e.date >= today && e.ensembleIds.includes(id))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99'))[0];

  const addingClass = ensembles.find(e => e.id === addingTo);

  return (
    <div className="dir-tab-page">
      <div className="dir-page-body">
        <DirPageHead
          title="Classes"
          main={{ label: 'New Class', Icon: Plus, onClick: () => setManaging('new') }}
          more={<MoreRow label="Edit / Reorder" note="Names, colors, teachers and the order of the list" Icon={Settings2} onClick={() => setManaging('list')} />}
        />

        {classes.length === 0 ? (
          <div className="dir-empty-inline">
            No classes yet. Tap <strong>New Class</strong>{__ORG_PERSONNEL__ ? ' to create one.' : ' to create one, or open Setup and tools in the menu for the NWSA theory, choir and string master classes.'}
          </div>
        ) : (
          classes.map(e => {
            const count = memberCount(e.id);
            const next = nextMeeting(e.id);
            return (
              <div key={e.id} className="dir-ens-row">
                <span className="dir-ens-swatch" style={{ background: ensembleColor(e) }} />
                <button
                  className="dir-ens-info"
                  style={{ background: 'none', border: 'none', textAlign: 'left', padding: 0, cursor: 'pointer' }}
                  onClick={() => onNavigate('ensembleHub', { ensembleId: e.id })}
                >
                  <div className="dir-ens-name">{e.name} <ChevronRight size={14} style={{ verticalAlign: '-2px', opacity: 0.5 }} /></div>
                  <div className="dir-ens-sub">
                    {count} student{count === 1 ? '' : 's'}
                    {count === 0 && '. Add some below'}
                    {`\u00a0· ${groupKindLabel(e)}`}
                    {next && `\u00a0· next meeting ${parseDate(next.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}${next.startTime ? ` ${keepTimes(formatTimeRange(next.startTime, next.endTime))}` : ''}`}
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
          })
        )}
      </div>

      {managing && (
        <EnsembleManager
          startNew={managing === 'new'}
          defaultKind="class"
          onCreated={id => { setManaging(null); setAddingTo(id); }}
          onClose={() => setManaging(null)}
        />
      )}

      {addingClass && isClassGroup(addingClass) && (
        <EnsembleRosterEditor
          ensembleId={addingClass.id}
          ensembleName={addingClass.name}
          onNavigate={onNavigate}
          onClose={() => setAddingTo(null)}
        />
      )}
    </div>
  );
}
