#!/usr/bin/env node
/**
 * spring-2027-schedule-fix.mjs
 *
 * One-off (Dec 25, 2026). Two corrections, so the calendar says what the music
 * department's printed Spring 2027 schedule says:
 *
 *   1. Opera Workshop / Theater and College Forum: the teacher is
 *      "Sarah Cambidge". The class record and every spring meeting said
 *      "Sarah Cambage". Fall meetings keep what they had.
 *   2. University Orchestra (the Symphony Orchestra's Tuesday and Thursday
 *      rehearsals): 1:00 to 2:15, not 1:10 to 2:25, Jan 4 to Apr 30, in
 *      Room 4302 as before. No other Symphony rehearsal moves.
 *
 * Quiet on purpose. No change note, no change receipt, no banner, no alert:
 * this is the standing time for the semester, not a change to one day.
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
import { DEFAULT_PROJECT, UPDATE_TIME, connect, runWrites } from './lib/hubTool.mjs';

const FROM = '2027-01-04';
const TO = '2027-04-30';
const OLD_NAME = 'Sarah Cambage';
const NEW_NAME = 'Sarah Cambidge';
const CLASSES = ['class-college-opera-workshop', 'class-college-forum'];
const SYMPHONY = 'symphony-orchestra';
const OLD = { type: 'Rehearsal', startTime: '13:10', endTime: '14:25', location: 'Room 4302', status: 'Scheduled' };
const NEW = { startTime: '13:00', endTime: '14:15' };
const REHEARSAL_FIELDS = new Set(['id', 'date', 'ensembleIds', ...Object.keys(OLD)]);

const only = (e, id) => Array.isArray(e.ensembleIds) && e.ensembleIds.length === 1 && e.ensembleIds[0] === id;
const inTerm = e => e.date >= FROM && e.date <= TO;
const tueOrThu = date => [2, 4].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

/** The whole decision, pure: `writes` to make, `left` alone and why. */
export function plan(ensembles, events, now) {
  const writes = [];
  const left = [];
  const update = (collection, d, data) =>
    writes.push({ op: 'update', collection, id: d.id, data, updateTime: d[UPDATE_TIME] });

  for (const g of ensembles) {
    if (CLASSES.includes(g.id) && g.conductorName === OLD_NAME) update('ensembles', g, { conductorName: NEW_NAME });
  }
  for (const e of events) {
    if (!inTerm(e)) continue;
    if (CLASSES.some(id => only(e, id)) && (e.notes ?? '').startsWith(`Instructor: ${OLD_NAME}`)) {
      update('events', e, { notes: e.notes.replace(OLD_NAME, NEW_NAME) });
    }
    if (!(e.ensembleIds ?? []).includes(SYMPHONY) || e.type !== 'Rehearsal' || !tueOrThu(e.date)) continue;
    if (e.startTime === NEW.startTime && e.endTime === NEW.endTime) continue; // already done
    const untouched = only(e, SYMPHONY)
      && Object.entries(OLD).every(([k, v]) => e[k] === v)
      && Object.keys(e).every(k => REHEARSAL_FIELDS.has(k));
    if (untouched) update('events', e, { ...NEW, updatedAt: now, updatedBy: 'Dr. Grant Gilman (Hub tool)' });
    else left.push(e.id);
  }
  return { writes, left };
}

function selfcheck() {
  const reh = (date, more = {}) => ({ id: `reh-${date}`, date, ensembleIds: [SYMPHONY], ...OLD, ...more });
  const opera = (date, notes) => ({ id: `op-${date}`, date, type: 'Class', ensembleIds: [CLASSES[0]], notes });
  const groups = [
    { id: CLASSES[0], conductorName: OLD_NAME }, { id: CLASSES[1], conductorName: NEW_NAME },
    { id: 'class-college-diction-1', conductorName: OLD_NAME }, // fall only: stays
  ];
  const events = [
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
  const { writes, left } = plan(groups, events, 1);
  assert.deepEqual(writes.map(w => w.id), [CLASSES[0], 'op-2027-01-04', 'reh-2027-01-05', 'reh-2027-04-29']);
  assert.deepEqual(writes[1].data, { notes: `Instructor: ${NEW_NAME} · MUO 1501` });
  assert.equal(`${writes[2].data.startTime} ${writes[2].data.endTime}`, '13:00 14:15');
  assert.ok(writes.every(w => !('changeNote' in w.data) && !('changeFrom' in w.data)), 'quiet: nothing marks a change');
  assert.deepEqual(left, ['reh-2027-01-14', 'reh-2027-01-19', 'reh-2027-01-21']);
  console.log('spring-2027-schedule-fix selfcheck: all checks passed');
}

if (process.argv.includes('--selfcheck')) selfcheck();
else {
  const store = await connect({ onlyProject: DEFAULT_PROJECT });
  const [ensembles, events] = [await store.all('ensembles'), await store.all('events')];
  const { writes, left } = plan(ensembles, events, Date.now());
  const n = f => writes.filter(f).length;
  console.log(`Class records: ${n(w => w.collection === 'ensembles')}. Class meetings: ${n(w => w.data.notes)}. Symphony rehearsals: ${n(w => w.data.startTime)}.`);
  for (const id of left) console.log(`  left alone, somebody changed it: ${id}`);
  const before = Object.fromEntries([...ensembles.map(d => [`ensembles/${d.id}`, d]), ...events.map(d => [`events/${d.id}`, d])]);
  await runWrites(store, writes, { before });
}
