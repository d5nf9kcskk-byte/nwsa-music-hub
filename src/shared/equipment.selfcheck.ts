/**
 * Pins the concert equipment count (#equipment-auto). Run:
 *   node src/shared/equipment.selfcheck.ts
 */
import { rosterTally, percussionPlan, percussionStations, shownEquipment } from './equipment.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}
const many = (n: number, p: { instrument?: string; section?: string }) => Array.from({ length: n }, () => ({ ...p }));

// Strings share a stand per two, per section, rounded up; basses get no chair.
const strings = rosterTally([
  ...many(7, { instrument: 'Violin', section: 'Violin I' }),
  ...many(6, { instrument: 'Violin', section: 'Violin II' }),
  ...many(7, { instrument: 'Viola' }),
  ...many(3, { instrument: 'Double Bass' }),
]);
assert(strings.players === 23, 'every string player counts');
assert(strings.chairs === 20, 'basses get no chair');
assert(strings.stands === 4 + 3 + 4 + 2, `desks round up per section, got ${strings.stands}`);

// Winds, brass, harp, keyboard: a chair and a stand each. Percussion: a chair,
// and no stand per player (stations instead). Voices and the podium: not counted.
const rest = rosterTally([
  { instrument: 'Flute' }, { instrument: 'Trumpet' }, { instrument: 'Harp' }, { instrument: 'Piano' },
  { instrument: 'Timpani' }, { instrument: 'Percussion' },
  { instrument: 'Soprano' }, { section: '' }, {},
]);
assert(rest.players === 6 && rest.chairs === 6, 'percussion, harp and keyboard each get a chair');
assert(rest.stands === 4, 'percussionists add no stands of their own');
assert(rest.uncounted === 3, 'a voice and people with no instrument are left out, and said so');
assert(rosterTally([{ instrument: 'Bassoon' }, { instrument: 'Bass Trombone' }]).chairs === 2, 'only the string bass loses its chair');

// Percussion: union in program order, pieces named, tacet skipped, gaps flagged.
const plan = percussionPlan([
  { title: 'Finlandia', percussion: 'timpani, bass drum, cymbals' },
  { title: 'Pines', percussion: 'Timpani, xylophone, snare drum (tambour militaire)' },
  { title: 'Air', instrumentation: 'str' },
  { title: 'Bolero', instrumentation: '2 2 2 2 — 4 2 3 1 — tmp+perc — str' },
  { title: 'New piece' },
  { title: 'Choir number', tacet: true },
]);
assert(plan.lines[0] === 'Timpani: Finlandia, Pines', `same instrument merges, got ${plan.lines[0]}`);
assert(plan.lines.includes('Snare drum (tambour militaire): Pines'), 'the list is taken as written');
assert(plan.unlisted.join('|') === 'Bolero|New piece', 'scored-for-percussion and unknown pieces are flagged; strings-only and tacet are not');
assert(percussionStations(plan.lines) === 3, 'timpani, mallets, battery');
assert(percussionStations(['Bass drum: X', 'Cymbals: X']) === 1, 'battery is one station');

// Singular and plural are one instrument; the first spelling is the one shown.
const plural = percussionPlan([
  { title: 'Thunder', percussion: 'suspended cymbal, bongos' },
  { title: 'Tico', percussion: 'Suspended cymbals, bongo, bass drum, castanets' },
]);
assert(plural.lines[0] === 'Suspended cymbal: Thunder, Tico', `plural merges, got ${plural.lines[0]}`);
assert(plural.lines.length === 4, 'bongos and bongo are one line; bass drum keeps its s');

// A mark tree, wind chimes, sleigh bells and cowbell are battery, not mallets.
assert(percussionStations(['Mark chimes: Tico', 'Sleigh bells: X', 'Cowbell: X', 'Wind chimes: X']) === 1, 'hung chimes and bells are battery');
assert(percussionStations(['Chimes: X', 'Bells: X']) === 1, 'tubular chimes and orchestra bells are mallets');
assert(percussionStations(['Mark chimes: X', 'Glockenspiel: X']) === 2, 'battery and mallets are two stations');

// A typed value replaces the count; an untyped one follows it.
const tally = { players: 10, chairs: 9, stands: 6 };
const auto = shownEquipment(undefined, tally, plan);
assert(auto.chairs === 9 && auto.stands === 9 && auto.auto.chairs && auto.auto.stands, 'stands = roster stands + stations');
assert(auto.unlisted.length === 2, 'gaps show while percussion is automatic');
const typed = shownEquipment({ chairs: 40, percussion: ['Timpani'] }, tally, plan);
assert(typed.chairs === 40 && !typed.auto.chairs, 'a typed chair count wins');
assert(typed.stands === 7 && typed.auto.stands, 'stands still follow the roster, with the typed percussion stations');
assert(typed.unlisted.length === 0, 'typed percussion clears the flags');
const fewer = shownEquipment(undefined, { players: 9, chairs: 8, stands: 5 }, plan);
assert(fewer.chairs === 8 && fewer.stands === 8, 'taking a player away changes the count');
const nobody = shownEquipment(undefined, { players: 0, chairs: 0, stands: 0 }, plan);
assert(nobody.chairs === undefined && nobody.stands === undefined, 'no players, no automatic number');

console.log('equipment self-check passed');
