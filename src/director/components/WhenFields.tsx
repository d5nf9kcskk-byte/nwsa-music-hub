import { useId, type ReactNode } from 'react';
import { Clock } from 'lucide-react';
import { TAKE_DOWN_PRESETS } from '../../shared/whenPick';

/**
 * Post later and expire (#send-later): ONE block on the announcement form and
 * on Write to players. Grant, 2026-12-19: "the post time and expire time
 * should be in the same block. It shouldn't be two different things." Tick
 * rows: "Post now" (ticked) or "Post later", which shows a date and a time;
 * then "Expire post", unticked, which shows a date and a time when ticked.
 * One plain sentence under it says what will happen; the caller writes it,
 * since only it knows what "goes up" means. Times are the org's
 * (src/shared/whenPick.ts). Another row joins the block as one more child.
 */
export function WhenCard({ children, summary }: { children: ReactNode; summary: ReactNode }) {
  return (
    <fieldset className="dir-field dir-schedule dir-when">
      <legend className="dir-label">When</legend>
      {children}
      <p className="dir-field-hint dir-when-summary" aria-live="polite"><Clock size={13} aria-hidden="true" /> <span>{summary}</span></p>
    </fieldset>
  );
}

function DateTime({ what, date, time, onDate, onTime }: { what: string; date: string; time: string; onDate: (v: string) => void; onTime: (v: string) => void }) {
  return (
    <div className="dir-when-pick">
      <input className="dir-input" type="date" value={date} onChange={e => onDate(e.target.value)} aria-label={`${what} date`} />
      <input className="dir-input" type="time" value={time} onChange={e => onTime(e.target.value)} aria-label={`${what} time`} />
    </div>
  );
}

/** "Post now" or "Post later" (Write to players: "Send"), later on a date and time. */
export function SendWhen({ verb, later, date, time, onLater, onDate, onTime }: {
  verb: 'Post' | 'Send'; later: boolean; date: string; time: string;
  onLater: (later: boolean) => void; onDate: (v: string) => void; onTime: (v: string) => void;
}) {
  const name = useId();
  return (
    <div className="dir-when-group">
      <label className="tick-row">
        <input type="radio" className="tick" name={name} checked={!later} onChange={() => onLater(false)} /> {verb} now
      </label>
      <label className="tick-row">
        <input type="radio" className="tick" name={name} checked={later} onChange={() => onLater(true)} /> {verb} later
      </label>
      {later && <DateTime what={verb} date={date} time={time} onDate={onDate} onTime={onTime} />}
    </div>
  );
}

/** "Expire post": unticked, or a date and time, with quick fills for how long it stays up. */
export function ExpireWhen({ on, date, time, onOn, onDate, onTime, onUpFor }: {
  on: boolean; date: string; time: string;
  onOn: (on: boolean) => void; onDate: (v: string) => void; onTime: (v: string) => void;
  onUpFor: (ms: number) => void;
}) {
  return (
    <div className="dir-when-group">
      <label className="tick-row">
        <input type="checkbox" className="tick" checked={on} onChange={e => onOn(e.target.checked)} /> Expire post
      </label>
      {on && (
        <>
          <DateTime what="Expire" date={date} time={time} onDate={onDate} onTime={onTime} />
          <div className="dir-when-quick">
            <span>Up for</span>
            {TAKE_DOWN_PRESETS.map(p => (
              <button key={p.id} type="button" className="dir-when-chip" onClick={() => onUpFor(p.ms)}>{p.label}</button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
