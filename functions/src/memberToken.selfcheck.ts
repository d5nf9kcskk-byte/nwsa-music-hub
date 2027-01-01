/**
 * The member sign-in test (#member-sign-in). Run:
 *   node --experimental-strip-types functions/src/memberToken.selfcheck.ts
 *
 * Pins memberSignInHonoured / memberFromToken, the copy for the member
 * functions of the password arm in firestore.rules and storage.rules
 * (staffToken.selfcheck.ts pins the rules text; the emulator proof
 * scripts/member-sign-in.emulator-proof.mjs asks the real rules).
 */
import { readFileSync } from 'node:fs';
import { isMemberEntry, memberFromToken, memberLoginReceipt, memberSignInHonoured, playerEnded, PLAYER_ENDED } from './memberToken.ts';
import type { StaffClaims } from './staffToken.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

const MEMBER = { roles: ['member'], personnelId: 'p1', boundUid: 'acct-1', boundAt: 1, passwordSet: true };
const claims = (provider: string | undefined, over: Partial<StaffClaims> = {}, ids: unknown = []): StaffClaims => ({
  uid: 'acct-1', email: 'ana@orchestra.test', email_verified: true,
  firebase: { ...(provider === undefined ? {} : { sign_in_provider: provider }), identities: { 'google.com': ids, email: ['ana@orchestra.test'] } },
  ...over,
});

check(isMemberEntry(MEMBER) && !isMemberEntry({ roles: ['member', 'director'] }) && !isMemberEntry({ role: 'member' }) && !isMemberEntry(undefined), 'a member entry has exactly the one role, in roles[]');
check(memberSignInHonoured(claims('password'), MEMBER), 'a password on the member\'s bound account, server-set, is honoured');
check(!memberSignInHonoured(claims('password', { uid: 'other' }), MEMBER), 'any other account is refused');
check(!memberSignInHonoured(claims('password'), { ...MEMBER, passwordSet: false }), 'a password the server did not set is refused');
check(!memberSignInHonoured(claims('password'), { ...MEMBER, passwordSet: 'true' }), 'passwordSet must be the boolean true');
check(!memberSignInHonoured(claims('password'), { ...MEMBER, boundUid: '' }), 'no bound account: refused');
check(!memberSignInHonoured(claims('password'), { ...MEMBER, roles: ['director'] }), 'a password on a STAFF entry is refused');
check(!memberSignInHonoured(claims('password'), { ...MEMBER, googleSub: 'g-ana' }), 'when the entry names a Google identity, the account must still have it');
check(memberSignInHonoured(claims('password', {}, ['g-ana']), { ...MEMBER, googleSub: 'g-ana' }), 'and with it, it is honoured');
check(memberSignInHonoured(claims('google.com', {}, ['g-ana']), { ...MEMBER, googleSub: 'g-ana' }), 'a member\'s bound Google sign-in is honoured (staffToken\'s test)');
check(!memberSignInHonoured(claims('google.com', {}, ['g-ana']), { ...MEMBER }), 'an unbound Google sign-in is not');
for (const p of ['anonymous', 'custom', 'phone', 'emailLink', '', undefined]) check(!memberSignInHonoured(claims(p), MEMBER), `"${p}" is refused`);
{
  const load = async (e: string) => (e === 'ana@orchestra.test' ? MEMBER : undefined);
  check((await memberFromToken(claims('password'), load))?.director === MEMBER, 'memberFromToken hands back the entry');
  check(await memberFromToken(claims('password', { email_verified: false }), load) === null, 'an unverified email: null');
  check(await memberFromToken(claims('password', { email: 'x@y.test' }), load) === null, 'not listed: null (a member function has no role to check afterwards)');
}

// ── A player's sign-in receipt (#login-history) ────────────────────────────
{
  const who = { email: 'ana@orchestra.test', director: { ...MEMBER, name: '  Ana Ruiz ' } };
  const r = memberLoginReceipt({ ...claims('password'), auth_time: 1_765_000_000 }, who);
  check(r?.id === 'member_acct-1_1765000000', 'one receipt per account and real sign-in (auth_time)');
  check(JSON.stringify(r?.data) === JSON.stringify({ email: 'ana@orchestra.test', name: 'Ana Ruiz', role: 'member', at: 1_765_000_000_000 }),
    'who and when only: the email, the entry\'s own name, role member, and the sign-in time the token carries');
  check(memberLoginReceipt({ ...claims('password'), auth_time: 1_765_000_000 }, who)?.id === r?.id, 'every page load of the same sign-in makes the same id');
  check(memberLoginReceipt({ ...claims('password'), auth_time: 1_765_000_900 }, who)?.id !== r?.id, 'a new sign-in makes a new one');
  check(memberLoginReceipt(claims('password'), who) === null && memberLoginReceipt({ ...claims('password'), auth_time: '1' }, who) === null,
    'no sign-in time, no receipt');
  check(memberLoginReceipt({ ...claims('password', { uid: 'a/b' }), auth_time: 1 }, who) === null, 'an account id that is not a plain id makes no receipt');
  check(!('name' in (memberLoginReceipt({ ...claims('password'), auth_time: 1 }, { email: 'x@y.test', director: MEMBER })?.data ?? {})), 'an entry with no name gives none');

  // The wiring: every member function asks through signedInMember, which
  // writes the receipt with create() (the first stays, the rest are refused),
  // and no rule lets a browser write a player's receipt.
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const index = src('./personnelIndex.ts');
  const fn = (name: string) => index.slice(index.indexOf(`export const ${name} = `), index.indexOf('\n});', index.indexOf(`export const ${name} = `)));
  for (const name of ['memberHome', 'memberPart', 'memberContractAccept']) {
    check(/const member = await signedInMember\(idToken\);/.test(fn(name)), `${name} finds its player through signedInMember, so a sign-in leaves its receipt`);
  }
  check((index.match(/memberFromToken\(/g) ?? []).length === 1, 'and nothing reaches memberFromToken another way');
  const helper = index.slice(index.indexOf('async function signedInMember'), index.indexOf('const isStaffDoc'));
  check(/memberLoginReceipt\(claims!, member\)/.test(helper) && /\.doc\(`loginEvents\/\$\{receipt\.id\}`\)\.create\(receipt\.data\)\.catch\(/.test(helper),
    'signedInMember writes the receipt with create(), and a write that fails never stops the page');
  for (const rules of ['../../firestore.rules', '../../firestore.aiso.rules']) {
    const r = src(rules);
    const block = r.slice(r.indexOf('match /loginEvents/{doc}'), r.indexOf('match /activityLog/{doc}'));
    check(/allow create: if (\(|signedIn\(\) && )/.test(block) && !/isMember|'member'/.test(block.slice(block.indexOf('allow create'))), `${rules.slice(6)}: no browser writes a player's receipt`);
  }
}

// ── An archived player gets nothing (#roster-ended; owner's call, Dec 2026) ──
{
  check(!playerEnded({ status: 'Contracted' }) && !playerEnded({ status: 'SubList' }) && !playerEnded({ name: 'A' }), 'a player on the roster is served');
  check(playerEnded({ status: 'Inactive' }), 'an archived (Inactive) player is not');
  check(playerEnded(undefined), 'nor one whose roster row is gone');
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const index = src('./personnelIndex.ts');
  check(/const ended = async \(personnelId: string\) => playerEnded\(\(await getFirestore\(\)\.doc\(`personnel\/\$\{personnelId\}`\)\.get\(\)\)\.data\(\)\);/.test(index),
    'the functions ask playerEnded of the entry\'s own roster row');
  const fn = (name: string) => index.slice(index.indexOf(`export const ${name} = `), index.indexOf('\n});', index.indexOf(`export const ${name} = `)));
  for (const name of ['memberHome', 'memberPart', 'memberContractAccept']) {
    check(/personnelId\.includes\('\/'\)(?: \|\| personnelId\.startsWith\('staff:'\))?\) \{ refuse\(404, [^}]*\}\s*try \{\s*if \(await ended\(personnelId\)\) \{ res\.status\(403\)\.json\(\{ ok: false, message: PLAYER_ENDED, code: ROSTER_ENDED \}\); return; \}/.test(fn(name)),
      `${name} refuses an archived player (403) before it reads or writes anything else`);
  }
  check(PLAYER_ENDED.length > 0 && !/[\u2014]/.test(PLAYER_ENDED), 'the page says why, in plain words');
  const push = index.slice(index.indexOf('function memberPushDeps('), index.indexOf('familiesOpen:', index.indexOf('function memberPushDeps(')));
  check(/const called = playersCalled\([^;]*;\s*\/\/[^\n]*\n\s*const rows = called\.size \? await db\.getAll\(\.\.\.\[\.\.\.called\]\.map\(id => db\.doc\(`personnel\/\$\{id\}`\)\)\) : \[\];\s*for \(const r of rows\) if \(playerEnded\(r\.data\(\)\)\) called\.delete\(r\.id\);\s*return memberDevices\(/.test(push),
    'a phone alert never reaches an archived player, whatever their contracts say');
  const page = src('../../src/director/member/MemberApp.tsx');
  check(/import \{ ROSTER_ENDED, [^}]*\} from '\.\.\/\.\.\/src\/shared\/memberView\.ts';/.test(index) && /import \{ ROSTER_ENDED, [^}]*\} from '\.\.\/\.\.\/shared\/memberView';/.test(page),
    'the function and the page read the one roster-ended code from memberView.ts');
  check(/else if \(res\.status === 403 && data\?\.code === ROSTER_ENDED\) \{[^}]*setView\(null\); setEnded\(true\); void clearParts\(\);/.test(page) && /\{!ended && <button className="dir-tool-btn" onClick=\{reload\}>Try again<\/button>\}/.test(page),
    'the player page shows nothing more, deletes the parts kept on the device, and offers no Try again');
  // The AISO rules ask the same of every read and write a player has, and the school's do not change.
  const aiso = src('../../firestore.aiso.rules'), school = src('../../firestore.rules');
  const signedIn = (r: string) => r.slice(r.indexOf('function signedIn()'), r.indexOf('}', r.indexOf('function signedIn()')));
  check(/&& honouredSignIn\(\)\s*&& playerActive\(\);/.test(signedIn(aiso)) && !/playerActive/.test(school), 'AISO signedIn() asks playerActive(); the school\'s rules have no such test');
  check(/\.data\.get\('status', ''\) != 'Inactive'/.test(aiso.slice(aiso.indexOf('function rosterActive('))), 'playerActive reads the roster row\'s status');
  check(!/playerActive/.test(aiso.slice(aiso.indexOf('function verifiedSelf()'), aiso.indexOf('}', aiso.indexOf('function verifiedSelf()')))),
    'the player still reads their own entry (verifiedSelf), so the page can say why');
  const st = src('../../storage.aiso.rules');
  check(/&& hasRole\('member'\)\s*&& rosterActive\(\);/.test(st) && !/rosterActive/.test(src('../../storage.rules')), 'AISO Storage: a member file read needs the roster row too');
}

if (failures) { console.error(`member token self-check: ${failures} failure(s)`); process.exit(1); }
console.log('member token self-check: ok');
