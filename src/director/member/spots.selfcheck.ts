/**
 * Jumps and smart buttons on a part (#reader-jumps): what is kept of a stored list, and what a save leaves alone. Run:
 *   node --experimental-strip-types src/director/member/spots.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { MAX_LABEL, MAX_SPOTS, SPOT_BPM, onPage, readSpots, spotAt, spotSays, swapSpots, type Smart, type Spot } from './spots.ts';
import { NO_PREFS, readPrefs } from './layers.ts';
import { BPM_MAX, BPM_MIN } from './practice.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const jump: Spot = { k: 'jump', p: 8, x: 500.1, y: 300, to: { p: 12, x: 40, y: 310.5 } };
const metro: Spot = { k: 'metro', p: 1, x: 10, y: 20, bpm: 96, n: 'Allegro' }, tempo: Spot = { k: 'tempo', p: 2, x: 0, y: 0, bpm: 180, n: '' };

check(same(readSpots([jump, metro, tempo]), [jump, metro, tempo]), 'a good list is read back as it was written');
check(same(readPrefs({ prefs: { btn: [jump] } }).btn, [jump]) && readPrefs(null).btn.length === 0 && NO_PREFS.btn.length === 0, 'the list is read with the part\'s settings');
for (const v of [null, 'all', {}, { 0: jump }]) check(readSpots(v).length === 0, 'what is not a list is an empty one');
const bad: unknown[] = [null, 7, 'jump', [], { ...jump, k: 'midi' }, { ...jump, p: 0 }, { ...jump, p: 2.5 }, { ...jump, x: -1 }, { ...jump, y: NaN }, { ...jump, x: '5' }, { ...jump, to: null }, { ...jump, to: undefined },
  { ...jump, to: { p: 1000, x: 1, y: 1 } }, { ...metro, bpm: 4 }, { ...metro, bpm: 361 }, { ...metro, bpm: 90.5 }, { ...metro, bpm: '90' }];
check(same(readSpots([...bad, jump]), [jump]), 'what it does not know is left out, and the rest is kept');
check(same(readSpots([{ ...jump, later: 1 }]), [jump]), 'a field it does not know is not carried');
check(readSpots(Array.from({ length: 60 }, () => jump)).length === MAX_SPOTS, 'a part holds so many and no more');
const long = readSpots([{ ...metro, n: `  a \n b${'x'.repeat(40)}` }, { ...tempo, n: 5 }]) as Smart[];
check(long[0].n.length === MAX_LABEL && long[0].n.startsWith('a b') && long[1].n === '', 'a label is one short line of words');
check(spotSays(metro as Smart) === 'Allegro' && spotSays(tempo as Smart) === '180', 'a button with no label says its tempo');

const other: Spot = { ...jump, p: 3 };
check(same(swapSpots([metro, jump], 'jump', [other]), [metro, other]), 'saving the jumps leaves the smart buttons');
check(same(swapSpots([metro, jump], 'smart', [tempo]), [jump, tempo]) && same(swapSpots([metro, jump], 'jump', []), [metro]), 'saving the smart buttons leaves the jumps, and none is none');
check(same(onPage(4, -5, 900, { width: 612, height: 792 }), { p: 4, x: 0, y: 792 }), 'a spot dragged off the page stays at its edge');

// Where a spot lies on screen: a whole page, the right one of two, a page cut by a trim, the top half of the next page.
const size = { width: 600, height: 800 }, ref = { path: 'a', page: 1 }, at = (g: Partial<Parameters<typeof spotAt>[0]>, x: number, y: number) => { const s = spotAt({ ref, size, y0: 0, y1: 1, ...g }, x, y); return s && [s.left, s.top].join(' '); };
check(at({}, 300, 200) === '50% 25%' && at({ x0: 0.5, x1: 1 }, 300, 200) === '75% 25%', 'a spot lies where its page lies');
check(at({ ox: 60, oy: 80 }, 360, 480) === '50% 50%' && at({ ox: 60, oy: 80 }, 30, 480) === null, 'a trimmed page: the spot stays on its music, and is away with what is cut off');
check(at({ y1: 0.5 }, 300, 600) === null && at({ y0: 0.5 }, 300, 600) === '50% 75%', 'half a page shows only its own spots');

check(SPOT_BPM[0] === BPM_MIN && SPOT_BPM[1] === BPM_MAX, 'a button takes the tempos the metronome does');
const css = readFileSync(new URL('./placeMode.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
check(/\.place-page \{[^}]*touch-action: none/.test(css) && /\.place-spot \{[^}]*touch-action: none/.test(css), 'the page and the spots take the finger, or an iPad scrolls instead of dragging');
const on = readFileSync(new URL('./musicSpots.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
check(/@media print \{ \.spot-page \{ display: none/.test(on) && /reduced-motion: reduce\) \{ \.spot-landed/.test(on), 'no spot is printed, and the fade keeps to reduced motion');
check(/prefers-reduced-motion: reduce\) \{[^}]*animation: none !important; transition: none !important/.test(css), 'nothing moves by itself for reduced motion');

if (failures) { console.error(`spots.selfcheck: ${failures} failed`); process.exit(1); }
console.log('spots.selfcheck: ok');
