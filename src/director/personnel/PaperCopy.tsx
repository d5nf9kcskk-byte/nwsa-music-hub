import { useRef } from 'react';
import { Printer } from 'lucide-react';
import type { CalendarEvent } from '../types';
import { ORG } from '../../org';
import { formatDate, keepTimes, toDateStr } from '../utils';
import { callLine } from '../member/playerPage';
import { displayName } from '../../shared/personName';
import { printViaPopup } from '../../shared/printPopup';

/**
 * "On paper" on a player's card (#tech-averse): for a player who would rather
 * not use the Hub. Prints their calls on one page in large type, and says how
 * the office prints their music and their contract (both already print).
 * Print reuses the contract sheet's path: an off-screen host serialized by
 * `printViaPopup` (print engines skip display:none, see signups.css).
 */
export function PaperCopy({ name, section, calls, office }: { name: string; section?: string; calls: readonly CalendarEvent[]; office: boolean }) {
  const sheet = useRef<HTMLDivElement>(null);
  const who = displayName(name);
  const print = () => {
    if (sheet.current) printViaPopup(`${ORG.brandName} calls, ${who}`, `<style>body{background:#fff;color:#111}</style>${sheet.current.outerHTML}`);
  };
  return (
    <div className="pc-block">
      <div className="pc-block-title"><Printer size={13} /> On paper</div>
      <p className="pc-note">For a player who would rather not use the Hub, or who is stuck. Their page says to ask the office for paper.</p>
      <div><button className="dir-tool-btn" onClick={print}><Printer size={15} /> Print their calls</button></div>
      <p className="pc-note">
        {office ? 'Their music: open the Player view (the eye at the top of the screen), choose them, open the concert\u2019s part book and tap Print. ' : ''}
        Their contract: open it on the Pay tab and tap Print.
      </p>
      <div className="dir-signup-print-host" aria-hidden="true">
        <div ref={sheet} className="paper-calls">
          <h1 style={{ fontSize: 28, margin: '0 0 4px' }}>{who}: your calls</h1>
          <p style={{ fontSize: 18, margin: '0 0 20px' }}>{[ORG.orgFullName, section].filter(Boolean).join('\u00a0· ')}</p>
          {calls.length === 0
            ? <p style={{ fontSize: 20 }}>No calls on the calendar yet.</p>
            : <ol style={{ fontSize: 20, lineHeight: 1.5, paddingLeft: 24, margin: 0 }}>
              {calls.map(e => (
                <li key={e.id} style={{ marginBottom: 14 }}>
                  <b>{keepTimes(callLine(e))}</b>
                  {e.venueAddress ? <><br />{e.venueAddress}</> : null}
                  {e.dress ? <><br />Wear: {e.dress}</> : null}
                </li>
              ))}
            </ol>}
          <p style={{ fontSize: 18, marginTop: 24 }}>
            Questions? Email the office at {ORG.contactEmail}.
            {ORG.dayOfPhone ? ` On the day of a call, running late or can\u2019t make it? Call ${ORG.dayOfPhone.name}: ${ORG.dayOfPhone.phone}.` : ''}
          </p>
          <p style={{ fontSize: 14 }}>Printed {formatDate(toDateStr(new Date()), { month: 'long', day: 'numeric', year: 'numeric' })}. Ask the office for a new copy if anything changes.</p>
        </div>
      </div>
    </div>
  );
}
