#!/usr/bin/env node
/**
 * May the standalone reader be published? (docs/fair-copy/reader-standalone.md)
 * The first step of .github/workflows/deploy-reader.yml. It answers `go=true`
 * or `go=false` on GITHUB_OUTPUT, and says in plain words what is missing:
 *
 *   - the reader's project and its key are not set as secrets yet;
 *   - the key is for another project, or the project is the school's, AISO's
 *     or a demo's (any project named in .firebaserc);
 *   - the web address, its short form or the support address in
 *     config/orgs/reader.json is still a placeholder (the .example names);
 *   - the privacy page is still a draft (PRIVACY_APPROVED in
 *     src/reader/readerPrivacy.ts);
 *   - the sign-in's address (READER_FIREBASE_AUTH_DOMAIN) is not the
 *     reader's own address, which Google's sign-in from a Home Screen app needs.
 *
 * On a push to main, anything missing is a quiet `go=false`: the run stays
 * green and publishes nothing, so main is never red while Grant's steps are
 * under way. Started by hand, anything missing fails the run, and so does a
 * start from any branch but main.
 *
 *   node scripts/reader-ready.mjs              (as the workflow runs it)
 *   node scripts/reader-ready.mjs --selfcheck
 *
 * It prints no secret: the key is read for its project id and its account's
 * address (an identifier, printed so a refused permission names the row to
 * edit in IAM), and the auth domain is compared, never shown.
 */
import { appendFileSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');

/** Grant's steps still to do, in his order; empty when they are done. */
export function notReady({ config, privacy, authDomain }) {
  const todo = [];
  const placeholder = v => typeof v !== 'string' || !v.trim() || /\.example(\/|$)/i.test(v.trim());
  let host = '';
  try { host = new URL(config.publicUrl).host; } catch { /* said below */ }
  if (placeholder(config.publicUrl) || !host || !/^https:\/\//.test(config.publicUrl)) todo.push('The reader\'s web address (publicUrl in config/orgs/reader.json) is still a placeholder.');
  if (placeholder(config.publicUrlDisplay)) todo.push('The short form of the web address (publicUrlDisplay in config/orgs/reader.json) is still a placeholder.');
  if (placeholder(config.contactEmail)) todo.push('The support address (contactEmail in config/orgs/reader.json) is still a placeholder.');
  if (!/export const PRIVACY_APPROVED = true;/.test(privacy)) todo.push('The privacy page is still a draft: approve its words, then set PRIVACY_APPROVED to true in src/reader/readerPrivacy.ts.');
  if (!authDomain) todo.push('The secret READER_FIREBASE_AUTH_DOMAIN is empty.');
  else if (host && authDomain.trim().toLowerCase() !== host.toLowerCase()) todo.push('READER_FIREBASE_AUTH_DOMAIN is not the reader\'s own web address. Set it to that address (without https://), so Google\'s sign-in works from a Home Screen app.');
  return todo;
}

/** What is wrong with the project and its key; empty when the reader may go there. */
export function wrongProject({ projectId, key, known }) {
  if (!projectId || !key) return ['The reader\'s Firebase project is not set up yet (the secrets READER_FIREBASE_PROJECT_ID and READER_SERVICE_ACCOUNT_JSON).'];
  const bad = [];
  if (known.includes(projectId)) bad.push('READER_FIREBASE_PROJECT_ID names a project this repository already publishes to (in .firebaserc). The reader has its own project.');
  let keyProject = '';
  try { keyProject = JSON.parse(key).project_id ?? ''; } catch { bad.push('READER_SERVICE_ACCOUNT_JSON is not a key file (it does not read as JSON).'); }
  if (keyProject && keyProject !== projectId) bad.push('READER_SERVICE_ACCOUNT_JSON is a key for another project. Make the key in the reader\'s own project.');
  if (!keyProject && bad.length === 0) bad.push('READER_SERVICE_ACCOUNT_JSON names no project.');
  return bad;
}

if (process.argv.includes('--selfcheck')) {
  let failed = 0;
  const check = (ok, label) => { if (!ok) { failed++; console.log(`  ✗ ${label}`); } };
  const good = { config: { publicUrl: 'https://reader.fair-copy.app/', publicUrlDisplay: 'reader.fair-copy.app', contactEmail: 'help@fair-copy.app' }, privacy: 'export const PRIVACY_APPROVED = true;', authDomain: 'reader.fair-copy.app' };
  check(notReady(good).length === 0, 'everything done: ready');
  check(notReady({ ...good, config: { ...good.config, publicUrl: 'https://reader.fair-copy.example/' }, authDomain: 'reader.fair-copy.example' }).length === 1, 'a placeholder address: not ready');
  check(notReady({ ...good, config: { ...good.config, publicUrl: 'http://reader.fair-copy.app/' } }).length === 1, 'an address that is not https: not ready');
  check(notReady({ ...good, config: { ...good.config, publicUrlDisplay: 'reader.fair-copy.example' } }).length === 1, 'a placeholder short address: not ready');
  check(notReady({ ...good, config: { ...good.config, contactEmail: 'support@fair-copy.example' } }).length === 1, 'a placeholder support address: not ready');
  check(notReady({ ...good, privacy: 'export const PRIVACY_APPROVED = false;' }).length === 1, 'the privacy page still a draft: not ready');
  check(notReady({ ...good, authDomain: '' }).length === 1 && notReady({ ...good, authDomain: 'reader-123.firebaseapp.com' }).length === 1, 'a sign-in address that is not the reader\'s own: not ready');
  check(notReady({ ...good, authDomain: 'Reader.Fair-Copy.app ' }).length === 0, 'the same address in other letters: ready');
  // It reads the real files (whatever Grant has done so far: never a pin on the repository's state).
  const today = notReady({ config: JSON.parse(read('config/orgs/reader.json')), privacy: read('src/reader/readerPrivacy.ts'), authDomain: '' });
  check(today.some(t => /AUTH_DOMAIN/.test(t)), 'it reads the repository\'s own files');

  const known = Object.values(JSON.parse(read('.firebaserc')).projects);
  const key = p => JSON.stringify({ project_id: p, client_email: `deploy@${p}.iam.gserviceaccount.com` });
  check(wrongProject({ projectId: 'fair-copy-reader', key: key('fair-copy-reader'), known }).length === 0, 'the reader\'s own project with its own key: may publish');
  check(wrongProject({ projectId: '', key: '', known }).length === 1, 'no project yet: not set up');
  for (const p of ['nwsa-hub', 'aisymphony-hub', 'asyo-hub-demo']) check(wrongProject({ projectId: p, key: key(p), known }).length === 1, `the ${p} project is refused`);
  check(wrongProject({ projectId: 'fair-copy-reader', key: key('nwsa-hub'), known }).length === 1, 'another project\'s key is refused');
  check(wrongProject({ projectId: 'fair-copy-reader', key: 'not json', known }).length === 1 && wrongProject({ projectId: 'fair-copy-reader', key: '{}', known }).length === 1, 'a key that is not a key is refused');

  const wf = read('.github/workflows/deploy-reader.yml');
  const deploy = wf.slice(wf.indexOf('\n  deploy:'));
  check(/\n  ready:[\s\S]*?run: node scripts\/reader-ready\.mjs\n/.test(wf) && /BY_HAND: \$\{\{ github\.event_name == 'workflow_dispatch' \}\}/.test(wf), 'the workflow asks this script first, and says whether it was started by hand');
  check(/\n  rules-checks:\n    needs: ready\n    if: needs\.ready\.outputs\.go == 'true'\n    uses: \.\/\.github\/workflows\/rules-checks\.yml\n/.test(wf), 'the reader\'s rules and functions are proven before a publish');
  check(/\n  deploy:\n    needs: \[ready, rules-checks\]\n    if: needs\.ready\.outputs\.go == 'true'\n/.test(wf), 'nothing is published unless this script said go');
  check(!/continue-on-error/.test(wf) && (deploy.match(/^ +if: .*$/gm) ?? []).join('|') === "    if: needs.ready.outputs.go == 'true'|        if: always()", 'no step of the publish may be skipped or allowed to fail');
  check(/uses: \.\/\.github\/actions\/self-checks\n/.test(deploy) && /run: node scripts\/csp\.selfcheck\.mjs\n/.test(deploy) && deploy.indexOf('self-checks') < deploy.indexOf('deploy --config'), 'every self-check and the built site\'s check run before it publishes');
  check(/missing="\$missing READER_OWNER_EMAIL"/.test(deploy), 'the owner\'s address is required');
  check(/deploy --config firebase\.reader\.json --project "\$PROJECT_ID" --non-interactive --force\n/.test(wf) && !/firebase\.json|firebase\.aiso\.json|AISO_|NWSA|asyo/i.test(wf.replace(/firebase\.reader\.json|d5nf9kcskk-byte\/nwsa-music-hub/g, '')),
    'it publishes only with the reader\'s own config, to the reader\'s own project, with none of the school\'s or AISO\'s settings');
  check(/READER_PROJECT: \$\{\{ secrets\.READER_FIREBASE_PROJECT_ID \}\}/.test(wf), 'firebase.reader.json\'s guard is given the reader\'s project to compare');
  check(!/echo[^\n]*(\$\{\{ secrets\.|\$OWNER|\$KEY)/.test(wf) && !/cat [^\n]*sa\.json/.test(wf) && !/set -x/.test(wf), 'no secret is printed');
  check(/trap 'rm -f "\$RUNNER_TEMP\/reader-sa\.json" functions\/\.env\.\*' EXIT/.test(deploy) && /if: always\(\)\s*\n\s*run: rm -f "\$RUNNER_TEMP\/reader-sa\.json" functions\/\.env\.\*/.test(wf), 'the key and the owner\'s address leave the runner, whatever happened');

  const fb = JSON.parse(read('firebase.reader.json'));
  const guard = 'test -n "$READER_PROJECT" && test "$GCLOUD_PROJECT" = "$READER_PROJECT"';
  check(['firestore', 'storage', 'functions', 'hosting'].every(t => fb[t]?.predeploy?.[0] === guard), 'every part goes only to the reader\'s project');
  check(fb.hosting?.public === 'dist' && fb.hosting.rewrites?.length === 1 && fb.hosting.rewrites[0].regex === '^/[^.]*$' && fb.hosting.rewrites[0].destination === '/index.html',
    'the site is served from Firebase Hosting: every page address to the app, a missing file is not');
  const cache = src => fb.hosting.headers.find(h => (h.source ?? h.regex) === src)?.headers?.find(x => x.key === 'Cache-Control')?.value;
  check(cache('^/[^.]*$') === 'no-cache' && cache('/sw.js') === 'no-cache' && cache('/index.html') === 'no-cache' && /immutable/.test(cache('/assets/**') ?? ''), 'pages are asked for fresh, built files kept');
  check(/navigateFallbackDenylist: \[[^\n]*\.\.\.\(STANDALONE \? \[\/\^\\\/__\\\/\/\] : \[\]\)\]/.test(read('vite.config.ts')),
    'the reader\'s service worker leaves Firebase\'s sign-in pages (/__/) to the server');
  console.log(failed ? `\nreader-ready self-check: ${failed} failed` : 'reader-ready self-check OK');
  process.exit(failed ? 1 : 0);
}

const env = process.env;
const byHand = env.BY_HAND === 'true';
const say = line => console.log(byHand ? `::error::${line}` : line);
const answer = go => { if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `go=${go}\n`); };

if (byHand && env.GITHUB_REF !== 'refs/heads/main') {
  console.log('::error::The reader is published from main only.');
  answer(false);
  process.exit(1);
}
const known = Object.values(JSON.parse(read('.firebaserc')).projects);
const problems = [
  ...wrongProject({ projectId: env.PROJECT_ID ?? '', key: env.KEY ?? '', known }),
];
if (problems.length === 0) problems.push(...notReady({ config: JSON.parse(read('config/orgs/reader.json')), privacy: read('src/reader/readerPrivacy.ts'), authDomain: env.AUTH_DOMAIN ?? '' }));
if (problems.length) {
  for (const p of problems) say(p);
  console.log('Nothing was published. Grant\'s steps are in docs/fair-copy/reader-standalone.md.');
  answer(false);
  process.exit(byHand ? 1 : 0);
}
console.log(`The reader is ready to publish, as ${JSON.parse(env.KEY).client_email ?? 'the key\'s account'}.`);
answer(true);
