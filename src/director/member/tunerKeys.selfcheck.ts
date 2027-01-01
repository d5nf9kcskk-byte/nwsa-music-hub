/**
 * The tuner's instruments by key (#reader-practice).
 * Run: node --experimental-strip-types src/director/member/tunerKeys.selfcheck.ts
 */
import { INSTRUMENT_KEYS, OTHER_KEYS, keyOf } from './tunerKeys.ts';
import { TRANSPOSE_MAX, TRANSPOSE_MIN, noteHz, noteOf, writtenHz } from './practice.ts';

let failed = 0;
const check = (ok: boolean, what: string) => { if (!ok) { failed++; console.error(`FAIL: ${what}`); } };

// The key, worked out apart from the sum in keyOf: the player reads what writtenHz names, so the pitch that reads as a C
// is the instrument's key.
for (let shift = TRANSPOSE_MIN; shift <= TRANSPOSE_MAX; shift++) {
  const sounds = Array.from({ length: 12 }, (_, k) => 60 + k).find(midi => noteOf(writtenHz(noteHz(midi), shift)).name === 'C')!;
  const name = noteOf(noteHz(sounds)).name.replace('C♯', 'D♭').replace('F♯', 'G♭');
  check(keyOf(shift) === name, `a shift of ${shift} is an instrument in ${name}, not ${keyOf(shift)}`);
}

const named = (shift: number) => INSTRUMENT_KEYS.find(x => x.shift === shift)?.name ?? '';
check(named(2).startsWith('B♭ ') && named(3).startsWith('A ') && named(7).startsWith('F ') && named(9).startsWith('E♭ '), 'the four common instruments keep their keys');
check(/trumpet/.test(named(-2)) && named(-2).startsWith('D '), 'a D trumpet sounds above what it reads');

const all = [...INSTRUMENT_KEYS, ...OTHER_KEYS].map(x => x.shift).sort((a, b) => a - b);
check(all.length === TRANSPOSE_MAX - TRANSPOSE_MIN + 1 && all.every((s, i) => s === TRANSPOSE_MIN + i), 'every step is in the list once, so a kept one always shows');

if (failed) process.exit(1);
console.log('The tuner names its instruments by key.');
