/** Run: node --experimental-strip-types src/director/member/words.selfcheck.ts */
import assert from 'node:assert/strict';
import { wrapWords } from './words.ts';

const ten = (s: string) => wrapWords(s, 10, t => [...t].length);
assert.equal(ten('short'), 'short');
assert.equal(ten('watch the podium here'), 'watch the\npodium\nhere', 'broken at spaces, no space left at an end');
assert.equal(ten('one\ntwo'), 'one\ntwo', 'a Return stays one');
assert.equal(ten('one\n\ntwo'), 'one\n\ntwo', 'and so does an empty line');
assert.equal(ten('exactly 10'), 'exactly 10', 'a line that just fits is not broken');
assert.equal(ten('a rallentandomolto b'), 'a\nrallentand\nomolto b', 'a word longer than the line is cut');
assert.equal(wrapWords('abc', 0, t => t.length), 'a\nb\nc', 'no room at all still ends, one letter a line');
assert.equal(wrapWords('👍👍👍', 5, t => t.length), '👍👍\n👍', 'never half a letter');
for (const s of ['watch the podium here and there', 'a rallentandomolto b']) assert.equal(ten(ten(s)), ten(s), 'broken twice it is the same');
console.log('words: all checks pass');
