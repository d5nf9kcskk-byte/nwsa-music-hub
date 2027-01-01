import { useState } from 'react';
import { History } from 'lucide-react';
import { useCurrentDirector } from '../currentDirector';
import { hasDirectorRole } from '../hooks/useDirectors';
import { HistoryList } from './HistoryList';
import { useHistory } from './useHistory';

/** One record's own history (#history), where the record is: a player's card, a contract, a call. The Owner's alone. */
export function RecordHistory(props: { doc?: string; player?: string }) {
  const [open, setOpen] = useState(false);
  if (!hasDirectorRole(useCurrentDirector(), 'owner')) return null;
  return (
    <div className="hist-record">
      <button type="button" className="dir-tool-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}><History size={16} aria-hidden /> {open ? 'Hide who changed what' : 'Who changed what'}</button>
      {open && <Rows {...props} />}
    </div>
  );
}

function Rows(props: { doc?: string; player?: string }) {
  const { rows, state, older } = useHistory({ ...props, opened: true });
  if (state === 'error') return <p className="hist-note" role="alert">The history did not load. Check your connection, then open this again.</p>;
  if (state === 'loading') return <p className="hist-note" role="status">Loading…</p>;
  if (!rows.length) return <p className="hist-note">Nothing yet. The history begins on the day it was added to the Hub.</p>;
  return <><HistoryList rows={rows} />{older && <button type="button" className="dir-tool-btn" onClick={older}>Show older</button>}</>;
}
