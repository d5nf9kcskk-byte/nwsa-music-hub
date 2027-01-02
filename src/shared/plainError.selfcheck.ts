/** What a person reads when a save fails: the Hub's own words, or the caller's, never a service's (#no-cut-words). */
import assert from 'node:assert/strict';
import { plainError, REFUSED } from './plainError';

const say = (e: unknown) => plainError(e, 'Could not save. Try again.');
const coded = (code: string, name = 'FirebaseError') => Object.assign(new Error('Missing or insufficient permissions.'), { code, name });

assert.equal(say(new Error('Pick a date first.')), 'Pick a date first.', 'the Hub\'s own sentence is used');
assert.equal(say(coded('permission-denied')), REFUSED, 'a refusal by the rules has its own sentence');
assert.equal(say(coded('storage/unauthorized')), REFUSED, 'and one by Storage');
for (const e of [coded('unavailable'), coded('unavailable', 'Error'), new TypeError('Failed to fetch'), new Error(''), new Error('FIRESTORE (12.0.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: b815)'), 'text', null, undefined]) {
  assert.equal(say(e), 'Could not save. Try again.', `a service's or a browser's words are never shown: ${String(e)}`);
}
console.log('plainError.selfcheck: ok');
