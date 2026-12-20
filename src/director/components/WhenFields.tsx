import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';
import { TAKE_DOWN_PRESETS, type TakeDown } from '../../shared/whenPick';

/**
 * Send later and take down (#send-later): the "When" card of the announcement
 * form and of Write to players. A row of chips per question, a date and a
 * time only when they are asked for, and one plain sentence under it saying
 * what will happen. Times are the org's (src/shared/whenPick.ts); the caller
 * writes that sentence, since only it knows what "goes up" means.
 */
export function WhenCard({ children, summary }: { children: ReactNode; summary: ReactNode }) {
  return (
    <div className="dir-field dir-schedule dir-when">
      {children}
      <p className="dir-field-hint dir-when-summary" aria-live="polite"><Clock size={13} aria-hidden="true" /> <span>{summary}</span></p>
    </div>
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

const chip = (on: boolean, label: string, onClick: () => void, extra = '') => (
  <button key={label} type="button" className={`dir-segment-btn${on ? ' active' : ''}${extra}`} aria-pressed={on} onClick={onClick}>{label}</button>
);

/** Send: Now, or Later on a date and time. */
export function SendWhen({ later, date, time, onLater, onDate, onTime }: {
  later: boolean; date: string; time: string;
  onLater: (later: boolean) => void; onDate: (v: string) => void; onTime: (v: string) => void;
}) {
  return (
    <div className="dir-when-row">
      <span className="dir-label" id="dir-when-send">Send</span>
      <div className="dir-segment" role="group" aria-labelledby="dir-when-send">
        {chip(!later, 'Now', () => onLater(false))}
        {chip(later, 'Later', () => onLater(true))}
      </div>
      {later && <DateTime what="Send" date={date} time={time} onDate={onDate} onTime={onTime} />}
    </div>
  );
}

/** Take down: Never, after a set time, or at a date and time. */
export function TakeDownWhen({ choice, date, time, onChoice, onDate, onTime }: {
  choice: TakeDown; date: string; time: string;
  onChoice: (c: TakeDown) => void; onDate: (v: string) => void; onTime: (v: string) => void;
}) {
  return (
    <div className="dir-when-row">
      <span className="dir-label" id="dir-when-down">Take down</span>
      <div className="dir-segment dir-when-down" role="group" aria-labelledby="dir-when-down">
        {chip(choice === 'never', 'Never', () => onChoice('never'))}
        {TAKE_DOWN_PRESETS.map(p => chip(choice === p.id, p.label, () => onChoice(p.id)))}
        {chip(choice === 'pick', 'Pick a date and time', () => onChoice('pick'), ' dir-when-wide')}
      </div>
      {choice === 'pick' && <DateTime what="Take down" date={date} time={time} onDate={onDate} onTime={onTime} />}
    </div>
  );
}
