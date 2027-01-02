import { Calendar, Music, Ticket } from 'lucide-react';
import type { EventType } from '../types';

/** What kind of event a row is, as one of the app's own line icons. Personnel
 *  builds only: the school keeps the emoji of groupIcon.ts. */
export function EventTypeIcon({ type, size = 15 }: { type: EventType; size?: number }) {
  const Icon = type === 'Concert' ? Ticket : type === 'Event' ? Calendar : Music;
  // A block, so it does not stand on the line of the words beside it.
  return <Icon size={size} style={{ display: 'block' }} aria-hidden />;
}
