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
const id = (i?: NowItem) => i && (i.slot?.booking.id ?? i.event?.event.id ?? i.lesson?.id);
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

// A lesson in the middle of a rehearsal wins while it lasts, and the rest of the rehearsal is next.
const pulled = { events: [rehearsal], lessons: [{ id: 'les', date: TODAY, startTime: '14:00', endTime: '14:30' }] };
assert.deepEqual(ids(nowNext(pulled, [], TODAY, at(13, 30))), ['reh', 'les']);
assert.deepEqual(ids(nowNext(pulled, [], TODAY, at(14, 10))), ['les', 'reh']);
assert.deepEqual(ids(nowNext(pulled, [], TODAY, at(14, 40))), ['reh', undefined]);

// They begin together: the lesson is where to go, before and after the bell. A booked time too.
const together = { events: [ev('reh', TODAY, '14:30', '15:45'), thursday], lessons: [{ id: 'les', date: TODAY, startTime: '14:30', endTime: '15:15' }] };
assert.deepEqual(ids(nowNext(together, [], TODAY, at(14, 25))), [undefined, 'les']);
assert.deepEqual(ids(nowNext(together, [], TODAY, at(14, 30))), ['les', 'reh']);
assert.deepEqual(ids(nowNext(together, [], TODAY, at(15, 15))), ['reh', 'thu']);
assert.deepEqual(ids(nowNext({ events: together.events, lessons: [] }, [slot('hearing', TODAY, at(14, 30), at(14, 45))], TODAY, at(14, 20))), [undefined, 'hearing']);
// A lesson that runs into a rehearsal is not over when the rehearsal begins.
const into = { events: [ev('reh', TODAY, '14:30', '15:45')], lessons: [{ id: 'les', date: TODAY, startTime: '14:00', endTime: '14:45' }] };
assert.deepEqual(ids(nowNext(into, [], TODAY, at(14, 20))), ['les', 'reh']);
assert.deepEqual(ids(nowNext(into, [], TODAY, at(14, 35))), ['les', 'reh']);
assert.deepEqual(ids(nowNext(into, [], TODAY, at(14, 45))), ['reh', undefined]);
// Something else by the time the lesson ends comes before the rest of the rehearsal.
const two = { events: [rehearsal], lessons: [{ id: 'one', date: TODAY, startTime: '13:30', endTime: '14:00' }, { id: 'two', date: TODAY, startTime: '14:00', endTime: '14:30' }] };
assert.deepEqual(ids(nowNext(two, [], TODAY, at(13, 40))), ['one', 'two']);
// The rehearsal ends with the lesson: nothing to go back to.
assert.deepEqual(ids(nowNext({ events: [rehearsal, later], lessons: [{ id: 'les', date: TODAY, startTime: '14:30', endTime: '15:00' }] }, [], TODAY, at(14, 40))), ['les', 'later']);

// Nor is a rehearsal the lesson covers next, though it has yet to begin.
const covers = { events: [ev('reh', TODAY, '14:30', '15:45'), thursday], lessons: [{ id: 'les', date: TODAY, startTime: '14:00', endTime: '15:45' }] };
assert.deepEqual(ids(nowNext(covers, [], TODAY, at(14, 20))), ['les', 'thu']);
// A sectional inside a rehearsal: the rest of the rehearsal is next here too.
const inside = { events: [ev('reh', TODAY, '13:00', '15:45'), ev('sec', TODAY, '14:00', '14:45'), thursday], lessons: [] };
assert.deepEqual(ids(nowNext(inside, [], TODAY, at(13, 30))), ['reh', 'sec']);
assert.deepEqual(ids(nowNext(inside, [], TODAY, at(14, 10))), ['sec', 'reh']);
// So is one with no end posted that begins with the lesson.
const noEnd = { events: [ev('reh', TODAY, '14:00'), thursday], lessons: [{ id: 'les', date: TODAY, startTime: '14:00', endTime: '14:30' }] };
assert.deepEqual(ids(nowNext(noEnd, [], TODAY, at(14, 10))), ['les', 'reh']);

// No end posted: on until something else is, with no bar, and not again when that is over.
const open = { events: [ev('gig', TODAY, '18:00'), ev('after', TODAY, '20:00', '21:00')], lessons: [] };
assert.deepEqual(ids(nowNext(open, [], TODAY, at(19))), ['gig', 'after']);
assert.equal(nowNext(open, [], TODAY, at(19)).done, undefined);
assert.deepEqual(ids(nowNext(open, [], TODAY, at(20, 5))), ['after', undefined]);
assert.deepEqual(ids(nowNext(open, [], TODAY, at(21, 30))), [undefined, undefined]);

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

// A booked time counts. At a master class the student's own time is where to be, with the class's name and room.
const booked = nowNext(day, [slot('hearing', TODAY, at(15, 15), at(15, 30))], TODAY, at(15, 5));
assert.deepEqual(ids(booked), [undefined, 'hearing']);
const master = { ...ev('master', TODAY, '15:00', '17:00'), booked: [{ name: 'n', startMin: at(15, 20), source: 'booking' as const }] };
const mine = [slot('mine', TODAY, at(15, 20), at(15, 40))];
assert.deepEqual(ids(nowNext({ events: [master], lessons: [] }, mine, TODAY, at(15, 5))), ['master', 'mine']);
const playing = nowNext({ events: [master], lessons: [] }, mine, TODAY, at(15, 25));
assert.deepEqual([...ids(playing), playing.now?.event?.event.id], ['mine', 'master', 'master']);
// A rehearsal at the same hours does not hide it, whichever is listed first.
const clash = ev('reh', TODAY, '15:00', '17:00');
for (const events of [[master, clash], [clash, master]]) {
  assert.equal(id(nowNext({ events, lessons: [] }, mine, TODAY, at(15, 10)).next), 'mine');
  assert.equal(id(nowNext({ events, lessons: [] }, mine, TODAY, at(15, 25)).now), 'mine');
}
// No class, no time at it.
assert.equal(nowNext({ events: [{ ...master, event: { ...master.event, status: 'Cancelled' } } as StudentDayEvent], lessons: [] }, mine, TODAY, at(15, 10)).next, undefined);
// One typed by hand has no day to be on.
assert.equal(nowNext({ events: [], lessons: [] }, [{ ...slot('typed', TODAY, 0, 0), def: null }], TODAY, at(9)).next, undefined);

console.log('nowNext self-check passed');
