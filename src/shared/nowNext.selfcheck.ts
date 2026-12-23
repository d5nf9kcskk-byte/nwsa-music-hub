/** Pins what the Now card shows (#quiet-pages). Run: node src/shared/nowNext.selfcheck.ts */
import assert from 'node:assert/strict';
import { nowNext, callOf, type NowItem } from './nowNext.ts';
import type { StudentDayEvent } from './studentDay.ts';
import type { BookedSlot } from './signupBooking.ts';

const TODAY = '2027-01-12';
const at = (h: number, m = 0) => h * 60 + m;
const ev = (id: string, date: string, startTime?: string, endTime?: string, more: object = {}, exp: object = {}) =>
  ({ event: { id, type: 'Rehearsal', status: 'Scheduled', ensembleIds: ['a'], date, startTime, endTime, ...more }, exp, pieces: [], booked: [] }) as unknown as StudentDayEvent;
const slot = (id: string, date: string, startMin: number, endMin: number) =>
  ({ booking: { id }, form: { id: 'f' }, label: id, def: { date, startMin, endMin } }) as unknown as BookedSlot;
const id = (i?: NowItem) => i && (i.event?.event.id ?? i.lesson?.id ?? i.slot?.booking.id);
const ids = (r: ReturnType<typeof nowNext>) => [id(r.now), id(r.next)];

const rehearsal = ev('reh', TODAY, '13:00', '15:00');
const later = ev('later', TODAY, '16:00', '17:00');
const thursday = ev('thu', '2027-01-14', '13:00', '15:00');
const day = { events: [rehearsal, later, thursday], lessons: [] };

// Before, during, the minute it ends, between, and after the last one today.
assert.deepEqual(ids(nowNext(day, [], TODAY, at(12))), [undefined, 'reh']);
assert.deepEqual(ids(nowNext(day, [], TODAY, at(13))), ['reh', 'later']);
assert.equal(nowNext(day, [], TODAY, at(13, 30)).done, 0.25);
assert.deepEqual(ids(nowNext(day, [], TODAY, at(15))), [undefined, 'later']);
assert.deepEqual(ids(nowNext(day, [], TODAY, at(20))), [undefined, 'thu'], 'nothing left today: the next day that has something');
assert.deepEqual(nowNext({ events: [], lessons: [] }, [], TODAY, at(9)), { now: undefined, done: undefined, untimed: [], next: undefined });

// Cancelled is never where to be, a lesson included.
const off = nowNext({ events: [ev('x', TODAY, '13:00', '15:00', { status: 'Cancelled' }), thursday], lessons: [{ id: 'l', date: TODAY, startTime: '16:00', status: 'Cancelled' }] }, [], TODAY, at(13, 30));
assert.deepEqual(ids(off), [undefined, 'thu']);

// A lesson in the middle of a rehearsal wins while it lasts, then the rehearsal is back.
const pulled = { events: [rehearsal], lessons: [{ id: 'les', date: TODAY, startTime: '14:00', endTime: '14:30' }] };
assert.deepEqual(ids(nowNext(pulled, [], TODAY, at(13, 30))), ['reh', 'les']);
assert.deepEqual(ids(nowNext(pulled, [], TODAY, at(14, 10))), ['les', undefined]);
assert.deepEqual(ids(nowNext(pulled, [], TODAY, at(14, 40))), ['reh', undefined]);

// No end posted: on until something else is, with no bar.
const open = { events: [ev('gig', TODAY, '18:00'), ev('after', TODAY, '20:00', '21:00')], lessons: [] };
assert.deepEqual(ids(nowNext(open, [], TODAY, at(19))), ['gig', 'after']);
assert.equal(nowNext(open, [], TODAY, at(19)).done, undefined);
assert.deepEqual(ids(nowNext(open, [], TODAY, at(20, 5))), ['after', undefined]);

// No time posted: said about today, never as now; on a later day it can be next.
const tba = nowNext({ events: [ev('tba', TODAY), ev('tba2', '2027-01-13')], lessons: [] }, [], TODAY, at(9));
assert.deepEqual([tba.untimed.map(id), id(tba.now), id(tba.next)], [['tba'], undefined, 'tba2']);

// A performer goes by the call time; somebody in the audience does not.
const concert = ev('con', TODAY, '19:00', '21:00', { type: 'Concert', callTime: '18:00' });
assert.equal(callOf(concert), at(18));
assert.deepEqual(ids(nowNext({ events: [concert], lessons: [] }, [], TODAY, at(18, 10))), ['con', undefined]);
const audience = ev('con', TODAY, '19:00', '21:00', { type: 'Concert', callTime: '18:00' }, { attendanceOnly: true });
assert.deepEqual(ids(nowNext({ events: [audience], lessons: [] }, [], TODAY, at(18, 10))), [undefined, 'con']);
assert.equal(callOf(ev('con', TODAY, '19:00', undefined, { type: 'Concert', callTime: '' })), undefined);

// A booked time counts, and a master class slot is not listed twice.
const booked = nowNext(day, [slot('hearing', TODAY, at(15, 15), at(15, 30))], TODAY, at(15, 5));
assert.deepEqual(ids(booked), [undefined, 'hearing']);
const master = { ...ev('master', TODAY, '15:00', '17:00'), booked: [{ name: 'n', startMin: at(15, 20), source: 'booking' as const }] };
assert.deepEqual(ids(nowNext({ events: [master], lessons: [] }, [slot('mine', TODAY, at(15, 20), at(15, 40))], TODAY, at(15, 25))), ['master', undefined]);
// One typed by hand has no day to be on.
assert.equal(nowNext({ events: [], lessons: [] }, [{ ...slot('typed', TODAY, 0, 0), def: null }], TODAY, at(9)).next, undefined);

console.log('nowNext self-check passed');
