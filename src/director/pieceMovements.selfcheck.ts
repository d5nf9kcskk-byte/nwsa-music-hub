/**
 * Pins movement-selection semantics for concerts (#pieceMovements):
 *   absent key  → whole work
 *   []          → none (director cleared "All movements")
 *   [i,…]       → those indices, in THAT order (performance order —
 *                  e.g. Carmen III, then I; never re-sorted into score order)
 */
import { eventPieceMovements, eventRestrictsMovements, programTimeLine } from './utils.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

const piece = {
  id: 'p1',
  movements: [
    { title: 'I' },
    { title: 'II' },
    { title: 'III' },
  ],
};

assert(eventPieceMovements({}, piece).length === 3, 'absent = all');
assert(!eventRestrictsMovements({}, piece), 'absent is not a restriction');

assert(eventPieceMovements({ pieceMovements: { p1: [] } }, piece).length === 0, 'empty = none');
assert(eventRestrictsMovements({ pieceMovements: { p1: [] } }, piece), 'empty restricts');

assert(
  eventPieceMovements({ pieceMovements: { p1: [0, 2] } }, piece).map(m => m.title).join('|') === 'I|III',
  'subset keeps order',
);
assert(eventRestrictsMovements({ pieceMovements: { p1: [0, 2] } }, piece), 'subset restricts');
assert(!eventRestrictsMovements({ pieceMovements: { p1: [0, 1, 2] } }, piece), 'full explicit list is not a restriction');

assert(
  eventPieceMovements({ pieceMovements: { p1: [2, 0] } }, piece).map(m => m.title).join('|') === 'III|I',
  'stored order is performance order',
);
assert(
  eventPieceMovements({ pieceMovements: { p1: [2, 0, 1] } }, piece).map(m => m.title).join('|') === 'III|I|II',
  'whole work reordered keeps the new order',
);
assert(!eventRestrictsMovements({ pieceMovements: { p1: [2, 0, 1] } }, piece), 'reordered whole work is not a subset');

// The picker's running time (#program-time) counts the movements picked, and
// a piece with no time is named, never counted as zero minutes.
{
  const timed = { id: 't1', duration: 10, movements: [{ title: 'I', duration: 4 }, { title: 'II', duration: 6 }] };
  const plain = { id: 't2', duration: 7.4 };
  const none = { id: 't3' };
  assert(programTimeLine({}, [timed, plain]) === 'Running time: about 17 min', 'whole works add up, rounded once');
  assert(programTimeLine({ pieceMovements: { t1: [1] } }, [timed, plain]) === 'Running time: about 13 min', 'only the movements picked count');
  assert(programTimeLine({}, [timed, none]) === 'Running time: about 10 min, not counting 1 piece with no time', 'a piece with no time is named, not zero');
  assert(programTimeLine({}, [none, { id: 't4', duration: 0 }]) === '', 'no time at all shows nothing');
  const { readFileSync } = await import('node:fs');
  const picker = readFileSync(new URL('./repertoire/PiecePicker.tsx', import.meta.url), 'utf8');
  assert(/const timeLine = programTimeLine\(\{ pieceMovements: movementSel \}, selected\);/.test(picker) && /\{timeLine && \(/.test(picker),
    'the picker shows the running time of what is picked, with the movements picked');
}

console.log('pieceMovements.selfcheck: ok');
