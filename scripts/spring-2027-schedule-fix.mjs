#!/usr/bin/env node
/**
 * spring-2027-schedule-fix.mjs
 *
 * One-off (Dec 25 and 26, 2026). Three corrections to the spring 2027 calendar:
 *
 *   1. Opera Workshop / Theater and College Forum: the teacher is
 *      "Sarah Cambidge". The class record and every spring meeting said
 *      "Sarah Cambage". Fall meetings keep what they had.
 *   2. University Orchestra (the Symphony Orchestra's Tuesday and Thursday
 *      rehearsals) meets 1:10 to 2:25. The printed schedule says 1:00 to
 *      2:15, and an earlier version of this script moved the 32 rehearsals
 *      from Jan 4 to Apr 30 to match it. Grant said the same day that the
 *      printed time is wrong ("It's 1:10 to 2:25"). This puts them back
 *      exactly as they were. Do not "fix" them to the printed time again.
 *   3. Symphonic Literature (MUL 4500) is not in Room 4302. Grant wants its
 *      room blank for now, on the class record and all 30 spring meetings.
 *      The printed schedule says 4302. Do not put it back from there.
 *
 * Quiet on purpose. No change note, no change receipt, no banner, no alert,
 * and the edit stamp goes too, so no card says "Updated".
 *
 * It writes only a doc that still holds exactly the old value. A rehearsal
 * somebody has moved, cancelled or edited is listed and left alone. Each
 * write carries the update time the read saw. Running it again does nothing.
 *
 *   node scripts/spring-2027-schedule-fix.mjs               preview
 *   node scripts/spring-2027-schedule-fix.mjs --apply       write (workflow only)
 *   node scripts/spring-2027-schedule-fix.mjs --selfcheck   offline
 *
 * Reads and prints `events` and `ensembles` only, both world-readable. No
 * student data.
 */
import assert from 'node:assert/strict';
import { DEFAULT_PROJECT, DELETE, UPDATE_TIME, connect, runWrites } from './lib/hubTool.mjs';

const FROM = '2027-01-04';
const TO = '2027-04-30';
const OLD_NAME = 'Sarah Cambage';
const NEW_NAME = 'Sarah Cambidge';
const CLASSES = ['class-college-opera-workshop', 'class-college-forum'];
const SYMPHONY = 'symphony-orchestra';
const NO_ROOM = 'class-college-symphonic-lit';
const WRONG_ROOM = 'Room 4302';
/** A rehearsal exactly as the first version of this script left it. */
const OLD = {
  type: 'Rehearsal', startTime: '13:00', endTime: '14:15', location: 'Room 4302', status: 'Scheduled',
  updatedBy: 'Dr. Grant Gilman (Hub tool)',
};
const NEW = { startTime: '13:10', endTime: '14:25' };
const REHEARSAL_FIELDS = new Set(['id', 'date', 'ensembleIds', 'updatedAt', ...Object.keys(OLD)]);

const only = (e, id) => Array.isArray(e.ensembleIds) && e.ensembleIds.length === 1 && e.ensembleIds[0] === id;
const inTerm = e => e.date >= FROM && e.date <= TO;
const tueOrThu = date => [2, 4].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

/** The whole decision, pure: `writes` to make, `left` alone and why. */
export function plan(ensembles, events) {
  const writes = [];
  const left = [];
  const update = (collection, d, data) =>
    writes.push({ op: 'update', collection, id: d.id, data, updateTime: d[UPDATE_TIME] });

  for (const g of ensembles) {
    if (CLASSES.includes(g.id) && g.conductorName === OLD_NAME) update('ensembles', g, { conductorName: NEW_NAME });
    if (g.id === NO_ROOM && g.defaultLocation === WRONG_ROOM) update('ensembles', g, { defaultLocation: DELETE });
  }
  for (const e of events) {
    if (!inTerm(e)) continue;
    if (CLASSES.some(id => only(e, id)) && (e.notes ?? '').startsWith(`Instructor: ${OLD_NAME}`)) {
      update('events', e, { notes: e.notes.replace(OLD_NAME, NEW_NAME) });
    }
    if (only(e, NO_ROOM) && e.location) { // '' is what the generator writes for a class with no room
      if (e.location === WRONG_ROOM) update('events', e, { location: '' });
      else left.push(e.id);
    }
    if (!(e.ensembleIds ?? []).includes(SYMPHONY) || e.type !== 'Rehearsal' || !tueOrThu(e.date)) continue;
    if (e.startTime === NEW.startTime && e.endTime === NEW.endTime) continue; // already done
    const untouched = only(e, SYMPHONY)
      && Object.entries(OLD).every(([k, v]) => e[k] === v)
      && Object.keys(e).every(k => REHEARSAL_FIELDS.has(k));
    if (untouched) update('events', e, { ...NEW, updatedAt: DELETE, updatedBy: DELETE });
    else left.push(e.id);
  }
  return { writes, left };
}

function selfcheck() {
  const reh = (date, more = {}) => ({ id: `reh-${date}`, date, ensembleIds: [SYMPHONY], ...OLD, updatedAt: 1, ...more });
  const opera = (date, notes) => ({ id: `op-${date}`, date, type: 'Class', ensembleIds: [CLASSES[0]], notes });
  const groups = [
    { id: CLASSES[0], conductorName: OLD_NAME }, { id: CLASSES[1], conductorName: NEW_NAME },
    { id: 'class-college-diction-1', conductorName: OLD_NAME }, // fall only: stays
    { id: NO_ROOM, defaultLocation: WRONG_ROOM }, { id: SYMPHONY, defaultLocation: WRONG_ROOM },
  ];
  const lit = (date, location, id = NO_ROOM) => ({ id: `lit-${date}`, date, type: 'Class', ensembleIds: [id], location });
  const events = [
    lit('2027-01-04', WRONG_ROOM),
    lit('2027-01-06', ''), // already blank
    lit('2027-01-11', 'Room 4309'), // somebody gave it a room: stays
    lit('2027-01-13', WRONG_ROOM, 'class-college-mozart'), // another class: stays
    opera('2027-01-04', `Instructor: ${OLD_NAME} · MUO 1501`),
    opera('2026-11-30', `Instructor: ${OLD_NAME} · MUO 1501`), // fall: stays
    opera('2027-01-06', 'Moved to the theater'), // somebody's own note: stays
    reh('2027-01-05'), reh('2027-04-29'),
    reh('2027-01-06'), // Wednesday: stays
    reh('2027-05-04'), // after the college term: stays
    reh('2027-01-07', { ensembleIds: ['jazz-ensemble'] }), // another ensemble: stays
    reh('2027-01-12', NEW), // already done
    reh('2027-01-14', { status: 'Cancelled' }), reh('2027-01-19', { changeNote: 'Moved' }),
    reh('2027-01-21', { ensembleIds: [SYMPHONY, 'wind-ensemble'] }),
  ];
  const { writes, left } = plan(groups, events);
  assert.deepEqual(writes.map(w => w.id), [CLASSES[0], NO_ROOM, 'lit-2027-01-04', 'op-2027-01-04', 'reh-2027-01-05', 'reh-2027-04-29']);
  assert.deepEqual([writes[1].data, writes[2].data], [{ defaultLocation: DELETE }, { location: '' }]);
  assert.deepEqual(writes[3].data, { notes: `Instructor: ${NEW_NAME} · MUO 1501` });
  assert.equal(`${writes[4].data.startTime} ${writes[4].data.endTime}`, '13:10 14:25');
  assert.ok(writes[4].data.updatedAt === DELETE && writes[4].data.updatedBy === DELETE, 'the edit stamp goes');
  assert.ok(writes.every(w => !('changeNote' in w.data) && !('changeFrom' in w.data)), 'quiet: nothing marks a change');
  assert.deepEqual(left, ['lit-2027-01-11', 'reh-2027-01-14', 'reh-2027-01-19', 'reh-2027-01-21']);
  console.log('spring-2027-schedule-fix selfcheck: all checks passed');
}

if (process.argv.includes('--selfcheck')) selfcheck();
else {
  const store = await connect({ onlyProject: DEFAULT_PROJECT });
  const [ensembles, events] = [await store.all('ensembles'), await store.all('events')];
  const { writes, left } = plan(ensembles, events);
  const n = f => writes.filter(f).length;
  console.log(`Class records: ${n(w => w.collection === 'ensembles')}. Class meetings: ${n(w => w.data.notes)}. Rooms blanked: ${n(w => w.data.location === '')}. Symphony rehearsals: ${n(w => w.data.startTime)}.`);
  for (const id of left) console.log(`  left alone, somebody changed it: ${id}`);
  const before = Object.fromEntries([...ensembles.map(d => [`ensembles/${d.id}`, d]), ...events.map(d => [`events/${d.id}`, d])]);
  await runWrites(store, writes, { before });
}
