/**
 * The reader's practice tools (#reader-longtail): tap tempo, the tuner's
 * ear and its note names, and the limits. Run:
 *   node --experimental-strip-types src/director/member/practice.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { A4_MAX, A4_MIN, BPM_MAX, BPM_MIN, PACE_MAX, PACE_MIN, clampA4, clampBeats, clampBpm, clampPace, clampRef, clampSub, clampTranspose, clampVol, detectPitch, noteHz, noteOf, soundOf, tapTempo, writtenHz } from './practice.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

// ── Limits ──
check(clampBpm(10) === BPM_MIN && clampBpm(999) === BPM_MAX && clampBpm(119.6) === 120 && clampBpm('x') === 60 && clampBpm(NaN) === 60, 'a tempo is held to 30 to 240, and junk is 60');
check(clampBeats(0) === 1 && clampBeats(40) === 12 && clampBeats(undefined) === 4, 'beats in a bar are 1 to 12');
check(clampPace(1) === PACE_MIN && clampPace(1e6) === PACE_MAX && clampPace(null) === 60, 'a page is 5 to 600 seconds');
check(clampA4(300) === A4_MIN && clampA4(500) === A4_MAX && clampA4({}) === 440, 'the A is 415 to 466, 440 to start');

// ── Tap tempo ──
check(tapTempo([]) === null && tapTempo([1000]) === null, 'one tap is no tempo');
check(tapTempo([0, 500, 1000, 1500]) === 120, 'taps half a second apart are 120');
check(tapTempo([0, 500, 1000, 9000, 10000]) === 60, 'a long gap starts the count again');
check(tapTempo([0, 400, 800, 1200, 2200, 3200, 4200, 5200, 6200, 7200, 8200]) === 60, 'only the last six gaps count');
check(tapTempo([0, 10]) === BPM_MAX && tapTempo([0, 1999]) === 30, 'and the answer stays inside the limits');

// ── The tuner's ear ──
const RATE = 48000, N = 4096;
const wave = (hz: number, parts: number[] = [1], level = 0.3) => Float32Array.from({ length: N }, (_, i) => level * parts.reduce((s, a, k) => s + a * Math.sin((2 * Math.PI * hz * (k + 1) * i) / RATE), 0));
const centsOff = (got: number | null, want: number) => (got === null ? Infinity : Math.abs(1200 * Math.log2(got / want)));
for (const hz of [41.2, 110, 196, 440, 442, 1318.5, 3520]) check(centsOff(detectPitch(wave(hz), RATE), hz) < 5, `a plain tone at ${hz} Hz is heard within five cents`);
// A string's sound: strong overtones, and the note is still the bottom one, not an octave off either way.
check(centsOff(detectPitch(wave(110, [1, 0.9, 0.7, 0.5, 0.3]), RATE), 110) < 5, 'a note with strong overtones is its fundamental');
check(centsOff(detectPitch(wave(220, [0.3, 1, 0.2]), RATE), 220) < 5, 'and so is one whose second overtone is the loudest');
check(detectPitch(new Float32Array(N), RATE) === null && detectPitch(wave(440, [1], 0.001), RATE) === null, 'silence, and a sound too soft, name no note');
{
  let seed = 7;
  const noise = Float32Array.from({ length: N }, () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed / 2147483648 - 0.5) * 0.6; });
  check(detectPitch(noise, RATE) === null, 'noise names no note');
  check(detectPitch(new Float32Array(4), RATE) === null, 'a buffer too short to hold a note names none');
}

// ── Note names ──
const said = (hz: number, a4?: number) => { const n = noteOf(hz, a4); return `${n.name}${n.octave} ${n.cents}`; };
check(said(440) === 'A4 0' && said(261.63) === 'C4 0' && said(41.2) === 'E1 0' && said(466.16) === 'B♭4 0', 'pitches are named, with their octave');
check(said(445) === 'A4 20' && said(435) === 'A4 -20', 'sharp is plus, flat is minus');
check(said(442, 442) === 'A4 0' && said(440, 442) === 'A4 -8', 'against the A the player set');

// ── Newzik-style options ──
check(clampSub(3) === 3 && clampSub(5) === 1 && clampSub('x') === 1, 'subdivisions are 1 to 4, junk is none');
check(clampVol(0) === 1 && clampVol(99) === 10 && clampVol(undefined) === 7, 'volume is 1 to 10');
check(clampTranspose(-20) === -12 && clampTranspose(2) === 2 && clampTranspose('x') === 0, 'transposition is 12 either way');
check(clampRef(0) === 36 && clampRef(69) === 69, 'the reference note is C2 to C7');
check(soundOf('wood').id === 'wood' && soundOf('nope').id === 'click', 'an unknown sound is the click');
check(Math.abs(noteHz(69) - 440) < 1e-9 && Math.abs(noteHz(60, 440) - 261.6256) < 1e-3 && Math.abs(noteHz(69, 442) - 442) < 1e-9, 'a note number is its pitch');
{ const n = noteOf(writtenHz(466.16, 2)); check(n.name === 'C' && n.octave === 5 && Math.abs(n.cents) <= 1, 'a B♭ clarinet sounding B♭4 reads C5'); }

// ── Pure: the file imports nothing and runs nothing when loaded ──
check(!/^\s*import\s/m.test(readFileSync(new URL('./practice.ts', import.meta.url), 'utf8')), 'practice.ts imports nothing');

if (failures) { console.error(`\npractice.selfcheck: ${failures} FAILED`); process.exit(1); }
console.log('practice.selfcheck: all checks passed');
