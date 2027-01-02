import type { CalendarEvent } from '../../director/types';
import { formatTime } from '../../director/utils';
import { changeNoteFor, noteWithWord } from '../../shared/changeNoteEs';

declare const __ORG_PERSONNEL__: boolean;

/**
 * The notes Add to my calendar writes, ONE list for both ways in: the .ics
 * file and the Google Calendar link carry the same lines, the change warning
 * and the notes included. `note` is the change note to print: the .ics file
 * keeps the stored English one (like every .ics the Hub writes), the Google
 * link takes the reader's (`googleDetails`).
 */
export function eventDescription(event: CalendarEvent, note: string | undefined = event.changeNote): string {
  const descParts: string[] = [];
  if (note) descParts.push(`⚠ ${noteWithWord(note)}`);
  // Before the logistics: whoever saves this to their phone needs to know the
  // block is not all ours before they read a call time against it.
  if (event.slot) descParts.push(event.slot);
  if (event.callTime) descParts.push(`Call time: ${formatTime(event.callTime)}`);
  if (event.type === 'Concert' && event.callTime && event.startTime) {
    descParts.push(`Concert starts: ${formatTime(event.startTime)}`);
  }
  if (event.dress) descParts.push(`Dress: ${event.dress}`);
  if (event.pickupTime) descParts.push(`Pickup: ${formatTime(event.pickupTime)}`);
  if (event.notes) descParts.push(event.notes);
  return descParts.join('\n');
}

/** Google's link carries the notes in its address, so long notes stop here
 *  and point back to the event page. */
export const GOOGLE_DETAILS_MAX = 1500;

export function capDetails(text: string, link: string, max = GOOGLE_DETAILS_MAX): string {
  if (text.length <= max) return text;
  const tail = `…\n\nThe rest is on the Hub: ${link}`;
  const room = Math.max(0, max - tail.length);
  // Never half of an emoji: a cut after a lone high surrogate drops it.
  const cut = text.slice(0, room).replace(/[\uD800-\uDBFF]$/, '');
  const space = cut.search(/\s\S*$/); // end on a whole word when there is one
  return (space > room / 2 ? cut.slice(0, space) : cut).trimEnd() + tail;
}

/** The Google Calendar link's notes: the change note in the reader's language. */
export function googleDetails(event: CalendarEvent, lang: string, link: string): string {
  return capDetails(eventDescription(event, __ORG_PERSONNEL__ && event.status !== 'Cancelled' ? undefined : changeNoteFor(event, lang)), link);
}
