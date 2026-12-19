/**
 * The standalone reader's personal account (readerAccount.ts, ReaderSignIn.tsx,
 * ReaderApp.tsx; docs/fair-copy/reader-standalone.md). Run:
 *   node --experimental-strip-types src/reader/readerAccount.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { NOT_PROVEN, deviceStep, keepCopy, looksLikeEmail, mayHaveLibrary, signInWords, signOutWords } from './readerAccount.ts';
import { CLEAR_PENDING_KEY, STAFF_DEVICE_KEY, clearPendingAtBoot, markClearPending, wantsPersistence } from '../director/firestoreCache.ts';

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

// ── 2b. A copy waiting to be deleted is never handed to the next person (review, 2026-12-19) ──
// A fake browser storage, so the cache's own functions run against it.
const box = new Map<string, string>();
const fake = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } };
const session = { getItem: () => null, setItem() {}, removeItem() {} };
(globalThis as { localStorage?: unknown }).localStorage = fake;
check(keepCopy(fake) && wantsPersistence(fake, session), 'A signs in: the device keeps a copy from the next opening');
// A leaves and B arrives: the screen forgets the device mark and marks the copy for deletion (ReaderApp.tsx settle).
box.delete(STAFF_DEVICE_KEY);
markClearPending();
check(!keepCopy(fake), 'B signs in while A\'s copy waits to be deleted: the device is not marked');
check(box.get(CLEAR_PENDING_KEY) === '1' && !box.has(STAFF_DEVICE_KEY), 'A\'s copy is still marked for deletion, and the device is not a keeping device');
check(clearPendingAtBoot(fake) && !wantsPersistence(fake, session), 'so the next opening deletes A\'s copy and opens nothing from it');
box.delete(CLEAR_PENDING_KEY);
check(keepCopy(fake) && box.get(STAFF_DEVICE_KEY) === '1', 'once the browser confirms the delete, B\'s next sign-in event keeps a copy');
check(!keepCopy(null), 'no storage: nothing kept');

// ── 3. Addresses ──
for (const ok of ['a@b.co', ' grant@example.com ', 'first.last+music@mail.example.org']) check(looksLikeEmail(ok), `${ok} can be sent a link`);
for (const no of ['', 'a', 'a@b', '@b.co', 'a b@c.co', 'a@b.co x', `${'x'.repeat(250)}@b.co`]) check(!looksLikeEmail(no), `${JSON.stringify(no.slice(0, 20))} is refused before anything is sent`);

// ── 4. Words: plain, no Hub (one person has none), no em dash ──
check(signInWords('auth/popup-closed-by-user') === null && signInWords('auth/cancelled-popup-request') === null, 'closing the Google window says nothing');
const codes = ['auth/popup-blocked', 'auth/invalid-email', 'auth/missing-email', 'auth/invalid-action-code', 'auth/expired-action-code', 'auth/too-many-requests',
  'auth/quota-exceeded', 'auth/network-request-failed', 'auth/user-disabled', 'auth/account-exists-with-different-credential', 'something/else'];
const said = [...codes.map(signInWords), signOutWords(['signOut']), signOutWords(['clear']), signOutWords(['terminate']), NOT_PROVEN];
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
check(/<Library key=\{me\.uid\} owner=\{me\.uid\} uid=\{me\.uid\} \/>/.test(app), 'the library\'s owner is the signed-in account itself: the rules let an account reach only its own');
check(!/markStaffDevice/.test(app), 'ReaderApp never calls markStaffDevice: it lifts the wait on the last person\'s copy (keepCopy is the reader\'s own)');
check(/const step = deviceStep\(read\(DEVICE_OWNER_KEY\), now\);\s*if \(step\.clear\) \{\s*forgetStaffDevice\(\);\s*markClearPending\(\);\s*write\(PARTS_CLEAR_KEY, '1'\);/.test(app),
  'a change of account forgets the device mark, marks the saved lists for deletion, and marks the PDFs for deletion');
check(/if \(read\(PARTS_CLEAR_KEY\)\) \{\s*await clearParts\(\);\s*if \(await partsGone\(\)\) write\(PARTS_CLEAR_KEY, null\);\s*\}/.test(app) && (app.match(/write\(PARTS_CLEAR_KEY, null\)/g) ?? []).length === 1,
  'the PDFs are deleted, and tried again at every sign-in event until the browser confirms it');
check(/if \(step\.clear && !leaving && read\(DEVICE_OWNER_KEY\) === now\) \{ window\.location\.reload\(\); return false; \}\s*if \(step\.keep\) keepCopy\(local\(\)\);/.test(app),
  'after a change of account the page opens again (so no tab runs on the last copy), once only, and only then keeps a copy');
check(/queue = queue\.then\(\(\) => settle\(u\)\)/.test(app), 'sign-in events are handled one at a time, in order');
check(/indexedDB\.databases\?\.\(\)/.test(app) && /PARTS_DB/.test(app), 'the PDFs count as gone only when the browser no longer lists their store');
check(/\) : account \? \(\s*<section aria-labelledby="r-unproven">/.test(app) && /\{account && !PREVIEW && \(/.test(app),
  'an account whose address is not proven is told so and can sign out');
check(/signOutSteps\(\{[\s\S]{0,300}clear: \(\) => clearIndexedDbPersistence\(fs\)/.test(app), 'Sign out removes the saved lists');
check(/if \(homeScreenApp\(\)\) await signInWithRedirect/.test(signIn), 'a Home Screen app signs in with Google by going to Google\'s page and back, never a window that can be lost');
check(/if \(!typed && codeOf\(e\) === 'auth\/invalid-email'\) \{ store\(null\); setEmail\(''\); setConfirming\(true\); return; \}/.test(signIn),
  'a link that does not match the address this device kept asks for the address, with the link still in hand');
check(/if \(!auto \|\| autoTried\) return;\s*autoTried = true;\s*void complete\(window\.location\.href, stored\(\), false\);/.test(signIn), 'a link is tried once a page, as one nobody typed an address for');
check(/sendSignInLinkToEmail\(auth, address, \{ url: `\$\{window\.location\.origin\}\$\{import\.meta\.env\.BASE_URL\}`, handleCodeInApp: true \}\)/.test(signIn),
  'a sign-in link comes back to the reader\'s own address');
check(/isSignInWithEmailLink\(auth, link\)/.test(signIn), 'a pasted link is checked to be a sign-in link before it is used (an iPhone opens Mail\'s links in Safari, not in the Home Screen app)');
check(/signInWithEmailLink\(auth, address\.trim\(\), link\)\s*\.then\(\(\) => \{ store\(null\); tidyAddress\(\); \}/.test(signIn), 'a used link leaves no address behind on the device, and its codes leave the address bar');

if (failures) { console.error(`\nreaderAccount self-check: ${failures} failed`); process.exit(1); }
console.log('readerAccount self-check OK');
