import { LifeBuoy, MessageCircle, Phone, Printer, Smartphone, Sparkles } from 'lucide-react';
import { ORG } from '../../org';
import { TextSizeChoice } from './TextSize';
import { A_PERSON, PAPER_LINE } from './helpWords';
import './playerHelp.css';
import { EmailText } from '../../shared/EmailText';

/**
 * Help, the last section of the player page (#tech-averse), and a row of the
 * page's menu. Everything a player who is stuck needs, in one place, in plain
 * words: bigger text, the tour again, the phone steps again, a person to
 * write to, a number for the day of a call, and paper for anyone who would
 * rather not use the Hub at all.
 */
export function PlayerHelp({ onTour, onPhoneSteps, onMessages }: {
  onTour: () => void;
  /** Absent when the phone steps already show, or do not apply here (a laptop, a Home Screen app). */
  onPhoneSteps?: () => void;
  /** Absent when the page has no Messages (Player view). */
  onMessages?: (e: React.MouseEvent) => void;
}) {
  return (
    <section aria-labelledby="m-help" className="dir-member-help">
      <h2 id="m-help"><LifeBuoy size={16} aria-hidden /> Help</h2>
      <TextSizeChoice label="Make the words bigger" />
      <div className="dir-member-help-row">
        <button type="button" className="dir-tool-btn" onClick={onTour}><Sparkles size={16} aria-hidden /> Show me around</button>
        {onPhoneSteps && <button type="button" className="dir-tool-btn" onClick={onPhoneSteps}><Smartphone size={16} aria-hidden /> Using the Hub on your phone</button>}
      </div>
      <p><MessageCircle size={15} aria-hidden /> Write to the office in{' '}
        {onMessages ? <a href="#m-office" onClick={onMessages}>Messages</a> : 'Messages'}, or email{' '}
        <a href={`mailto:${ORG.contactEmail}`}><EmailText>{ORG.contactEmail}</EmailText></a>. {A_PERSON}
      </p>
      {ORG.dayOfPhone && (
        <p><Phone size={15} aria-hidden /> On the day of a call, running late or can&rsquo;t make it? Call {ORG.dayOfPhone.name}:{' '}
          <a href={`tel:${ORG.dayOfPhone.phone.replace(/[^\d+]/g, '')}`}>{ORG.dayOfPhone.phone}</a>
        </p>
      )}
      <p><Printer size={15} aria-hidden /> {PAPER_LINE}</p>
    </section>
  );
}
