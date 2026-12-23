import { useEffect, useState } from 'react';
import { orgClock } from '../../shared/memberView';
import { ORG } from '../../org';

/**
 * Live clock for schedule lists: re-renders every `intervalMs` and hands back
 * today's date, the current "HH:MM", and an isPast() test so callers can dim
 * items that have already ended (wrap them in `.pub-past-dim`). Both come
 * from the org's clock (`orgClock(ORG.timezone)`), the zone every event time
 * is written in, so a phone set to another zone still puts the NOW line
 * between the right two events.
 */
export function usePastDimming(intervalMs = 30_000): {
  today: string;
  nowHM: string;
  isPast: (e: { date: string; startTime?: string; endTime?: string }) => boolean;
} {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick(x => x + 1), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);

  const { today, now: nowHM } = orgClock(ORG.timezone);
  const isPast = (e: { date: string; startTime?: string; endTime?: string }) =>
    e.date < today || (e.date === today && (e.endTime ?? e.startTime ?? '23:59') < nowHM);
  return { today, nowHM, isPast };
}
