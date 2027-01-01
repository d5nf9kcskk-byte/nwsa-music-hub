#!/usr/bin/env node
/**
 * aiso-console-settings.mjs: the Firebase and Google Cloud console settings
 * of the `aisymphony-hub` project, read and (only when named) set from the
 * *AISO console settings* workflow. Decided by Grant, 2026-12-11, in the
 * pre-invitation decisions (numbers below are his).
 *
 * PREVIEW (the default) reads every setting and prints its state; it changes
 * no setting, and its one write is the Owner's report (field `preview`, below).
 * APPLY sets only the numbers given (`APPLY="5 10 11"`), and only these can
 * be set:
 *
 *   1  reCAPTCHA protection for email/password sign-in, in AUDIT (watch only).
 *      Google documents this as an Identity Platform feature, so it is set
 *      ONLY on a project already on Identity Platform; on plain Firebase
 *      Authentication it is refused and nothing changes (upgrading needs
 *      Grant's yes). AUDIT never refuses a sign-in: the Hub never calls
 *      initializeRecaptchaConfig, so the web SDK sends sign-ins without a
 *      token and the server, in AUDIT, accepts them. It never downgrades
 *      ENFORCE.
 *   2  Email enumeration protection. The player sign-in screen shows ONE
 *      message for every refusal but throttling and the network, and the
 *      Hub never asks Firebase for sign-in methods or changes an address
 *      from the browser, so the generic error codes change nothing it shows.
 *   3  Password policy: at least MIN_PASSWORD_LENGTH characters, enforced.
 *      Every player password is set by the passwordSetup function through
 *      the Admin SDK, which already requires the same length, and the
 *      browser never sets one. A stricter length is kept. "Force upgrade on
 *      sign-in" is always written OFF, even when it was on: the player
 *      sign-in screen cannot show a forced change, so it would lock players
 *      out. A live policy with any rule beyond a length (a character class,
 *      a lower maximum, a second version) is refused, never replaced.
 *   5  `localhost` taken off the authorized sign-in domains (the rest kept,
 *      in order). Emulators ignore the list.
 *  10  Firestore TTL on `expireAt` for `mail` (30 days), `memberMailQueue`
 *      and its `to` rows (90 days), the day's mail count `memberMailCaps`
 *      (3 days), a YouTube search's answer `youtubeSearches` (1 day) and its
 *      day's counts `youtubeUse` (2 days), and the two-hour stamps `officeAlerts` and `contractMail`
 *      (a day). The functions write those dates as
 *      Timestamps; TTL deletes nothing that has no date. TTL on the group
 *      `to` reaches EVERY subcollection named `to`; the only one in this
 *      project is `memberMailQueue/{id}/to` (written by memberMessages.ts,
 *      read by useOffice.ts), and the self-check fails if another appears.
 *  11  A Storage lifecycle rule: objects under `exports/` (the after-concert
 *      copies) are deleted 4 years after they are written.
 *
 * Read only:
 *   4  Client sign-up. NOT settable: a staff member's FIRST Google sign-in
 *      makes their account in the browser (signInWithPopup), and
 *      `disabledUserSignup` refuses that for every method, so a new staff
 *      member could never sign in, and nor could anyone whose account the
 *      Google tie has to make again. The self-check fails if 4 is made
 *      settable while AuthGate still signs staff in that way.
 *   6  App Check: each service's enforcement, and the share of requests in
 *      the last APP_CHECK_DAYS days that carried a valid token.
 *   7  Who holds Owner and Editor on the project, and every user-managed
 *      service-account key (this run's own key is marked).
 *   8  AISO_DEPLOY_KEY: GitHub's own greeting for the key names the one
 *      repository a deploy key opens, or the account for a personal key.
 *   9  Not touched. The Trigger Email extension has no secret field for the
 *      SMTP login (only the password is a secret, and it already is), so it
 *      cannot move without reconfiguring the extension by hand.
 *  13  Each workbook in `sheetLinks`: its owner and who can edit it, read
 *      as the functions' account (the account the workbook is shared with).
 *
 * THE LOG IS PUBLIC. Every line goes through say(), which refuses a line
 * holding an address or anything shaped like a key id or a sheet id. Error
 * bodies are never printed (Google's can name the caller): a status number
 * and Google's one-word reason only. Names, addresses, key ids and sheet
 * ids go to `serverConfig/consoleSettings`, which no browser can write and
 * only the Owner can read (Firebase console, Firestore, serverConfig). A
 * preview writes its field `preview` and an apply its field `apply`, each
 * replaced whole, so a preview never overwrites the record of an apply.
 *
 * Exits 1 when a number asked for was not set, including when the part
 * holding it could not be read. FIREBASE_STORAGE_BUCKET must be one of the
 * project's two default buckets, or 11 is not read.
 *
 * A setting the key may not read or write says which role it needs.
 *
 * Env: FIREBASE_SERVICE_ACCOUNT_JSON (AISO's key; the project must be
 *      aisymphony-hub and EXPECT_PROJECT must say so), APPLY,
 *      FIREBASE_STORAGE_BUCKET, AISO_DEPLOY_KEY.
 *   node scripts/aiso-console-settings.mjs --selfcheck   (no credentials)
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSign } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { projectMismatch } from './lib/hubTool.mjs';
import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH } from '../src/shared/passwordSetupLink.ts';

export const PROJECT = 'aisymphony-hub';
export const SETTABLE = [1, 2, 3, 5, 10, 11];
export const TTL_GROUPS = ['mail', 'memberMailQueue', 'to', 'memberMailCaps', 'officeAlerts', 'contractMail', 'youtubeSearches', 'youtubeUse', 'history'];
export const EXPORTS_AGE_DAYS = 1461; // 4 years, one leap day included
export const APP_CHECK_DAYS = 7;
const CLOUD = 'https://www.googleapis.com/auth/cloud-platform';
const DRIVE = 'https://www.googleapis.com/auth/drive.metadata.readonly';

/** The role each part needs, named when Google refuses it. */
export const NEEDS = {
  auth: 'Firebase Authentication Admin',
  appCheck: 'Firebase App Check Viewer and Monitoring Viewer',
  iam: 'Security Reviewer',
  ttl: 'Cloud Datastore Index Admin',
  storage: 'Storage Admin',
  sheets: 'Service Account Token Creator on the functions account, and the Google Drive API turned on',
  usage: 'Service Usage Viewer',
};

/** A line may be printed only if it holds no address and no id-shaped run. */
export const safeLine = line => typeof line === 'string' && !line.includes('@') && !/[A-Za-z0-9_-]{25,}/.test(line);

export function say(line, out = console.log) {
  if (!safeLine(line)) throw new Error('refused to print a line that could hold an address or an id');
  out(line);
}

/** The numbers to set, or null when the text names anything else. Blank = []. */
export function parseApply(text) {
  const words = String(text ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (words.some(w => !/^\d+$/.test(w) || !SETTABLE.includes(Number(w)))) return null;
  return [...new Set(words.map(Number))].sort((a, b) => a - b);
}

/**
 * Any rule in the live password policy beyond a minimum length: a character
 * class, a second policy version, or a maximum below the Hub's own. 3 refuses
 * rather than replace one.
 */
export function policyExtras(p = {}) {
  const versions = p.passwordPolicyVersions ?? [];
  const opts = versions[0]?.customStrengthOptions ?? {};
  const extras = Object.keys(opts).filter(k => k !== 'minPasswordLength' && k !== 'maxPasswordLength' && opts[k]);
  if (Number.isInteger(opts.maxPasswordLength) && opts.maxPasswordLength < MAX_PASSWORD_LENGTH) extras.push('maxPasswordLength');
  if (versions.length > 1) extras.push('passwordPolicyVersions');
  return extras;
}

/**
 * What to send to set auth setting n (1, 2, 3 or 5), given the live config:
 * null = already so; a string = refused, and why; else { mask, body }.
 */
export function authPlan(n, cfg) {
  if (n === 1) {
    const s = cfg.recaptchaConfig?.emailPasswordEnforcementState;
    if (s === 'AUDIT' || s === 'ENFORCE') return null;
    if (cfg.subtype !== 'IDENTITY_PLATFORM') return 'needs Identity Platform, which this project is not on. Upgrading needs Grant\'s yes';
    return { mask: 'recaptchaConfig.emailPasswordEnforcementState', body: { recaptchaConfig: { emailPasswordEnforcementState: 'AUDIT' } } };
  }
  if (n === 2) {
    if (cfg.emailPrivacyConfig?.enableImprovedEmailPrivacy === true) return null;
    return { mask: 'emailPrivacyConfig.enableImprovedEmailPrivacy', body: { emailPrivacyConfig: { enableImprovedEmailPrivacy: true } } };
  }
  if (n === 3) {
    const p = cfg.passwordPolicyConfig ?? {};
    const opts = p.passwordPolicyVersions?.[0]?.customStrengthOptions ?? {};
    const min = opts.minPasswordLength ?? 0;
    if (policyExtras(p).length) return 'the live policy asks for more than a minimum length; change it by hand in the console, or clear the extra rules first';
    if (p.passwordPolicyEnforcementState === 'ENFORCE' && min >= MIN_PASSWORD_LENGTH && p.forceUpgradeOnSignin !== true) return null;
    // forceUpgradeOnSignin is always false: a forced change at sign-in is a
    // step the player sign-in screen cannot show, so it would lock players out.
    const keep = Number.isInteger(opts.maxPasswordLength) ? { maxPasswordLength: opts.maxPasswordLength } : {};
    return {
      mask: 'passwordPolicyConfig',
      body: { passwordPolicyConfig: {
        passwordPolicyEnforcementState: 'ENFORCE',
        forceUpgradeOnSignin: false,
        passwordPolicyVersions: [{ customStrengthOptions: { ...keep, minPasswordLength: Math.max(min, MIN_PASSWORD_LENGTH) } }],
      } },
    };
  }
  if (n === 5) {
    const domains = cfg.authorizedDomains ?? [];
    if (!domains.includes('localhost')) return null;
    return { mask: 'authorizedDomains', body: { authorizedDomains: domains.filter(d => d !== 'localhost') } };
  }
  return 'not an auth setting';
}

/** The auth settings as printable words. Never a domain name, never an id. */
export function authLines(cfg) {
  const rc = cfg.recaptchaConfig?.emailPasswordEnforcementState;
  const pp = cfg.passwordPolicyConfig ?? {};
  const min = pp.passwordPolicyVersions?.[0]?.customStrengthOptions?.minPasswordLength;
  const domains = cfg.authorizedDomains ?? [];
  return [
    `Sign-in service: ${cfg.subtype === 'IDENTITY_PLATFORM' ? 'Identity Platform' : cfg.subtype === 'FIREBASE_AUTH' ? 'Firebase Authentication (not upgraded)' : 'not reported'}`,
    `1: reCAPTCHA for email sign-in: ${rc === 'AUDIT' || rc === 'ENFORCE' ? rc : 'OFF'}`,
    `2: email enumeration protection: ${cfg.emailPrivacyConfig?.enableImprovedEmailPrivacy === true ? 'ON' : 'OFF'}`,
    `3: password policy: ${pp.passwordPolicyEnforcementState === 'ENFORCE' ? 'ENFORCED' : 'OFF'}, minimum ${Number.isInteger(min) ? min : 'not set'}, force change at sign-in ${pp.forceUpgradeOnSignin === true ? 'ON' : 'OFF'}, other rules ${policyExtras(pp).length ? 'SET' : 'none'}`,
    `4: new accounts made in the browser: ${cfg.client?.permissions?.disabledUserSignup === true ? 'REFUSED' : 'ALLOWED'} (read only: a first staff sign-in needs it allowed)`,
    `5: authorized domains: ${domains.length}, localhost ${domains.includes('localhost') ? 'LISTED' : 'not listed'}`,
  ];
}

/** A refused read fails the run when it covers a number the run was asked to set. */
export const failsRequest = (covers, apply) => covers.some(n => apply.includes(n));

/** The report field this run writes: a preview never replaces what an apply recorded. */
export const reportField = apply => (apply.length ? 'apply' : 'preview');

/** Only this project's own two default buckets: the name comes from a secret. */
export const bucketOk = b => b === `${PROJECT}.appspot.com` || b === `${PROJECT}.firebasestorage.app`;

/** TTL on `expireAt` for one collection group: null = already on. */
export const ttlPlan = field => (field?.ttlConfig ? null : { mask: 'ttlConfig', body: { ttlConfig: {} } });

/** The bucket's lifecycle with the exports rule in it, or null when it already is. Other rules are kept. */
export function lifecyclePlan(rules = []) {
  const ours = r => r?.action?.type === 'Delete'
    && Array.isArray(r.condition?.matchesPrefix) && r.condition.matchesPrefix.length === 1 && r.condition.matchesPrefix[0] === 'exports/';
  const mine = rules.filter(ours);
  const exact = r => r.condition.age === EXPORTS_AGE_DAYS && Object.keys(r.condition).length === 2;
  if (mine.length === 1 && exact(mine[0])) return null;
  return { lifecycle: { rule: [
    ...rules.filter(r => !ours(r)),
    { action: { type: 'Delete' }, condition: { age: EXPORTS_AGE_DAYS, matchesPrefix: ['exports/'] } },
  ] } };
}

/** App Check verifications per service: { total, verified }. */
export function appCheckShares(series = []) {
  const out = {};
  for (const s of series) {
    const svc = s.resource?.labels?.service_id ?? 'unknown';
    const n = (s.points ?? []).reduce((a, p) => a + Number(p.value?.int64Value ?? 0), 0);
    out[svc] ??= { total: 0, verified: 0 };
    out[svc].total += n;
    if (s.metric?.labels?.security === 'VALID') out[svc].verified += n;
  }
  return out;
}

/** Members of one role, counted by kind. */
export function roleMembers(policy, role) {
  const members = [...new Set((policy?.bindings ?? []).filter(b => b.role === role).flatMap(b => b.members ?? []))];
  const kind = p => members.filter(m => m.startsWith(p)).length;
  return { members, people: kind('user:'), groups: kind('group:'), accounts: kind('serviceAccount:'), other: members.length - kind('user:') - kind('group:') - kind('serviceAccount:') };
}

/** A workbook's sharing: owners and editors by address, and any link that opens it. */
export function sheetSharing(perms = []) {
  const live = perms.filter(p => !p.deleted);
  const who = p => p.emailAddress ?? p.domain ?? p.type;
  return {
    owners: live.filter(p => p.role === 'owner').map(who),
    editors: live.filter(p => ['writer', 'fileOrganizer', 'organizer'].includes(p.role)).map(who),
    linkEdits: live.some(p => (p.type === 'anyone' || p.type === 'domain') && p.role !== 'reader' && p.role !== 'commenter'),
    linkReads: live.some(p => p.type === 'anyone' || p.type === 'domain'),
  };
}

/** What GitHub's SSH greeting says the deploy key opens. */
export function deployKeyScope(greeting, repo) {
  const m = /Hi ([^!\s]+)! You've successfully authenticated/.exec(greeting ?? '');
  if (!m) return 'no-auth';
  if (!m[1].includes('/')) return 'account';
  return m[1].toLowerCase() === String(repo).toLowerCase() ? 'site-repo' : 'other-repo';
}

export const DEPLOY_KEY_WORDS = {
  'site-repo': '8: AISO_DEPLOY_KEY is a deploy key for the AISO site repository only',
  'other-repo': '8: WARNING: AISO_DEPLOY_KEY is a deploy key for a different repository',
  account: '8: WARNING: AISO_DEPLOY_KEY is a personal key: it opens every repository of the account',
  'no-auth': '8: AISO_DEPLOY_KEY did not sign in to GitHub',
};

/** Google's one-word reason for a refusal, or nothing. Never the message. */
export function reasonOf(body) {
  const e = body?.error ?? {};
  const words = [e.status, ...(e.details ?? []).map(d => d?.reason), ...(e.errors ?? []).map(d => d?.reason)];
  const w = words.find(x => typeof x === 'string' && /^[A-Za-z_]{2,24}$/.test(x));
  return w ? ` ${w}` : '';
}

if (process.argv.includes('--selfcheck')) {
  const failures = [];
  const check = (ok, label) => { if (!ok) failures.push(label); };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  check(eq(parseApply(''), []) && eq(parseApply('  '), []) && eq(parseApply(undefined), []), 'blank is a preview');
  check(eq(parseApply('11 5, 10 5'), [5, 10, 11]), 'numbers are read, de-duplicated and ordered');
  check(parseApply('4') === null && parseApply('1 4') === null, '4 (sign-up off) is refused');
  for (const n of [6, 7, 8, 9, 12, 13]) check(parseApply(String(n)) === null, `${n} is refused (read only)`);
  check(parseApply('5x') === null && parseApply('all') === null && parseApply('-5') === null, 'anything but plain numbers is refused');

  const ip = { subtype: 'IDENTITY_PLATFORM' };
  const fb = { subtype: 'FIREBASE_AUTH' };
  check(eq(authPlan(1, ip).body, { recaptchaConfig: { emailPasswordEnforcementState: 'AUDIT' } }), '1 sets AUDIT on Identity Platform');
  check(typeof authPlan(1, fb) === 'string' && typeof authPlan(1, {}) === 'string', '1 is refused on plain Firebase Authentication, or when the tier is not reported');
  check(authPlan(1, { ...ip, recaptchaConfig: { emailPasswordEnforcementState: 'ENFORCE' } }) === null, '1 never downgrades ENFORCE');
  check(authPlan(1, { ...fb, recaptchaConfig: { emailPasswordEnforcementState: 'AUDIT' } }) === null, '1 already in AUDIT is left alone');
  check(authPlan(2, { emailPrivacyConfig: { enableImprovedEmailPrivacy: true } }) === null && authPlan(2, {}).mask === 'emailPrivacyConfig.enableImprovedEmailPrivacy', '2 turns enumeration protection on, once');
  const enforced = { passwordPolicyConfig: { passwordPolicyEnforcementState: 'ENFORCE', passwordPolicyVersions: [{ customStrengthOptions: { minPasswordLength: 10 } }] } };
  check(authPlan(3, enforced) === null, '3 leaves an enforced minimum of 10 alone');
  const p3 = authPlan(3, {}).body.passwordPolicyConfig;
  check(p3.passwordPolicyEnforcementState === 'ENFORCE' && p3.passwordPolicyVersions[0].customStrengthOptions.minPasswordLength === MIN_PASSWORD_LENGTH && p3.forceUpgradeOnSignin === false, '3 enforces the Hub\'s own minimum and never forces a change at sign-in');
  check(MIN_PASSWORD_LENGTH === 10, '3 follows the Hub\'s 10-character rule');
  const stricter = authPlan(3, { passwordPolicyConfig: { passwordPolicyEnforcementState: 'OFF', passwordPolicyVersions: [{ customStrengthOptions: { minPasswordLength: 14, maxPasswordLength: 4096 } }] } }).body.passwordPolicyConfig;
  check(eq(stricter.passwordPolicyVersions[0].customStrengthOptions, { maxPasswordLength: 4096, minPasswordLength: 14 }), '3 keeps a stricter length and a maximum the Hub allows');
  const forced = authPlan(3, { passwordPolicyConfig: { ...enforced.passwordPolicyConfig, forceUpgradeOnSignin: true } });
  check(forced !== null && typeof forced === 'object' && forced.body.passwordPolicyConfig.forceUpgradeOnSignin === false, '3 turns a forced change at sign-in OFF, even under an enforced minimum');
  const policyWith = o => ({ passwordPolicyConfig: { passwordPolicyEnforcementState: 'ENFORCE', passwordPolicyVersions: [{ customStrengthOptions: { minPasswordLength: 10, ...o } }] } });
  check(typeof authPlan(3, policyWith({ containsNumericCharacter: true })) === 'string' && typeof authPlan(3, policyWith({ containsNonAlphanumericCharacter: true })) === 'string', '3 refuses a policy with a character rule');
  check(typeof authPlan(3, policyWith({ maxPasswordLength: 64 })) === 'string' && authPlan(3, policyWith({ maxPasswordLength: 200 })) === null, '3 refuses a maximum below the Hub\'s own, and accepts one at it');
  check(typeof authPlan(3, { passwordPolicyConfig: { passwordPolicyVersions: [{ customStrengthOptions: { minPasswordLength: 10 } }, { customStrengthOptions: {} }] } }) === 'string', '3 refuses a second policy version');
  check(authLines(policyWith({ containsUppercaseCharacter: true }))[3].endsWith('other rules SET') && authLines(enforced)[3].endsWith('other rules none'), '3 says when the live policy has other rules');
  check(eq(authPlan(5, { authorizedDomains: ['a.example', 'localhost', 'b.example'] }).body, { authorizedDomains: ['a.example', 'b.example'] }), '5 takes off localhost only, the rest kept in order');
  check(authPlan(5, { authorizedDomains: ['a.example'] }) === null, '5 with no localhost changes nothing');
  check(authLines({ authorizedDomains: ['app.aisymphonyorchestra.org', 'localhost'] }).every(safeLine) && !authLines({ authorizedDomains: ['app.aisymphonyorchestra.org'] }).join(' ').includes('aisymphony'), 'the auth lines name no domain');

  // A refused read fails the run when it held a number asked for; the report has two fields; the bucket is checked.
  check(failsRequest([1, 2, 3, 5], [3]) && failsRequest([10], [5, 10]) && !failsRequest([11], []) && !failsRequest([], [1, 2, 3]), 'a refused read fails the run only when it covers a number asked for');
  check(reportField([]) === 'preview' && reportField([5]) === 'apply', 'a preview and an apply write different fields');
  check(bucketOk('aisymphony-hub.appspot.com') && bucketOk('aisymphony-hub.firebasestorage.app') && !bucketOk('nwsa-hub.firebasestorage.app') && !bucketOk('aisymphony-hub.evil.example') && !bucketOk(''), '11 reads only this project\'s two default buckets');
  check(ttlPlan({}).mask === 'ttlConfig' && ttlPlan(undefined) !== null && ttlPlan({ ttlConfig: { state: 'ACTIVE' } }) === null && ttlPlan({ ttlConfig: { state: 'CREATING' } }) === null, '10 asks for TTL only where there is none');
  const other = { action: { type: 'SetStorageClass', storageClass: 'COLDLINE' }, condition: { age: 30 } };
  const added = lifecyclePlan([other]).lifecycle.rule;
  check(added.length === 2 && eq(added[0], other) && eq(added[1], { action: { type: 'Delete' }, condition: { age: 1461, matchesPrefix: ['exports/'] } }), '11 adds the exports rule and keeps the others');
  check(lifecyclePlan(added) === null, '11 twice changes nothing');
  const old = { action: { type: 'Delete' }, condition: { age: 30, matchesPrefix: ['exports/'] } };
  check(eq(lifecyclePlan([old, other]).lifecycle.rule.map(r => r.condition.age), [30, 1461]) && lifecyclePlan([old]).lifecycle.rule.length === 1, '11 replaces an older exports rule rather than adding a second');
  check(lifecyclePlan(undefined).lifecycle.rule.length === 1, '11 on a bucket with no rules');

  const shares = appCheckShares([
    { resource: { labels: { service_id: 'firestore.googleapis.com' } }, metric: { labels: { security: 'VALID' } }, points: [{ value: { int64Value: '90' } }, { value: { int64Value: '7' } }] },
    { resource: { labels: { service_id: 'firestore.googleapis.com' } }, metric: { labels: { security: 'MISSING_UNKNOWN_ORIGIN' } }, points: [{ value: { int64Value: '3' } }] },
    { resource: { labels: { service_id: 'firebasestorage.googleapis.com' } }, metric: { labels: { security: 'INVALID' } }, points: [{ value: { int64Value: '2' } }] },
  ]);
  check(eq(shares, { 'firestore.googleapis.com': { total: 100, verified: 97 }, 'firebasestorage.googleapis.com': { total: 2, verified: 0 } }), '6 counts only VALID as verified');

  const policy = { bindings: [
    { role: 'roles/owner', members: ['user:a@x.example', 'serviceAccount:s@x.example'] },
    { role: 'roles/owner', members: ['user:a@x.example', 'group:g@x.example'], condition: { title: 't' } },
    { role: 'roles/editor', members: ['serviceAccount:e@x.example', 'deleted:user:d@x.example'] },
  ] };
  const owners = roleMembers(policy, 'roles/owner');
  check(owners.members.length === 3 && owners.people === 1 && owners.groups === 1 && owners.accounts === 1, '7 counts each owner once, by kind');
  check(roleMembers(policy, 'roles/editor').other === 1, '7 counts a deleted member as other');

  const sh = sheetSharing([
    { role: 'owner', type: 'user', emailAddress: 'm@x.example' },
    { role: 'writer', type: 'user', emailAddress: 'w@x.example' },
    { role: 'writer', type: 'user', emailAddress: 'gone@x.example', deleted: true },
    { role: 'reader', type: 'anyone' },
  ]);
  check(eq(sh.owners, ['m@x.example']) && eq(sh.editors, ['w@x.example']) && !sh.linkEdits && sh.linkReads, '13 reads owners, editors and link sharing');
  check(sheetSharing([{ role: 'writer', type: 'domain', domain: 'x.example' }]).linkEdits, '13 flags a domain or link that can edit');

  check(deployKeyScope("Hi d5nf9kcskk-byte/aiso-music-hub! You've successfully authenticated, but GitHub does not provide shell access.", 'd5nf9kcskk-byte/aiso-music-hub') === 'site-repo', '8 knows a deploy key for the site repository');
  check(deployKeyScope("Hi d5nf9kcskk-byte! You've successfully authenticated, but GitHub does not provide shell access.", 'd5nf9kcskk-byte/aiso-music-hub') === 'account', '8 knows a personal key');
  check(deployKeyScope("Hi someone/else! You've successfully authenticated", 'd5nf9kcskk-byte/aiso-music-hub') === 'other-repo', '8 knows another repository');
  check(deployKeyScope('git@github.com: Permission denied (publickey).', 'x/y') === 'no-auth', '8 knows a refusal');

  check(reasonOf({ error: { status: 'PERMISSION_DENIED', message: 'Permission denied for someone@x.example' } }) === ' PERMISSION_DENIED', 'a refusal prints its one word, never its message');
  check(reasonOf({ error: { message: 'CONFIGURATION_NOT_FOUND' } }) === '' && reasonOf(null) === '', 'no word, nothing printed');
  check(reasonOf({ error: { errors: [{ reason: 'accessNotConfigured' }] } }) === ' accessNotConfigured', 'a disabled API says so');

  // The quiet log.
  check(safeLine('3: password policy: ENFORCED, minimum 10') && safeLine('6: Firestore: 97.0% of 1,234 verified (firestore.googleapis.com)'), 'ordinary lines print');
  check(!safeLine('owner user:grant@x.example') && !safeLine('key 0123456789abcdef0123456789abcdef01234567') && !safeLine('sheet 1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd'), 'an address, a key id or a sheet id does not');
  let refused = false;
  try { say('a@b', () => {}); } catch { refused = true; }
  check(refused, 'say() throws rather than print an address');

  const src = readFileSync(new URL(import.meta.url), 'utf8');
  const live = src.slice(src.lastIndexOf('// ── The real run'));
  check(!/console\./.test(live), 'the real run prints only through say()');
  // A fixed line that say() would refuse turns into the one-line error at run time: catch it here.
  const fixedText = [...live.matchAll(/\b(?:say|stop)\((['`])([^'`]*)\1/g)].map(m => m[2].replace(/\$\{[^}]*\}/g, 'x'));
  const fixedBad = fixedText.filter(t => !safeLine(t));
  check(fixedText.length > 10 && !fixedBad.length, `every fixed line the real run prints passes say() (${fixedBad.join(' | ')})`);
  check(!/\.message\b|\.stack\b/.test(live), 'the real run never reads an error message');
  check(/refused\('1 to 5', authRes, 'auth', \[1, 2, 3, 5\]\)/.test(live) && /refused\(`10 \(\$\{group\}\)`, f, 'ttl', \[10\]\)/.test(live) && /refused\('11', lc, 'storage', \[11\]\)/.test(live), 'each refused read names the numbers it holds');
  check(/const refused = [^]*?if \(failsRequest\(covers, apply\)\) writeFailed = true;/.test(live), 'a refused read of a number asked for fails the run');
  check(/const field = reportField\(apply\);\n\s*await db\.doc\('serverConfig\/consoleSettings'\)\.set\(\{ \[field\]: report \}, \{ mergeFields: \[field\] \}\);/.test(live) && (live.match(/\.set\(/g) ?? []).length === 1, 'the report replaces only its own field, and is the run\'s one Firestore write');
  check(/const lc = bucketOk\(bucket\) \? await google\(B\) : null;/.test(live), '11 reads no bucket it has not checked');
  check(/for \(const ev of \['uncaughtException', 'unhandledRejection'\]\) \{\n\s*process\.on\(ev, \(\) => stop\('[^'$]*'\)\);/.test(live),'an error the run did not expect prints one fixed line, not its text');

  // 4 stays out while staff sign in by making their account in the browser.
  const gate = readFileSync(new URL('../src/director/components/AuthGate.tsx', import.meta.url), 'utf8');
  check(!SETTABLE.includes(4) || !/signInWithPopup\(auth, googleProvider\(\)\)/.test(gate), '4 is not settable while a first staff sign-in makes its account in the browser');

  // 2: the player screen leans on no code enumeration protection hides.
  const member = readFileSync(new URL('../src/director/components/MemberSignIn.tsx', import.meta.url), 'utf8');
  const branches = [...member.matchAll(/code === '(auth\/[a-z-]+)'/g)].map(m => m[1]).sort();
  check(eq(branches, ['auth/network-request-failed', 'auth/too-many-requests']), '2: the player sign-in reads only throttling and network errors; every other refusal is one message');
  const { readdirSync, statSync } = await import('node:fs');
  const walkAll = d => readdirSync(d).flatMap(f => { const p = join(d, f); return f === 'node_modules' ? [] : statSync(p).isDirectory() ? walkAll(p) : /\.(tsx?|mjs|js)$/.test(f) ? [p] : []; });
  const walk = d => walkAll(d).filter(f => /\.tsx?$/.test(f));
  const srcDir = new URL('../src', import.meta.url).pathname;
  const client = walk(srcDir).filter(f => !f.includes('selfcheck')).map(f => readFileSync(f, 'utf8')).join('\n');
  check(!/fetchSignInMethodsForEmail|verifyBeforeUpdateEmail|\bupdateEmail\(/.test(client), '2: the browser never asks for sign-in methods or changes an address');
  // 1: AUDIT stays harmless only while the browser never preloads reCAPTCHA for sign-in.
  check(!/initializeRecaptchaConfig/.test(client), '1: the browser never calls initializeRecaptchaConfig');
  // 3: the browser never sets a password.
  check(!/createUserWithEmailAndPassword|updatePassword\(|confirmPasswordReset|sendPasswordResetEmail/.test(client), '3: the browser never sets or resets a password');

  // 10: TTL acts only on a Timestamp; the functions write Dates there.
  const mail = readFileSync(new URL('../functions/src/memberMail.ts', import.meta.url), 'utf8');
  const msgs = readFileSync(new URL('../functions/src/memberMessages.ts', import.meta.url), 'utf8');
  check(/MAIL_TTL_MS = 30 \* 86_400_000/.test(mail) && /RECORD_TTL_MS = 90 \* 86_400_000/.test(mail), '10: mail lives 30 days, broadcast records 90');
  // 10: TTL on the group `to` reaches every subcollection named `to`. There is one.
  const code = [new URL('../functions/src', import.meta.url).pathname, srcDir, new URL('.', import.meta.url).pathname]
    .flatMap(d => walkAll(d)).filter(f => !/selfcheck|emulator|aiso-console-settings/.test(f));
  const toUsers = code.filter(f => /collection\(\s*'to'\s*\)|collection\([^)]*,\s*'to'\s*\)|\/to\/\$\{/.test(readFileSync(f, 'utf8'))).map(f => f.split('/').pop()).sort();
  check(eq(toUsers, ['memberMessages.ts', 'useOffice.ts']), `10: the only \`to\` subcollection is memberMailQueue's (${toUsers.join(', ')})`);
  // 10: the day's mail count and the two-hour stamps are dated too, so TTL takes them as well.
  const store = readFileSync(new URL('../functions/src/passwordSetupStore.ts', import.meta.url), 'utf8');
  check(['memberMailCaps', 'officeAlerts', 'contractMail'].every(g => TTL_GROUPS.includes(g))
    && /tx\.set\(ref, \{ count: next, expireAt: expireIn\(/.test(msgs) && /tx\.set\(a\.stampRef, \{ at: a\.now, expireAt: expireIn\(/.test(msgs)
    && msgs.includes('stampRef: sick ? null : db.doc(`officeAlerts/${personnelId}`)') && msgs.includes('stampRef: db.doc(`contractMail/${contractId}`)')
    && /tx\.set\(capRef, \{ count: next, expireAt: new Date\(/.test(store), '10: TTL covers the day\'s mail count and the office and contract email stamps, which carry expireAt as a date');
  const tube = readFileSync(new URL('../functions/src/youtubeSearch.ts', import.meta.url), 'utf8');
  check(['youtubeSearches', 'youtubeUse'].every(g => TTL_GROUPS.includes(g) && tube.includes(g)) && (tube.match(/expireAt: new Date\(now \+ (2 \* )?DAY_MS\)/g) ?? []).length === 3,
    '10: TTL covers the YouTube answers and the day\'s counts, which carry expireAt as a date');
  check(/const expireIn = \(ms: number\) => new Date\(/.test(msgs) && /batch\.create\(ref\.collection\('to'\)\.doc\([^)]*\), \{[^}]*expireAt \}/.test(msgs) && /expireAt: new Date\(now \+ MAIL_TTL_MS\)/.test(mail), '10: expireAt is written as a date on mail, queue and to rows');

  // The workflow: main only, AISO's key only, the input never in a shell line.
  const wf = readFileSync(new URL('../.github/workflows/aiso-console-settings.yml', import.meta.url), 'utf8');
  const first = wf.split(/\n\s*- name: /)[1] ?? '';
  check(first.startsWith('Run from main only') && first.includes('[ "$GITHUB_REF" != "refs/heads/main" ]') && /\n\s*exit 1\n/.test(first), 'the workflow refuses to run from anything but main');
  check(/EXPECT_PROJECT: aisymphony-hub/.test(wf) && /secrets\.AISO_SERVICE_ACCOUNT_JSON/.test(wf) && !/secrets\.FIREBASE_SERVICE_ACCOUNT_JSON/.test(wf), 'the workflow uses AISO\'s key, with EXPECT_PROJECT');
  check(/\n\s+- run: npm ci\n/.test(wf) && !/npm install/.test(wf), 'the workflow installs from the lockfile, never an unpinned package');
  check((wf.match(/\$\{\{\s*(inputs|github\.event\.inputs)\./g) ?? []).length === 1 && /\n\s+APPLY: \$\{\{ inputs\.apply \}\}\n/.test(wf), 'the choice reaches the script through env only');

  for (const f of failures) console.error(`  ✗ ${f}`);
  console.log(failures.length ? `aiso-console-settings self-check: ${failures.length} failure(s)` : 'aiso-console-settings self-check: ok');
  process.exit(failures.length ? 1 : 0);
}

// ── The real run ────────────────────────────────────────────────────────────
// Every line goes through say(). Exits 1 only when the run cannot start, or
// a setting it was asked to set could not be set.
const stop = text => { say(text); process.exit(1); };
for (const ev of ['uncaughtException', 'unhandledRejection']) {
  process.on(ev, () => stop('The run stopped on an error. Its text is not printed here: the log is public.'));
}

let account;
try { account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
catch { stop('The service account key is not set, or is not valid JSON. Nothing was read.'); }
const wrongProject = projectMismatch(account, PROJECT);
if (wrongProject) stop(wrongProject);
if (process.env.EXPECT_PROJECT !== PROJECT) stop('EXPECT_PROJECT must be aisymphony-hub. Nothing was read.');
const apply = parseApply(process.env.APPLY);
if (!apply) stop(`Only these can be set: ${SETTABLE.join(' ')}. 4, 6, 7, 8, 9 and 13 are read only here. Nothing was read.`);
say(apply.length ? `Setting: ${apply.join(' ')}. Reading everything else.` : 'Preview: reading only.');

async function tokenFor(scope, who = account) {
  const now = Math.floor(Date.now() / 1000);
  const part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: who.client_email, scope, aud: who.token_uri, iat: now, exp: now + 3600 })}`;
  const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(who.private_key, 'base64url')}`;
  const r = await fetch(who.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) stop(`Google refused this key a token (HTTP ${r.status}). Nothing was read.`);
  return (await r.json()).access_token;
}

const cloud = await tokenFor(CLOUD);
/** One Google call: { ok, status, body, why }, never throws for a refusal. */
async function google(url, { method = 'GET', body, token = cloud } = {}) {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const parsed = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, body: parsed, why: r.ok ? '' : `HTTP ${r.status}${reasonOf(parsed)}` };
}
const report = { at: Date.now(), applied: apply, results: {} };
let writeFailed = false;
/** A part Google would not read. It fails the run when it covers a number asked for. */
const refused = (label, res, part, covers = []) => {
  say(`${label}: not read (${res.why}). The key needs ${NEEDS[part]}.`);
  for (const n of covers.filter(x => apply.includes(x))) report.results[n] = `not read: ${res.why}`;
  if (failsRequest(covers, apply)) writeFailed = true;
};
const wrote = (n, res, done) => {
  report.results[n] = res.ok ? 'set' : res.why;
  if (res.ok) say(`${n}: ${done}`);
  else { writeFailed = true; say(`${n}: NOT set (${res.why}).`); }
};

// 1 to 5: the sign-in service's own settings.
const AUTH = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`;
const authRes = await google(AUTH);
if (!authRes.ok) refused('1 to 5', authRes, 'auth', [1, 2, 3, 5]);
else {
  for (const line of authLines(authRes.body)) say(line);
  report.auth = { subtype: authRes.body.subtype ?? null, authorizedDomains: authRes.body.authorizedDomains ?? [] };
  for (const n of apply.filter(x => x <= 5)) {
    const plan = authPlan(n, authRes.body);
    if (plan === null) { say(`${n}: already so, nothing changed`); report.results[n] = 'already'; }
    else if (typeof plan === 'string') { say(`${n}: NOT set: ${plan}.`); report.results[n] = plan; writeFailed = true; }
    else wrote(n, await google(`${AUTH}?updateMask=${plan.mask}`, { method: 'PATCH', body: plan.body }), 'set');
  }
}
if (apply.includes(1) || apply.includes(2) || apply.includes(3) || apply.includes(5)) {
  const after = await google(AUTH);
  if (after.ok) { say('After:'); for (const line of authLines(after.body)) say(line); }
}

// 6: App Check, read only.
const NAMES = { 'firestore.googleapis.com': 'Firestore', 'firebasestorage.googleapis.com': 'Storage', 'identitytoolkit.googleapis.com': 'Sign-in', 'oauth2.googleapis.com': 'Google sign-in tokens' };
const svcs = await google(`https://firebaseappcheck.googleapis.com/v1/projects/${PROJECT}/services`);
const end = new Date();
const start = new Date(end.getTime() - APP_CHECK_DAYS * 86_400_000);
const series = [];
let pageToken = '';
let metricsRes;
do {
  const q = new URLSearchParams({
    filter: 'metric.type="firebaseappcheck.googleapis.com/services/verification_count"',
    'interval.startTime': start.toISOString(), 'interval.endTime': end.toISOString(),
    'aggregation.alignmentPeriod': `${APP_CHECK_DAYS * 86_400}s`, 'aggregation.perSeriesAligner': 'ALIGN_SUM',
    'aggregation.crossSeriesReducer': 'REDUCE_SUM', ...(pageToken ? { pageToken } : {}),
  });
  q.append('aggregation.groupByFields', 'resource.labels.service_id');
  q.append('aggregation.groupByFields', 'metric.labels.security');
  metricsRes = await google(`https://monitoring.googleapis.com/v3/projects/${PROJECT}/timeSeries?${q}`);
  series.push(...(metricsRes.body?.timeSeries ?? []));
  pageToken = metricsRes.ok ? metricsRes.body?.nextPageToken ?? '' : '';
} while (pageToken);
if (!svcs.ok) refused('6 (enforcement)', svcs, 'appCheck');
if (!metricsRes.ok) refused('6 (requests)', metricsRes, 'appCheck');
if (svcs.ok || metricsRes.ok) {
  const modes = Object.fromEntries((svcs.body?.services ?? []).map(s => [String(s.name).split('/').pop(), s.enforcementMode ?? 'OFF']));
  const shares = appCheckShares(series);
  report.appCheck = { modes, shares, days: APP_CHECK_DAYS };
  for (const id of [...new Set([...Object.keys(modes), ...Object.keys(shares)])].sort()) {
    const s = shares[id];
    const share = s?.total ? `${(100 * s.verified / s.total).toFixed(1)}% of ${s.total.toLocaleString('en-US')} requests verified in ${APP_CHECK_DAYS} days` : `no requests counted in ${APP_CHECK_DAYS} days`;
    say(`6: ${NAMES[id] ?? id}: enforcement ${modes[id] ?? 'not reported'}; ${share}`);
  }
}

// 7: who holds Owner and Editor, and the keys. Counts here, names for the Owner.
const iam = await google(`https://cloudresourcemanager.googleapis.com/v1/projects/${PROJECT}:getIamPolicy`, { method: 'POST', body: {} });
if (!iam.ok) refused('7 (Owners and Editors)', iam, 'iam');
else {
  const owners = roleMembers(iam.body, 'roles/owner');
  const editors = roleMembers(iam.body, 'roles/editor');
  report.iam = { owners: owners.members, editors: editors.members };
  for (const [label, r] of [['Owners', owners], ['Editors', editors]]) {
    say(`7: ${label}: ${r.members.length} (people ${r.people}, groups ${r.groups}, service accounts ${r.accounts}, other ${r.other})`);
  }
}
const accounts = [];
let accRes;
pageToken = '';
do {
  accRes = await google(`https://iam.googleapis.com/v1/projects/${PROJECT}/serviceAccounts?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
  accounts.push(...(accRes.body?.accounts ?? []));
  pageToken = accRes.ok ? accRes.body?.nextPageToken ?? '' : '';
} while (pageToken);
if (!accRes.ok) refused('7 (keys)', accRes, 'iam');
else {
  const keys = [];
  let unread = 0;
  for (const a of accounts) {
    const k = await google(`https://iam.googleapis.com/v1/${a.name}/keys?keyTypes=USER_MANAGED`);
    if (!k.ok) { unread++; continue; }
    for (const key of k.body?.keys ?? []) {
      const keyId = String(key.name).split('/').pop();
      keys.push({ account: a.email, keyId, created: key.validAfterTime ?? null, expires: key.validBeforeTime ?? null, disabled: key.disabled === true, thisRun: keyId === account.private_key_id });
    }
  }
  report.keys = keys;
  const mine = keys.filter(k => k.thisRun).length;
  say(`7: service accounts: ${accounts.length}; user-managed keys: ${keys.length}, of them this run's own: ${mine}, others to review: ${keys.length - mine}${unread ? `; accounts not read: ${unread}` : ''}`);
}

// 8: the deploy key, from GitHub's own greeting.
const deployKey = process.env.AISO_DEPLOY_KEY ?? '';
if (!deployKey.trim()) say('8: no AISO_DEPLOY_KEY was given to this run');
else {
  const siteRepo = /external_repository:\s*(\S+)/.exec(readFileSync(new URL('../.github/workflows/deploy-aiso.yml', import.meta.url), 'utf8'))?.[1] ?? '';
  const dir = mkdtempSync(join(tmpdir(), 'aiso-key-'));
  try {
    writeFileSync(join(dir, 'key'), deployKey.endsWith('\n') ? deployKey : `${deployKey}\n`, { mode: 0o600 });
    const ssh = spawnSync('ssh', ['-i', join(dir, 'key'), '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new',
      '-o', `UserKnownHostsFile=${join(dir, 'known_hosts')}`, '-T', 'git@github.com'], { encoding: 'utf8', timeout: 30_000 });
    const scope = deployKeyScope(`${ssh.stdout ?? ''}\n${ssh.stderr ?? ''}`, siteRepo);
    report.deployKey = scope;
    say(DEPLOY_KEY_WORDS[scope]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// 9: never touched here.
say('9: not changed here: the mail extension has no secret field for the SMTP login; it changes only by reconfiguring the extension by hand');

// 14: the API player phone alerts are sent through, read only.
const fcm = await google(`https://serviceusage.googleapis.com/v1/projects/${PROJECT}/services/fcm.googleapis.com`);
if (!fcm.ok) refused('14', fcm, 'usage');
else say(`14: phone alert sending (Firebase Cloud Messaging API V1): ${fcm.body?.state === 'ENABLED' ? 'ON' : 'OFF'}`);

// 10: TTL on expireAt.
for (const group of TTL_GROUPS) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/collectionGroups/${group}/fields/expireAt`;
  const f = await google(url);
  if (!f.ok && f.status !== 404) { refused(`10 (${group})`, f, 'ttl', [10]); continue; }
  const state = f.ok ? f.body?.ttlConfig?.state ?? 'none' : 'none';
  say(`10: TTL on ${group}.expireAt: ${state}`);
  report[`ttl_${group}`] = state;
  if (apply.includes(10)) {
    const plan = ttlPlan(f.ok ? f.body : null);
    if (plan === null) say(`10: ${group} already has it, nothing changed`);
    else wrote(`10 (${group})`, await google(`${url}?updateMask=${plan.mask}`, { method: 'PATCH', body: plan.body }), 'turning on (Google takes a few minutes)');
  }
}

// 11: the exports lifecycle rule.
const bucket = process.env.FIREBASE_STORAGE_BUCKET || `${PROJECT}.firebasestorage.app`;
const B = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}?fields=lifecycle`;
const lc = bucketOk(bucket) ? await google(B) : null;
if (!lc) {
  say('11: not read: the bucket named by FIREBASE_STORAGE_BUCKET is not one of the two default buckets of this project');
  if (apply.includes(11)) { writeFailed = true; report.results[11] = 'bucket refused'; }
} else if (!lc.ok) refused('11', lc, 'storage', [11]);
else {
  const rules = lc.body?.lifecycle?.rule ?? [];
  const plan = lifecyclePlan(rules);
  say(`11: lifecycle rules: ${rules.length}; exports deleted after 4 years: ${plan === null ? 'yes' : 'no'}`);
  if (apply.includes(11)) {
    if (plan === null) say('11: already so, nothing changed');
    else wrote(11, await google(B, { method: 'PATCH', body: plan }), `set (lifecycle rules now: ${plan.lifecycle.rule.length})`);
  }
}

// 13: who can edit each linked workbook, read as the functions' account.
const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(account) });
const db = getFirestore();
const workbooks = [...new Set((await db.collection('sheetLinks').get()).docs.map(d => d.get('spreadsheetId')).filter(x => typeof x === 'string' && x))];
if (!workbooks.length) say('13: no workbook is linked');
else {
  const runtime = `${PROJECT}@appspot.gserviceaccount.com`;
  const minted = await google(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${runtime}:generateAccessToken`, { method: 'POST', body: { scope: [DRIVE] } });
  const drive = minted.ok ? minted.body.accessToken : await tokenFor(DRIVE);
  report.workbooks = [];
  report.sheetsReadAs = minted.ok ? 'the functions account' : 'the admin key';
  for (const [i, id] of workbooks.entries()) {
    const file = await google(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=name&supportsAllDrives=true`, { token: drive });
    const perms = await google(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/permissions?fields=permissions(role,type,emailAddress,domain,deleted)&supportsAllDrives=true`, { token: drive });
    if (!perms.ok) { refused(`13 (workbook ${i + 1})`, perms, 'sheets'); report.workbooks.push({ spreadsheetId: id, read: perms.why }); continue; }
    const s = sheetSharing(perms.body?.permissions);
    report.workbooks.push({ spreadsheetId: id, name: file.body?.name ?? null, ...s });
    say(`13: workbook ${i + 1}: owners ${s.owners.length}, editors ${s.editors.length}${s.linkEdits ? '; WARNING: a link or a whole domain can edit it' : s.linkReads ? '; a link or a whole domain can open it' : '; no link sharing'}`);
  }
}

// For the Owner only: serverConfig is read by the Owner and written by no browser.
// A preview writes its own field and an apply its own, each replaced whole.
const field = reportField(apply);
await db.doc('serverConfig/consoleSettings').set({ [field]: report }, { mergeFields: [field] });
say(`Done. Names, addresses and key ids are in serverConfig/consoleSettings, field "${field}", for the Owner.`);
if (writeFailed) process.exit(1);
