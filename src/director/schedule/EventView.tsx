import { useLayoutEffect, type MouseEvent } from 'react';
import { ChevronLeft, Pencil } from 'lucide-react';
import { PublicEvent } from '../../public/PublicEvent';
import { OfficeEvent } from '../../public/officeEvent';
import { resolvedPubTheme } from '../../public/theme';
import { leaveOverlays } from '../../shared/overlayBack';
import { useOpened } from '../historyOut';
import { RecordHistory } from '../history/RecordHistory';

/**
 * An event on the office calendar, as a player sees it (#view-first): the
 * members' own event page, never a copy of it, with Edit at the top.
 * `address` is this event's own, so Back from a link on the page lands here.
 */
export function EventView({ id, from, address, onBack, onEdit }: {
  id: string; from: string; address: string; onBack: () => void; onEdit: () => void;
}) {
  useOpened('call.open', `events/${id}`, ''); // the history looks its name up
  // The members' pages are drawn light or dark by <html>, the office by its
  // own switch: while one shows inside the other, <html> follows the office.
  useLayoutEffect(() => {
    const shell = document.querySelector<HTMLElement>('.dir-app');
    if (!shell) return;
    const follow = () => { document.documentElement.dataset.pubTheme = shell.dataset.dirTheme === 'dark' ? 'dark' : 'light'; };
    follow();
    const watch = new MutationObserver(follow);
    watch.observe(shell, { attributeFilter: ['data-dir-theme'] });
    return () => { watch.disconnect(); document.documentElement.dataset.pubTheme = resolvedPubTheme(); };
  }, []);
  // A link on the page opens the members' side. The calendar's Back entry
  // becomes this event's address first: left as it was, closing the calendar
  // would pop it and undo the move, and with its mark on, Back would pass it by (overlayBack.ts).
  function leaving(e: MouseEvent) {
    const a = (e.target as Element).closest('a');
    if (!a || a.target || a.origin !== window.location.origin || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    window.history.replaceState({ ...window.history.state, __nwsaOverlay: undefined }, '', address);
    leaveOverlays();
  }
  return (
    <div className="dir-event-view" onClickCapture={leaving}>
      <div className="dir-event-view-bar">
        <button type="button" className="dir-day-back" onClick={onBack}><ChevronLeft size={18} aria-hidden /> {from}</button>
        <button type="button" className="dir-btn dir-btn-primary dir-btn-compact" onClick={onEdit}><Pencil size={16} aria-hidden /> Edit</button>
      </div>
      <OfficeEvent.Provider value={id}><PublicEvent /></OfficeEvent.Provider>
      <RecordHistory doc={`events/${id}`} />
    </div>
  );
}
