import { useState, type ComponentType } from 'react';
import { CalendarPlus } from 'lucide-react';

declare const __ORG_PERSONNEL__: boolean;

export interface CalendarSheetProps { first: 'calls' | 'all'; onClose: () => void }

/**
 * "Sync to my calendar" (#member-calendar, personnel builds only): the one way
 * the calendar leaves a members-only Hub. A live calendar in the person's own
 * calendar app, by a private link of their own, never a file and never one
 * event at a time (Grant, 2026-12-31: "if there's a change, they won't see
 * it"). The sheet loads on the tap, with the sign-in it needs. `first` is what
 * a player's sheet opens on: their own calls, or everything.
 */
export function CalendarSync({ first = 'all', className }: { first?: CalendarSheetProps['first']; className?: string }) {
  const [Sheet, setSheet] = useState<ComponentType<CalendarSheetProps> | null>(null);
  const [failed, setFailed] = useState(false);
  function open() {
    setFailed(false);
    if (__ORG_PERSONNEL__) void import('../director/member/CalendarSyncSheet').then(m => setSheet(() => m.CalendarSyncSheet), () => setFailed(true));
  }
  return (
    <>
      <button type="button" className={className} onClick={open}><CalendarPlus size={15} aria-hidden /> Sync to my calendar</button>
      {failed && <span role="alert"> That did not open. Check your connection and try again.</span>}
      {Sheet && <Sheet first={first} onClose={() => setSheet(null)} />}
    </>
  );
}
