#!/usr/bin/env node
/**
 * Is the standalone reader ready to publish? (docs/fair-copy/reader-standalone.md)
 * Run by .github/workflows/deploy-reader.yml before anything is built or
 * sent, once the reader's Firebase project exists. It refuses, with what is
 * missing in plain words, while any of Grant's steps is not done:
 *
 *   - the reader's web address and support address in config/orgs/reader.json
 *     are still placeholders (the reserved .example names);
 *   - the privacy page's words are still a draft (PRIVACY_APPROVED in
 *     src/reader/readerPrivacy.ts);
 *   - the sign-in's address (READER_FIREBASE_AUTH_DOMAIN) is not the reader's
 *     own address, which Google's sign-in from a Home Screen app needs.
 *
 *   node scripts/reader-ready.mjs              (AUTH_DOMAIN in the environment)
 *   node scripts/reader-ready.mjs --selfcheck
 *
 * Prints no secret: the auth domain is compared, never shown.
 */
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');

/** What is still to do, in Grant's order; empty when the reader may be published. */
export function notReady({ config, privacy, authDomain }) {
  const todo = [];
  const placeholder = v => typeof v !== 'string' || !v.trim() || /\.example(\/|$|>|\s)/i.test(v) || /@[^@]*\.example$/i.test(v);
  let host = '';
  try { host = new URL(config.publicUrl).host; } catch { /* said below */ }
  if (placeholder(config.publicUrl) || !host || !/^https:\/\//.test(config.publicUrl)) todo.push('The reader\'s web address (publicUrl in config/orgs/reader.json) is still a placeholder.');
  if (placeholder(config.contactEmail)) todo.push('The support address (contactEmail in config/orgs/reader.json) is still a placeholder.');
  if (!/export const PRIVACY_APPROVED = true;/.test(privacy)) todo.push('The privacy page is still a draft: approve its words, then set PRIVACY_APPROVED to true in src/reader/readerPrivacy.ts.');
  if (!authDomain) todo.push('The secret READER_FIREBASE_AUTH_DOMAIN is empty.');
  else if (host && authDomain.trim().toLowerCase() !== host.toLowerCase()) todo.push('READER_FIREBASE_AUTH_DOMAIN is not the reader\'s own web address. Set it to that address (without https://), so Google\'s sign-in works from a Home Screen app.');
  return todo;
}

if (process.argv.includes('--selfcheck')) {
  let failed = 0;
  const check = (ok, label) => { if (!ok) { failed++; console.log(`  ✗ ${label}`); } };
  const good = { config: { publicUrl: 'https://reader.fair-copy.app/', contactEmail: 'help@fair-copy.app' }, privacy: 'export const PRIVACY_APPROVED = true;', authDomain: 'reader.fair-copy.app' };
  check(notReady(good).length === 0, 'everything done: ready');
  check(notReady({ ...good, config: { ...good.config, publicUrl: 'https://reader.fair-copy.example/' }, authDomain: 'reader.fair-copy.example' }).length === 1, 'a placeholder address: not ready');
  check(notReady({ ...good, config: { ...good.config, publicUrl: 'http://reader.fair-copy.app/' } }).length === 1, 'an address that is not https: not ready');
  check(notReady({ ...good, config: { ...good.config, contactEmail: 'support@fair-copy.example' } }).length === 1, 'a placeholder support address: not ready');
  check(notReady({ ...good, privacy: 'export const PRIVACY_APPROVED = false;' }).length === 1, 'the privacy page still a draft: not ready');
  check(notReady({ ...good, authDomain: '' }).length === 1 && notReady({ ...good, authDomain: 'reader-123.firebaseapp.com' }).length === 1, 'a sign-in address that is not the reader\'s own: not ready');
  check(notReady({ ...good, authDomain: 'Reader.Fair-Copy.app ' }).length === 0, 'the same address in other letters: ready');
  // Today's repository: every one of Grant's steps is still to do, so publishing is refused.
  const today = notReady({ config: JSON.parse(read('config/orgs/reader.json')), privacy: read('src/reader/readerPrivacy.ts'), authDomain: '' });
  check(today.length === 4, `the repository as it stands is not ready (${today.length} to do)`);
  const wf = read('.github/workflows/deploy-reader.yml');
  check(/if \[ -z "\$PROJECT_ID" \] \|\| \[ -z "\$KEY" \]; then[\s\S]{0,200}echo go=false >> "\$GITHUB_OUTPUT"/.test(wf), 'the workflow does nothing, green, until the reader\'s project exists');
  check(/run: node scripts\/reader-ready\.mjs\n/.test(wf) && wf.indexOf('node scripts/reader-ready.mjs\n') < wf.indexOf('npm ci'), 'and checks Grant\'s steps before it builds or sends anything');
  check(/deploy --config firebase\.reader\.json --project "\$PROJECT_ID"/.test(wf) && !/firebase\.json|firebase\.aiso\.json|AISO_|NWSA|asyo/i.test(wf.replace(/firebase\.reader\.json/g, '')),
    'it publishes only with the reader\'s own config, to the reader\'s own project, with none of the school\'s or AISO\'s settings');
  check(/READER_PROJECT: \$\{\{ secrets\.READER_FIREBASE_PROJECT_ID \}\}/.test(wf), 'firebase.reader.json\'s guard is given the reader\'s project to compare');
  check(!/echo[^\n]*\$\{\{ secrets\./.test(wf) && !/set -x/.test(wf), 'no secret is printed');
  check(/if: always\(\)\s*\n\s*run: rm -f "\$RUNNER_TEMP\/reader-sa\.json" functions\/\.env\.\*/.test(wf), 'the key and the owner\'s address are removed from the runner, whatever happened');
  const fb = JSON.parse(read('firebase.reader.json'));
  check(fb.hosting?.public === 'dist' && fb.hosting.rewrites?.[0]?.destination === '/index.html', 'the site is served from Firebase Hosting, every address to the app');
  check(fb.hosting?.predeploy?.[0] === 'test -n "$READER_PROJECT" && test "$GCLOUD_PROJECT" = "$READER_PROJECT"', 'and only to the reader\'s project');
  console.log(failed ? `\nreader-ready self-check: ${failed} failed` : 'reader-ready self-check OK');
  process.exit(failed ? 1 : 0);
}

const todo = notReady({ config: JSON.parse(read('config/orgs/reader.json')), privacy: read('src/reader/readerPrivacy.ts'), authDomain: process.env.AUTH_DOMAIN ?? '' });
if (todo.length) {
  for (const t of todo) console.log(`::error::${t}`);
  console.log('Nothing was published. The steps are in docs/fair-copy/reader-standalone.md.');
  process.exit(1);
}
console.log('The reader is ready to publish.');
