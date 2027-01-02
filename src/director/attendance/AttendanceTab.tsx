import { lazy, Suspense, useState } from 'react';
import { AttendanceView } from './AttendanceView';
import { reloadOnce } from '../../shared/reloadOnce';
import { DirBack } from '../quiet/DirPageHead';

declare const __ORG_PERSONNEL__: boolean;

// Its charts are 300 kB, and Take Roll opens without them. An AISO build has neither.
const TrackerView = __ORG_PERSONNEL__ ? null as never : lazy(() => reloadOnce('nwsa.screenReload', import('./TrackerView')).then(m => ({ default: m.TrackerView })));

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
            <Suspense fallback={<p className="dir-loading" role="status">Loading…</p>}><TrackerView onNavigate={onNavigate} /></Suspense>
          </>
        )}
    </div>
  );
}
