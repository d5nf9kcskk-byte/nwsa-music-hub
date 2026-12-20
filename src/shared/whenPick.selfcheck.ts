/**
 * Pins post later and expire (#send-later): typed times are the ORG's
 * clock, both expiry fields take a post down, and the When block is the one
 * block Grant asked for. Run: node --experimental-strip-types src/shared/whenPick.selfcheck.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TAKE_DOWN_PRESETS, endOfNextDay, fmtWhen, isExpired, momentOf, tomorrowMorning, wallClock } from './whenPick.ts';

const NY = 'America/New_York';
const at = Date.UTC(2026, 11, 20, 13, 0); // Sun Dec 20 2026, 8:00 AM in New York

// The org's wall clock, both ways, whatever zone this machine is in.
assert.deepEqual(wallClock(at, NY), { date: '2026-12-20', time: '08:00' });
assert.equal(momentOf('2026-12-20', '08:00', NY), at, 'a typed time is New York time, not the device\'s');
assert.equal(momentOf('2026-07-04', '20:00', NY), Date.UTC(2026, 6, 5, 0, 0), 'summer time too');
assert.equal(momentOf('', '08:00', NY), undefined, 'a blank date is no moment');
assert.equal(momentOf('2026-12-20', '', NY), undefined, 'nor a blank time');
assert.deepEqual(wallClock(Date.UTC(2026, 11, 21, 4, 59), NY), { date: '2026-12-20', time: '23:59' }, 'late evening stays on its own date');

const DAY = 86_400_000;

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
// "Up for" fills the expire date and time that long after it goes up.
assert.deepEqual(TAKE_DOWN_PRESETS.map(p => [p.label, p.ms]), [['1 day', DAY], ['3 days', 3 * DAY], ['1 week', 7 * DAY]]);
assert.equal(momentOf('2026-12-25', '17:00', NY), Date.UTC(2026, 11, 25, 22, 0));
// Tomorrow is the next calendar day, even late on the night before the clocks
// go forward (Mar 14, 2027 is 23 hours long in New York).
assert.deepEqual(tomorrowMorning(momentOf('2027-03-13', '23:45', NY)!, NY), { date: '2027-03-14', time: '08:00' });
assert.deepEqual(endOfNextDay(momentOf('2027-11-06', '23:30', NY)!, NY), { date: '2027-11-07', time: '23:59' });

// ONE block (Grant, 2026-12-19: "the post time and expire time should be in
// the same block"): a fieldset holding "Post now" (ticked) or "Post later",
// then "Expire post", unticked; each shows a date and a time only when asked.
const when = readFileSync(new URL('../director/components/WhenFields.tsx', import.meta.url), 'utf8');
assert.equal((when.match(/<fieldset /g) ?? []).length, 1, 'one block');
assert.match(when, /checked=\{!later\} onChange=\{\(\) => onLater\(false\)\} \/> \{verb\} now/);
assert.match(when, /checked=\{later\} onChange=\{\(\) => onLater\(true\)\} \/> \{verb\} later/);
assert.match(when, /\{later && <DateTime /);
assert.match(when, /type="checkbox" className="tick" checked=\{on\}[^\n]*\/> Expire post/);
assert.match(when, /\{on && \(/);
const form = readFileSync(new URL('../director/announcements/AnnouncementManager.tsx', import.meta.url), 'utf8');
assert.match(form, /<WhenCard summary=[^>]*>\s*<SendWhen\s+verb="Post"[^]*?<ExpireWhen[^]*?<\/WhenCard>/, 'the announcement form has both rows in the one block');
assert.match(form, /expireOn: !!down,/, 'a post with no expiry opens with Expire post unticked');
assert.match(form, /<ExpireWhen[^]*?<AnnounceEmail [^]*?<\/WhenCard>/, '"Also email everyone" is the block\'s third row (#announce-email)');

// No dash in anything a person reads from the When card or Write to players.
for (const f of ['../director/components/WhenFields.tsx', './whenPick.ts']) {
  const src = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.ok(!/[—–]/.test(src), `${f}: no em or en dash in words a person reads`);
}

console.log('whenPick.selfcheck: ok');
