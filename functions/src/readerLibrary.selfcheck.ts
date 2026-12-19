/**
 * The standalone reader's server (docs/fair-copy/reader-standalone.md):
 * who may sign in, who a caller is, the room a library has, and that its
 * deploy builds the reader's own few functions into the reader's own
 * project and nothing of an orchestra's. Pure: reads files, imports only
 * pure modules. The steps themselves run on the emulators in
 * scripts/reader-library.emulator-check.mjs.
 *
 *   node --experimental-strip-types functions/src/readerLibrary.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { NO_PASSWORDS, READER_SIGN_INS, signInAllowed, signInMethod } from './readerAuth.ts';
import { RECENT_SIGN_IN_MS, SIGN_IN_AGAIN, deleteAccount, personFolders, recentSignIn } from './readerDelete.ts';
import { READER_FILE_BYTES, READER_OWNER_QUOTA_BYTES, READER_PENDING_MS, READER_QUOTA_BYTES } from '../../src/shared/readerLimits.ts';

let failed = 0;
const check = (ok: boolean, label: string) => { if (!ok) { failed++; console.log(`  ✗ ${label}`); } };
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ── 1. Who may sign in: Google and an email link, nothing else ──
const event = (m: string) => `providers/cloud.auth/eventTypes/user.beforeCreate:${m}`;
check(signInAllowed(event('google.com')) && signInAllowed(event('emailLink')), 'Google and an email link make and open accounts');
for (const m of ['password', 'phone', 'anonymous', 'apple.com', 'emaillink', 'google.com.evil', ' google.com', ''])
  check(!signInAllowed(event(m)), `"${m}" is refused`);
check(!signInAllowed('providers/cloud.auth/eventTypes/user.beforeCreate') && !signInAllowed(undefined) && !signInAllowed(42),
  'an event that names no method is refused');
check(signInMethod('providers/cloud.auth/eventTypes/user.beforeSignIn:google.com') === 'google.com', 'the method is the end of the event\'s type');
check(READER_SIGN_INS.length === 2, 'exactly two ways in');
check(!/\bHub\b/.test(NO_PASSWORDS), 'the refusal names no Hub');

const index = read('functions/src/readerIndex.ts');
for (const fn of ['readerBeforeCreate', 'readerBeforeSignIn']) {
  const at = index.indexOf(`export const ${fn}`);
  const body = index.slice(at, index.indexOf('\n});', at));
  check(at > 0 && /if \(!signInAllowed\(context\.eventType\)\) throw new auth\.HttpsError\('permission-denied', NO_PASSWORDS\);/.test(body),
    `${fn} refuses every sign-in but the reader's own`);
}
check(/\.beforeCreate\(/.test(index) && /\.beforeSignIn\(/.test(index), 'both blocking functions are deployed: before an account is made, and before one is opened');

// ── 2. Who a caller is ──
const lib = read('functions/src/readerLibrary.ts');
check(/auth\.verifyIdToken\(idToken, true\)/.test(lib), 'the token is checked, and a revoked or deleted account\'s refused');
check(/claims\.email_verified !== true/.test(lib), 'an account whose address is not proven is no caller');
check(/return \{ owner: claims\.uid, uid: claims\.uid,/.test(lib), 'a library is its own account id: nothing the caller sends picks it');
check(/const caller = await readerCaller\(getAuth\(\), idToken\);\s*if \(!caller\) \{ refuse\(401, SIGNED_OUT\); return; \}/.test(index), 'the function asks who the caller is before any step');
check(!/body\.(owner|uid)\b/.test(index) && !/body\.(owner|uid)\b/.test(lib), 'no step takes an owner or account from what was sent');
const ops = [...index.matchAll(/body\.op === '([a-zA-Z]+)'/g)].map(m => m[1]).sort();
check(JSON.stringify(ops) === JSON.stringify(['audioBegin', 'audioCommit', 'audioDelete', 'begin', 'commit', 'delete', 'deleteAccount', 'picture']),
  `the steps are the reader's own (no sending, no shared layers: Phase 1), got ${ops.join(', ')}`);
check(/const ALLOWED_ORIGIN = new URL\(ORG\.publicUrl\)\.origin;/.test(index) && /res\.set\('Access-Control-Allow-Origin', ALLOWED_ORIGIN\)/.test(index),
  'only pages at the reader\'s own address may call it');

// ── 2b. Delete my account: only the caller's own, only with a recent sign-in ──
const now = Date.UTC(2027, 0, 1, 12);
check(recentSignIn(now / 1000 - 60, now) && recentSignIn((now - RECENT_SIGN_IN_MS) / 1000, now), 'a sign-in up to ten minutes old may delete the account');
check(!recentSignIn((now - RECENT_SIGN_IN_MS - 1000) / 1000, now) && !recentSignIn(undefined, now) && !recentSignIn('1', now) && !recentSignIn(now / 1000 + 3600, now),
  'an older one, none, or one from the future may not');
check(RECENT_SIGN_IN_MS === 10 * 60 * 1000 && /ten minutes/.test(SIGN_IN_AGAIN), 'and the words say ten minutes');
check(/: body\.op === 'deleteAccount' \? \(recentSignIn\(caller\.authTime\)\s*\? await deleteAccount\(db, bucket as unknown as FolderBucket, getAuth\(\), caller\.uid\)/.test(index),
  'the function deletes the caller\'s own account, and only after a recent sign-in');
const del = read('functions/src/readerDelete.ts');
const order = ['await db.doc(`deleted/${uid}`).set(', 'await accounts.revokeRefreshTokens(uid)', 'await gone(db, bucket, uid, f.id)', 'await bucket.deleteFiles({ prefix })', 'await db.recursiveDelete(db.doc(`library/${uid}`))', 'await db.recursiveDelete(db.doc(`markings/${uid}`))', 'await accounts.deleteUser(uid)'];
check(order.every((s2, i) => del.indexOf(s2) > 0 && (i === 0 || del.indexOf(s2) > del.indexOf(order[i - 1]))), 'a marker and every sign-in revoked first, then records (they are tickets), the files, the lists, the marks, and the sign-in last');
{
  // An id that is not an account's touches nothing at all: no read, no delete, no sign-in.
  const touched: string[] = [];
  // Anything asked of it is noted; it is no promise (no `then`), so an await on it goes straight on.
  const spy: object = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => { touched.push(String(k)); return spy; }) });
  for (const bad of ['x-y', '../ben', '', 'a'.repeat(129), 'a/b']) {
    const ran = await deleteAccount(spy as never, spy as never, { revokeRefreshTokens: async () => { touched.push('revoke'); }, deleteUser: async () => { touched.push('deleteUser'); } }, bad).then(() => true, () => false);
    check(!ran && touched.length === 0, `"${bad}" is refused before anything is touched`);
  }
}
check(JSON.stringify(personFolders('U1')) === JSON.stringify(['members/library/U1/', 'members/library-audio/U1/', 'members/markImages/U1/']), 'the folders are the pieces, recordings and pictures of that account only');

// ── 3. The room, and the limits ──
check(READER_FILE_BYTES === 200 * 1024 * 1024, 'a file is 200 MB at most');
check(READER_QUOTA_BYTES === 500 * 1024 * 1024 && READER_OWNER_QUOTA_BYTES === 20 * 1024 * 1024 * 1024, 'the room is 500 MB, and 20 GB for the owner');
check(READER_PENDING_MS === 60 * 60 * 1000, 'an upload\'s ticket stands an hour');
check(/if \(size > READER_FILE_BYTES\) return no\(413,/.test(lib) && /size > READER_FILE_BYTES \|\| size > Number\(snap\.get\('size'\)\)/.test(lib),
  'the size is refused at begin, and measured again at commit against the limit and the ticket');
check(/await db\.doc\(`library\/\$\{caller\.owner\}`\)\.set\(\{ quota \}, \{ merge: true \}\);\s*const got = await reserve\(/.test(lib),
  'the room is written by the server before the transaction that counts it');
check(/quotaFor\(caller\.email, process\.env\.READER_OWNER_EMAIL\)/.test(index), 'the owner is named at deploy, never in the repository');
check(/createReadStream\(\{ decompress: false \}\)/.test(lib) && !/\.download\(/.test(lib), 'a 200 MB file is read as a stream, never whole');
check(/!head\.includes\('%PDF-'\)/.test(lib) && /await gone\(db, bucket, caller\.owner, fileId\);\s*return no\(415,/.test(lib), 'a file that is not a PDF is refused and deleted');
const rules = read('storage.reader.rules');
check(rules.includes(`request.resource.size <= ${READER_FILE_BYTES / 1024 / 1024} * 1024 * 1024`), 'the Storage rule says the same 200 MB');

// ── 4. The reader's own functions, into the reader's own project ──
const buildOrg = read('functions/build-org.mjs');
check(/const entry = features\.standalone === true \? 'readerIndex\.ts' : 'personnelIndex\.ts';/.test(buildOrg), 'build-org.mjs builds readerIndex.ts for the reader, never an orchestra\'s');
check(buildOrg.includes(".sort().join(' ') !== 'memberLibrary readerBeforeCreate readerBeforeSignIn'"), 'and refuses a reader bundle that exports anything but its three functions');
check(/'sweep'|sweepAll/.test(read('scripts/reader-library-sweep.mjs')) && read('.github/actions/self-checks/action.yml').includes('node scripts/reader-library-sweep.mjs --selfcheck'), 'abandoned uploads are swept on a clock, and that sweep is checked');
const imports = [...index.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]);
check(imports.every(f => !/personnelIndex|memberPart|memberToken|sheetPush|passwordSetup|index\.ts$/.test(f)) && imports.includes('./memberLibrary.ts'), 'the reader\'s entry imports nothing of an orchestra\'s functions');
const config = JSON.parse(read('firebase.reader.json'));
const pre: string[] = config.functions?.predeploy ?? [];
check(config.functions?.source === 'functions' && pre[0] === 'test -n "$READER_PROJECT" && test "$GCLOUD_PROJECT" = "$READER_PROJECT"',
  'firebase.reader.json deploys functions only to the project named as the reader\'s');
check(pre.at(-1) === 'node "$RESOURCE_DIR/build-org.mjs" reader', 'and builds the reader\'s bundle last, just before it deploys');
check(pre.some(p => p.includes('readerLibrary.selfcheck.ts')), 'this check runs before every deploy of them');

const checks = read('.github/workflows/rules-checks.yml');
check(checks.includes('"node scripts/reader-library.emulator-check.mjs"') && checks.includes('node functions/build-org.mjs reader')
  && checks.includes('--only auth,firestore,storage,functions --project demo-reader-signin "node scripts/reader-signin.emulator-check.mjs"'),
  'rules-checks.yml runs the library proof and the sign-in proof on the real blocking functions');

console.log(failed ? `\nreaderLibrary self-check: ${failed} failed` : 'readerLibrary self-check OK');
process.exit(failed ? 1 : 0);
