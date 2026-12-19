/**
 * The standalone reader's own access rules, read as text
 * (firestore.reader.rules, storage.reader.rules; docs/fair-copy/reader-standalone.md).
 * The emulator proof, scripts/reader-rules.emulator-check.mjs, asks the
 * rules themselves; this pins the shape a later edit could quietly lose:
 * every permission is the owner's own and needs a proven address, nothing
 * else is matched, and the sizes are the reader's own numbers. Run:
 *   node --experimental-strip-types src/reader/readerRules.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { READER_FILE_BYTES } from '../shared/readerLimits.ts';
import { MAX_FILE_BYTES } from '../shared/library.ts';
import { AUDIO_TYPES } from '../shared/libraryAudio.ts';
import { MAX_PICTURE_BYTES } from '../director/member/markings.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const code = (text: string) => text.split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');

const fs = code(read('../../firestore.reader.rules'));
const st = code(read('../../storage.reader.rules'));

// ── 1. Who: the owner, with a proven address, and nobody else ──
for (const [name, text] of [['firestore.reader.rules', fs], ['storage.reader.rules', st]] as const) {
  check(/function me\(owner\) \{\s*return request\.auth != null\s*&& request\.auth\.uid == owner\s*&& request\.auth\.token\.email_verified == true\s*&& !(firestore\.)?exists\(\/databases\/(\$\(database\)|\(default\))\/documents\/deleted\/\$\(owner\)\);\s*\}/.test(text),
    `${name}: me(owner) is the signed-in account named by the path, with a proven address, not deleted`);
  const allows = [...text.matchAll(/allow ([a-z, ]+): if ([^;]+);/g)];
  check(allows.length > 0, `${name}: has its permissions`);
  for (const [, ops, cond] of allows) {
    check(cond.trim() === 'false' || /^me\(owner\)(\s*&&|$)/.test(cond.trim()), `${name}: "allow ${ops}" is refused, or is me(owner) and more conditions on top`);
  }
  check(!/=\*\*\}/.test(text), `${name}: no rule reaches a whole tree ({x=**}), so nothing is open by accident`);
  check(!/hasRole|isStaff|isMember|directors|honouredSignIn/.test(text), `${name}: no orchestra's roles or entries: one person's account is the reader's own`);
}

// ── 2. What: only the reader's own paths ──
const matches = (text: string) => [...text.matchAll(/match (\/[^ {][^ ]*|\/\{[^}]+\}[^ ]*) \{/g)].map(m => m[1]);
check(JSON.stringify(matches(fs)) === JSON.stringify([
  '/databases/{database}/documents', '/markings/{owner}/parts/{part}/pages/{page}', '/markings/{owner}/parts/{part}',
  '/library/{owner}', '/files/{file}', '/setlists/{id}', '/offers/{id}',
]), `firestore.reader.rules matches the marks, the settings and the library, nothing else (got ${matches(fs).join(' ')})`);
check(JSON.stringify(matches(st)) === JSON.stringify(['/b/{bucket}/o', '/members/library/{owner}/{file}', '/members/library-audio/{owner}/{file}', '/members/markImages/{owner}/{file}']),
  `storage.reader.rules matches a person's PDFs and recordings, nothing else (got ${matches(st).join(' ')})`);
check(/match \/offers\/\{id\} \{\s*allow read: if me\(owner\);\s*allow write: if false;/.test(fs), 'offers are read-only: the reader sends nothing, the list is always empty');
check(/match \/files\/\{file\} \{[\s\S]*?allow create, delete: if false;/.test(fs), 'no client makes or deletes a file record: the server counts the quota first');
check(/match \/library\/\{owner\} \{\s*allow read: if me\(owner\);\s*allow write: if false;/.test(fs), 'nobody writes their own summary or quota');

// ── 3. The sizes are the reader's own numbers ──
const pdfMax = /match \/members\/library\/\{owner\}\/\{file\} \{[\s\S]*?request\.resource\.size <= (\d+) \* (\d+) \* (\d+)/.exec(st);
check(pdfMax && Number(pdfMax[1]) * Number(pdfMax[2]) * Number(pdfMax[3]) === READER_FILE_BYTES, 'a PDF is at most READER_FILE_BYTES (src/shared/readerLimits.ts)');
const audioMax = /match \/members\/library-audio\/\{owner\}\/\{file\} \{[\s\S]*?request\.resource\.size <= (\d+) \* (\d+) \* (\d+)/.exec(st);
check(audioMax && Number(audioMax[1]) * Number(audioMax[2]) * Number(audioMax[3]) === MAX_FILE_BYTES, 'a recording is at most 25 MB, as in an orchestra\'s library');
for (const path of ['library', 'library-audio']) {
  const block = new RegExp(`match /members/${path}/\\{owner\\}/\\{file\\} \\{[\\s\\S]*?\\n    \\}`).exec(st)?.[0] ?? '';
  check(/allow create: if me\(owner\)\s*&& resource == null/.test(block), `${path}: an upload is its owner's, and never over an object already there`);
  check(/allow update, delete: if false;/.test(block) && /allow list: if false;/.test(block), `${path}: nobody lists, changes or deletes an object`);
  check(new RegExp(`ticketOk\\(firestore\\.get\\(/databases/\\(default\\)/documents/library/\\$\\(owner\\)/files/\\$\\(file\\)\\)\\.data${path === 'library' ? '' : '\\.audio'}\\);`).test(block),
    `${path}: an upload needs the server's ticket (${path === 'library' ? 'the file\'s' : 'its recording\'s'})`);
  check(/&& file\.matches\('\^\[A-Za-z0-9\]\{20\}\$'\)/.test(block) && /&& plainObject\(file\)/.test(block), `${path}: a server-made name, and no file name or encoding of the uploader's choosing`);
}
check(/request\.resource\.contentType in (\[[^\]]*\])/.exec(st)?.[1].replace(/'/g, '"') === JSON.stringify(AUDIO_TYPES).replace(/,/g, ', '),
  'the recording types are libraryAudio.ts AUDIO_TYPES, exactly');
{
  const pic = /match \/members\/markImages\/\{owner\}\/\{file\} \{[\s\S]*?\n {4}\}/.exec(st)?.[0] ?? '';
  const size = /request\.resource\.size <= (\d+) \* (\d+) \* (\d+)/.exec(pic);
  check(size && Number(size[1]) * Number(size[2]) * Number(size[3]) === MAX_PICTURE_BYTES, 'a picture is at most MAX_PICTURE_BYTES (markings.ts)');
  check(/allow create: if me\(owner\)\s*&& resource == null\s*&& file\.matches\('\^\[A-Za-z0-9\]\{20\}\$'\)/.test(pic) && /&& request\.resource\.contentType == 'image\/jpeg'/.test(pic) && /&& plainObject\(file\);/.test(pic),
    'a picture is its owner\'s, made once, a JPEG, with no name or encoding of the uploader\'s choosing');
  check(/allow list: if false;/.test(pic) && /allow update, delete: if false;/.test(pic), 'nobody lists, changes or deletes a picture');
}
check(/Never deploy these rules\s*\n\/\/ to a project without them\./.test(read('../../firestore.reader.rules')), 'the Firestore rules say they lean on the sign-in guard');
check(/function ticketOk\(t\) \{\s*return t\.state == 'pending'\s*&& t\.uid == request\.auth\.uid\s*&& request\.time\.toMillis\(\) < t\.exp\s*&& request\.resource\.size <= t\.size;/.test(st),
  'a ticket is pending, names this account, is not expired, and is for no fewer bytes than arrive');

// ── 4. The proof is wired, and runs on these files ──
const emu = JSON.parse(read('../../firebase.emulators.reader.json'));
check(emu.firestore?.rules === 'firestore.reader.rules' && emu.storage?.rules === 'storage.reader.rules', 'the emulator config loads the reader\'s rules');
const deploy = JSON.parse(read('../../firebase.reader.json'));
check(deploy.firestore?.rules === 'firestore.reader.rules' && deploy.storage?.rules === 'storage.reader.rules'
  && [deploy.firestore?.predeploy, deploy.storage?.predeploy].every(p => Array.isArray(p) && p.some((s: string) => s.includes('"$GCLOUD_PROJECT" = "$READER_PROJECT"'))),
  'the reader\'s deploy config sends these rules, and only to the project named as the reader\'s');
const checks = read('../../.github/workflows/rules-checks.yml');
check(/--config firebase\.emulators\.reader\.json --only auth,firestore,storage[\s\S]{0,80}"node scripts\/reader-rules\.emulator-check\.mjs"/.test(checks), 'rules-checks.yml runs the reader\'s emulator proof');
check(checks.includes("'firestore.reader.rules'") && checks.includes("'storage.reader.rules'"), 'a change to either rules file runs the rules checks');

if (failures) { console.error(`\nreaderRules self-check: ${failures} failed`); process.exit(1); }
console.log('readerRules self-check OK');
