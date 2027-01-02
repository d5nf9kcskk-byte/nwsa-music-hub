/**
 * Page turns that follow a recording (#reader-follow): what is kept, when a page turns, and what remembering changes. Run:
 *   node --experimental-strip-types src/director/member/follow.selfcheck.ts
 */
import { MAX_FOLLOWED, MAX_LINES, dropLine, lineAt, linesOf, moveLine, otherOf, pageFor, readFollowed, runLines, startRun, turned, undone, withLines, type Line, type Run } from './follow.ts';
import { copyAt, layOrder, nthCopy, readOrder } from './pageOrder.ts';
import { NO_PREFS, readPrefs } from './layers.ts';

let failures = 0;
const same = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { failures++; console.error(`  ✗ ${m}: ${JSON.stringify(a)}`); } };
const L = (...v: number[]): Line[] => Array.from({ length: v.length / 2 }, (_, i) => ({ s: v[2 * i], p: v[2 * i + 1] }));
const song = L(0, 1, 30, 2, 60, 3);

// What is kept.
same(readFollowed([{ r: 'r:a', of: 'A', l: song }]), [{ r: 'r:a', of: 'A', l: song }], 'a good list is read back as it was written');
same([readPrefs({ prefs: { fol: [{ r: 'r:a', of: 'A', l: song }] } }).fol, readPrefs(null).fol, NO_PREFS.fol], [[{ r: 'r:a', of: 'A', l: song }], [], []], 'it is read with the part\'s settings');
for (const v of [null, 'all', {}, { 0: { r: 'r:a', of: 'A', l: song } }, [null, 7, {}, { r: 'x' }, { r: '', of: 'A', l: song }, { r: 5, of: 'A', l: song }, { r: 'x', of: 'A', l: [] }, { r: 'x', of: 'A', l: [null, { s: -1, p: 1 }, { s: NaN, p: 1 }, { s: '4', p: 1 }, { s: 4, p: 0 }, { s: 4, p: 1.5 }, { s: 4, p: 1000 }] }]]) same(readFollowed(v), [], 'what it does not know is left out');
same(readFollowed([{ r: 'x', of: 'A', l: L(60, 3, 0, 1, 30, 2) }])[0].l, song, 'lines are put in order');
same(readFollowed([{ r: 'x', of: 'A', l: Array.from({ length: 900 }, (_, i) => ({ s: i, p: 1 + (i % 2) })) }])[0].l.length, MAX_LINES, 'a recording holds so many lines and no more');
const many = Array.from({ length: 40 }, (_, i) => `r:${i}`).reduce((l, r) => withLines(l, r, 'A', song), readFollowed([]));
same([many.length, many[0].r, many.at(-1)!.r], [MAX_FOLLOWED, 'r:10', 'r:39'], 'the recording saved longest ago goes first');
same([linesOf(withLines(many, 'r:20', 'A', L(1, 9)), 'r:20', 'A'), linesOf(many, 'r:20', 'A'), linesOf(many, 'none', 'A')], [L(1, 9), song, []], 'one recording is replaced, and the list it came from is not touched');
same(withLines([{ r: 'a', of: 'A', l: song }, { r: 'b', of: 'A', l: song }], 'a', 'A', []), [{ r: 'b', of: 'A', l: song }], 'a recording with no lines is off the list');

const page = (...a: Parameters<typeof pageFor>) => pageFor(...a)?.p ?? null;
// Another copy of the part (the office posted a new one): a page number there may be other music.
const fixed = [{ r: 'r:a', of: 'A', l: song }];
same([linesOf(fixed, 'r:a', 'B'), linesOf(fixed, 'r:a', ''), otherOf(fixed, 'r:a', 'B'), otherOf(fixed, 'r:a', 'A')], [[], [], fixed[0], undefined], 'turns made on another copy turn nothing, and are kept');
const both = withLines(fixed, 'r:a', 'B', L(0, 2));
same([both, readFollowed(both), linesOf(both, 'r:a', 'A'), linesOf(both, 'r:a', 'B')], [[fixed[0], { r: 'r:a', of: 'B', l: L(0, 2) }], both, song, L(0, 2)], 'remembered on the new copy, the old one keeps all it had');
same(withLines([...both, { r: 'b', of: 'A', l: song }], 'r:a', 'B', []), [{ r: 'b', of: 'A', l: song }], 'deleted, they are gone with every copy, or the old ones would be offered for ever');
const full = withLines(many, 'r:39', 'B', song);
same([full.length, full[0].r, full.filter(f => f.r === 'r:39').map(f => f.of)], [MAX_FOLLOWED, 'r:10', ['B']], 'a full list lets the old copy of a recording go before the only turns of another');
const there = { r: 'b', of: 'A', l: L(0, 7) };
same([undone([there], [...both, { ...there, l: song }], 'r:a', 'B'), undone(full, many, 'r:39', 'B').map(f => f.r + f.of).sort()], [[fixed[0], there, both[1]], many.map(f => f.r + f.of).sort()], 'Undo puts back that recording, also on the copy that went with it, and leaves what another device saved for another');
same(undone([...withLines(fixed, 'r:a', 'A', L(0, 1, 31, 2)), both[1]], fixed, 'r:a', 'A'), [both[1], fixed[0]], 'or for the same one on another copy');
same(undone(withLines(many, 'r:new', 'A', song), many, 'r:new', 'A').map(f => f.r).sort(), many.map(f => f.r).sort(), 'and what had to make room is back');
const copies = Array.from({ length: 80 }, (_, i) => `${i}`).reduce((l, of) => withLines(l, 'r:a', of, song), readFollowed([]));
same([copies.length, copies[0].of, readFollowed([...copies, ...many]).length], [MAX_FOLLOWED, '50', MAX_FOLLOWED], 'however many copies come, the list does not grow past its measure');
same(readFollowed([{ r: 'x', l: song }, { r: 'y', of: '', l: song }, { r: 'z', of: 'q'.repeat(65), l: song }]), [], 'turns that do not say their copy are none');

// When a page turns.
same([-1, 0, 29.9, 29.96, 30, 59, 400].map(s => lineAt(song, s)), [-1, 0, 0, 1, 1, 1, 2], 'the line in force');
same(lineAt(L(10, 1), 5), -1, 'before the first line there is none');
same([page(song, 29.8, 30.05), page(song, 30.05, 30.3), page(song, 0, 29)], [2, null, null], 'a page turns as its line is crossed, and only then: a turn by hand stands');
same([page(song, -Infinity, 0), page(song, -Infinity, 45), page(L(10, 1), -Infinity, 0)], [1, 2, null], 'as it begins, the page of that place');
same([page(song, 10, 200), page(song, 70, 40), page(song, 239, 0), page([], 0, 99)], [3, 2, 1, null], 'a jump over lines, one back, and a repeat');

// Remembering.
const begin = (base: readonly Line[], s: number, p: number, c?: number) => startRun(base, s, { p, c }), turn = (r: Run, s: number, p: number, c?: number) => turned(r, s, { p, c });
let run = begin([], 0, 1);
run = turn(run, 30, 2); run = turn(run, 60, 3);
same(runLines(run), song, 'the first time: the page they began on, and each turn');
same(runLines(begin(song, 40, 2), 50), song, 'nothing turned where nothing was: nothing is changed');
run = turn(begin(song, 25, 1), 33, 2);
same(runLines(run), L(0, 1, 33, 2, 60, 3), 'a stretch again: its old line goes, those after it stay');
same(runLines(run, 61), L(0, 1, 33, 2), 'and go as the sound passes them');
same(runLines(turn(begin(song, 50, 2), 55, 3)), L(0, 1, 30, 2, 55, 3), 'a later line that brings the page already there is dropped');
same(runLines(begin(song, 30, 2), 50), song, 'begun just at a line, that line stays');
same(runLines(begin(song, 29.97, 2), 50), song, 'also where the sound says it is a hair before it');
same(runLines(begin(song, 30, 5), 50), L(0, 1, 30, 5, 60, 3), 'or says the page they are on');
same(runLines(begin(song, 40, 7), 41), L(0, 1, 30, 2, 40, 7, 60, 3), 'begun on another page than the lines say: that page comes there');
run = turn(turn(begin([], 0, 1), 20, 3), 20.6, 2);
same(runLines(run), L(0, 1, 20, 2), 'a page too far and back is one turn, when it was first made');
same(runLines(turn(turn(begin([], 0, 1), 20, 2), 20.4, 1)), L(0, 1), 'turned and turned back at once: no turn');
same(runLines(turn(turn(begin([], 0, 1), 20, 2), 21.5, 1)), L(0, 1, 20, 2, 21.5, 1), 'a real turn back is kept');
same(runLines(turn(begin([], 4, 1), 30, 2)), L(0, 1, 30, 2), 'Remember pressed a moment after Play: the first page is there from the top');
same(runLines(begin(L(2, 1, 30, 2), 4, 3)), L(2, 1, 4, 3, 30, 2), 'but not where a line before it says another');
same([runLines(startRun([], 10, { p: 1 }, 2.9)), runLines(startRun([], 13, { p: 1 }, 2.9))], [L(2.9, 1), L(13, 1)], 'the top is where the music begins, after a count');
same([runLines(turn(begin([], 4, 2), 4.5, 1)), runLines(turn(begin([], 4, 2), 5.5, 1))], [L(0, 1), L(0, 2, 5.5, 1)], 'a wrong page put right at once is no turn, counted from the press');
same(runLines(turn(turn(begin([], 9, 1), 9.5, 2), 30, 3)), L(0, 1, 9.5, 2, 30, 3), 'but a turn on a moment after Remember is a turn, and the first page stays');
const late = turn(begin(L(0, 1, 32, 5, 60, 3), 25, 1), 33, 2);
same([runLines(late, 30), runLines(turn(late, 30, 4))], [L(0, 1, 33, 2, 60, 3), L(0, 1, 33, 4, 60, 3)], 'a place told a little late brings back no line that was passed');
same(readFollowed([{ r: 'x'.repeat(301), of: 'A', l: song }, { r: 'x', of: 'A', l: L(1e9, 1) }]), [], 'nor is a key or a second out of all measure read');
same(runLines(turn(begin([], 15, 4), 19, 4)), L(15, 4), 'the page they are on is no turn');
same(song, L(0, 1, 30, 2, 60, 3), 'none of it touches the lines it began from');

// A page shown more than once in the player's own order (#reader-rearrange).
const twice: Line[] = [{ s: 0, p: 1 }, { s: 10, p: 2 }, { s: 20, p: 1, c: 2 }];
same(runLines(turn(turn(begin([], 0, 1, 1), 10, 2), 20, 1, 2)), twice, 'which copy was turned to is kept, and the first has none');
same(runLines(turn(begin([], 0, 1), 10, 1, 2)), [{ s: 0, p: 1 }, { s: 10, p: 1, c: 2 }], 'from one copy to the next of the same page is a turn');
same([pageFor(twice, 19, 21), readFollowed([{ r: 'x', of: 'A', l: twice }])[0].l, moveLine(twice, 2, 30)[2], dropLine(twice, 1)], [twice[2], twice, { s: 30, p: 1, c: 2 }, [twice[0], twice[2]]], 'and is there when it turns, when it is read back, moved, and when the line between goes');
same(readFollowed([{ r: 'x', of: 'A', l: [{ s: 0, p: 1, c: 1 }, { s: 1, p: 2, c: 'b' }, { s: 2, p: 3, c: 0 }] }])[0].l, L(0, 1, 1, 2, 2, 3), 'a copy it does not know is the first');
const laid = layOrder([{ path: 'a', start: 1, count: 3, sha256: 'x' }] as never, 3, () => readOrder([{ n: 3, of: 'x' }, { p: 2 }, { p: 1 }, { p: 0 }, { p: 2 }]));
same([[2, 1], [2, 2], [2, 3], [1, 1], [3, 1]].map(([raw, c]) => copyAt(laid, raw, c)), [1, 4, 4, 2, 0], 'a copy is found where it is now, the last where there are fewer, and a page taken out nowhere');
same([[1, 2, 4].map(n => nthCopy(laid, n)), nthCopy(null, 3), copyAt(null, 3, 2)], [[1, 1, 2], 1, 3], 'which copy a page is, and with no order every page is itself');

// By hand.
same(moveLine(song, 1, 41.234), L(0, 1, 41.23, 2, 60, 3), 'a line is moved');
same([moveLine(song, 1, 99)[1], moveLine(song, 1, -5)[1], moveLine(song, 2, 999, 240)[2], moveLine(song, 0, -3)[0]], L(59.9, 2, 0.1, 2, 240, 3, 0, 1), 'never past its neighbours or the ends');
same([dropLine(song, 1), dropLine(song, 0), dropLine(L(0, 1, 5, 2, 9, 1), 1)], [L(0, 1, 60, 3), L(30, 2, 60, 3), L(0, 1)], 'a line is deleted, and one it leaves with nothing to do');

if (failures) { console.error(`follow.selfcheck: ${failures} failed`); process.exit(1); }
console.log('follow.selfcheck: ok');
