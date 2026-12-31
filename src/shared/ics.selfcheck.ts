/**
 * What a synced calendar entry says on a personnel build (AISO), and that the
 * school's entry for the same event has not moved (#personnel-ics).
 *
 * The school's text is read with no define, as the feed script reads it. The
 * personnel text comes from a fresh copy of the module loaded with the define
 * on, as AISO's functions bundle has it.
 * Run: npx tsx src/shared/ics.selfcheck.ts
 */
import * as school from './ics.ts';

let failures = 0;
function check(ok: boolean, msg: string) {
  if (!ok) { failures++; console.error(`FAIL: ${msg}`); }
}
function same(got: string, want: string, msg: string) {
  check(got === want, `${msg}\n--- got\n${got}\n--- want\n${want}`);
}

const FRESH = '?personnel-ics'; // a fresh module copy, read with the define on
(globalThis as { __ORG_PERSONNEL__?: boolean }).__ORG_PERSONNEL__ = true;
const aiso = await import(`./ics.ts${FRESH}`) as typeof school;
delete (globalThis as { __ORG_PERSONNEL__?: boolean }).__ORG_PERSONNEL__;

type Event = Parameters<typeof school.icsEvent>[0];
type Lookups = Parameters<typeof school.icsEvent>[1];
const branding = { prodId: '-//X//EN', uidDomain: 'x.hub', timezone: 'America/New_York', namePrefix: 'X' };
const names: Record<string, string> = { orch: 'Orchestra', strings: 'Strings' };
const library: Record<string, { title: string; composer?: string }> = {
  a: { title: 'Finlandia', composer: 'Sibelius' }, b: { title: 'Boléro' },
};
const lookups: Lookups = { ensembleName: id => names[id], piece: id => library[id] };

/** The value of one property, unfolded, as a calendar app reads it. */
const prop = (vevent: string, name: string) => vevent.replace(/\r\n /g, '').split('\r\n')
  .find(l => l.startsWith(`${name}:`) || l.startsWith(`${name};`))?.replace(/^[^:]*:/, '');
const plain = (s = '') => s.replace(/\\n/g, '\n').replace(/\\([\\;,])/g, '$1');
const notes = (e: Event, l: Lookups = lookups) => plain(prop(aiso.icsEvent(e, l, branding), 'DESCRIPTION'));
const span = (e: Partial<Event>) => {
  const v = aiso.icsEvent({ id: 'x', date: '2027-01-12', ...e }, lookups, branding);
  return `${prop(v, 'DTSTART')} ${prop(v, 'DTEND')}`;
};

const rehearsal: Event = {
  id: 'r1', type: 'Rehearsal', title: 'Dress rehearsal', status: 'Scheduled', date: '2027-01-12',
  callTime: '18:30', startTime: '19:00', endTime: '21:30',
  location: 'Main stage', venueAddress: '6400 Sugarloaf Pkwy, Duluth, GA 30097',
  dress: 'Street clothes', slot: 'Second half', repertoire: 'Start with the finale',
  notes: '# Parking\nUse **Lot B**; [map](/event/r1)\n- Bring a stand', ensembleIds: ['orch', 'strings'], pieceIds: ['a', 'b'],
  links: [{ label: 'Stage plot', url: 'https://x.org/plot.pdf' }, { label: 'The concert', url: '/event/c1' }, { label: 'Bad', url: 'javascript:alert(1)' }],
};
// What the office keeps on the event, and no player may read in a calendar.
const office = {
  changeNote: 'Was Johns Creek', changeLog: 'location: Johns Creek to Main stage', updatedBy: 'staff@x.org', updatedAt: 1,
  equipment: { chairs: 41, stands: 23, percussion: ['Timpani'] },
} as Partial<Event>;
const program = () => [
  { title: 'Symphony No. 5', composer: 'Beethoven', movements: ['Allegro con brio', '', 'Andante con moto'] },
  { title: '' },
  { title: 'Finlandia', composer: 'Sibelius' },
  { title: 'Boléro' },
];

// ── The whole card, in order, one item per line ──
same(notes({ ...rehearsal, ...office, dress: ' Street clothes ' }, { ...lookups, program, siteUrl: 'https://hub.x.org/' }), [
  '⚠ Updated',
  'Call time: 6:30 PM',
  'Start time: 7:00 PM',
  'Dress: Street clothes',
  'Second half',
  'Rehearsal order:',
  '1. Symphony No. 5, Beethoven',
  '   • Allegro con brio',
  '   • Andante con moto',
  '2. Finlandia, Sibelius',
  '3. Boléro',
  'Repertoire: Start with the finale',
  'Notes:',
  'Parking',
  'Use Lot B; map (https://hub.x.org/event/r1)',
  '• Bring a stand',
  'Rehearsal: Orchestra, Strings',
  'Stage plot: https://x.org/plot.pdf',
  'The concert: https://hub.x.org/event/c1',
].join('\n'), 'a rehearsal says everything its card says, in order, and nothing of the office\'s');
// The wire itself, not un-escaped: a bare comma or semicolon breaks some apps.
{
  const v = aiso.icsEvent({ id: 'x', date: '2027-01-12', location: 'Hall; east', venueAddress: '1 Oak St, Atlanta', notes: 'A, b; c\\d\ne' }, lookups, branding);
  check(prop(v, 'LOCATION') === 'Hall\\; east\\, 1 Oak St\\, Atlanta', `the place is escaped (${prop(v, 'LOCATION')})`);
  check(prop(v, 'DESCRIPTION') === 'Notes:\\nA\\, b\\; c\\\\d\\ne', `the notes are escaped (${prop(v, 'DESCRIPTION')})`);
}

// ── The order: where it comes from and what it is called ──
const music = (e: Partial<Event>, l: Partial<Lookups> = {}) =>
  notes({ id: 'x', date: '2027-01-12', startTime: '19:00', ...e }, { ...lookups, ...l });
same(music({ type: 'Concert', pieceIds: ['b', 'gone', 'a'] }), 'Program:\n1. Boléro\n2. Finlandia, Sibelius', 'with no program lookup, the linked pieces are numbered');
same(music({ type: 'Rehearsal', pieceIds: ['a'] }, { program: () => [] }), 'Rehearsal order:\n1. Finlandia, Sibelius', 'an empty program falls back to the linked pieces');
same(music({ type: 'Rehearsal' }, { program: () => [{ title: 'Boléro' }], programFrom: () => 'Winter Concert' }),
  'To rehearse, from the Winter Concert program:\n1. Boléro', 'a concert\'s program is never called the rehearsal order');
same(music({ type: 'Rehearsal' }, { program: () => [{ title: 'Boléro' }], programFrom: () => '' }),
  'To rehearse, from the concert program:\n1. Boléro', 'nor when that concert has no title');
same(music({ type: 'Sectional', pieceIds: ['b'] }), 'Rehearsal order:\n1. Boléro', 'a sectional rehearses too');
same(music({ type: 'Rehearsal' }), '', 'no music, no heading');

// ── Times ──
same(notes({ id: 'x', type: 'Concert', date: '2027-01-12', callTime: '18:00', startTime: '19:30' }), 'Call time: 6:00 PM\nStart time: 7:30 PM', 'a concert labels both times');
same(notes({ id: 'x', type: 'Rehearsal', date: '2027-01-12' }), 'Start time: TBA', 'a rehearsal with no time says so, as the card does');
same(notes({ id: 'x', type: 'Concert', date: '2027-01-12', callTime: '18:00' }), 'Call time: 6:00 PM\nStart time: TBA', 'so does a concert with only a call');
same(notes({ id: 'x', type: 'Rehearsal', date: '2027-01-12', endTime: '21:30' }), 'Start time: TBA\nEnd time: 9:30 PM', 'an end time alone is not lost in an all-day entry');
same(notes({ id: 'x', type: 'Event', date: '2027-01-12' }), '', 'an all-day event says nothing about time');
same(span({ callTime: '18:30', startTime: '19:00', endTime: '21:30' }), '20270112T183000 20270112T213000', 'the entry begins at the call time');
same(span({ startTime: '19:00', endTime: '21:30' }), '20270112T190000 20270112T213000', 'no call time: it begins at the start');
same(span({ callTime: '18:00', startTime: '19:30' }), '20270112T180000 20270112T213000', 'no end time: two hours from the start, not from the call');
same(span({ callTime: '18:00' }), '20270112T180000 20270112T200000', 'a call time alone: two hours from it');
same(span({ callTime: '20:00', startTime: '19:00', endTime: '21:00' }), '20270112T190000 20270112T210000', 'a call after the start never hides the start');
same(span({ startTime: '20:00', endTime: '00:30' }), '20270112T200000 20270113T003000', 'an end past midnight is the next day');
same(span({ startTime: '23:00' }), '20270112T230000 20270113T010000', 'so is a length that runs past it');
same(span({ startTime: '19:00', endTime: '09:30' }), '20270112T190000 20270112T210000', 'an end typed as AM is not a 14-hour rehearsal');
same(span({ startTime: '09:00', endTime: '22:00' }), '20270112T090000 20270112T220000', 'a long day keeps its own end');
same(span({}), '20270112 20270113', 'no time at all: the whole day');
same(span({ startTime: 'TBA' }), '20270112 20270113', 'a time that is not a time never breaks the calendar');

// ── Updated and Cancelled (#player-no-history) ──
same(notes({ id: 'x', date: '2027-01-12', changeNote: 'Was Johns Creek, now Roswell' }), '⚠ Updated', 'an updated call says Updated, never the note');
same(notes({ id: 'x', date: '2027-01-12', startTime: '19:30', changeFrom: { startTime: '19:00' } }), '⚠ Updated', 'a moved call with no note says Updated, never the old time');
same(notes({ id: 'x', date: '2027-01-12', changeFrom: { date: '2027-01-11' } }), '⚠ Updated', 'so does a moved day');
same(notes({ id: 'x', date: '2027-01-12', endTime: '22:00', changeFrom: { endTime: '21:30' } }).split('\n')[0], '⚠ Updated', 'a moved end');
same(notes({ id: 'x', date: '2027-01-12', location: 'Roswell', changeFrom: { location: 'Johns Creek' } }), '⚠ Updated', 'and a moved room');
same(notes({ id: 'x', date: '2027-01-12', startTime: '19:00', changeFrom: { startTime: '19:00' } }), '', 'a call put back is not updated');
same(notes({ id: 'x', date: '2027-01-12', status: 'Cancelled', changeNote: 'Hall flooded' }), '⚠ Cancelled: Hall flooded', 'a cancelled call keeps its note');
same(notes({ id: 'x', date: '2027-01-12', status: 'Cancelled', changeNote: 'Cancelled' }), '⚠ Cancelled', 'and never says Cancelled twice');
{
  const off = aiso.icsEvent({ ...rehearsal, status: 'Cancelled' }, lookups, branding);
  check(prop(off, 'STATUS') === 'CANCELLED' && prop(off, 'SUMMARY') === '[CANCELLED] Dress rehearsal', 'a cancelled call is marked in its status and its title');
}

// ── Place, title, links ──
const place = (location?: string, venueAddress?: string) => plain(prop(aiso.icsEvent({ id: 'x', date: '2027-01-12', location, venueAddress }, lookups, branding), 'LOCATION'));
same(place('Main stage', '1 Peachtree St, Atlanta'), 'Main stage, 1 Peachtree St, Atlanta', 'the room and the address together');
same(place('Main stage'), 'Main stage', 'a room alone');
same(place(undefined, '1 Peachtree St'), '1 Peachtree St', 'an address alone');
same(place('Gas South Theater', 'Gas South Theater, 6400 Sugarloaf Pkwy'), 'Gas South Theater, 6400 Sugarloaf Pkwy', 'an address that begins with the room is not doubled');
same(place('Hall, 1 Peachtree St', '1 Peachtree St'), 'Hall, 1 Peachtree St', 'nor a room that holds the address');
same(place('10', '10475 Medlock Bridge Rd'), '10, 10475 Medlock Bridge Rd', 'a room number is not the start of the street number');
same(place(), '', 'neither, no line');
const title = (e: Partial<Event>) => prop(aiso.icsEvent({ id: 'x', date: '2027-01-12', ...e }, lookups, branding), 'SUMMARY');
check(title({ type: 'Rehearsal', ensembleIds: ['orch'] }) === 'Orchestra: Rehearsal', `an untitled call says what it is (${title({ type: 'Rehearsal', ensembleIds: ['orch'] })})`);
check(title({ type: 'Rehearsal', title: 'Dress', ensembleIds: ['orch'] }) === 'Dress', 'a titled call keeps its title');
same(notes({ id: 'x', date: '2027-01-12', links: [{ label: 'The concert', url: '/event/c1' }] }), 'The concert (in the Hub)', 'with no site address, an in-app link never prints a broken one');

same(notes({ id: 'x', date: '2027-01-12', links: [
  { label: 'Office', url: 'mailto:info@x.org' }, { label: 'Late', url: 'tel:+16785550100' }, { label: 'Calendar', url: './calendar' },
] }, { ...lookups, siteUrl: 'https://hub.x.org/' }), 'Office: mailto:info@x.org\nLate: tel:+16785550100\nCalendar: https://hub.x.org/calendar', 'every kind of link the card shows');

// ── Who and what kind, when the title does not say ──
same(notes({ id: 'x', type: 'Sectional', title: 'Strings, Studio B', date: '2027-01-12', startTime: '19:00' }), 'Sectional', 'a titled call with no group still says its kind');
same(notes({ id: 'x', type: 'Concert', title: 'Winter Concert', date: '2027-01-12', startTime: '19:00' }), '', 'unless its title already does');
{
  const many = { ensembleName: (id: string) => id };
  same(notes({ id: 'x', type: 'Rehearsal', date: '2027-01-12', startTime: '19:00', sharedBlock: true, ensembleIds: ['A', 'B', 'C', 'D'] }, many), 'Combined Rehearsal: A, B, C, D', 'a combined call names every group, past the three its title holds');
}
same(notes({ id: 'x', date: '2027-01-12', unitInfo: 'Chapter 7', pickupTime: '21:45' }), 'Unit: Chapter 7\nPickup: 9:45 PM', 'the card\'s unit and the day sheet\'s pickup');

// ── One bad record never stops the calendar ──
same(notes({
  id: 'x', date: '2027-01-12', type: null, title: null, startTime: null, endTime: null, callTime: null, dress: null, slot: null, location: null, venueAddress: null,
  notes: null, repertoire: null, changeNote: null, changeFrom: null, pieceIds: null, ensembleIds: null, pickupTime: null, unitInfo: null,
  links: [null, {}, { label: 'No address' }, { label: null, url: 'https://x.org' }],
} as never), 'https://x.org', 'empty fields and broken links are left out');

// ── Nothing but a date ──
same(aiso.icsEvent({ id: 'x', date: '2027-01-12' }, lookups, branding), [
  'BEGIN:VEVENT', 'UID:x@x.hub', 'SUMMARY:X Event', 'DTSTART;VALUE=DATE:20270112', 'DTEND;VALUE=DATE:20270113', 'STATUS:CONFIRMED', 'END:VEVENT',
].join('\r\n'), 'an event with nothing but a date has no notes line');

// ── Long notes arrive whole, every line 75 octets at most, no emoji split ──
{
  const long = 'Bring your folder 🎻 and a pencil. '.repeat(120).trim();
  const v = aiso.icsEvent({ id: 'x', date: '2027-01-12', notes: long }, lookups, branding);
  const wire = Buffer.from(v, 'utf8').toString('utf8'); // what a phone receives
  same(plain(prop(wire, 'DESCRIPTION')), `Notes:\n${long}`, 'long notes arrive whole');
  check(v.split('\r\n').every(l => Buffer.byteLength(l) <= 75), 'no line is over 75 octets');
}

// ── Apps look again hourly ──
{
  const head = (m: typeof school) => m.icsCalendar('AISO', 'Calls', [], branding);
  const hourly = '\r\nREFRESH-INTERVAL;VALUE=DURATION:PT1H\r\nX-PUBLISHED-TTL:PT1H';
  check(head(aiso).includes(`X-WR-TIMEZONE:America/New_York${hourly}\r\n`), 'a personnel calendar asks to be read again hourly');
  same(head(aiso).replace(hourly, ''), head(school), 'and is otherwise the school\'s header');
}

// ── The school's entry for the same event: frozen, byte for byte ──
same(school.icsEvent({ ...rehearsal, changeNote: 'Moved' }, { ...lookups, program, programFrom: () => 'X', siteUrl: 'https://hub.x.org/' }, branding), [
  'BEGIN:VEVENT',
  'UID:r1@x.hub',
  'SUMMARY:Dress rehearsal',
  'DTSTART:20270112T190000',
  'DTEND:20270112T213000',
  'STATUS:CONFIRMED',
  'LOCATION:Main stage',
  'DESCRIPTION:Orchestra\\, Strings\\n⚠ Changed: Moved\\nSecond half\\nRepertoire:',
  '  Start with the finale · Finlandia — Sibelius · Boléro\\nParking\\nUse Lot B',
  ' \\; map (/event/r1)\\n• Bring a stand',
  'END:VEVENT',
].join('\r\n'), 'the school\'s entry has not moved');
same(school.icsCalendar('N', 'D', [], branding), [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//X//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
  'X-WR-CALNAME:N', 'X-WR-CALDESC:D', 'X-WR-TIMEZONE:America/New_York', '', 'END:VCALENDAR',
].join('\r\n'), 'the school\'s header has not moved');

if (failures > 0) { console.error(`ics self-check FAILED (${failures})`); process.exit(1); }
console.log('ics self-check: ok');
