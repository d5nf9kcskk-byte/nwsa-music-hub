import { resolveRoster } from '../director/rosterResolver.ts';
import { rosterTally } from './equipment.ts';
import type { CalendarEvent, EquipmentTally, RosterOverride, Student } from '../director/types.ts';

/**
 * A school concert's roster count (#equipment-auto): everyone on any of its
 * ensembles that night, pull-outs and subs honoured, each person once. Counted
 * live, so a roster change shows without anyone reopening the event. The
 * public page passes `studentsPublic` and `rosterOverridesPublic`, which
 * already publish every field this reads (instrument, section, ensembles), so
 * the count publishes nothing new (#privacy).
 */
export function schoolTally(
  event: Pick<CalendarEvent, 'id' | 'date' | 'ensembleIds'>,
  students: Student[],
  overrides: RosterOverride[],
): EquipmentTally {
  const eventsById = { [event.id]: event as CalendarEvent };
  const seen = new Map<string, Student>();
  for (const ensembleId of event.ensembleIds) {
    for (const r of resolveRoster(students, overrides, { ensembleId, eventId: event.id, date: event.date, eventsById })) {
      seen.set(r.student.id, r.student);
    }
  }
  return rosterTally([...seen.values()]);
}
