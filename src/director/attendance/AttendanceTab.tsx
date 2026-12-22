import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { AttendanceView } from './AttendanceView';
import { TrackerView } from './TrackerView';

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
            <div className="dir-quiet-top">
              <button type="button" className="dir-day-back dir-back" onClick={() => setMode('roll')}><ChevronLeft size={18} /> Take Roll</button>
              <h2 className="dir-back-title">Tracker</h2>
            </div>
            <TrackerView onNavigate={onNavigate} />
          </>
        )}
    </div>
  );
}
