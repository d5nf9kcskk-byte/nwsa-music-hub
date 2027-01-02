/**
 * A player changes their own details (#my-profile). Run:
 *   node --experimental-strip-types functions/src/memberDetails.selfcheck.ts
 *
 * The real save, by a signed-in player on the real rules, is in
 * scripts/member-sign-in.emulator-proof.mjs.
 */
import { detailsPatch } from './memberDetails.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

const STORED = { email: 'ana@x.test', phone: '(404) 555-0100', address: '1 Main St', payMethod: 'check', w9Status: 'on-file' };
const CHECK_ONLY = ['check'];
const ask = (sent: unknown, stored: Record<string, unknown> | undefined = STORED, offered: readonly string[] = CHECK_ONLY) => detailsPatch(stored, sent, offered);
const patch = (...a: Parameters<typeof ask>) => { const r = ask(...a); return 'patch' in r ? JSON.stringify(r.patch) : `refused: ${r.message}`; };
const refused = (sent: unknown, stored?: Record<string, unknown>, offered?: readonly string[]) => 'message' in ask(sent, stored, offered);

// ── Only the five fields, and only what changed ──
check(patch({ w9Status: 'on-file', notes: 'x', emergencyName: 'Kin', personnelId: 'p2', emailFromSheet: 'z@x.test', extra: {} }) === '{}', 'any other field is left out');
check(patch({ ...STORED }) === '{}' && patch({}) === '{}' && patch(null) === '{}' && patch('x') === '{}', 'nothing new: nothing to write');
check(patch({ email: ' new@x.test ', phone: '770.555.0199', address: '2 Oak St\n Atlanta,  GA 30303-1234' })
  === JSON.stringify({ email: 'new@x.test', phone: '(770) 555-0199', address: '2 Oak St Atlanta, GA 30303-1234' }), 'values are trimmed to one line, and a phone takes the Hub\'s one look');
check(patch({ phone: '', address: '', payMethod: '' }) === JSON.stringify({ phone: '', address: '', payMethod: '' }), 'a phone, an address and a way to be paid can be cleared');
check(patch({ email: 'a@x.test' }, undefined) === '{"email":"a@x.test"}', 'a player with no contact record yet gets one');
check(refused({ email: 7 }) && refused({ phone: ['1'] }) && refused({ address: {} }), 'a value that is not text is refused');

// ── Email: one address, never none ──
for (const bad of ['', '   ', 'ana', 'ana@x', 'a@x.test, b@y.test', 'a,b@x.test', 'Ana <a@x.test>', 'a@x.test;b', 'a b@x.test', 'a@@x.test', `${'a'.repeat(250)}@x.test`]) check(refused({ email: bad }), `"${bad.slice(0, 30)}" is no email`);
for (const good of ['o\'brien+hub@mail.x.test', '123456789@qq.test']) check(patch({ email: good }) === JSON.stringify({ email: good }), `"${good}" is one`);

// ── Never a tax number or a bank account number ──
for (const bad of ['123-45-6789', '12-3456789', 'SSN 123 45 6789']) {
  check(refused({ address: bad }) && refused({ payHandle: bad }) && refused({ phone: bad }), `"${bad}" is refused in every box but the email`);
}
for (const bad of ['12345678', '021000021 123456789', 'acct 0045 1234 5678', '1234 - 56', '12345678901234567890', 'x'.repeat(121)]) check(refused({ payHandle: bad }), `"${bad.slice(0, 30)}" is refused as where they are paid`);
for (const good of ['404-555-0100', '1 404 555 0100', '(404) 555-0100', '@ana-ruiz', '123456789@qq.test', 'Ana Ruiz Music LLC', '']) check(patch({ payHandle: good }, { payHandle: 'old' }) === JSON.stringify({ payHandle: good }), `"${good}" is allowed`);
// What is kept must pass firestore.rules' own test, or the office could never save that record again.
const RULE = (v: string) => v.length <= 120 && (!/^[0-9][0-9 -]{6,}[0-9]$/.test(v) || /^[ -]*(1[ -]*)?([0-9][ -]*){10}$/.test(v));
for (const v of ['1-2-3-4-5', '11111111', '1 404 555 0100', '4045550100', '123 4567', '00 00 00 00', '9-999-999-9999']) check(refused({ payHandle: v }) || RULE(v), `"${v}" is refused here or allowed by the rules`);
check(refused({ phone: '12345' }) && refused({ phone: 'call my wife' }) && !refused({ phone: '+86 138 1234 5678' }), 'a phone has the digits of one, another country\'s too');

// ── How they are paid: the orchestra's own list ──
check(refused({ payMethod: 'zelle' }) && refused({ payMethod: 'bitcoin' }), 'a way the orchestra does not pay is refused');
check(JSON.stringify(detailsPatch(STORED, { payMethod: 'zelle' })) === '{"patch":{"payMethod":"zelle"}}', 'with no list of its own, an orchestra offers every way');
check(patch({ payMethod: 'zelle', phone: '4045550111' }, { ...STORED, payMethod: 'zelle' }) === '{"phone":"(404) 555-0111"}', 'one already on file may stay');

console.log(failures ? `\n✗ ${failures} memberDetails check(s) failed` : '✓ memberDetails: a player changes their own email, phone, address and pay details, and nothing else');
process.exit(failures ? 1 : 0);
