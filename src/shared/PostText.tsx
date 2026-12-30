import { ClampedText } from './ClampedText';
import { NotesText } from '../public/components/NotesText';

/** An office post's mark and words, drawn the same on the player page, the office's Today and Announcements
 *  (#phone-office): a change here shows for everybody. */
export function PostMark({ priority }: { priority?: string }) {
  return priority === 'urgent' ? <span className="dir-today-tag cancelled">Urgent</span>
    : priority === 'important' ? <span className="dir-today-tag changed">Important</span> : null;
}

export function PostText({ text, className }: { text?: string; className: string }) {
  return text ? <ClampedText className={className}><NotesText text={text} /></ClampedText> : null;
}
