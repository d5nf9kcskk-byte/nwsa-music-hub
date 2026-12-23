import type { CalendarEvent, Ensemble } from '../director/types';
import { ensembleDisplayName } from '../director/utils';
import { isSharedBlock, sharedBlockLabel } from '../shared/sharedBlock';

/** What a one-line row calls an event: its title, else its groups. */
export function eventLabel(e: Pick<CalendarEvent, 'title' | 'type' | 'ensembleIds' | 'sharedBlock'>, ensembleMap: Record<string, Ensemble>): string {
  if (e.title) return e.title;
  const names = e.ensembleIds.map(id => ensembleDisplayName(ensembleMap[id])).filter(Boolean);
  if (isSharedBlock(e)) return sharedBlockLabel(names);
  return names.join(', ') || e.type;
}
