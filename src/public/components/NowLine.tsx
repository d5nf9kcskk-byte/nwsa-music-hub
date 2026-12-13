import { useEffect, useState } from 'react';
import { formatTime } from '../../director/utils';
import { t, useLang } from '../../shared/i18n';
import { orgClock } from '../../shared/memberView';
import { ORG } from '../../org';
import './nowLine.css';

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

/**
 * Where the NowLine belongs in a chronologically-sorted list: the index of the
 * first item that starts after now (items.length if everything today already
 * started). Returns -1 when the list has nothing today — no line then.
 */
export function nowLineIndex(
  items: { date: string; startTime?: string }[],
  today: string,
  nowHM: string,
): number {
  if (!items.some(it => it.date === today)) return -1;
  const i = items.findIndex(it =>
    it.date > today || (it.date === today && (it.startTime ?? '23:59') > nowHM));
  return i === -1 ? items.length : i;
}

/** Teal "Now — 3:42 PM" divider row for schedule lists. */
export function NowLine() {
  useLang();
  const { nowHM } = usePastDimming(30_000);
  const label = formatTime(nowHM);
  return (
    <div className="pub-nowline" role="separator" aria-label={`${t('now.label')}, ${label}`}>
      <span className="pub-nowline-dot" aria-hidden="true" />
      <span className="pub-nowline-label">{t('now.label')} — {label}</span>
      <span className="pub-nowline-rule" aria-hidden="true" />
    </div>
  );
}
