// node --experimental-strip-types src/shared/pageBundle.selfcheck.ts
import assert from 'node:assert/strict';
import { packPages, unpackPages, pageBundlePath, pageSizeFor, isPageSize, isSha256, PAGE_SIZES } from './pageBundle.ts';

const a = { w: 10, h: 20, bytes: new Uint8Array([1, 2, 3]) };
const b = { w: 30, h: 40, bytes: new Uint8Array([9, 8]) };
const round = unpackPages(packPages([a, b]));
assert.ok(round && round.length === 2, 'two pages come back');
assert.deepEqual([...round![0].bytes], [1, 2, 3]);
assert.deepEqual([...round![1].bytes], [9, 8]);
assert.deepEqual([round![1].w, round![1].h], [30, 40]);

// A bundle cut short, a wrong magic, or rubbish: null, never a throw.
const whole = packPages([a, b]);
assert.equal(unpackPages(whole.subarray(0, whole.length - 1)), null, 'cut short');
assert.equal(unpackPages(new Uint8Array([1, 2, 3, 4, 0, 0, 0, 0])), null, 'wrong magic');
assert.equal(unpackPages(new Uint8Array(0)), null, 'empty');
assert.equal(unpackPages(packPages([])), null, 'no pages');

assert.equal(pageBundlePath('a'.repeat(64), 'thumb'), `members/part-pages/${'a'.repeat(64)}/thumb.bin`);
assert.ok(isSha256('0'.repeat(64)) && !isSha256('../x') && !isSha256('A'.repeat(64)));
assert.ok(isPageSize('full') && !isPageSize('toString') && !isPageSize('huge'));
assert.equal(pageSizeFor(2048 * 2), 'full', 'an iPad reads the full size');
assert.equal(pageSizeFor(812 * 3 / 2), 'phone', 'a phone in a small window reads the phone size');
assert.deepEqual(PAGE_SIZES, { full: 2732, phone: 1366, thumb: 400 });

console.log('pageBundle self-check: ok');
