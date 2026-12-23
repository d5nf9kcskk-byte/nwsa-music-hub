import { useState } from 'react';
import { AttendanceView } from './AttendanceView';
import { TrackerView } from './TrackerView';
import { DirBack } from '../quiet/DirPageHead';

type Mode = 'roll' | 'tracker';

export function AttendanceTab({ initialEnsembleId, initialDate, initialEventId, onNavigate }: {
  initialEnsembleId?: string | null;
  initialDate?: string;
  initialEventId?: string;
  onNavigate?: import('../types-nav').DirNavigate;
}) {
  const [mode, setMode] = useState<Mode>('roll');

  return (
    <div>
      {mode === 'roll'
        // The Tracker is under More there (#quiet-pages).
        ? <AttendanceView initialEnsembleId={initialEnsembleId} initialDate={initialDate} initialEventId={initialEventId} onNavigate={onNavigate} onTracker={() => setMode('tracker')} />
        : (
          <>
            <DirBack to="Take Roll" title="Tracker" onBack={() => setMode('roll')} />
            <TrackerView onNavigate={onNavigate} />
          </>
        )}
    </div>
  );
}
