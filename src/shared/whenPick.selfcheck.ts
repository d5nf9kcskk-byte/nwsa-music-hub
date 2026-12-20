/**
 * Pins send later and take down (#send-later): typed times are the ORG's
 * clock, presets count from when a post goes up, and both take-down fields
 * take a post down. Run: node --experimental-strip-types src/shared/whenPick.selfcheck.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { endOfNextDay, fmtWhen, isExpired, momentOf, takeDownAt, tomorrowMorning, wallClock } from './whenPick.ts';

const NY = 'America/New_York';
const at = Date.UTC(2026, 11, 20, 13, 0); // Sun Dec 20 2026, 8:00 AM in New York

// The org's wall clock, both ways, whatever zone this machine is in.
assert.deepEqual(wallClock(at, NY), { date: '2026-12-20', time: '08:00' });
assert.equal(momentOf('2026-12-20', '08:00', NY), at, 'a typed time is New York time, not the device\'s');
assert.equal(momentOf('2026-07-04', '20:00', NY), Date.UTC(2026, 6, 5, 0, 0), 'summer time too');
assert.equal(momentOf('', '08:00', NY), undefined, 'a blank date is no moment');
assert.equal(momentOf('2026-12-20', '', NY), undefined, 'nor a blank time');
assert.deepEqual(wallClock(Date.UTC(2026, 11, 21, 4, 59), NY), { date: '2026-12-20', time: '23:59' }, 'late evening stays on its own date');

// Take down: presets from when it goes up; a picked moment as typed.
const DAY = 86_400_000;
assert.equal(takeDownAt('never', at, '', '', NY), undefined);
assert.equal(takeDownAt('1d', at, '', '', NY), at + DAY);
assert.equal(takeDownAt('3d', at, '', '', NY), at + 3 * DAY);
assert.equal(takeDownAt('1w', at, '', '', NY), at + 7 * DAY);
assert.equal(takeDownAt('pick', at, '2026-12-25', '17:00', NY), Date.UTC(2026, 11, 25, 22, 0));
assert.equal(takeDownAt('pick', at, '', '', NY), undefined, 'a pick with no date is no moment');

// Either field takes a post down; the old date shows all of ITS day.
assert.equal(isExpired({}, '2026-12-20', at), false);
assert.equal(isExpired({ expiresAt: at }, '2026-12-20', at), true, 'down AT its moment');
assert.equal(isExpired({ expiresAt: at + 1 }, '2026-12-20', at), false);
assert.equal(isExpired({ expiresOn: '2026-12-20' }, '2026-12-20', at), false, 'an older date still shows on that date');
assert.equal(isExpired({ expiresOn: '2026-12-19' }, '2026-12-20', at), true);
assert.equal(isExpired({ expiresOn: '2026-12-25', expiresAt: at }, '2026-12-20', at), true, 'the earlier of the two wins');

// The words, and the boxes' starting values.
assert.equal(fmtWhen(at, NY), 'Sun, Dec 20 at 8:00 AM');
assert.match(fmtWhen(at, NY, true), /^Sun, Dec 20 at 8:00 AM EST$/);
assert.deepEqual(tomorrowMorning(at, NY), { date: '2026-12-21', time: '08:00' });
assert.deepEqual(endOfNextDay(at, NY), { date: '2026-12-21', time: '23:59' });
// Tomorrow is the next calendar day, even late on the night before the clocks
// go forward (Mar 14, 2027 is 23 hours long in New York).
assert.deepEqual(tomorrowMorning(momentOf('2027-03-13', '23:45', NY)!, NY), { date: '2027-03-14', time: '08:00' });
assert.deepEqual(endOfNextDay(momentOf('2027-11-06', '23:30', NY)!, NY), { date: '2027-11-07', time: '23:59' });

// No dash in anything a person reads from the When card or Write to players.
for (const f of ['../director/components/WhenFields.tsx', './whenPick.ts']) {
  const src = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.ok(!/[—–]/.test(src), `${f}: no em or en dash in words a person reads`);
}

console.log('whenPick.selfcheck: ok');
