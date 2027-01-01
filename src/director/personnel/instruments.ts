import { scoreOrderRank } from '../scoreOrder.ts';
import { refusedCell } from './importPlan.ts';

/**
 * The list an instrument is picked from on Personnel (#instrument-list). The
 * ORDER and the meaning of a name stay with `scoreOrderRank` and `partIsMine`:
 * a name goes here only if both read it right, which the self-check asks of
 * every one. Left out because they do not: Piccolo Trumpet and Wagner Tuba
 * (ranked as another instrument), Flugelhorn, Contrabass Clarinet and Bass
 * Guitar (handed another instrument's parts). The office can still add one.
 */
export const INSTRUMENTS = [
  'Piccolo', 'Flute', 'Alto Flute', 'Bass Flute', 'Oboe', 'English Horn',
  'E-flat Clarinet', 'Clarinet', 'Alto Clarinet', 'Bass Clarinet', 'Bassoon', 'Contrabassoon',
  'Soprano Saxophone', 'Alto Saxophone', 'Tenor Saxophone', 'Baritone Saxophone',
  'Horn', 'Trumpet', 'Bass Trumpet', 'Cornet', 'Trombone', 'Bass Trombone', 'Euphonium', 'Tuba',
  'Timpani', 'Percussion', 'Drum Set', 'Marimba', 'Vibraphone', 'Xylophone', 'Glockenspiel',
  'Harp', 'Harpsichord', 'Piano', 'Celesta', 'Organ', 'Accordion', 'Guitar',
  'Violin', 'Viola', 'Cello', 'Double Bass',
];

/** One instrument however it is typed: capitals, accents, spaces and plurals aside. */
const key = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/♭/g, 'flat').toLowerCase()
  .replace(/sses\b/g, 'ss').replace(/([^s])s\b/g, '$1').replace(/[^\p{L}]/gu, '');

/** The built-in names and every one already on the roster, in score order.
 *  `own` is what this person holds: always in the list exactly as stored, so
 *  an unusual name still shows and saving something else leaves it alone. */
export function instrumentChoices(roster: readonly string[], own: readonly string[] = []): string[] {
  const list = [...INSTRUMENTS];
  const has = new Set(list.map(key));
  for (const raw of roster) {
    const name = raw.trim();
    if (key(name) && !has.has(key(name))) { has.add(key(name)); list.push(name); }
  }
  for (const name of own) if (name && !list.includes(name)) list.push(name);
  return list.sort((a, b) => scoreOrderRank(a) - scoreOrderRank(b));
}

/** How many letters apart two words are. */
function lettersApart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

export type NewInstrument = { refused: string } | { name: string; had: boolean } | { name: string; near: string[] };

/** What to do with a typed new instrument: refuse it, take it (`had`: it was in
 *  the list already, and `name` is the list's spelling), or ask about `near`:
 *  the closest spelling, and the closest the score order ranks the same. */
export function newInstrument(typed: string, list: readonly string[]): NewInstrument {
  const t = typed.trim().replace(/\s+/g, ' ');
  if (refusedCell(t)) return { refused: 'That looks like a Social Security or employer id number. The Hub never stores those.' };
  if (!key(t)) return { refused: 'Type the instrument.' };
  if (/[\d,;/]/.test(t)) return { refused: 'Type one instrument, with no numbers.' };
  const k = key(t);
  const same = list.find(x => key(x) === k);
  if (same) return { name: same, had: true };
  const name = t[0].toUpperCase() + t.slice(1);
  const byLetters = list.map(x => ({ x, d: lettersApart(k, key(x)) })).sort((a, b) => a.d - b.d);
  const rank = scoreOrderRank(t);
  const near = [
    byLetters.find(c => c.d <= (k.length < 6 ? 1 : 2)),
    rank < 998 ? byLetters.find(c => scoreOrderRank(c.x) === rank) : undefined,
  ].flatMap(c => c?.x ?? []);
  return near.length ? { name, near: [...new Set(near)] } : { name, had: false };
}
