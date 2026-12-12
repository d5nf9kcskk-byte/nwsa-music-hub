/**
 * Pure schedule-change planning (#schedule-ux-redesign Phases 1–2): snapshot
 * capture and revert computation. Deliberately NO firebase imports — the
 * combine/revert selfcheck (scripts/schedule-combine.selfcheck.mjs) loads this
 * under plain Node the way generate-feeds.mjs loads calendarView. Everything
 * that touches Firestore (banners, the notify relay) stays in changeOps.ts.
 */
import type { CalendarEvent, Ensemble, Lesson, RosterOverride } from '../types';
import { formatTime, formatTimeRange, parseDate } from '../utils';
import { lessonsFor } from '../rosterResolver';
import { campusForEvent, CAMPUS_LABEL, LESSON_CAMPUS } from '../campusCalendar';
import { MDCPS_NO_SCHOOL } from '../../shared/academicCalendars.ts';
import type { Campus } from '../campusCalendar';

type ChangeFrom = NonNullable<CalendarEvent['changeFrom']>;

/** Pre-change schedule snapshot, captured once (on the first change) so a
 *  revert can restore it exactly. Omits undefined fields for Firestore. */
export function snapshot(e: CalendarEvent): ChangeFrom {
  const s: ChangeFrom = { status: e.status };
  if (e.startTime !== undefined) s.startTime = e.startTime;
  if (e.endTime !== undefined) s.endTime = e.endTime;
  if (e.location !== undefined) s.location = e.location;
  return s;
}

/** Include a `changeFrom` snapshot only if this event hasn't been changed yet,
 *  so the ORIGINAL schedule is preserved across repeated edits. */
export const captureOriginal = (e: CalendarEvent) => (e.changeFrom ? {} : { changeFrom: snapshot(e) });

/**
 * The `changeFrom` a combine writes (#schedule-ux-redesign §2.3/§4.1): the
 * host's pre-combine membership plus a FULL copy of each absorbed (deleted)
 * event, so revert can re-create them under their ORIGINAL doc ids — ICS UIDs
 * derive from doc ids, a frozen subscription contract. Merges into an existing
 * snapshot (host already changed earlier that day) without losing the
 * original, and a second combine appends its absorbed events to the first's.
 */
export function combineSnapshot(host: CalendarEvent, absorbed: CalendarEvent[]): ChangeFrom {
  const base = host.changeFrom ?? snapshot(host);
  const s: ChangeFrom = { ...base };
  if (!('ensembleIds' in s)) {
    s.ensembleIds = host.ensembleIds;
    if (host.sharedBlock !== undefined) s.sharedBlock = host.sharedBlock;
  }
  s.absorbed = [...(base.absorbed ?? []), ...absorbed.map(e => ({ ...e }))];
  return s;
}

/**
 * A change banner came down (#uncancel): what withdraws an alert queued about
 * it, or null once the relay has sent it. The app's `withdrawRelays` and the
 * Hub Calendar tool both ask this, so they cannot disagree about which alerts
 * still go out.
 */
export function relayWithdrawal(
  entry: { processedAt?: unknown } | null | undefined,
  now: number,
): { processedAt: number; voidedAt: number } | null {
  return entry && entry.processedAt == null ? { processedAt: now, voidedAt: now } : null;
}

/**
 * What "Revert to normal" writes, computed purely so the selfcheck can pin the
 * combine → revert round-trip. `fields` values of `undefined` mean "clear this
 * field" (useEvents maps them to deleteField()); `recreate` are absorbed
 * events to write back under their ORIGINAL doc ids, BEFORE the host update —
 * if re-creating fails, the host still holds the snapshot and revert can
 * simply run again.
 *
 * With no snapshot (a legacy/manual change) it still un-cancels and clears
 * the markers but must NOT touch time/room: the live values are then the only
 * record of the schedule.
 */
export function revertPlan(e: CalendarEvent | undefined): {
  fields: Record<string, unknown>;
  recreate: { id: string; data: Record<string, unknown> }[];
} {
  const cf = e?.changeFrom;
  const fields: Record<string, unknown> = {
    status: cf?.status ?? 'Scheduled',
    changeNote: undefined,
    // #banner-drafter: the Spanish note goes with the English one, always.
    changeNoteEs: undefined,
    changeFrom: undefined,
    changeAnnouncementId: undefined,
    updatedAt: undefined,
    updatedBy: undefined,
  };
  if (cf) {
    // A field absent from the snapshot was unset originally — clear it.
    fields.startTime = 'startTime' in cf ? cf.startTime : undefined;
    fields.endTime = 'endTime' in cf ? cf.endTime : undefined;
    fields.location = 'location' in cf ? cf.location : undefined;
    // Membership arms exist only on combine snapshots (§4.1) — snapshots from
    // a plain time/room change never captured ensembleIds and must not touch it.
    // A date only rides in a snapshot taken by an edit that MOVED the event
    // to another day (changeReceipt). Absent = the date never changed.
    if ('date' in cf && cf.date) fields.date = cf.date;
    if (cf.ensembleIds) {
      fields.ensembleIds = cf.ensembleIds;
      fields.sharedBlock = 'sharedBlock' in cf ? cf.sharedBlock : undefined;
    }
  }
  return {
    fields,
    recreate: (cf?.absorbed ?? []).map(({ id, ...data }) => ({ id, data })),
  };
}

/**
 * "School closed" / "High school closed" / "College closed": the change note a
 * CLOSURE writes on each block (#close-a-day), so a family reads why, not
 * just "Cancelled". Unscoped is both campuses (a hurricane).
 */
export function closedNote(campus?: Campus): string {
  if (!campus) return 'School closed';
  const word = CAMPUS_LABEL[campus];
  return `${word[0].toUpperCase()}${word.slice(1)} closed`;
}

/** The schedule fields a receipt guards: change one and "Back to normal" has
 *  to know what it was. Everything else on an event is content, not schedule. */
export const RECEIPT_FIELDS = ['date', 'startTime', 'endTime', 'location', 'status'] as const;

/**
 * The receipt an edit OUTSIDE Change a Day leaves (#change-receipts): the Event
 * form, the Schedule screen, and `scripts/hub-calendar.mjs` `edit`. Same
 * snapshot-once rule as `captureOriginal`, but only when the patch actually
 * moves the date, time, room or status — renaming a rehearsal or adding a
 * piece is not a schedule change and must not light up "Revert".
 *
 * The date is captured only when the date moves, because `revertPlan` treats
 * a snapshot's `date` as "put it back on this day". An event already carrying
 * a snapshot keeps it untouched, except that a first date move adds the date
 * it was on (still the original — nothing before recorded a date move).
 * An empty string and a missing field read the same, as the form writes ''.
 */
export function changeReceipt(
  e: CalendarEvent,
  patch: Partial<Omit<CalendarEvent, 'id'>>,
): { changeFrom?: ChangeFrom } {
  const val = (o: object, k: string) => ((o as Record<string, unknown>)[k] ?? '') as string;
  const moved = RECEIPT_FIELDS.filter(k => k in patch && val(patch, k) !== val(e, k));
  if (moved.length === 0) return {};
  const dateMoved = moved.includes('date');
  if (e.changeFrom) {
    return dateMoved && !('date' in e.changeFrom) ? { changeFrom: { ...e.changeFrom, date: e.date } } : {};
  }
  const s = snapshot(e);
  if (dateMoved) s.date = e.date;
  return { changeFrom: s };
}

/** A room name compared loosely: "Recital Hall", "recital hall." and
 *  " Recital  Hall" are one room. There is no rooms collection to key on, so
 *  the typed `location` string IS the room (#room-clash). Blank = no room. */
export const normalizeRoom = (s?: string) =>
  (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Two live blocks in the same room at overlapping times. */
function roomsClash(x: CalendarEvent, y: CalendarEvent): boolean {
  if (x.status === 'Cancelled' || y.status === 'Cancelled') return false;
  if (!x.startTime || !x.endTime || !y.startTime || !y.endTime) return false;
  const r = normalizeRoom(x.location);
  return !!r && r === normalizeRoom(y.location)
    && x.date === y.date
    && x.startTime < y.endTime && y.startTime < x.endTime;
}

// ── Day plans (#schedule-ux-two-doors §3, Phase 4c) ───────────────────────
//
// A quick option on the day board is an ENUMERATED PLAN: planDayChange turns
// one action into the exact writes, the exact banner text, and the guards the
// review sheet must surface. Committing replays `writes` through the existing
// changeOps/useEvents machinery, so every write inherits snapshot-once
// changeFrom, one-true-banner, and revert. Pinned by
// scripts/schedule-day-plan.selfcheck.mjs.

export type DayAction =
  | { kind: 'swap'; aId: string; bId: string }
  | { kind: 'combine'; hostId: string; absorbedIds: string[]; startTime?: string; endTime?: string; location?: string; groupLabel?: string }
  | { kind: 'move'; id: string; startTime?: string; endTime?: string; location?: string; overlapAcknowledged?: boolean }
  /**
   * Cancel everything on the date — scoped to ONE campus when `campus` is set
   * (#college-hs-calendar-deps).
   *
   * Unscoped is a real verb and stays available: a hurricane closes both
   * campuses. But most closures are one campus's alone, and the unscoped
   * sweep is what cancelled nine dual-enrollment classes on an MDCPS teacher
   * planning day while Miami Dade College was in full session. The day board
   * offers the scoped plan FIRST whenever `splitClosure()` names a campus.
   *
   * `closed`: the SCHOOL is closed, not just the day's rehearsals (#close-a-day,
   * Today's "Close a day"). The same writes, lessons included; only the words
   * change, so the notes say "High school closed" and the one banner says
   * which school instead of listing every group on the board.
   */
  | { kind: 'cancelDay'; campus?: Campus; closed?: boolean }
  /**
   * Cancel named blocks, not the day — "Cancel Camerata today" from the typed
   * box (#day-change-parse). The same writes and banner as a block's own
   * Cancel sheet. Takes no private lessons: a lesson is cancelled with its
   * DAY (cancelDay), never because one rehearsal is off.
   */
  | { kind: 'cancel'; ids: string[] }
  /**
   * Undo every change on the date, scoped to ONE campus when `campus` is set.
   *
   * The scope is not decoration: the day this was written for had nine
   * dual-enrollment classes wrongly cancelled alongside a legitimate high
   * school closure, and an unscoped revert would have put the high school
   * afternoon back on too. Un-cancelling nine blocks one at a time is the
   * alternative, and it is the kind of chore that gets half-finished.
   */
  | { kind: 'backToNormal'; campus?: Campus };

export type PlanWrite =
  /** `data` goes through updateEvent — undefined values are IGNORED
   *  (ignoreUndefinedProperties), same as every hand-made change today. */
  | { op: 'update'; id: string; data: Partial<Omit<CalendarEvent, 'id'>> }
  | { op: 'delete'; id: string }
  /** Replayed through revertEvent (revertPlan): restores the snapshot,
   *  re-creates absorbed events under their ORIGINAL doc ids, pulls banners. */
  | { op: 'revert'; id: string }
  /**
   * A private lesson on the cancelled day, replayed through useLessons.
   * Separate ops rather than an `update` with a collection tag, because they
   * land in a DIFFERENT collection with a different mirror (`lessonsPublic`)
   * and a different undo — `applyPlan` previews the day's BLOCKS and must
   * skip these rather than guess at them.
   */
  | { op: 'cancelLesson'; id: string }
  /** A lesson on an MDCPS no-school day. There was never going to be a lesson
   *  that day, so it is removed, not marked Cancelled (#no-school-lessons). */
  | { op: 'deleteLesson'; id: string }
  | { op: 'revertLesson'; id: string };

/** Event-collection ops — the ones `applyPlan` can preview on the day board. */
const isEventWrite = (w: PlanWrite): w is Extract<PlanWrite, { op: 'update' | 'delete' | 'revert' }> =>
  w.op === 'update' || w.op === 'delete' || w.op === 'revert';

export type PlanGuard =
  /** BLOCKING until resolved or acknowledged — displacement is never silent. */
  | { kind: 'collision'; movingId: string; occupantId: string }
  | { kind: 'rollTaken'; eventId: string }
  | { kind: 'strandedOverride'; overrideId: string; studentId: string; eventId: string; action: 'add' | 'remove'; lesson: boolean }
  /** A lesson pull-out window that no longer fits inside the block's new time. */
  | { kind: 'lessonWindow'; overrideId: string; studentId: string; eventId: string; startTime: string; endTime: string }
  /** A private lesson the day's cancel deliberately left alone: it already
   *  carries a grade, so it is a record of a lesson that HAPPENED. Reported
   *  rather than cancelled — and reported rather than skipped in silence,
   *  which is the same rule `skippedNoSchoolDates()` follows. */
  | { kind: 'gradedLesson'; lessonId: string; studentId: string }
  /** After the plan, two live blocks sit in the same room at overlapping
   *  times (#room-clash). Read off the typed `location` string, normalized —
   *  there is no rooms collection. Only a clash the plan CREATES is reported;
   *  two groups that already shared a room are not news. Not blocking: a big
   *  room can hold two sectionals, and the director knows which. */
  | { kind: 'roomClash'; eventId: string; otherId: string; location: string };

export interface DayPlan {
  writes: PlanWrite[];
  bannerText: string; // '' = no banner (back-to-normal pulls existing ones down)
  guards: PlanGuard[];
}

/** Absorbed/removed blocks whose roll receipt goes away with them. */
export const rolledBlocks = (evts: CalendarEvent[]) =>
  evts.filter(e => Object.keys(e.rollTaken ?? {}).length > 0);

/** Event-scoped roster moves that stop applying once their event is gone. */
export const strandedEventOverrides = (overrides: RosterOverride[], goneIds: Set<string>) =>
  overrides.filter(o => o.scope === 'event' && !!o.eventId && goneIds.has(o.eventId));

export function planDayChange(
  dayEvents: CalendarEvent[],
  action: DayAction,
  ctx: {
    labels?: Record<string, string>;
    overrides?: RosterOverride[];
    /** Groups by id — how a block's campus is read (#college-hs-calendar-deps).
     *  Absent means every block reads as MDCPS, which is what a scoped cancel
     *  fails TOWARDS: see campusForGroup(). */
    groups?: Record<string, Pick<Ensemble, 'kind' | 'collegeLevel'> | undefined>;
    /** The private lessons on this date. Absent = the caller has none to
     *  offer, and a cancel touches only the blocks, exactly as before. */
    lessons?: Lesson[];
  } = {},
): DayPlan {
  const byId = Object.fromEntries(dayEvents.map(e => [e.id, e]));
  const label = (e: CalendarEvent) => ctx.labels?.[e.id] ?? e.title ?? e.type;
  const overrides = ctx.overrides ?? [];
  const groups = ctx.groups ?? {};
  const dayLessons = ctx.lessons ?? [];
  const date = dayEvents[0]?.date ?? '';
  const when = date
    ? parseDate(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    : '';
  const writes: PlanWrite[] = [];
  const guards: PlanGuard[] = [];
  let bannerText = '';

  /** Lesson pull-out windows (kind 'lesson') on this block's ensembles that
   *  fall outside the block's NEW time — the one true cross-pillar check
   *  (see lessonConflicts.ts for the booking-time direction). */
  const lessonGuards = (e: CalendarEvent, newStart?: string, newEnd?: string): PlanGuard[] => {
    if (!newStart || !newEnd) return [];
    const out: PlanGuard[] = [];
    for (const ensembleId of e.ensembleIds) {
      for (const o of Object.values(lessonsFor(overrides, { ensembleId, date, eventsById: byId }))) {
        if (o.startTime && o.endTime && (o.startTime < newStart || o.endTime > newEnd)) {
          out.push({ kind: 'lessonWindow', overrideId: o.id, studentId: o.studentId, eventId: e.id, startTime: o.startTime, endTime: o.endTime });
        }
      }
    }
    return out;
  };

  switch (action.kind) {
    case 'swap': {
      const a = byId[action.aId], b = byId[action.bId];
      if (!a || !b) break;
      // Same writes and wording as the hand-picked swap has always made.
      const noteFor = (from: CalendarEvent, to: CalendarEvent) =>
        `Block swap — now ${formatTimeRange(to.startTime, to.endTime)}${to.location && to.location !== from.location ? ` in ${to.location}` : ''}`;
      writes.push({ op: 'update', id: a.id, data: { startTime: b.startTime, endTime: b.endTime, location: b.location, changeNote: noteFor(a, b), ...captureOriginal(a) } });
      writes.push({ op: 'update', id: b.id, data: { startTime: a.startTime, endTime: a.endTime, location: a.location, changeNote: noteFor(b, a), ...captureOriginal(b) } });
      bannerText = `Block swap ${when}: ${label(a)} now ${formatTime(b.startTime)}, ${label(b)} now ${formatTime(a.startTime)}`;
      guards.push(...lessonGuards(a, b.startTime, b.endTime), ...lessonGuards(b, a.startTime, a.endTime));
      break;
    }
    case 'combine': {
      const host = byId[action.hostId];
      const absorbed = action.absorbedIds.map(id => byId[id]).filter(Boolean) as CalendarEvent[];
      if (!host || absorbed.length === 0) break;
      const all = [host, ...absorbed];
      const startTime = action.startTime ?? host.startTime;
      const endTime = action.endTime ?? host.endTime;
      const location = action.location ?? host.location;
      const group = action.groupLabel ?? all.map(label).join(' + ');
      const bits = [startTime ? formatTime(startTime) : '', location ? `in ${location}` : ''].filter(Boolean).join(' ');
      writes.push({
        op: 'update', id: host.id, data: {
          ensembleIds: [...new Set(all.flatMap(e => e.ensembleIds))],
          sharedBlock: true, startTime, endTime, location,
          changeNote: `Combined rehearsal — ${group}${bits ? `, ${bits}` : ''}`,
          changeFrom: combineSnapshot(host, absorbed),
        },
      });
      for (const e of absorbed) writes.push({ op: 'delete', id: e.id });
      bannerText = `${group} combined rehearsal ${when}${bits ? `: ${bits}` : ''}`;
      const stranded = strandedEventOverrides(overrides, new Set(absorbed.map(e => e.id)));
      guards.push(
        ...rolledBlocks(absorbed).map(e => ({ kind: 'rollTaken', eventId: e.id } as PlanGuard)),
        ...stranded.map(o => ({ kind: 'strandedOverride', overrideId: o.id, studentId: o.studentId, eventId: o.eventId!, action: o.action, lesson: o.kind === 'lesson' } as PlanGuard)),
        // Every combined ensemble's lesson windows, judged against the ONE new
        // time — minus overrides already reported stranded above.
        ...all.flatMap(e => lessonGuards(e, startTime, endTime))
          .filter(g => g.kind !== 'lessonWindow' || !stranded.some(o => o.id === g.overrideId)),
      );
      break;
    }
    case 'move': {
      const e = byId[action.id];
      if (!e) break;
      // Note/banner described against the ORIGINAL schedule (the snapshot when
      // one exists) — same rule as the Move time/room sheet.
      const orig = e.changeFrom ?? e;
      const bits: string[] = [];
      if ((action.startTime ?? '') !== (orig.startTime ?? '') && action.startTime) bits.push(`now ${formatTime(action.startTime)}`);
      if ((action.location ?? '') !== (orig.location ?? '')) bits.push(`in ${action.location || 'TBD'}`);
      writes.push({
        op: 'update', id: e.id, data: {
          startTime: action.startTime, endTime: action.endTime, location: action.location,
          changeNote: bits.length > 0 ? `Changed — ${bits.join(', ')}` : 'Changed — back to the usual time',
          ...captureOriginal(e),
        },
      });
      bannerText = `⚠ ${label(e)}: ${bits.length > 0 ? bits.join(', ') : 'back to the usual time'} (${when})`;
      if (!action.overlapAcknowledged && action.startTime && action.endTime) {
        for (const o of dayEvents) {
          if (o.id === e.id || o.status === 'Cancelled' || !o.startTime || !o.endTime) continue;
          if (action.startTime < o.endTime && o.startTime < action.endTime) {
            guards.push({ kind: 'collision', movingId: e.id, occupantId: o.id });
          }
        }
      }
      guards.push(...lessonGuards(e, action.startTime, action.endTime));
      break;
    }
    case 'cancelDay': {
      // Scoped to one campus when asked. Reading the campus off each BLOCK
      // rather than off the date is what keeps this honest: the date only
      // says who is closed, the block says whose room it is.
      const live = dayEvents.filter(e =>
        e.status !== 'Cancelled'
        && (!action.campus || campusForEvent(e, groups) === action.campus));
      const note = action.closed ? closedNote(action.campus) : 'Cancelled';
      for (const e of live) {
        writes.push({ op: 'update', id: e.id, data: { status: 'Cancelled', changeNote: note, ...captureOriginal(e) } });
      }
      // The day's private lessons go with it. They are not events and were
      // never in `dayEvents`, so a cancelled day used to leave a student's
      // violin lesson sitting alone on an empty calendar — and the standing
      // weekly time cannot fix that later, because `pendingSlotDates()`
      // treats the week as already covered. An MDC-scoped cancel takes none
      // of them: a lesson is taught in an NWSA room (LESSON_CAMPUS).
      if (!action.campus || action.campus === LESSON_CAMPUS) {
        // On an MDCPS no-school day (a holiday, a break, a planning day)
        // there were never going to be lessons, so they are DELETED rather
        // than cancelled: a "Cancelled" lesson on Thanksgiving reads as if a
        // teacher called it off. Safe because slotDates() never generates on
        // these dates, so the standing weekly time cannot bring one back.
        for (const l of dayLessons) {
          const noSchool = MDCPS_NO_SCHOOL.has(l.date);
          if (l.status === 'Cancelled' && !noSchool) continue;
          // A graded lesson is a record of one that happened — say so, never
          // rewrite it. Same rule as slotChangePlan's keptGraded.
          if ((l.grade ?? '').trim()) {
            guards.push({ kind: 'gradedLesson', lessonId: l.id, studentId: l.studentId });
            continue;
          }
          writes.push(noSchool ? { op: 'deleteLesson', id: l.id } : { op: 'cancelLesson', id: l.id });
        }
      }
      // Blocks only. The banner is the PUBLIC "schedule change" notice, and a
      // lesson announces itself through the student's own feed — the cancelled
      // lesson drops out of feeds/student-<id>.ics, which reaches exactly the
      // one family it concerns instead of the whole school.
      if (live.length > 0) {
        // A closure says "everything", and names any concert outright: a
        // family must never read "rehearsals and classes" and assume the
        // concert is still on.
        const where = action.campus ? ` at the ${CAMPUS_LABEL[action.campus]}` : '';
        const concerts = live.filter(e => e.type === 'Concert').map(label);
        bannerText = action.closed
          ? `🚫 ${closedNote(action.campus)} ${when}: everything${where} is cancelled${concerts.length ? `, including ${concerts.join(', ')}` : ''}`
          : `🚫 ${live.map(label).join(', ')}: CANCELLED ${when}`;
      }
      break;
    }
    case 'cancel': {
      const live = action.ids.map(id => byId[id]).filter(e => e && e.status !== 'Cancelled') as CalendarEvent[];
      for (const e of live) {
        writes.push({ op: 'update', id: e.id, data: { status: 'Cancelled', changeNote: 'Cancelled', ...captureOriginal(e) } });
      }
      if (live.length > 0) bannerText = `🚫 ${live.map(label).join(', ')}: CANCELLED ${when}`;
      break;
    }
    case 'backToNormal': {
      for (const e of dayEvents) {
        if (action.campus && campusForEvent(e, groups) !== action.campus) continue;
        if (e.changeNote || e.changeFrom || e.changeAnnouncementId || e.status === 'Cancelled') {
          writes.push({ op: 'revert', id: e.id });
        }
      }
      // ONLY the lessons a day cancel took: `changeFrom` is the receipt it
      // left. A lesson the teacher cancelled themselves carries none, and
      // putting the day back must not overrule them. Scoped to MDC, none of
      // them are in scope at all — a lesson is taught in an NWSA room.
      if (!action.campus || action.campus === LESSON_CAMPUS) {
        for (const l of dayLessons) {
          if (l.changeFrom) writes.push({ op: 'revertLesson', id: l.id });
        }
      }
      break;
    }
  }
  guards.push(...roomClashes(dayEvents, writes));
  return { writes, bannerText, guards };
}

/**
 * Room clashes a plan CREATES (#room-clash): judged on the day as it will be
 * (`applyPlan`), against the day as it is, so a pair that already shared a
 * room before the plan is never reported. One guard per pair.
 */
function roomClashes(dayEvents: CalendarEvent[], writes: PlanWrite[]): PlanGuard[] {
  const touched = new Set(writes.filter(w => w.op === 'update' || w.op === 'revert').map(w => w.id));
  if (touched.size === 0) return [];
  const before = Object.fromEntries(dayEvents.map(e => [e.id, e]));
  const after = applyPlan(dayEvents, writes);
  const out: PlanGuard[] = [];
  const seen = new Set<string>();
  for (const e of after) {
    if (!touched.has(e.id)) continue;
    for (const o of after) {
      if (o.id === e.id || !roomsClash(e, o)) continue;
      const key = [e.id, o.id].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      if (before[e.id] && before[o.id] && roomsClash(before[e.id], before[o.id])) continue;
      out.push({ kind: 'roomClash', eventId: e.id, otherId: o.id, location: e.location ?? '' });
    }
  }
  return out;
}

/**
 * Pure preview of a plan — the review sheet's "after" board and the
 * selfcheck's round-trip both apply writes exactly the way commit will:
 * update = merge (undefined ignored), delete = gone, revert = revertPlan
 * (undefined clears the field; absorbed events re-created, original ids).
 *
 * The day board shows BLOCKS, so lesson writes are skipped rather than drawn:
 * a private lesson is not an event and has never had a card here. The review
 * sheet counts them in its own line instead (#college-hs-calendar-deps).
 */
export function applyPlan(dayEvents: CalendarEvent[], writes: PlanWrite[]): CalendarEvent[] {
  let out = dayEvents.map(e => ({ ...e }));
  for (const w of writes.filter(isEventWrite)) {
    if (w.op === 'delete') {
      out = out.filter(e => e.id !== w.id);
    } else if (w.op === 'update') {
      out = out.map(e => {
        if (e.id !== w.id) return e;
        const next = { ...e } as Record<string, unknown>;
        for (const [k, v] of Object.entries(w.data)) if (v !== undefined) next[k] = v;
        return next as unknown as CalendarEvent;
      });
    } else {
      const { fields, recreate } = revertPlan(out.find(e => e.id === w.id));
      out = out.map(e => {
        if (e.id !== w.id) return e;
        const next = { ...e } as Record<string, unknown>;
        for (const [k, v] of Object.entries(fields)) {
          if (v === undefined) delete next[k];
          else next[k] = v;
        }
        return next as unknown as CalendarEvent;
      });
      out.push(...recreate.map(r => ({ id: r.id, ...r.data } as CalendarEvent)));
    }
  }
  return out.sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'));
}
