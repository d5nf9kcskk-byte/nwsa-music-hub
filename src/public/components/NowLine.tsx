import { formatTime } from '../../director/utils';
import { t, useLang } from '../../shared/i18n';
import { usePastDimming } from './usePastDimming';
import './nowLine.css';

declare const __ORG_PERSONNEL__: boolean;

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
      <span className="pub-nowline-label">{t('now.label')}{__ORG_PERSONNEL__ ? ' ' : ' — '}{label}</span>
      <span className="pub-nowline-rule" aria-hidden="true" />
    </div>
  );
}
