/**
 * The standalone reader's personal account (readerAccount.ts, ReaderSignIn.tsx,
 * ReaderApp.tsx; docs/fair-copy/reader-standalone.md). Run:
 *   node --experimental-strip-types src/reader/readerAccount.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { deviceStep, looksLikeEmail, mayHaveLibrary, signInWords, signOutWords } from './readerAccount.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// ── 1. Only a proven address has a library (the rules ask the same) ──
check(mayHaveLibrary({ uid: 'a', emailVerified: true }), 'a signed-in account with a proven address has a library');
check(!mayHaveLibrary({ uid: 'a', emailVerified: false }), 'an account whose address is not proven has no library: the rules would refuse it every read');
check(!mayHaveLibrary(null) && !mayHaveLibrary({ uid: '', emailVerified: true }), 'nobody, or an account with no id, has no library');

// ── 2. What a device keeps follows the account on it ──
const step = (kept: string | null, now: string | null) => JSON.stringify(deviceStep(kept, now));
check(step(null, 'a') === '{"clear":false,"keep":true}', 'a first sign-in keeps a copy from the next opening and deletes nothing');
check(step('a', 'a') === '{"clear":false,"keep":true}', 'the same person again keeps what is kept');
check(step('a', null) === '{"clear":true,"keep":false}', 'signed out (here or elsewhere, or the account gone): everything kept goes');
check(step('a', 'b') === '{"clear":true,"keep":true}', 'another person on the device: the last person\'s music goes before the new one keeps anything');
check(step(null, null) === '{"clear":false,"keep":false}', 'nobody, then nobody: nothing to do');

// ── 3. Addresses ──
for (const ok of ['a@b.co', ' grant@example.com ', 'first.last+music@mail.example.org']) check(looksLikeEmail(ok), `${ok} can be sent a link`);
for (const no of ['', 'a', 'a@b', '@b.co', 'a b@c.co', 'a@b.co x', `${'x'.repeat(250)}@b.co`]) check(!looksLikeEmail(no), `${JSON.stringify(no.slice(0, 20))} is refused before anything is sent`);

// ── 4. Words: plain, no Hub (one person has none), no em dash ──
check(signInWords('auth/popup-closed-by-user') === null && signInWords('auth/cancelled-popup-request') === null, 'closing the Google window says nothing');
const codes = ['auth/popup-blocked', 'auth/invalid-email', 'auth/missing-email', 'auth/invalid-action-code', 'auth/expired-action-code', 'auth/too-many-requests',
  'auth/quota-exceeded', 'auth/network-request-failed', 'auth/user-disabled', 'auth/account-exists-with-different-credential', 'something/else'];
const said = [...codes.map(signInWords), signOutWords(['signOut']), signOutWords(['clear']), signOutWords(['terminate'])];
for (const w of said) check(typeof w === 'string' && w.length > 0 && !/Hub|\u2014/.test(w), `"${w}" is said, names no Hub and has no em dash`);
check(signInWords('auth/expired-action-code') !== signInWords('something/else'), 'a used or old link is told apart from any other failure');
check(signOutWords([]) === null, 'a sign-out that worked says nothing');
check(signOutWords(['signOut', 'clear'])?.split('\n\n').length === 1, 'a refused sign-out does not promise the copy goes: the person is still signed in, and it is kept');

// ── 5. The screens keep to these rules ──
const app = read('./ReaderApp.tsx');
const signIn = read('./ReaderSignIn.tsx');
for (const [name, text] of [['ReaderApp.tsx', app], ['ReaderSignIn.tsx', signIn]] as const) {
  check(!/AuthGate|MemberSignIn|passwordSetup|bindGoogle/.test(text), `${name} uses none of an orchestra's sign-in: one person's account is the reader's own`);
}
check(/mayHaveLibrary\(account \?\? null\) \? \{ uid: account!\.uid/.test(app), 'ReaderApp gives the library only to an account mayHaveLibrary accepts, and its owner is that account\'s own id');
check(/<Library owner=\{me\.uid\} uid=\{me\.uid\} \/>/.test(app), 'the library\'s owner is the signed-in account itself: the rules let an account reach only its own');
check(/const step = deviceStep\(keptOwner\(\), now\);/.test(app) && /if \(step\.clear\) \{[\s\S]{0,300}void clearParts\(\);[\s\S]{0,60}forgetStaffDevice\(\);[\s\S]{0,40}markClearPending\(\);/.test(app) && /if \(step\.keep\) markStaffDevice\(\);/.test(app),
  'ReaderApp follows deviceStep on every change of account: the PDFs go at once, the lists at the next opening, and a signed-in device keeps a copy');
check(/signOutSteps\(\{[\s\S]{0,300}clear: \(\) => clearIndexedDbPersistence\(fs\)/.test(app) && /if \(out\) await clearParts\(\);/.test(app),
  'Sign out removes the saved lists and the kept PDFs');
check(/sendSignInLinkToEmail\(auth, address, \{ url: `\$\{window\.location\.origin\}\$\{import\.meta\.env\.BASE_URL\}`, handleCodeInApp: true \}\)/.test(signIn),
  'a sign-in link comes back to the reader\'s own address');
check(/isSignInWithEmailLink\(auth, link\)/.test(signIn), 'a pasted link is checked to be a sign-in link before it is used (an iPhone opens Mail\'s links in Safari, not in the Home Screen app)');
check(/signInWithEmailLink\(auth, address\.trim\(\), link\)\s*\.then\(\(\) => \{ store\(null\); tidyAddress\(\); \}/.test(signIn), 'a used link leaves no address behind on the device, and its codes leave the address bar');

if (failures) { console.error(`\nreaderAccount self-check: ${failures} failed`); process.exit(1); }
console.log('readerAccount self-check OK');
