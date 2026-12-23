/**
 * "Where am I supposed to be?" for one student (#quiet-pages): what is on now,
 * and the next thing after it, on this day or a later one. Home's Now card and
 * the top of a student's page both read this.
 *
 * It picks from what `studentDay()` already answered (#student-day) plus the
 * sign-up times the student booked. It decides nothing about who is expected.
 *
 * Pure: no React, no org config, no clock. Loads under plain Node.
 */
import { clockToMinutes } from './eventPerformers.ts';
import type { StudentDay, StudentDayEvent } from './studentDay.ts';
import type { PublicLesson } from './publicLesson.ts';
import type { BookedSlot } from './signupBooking.ts';

export interface NowItem {
  /** Its event, lesson or booked time: exactly one of the three. */
  event?: StudentDayEvent;
  lesson?: PublicLesson;
  slot?: BookedSlot;
  date: string;
  /** Minutes from midnight to be there: a performer's call time when the
   *  concert has one, else the start. Absent when no time is posted. */
  at?: number;
  end?: number;
}

export interface NowNext {
  now?: NowItem;
  /** How much of `now` has gone by, 0 to 1. Absent when it has no end time. */
  done?: number;
  /** On today with no time posted, so it is neither now nor next. */
  untimed: NowItem[];
  next?: NowItem;
}

/** The call time a performer goes by, or undefined. */
export function callOf({ event, exp }: StudentDayEvent): number | undefined {
  if (event.type !== 'Concert' || exp.attendanceOnly) return undefined;
  const call = clockToMinutes(event.callTime);
  const start = clockToMinutes(event.startTime);
  return call !== null && (start === null || call < start) ? call : undefined;
}

export function nowNext(
  day: Pick<StudentDay, 'events' | 'lessons'>,
  slots: BookedSlot[],
  today: string,
  /** Minutes from midnight on the org's clock. */
  minute: number,
): NowNext {
  const min = (clock?: string) => clockToMinutes(clock) ?? undefined;
  const items: NowItem[] = [
    ...day.events.filter(x => x.event.status !== 'Cancelled').map((x): NowItem => ({
      event: x, date: x.event.date, at: callOf(x) ?? min(x.event.startTime), end: min(x.event.endTime),
    })),
    ...day.lessons.filter(l => l.date && l.status !== 'Cancelled').map((l): NowItem => ({
      lesson: l, date: l.date!, at: min(l.startTime), end: min(l.endTime),
    })),
    // A master class slot is already there as its event.
    ...slots.filter(s => s.def && !day.events.some(x => x.event.date === s.def!.date
      && x.booked.some(b => b.startMin === s.def!.startMin))).map((s): NowItem => ({
      slot: s, date: s.def!.date, at: s.def!.startMin, end: s.def!.endMin,
    })),
  // At the same minute their own lesson or booked time comes before the rehearsal
  // it takes them out of, which stays on the list (#student-day).
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? 1440) - (b.at ?? 1440) || Number(!!a.event) - Number(!!b.event));

  const todays = items.filter(i => i.date === today);
  const begun = todays.filter(i => i.at !== undefined && i.at <= minute);
  // With no end posted, it is on until something else begins.
  const on = begun.filter(i => i.end === undefined || i.end <= i.at! ? !begun.some(o => o.at! > i.at!) : minute < i.end);
  // Their own lesson or booked time wins over a rehearsal, whichever began
  // first. Of two alike, the one that began last.
  const now = on.filter(i => !i.event).pop() ?? on.at(-1);
  const ahead = items.find(i => i.date > today || (i.date === today && i.at !== undefined && i.at > minute));
  // After a lesson inside a rehearsal comes the rest of that rehearsal, unless
  // something else begins by then.
  const rest = now && !now.event && now.end !== undefined ? on.filter(i => i.event && i.end !== undefined && i.end > now.end!).pop() : undefined;
  const next = rest && !(ahead?.date === today && ahead.at! <= now!.end!) ? rest : ahead;
  return {
    now,
    done: now?.end !== undefined && now.end > now.at! ? (minute - now.at!) / (now.end - now.at!) : undefined,
    untimed: todays.filter(i => i.at === undefined),
    next,
  };
}
