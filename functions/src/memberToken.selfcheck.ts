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
import { isMemberEntry, memberFromToken, memberLoginReceipt, memberSignInHonoured } from './memberToken.ts';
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
    check(block.includes('allow create: if (') && !/isMember/.test(block.slice(block.indexOf('allow create'))), `${rules.slice(6)}: no browser writes a player's receipt`);
  }
}

if (failures) { console.error(`member token self-check: ${failures} failure(s)`); process.exit(1); }
console.log('member token self-check: ok');
