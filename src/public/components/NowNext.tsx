import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { MapPin } from 'lucide-react';
import type { Ensemble } from '../../director/types';
import { formatTime, keepTimes, formatTimeRange } from '../../director/utils';
import { clockToMinutes } from '../../shared/eventPerformers';
import { fmtShortDate } from '../../shared/dates';
import { formPath } from '../../shared/formLink';
import { callOf, nowNext, type NowItem } from '../../shared/nowNext';
import { formatClock24, type BookedSlot } from '../../shared/signupBooking';
import type { StudentDay } from '../../shared/studentDay';
import { t, useLang } from '../../shared/i18n';
import { eventLabel } from '../eventLabel';
import { usePastDimming } from './usePastDimming';
import '../quietPublic.css';

/**
 * The Now and next card (#8, #quiet-pages): "where am I supposed to be right
 * now?" in one place, on Home and at the top of a student's page. What it
 * picks is `src/shared/nowNext.ts`. It follows the org's clock and looks again
 * every 30 seconds; the bar takes its new length at once, with no motion.
 *
 * With `heading` (Home) it always says something. Without one (the student's
 * page, where Today follows) it draws nothing when there is nothing ahead.
 */
export function NowNext({ day, slots, ensembleMap, heading }: {
  day: Pick<StudentDay, 'events' | 'lessons'>;
  slots: BookedSlot[];
  ensembleMap: Record<string, Ensemble>;
  heading?: ReactNode;
}) {
  useLang();
  const { today, nowHM, isPast } = usePastDimming();
  const minute = clockToMinutes(nowHM) ?? 0;
  const { now, done, untimed, next } = nowNext(day, slots, today, minute);
  // Home's red strip covers cancelled events. It cannot see a lesson.
  const off = heading ? day.lessons.filter(l => l.status === 'Cancelled' && l.date === today && !isPast({ ...l, date: today })) : [];
  const nothing = !now && !next && untimed.length === 0;
  if (nothing && !heading) return null;

  const row = (item: NowItem, tag: string, current = false) => {
    const { event: mine, lesson, slot } = item;
    const e = mine?.event;
    const call = mine && callOf(mine);
    const until = item.date === today && item.at !== undefined ? item.at - minute : 0;
    const place = e?.location ?? lesson?.location;
    return (
      <Link
        key={slot?.booking.id ?? e?.id ?? lesson!.id}
        to={e ? `/event/${e.id}` : lesson ? `/student/${lesson.studentId}${item.date > today ? '#lessons' : ''}` : formPath(slot!.form.id)}
        className={`pub-now-row ${current ? 'now' : ''}`}
      >
        <span className="pub-nownext-tag">{tag}</span>
        <span className="pub-now-body">
          <strong>{e ? eventLabel(mine.exp.ensembleIds.length ? { ...e, ensembleIds: mine.exp.ensembleIds } : e, ensembleMap) : lesson ? lessonName(lesson.instrument) : slot!.form.title}</strong>
          {item.date !== today && <>&nbsp;· {fmtShortDate(item.date)}</>}
          {call !== undefined && <>&nbsp;· {t('card.call')} {keepTimes(formatTime(formatClock24(call)))}</>}
          {'\u00a0· '}
          {slot ? keepTimes(formatTimeRange(formatClock24(slot.def!.startMin), formatClock24(slot.def!.endMin)))
            : e ? (e.startTime ? keepTimes(formatTimeRange(e.startTime, e.endTime)) : t(e.type === 'Event' ? 'card.allDay' : 'card.timeTba'))
              : keepTimes(formatTimeRange(lesson!.startTime, lesson!.endTime))}
          {place && <>&nbsp;· <MapPin size={12} style={{ verticalAlign: '-1px' }} aria-hidden="true" /> {place}</>}
          {mine?.exp.attendanceOnly && <>&nbsp;· {t('card.attendanceRequired')}</>}
          {e?.changeNote && <>{' '}<span className="pub-changed-tag">{t('card.changed')}</span></>}
          {until > 0 && until <= 90 && (
            <em className="pub-now-count">&nbsp;· {t(call !== undefined ? 'now.callIn' : 'now.startsIn', { mins: until })}</em>
          )}
        </span>
        {current && done !== undefined && <progress className="pub-now-bar" value={done} aria-hidden="true" />}
      </Link>
    );
  };

  return (
    <section className="pub-card pub-now">
      {heading}
      {now && row(now, t('now.now'), true)}
      {untimed.map(i => row(i, t('cal.today')))}
      {next && row(next, t('now.next'))}
      {off.map(l => (
        <div key={l.id} className="pub-now-row">
          <span className="pub-cancelled-tag">{t('card.cancelled')}</span>
          <span className="pub-now-body"><strong>{lessonName(l.instrument)}</strong>&nbsp;· {keepTimes(formatTimeRange(l.startTime, l.endTime))}</span>
        </div>
      ))}
      {nothing && <p className="pub-now-row">{t('cal.noUpcomingMine')}</p>}
    </section>
  );
}

function lessonName(instrument?: string): string {
  return instrument ? t('sched.lessonWithInstrument', { instrument }) : t('sched.lesson');
}
