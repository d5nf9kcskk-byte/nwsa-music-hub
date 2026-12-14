/**
 * #student-ids: a student doc id must be a random auto-ID, a feed file name
 * is never built from any other id. Live ids are checked by the generator itself.
 * Run: node src/shared/studentIds.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { isAutoStudentId, movedFeedIcs } from './studentIds.ts';

let failed = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failed++; console.error('FAIL', msg); } };

const auto = 'aB3dE5fG7hI9jK1lM3nO';
check(isAutoStudentId(auto), 'auto-ID accepted');
for (const bad of ['doe-jane-q', 'doe-jane', '1234567', '', 'aB3dE5fG7hI9jK1lM3n-', `${auto}x`]) {
  check(!isAutoStudentId(bad), `refused: ${bad}`);
}
check(readFileSync(new URL('../../scripts/migrate-student-doc-ids.mjs', import.meta.url), 'utf8').includes('AUTO_ID_RE = /^[A-Za-z0-9]{20}$/'), 'migration uses the same test');

const ics = movedFeedIcs(auto, 'https://example.org/hub/', 'example.org', new Date('2026-12-13T12:00:00Z'));
check(ics.includes(`webcal://example.org/hub/feeds/student-${auto}.ics`), 'notice links the new feed');
check(ics.includes('DTSTART;VALUE=DATE:20261213'), 'notice dated the build day');

// The feed generator asks the test before writing a student feed.
const gen = readFileSync(new URL('../../scripts/generate-feeds.mjs', import.meta.url), 'utf8');
check(/if \(!isAutoStudentId\(stu\.id\)\)/.test(gen), 'generate-feeds refuses non-auto ids');

if (failed) process.exit(1);
console.log('studentIds selfcheck OK');
