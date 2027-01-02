/** Run: node --experimental-strip-types src/director/member/colours.selfcheck.ts */
import assert from 'node:assert/strict';
import { MORE_COLOURS } from './colours.ts';
import { PALETTE, isColor } from './markings.ts';

const all = [...PALETTE.flatMap(h => [h.ink, h.hi]), ...MORE_COLOURS.map(c => c.ink)], names = [...PALETTE, ...MORE_COLOURS].map(c => c.name);
assert.ok(MORE_COLOURS.every(c => isColor(c.ink)), 'each is a colour a mark can be kept in');
assert.equal(new Set(all).size, all.length, 'no colour twice');
assert.equal(new Set(names).size, names.length, 'and no name twice: a screen reader says it');
assert.equal(names.length, 37);
// A shared layer's own green and purple are not a player's to pick (#reader-layers).
assert.ok(!all.some(c => ['#15803d', '#7e22ce'].includes(c)));
console.log('colours: all checks pass');
