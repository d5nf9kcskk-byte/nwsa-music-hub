/**
 * Page turns that follow a recording (#reader-follow): what is kept, when a page turns, and what remembering changes. Run:
 *   node --experimental-strip-types src/director/member/follow.selfcheck.ts
 */
import { MAX_FOLLOWED, MAX_LINES, dropLine, lineAt, linesOf, moveLine, pageFor, readFollowed, runLines, startRun, turned, withLines, type Line } from './follow.ts';
import { NO_PREFS, readPrefs } from './layers.ts';

let failures = 0;
const same = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { failures++; console.error(`  ✗ ${m}: ${JSON.stringify(a)}`); } };
const L = (...v: number[]): Line[] => Array.from({ length: v.length / 2 }, (_, i) => ({ s: v[2 * i], p: v[2 * i + 1] }));
const song = L(0, 1, 30, 2, 60, 3);

// What is kept.
same(readFollowed([{ r: 'r:a', l: song }]), [{ r: 'r:a', l: song }], 'a good list is read back as it was written');
same([readPrefs({ prefs: { fol: [{ r: 'r:a', l: song }] } }).fol, readPrefs(null).fol, NO_PREFS.fol], [[{ r: 'r:a', l: song }], [], []], 'it is read with the part\'s settings');
for (const v of [null, 'all', {}, { 0: { r: 'r:a', l: song } }, [null, 7, {}, { r: 'x' }, { r: '', l: song }, { r: 5, l: song }, { r: 'x', l: [] }, { r: 'x', l: [null, { s: -1, p: 1 }, { s: NaN, p: 1 }, { s: '4', p: 1 }, { s: 4, p: 0 }, { s: 4, p: 1.5 }, { s: 4, p: 1000 }] }]]) same(readFollowed(v), [], 'what it does not know is left out');
same(readFollowed([{ r: 'x', l: L(60, 3, 0, 1, 30, 2) }])[0].l, song, 'lines are put in order');
same(readFollowed([{ r: 'x', l: Array.from({ length: 900 }, (_, i) => ({ s: i, p: 1 + (i % 2) })) }])[0].l.length, MAX_LINES, 'a recording holds so many lines and no more');
const many = Array.from({ length: 40 }, (_, i) => `r:${i}`).reduce((l, r) => withLines(l, r, song), readFollowed([]));
same([many.length, many[0].r, many.at(-1)!.r], [MAX_FOLLOWED, 'r:10', 'r:39'], 'the recording saved longest ago goes first');
same([linesOf(withLines(many, 'r:20', L(1, 9)), 'r:20'), linesOf(many, 'r:20'), linesOf(many, 'none')], [L(1, 9), song, []], 'one recording is replaced, and the list it came from is not touched');
same(withLines([{ r: 'a', l: song }, { r: 'b', l: song }], 'a', []), [{ r: 'b', l: song }], 'a recording with no lines is off the list');

// When a page turns.
same([-1, 0, 29.9, 29.96, 30, 59, 400].map(s => lineAt(song, s)), [-1, 0, 0, 1, 1, 1, 2], 'the line in force');
same(lineAt(L(10, 1), 5), -1, 'before the first line there is none');
same([pageFor(song, 29.8, 30.05), pageFor(song, 30.05, 30.3), pageFor(song, 0, 29)], [2, null, null], 'a page turns as its line is crossed, and only then: a turn by hand stands');
same([pageFor(song, -Infinity, 0), pageFor(song, -Infinity, 45), pageFor(L(10, 1), -Infinity, 0)], [1, 2, null], 'as it begins, the page of that place');
same([pageFor(song, 10, 200), pageFor(song, 70, 40), pageFor(song, 239, 0), pageFor([], 0, 99)], [3, 2, 1, null], 'a jump over lines, one back, and a repeat');

// Remembering.
let run = startRun([], 0, 1);
run = turned(run, 30, 2); run = turned(run, 60, 3);
same(runLines(run), song, 'the first time: the page they began on, and each turn');
same(runLines(startRun(song, 40, 2), 50), song, 'nothing turned where nothing was: nothing is changed');
run = turned(startRun(song, 25, 1), 33, 2);
same(runLines(run), L(0, 1, 33, 2, 60, 3), 'a stretch again: its old line goes, those after it stay');
same(runLines(run, 61), L(0, 1, 33, 2), 'and go as the sound passes them');
same(runLines(turned(startRun(song, 50, 2), 55, 3)), L(0, 1, 30, 2, 55, 3), 'a later line that brings the page already there is dropped');
same(runLines(startRun(song, 30, 2), 50), song, 'begun just at a line, that line stays');
same(runLines(startRun(song, 29.97, 2), 50), song, 'also where the sound says it is a hair before it');
same(runLines(startRun(song, 30, 5), 50), L(0, 1, 30, 5, 60, 3), 'or says the page they are on');
same(runLines(startRun(song, 40, 7), 41), L(0, 1, 30, 2, 40, 7, 60, 3), 'begun on another page than the lines say: that page comes there');
run = turned(turned(startRun([], 0, 1), 20, 3), 20.6, 2);
same(runLines(run), L(0, 1, 20, 2), 'a page too far and back is one turn, when it was first made');
same(runLines(turned(turned(startRun([], 0, 1), 20, 2), 20.4, 1)), L(0, 1), 'turned and turned back at once: no turn');
same(runLines(turned(turned(startRun([], 0, 1), 20, 2), 21.5, 1)), L(0, 1, 20, 2, 21.5, 1), 'a real turn back is kept');
same(runLines(turned(startRun([], 5, 4), 9, 4)), L(5, 4), 'the page they are on is no turn');
same(song, L(0, 1, 30, 2, 60, 3), 'none of it touches the lines it began from');

// By hand.
same(moveLine(song, 1, 41.234), L(0, 1, 41.23, 2, 60, 3), 'a line is moved');
same([moveLine(song, 1, 99)[1], moveLine(song, 1, -5)[1], moveLine(song, 2, 999, 240)[2], moveLine(song, 0, -3)[0]], L(59.9, 2, 0.1, 2, 240, 3, 0, 1), 'never past its neighbours or the ends');
same([dropLine(song, 1), dropLine(song, 0), dropLine(L(0, 1, 5, 2, 9, 1), 1)], [L(0, 1, 60, 3), L(30, 2, 60, 3), L(0, 1)], 'a line is deleted, and one it leaves with nothing to do');

if (failures) { console.error(`follow.selfcheck: ${failures} failed`); process.exit(1); }
console.log('follow.selfcheck: ok');
