/**
 * The tuner's transposing instruments, by key and name (#reader-practice). A
 * `shift` is how many semitones the note a player reads stands above the one
 * that sounds (a B♭ clarinet: 2), as `writtenHz` takes it. The key is worked
 * out from it; only the instruments' names are typed here.
 */
import { TRANSPOSE_MAX, TRANSPOSE_MIN } from './practice.ts';

const LETTERS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

/** The key of an instrument: what sounds when its player reads a C. */
export const keyOf = (shift: number) => LETTERS[((-shift % 12) + 12) % 12];

/** In the order a player looks for them. A tenor saxophone or a bass clarinet takes B♭: the note's name is right, and
 *  the octave beside it reads one low. */
const NAMED: readonly (readonly [number, string])[] = [
  [0, 'concert pitch'], [2, 'clarinet, trumpet'], [3, 'clarinet'], [7, 'horn, English horn'], [9, 'alto saxophone'],
  [5, 'alto flute'], [-3, 'high clarinet, trumpet'], [-2, 'trumpet'], [-12, 'piccolo'], [12, 'double bass, contrabassoon'],
];

export const INSTRUMENT_KEYS = NAMED.map(([shift, who]) => ({ shift, name: `${keyOf(shift)} · ${who}` }));

/** Every other step, so nothing kept before is lost. */
export const OTHER_KEYS = Array.from({ length: TRANSPOSE_MAX - TRANSPOSE_MIN + 1 }, (_, k) => TRANSPOSE_MIN + k)
  .filter(shift => !NAMED.some(n => n[0] === shift))
  .map(shift => ({ shift, name: `${keyOf(shift)} (${shift > 0 ? '+' : ''}${shift})` }));
