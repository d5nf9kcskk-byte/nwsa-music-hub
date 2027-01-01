/**
 * The reader's piano (#reader-piano), its pure parts: where the keys are, what
 * the fingers hold, what is remembered, and that it makes its own sound.
 * Run: npx tsx src/director/member/piano.selfcheck.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BLACK_H, FAMILIES, INSTRUMENTS, KEY_WIDTHS, RECORDED, hands, keyAt, keyName, keysOf, octMax, readPiano, whiteMidi, whitesFor } from './piano';

// Keys: nineteen white from C4 end on G6, as Newzik opens, with black keys where a piano has them.
assert.equal(whiteMidi(4, 0), 60);
assert.equal(whiteMidi(4, 18), 91, 'the nineteenth white key from C4 is G6');
const keys = keysOf(4, 19);
assert.equal(keys.filter(k => !k.black).length, 19);
assert.deepEqual(keys.filter(k => k.black).map(k => k.midi % 12), [1, 3, 6, 8, 10, 1, 3, 6, 8, 10, 1, 3, 6]);
assert.deepEqual(keys.map(k => k.midi), Array.from({ length: keys.length }, (_, i) => 60 + i), 'every semitone once, low to high');
assert.equal(keysOf(4, 8).at(-1)!.midi, 72, 'no black key after the last white one');

// A point to a note: black keys sit over the seam in the upper part only.
const w = 1 / 19;
assert.equal(keyAt(keys, w * 0.5, 0.9), 60);
assert.equal(keyAt(keys, w * 1.0, 0.1), 61, 'the seam high up is the black key');
assert.equal(keyAt(keys, w * 1.01, BLACK_H + 0.01), 62, 'below the black key it is the white one');
assert.equal(keyAt(keys, w * 3.0, 0.1), 65, 'no black key between E and F');
assert.equal(keyAt(keys, 0.999, 1), 91);
for (const [x, y] of [[-0.01, 0.5], [1, 0.5], [0.5, -0.01], [0.5, 1.01], [NaN, 0.5]]) assert.equal(keyAt(keys, x, y), null, `${x},${y} is off the keys`);
assert.equal(keyName(61), 'C sharp 4');

// Octaves and sizes.
assert.equal(octMax(19), 6, 'at 19 keys the right arrow stops at the sixth octave');
assert.equal(octMax(8), 7);
assert.equal(whitesFor(1024, 54), 19);
assert.equal(whitesFor(375, 54), 8, 'a phone still gets C to C');
assert.ok(whitesFor(1366, KEY_WIDTHS[0]) <= 29);
for (let n = 8; n <= 29; n++) assert.ok(whiteMidi(octMax(n), n - 1) <= 115, `${n} keys never go past G8`);

// Fingers: chords, sliding, two fingers on one key, the lock as a sustain pedal.
const log: string[] = [];
const h = hands(m => log.push(`+${m}`), m => log.push(`-${m}`));
const said = () => log.splice(0).join(' ');
h.put(1, 60); h.put(2, 64); h.put(3, 67);
assert.equal(said(), '+60 +64 +67', 'three fingers, three notes');
assert.deepEqual(h.sounding(), [60, 64, 67]);
h.put(1, 62);
assert.equal(said(), '-60 +62', 'sliding lets one key go and takes the next');
h.put(1, 62);
assert.equal(said(), '', 'a finger moving inside its key does nothing');
h.put(1, 64);
assert.equal(said(), '-62', 'sliding onto a key another finger holds does not strike it again');
h.put(1, null);
assert.equal(said(), '', 'that key still has a finger');
h.put(2, null); h.put(3, null);
assert.equal(said(), '-64 -67');
h.lock(true);
h.put(1, 60); h.put(1, 62); h.put(1, null);
assert.equal(said(), '+60 +62', 'locked, nothing is let go');
h.put(1, 60); h.put(1, null);
assert.equal(said(), '+60', 'a ringing key struck again sounds again');
h.lock(false);
assert.equal(said().split(' ').sort().join(' '), '-60 -62', 'the lock off lets every held note go');
h.lock(true); h.put(1, 60); h.put(2, 64); h.put(1, null); said();
h.stopAll();
assert.equal(said(), '-60 -64', 'stopAll stops the locked and the fingered alike');
assert.deepEqual(h.sounding(), []);
h.put(2, null);
assert.equal(said(), '', 'a lift after stopAll says nothing');
h.lock(false);
h.put(4, 72); h.lock(true); h.lock(false);
assert.equal(said(), '+72', 'the lock off keeps what a finger is on');

// What the device remembers: anything odd reads as the start.
assert.deepEqual(readPiano(null), { oct: 4, keyW: 54, touch: 7, sound: 'grand', y: 0 });
assert.deepEqual(readPiano({ oct: 99, keyW: 55, touch: 0, sound: 'kazoo', y: -5 }), { oct: 7, keyW: 54, touch: 1, sound: 'grand', y: 0 });
assert.deepEqual(readPiano({ oct: 2, keyW: 72, touch: 3, sound: 'organ', y: 320.4 }), { oct: 2, keyW: 72, touch: 3, sound: 'organ', y: 320 });
assert.deepEqual(FAMILIES, ['Piano', 'Organ', 'Strings', 'Reed']);
assert.equal(new Set(INSTRUMENTS.map(x => x.id)).size, INSTRUMENTS.length);

// Its own sound: no sound file, nothing fetched, and the recorded slot starts empty.
assert.deepEqual(RECORDED, {});
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
for (const f of ['./piano.ts', './ReaderPiano.tsx', './readerPiano.css']) {
  assert.ok(!/fetch\(|https?:\/\/|url\(|\.(mp3|m4a|wav|ogg)\b|new Audio\(/.test(src(f)), `${f}: the piano loads nothing`);
}
const css = src('./readerPiano.css');
assert.ok(!/@keyframes|animation\s*:/.test(css), 'nothing on the piano runs by itself');
const moves = css.split('\n').filter(l => /transition\s*:(?! none)/.test(l));
assert.ok(moves.length && moves.every(l => l.includes('dir-reader-piano-card')), 'the keyboard appears at once: only its two cards move');
assert.match(css, /prefers-reduced-motion: reduce\) \{[^}]*dir-reader-piano-card[^}]*transition: none/, 'and none of it for less motion');
const screen = src('./ReaderPiano.tsx');
assert.match(screen, /document\.hidden\) \{ eng\.sleep\(\)/, 'silent in the background');
assert.match(screen, /size\.disconnect\(\); eng\.close\(\); \}/, 'closing the piano stops every note');
assert.match(screen, /const A4_KEY = 'hub\.partReader\.a4';/);
assert.match(src('./ReaderTools.tsx') + src('./practice.ts'), /const A4_KEY = 'hub\.partReader\.a4';/, 'the piano and the tuner share one A');

assert.ok(!/\sdisabled=|:disabled/.test(screen + src('./readerPiano.css')), 'a button that goes dead keeps focus, or Escape shuts the whole part');
assert.ok(screen.indexOf('{card && (') < screen.indexOf('<div ref={board}'), 'the open card comes before the keys for Tab and VoiceOver');

console.log('piano.selfcheck: all pass');
