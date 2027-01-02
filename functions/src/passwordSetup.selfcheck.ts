/**
 * Setting or resetting a password (#password-sign-in, #member-sign-in): one
 * implementation for two kinds of entry, a personnel org's players
 * (`entries: 'member'`, personnelIndex.ts) and the school's staff
 * (`entries: 'staff'`, index.ts, switched off). Run:
 *   node --experimental-strip-types functions/src/passwordSetup.selfcheck.ts
 *
 * Drives requestSetup / completeSetup with fakes and pins:
 *   • asking for a link changes NOTHING, answers the same whether or not
 *     the address is listed, and takes the same time; a listed address gets
 *     one emailed, the token stored only as a hash;
 *   • a link works once, for an hour, and only for a listed person;
 *   • the account is touched only at completion, and is always a fresh one;
 *     the only Google identity attached to it is the one the ENTRY names;
 *     a switched-off account is left off;
 *   • the record is written on an existing directors doc only, and the
 *     person is told by email that a password was set;
 *   • the limits, as numbers: per network address and per step, per inbox
 *     per hour and per day, a day's asking for everyone together, and the
 *     office's invitations; asking never retires an unused invitation and
 *     never touches the invitations' count or the broadcast cap;
 *   • the function is off until the org flag is on, wants App Check before
 *     it reads anything, counts callers by the address Google appended, logs
 *     nothing but an error code, takes a link inside a transaction, and the
 *     app sets no password itself and keeps none.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  ADDRESS_DAILY_LIMIT, ADDRESS_LIMIT, ASKED_DAILY_LIMIT, COMPLETE_CALLER_LIMIT, INVITE_LIFETIME_MS, INVITE_LIMIT, LINK_LIFETIME_MS, REQUEST_CALLER_LIMIT, STAFF_LINK_LIMIT,
  PHONES_LINE, REQUEST_FLOOR_MS, REQUEST_OP_BUDGET_MS, REQUEST_WORST_OPS, SETUP_MAIL_LINE, buildAskedCapMail, buildDoneMail, buildSetupMail, callerAddress, completeSetup, isInvite, limitKey, looksLikeEmail, mailOrg,
  mailRoom, ownerSendLink, staffSendLink, requestSetup, tokenId, type MailDoc, type MailOrg, type SetupDeps,
} from './passwordSetup.ts';
import type { AccountRecord } from './freshAccount.ts';
import type { Firestore } from 'firebase-admin/firestore';
import { servePart, MAX_PART_BYTES, assignChair, principalDesks } from './memberPart.ts';
import { partLockKey, replacePart, sha256Hex } from './partReplace.ts';
import { callRow, OFFICE_CALL_KEYS, REHEARSAL_KEYS, rehearsalSeat } from './officeCalls.ts';
import { addPart, partRole } from './partAdd.ts';
import { movedHolders } from './partRename.ts';
import type { EntryLock } from './entryLock.ts';
import { DAILY_CAP, MAIL_LINE } from './memberMail.ts';
import { rowId } from './memberRows.ts';
import { FIRST_SIGN_IN_PAGE, MIN_PASSWORD_LENGTH, PRIVACY_PATH, inAppBrowser, privacyLink, readSetupLink, setupLink } from '../../src/shared/passwordSetupLink.ts';

let failures = 0;
function check(cond: unknown, msg: string) {
  if (!cond) { failures++; console.error(`  ✗ ${msg}`); }
}

interface FakeUser extends AccountRecord { password?: string }
const PAT = 'pat@school.test';
const EXAMPLE_ORG: MailOrg = { appName: 'Example Hub', orgFullName: 'Example Orchestra', orgShortName: 'EX', hubAt: 'example.org/hub', contactEmail: 'office@example.org', privacyUrl: 'https://example.org/hub/privacy' };

/** Mails any harness sent without first taking a place on the day's count. Must stay 0. */
let unclaimedSends = 0;

function harness(opts: { users?: FakeUser[]; listed?: Record<string, Record<string, unknown>>; bindFails?: boolean; mailFails?: 'done'; busy?: () => boolean; usedToday?: number; entries?: 'member' | 'staff' } = {}) {
  const users = new Map((opts.users ?? []).map(u => [u.uid, u]));
  const directors = new Map(Object.entries(opts.listed ?? { [PAT]: { role: 'director' } }));
  const tokens = new Map<string, { email: string; expiresAt: number; invite?: true }>();
  const mails: MailDoc[] = [];
  const alerts = new Map<string, MailDoc>();
  const counts = new Map<string, number>();
  // The Hub's one daily mail count (memberMail.ts), as the store keeps it.
  const day = { used: opts.usedToday ?? 0, asked: 0, claims: 0 };
  const log: string[] = [];
  let clock = 1_700_000_000_500;
  let made = 0;
  let nextToken = 0;
  const byEmail = (email: string) => [...users.values()].find(u => u.email === email);
  const deps: SetupDeps = {
    ...(opts.entries ? { entries: opts.entries } : {}),
    auth: {
      async getUserByEmail(email) {
        const u = byEmail(email);
        if (!u) throw Object.assign(new Error('none'), { code: 'auth/user-not-found' });
        return u;
      },
      async createUser() {
        const u: FakeUser = { uid: `new-${++made}`, emailVerified: false, disabled: false, providerData: [] };
        users.set(u.uid, u);
        log.push(`create ${u.uid}`);
        return u;
      },
      async updateUser(uid, props) {
        const u = users.get(uid)!;
        if (props.providerToLink) {
          log.push(`link ${uid} ${props.providerToLink.uid}`);
          u.providerData.push(props.providerToLink);
        }
        if (props.providersToUnlink) {
          log.push(`unlink ${uid}`);
          u.providerData = u.providerData.filter(q => !props.providersToUnlink!.includes(q.providerId));
        }
        if (props.email) {
          if (byEmail(props.email)) throw Object.assign(new Error('exists'), { code: 'auth/email-already-exists' });
          log.push(`address ${uid}`);
          u.email = props.email;
          u.emailVerified = props.emailVerified === true;
        }
        if (props.password) {
          u.password = props.password;
          u.providerData.push({ providerId: 'password', email: u.email });
        }
        return u;
      },
      async deleteUser(uid) {
        if (!users.delete(uid)) throw Object.assign(new Error('none'), { code: 'auth/user-not-found' });
        log.push(`delete ${uid}`);
      },
    },
    async lock(email, fn) {
      if (opts.busy?.()) throw Object.assign(new Error('busy'), { code: 'hub/busy' });
      log.push(`lock ${email}`);
      try { return await fn(); } finally { log.push(`unlock ${email}`); }
    },
    async getDirector(email) { log.push('read entry'); return directors.get(email); },
    async bind(email, uid, now) {
      log.push(`bind ${uid}`);
      const d = directors.get(email);
      if (!d || opts.bindFails) return false;
      d.boundUid = uid; d.boundAt = now; d.passwordSet = true;
      return true;
    },
    async saveToken(id, record) { tokens.set(id, record); },
    async retireTokens(email, keepInvites) { for (const [id, r] of tokens) if (r.email === email && !(keepInvites && isInvite(r, clock))) tokens.delete(id); },
    async peekToken(id) { const r = tokens.get(id); return r ? { email: r.email } : null; },
    async takeToken(id, now) {
      log.push('take link');
      const r = tokens.get(id);
      tokens.delete(id);
      return r && r.expiresAt > now ? { email: r.email } : null;
    },
    async sendMail(mail) {
      if (opts.mailFails === 'done' && /was just set/.test(mail.message.subject)) throw new Error('mail is down');
      if (day.claims <= mails.length) unclaimedSends++;
      mails.push(mail);
    },
    async takeMail(kind) {
      if (opts.entries === 'staff') { // the store's own line, pinned below
        const room = kind === 'notice' || await deps.allow(limitKey('all', `staff-${kind}`), STAFF_LINK_LIMIT.max, STAFF_LINK_LIMIT.windowMs);
        if (room) day.claims++;
        return room;
      }
      if (!mailRoom(kind, day.used, day.asked)) return false;
      day.used++; day.claims++;
      if (kind === 'asked') day.asked++;
      return true;
    },
    async alertOffice(mail, day) { if (!alerts.has(day)) alerts.set(day, mail); },
    async allow(key, max) {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n <= max;
    },
    newToken: () => `token-number-${++nextToken}-aaaaaaaaaaaaaaaaaaaa`,
    now: () => clock,
    async sleepUntil(ms) { log.push(`sleep ${ms - clock}`); clock = Math.max(clock, ms); },
    publicUrl: 'https://example.org/hub/',
    appName: 'Example Hub',
  };
  const authCalls = () => log.filter(l => /^(create|link|unlink|address|delete)/.test(l));
  const links = () => mails.filter(m => /choose your password|invited you/.test(m.message.subject));
  return { deps, users, byEmail, directors, tokens, mails, alerts, links, log, authCalls, day, advance: (ms: number) => { clock += ms; } };
}

const GOOD = 'a long enough password';
const google = (email: string, over: Partial<FakeUser> = {}): FakeUser => ({
  uid: `g-${email}`, email, emailVerified: true, disabled: false, providerData: [{ providerId: 'google.com', uid: `google-id-of-${email}`, email }], ...over,
});
const passwordOnly = (email: string, emailVerified: boolean): FakeUser => ({
  uid: `p-${email}`, email, emailVerified, disabled: false, password: 'someone chose this',
  providerData: [{ providerId: 'password', email }],
});

/** Ask for a link and hand back its token, as the inbox would. */
async function linkFor(h: ReturnType<typeof harness>, email: string, caller = '1.1.1.1') {
  await requestSetup(h.deps, email, caller);
  const mail = h.links()[h.links().length - 1];
  const href = mail.message.text.split('\n').find(l => l.startsWith('https://')) ?? '';
  return readSetupLink(href.slice(href.indexOf('#')))!.token;
}

// ── Asking for a link ───────────────────────────────────────────────────────
{
  const h = harness({ users: [google(PAT)] });
  check(await requestSetup(h.deps, 'stranger@elsewhere.test', '1.1.1.1') === 'ok', 'an unlisted address gets the same answer');
  check(h.mails.length === 0 && h.tokens.size === 0, 'and nothing is sent or stored for it');
  check(await requestSetup(h.deps, '  Pat@School.test ', '1.1.1.1') === 'ok', 'a listed address: ok (capitals and spaces do not matter)');
  check(h.mails.length === 1 && h.mails[0].to.length === 1 && h.mails[0].to[0] === PAT, 'one email, to that address only');
  const [id, record] = [...h.tokens.entries()][0];
  const token = readSetupLink(h.mails[0].message.text.slice(h.mails[0].message.text.indexOf('#')).split('\n')[0])!.token;
  check(id === tokenId(token) && id !== token && !JSON.stringify([...h.tokens]).includes(token), 'the token is stored only as its hash');
  check(record.email === PAT && record.expiresAt - LINK_LIFETIME_MS <= h.deps.now() && LINK_LIFETIME_MS === 60 * 60 * 1000, 'for that person, for one hour');
  check(h.authCalls().length === 0 && !h.log.some(l => l.startsWith('bind')), 'asking changes NOTHING: no account touched, nothing recorded');
  check(Object.keys(h.directors.get(PAT)!).join() === 'role', 'the directors doc is as it was');
  for (const bad of ['', 'not an email', 42, null, undefined, 'a@b', `${'x'.repeat(250)}@school.test`, 'a/b@school.test', 'pat@school.test/x']) {
    check(await requestSetup(h.deps, bad, '9.9.9.9') === 'ok', `a malformed address (${String(bad).slice(0, 16)}) gets the same answer`);
  }
  check(h.mails.length === 1, 'and sends nothing');
  check(!looksLikeEmail('a/b@school.test') && !looksLikeEmail('a@school.test/b') && looksLikeEmail('a.b+c@school.test'), 'an address with a slash in it is not an address');
}

// ── Every answer takes the same time ────────────────────────────────────────
{
  check(REQUEST_FLOOR_MS >= 500, 'the floor is long enough to hide the work behind it');
  const waits = async (h: ReturnType<typeof harness>, email: unknown, caller: string) => {
    const before = h.log.length;
    try { await requestSetup(h.deps, email, caller); } catch { /* the wait must happen all the same */ }
    return h.log.slice(before).filter(l => l.startsWith('sleep'));
  };
  const h = harness();
  const floor = `sleep ${REQUEST_FLOOR_MS}`;
  check((await waits(h, 'stranger@elsewhere.test', '1.1.1.1')).join() === floor, 'an unlisted address: held to the floor');
  check((await waits(h, PAT, '1.1.1.1')).join() === floor, 'a listed address: held to the same floor');
  check((await waits(h, 'not an email', '1.1.1.1')).join() === floor, 'a malformed address: the same');
  for (let i = 0; i < ADDRESS_LIMIT.max; i++) await requestSetup(h.deps, PAT, `10.0.0.${i}`);
  check((await waits(h, PAT, '1.1.1.2')).join() === floor, 'a listed address past its cap: the same');
  const busy = harness();
  for (let i = 0; i < REQUEST_CALLER_LIMIT.max; i++) await requestSetup(busy.deps, 'x@elsewhere.test', '7.7.7.7');
  check((await waits(busy, 'x@elsewhere.test', '7.7.7.7')).join() === floor, 'a caller past its cap: the same');
  const broken = harness();
  broken.deps.getDirector = async () => { throw new Error('the database is down'); };
  check((await waits(broken, PAT, '1.1.1.1')).join() === floor, 'an error on our side: the same');
}

// ── The floor is a budget above the slowest path ────────────────────────────
// Every round trip to the database or the mail queue takes a slow
// REQUEST_OP_BUDGET_MS here. Every path, the slowest included (a listed
// address that gets its link), must still answer at exactly the floor.
{
  check(REQUEST_OP_BUDGET_MS >= 250 && REQUEST_WORST_OPS * REQUEST_OP_BUDGET_MS <= REQUEST_FLOOR_MS,
    `the floor (${REQUEST_FLOOR_MS} ms) covers ${REQUEST_WORST_OPS} slow round trips of ${REQUEST_OP_BUDGET_MS} ms`);
  const slow = (h: ReturnType<typeof harness>) => {
    let ops = 0;
    const d = h.deps as unknown as Record<string, unknown>;
    for (const k of ['getDirector', 'allow', 'retireTokens', 'saveToken', 'sendMail', 'takeMail', 'alertOffice'] as const) {
      const real = d[k] as (...a: unknown[]) => Promise<unknown>;
      d[k] = async (...a: unknown[]) => { ops++; h.advance(REQUEST_OP_BUDGET_MS); return real(...a); };
    }
    return async (email: unknown, caller: string) => {
      ops = 0;
      const started = h.deps.now();
      try { await requestSetup(h.deps, email, caller); } catch { /* timed all the same */ }
      return { ops, took: h.deps.now() - started };
    };
  };
  const paths: [string, () => Promise<{ ops: number; took: number }>][] = [];
  const h = harness();
  const ask = slow(h);
  paths.push(['an unlisted address', () => ask('stranger@elsewhere.test', '1.1.1.1')]);
  paths.push(['a malformed address', () => ask('not an email', '1.1.1.1')]);
  paths.push(['a listed address that gets its link', () => ask(PAT, '1.1.1.3')]);
  const capped = harness();
  for (let i = 0; i < ADDRESS_LIMIT.max; i++) await requestSetup(capped.deps, PAT, `10.3.0.${i}`);
  const askCapped = slow(capped);
  paths.push(['a listed address past its own cap', () => askCapped(PAT, '1.1.1.4')]);
  const many: Record<string, Record<string, unknown>> = {};
  for (let i = 0; i <= ASKED_DAILY_LIMIT.max; i++) many[`q${i}@school.test`] = { role: 'director' };
  const full = harness({ listed: many });
  for (let i = 0; i < ASKED_DAILY_LIMIT.max; i++) await requestSetup(full.deps, `q${i}@school.test`, `10.4.${Math.floor(i / 20)}.${i % 20}`);
  const askFull = slow(full);
  paths.push(['a listed address on a day asking is used up (the office is told)', () => askFull(`q${ASKED_DAILY_LIMIT.max}@school.test`, '1.1.1.5')]);
  const askBusyDay = slow(harness({ usedToday: MAIL_LINE.broadcast }));
  paths.push(['a listed address on a day the broadcasts\' line is reached (the office is told)', () => askBusyDay(PAT, '1.1.1.6')]);
  let worst = 0;
  for (const [name, run] of paths) {
    const { ops, took } = await run();
    worst = Math.max(worst, ops);
    check(ops <= REQUEST_WORST_OPS && took === REQUEST_FLOOR_MS, `${name}: ${ops} round trips, answered at the floor (${took} ms)`);
  }
  check(worst === REQUEST_WORST_OPS, `REQUEST_WORST_OPS is the slowest path's count (${worst}), so a new round trip must raise it`);
}

// ── The link itself ─────────────────────────────────────────────────────────
{
  const link = setupLink('https://example.org/hub/', 'abc_DEF-123456789012345', 'pat+x@school.test');
  check(link.startsWith('https://example.org/hub/director#') && !link.split('#')[0].includes('abc_'), 'the token rides after the #, never in the path or query');
  // An invitation opens its own address (#first-sign-in); a link a person asks for keeps the one they know.
  const invitation = setupLink('https://example.org/hub/', 'abc_DEF-123456789012345', 'pat+x@school.test', true);
  check(FIRST_SIGN_IN_PAGE === 'first-sign-in.html' && invitation === link.replace('/director#', '/first-sign-in.html#'), 'an invitation opens /first-sign-in.html, a published address');
  const site = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  check(site('vite.config.ts').includes(String.raw`/\/[^/?]+\.[a-z0-9]+(\?|$)/i`) && /copyFileSync\(indexPath, resolve\(ROOT, 'dist', FIRST_SIGN_IN_PAGE\)\)/.test(site('vite.config.ts')) && site('vite.config.ts').includes('[FIRST_SIGN_IN_PAGE] : []'),
    'the build writes that page as a real file, never precached, and the service worker leaves addresses with a file ending to the network');
  check(site('src/main.tsx').includes(`path: '/${FIRST_SIGN_IN_PAGE}'`) && /if \(u\) navigate\(`\/director\$\{window\.location\.hash\}`, \{ replace: true \}\)/.test(site('src/director/PersonnelEntry.tsx')),
    'the site answers that address, and moves on to the ordinary page once signed in');
  const back = readSetupLink(new URL(link).hash);
  check(back?.token === 'abc_DEF-123456789012345' && back.email === 'pat+x@school.test', 'and the page reads the same link back');
  check(readSetupLink('') === null && readSetupLink('#setup=short') === null && readSetupLink('#setup=has spaces in it, quite long') === null, 'anything that is not a token is not a link');
  // Opened inside a mail or chat app's own browser: the sign-in screen says
  // which browser to open instead; never in Safari, Chrome or the Home Screen app.
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const DROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko)';
  const inApp = ([
    [`${IOS} Version/18.1 Mobile/15E148 Safari/604.1`, false, ''], // Safari
    [`${IOS} CriOS/131.0 Mobile/15E148 Safari/604.1`, false, ''], // Chrome on iPhone
    [`${IOS} Mobile/15E148`, true, ''], // the Home Screen app
    [`${IOS} Mobile/15E148`, false, 'Safari'], // an app's own web view
    [`${IOS} Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]`, false, 'Safari'],
    [`${IOS} GSA/350.0 Mobile/15E148 Safari/604.1`, false, 'Safari'], // the Google app
    [`${DROID} Chrome/131.0 Mobile Safari/537.36`, false, ''], // Chrome
    [`Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36`, false, 'Chrome'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', false, ''],
  ] as const).filter(([ua, standalone, want]) => inAppBrowser(ua, standalone) !== want);
  check(!inApp.length, `in-app browsers are named, real browsers are not (wrong: ${inApp.map(([ua]) => ua.slice(-40)).join(' | ')})`);
  const signInSrc = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../src/director/components/MemberSignIn.tsx'), 'utf8');
  check(/inAppBrowser\(navigator\.userAgent,/.test(signInSrc), 'the sign-in screen asks inAppBrowser()');
  const mail = buildSetupMail(PAT, link, EXAMPLE_ORG);
  check(mail.message.text.includes(link) && mail.message.html.includes('#setup=abc_DEF-123456789012345'), 'the email carries the link in both forms');
  check(/Nothing has changed/.test(mail.message.text), 'and says nothing has changed unless the link is used');
  check(!buildSetupMail('<b>x</b>@school.test', link, { ...EXAMPLE_ORG, appName: 'A & B' }).message.html.includes('<b>x</b>'), 'an address is escaped in the HTML');
  const done = buildDoneMail(PAT, EXAMPLE_ORG);
  check(done.to.join() === PAT && /was just set/.test(done.message.subject) && !/https?:|#setup/.test(done.message.text + done.message.html),
    'the notice that a password was set goes to that address and carries no link');
  check(/tell the office/.test(done.message.text), 'and says what to do if it was not them');
  const invite = buildSetupMail(PAT, link, EXAMPLE_ORG, true);
  for (const [name, m] of [['an invitation', invite], ['a reset', mail], ['the notice', done]] as const) {
    check(m.message.text.includes('example.org/hub') && m.message.html.includes('example.org/hub'), `${name} writes out where the Hub is, apart from any link`);
    check(m.message.text.endsWith('Questions? Just reply to this email.\nThe EX office') && m.message.html.endsWith('<p>Questions? Just reply to this email.<br>The EX office</p>')
      && m.replyTo === 'office@example.org', `${name} signs off as the office, and a reply goes to the office`);
  }
  check(/^The EX office invited you/.test(invite.message.subject) && invite.message.text.includes('The office of the Example Orchestra has invited you'),
    'an invitation says who it is from in the subject and the first line');
  check(/use Messages/.test(invite.message.text) && !/did not expect|ignore this/.test(invite.message.text), 'it says how to reach the office, and does not tell the player to ignore it');
  check(mailOrg({ appName: 'X', publicUrl: 'https://app.example.org/' }).hubAt === 'app.example.org', 'the address in the text is the link\'s own, with no scheme');
  // Which phones work (#23), in both emails a player sets a password from.
  check(/iOS 16\.4 or newer/.test(PHONES_LINE) && /Android/.test(PHONES_LINE) && /Chrome/.test(PHONES_LINE) && /update it first/.test(PHONES_LINE) && !/—|Home Screen/.test(PHONES_LINE),
    'the phone line names iOS 16.4, Android with Chrome, and asks an older phone to update first');
  check(invite.message.text.includes(PHONES_LINE) && mail.message.text.includes(PHONES_LINE) && !done.message.text.includes(PHONES_LINE),
    'the invitation and the asked-for link say which phones work; the notice does not');
  // What the Hub keeps about you (#player-privacy): linked from the invitation.
  check(mailOrg({ appName: 'X', publicUrl: 'https://app.example.org/' }).privacyUrl === 'https://app.example.org/privacy' && privacyLink('https://h/') === `https://h/${PRIVACY_PATH}`,
    'the privacy page\'s address is made from the Hub\'s own, by the one helper');
  check(invite.message.text.includes('What the Hub keeps about you: https://example.org/hub/privacy')
    && invite.message.html.includes('<a href="https://example.org/hub/privacy">What the Hub keeps about you</a>'),
    'the invitation links the privacy page in both forms');
  check(invite.message.text.split('\n').find(l => l.startsWith('https://'))?.includes('#setup=') && invite.message.text.match(/https:\S+/)?.[0].includes('#setup='),
    'and the first link in it is still the one-time link (what the inbox and the proofs read)');
  // A player unsure of the technology (#tech-averse): the road in as three steps right before the link,
  // paper and a person by reply, and the link drawn as a button (the privacy link stays a plain link).
  const it = invite.message.text;
  check(it.indexOf('1. Tap or click the link below.') > 0 && it.indexOf('3. Sign in with your email') < it.indexOf('#setup=')
    && it.indexOf('#setup=') < it.indexOf('would you rather have your music and contract on paper? Reply to this email.')
    && !/Reply to this email\. A person/.test(mail.message.text),
    'an invitation gives three numbered steps before the link and offers paper by reply; a reset does not');
  check(/<a href="https:\/\/example\.org\/hub\/[^"#]*#setup=[^"]+" style="display:inline-block;[^"]*">Choose my password<\/a>/.test(invite.message.html)
    && /<a href="[^"]*#setup=[^"]+" style="display:inline-block;/.test(mail.message.html),
    'the one-time link is a large button in both emails');
}
{
  // (#password-sign-in) The school's staff store: same steps, the Owner in place of an orchestra's office.
  const h = harness({ entries: 'staff' });
  check((await completeSetup(h.deps, await linkFor(h, PAT), GOOD, '1.1.1.1')).status === 'done' && h.mails.length === 2, 'a staff link completes the same way');
  const [asked, notice] = h.mails;
  check(/tell the Owner of the Hub/.test(notice.message.text), 'the notice tells staff to tell the Owner');
  for (const [name, m] of [['the link', asked], ['the notice', notice]] as const) {
    check(!/office|orchestra|player|iPhone/i.test(m.message.text + m.message.html) && m.replyTo === undefined && m.message.text.endsWith('Questions? Ask the Owner of the Hub.\nExample Hub'),
      `${name} to staff says nothing of a players' office, and promises no reply`);
  }
}

// ── A link works once, for an hour, for a listed person ─────────────────────
{
  const h = harness();
  const token = await linkFor(h, PAT);
  check((await completeSetup(h.deps, 'not-a-real-token-aaaaaaaaaaaa', GOOD, '1.1.1.1')).status === 'expired' && h.authCalls().length === 0, 'an unknown token: expired, nothing touched');
  check(h.tokens.size === 1, 'and a wrong guess does not use the real link up');
  for (const bad of [undefined, null, 7, '']) {
    check((await completeSetup(h.deps, bad, GOOD, '1.1.1.1')).status === 'expired', `a token of ${String(bad)}: expired`);
  }
  const done = await completeSetup(h.deps, token, GOOD, '2.2.2.2');
  check(done.status === 'done' && done.email === PAT, 'the real token completes');
  check((await completeSetup(h.deps, token, GOOD, '3.3.3.3')).status === 'expired', 'and never works a second time');

  const late = harness();
  const t2 = await linkFor(late, PAT);
  late.advance(LINK_LIFETIME_MS + 1);
  check((await completeSetup(late.deps, t2, GOOD, '1.1.1.1')).status === 'expired' && late.authCalls().length === 0, 'after an hour: expired, nothing touched');
  check(late.tokens.size === 0, 'and the dead link is gone');

  // Used up on first use, whether or not the rest succeeds.
  for (const [label, bad] of [
    ['a password under 10 characters', 'short'],
    ['a password over 200 characters', 'x'.repeat(201)],
    ['the email address as its own password', PAT],
    ['the email address with capitals and spaces', '  Pat@School.TEST '],
    ['a password that is not text', 1234567890123],
  ] as const) {
    const w = harness();
    const t = await linkFor(w, PAT);
    check((await completeSetup(w.deps, t, bad, '4.4.4.4')).status === 'weak' && w.authCalls().length === 0, `${label}: refused, no account touched`);
    check(w.tokens.size === 0 && (await completeSetup(w.deps, t, GOOD, '5.5.5.5')).status === 'expired', `${label}: and the link is used up all the same`);
  }

  // A newer link retires the ones before it.
  const two = harness();
  const first = await linkFor(two, PAT);
  const second = await linkFor(two, PAT, '6.6.6.6');
  check(two.tokens.size === 1 && first !== second, 'asking again leaves exactly one live link for the address');
  check((await completeSetup(two.deps, first, GOOD, '7.7.7.1')).status === 'expired' && two.authCalls().length === 0, 'the earlier email\'s link no longer works');
  check((await completeSetup(two.deps, second, GOOD, '7.7.7.2')).status === 'done', 'the newest email\'s link does');
  const others = harness({ listed: { [PAT]: { role: 'director' }, 'sam@school.test': { role: 'director' } } });
  const pats = await linkFor(others, PAT);
  await linkFor(others, 'sam@school.test');
  check((await completeSetup(others.deps, pats, GOOD, '7.7.7.3')).status === 'done', 'someone else asking for THEIR link retires nobody else\'s');
  check(others.directors.get('sam@school.test')!.boundUid === undefined, 'and a link sets a password for its own address only');

  // A link is not spent while the person's claim cannot be had.
  let claimBusy = true;
  const waiting = harness({ busy: () => claimBusy });
  const t4 = await linkFor(waiting, PAT);
  check((await completeSetup(waiting.deps, t4, GOOD, '1.1.1.1')).status === 'busy' && waiting.tokens.size === 1 && !waiting.log.includes('take link') && waiting.authCalls().length === 0,
    'while the person\'s claim is busy: "try again shortly", the link is not used up, nothing is touched');
  claimBusy = false;
  check((await completeSetup(waiting.deps, t4, GOOD, '1.1.1.1')).status === 'done', 'and the same link works once the claim is free');
  const ordered = harness();
  await completeSetup(ordered.deps, await linkFor(ordered, PAT), GOOD, '1.1.1.1');
  check(ordered.log.indexOf(`lock ${PAT}`) >= 0 && ordered.log.indexOf(`lock ${PAT}`) < ordered.log.indexOf('take link') && ordered.log.indexOf('take link') < ordered.log.indexOf(`unlock ${PAT}`),
    'the link is used up only once the claim is held');

  const gone = harness();
  const t3 = await linkFor(gone, PAT);
  gone.directors.delete(PAT);
  check((await completeSetup(gone.deps, t3, GOOD, '1.1.1.1')).status === 'expired' && gone.authCalls().length === 0, 'a person taken off the list meanwhile: expired, nothing touched');

  // A fault in the store never escapes: the function would answer it "bad
  // link" (400), and the page throws a bad link away.
  const down = new Error('store down');
  for (const step of ['allow', 'peekToken', 'takeToken'] as const) {
    const h = harness();
    const t = await linkFor(h, PAT);
    const real = h.deps[step];
    h.deps[step] = (async () => { throw down; }) as never;
    const r = await completeSetup(h.deps, t, GOOD, '1.1.1.1');
    h.deps[step] = real as never;
    check(r.status === 'busy' && h.tokens.size === 1, `a fault in ${step}, before the link is used up: "busy" (try again), and the link still works`);
    check((await completeSetup(h.deps, t, GOOD, '1.1.1.1')).status === 'done', `and the same link works once ${step} answers again`);
  }
  const after = harness();
  const t5 = await linkFor(after, PAT);
  after.deps.getDirector = async () => { throw down; };
  check((await completeSetup(after.deps, t5, GOOD, '1.1.1.1')).status === 'expired' && after.tokens.size === 0,
    'a fault after the link is used up: "expired", so the page offers a new one');
}

// ── The Owner sends one person a link ───────────────────────────────────────
{
  const h = harness();
  for (let i = 0; i < ADDRESS_DAILY_LIMIT.max + 2; i++) await requestSetup(h.deps, PAT, `10.3.0.${i}`);
  const before = h.links().length;
  check(before === ADDRESS_LIMIT.max, 'the inbox\'s own cap has been used up by people asking');
  check(await staffSendLink(h.deps, ` ${PAT.toUpperCase()} `) === 'sent' && h.links().length === before + 1, 'the Owner\'s link is sent all the same');
  const text = h.links()[h.links().length - 1].message.text;
  const token = readSetupLink(text.slice(text.indexOf('#')).split('\n')[0])!.token;
  check(h.tokens.size === 1 && h.authCalls().length === 0 && !h.log.some(l => l.startsWith('bind')), 'it is the one live link, and sending it changed nothing');
  check((await completeSetup(h.deps, token, GOOD, '1.1.1.1')).status === 'done', 'and it works like any other');
  check(await staffSendLink(h.deps, 'stranger@elsewhere.test') === 'not-listed' && await staffSendLink(h.deps, 'a/b@school.test') === 'not-listed' && await staffSendLink(h.deps, 42) === 'not-listed',
    'an address that is not listed gets nothing');
  const many: Record<string, Record<string, unknown>> = {};
  for (let i = 0; i < INVITE_LIMIT.max + 1; i++) many[`q${i}@school.test`] = { role: 'director' };
  const all = harness({ listed: many });
  let sent = 0;
  for (let i = 0; i < INVITE_LIMIT.max + 1; i++) if (await staffSendLink(all.deps, `q${i}@school.test`) === 'sent') sent++;
  check(sent === INVITE_LIMIT.max, 'the invitations\' own hourly cap applies to it');
}
{
  // (#password-sign-in) The school's Owner sends one staff member a link.
  const h = harness({ entries: 'staff' });
  for (let i = 0; i < ADDRESS_DAILY_LIMIT.max + 2; i++) await requestSetup(h.deps, PAT, `10.3.0.${i}`);
  const before = h.links().length;
  check(await ownerSendLink(h.deps, ` ${PAT.toUpperCase()} `) === 'sent' && h.links().length === before + 1, 'the Owner\'s staff link is sent past the inbox\'s own cap');
  check(h.tokens.size === 1 && h.authCalls().length === 0 && !h.log.some(l => l.startsWith('bind')), 'it is the one live link, and sending it changed nothing');
  const [rec] = [...h.tokens.values()];
  check(rec.expiresAt - h.deps.now() === LINK_LIFETIME_MS && !/invited/.test(h.links()[h.links().length - 1].message.subject), 'and it is an ordinary one-hour link, not an invitation');
  const text = h.links()[h.links().length - 1].message.text;
  const token = readSetupLink(text.slice(text.indexOf('#')).split('\n')[0])!.token;
  check((await completeSetup(h.deps, token, GOOD, '1.1.1.1')).status === 'done', 'and it works like any other');
  check(await ownerSendLink(h.deps, 'stranger@elsewhere.test') === 'not-listed' && await ownerSendLink(h.deps, 'a/b@school.test') === 'not-listed' && await ownerSendLink(h.deps, 42) === 'not-listed',
    'an address that is not listed gets nothing');
  const many: Record<string, Record<string, unknown>> = {};
  for (let i = 0; i < STAFF_LINK_LIMIT.max + 1; i++) many[`q${i}@school.test`] = { role: 'director' };
  // The school counts an address before it looks at the list; a player's asking keeps its own order.
  for (const [entries, want] of [['staff', 'req to day list'], ['member', 'req list']] as const) {
    const o = harness({ entries });
    const order: string[] = [];
    const { allow, getDirector } = o.deps;
    o.deps.allow = (key, ...rest) => { order.push(key === limitKey('req', '1.1.1.1') ? 'req' : key === limitKey('to', 'stranger@elsewhere.test') ? 'to' : 'day'); return allow(key, ...rest); };
    o.deps.getDirector = e => { order.push('list'); return getDirector(e); };
    check(await requestSetup(o.deps, 'stranger@elsewhere.test', '1.1.1.1') === 'ok' && order.join(' ') === want, `${entries}: an unlisted address goes through "${want}"`);
  }
  const all = harness({ listed: many, entries: 'staff' });
  let sent = 0;
  for (let i = 0; i < STAFF_LINK_LIMIT.max + 1; i++) if (await ownerSendLink(all.deps, `q${i}@school.test`) === 'sent') sent++;
  check(sent === STAFF_LINK_LIMIT.max, 'the Owner\'s sends have an hourly cap of their own');
  check(await requestSetup(all.deps, 'q0@school.test', '1.1.1.1') === 'ok' && all.links().length === sent + 1, 'and do not use up everyone\'s asking');
}

// ── Which account is recorded ───────────────────────────────────────────────
{
  // Nobody has ever signed in.
  const h = harness();
  await completeSetup(h.deps, await linkFor(h, PAT), GOOD, '1.1.1.1');
  const u = h.byEmail(PAT)!;
  const d = h.directors.get(PAT)!;
  check(u.password === GOOD && u.emailVerified, 'no account: one is made with the chosen password, verified by the link');
  check(d.boundUid === u.uid && d.passwordSet === true && d.boundAt === h.deps.now(), 'and recorded on the entry, with the password mark');
  check(u.providerData.every(p => p.providerId === 'password'), 'with no Google identity on it: the entry names none');
  const notice = h.mails[h.mails.length - 1];
  check(/was just set/.test(notice.message.subject) && notice.to.join() === PAT, 'and the person is told by email that a password was set');
  check(h.log.indexOf(`bind ${u.uid}`) < h.log.length && h.mails.indexOf(notice) === h.mails.length - 1, 'after the record is written');
}
{
  // Tied to Google: the entry's Google identity, and no other, is attached.
  const mine = google(PAT, { uid: 'bound-before' });
  const h = harness({ users: [mine], listed: { [PAT]: { role: 'director', googleSub: `google-id-of-${PAT}`, boundUid: 'bound-before', boundAt: 5 } } });
  await completeSetup(h.deps, await linkFor(h, PAT), GOOD, '1.1.1.1');
  const u = h.byEmail(PAT)!;
  const d = h.directors.get(PAT)!;
  check(u.uid !== mine.uid && h.log.includes(`delete ${mine.uid}`), 'the account that stood there is replaced by a fresh one (every older session on it ends)');
  const carried = u.providerData.filter(p => p.providerId === 'google.com');
  check(carried.length === 1 && carried[0].uid === `google-id-of-${PAT}` && carried[0].email === PAT, 'and the Google identity the entry names is attached to the fresh one');
  check(d.boundUid === u.uid && d.passwordSet === true && d.googleSub === `google-id-of-${PAT}`, 'the entry now names the fresh account, keeps its Google identity, and has the password mark');
  const order = [`lock ${PAT}`, `create ${u.uid}`, `link ${u.uid} placeholder-${u.uid}`, `unlink ${u.uid}`, `delete ${mine.uid}`, `address ${u.uid}`, `link ${u.uid} google-id-of-${PAT}`, `bind ${u.uid}`, `unlock ${PAT}`].map(s => h.log.indexOf(s));
  check(order.every(i => i >= 0) && order.join() === [...order].sort((a, b) => a - b).join(),
    'in this order, all under the person\'s claim: fresh account made, the attach step proven on it, only then the old account gone, the address moved, Google attached, recorded');
  const readAt = h.log.lastIndexOf('read entry');
  check(readAt > h.log.indexOf(`lock ${PAT}`) && readAt < h.log.indexOf(`create ${u.uid}`), 'and the entry is read under that claim, just before the account is made');
}
{
  // Tied to Google, but the account standing on the address has some OTHER
  // Google identity on it. That one is not carried over; the entry's is.
  const other = google(PAT, { providerData: [{ providerId: 'google.com', uid: 'google-id-of-someone-else', email: PAT }] });
  const h = harness({ users: [other], listed: { [PAT]: { role: 'director', googleSub: `google-id-of-${PAT}`, boundUid: 'x', boundAt: 5 } } });
  await completeSetup(h.deps, await linkFor(h, PAT), GOOD, '1.1.1.1');
  const ids = h.byEmail(PAT)!.providerData.filter(p => p.providerId === 'google.com').map(p => p.uid);
  check(ids.join() === `google-id-of-${PAT}`, 'a Google identity that merely sat on the old account is not carried over; the entry\'s own is attached');
}
for (const [label, existing] of [
  ['their own Google account, entry not tied yet', google(PAT)],
  ['a password-only account, unverified', passwordOnly(PAT, false)],
  ['a password-only account, verified', passwordOnly(PAT, true)],
  ['a Google identity whose own address is a different one', google(PAT, { providerData: [{ providerId: 'google.com', uid: 'g-x', email: 'other@gmail.test' }] })],
  ['an account with no provider at all', google(PAT, { providerData: [] })],
] as const) {
  const h = harness({ users: [existing] });
  const out = await completeSetup(h.deps, await linkFor(h, PAT), GOOD, '1.1.1.1');
  const u = h.byEmail(PAT)!;
  check(out.status === 'done' && u.uid !== existing.uid && h.log.includes(`delete ${existing.uid}`), `${label}: replaced by a fresh account`);
  check(u.password === GOOD && u.providerData.every(p => p.providerId === 'password'), `${label}: the fresh one carries only the chosen password (an entry that names no Google identity gets none)`);
  check(h.directors.get(PAT)!.boundUid === u.uid, `${label}: and it is the fresh one that is recorded`);
}
{
  // Switched off on purpose stays off.
  const off = google(PAT, { disabled: true });
  const h = harness({ users: [off] });
  const out = await completeSetup(h.deps, await linkFor(h, PAT), GOOD, '1.1.1.1');
  check(out.status === 'expired' && h.authCalls().length === 0 && h.byEmail(PAT) === off, 'a switched-off account is left exactly as it is');
  check(h.directors.get(PAT)!.boundUid === undefined, 'and nothing is recorded');
}
{
  const lost = harness({ bindFails: true });
  const out = await completeSetup(lost.deps, await linkFor(lost, PAT), GOOD, '1.1.1.1');
  check(out.status === 'expired' && !lost.mails.some(m => /was just set/.test(m.message.subject)), 'a directors doc that vanished before the record: expired, never created, and no notice sent');
  const quiet = harness({ mailFails: 'done' });
  check((await completeSetup(quiet.deps, await linkFor(quiet, PAT), GOOD, '1.1.1.1')).status === 'done', 'if the notice cannot be sent, the password still stands');
}

// ── The limits ──────────────────────────────────────────────────────────────
{
  check(JSON.stringify([REQUEST_CALLER_LIMIT, COMPLETE_CALLER_LIMIT, ADDRESS_LIMIT, ADDRESS_DAILY_LIMIT, ASKED_DAILY_LIMIT, INVITE_LIMIT])
    === JSON.stringify([{ max: 30, windowMs: 900000 }, { max: 30, windowMs: 900000 }, { max: 3, windowMs: 3600000 }, { max: 6, windowMs: 86400000 }, { max: 50, windowMs: 86400000 }, { max: 120, windowMs: 3600000 }]),
  'the limits are the agreed numbers (change them here on purpose, not by accident)');
  // The sending account's day (Brevo's free plan, 300 for every kind of mail
  // together): every email these steps send takes a place on the Hub's ONE
  // daily count (memberMail.ts) first, so the count can never pass it.
  // Invitations may use the whole day, "a password was just set" stops at the
  // office's line, and asking at the broadcasts', inside its own 50.
  check(DAILY_CAP === 300 && SETUP_MAIL_LINE.invite === DAILY_CAP && SETUP_MAIL_LINE.notice === MAIL_LINE.office && SETUP_MAIL_LINE.asked === MAIL_LINE.broadcast,
    'invitations, notices and asked-for links each stop at their line on the one 300-a-day count');
  check(ASKED_DAILY_LIMIT.max < MAIL_LINE.broadcast / 2, 'asking takes less than half of the broadcasts\' share of the day');
  check(mailRoom('invite', DAILY_CAP - 1, 0) && !mailRoom('invite', DAILY_CAP, 0), 'an invitation may take the last place of the day, and nothing passes it');
  check(mailRoom('invite', MAIL_LINE.office, 0) && !mailRoom('notice', MAIL_LINE.office, 0) && !mailRoom('asked', MAIL_LINE.broadcast, 0),
    'a day of broadcasts and alerts leaves invitations their room');
  check(!mailRoom('asked', 0, ASKED_DAILY_LIMIT.max) && mailRoom('asked', 0, ASKED_DAILY_LIMIT.max - 1), 'asking stops at its own 50 on a quiet day too');
  {
    const busy = harness({ usedToday: MAIL_LINE.office });
    check(await staffSendLink(busy.deps, PAT) === 'sent' && busy.links().length === 1, 'past every other kind\'s line, an invitation still goes');
    const full = harness();
    await staffSendLink(full.deps, PAT);
    full.day.used = DAILY_CAP;
    const before = JSON.stringify([...full.tokens]);
    check(await staffSendLink(full.deps, PAT) === 'full' && full.mails.length === 1 && JSON.stringify([...full.tokens]) === before,
      'with the day used up, an invitation says so, sends nothing and retires nothing: the last one still works');
    const quietDay = harness({ usedToday: MAIL_LINE.broadcast });
    check(await requestSetup(quietDay.deps, PAT, '1.1.1.1') === 'ok' && quietDay.mails.length === 0 && quietDay.tokens.size === 0 && quietDay.alerts.size === 1,
      'past the broadcasts\' line, asking sends nothing, stores nothing, answers the same, and the office is told');
    const noted = harness();
    const t = await linkFor(noted, PAT);
    noted.day.used = MAIL_LINE.office;
    check((await completeSetup(noted.deps, t, GOOD, '1.1.1.1')).status === 'done' && !noted.mails.some(m => /was just set/.test(m.message.subject)),
      'past the office\'s line, a password is still set; only its notice is left out');
  }
  check(JSON.stringify(STAFF_LINK_LIMIT) === JSON.stringify({ max: 60, windowMs: 3600000 }), 'the school\'s staff links stop at 60 an hour');

  const h = harness();
  for (let i = 0; i < ADDRESS_LIMIT.max; i++) await requestSetup(h.deps, PAT, `10.0.0.${i}`);
  check(h.links().length === ADDRESS_LIMIT.max, `${ADDRESS_LIMIT.max} links to one inbox in an hour are sent`);
  check(await requestSetup(h.deps, PAT, '10.0.9.9') === 'ok' && h.links().length === ADDRESS_LIMIT.max, 'the next is NOT sent, and the answer does not change');
  const newest = h.links()[h.links().length - 1].message.text;
  const live = readSetupLink(newest.slice(newest.indexOf('#')).split('\n')[0])!.token;
  check(h.tokens.size === 1 && (await completeSetup(h.deps, live, GOOD, '10.0.0.0')).status === 'done',
    'and the newest link in the inbox still works: past the cap nothing is retired, so nobody is locked out by someone else asking');

  // Per day: a fake counter that forgets the hourly key, as an hour passing would.
  const day = harness();
  const realAllow = day.deps.allow;
  const dayCounts = new Map<string, number>();
  day.deps.allow = async (key, max, windowMs) => {
    if (key.startsWith('to_')) return true; // the hourly window keeps reopening
    if (key.startsWith('day_')) { const n = (dayCounts.get(key) ?? 0) + 1; dayCounts.set(key, n); return n <= max; }
    return realAllow(key, max, windowMs);
  };
  for (let i = 0; i < ADDRESS_DAILY_LIMIT.max + 4; i++) await requestSetup(day.deps, PAT, `10.1.0.${i}`);
  check(day.links().length === ADDRESS_DAILY_LIMIT.max, `one inbox gets at most ${ADDRESS_DAILY_LIMIT.max} links in a day, however the hours fall`);

  // Everyone's asking together, in a day.
  const many: Record<string, Record<string, unknown>> = {};
  for (let i = 0; i < ASKED_DAILY_LIMIT.max + 5; i++) many[`p${i}@school.test`] = { role: 'director' };
  const all = harness({ listed: many });
  for (let i = 0; i < ASKED_DAILY_LIMIT.max + 5; i++) {
    check(await requestSetup(all.deps, `p${i}@school.test`, `10.2.${Math.floor(i / 20)}.${i % 20}`) === 'ok', `asking for address ${i} answers the same`);
  }
  check(all.links().length === ASKED_DAILY_LIMIT.max, `asking sends at most ${ASKED_DAILY_LIMIT.max} links a day, every address together`);
  const told = [...all.alerts.values()];
  check(told.length === 1 && told[0].to.join() === mailOrg(all.deps).contactEmail && /paused/.test(told[0].message.subject),
    'past it, the office is told once that day, at its own address, however many more ask');
  check(!told.some(m => /@school\.test/.test(m.message.text + m.message.html)), 'and the email names no address');
  const quiet = harness({ listed: many });
  for (let i = 0; i < ASKED_DAILY_LIMIT.max; i++) await requestSetup(quiet.deps, `p${i}@school.test`, `10.5.${Math.floor(i / 20)}.${i % 20}`);
  check(quiet.alerts.size === 0, 'and up to the cap the office hears nothing');
  check(buildAskedCapMail(mailOrg(all.deps)).message.text.includes('invitation'), 'the email tells the office to send an invitation instead');
  check(await staffSendLink(all.deps, 'p0@school.test') === 'sent' && all.links().length === ASKED_DAILY_LIMIT.max + 1,
    'and the office can still send an invitation: asking never counts against it');

  // Per caller, and separately for each step.
  const busy = harness();
  let limited = 0;
  for (let i = 0; i < REQUEST_CALLER_LIMIT.max + 3; i++) if (await requestSetup(busy.deps, 'stranger@elsewhere.test', '7.7.7.7') === 'limited') limited++;
  check(limited === 3, `one network address is stopped asking after ${REQUEST_CALLER_LIMIT.max} tries`);
  const t = await linkFor(busy, PAT, '8.8.8.8');
  check((await completeSetup(busy.deps, t, GOOD, '7.7.7.7')).status === 'done', 'and can still COMPLETE: the two steps are counted apart, so a morning of asking stops nobody finishing');
  const stuck = harness();
  const t2 = await linkFor(stuck, PAT, '8.8.8.8');
  for (let i = 0; i < COMPLETE_CALLER_LIMIT.max; i++) await completeSetup(stuck.deps, 'wrong-token-aaaaaaaaaaaaaaaa', GOOD, '7.7.7.7');
  check((await completeSetup(stuck.deps, t2, GOOD, '7.7.7.7')).status === 'limited' && stuck.tokens.size === 1, 'a caller over the completing cap is told so BEFORE the link is looked at, so the link is not used up');
  check((await completeSetup(stuck.deps, t2, GOOD, '7.7.7.8')).status === 'done', 'and it still works from somewhere else, or later');
  check(limitKey('to', PAT) === limitKey('to', PAT) && !limitKey('to', PAT).includes('pat') && limitKey('req', 'x') !== limitKey('done', 'x'), 'a limit key is stable, carries no address, and differs by step');

  check(callerAddress('6.6.6.6, 9.9.9.9', '1.2.3.4') === '9.9.9.9' && callerAddress('made-up, also made up , 9.9.9.9', undefined) === '9.9.9.9',
    'a caller is counted by the LAST forwarded address (the one Google appended), never one the caller sent first');
  check(callerAddress(undefined, '1.2.3.4') === '1.2.3.4' && callerAddress('', undefined) === 'unknown' && callerAddress(' , ', '5.5.5.5') === '5.5.5.5', 'with nothing forwarded, the connection\'s own address');
}

// ── The invitation (#member-sign-in) ────────────────────────────────────────
{
  const h = harness();
  check(await staffSendLink(h.deps, PAT) === 'sent', 'staff can send a listed player an invitation');
  const [rec] = [...h.tokens.values()];
  check(rec && rec.expiresAt - h.deps.now() === INVITE_LIFETIME_MS && INVITE_LIFETIME_MS === 14 * 24 * 3600 * 1000, 'an invitation works for 14 days');
  const mail = h.mails[h.mails.length - 1];
  check(/invited/.test(mail.message.subject) && /for 14 days\./.test(mail.message.text) && /Set up or reset my password/.test(mail.message.text), 'it says it is an invitation, how long it lasts, and what to do after');
  check(/you do not need to install anything/.test(mail.message.text) && /save it as a bookmark/.test(mail.message.text) && /most of them are not sent by email, so please open it often/.test(mail.message.text) && !/you also get an email/.test(mail.message.text)
    && mail.message.text.indexOf('bookmark') < mail.message.text.indexOf('Home Screen') && /An iPhone needs that icon to buzz you/.test(mail.message.html)
    && !/tap Share|square/.test(mail.message.text) && !/Home Screen|bookmark/.test(buildSetupMail(PAT, 'x', EXAMPLE_ORG).message.text),
  'an invitation says a bookmark is enough, before the optional Home Screen icon, and names no menu button (#phone-setup); a reset says neither');
  check(mail.message.text.includes('/first-sign-in.html#setup=') && mail.message.html.includes('/first-sign-in.html#setup=') && !/director/.test(mail.message.text + mail.message.html), 'an invitation opens the first sign-in page and never says "director" (#first-sign-in)');
  check(await staffSendLink(h.deps, 'nobody@school.test') === 'not-listed', 'an address that is not listed is not sent anything');
  const invited = h.links()[h.links().length - 1].message.text;
  const inviteToken = readSetupLink(invited.slice(invited.indexOf('#')).split('\n')[0])!.token;
  await requestSetup(h.deps, PAT, '1.1.1.1');
  const asked = [...h.tokens.values()].filter(r => !r.invite);
  check(h.links()[h.links().length - 1].message.text.includes('/director#setup='), 'a link someone asks for opens the sign-in page as before');
  check(h.tokens.size === 2 && asked.length === 1 && asked[0].expiresAt - h.deps.now() <= LINK_LIFETIME_MS,
    'a link someone asks for lasts one hour and leaves the unused invitation working beside it');
  await requestSetup(h.deps, PAT, '1.1.1.2');
  check(h.tokens.size === 2 && [...h.tokens.values()].filter(r => r.invite).length === 1, 'asking again retires the earlier asked-for link, never the invitation');
  check((await completeSetup(h.deps, inviteToken, GOOD, '1.1.1.3')).status === 'done', 'so the invitation still works after someone asked in the player\'s name');
  check(h.tokens.size === 0, 'and once a password is set, every other link the address held is retired');

  // A newer invitation replaces everything, the older invitation included.
  const again = harness();
  await staffSendLink(again.deps, PAT);
  await requestSetup(again.deps, PAT, '1.1.1.1');
  await staffSendLink(again.deps, PAT);
  check(again.tokens.size === 1 && [...again.tokens.values()][0].invite === true, '"Send again" leaves exactly one live link, the new invitation');

  // An invitation stored before it was marked is still known by its lifetime.
  const old = harness();
  old.tokens.set('legacy', { email: PAT, expiresAt: old.deps.now() + INVITE_LIFETIME_MS - 1000 });
  await requestSetup(old.deps, PAT, '1.1.1.1');
  check(old.tokens.has('legacy') && old.tokens.size === 2, 'an unmarked invitation (more than an hour of life left) is kept too');
  check(!isInvite({ expiresAt: 1000 + LINK_LIFETIME_MS }, 1000) && isInvite({ invite: true, expiresAt: 0 }, 1000), 'a link asked for is never taken for an invitation');
}

// ── The wiring, read from the source ────────────────────────────────────────
{
  const here = dirname(fileURLToPath(import.meta.url));
  const repo = resolve(here, '../..');
  const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
  const schoolIndex = noComments(readFileSync(resolve(repo, 'functions/src/index.ts'), 'utf8'));
  const sAt = schoolIndex.indexOf('export const passwordSetup');
  const sHandler = schoolIndex.slice(sAt, schoolIndex.indexOf('\n});', sAt));
  check(sAt > 0, 'the school\'s index.ts exports passwordSetup (#password-sign-in)');
  const sOrder = ['ORG.features.passwordSignIn', 'getAppCheck().verifyToken(', 'req.body'].map(s => sHandler.indexOf(s));
  check(sOrder.every(i => i > 0) && sOrder[0] < sOrder[1] && sOrder[1] < sOrder[2], 'it is off until the org flag is on, and wants App Check, before it reads the request');
  check(/if \(!ORG\.features\.passwordSignIn\) \{ refuse\(404/.test(sHandler), 'with the flag off it answers 404 to everything');
  check(squash(sHandler).includes("try { await getAppCheck().verifyToken(req.get('X-Firebase-AppCheck') ?? ''); } catch { refuse(401, 'That did not reach the Hub correctly. Reload the page and try again.'); return; }"),
    'a request with no valid App Check token is refused and goes no further');
  check(squash(sHandler).includes("const caller = callerAddress(req.get('X-Forwarded-For'), req.socket?.remoteAddress);") && !/req\.ip\b/.test(sHandler),
    'callers are counted by callerAddress, never by req.ip');
  const sLogged = [...sHandler.matchAll(/console\.\w+\(([^;]*)\);/g)].map(m => m[1]);
  check(sLogged.join(' | ') === "'passwordSetup owner-send failed:', (err as { code?: unknown } | null)?.code ?? 'unknown' | 'passwordSetup request failed:', (err as { code?: unknown } | null)?.code ?? 'unknown' | 'passwordSetup complete failed:', (err as { code?: unknown } | null)?.code ?? 'unknown'",
    'it logs an error code and nothing else, in exactly three places: no address, token, password or raw error');
  // The Owner's link: the same staff test as every other function, then the Owner role, before anything is done.
  const owner = squash(sHandler.slice(sHandler.indexOf("action === 'owner-send'"), sHandler.indexOf("action === 'request'")));
  check(/const staff = await staffFromIdToken\(idToken\); if \(!staff\) \{ refuse\(401, [^)]*\); return; \} if \(!hasKnownRole\(staff\.director\)\) \{ refuse\(403, [^)]*\); return; \} if \(!isOwnerDoc\(staff\.director\)\) \{ refuse\(403, [^)]*\); return; \}/.test(owner)
    && owner.indexOf('isOwnerDoc(staff.director)') < owner.indexOf('ownerSendLink('),
  'the Owner\'s link is sent only for a caller the Hub honours whose entry is an Owner\'s, checked before anything is done');
  check(/function isOwnerDoc\(d: Record<string, unknown> \| undefined\): boolean \{ if \(!d\) return false; return Array\.isArray\(d\.roles\) \? \(d\.roles as unknown\[\]\)\.includes\('owner'\) : d\.role === 'owner'; \}/.test(squash(schoolIndex)),
    'and an Owner is told by the entry\'s roles');
  check((sHandler.match(/res\.status\(200\)\.json\(\{ ok: true \}\)/g) ?? []).length === 1 && !/requestSetup[\s\S]*refuse\(5/.test(sHandler.slice(0, sHandler.indexOf("action === 'complete'"))),
    'asking answers ok even when something fails inside, so an error is not a way to learn who is listed');
  check(/passwordSetupStore\(getFirestore\(\), getAuth\(\), \{ publicUrl: ORG\.publicUrl, appName: ORG\.appName \}, 'staff'\)/.test(sHandler), 'the school\'s function uses the STAFF store: staff entries only');
  check(!/memberToken|memberView|staffSendLink/.test(schoolIndex), 'the school\'s functions (index.ts) import nothing of the member side');
  const sComplete = sHandler.slice(sHandler.indexOf("action === 'complete'"), sHandler.lastIndexOf("refuse(400, 'That did not reach"));
  check((sComplete.match(/refuse\(/g) ?? []).length === 3 && (sComplete.match(/res\.status\(/g) ?? []).length === 1 && /else if \(limited\) refuse\(429,/.test(sComplete)
    && /else if \(busy\) refuse\(503, 'The Hub was still finishing something else for you\. Your link has not been used\. Wait a minute and open it again\.'\);/.test(sComplete),
  'completing has one success answer, one "too many tries" answer, one "busy, your link still works" answer in words of its own, and exactly one answer for every other failure');
  check(!/outcome\.status === '(weak|expired)'/.test(sComplete), 'and it does not tell the caller WHY it failed');
  check(sComplete.includes("limited = outcome.status === 'limited';") && sComplete.includes("busy = outcome.status === 'busy';"), 'the school: each of the two "your link still works" answers is given for its own reason only');
  const index = noComments(readFileSync(resolve(here, 'personnelIndex.ts'), 'utf8'));
  const at = index.indexOf('export const passwordSetup');
  const handler = index.slice(at, index.indexOf('\n});', at));
  check(at > 0, 'personnelIndex.ts exports passwordSetup');
  const order = ['.personnel) { refuse(404', 'getAppCheck().verifyToken(', 'req.body'].map(s => handler.indexOf(s));
  check(order.every(i => i > 0) && order[0] < order[1] && order[1] < order[2], 'it is off outside a personnel org, and wants App Check, before it reads the request');
  check(squash(handler).includes("try { await getAppCheck().verifyToken(req.get('X-Firebase-AppCheck') ?? ''); } catch { refuse(401, 'That did not reach the Hub correctly. Reload the page and try again.'); return; }"),
    'a request with no valid App Check token is refused and goes no further');
  check(squash(handler).includes("const caller = callerAddress(req.get('X-Forwarded-For'), req.socket?.remoteAddress);") && !/req\.ip\b/.test(handler),
    'callers are counted by callerAddress, never by req.ip');
  const logged = [...index.matchAll(/console\.\w+\(([^;]*)\);/g)].map(m => m[1]);
  check(logged.length === 13 && logged.every(l => /^'(passwordSetup (staff-send|request|complete)|memberHome|memberCalendar(?: POST)?|memberPart|memberLibrary|youtubeSearch|replacePart|renamePart|addPart|memberContractAccept) failed:', \(err as \{ code\?: unknown \} \| null\)\?\.code \?\? 'unknown'$/.test(l)),
    'it logs an error code and nothing else: no address, token, password or raw error');
  const send = squash(handler.slice(handler.indexOf("action === 'staff-send'"), handler.indexOf("action === 'request'")));
  check(/const staff = await getAuth\(\)\.verifyIdToken\(idToken\)\.then\(d => staffFromToken\(d, loadDirector\)\)\.catch\(\(\) => null\);/.test(send)
    && send.indexOf("if (!staff) { refuse(401") < send.indexOf('if (!isStaffDoc(staff.director)) { refuse(403')
    && send.indexOf('isStaffDoc(staff.director)') < send.indexOf('staffSendLink('),
  'an invitation is sent only for a caller the staff test honours whose entry is an Owner\'s or a Director\'s, checked before anything is done');
  check((handler.match(/res\.status\(200\)\.json\(\{ ok: true \}\)/g) ?? []).length === 1,
    'asking answers ok even when something fails inside, so an error is not a way to learn who is listed');
  const complete = handler.slice(handler.indexOf("action === 'complete'"), handler.lastIndexOf("refuse(400, 'That did not reach"));
  check((complete.match(/refuse\(/g) ?? []).length === 3 && (complete.match(/res\.status\(/g) ?? []).length === 1 && !/outcome\.status === '(weak|expired)'/.test(complete),
    'completing has one success answer, "too many tries", "busy", and one answer for every other failure, never saying why');
  const signedIn = squash(index.slice(index.indexOf('async function signedInMember'), index.indexOf('const isStaffDoc')));
  check(/const claims = await getAuth\(\)\.verifyIdToken\(idToken\)\.catch\(\(\) => null\);/.test(signedIn)
    && /const member = claims \? await memberFromToken\(claims, loadDirector\)\.catch\(\(\) => null\) : null;/.test(signedIn)
    && /return member;/.test(signedIn),
    'signedInMember answers a player only for a token memberFromToken honours, and null otherwise');
  check(complete.includes("limited = outcome.status === 'limited';") && complete.includes("busy = outcome.status === 'busy';"), 'players: each of the two "your link still works" answers is given for its own reason only');
  const home = squash(index.slice(index.indexOf('export const memberHome'), index.indexOf('export const memberCalendar')));
  check(/const member = await signedInMember\(idToken\);/.test(home) && home.indexOf("if (!member) { refuse(401") < home.indexOf('db.doc(`personnel/'),
    'memberHome reads nothing until the token is a member sign-in the rules would honour');
  check(/const personnelId = member\.director\.personnelId;/.test(home) && (home.match(/req\.body/g) ?? []).length === 1
    && /const details: unknown = req\.body\?\.details; if \(details !== undefined\) \{ const saved = await saveDetails\(db, personnelId, details, /.test(home)
    && home.indexOf('if (await ended(personnelId))') < home.indexOf('saveDetails('),
    'and the person is the entry\'s personnelId, never anything the caller sends: the body holds only their own new details, saved on that id and never for an ended player (#my-profile)');
  check(/memberView\(personnelId,/.test(home), 'and it answers only through the projection (memberView)');
  check(/await principalRows\(db, concerts\.docs, personnelId\)/.test(home), 'memberHome seats the player through principalRows, the read servePart makes too (#section-principal)');
  check(/db\.collection\('serviceAttendance'\)\.where\('personnelId', '==', personnelId\)\.get\(\)/.test(home) && (home.match(/serviceAttendance/g) ?? []).length === 1
    && /principalRows\(db, concerts\.docs, personnelId\), docs\(marks\)\)/.test(home),
    'memberHome reads only the player\'s own roll marks, and only through the projection (memberView keeps their Excused event ids, #time-off-mark)');
  const part = squash(index.slice(index.indexOf('export const memberPart')));
  check(/const member = await signedInMember\(idToken\);/.test(part) && part.indexOf("if (!member) { refuse(401") < part.indexOf('servePart('),
    'memberPart serves nothing until the token is a member sign-in the rules would honour');
  check(/servePart\(getFirestore\(\), getStorage\(\)\.bucket\(\), personnelId, req\.body\?\.path, orgClock\(ORG\.timezone\)\)/.test(part) && /const personnelId = member\.director\.personnelId;/.test(part),
    'and it asks servePart (partAllowed) for the entry\'s own personnelId on the org\'s clock (orgClock); the caller sends only the path');
  check(/res\.status\(200\)\.type\('application\/pdf'\)\.set\('Cache-Control', 'private, no-store'\)\.send\(answer\.bytes\)/.test(part),
    'and the bytes never go into a browser cache (#study-scores: a score to study is kept nowhere)');
  // The guard finds the player's calls as their page does (#parts-guard).
  const serve = squash(noComments(readFileSync(resolve(here, 'memberPart.ts'), 'utf8')));
  check(/db\.collection\('contracts'\)\.where\('personnelId', '==', personnelId\)\.get\(\)/.test(serve) && /const visible = memberView\(personnelId, person\.data\(\), undefined, docs\(contracts\.docs\), \[\]\)\.contracts/.test(serve),
    'servePart reads the player\'s contracts through memberView, as memberHome hands them to the page');
  check(/db\.collection\('events'\)\.where\('date', '>=', today\)\.where\('date', '<=', callsUntil\(today\)\)\.get\(\)/.test(serve),
    'and the page\'s own events window (callsUntil)');
  check(/const calls = withPodium\(evs\.filter\(e => calledIds\(visible, e, evs\)\.has\(personnelId\) && !isOver\(e, today, now\)\), visible, personnelId, evs\);/.test(serve)
    && /const p = \{ id: piece\.id, eventIds: piece\.get\('eventIds'\) as unknown, memberParts: piece\.get\('memberParts'\) as unknown, partsLicence: piece\.get\('partsLicence'\) as unknown \};/.test(serve)
    && /const a = await pieceAccess\(db, personnelId, path\.split\('\/'\)\[2\] \?\? '', clock\); if \('status' in a\) return a; if \(!partAllowed\(a\.view, a\.piece, a\.calls, path\)\) return \{ status: 403,/.test(serve),
    'and asks partAllowed over the services calledIds calls them to, given the events, less any the page drops as over (isOver), the ones a podium contract covers marked for the conductor (#conductor-scores)');
  check(/db\.getAll\(\.\.\.calls\.map\(e => db\.doc\(`concertPersonnel\/\$\{e\.id\}`\)\)\)/.test(serve) && !/collection\('concertPersonnel'\)/.test(serve),
    'and reads concertPersonnel for the called services only, never the whole collection');
  check(/const \[meta\] = await file\.getMetadata\(\); const size = Number\(meta\.size\); if \(!Number\.isFinite\(size\) \|\| size <= 0\) return \{ status: 422, message: UNCHECKED \}; if \(size > MAX_PART_BYTES\) return \{ status: 413/.test(serve)
    && serve.indexOf('file.getMetadata()') < serve.indexOf('file.download()') && (serve.match(/\.download\(\)/g) ?? []).length === 2,
    'servePart reads the part\'s size from its metadata and refuses one with no size, or too large, before it downloads anything');
  {
    // The part's page pictures (#reader-page-images): the same guard, then the size from metadata before the one download.
    const pics = serve.slice(serve.indexOf('export async function servePages'), serve.indexOf('export async function noteHanded'));
    check(/const a = await partAccess\(db, personnelId, path, clock\);/.test(pics) && /rightsRefusal\(a, clock\.today\)/.test(pics)
      && pics.indexOf('getMetadata()') < pics.indexOf('download()') && /if \(n > MAX_BUNDLE_BYTES\) return \{ status: 413/.test(pics),
      'servePages answers only behind the part\'s guard and hire rights, and checks the size before it downloads');
  }
  // Every HTTPS function personnelIndex.ts defines is capped (bindGoogle and pushTestAlert are the school's, re-exported).
  check(/const limited = runWith\(\{ maxInstances: MAX_INSTANCES \}\)\.https;/.test(index) && /const capped = \{ onRequest: \([^=]*=> void \| Promise<void>\) => limited\.onRequest\(/.test(index) && !/= https\.onRequest\(/.test(index)
    && (index.match(/= capped\.onRequest\(/g) ?? []).length === 7
    && /\? runWith\(\{ maxInstances: MAX_INSTANCES, secrets: \['YOUTUBE_API_KEY'\] \}\)\.https\.onRequest\(/.test(index)
    && (index.match(/\.https\.onRequest\(/g) ?? []).length === 2
    && /export const sheetEdited = runWith\(\{ maxInstances: DOORBELL_INSTANCES \}\)\.https\.onRequest\(/.test(index)
    && /const MAX_INSTANCES = 20;/.test(index) && /const DOORBELL_INSTANCES = 50;/.test(index),
    'every HTTPS function defined for a personnel org runs on at most MAX_INSTANCES instances, the sheet doorbell on DOORBELL_INSTANCES');

  const store = noComments(readFileSync(resolve(here, 'passwordSetupStore.ts'), 'utf8'));
  check(/return isMemberEntry\(d\) === \(entries === 'member'\) \? d : undefined;/.test(store) && /entries: 'member' \| 'staff' = 'member',/.test(store),
    'the store hands the password steps one kind of entry only: members by default (staff keep Google), staff only when the school asks');
  check(/if \(!me\.exists\) return false;\s*if \(entries === 'staff'\) \{\s*if \(isMemberEntry\(me\.data\(\)\)\) return false;\s*tx\.update\(ref, \{ boundUid: uid, boundAt: now, passwordSet: true, staffPassword: true \}\);\s*return true;\s*\}/.test(store)
    && (store.match(/staffPassword/g) ?? []).length === 1, 'only the staff store writes the staff mark the rules ask for, and never on a member entry');
  check(/async takeMail\(kind\) \{\s*if \(entries === 'staff'\) return kind === 'notice' \|\| store\.allow\(limitKey\('all', `staff-\$\{kind\}`\), STAFF_LINK_LIMIT\.max, STAFF_LINK_LIMIT\.windowMs\);/.test(store)
    && /async alertOffice\(mail, day\) \{\s*if \(entries === 'staff'\) return;/.test(store),
    'the school\'s staff links are counted by the hour, asking and the Owner\'s sends apart, and never on the players\' daily count');
  check(/lock: entryLock\(db\),/.test(store), 'the store takes the same per-person claim the Google step takes');
  // The mark that a roster row has had a sign-in (memberRows.ts; Grant, 2026-12-14: "Owner only"): written in the
  // password step's own transaction, and on a player's member calls, which a Google sign-in reaches first.
  check(/if \(await rowTaken\(db, tx, email, me\.get\('personnelId'\)\)\) return false;\s*if \(isMemberEntry\(me\.data\(\)\)\) await markRow\(db, tx, email, me\.get\('personnelId'\)\);\s*tx\.update\(ref, \{ boundUid: uid, boundAt: now, passwordSet: true \}\);/.test(store),
    'the password step marks the row in the same transaction that binds the sign-in');
  {
    const entry = noComments(readFileSync(resolve(here, 'personnelIndex.ts'), 'utf8'));
    const fn = entry.slice(entry.indexOf('async function signedInMember('), entry.indexOf('const ended = '));
    check(/const row = member \? rowId\(member\.director\.personnelId\) : null;/.test(fn) && /db\.runTransaction\(tx => markRow\(db, tx, member\.email, row\)\)\.then\(\(\) => marked\.add\(row\), /.test(fn) && fn.indexOf('rowId(') > fn.indexOf('memberFromToken('),
      'every honoured member call marks the row, after the sign-in is checked');
    const rules = readFileSync(resolve(here, '../../firestore.aiso.rules'), 'utf8');
    check(rules.includes("&& !exists(/databases/$(database)/documents/memberRows/$(request.resource.data.personnelId)));")
      && /match \/memberRows\/\{pid\} \{\s*allow get: if isStaff\(\);\s*allow list, write: if false;\s*\}/.test(rules)
      && !readFileSync(resolve(here, '../../firestore.rules'), 'utf8').includes('memberRows'),
      'AISO\'s rules: a staff member who is not the Owner adds no entry for a marked row; the school\'s rules have no such row');
    check(rowId('p1') === 'p1' && rowId('Ab-9_x') === 'Ab-9_x' && [undefined, '', 'a/b', '.', '..', '__x__', 7, 'x'.repeat(701)].every(v => rowId(v) === null),
      'a roster id is marked only when it can be a document id');
  }
  check(/tx\.update\(ref, \{ boundUid: uid, boundAt: now, passwordSet: true \}\)/.test(store) && /if \(!me\.exists\) return false;/.test(store) && !/directors\/\$\{email\}`\)\.set\(/.test(store), 'the record is written with update(), so it can never put anyone on the list');
  // One sign-in a roster row (security review, 2026-12-14; proved in scripts/member-sign-in.emulator-proof.mjs).
  check(/where\('personnelId', '==', personnelId\)\);\s*return row\.docs\.some\(d => d\.id !== email && isMemberEntry\(d\.data\(\)\) && typeof d\.get\('boundUid'\) === 'string' && !!d\.get\('boundUid'\)\);/.test(store)
    && /if \(await rowTaken\(db, tx, email, me\.get\('personnelId'\)\)\) return false;\s*if \(isMemberEntry\(me\.data\(\)\)\) await markRow\(db, tx, email, me\.get\('personnelId'\)\);\s*tx\.update\(ref, \{ boundUid: uid/.test(store)
    && /tx\.set\(db\.doc\(`loginEvents\/member_\$\{uid\}_set_\$\{now\}`\)/.test(store),
    'a roster row that has a bound sign-in takes no second one, and a password set leaves its receipt');
  const take = squash(store.slice(store.indexOf('async takeToken('), store.indexOf('async sendMail(')));
  check(take.startsWith('async takeToken(id, now) { return db.runTransaction(async tx => {') && /tx\.delete\(ref\);/.test(take),
    'a link is read and used up inside ONE transaction');
  check(/const snap = await tx\.get\(ref\);/.test(take) && !/\bdb\.doc\([^)]*\)\.(get|delete)\(/.test(take),
    'and nothing in it reads or deletes outside that transaction, so of several tries at once exactly one finds it');
  const allow = squash(store.slice(store.indexOf('async allow('), store.lastIndexOf('newToken,')));
  check(allow.startsWith('async allow(key, max, windowMs) { return db.runTransaction(async tx => {'), 'a limit is counted inside one transaction too');
  check(/async peekToken\(id\) \{ const snap = await db\.doc\(`passwordSetup\/\$\{id\}`\)\.get\(\);/.test(squash(store)) && !/peekToken[\s\S]{0,200}\.delete\(/.test(store.slice(store.indexOf('async peekToken('), store.indexOf('async takeToken('))),
    'looking up whose link it is reads and does not use it up');
  const core = noComments(readFileSync(resolve(here, 'passwordSetup.ts'), 'utf8'));
  for (const [name, src] of [['passwordSetup.ts', core], ['passwordSetupStore.ts', store]] as const) {
    check(!/console\./.test(src), `${name} logs nothing at all`);
  }
  const request = core.slice(core.indexOf('async function requestNow'), core.indexOf('export type CompleteOutcome'));
  check(!/deps\.auth|deps\.bind|freshAccount/.test(request), 'asking never reaches the sign-in service or the record');
  check(/finally \{[^}]*await deps\.sleepUntil\(started \+ REQUEST_FLOOR_MS\);/.test(squash(request)), 'and every way out of it waits for the floor');
  const completeFn = core.slice(core.indexOf('export async function completeSetup'));
  check(completeFn.indexOf("return { status: 'limited' }") < completeFn.indexOf('deps.takeToken('), '"too many tries" is decided before the link is looked at');
  check(completeFn.indexOf('deps.takeToken(') < completeFn.indexOf('passwordAcceptable(') && completeFn.indexOf('deps.takeToken(') < completeFn.indexOf('deps.getDirector('),
    'the link is used up before the password or the list is looked at');
  const sendFn = core.slice(core.indexOf('export async function staffSendLink'), core.indexOf('export type CompleteOutcome'));
  check(sendFn.length > 0 && !/deps\.auth|deps\.bind|freshAccount|limitKey\('(to|day)'/.test(sendFn) && /limitKey\('all', 'invited'\)/.test(sendFn),
    'an invitation touches no account and no record, skips the inbox\'s own caps and keeps its own hourly cap');
  const askFn = core.slice(core.indexOf('async function requestNow'), core.indexOf('async function issueLink'));
  check(/deps\.takeMail\('asked'\)/.test(askFn) && !/'invited'|takeMail\('invite'\)|memberMailCaps/.test(askFn) && /await issueLink\(deps, email\);/.test(askFn),
    'asking takes an asked-for place on the day\'s count (its own 50, below the broadcasts\' line), never the invitations\', and asks for a plain (not invitation) link');
  check(sendFn.indexOf("limitKey('all', 'invited')") < sendFn.indexOf("deps.takeMail('invite')") && sendFn.indexOf("deps.takeMail('invite')") < sendFn.indexOf('issueLink('),
    'an invitation passes its hourly cap, then takes its place on the day\'s count, before anything is retired or sent');
  check((core.match(/deps\.sendMail\(/g) ?? []).length === 2 && /if \(await deps\.takeMail\('notice'\)\) await deps\.sendMail\(buildDoneMail/.test(core)
    && !/deps\.takeMail\(/.test(core.slice(core.indexOf('async function issueLink'), core.indexOf('export type StaffSendOutcome'))),
    'the only two sends are the link (its place taken by the caller) and the notice (its own place)');
  const takeMail = squash(store.slice(store.indexOf('async takeMail('), store.indexOf('async alertOffice(')));
  check(/return db\.runTransaction\(async tx => \{/.test(takeMail) && /if \(!mailRoom\(kind, used, asked\)\) return false;/.test(takeMail)
    && takeMail.includes('memberMailCaps/${day}`') && takeMail.includes('memberMailCaps/${day}_asked`')
    && /const \[c, a\] = await tx\.getAll\(capRef, askedRef\);/.test(takeMail),
    'the store reads and takes the day\'s count (and asking\'s share) in ONE transaction, and mailRoom decides');
  check(/withinCap\(Number\(c\.get\('count'\) \?\? 0\), 1, MAIL_LINE\.office\)/.test(store), 'the "links are paused" alert stops at the office\'s line');
  check(/await db\.collection\('mail'\)\.add\(\{ \.\.\.mail, expireAt: new Date\(Date\.now\(\) \+ MAIL_TTL_MS\) \}\);/.test(store),
    'an invitation or password mail carries the same time-to-live as every member mail');
  // The personnel functions' own emails (memberMessages.ts) take their place
  // the same way: the four mail docs written there, and no other.
  {
    const mm = squash(noComments(readFileSync(resolve(here, 'memberMessages.ts'), 'utf8')));
    check((mm.match(/db\.doc\(`mail\//g) ?? []).length === 4 && !/collection\('mail'\)/.test(mm), 'memberMessages writes exactly four kinds of mail doc');
    const qt = mm.slice(mm.indexOf('async function queueThrottled('), mm.indexOf('async function alertOffice('));
    check(/const \[cap, queued, stamp\] = await tx\.getAll\(capRef, a\.mailRef, \.\.\.\(a\.stampRef \? \[a\.stampRef\] : \[\]\)\);/.test(qt) && (qt.match(/await tx\.get(All)?\(/g) ?? []).length === 1
      && /const next = withinCap\(Number\(cap\.get\('count'\) \?\? 0\), 1, a\.line\);/.test(qt) && /next === null\) return false;/.test(qt)
      && qt.indexOf('tx.set(capRef') > 0 && qt.indexOf('tx.set(capRef') < qt.indexOf('tx.set(a.mailRef, a.mail)'),
      'queueThrottled reads once, and queues a mail only with its place on the day\'s count, in the same transaction');
    const ao = mm.slice(mm.indexOf('async function alertOffice('), mm.indexOf('async function refuse('));
    check(/return queueThrottled\(db, \{ stampRef: sick \? null : db\.doc\(`officeAlerts\/\$\{personnelId\}`\), mailRef: db\.doc\(`mail\/\$\{mailId\}`\), mail, line: sick \? DAILY_CAP : MAIL_LINE\.office, now \}\);/.test(ao),
      'the office\'s alert queues through it at the office\'s line, and a sick notice at the whole day\'s');
    const cm = mm.slice(mm.indexOf('export const memberContractMail'));
    check(/await queueThrottled\(db, \{ stampRef: db\.doc\(`contractMail\/\$\{contractId\}`\), mailRef: db\.doc\(`mail\/contract_/.test(cm) && /mail, line: MAIL_LINE\.broadcast, now, \}\);/.test(cm)
      && !/runTransaction|\.create\(|tx\.set\(/.test(cm),
      'the contract email takes its place at the broadcasts\' line through queueThrottled, and writes its mail no other way');
    const bc = mm.slice(mm.indexOf('export const memberMailSend'), mm.indexOf('export const memberMailStatus'));
    check(bc.indexOf('takeCap(db, plan.send.length)') > 0 && bc.indexOf('takeCap(db, plan.send.length)') < bc.indexOf('db.doc(`mail/${queueId}_'), 'a broadcast takes every place before its first mail');
    const ng = mm.slice(mm.indexOf('export const officeMessageSent'), mm.indexOf('export const memberRequestFiled'));
    check(ng.indexOf('takeCap(db, 1)') > 0 && ng.indexOf('takeCap(db, 1)') < ng.indexOf('db.doc(`mail/nudge_'), 'a nudge takes its place before its mail');
  }
  // The floor's unit: one dep call is one read and its write. A transaction
  // that read twice, one doc after the other, would be a round trip the
  // count above cannot see.
  for (const dep of ['allow', 'takeMail', 'alertOffice']) {
    const from = store.indexOf(`async ${dep}(`);
    const body = store.slice(from, store.slice(from + 1).search(/\n {4}(async \w+\(|newToken,)/) + from + 1);
    const reads = (body.match(/await tx\.get(All)?\(/g) ?? []).length;
    check(from > 0 && reads === 1, `the store's ${dep} reads the database once (getAll for two docs), so it is one round trip of REQUEST_WORST_OPS (${reads} reads)`);
  }
  const issueFn = core.slice(core.indexOf('async function issueLink'), core.indexOf('export type StaffSendOutcome'));
  check(/await deps\.retireTokens\(email, !invite\);/.test(issueFn), 'a link asked for keeps invitations; an invitation retires everything');
  check(/const uid = await freshAccount\(deps\.auth, \{/.test(completeFn) && !/deps\.auth\.(createUser|updateUser|deleteUser|getUserByEmail)/.test(core),
    'the account is made through freshAccount and no other way');
  check(/\.\.\.\(googleSub \? \{ google: \{ providerId: 'google\.com', uid: googleSub, email \} \} : \{\}\)/.test(completeFn) && /const googleSub = typeof director\.googleSub === 'string' \? director\.googleSub : '';/.test(completeFn),
    'and the only Google identity it can attach is the one the entry names');
  const lockAt = completeFn.indexOf('await deps.lock(email, async ()');
  const locked = completeFn.slice(lockAt);
  check(lockAt > 0 && completeFn.indexOf('deps.peekToken(') < lockAt && completeFn.indexOf('deps.takeToken(') > lockAt && completeFn.indexOf('deps.getDirector(') > lockAt
    && /deps\.takeToken\([\s\S]*deps\.getDirector\(email\)[\s\S]*freshAccount\(deps\.auth,[\s\S]*await deps\.bind\(email, uid, deps\.now\(\)\) \? 'recorded' : \{ status: 'expired' \};\s*\}\);/.test(locked),
  'the link is looked up outside the claim; used up, the entry read, the account replaced and the record written under it');
  check(/randomBytes\(32\)/.test(core), 'a token is 32 random bytes');

  // Staff's Invite (inviteMember, run by useMemberEntries): a player's other
  // sign-in is removed only once the invitation is sent. A refused send
  // ('full', the hourly cap) or a failed one must leave the old sign-in
  // working, and Invite again must find the new entry on the same row and
  // send again, creating nothing twice. scripts/member-sign-in.emulator-proof.mjs
  // runs it both ways against the real rules.
  {
    const core = readFileSync(resolve(repo, 'src/director/hooks/memberInvite.ts'), 'utf8');
    const inv = squash(noComments(core.slice(core.indexOf('export async function inviteMember('), core.indexOf('export async function entriesFor('))));
    const send = inv.indexOf('await io.send(');
    const stop = inv.indexOf('if (!answer.ok) return ');
    check(send > 0 && stop > send && inv.lastIndexOf('entriesFor(') > stop && inv.indexOf('deleteDoc(') > stop
      && (inv.match(/deleteDoc\(/g) ?? []).length === 1,
      'Invite sends first, stops on a refusal, and only then removes the player\'s other sign-ins');
    // A sign-in in use is the Owner's to replace (Grant, 2026-12-14): anyone else is refused before an entry is written or a link sent.
    const early = inv.indexOf("if (!there && !roles.includes('owner'))");
    check(early > 0 && early < inv.indexOf('setDoc(') && early < send && /Only the Owner can replace a sign-in that is in use\. Nothing was changed\./.test(inv),
      'someone who is not the Owner is stopped before the invitation when the row has a sign-in in use');
    // A row that has had a sign-in takes another entry from the Owner alone (Grant, 2026-12-14: "Owner only").
    const marked = inv.indexOf("getDoc(doc(dbRef, 'memberRows', personnelId))");
    check(marked > early && marked < inv.indexOf('setDoc(') && marked < send
      && /Only the Owner can invite them at another address\. Nothing was changed\./.test(inv),
      'and stopped, too, when the row has ever had a sign-in');
    check(/if \(!there\) \{ const saved = await io\.track\('Invitation', \(\) => setDoc\(/.test(inv) && (inv.match(/setDoc\(/g) ?? []).length === 1
      && /if \(there && there\.personnelId !== personnelId\) \{/.test(inv),
      'Invite again after a refusal finds its own entry on the same row: no second entry, no "already another player\'s"');
    // Plain Node loads it for the proof, and nothing that sends reads an address waiting from the sheet.
    check([...core.matchAll(/^import [\s\S]*? from '([^']+)';/gm)].every(m => m[1] === 'firebase/firestore') && !/emailFromSheet|sheetEmail\b/.test(core),
      'memberInvite.ts imports only firebase/firestore and never reads an address from the sheet');
    const hook = squash(noComments(readFileSync(resolve(repo, 'src/director/hooks/useMemberEntries.ts'), 'utf8')));
    check(/return inviteMember\(\{ db, user, self: directorEmailId\(user\.email \?\? ''\), name: currentDirectorName\(\), send: async email => staffSendPasswordLink\(await user\.getIdToken\(\), email\), track: \(label, write\) => trackWrite\(label, write\), \}, personnelId, name, directorEmailId\(rawEmail\)\);/.test(hook)
      && !/setDoc\(/.test(hook),
      'the app\'s Invite is inviteMember with the signed-in user, the real send and the save tray; the hook writes no entry itself');
  }

  // The app's side of the same promise.
  const gate = noComments(readFileSync(resolve(repo, 'src/director/components/MemberSignIn.tsx'), 'utf8'));
  check(!/signInWithCustomToken|signInWithEmailLink/.test(gate), 'the player sign-in signs in by password and by nothing else');
  for (const never of ['createUserWithEmailAndPassword', 'sendPasswordResetEmail', 'sendEmailVerification', 'updatePassword', 'confirmPasswordReset']) {
    check(!gate.includes(never), `MemberSignIn never calls ${never}: accounts and passwords are the server's work`);
  }
  const choose = gate.slice(gate.indexOf('async function choosePassword'), gate.indexOf('async function signInWithPassword'));
  check(choose.length > 0 && !/signInWith/.test(choose), 'choosing a password signs nobody in: it hands over to the ordinary sign-in form');
  check(/autoComplete="username"/.test(gate) && /autoComplete="new-password"/.test(gate) && /autoComplete="current-password"/.test(gate),
    'the fields are marked so a phone saves the email and password as a pair');
  check(!/localStorage/.test(gate), 'nothing is kept in localStorage');
  const sends = choose.indexOf('completePasswordSetup(');
  check(choose.indexOf('MAX_PASSWORD_LENGTH') > 0 && choose.indexOf('MAX_PASSWORD_LENGTH') < sends && choose.indexOf('MIN_PASSWORD_LENGTH') < sends,
    'the screen refuses a password that is too short or too long BEFORE sending, since the server spends the link first');
  check(/if \(answer\.status === 400\) \{ forgetLink\(\); setTypedEmail\(link\?\.email \?\? ''\); setMode\('reset'\); \}/.test(choose) && (choose.match(/forgetLink\(\)/g) ?? []).length === 2,
    'a spent link (400) leaves the address and opens "email me a new link" with the address filled; nothing else clears it but success');
  check(/onClick=\{\(\) => leaveChoose\('signin'\)\}>I already have a password: sign in</.test(gate) && /onClick=\{\(\) => leaveChoose\('reset'\)\}>Email me a new link</.test(gate),
    'the choose form has a way to sign in and a way to ask for a new link');
  const client = noComments(readFileSync(resolve(repo, 'src/director/passwordSetupClient.ts'), 'utf8'));
  check(/const offline = \(e as \{ code\?: unknown \} \| null\)\?\.code === 'appCheck\/fetch-network-error' \|\| !navigator\.onLine;\s*return \{ ok: false, message: offline \? NO_REACH : NOT_CHECKED \};/.test(client)
    && /const NOT_CHECKED = 'This page could not be checked\. Reload it and try again\.';/.test(client),
    'a failed App Check says to reload the page; only a network failure says to check the internet');
  // The school's staff sign-in screen (#password-sign-in).
  const staffGate = noComments(readFileSync(resolve(repo, 'src/director/components/AuthGate.tsx'), 'utf8'));
  for (const [name, text] of [['AuthGate', staffGate], ['DirectorsManager', readFileSync(resolve(repo, 'src/director/directors/DirectorsManager.tsx'), 'utf8')]] as const) {
    check(text.includes('const PASSWORD_SIGN_IN = !__ORG_PERSONNEL__ && ORG.features.passwordSignIn;'), `${name}: staff passwords show only where the option is on, and never in a personnel build`);
  }
  const staffChoose = staffGate.slice(staffGate.indexOf('async function choosePassword'), staffGate.indexOf('async function recordWith('));
  check(staffChoose.length > 0 && !/signInWith|getIdToken|signInWithCustomToken/.test(staffChoose), 'choosing a password signs nobody in: it hands over to the ordinary sign-in form');
  check(!staffGate.includes('signInWithCustomToken') && !staffGate.includes('signInWithEmailLink'), 'AuthGate signs in by Google or by password and by nothing else');
  check(/autoComplete="username" readOnly/.test(staffGate) && (staffGate.match(/autoComplete="new-password"/g) ?? []).length === 2 && /autoComplete="current-password"/.test(staffGate),
    'the fields are marked so a phone saves the email and password as a pair');
  const choosing = staffGate.slice(staffGate.indexOf("PASSWORD_SIGN_IN && setupLink && mode === 'choose'"));
  // What a link claims about whose it is is never shown: the server says, once it answers.
  const chooseScreen = choosing.slice(0, choosing.indexOf("mode === 'setup'"));
  check((chooseScreen.match(/setupLink\.email/g) ?? []).length === 1
    && chooseScreen.includes('<input type="email" name="username" autoComplete="username" readOnly hidden value={setupLink.email} />')
    && /const \[typedEmail, setTypedEmail\] = useState\(justSet\);/.test(staffGate),
  'the choose-your-password screen shows no address: the one the link claims is only in a hidden field for the password manager, and fills in no form');
  check(!/<(img|script|link|iframe)[^>]*(src|href)=["{]\s*["`']?https?:/.test(choosing.slice(0, choosing.indexOf("mode === 'setup'"))), 'the choose-your-password screen loads nothing from another site');
  for (const never of ['createUserWithEmailAndPassword', 'sendPasswordResetEmail', 'sendEmailVerification', 'updatePassword', 'confirmPasswordReset']) {
    check(!staffGate.includes(never), `AuthGate never calls ${never}: accounts and passwords are the server's work`);
  }
  // What the sign-in screen keeps on the device: a count and an address.
  // Never a password, and never in localStorage.
  const stored = [...staffGate.matchAll(/(local|session)Storage\.setItem\(([^;]*)\);/g)].map(m => `${m[1]}:${squash(m[2])}`);
  check(stored.sort().join(' | ') === "session:AGAIN_KEY, String(n) | session:JUST_SET_KEY, answer.email | session:LATER_KEY, '1'",
    'the sign-in screen stores exactly three things, in sessionStorage: a count, a "later", and the address a password was just set for');
  check(!/localStorage/.test(staffGate), 'and nothing in localStorage');
  // "Connect Google Drive" never changes who is signed in for an account with no Google on it.
  const drive = squash(noComments(readFileSync(resolve(repo, 'src/director/hooks/useGoogleDrive.ts'), 'utf8')));
  check(drive.includes('if (__ORG_PERSONNEL__ || !drivePopupApart(main.currentUser)) return main;')
    && squash(noComments(readFileSync(resolve(repo, 'src/director/components/AuthGate.tsx'), 'utf8'))).includes('setCurrentDirector(directorDoc, user.displayName); if (!__ORG_PERSONNEL__) noteEntryForDrive(directorDoc);')
    && drive.includes('persistence: inMemoryPersistence') && (drive.match(/signInWithPopup\(/g) ?? []).length === 1
    && drive.includes('const popupAuth = popupAuthFor(auth); const result = await signInWithPopup(popupAuth, provider);')
    && drive.includes('if (popupAuth !== auth) { void putBackSignIns(result, hubUid).catch(() => {}).then(() => signOut(popupAuth)).catch(() => {}); }'),
  'the Drive pop-up runs on a throwaway sign-in kept in memory, unless the Hub knows the person by Google, and what it did to the accounts is put back');
  check(MIN_PASSWORD_LENGTH === 10, 'the shortest password the Hub\'s own link accepts is 10 characters');

  // "What the Hub keeps about you" (#player-privacy): one page, open to all.
  check(/<Link to=\{`\/\$\{PRIVACY_PATH\}`\}[^>]*>What the Hub keeps about you<\/Link>/.test(gate), 'the sign-in screen links the privacy page');
  const membersGate = noComments(readFileSync(resolve(repo, 'src/public/MembersGate.tsx'), 'utf8'));
  const privacyAt = membersGate.indexOf('if (pathname === `/${PRIVACY_PATH}`) return <PlayerPrivacy />;');
  check(privacyAt > 0 && privacyAt < membersGate.indexOf('if (user === undefined)') && privacyAt < membersGate.indexOf('<Navigate'),
    'the members gate opens the privacy page before it asks who is signed in, so a player with no password yet can read it');
  const page = noComments(readFileSync(resolve(repo, 'src/public/PlayerPrivacy.tsx'), 'utf8'));
  check(/mailto:\$\{ORG\.contactEmail\}/.test(page) && /\{ORG\.contactEmail\}/.test(page) && !/[\w.]+@[\w-]+\.\w+/.test(page),
    'the page names the office\'s address from the org config, never a typed one');
  check(!/—/.test(page) && !/firebase|getDoc|onSnapshot|db\b/.test(page), 'the page reads nothing from the database, and has no em dashes');
  const mainTsx = noComments(readFileSync(resolve(repo, 'src/main.tsx'), 'utf8'));
  check(!/PlayerPrivacy|PRIVACY_PATH/.test(mainTsx) && /lazy\(\(\) => import\('\.\/public\/MembersGate'\)\)/.test(mainTsx),
    'it is reached only through the members gate, a personnel-build chunk: the school\'s bundle never has it');
}

// ── memberPart seats the player as their page does (#section-principal) ──
// The real servePart over a fake store: Flute 2 is ticked principal on e1, so
// the usual Flute 1 sits in chair 2 there. The page lists Flute 2 for them
// (memberHome's chairs); the server must hand over that part and no other.
{
  const part = (label: string) => ({ label, role: 'part', path: `members/parts/pc/${label}.pdf` });
  const store: Record<string, Record<string, unknown>> = {
    'personnel/a': { section: 'Flute', instrument: 'Flute', seat: 1 },
    'personnel/b': { section: 'Flute', instrument: 'Flute', seat: 2 },
    'repertoire/pc': { eventIds: ['e1'], memberParts: [part('Score'), part('Flute 1'), part('Flute 2')] },
    'concertPersonnel/e1': { principals: [{ section: 'Flute', personnelId: 'b' }] },
    'events/e1': { type: 'Concert', date: '2027-01-20', ensembleIds: ['orch'], pieceIds: ['pc'] },
    'contracts/ka': { personnelId: 'a', status: 'Signed', eventIds: ['e1'] },
    'contracts/kb': { personnelId: 'b', status: 'Sent', eventIds: ['e1'] },
  };
  const snap = (path: string) => {
    const data = store[path];
    return { id: path.split('/').pop() ?? '', exists: !!data, data: () => data, get: (k: string) => data?.[k] };
  };
  type Pred = (d: Record<string, unknown>) => boolean;
  const ops: Record<string, (a: unknown, b: unknown) => boolean> = {
    '==': (a, b) => a === b, '>=': (a, b) => String(a) >= String(b), '<=': (a, b) => String(a) <= String(b),
  };
  const query = (name: string, preds: Pred[] = []): unknown => ({
    get: async () => ({ docs: Object.keys(store).filter(k => k.startsWith(`${name}/`) && preds.every(p => p(store[k]))).map(snap) }),
    where: (f: string, op: string, v: unknown) => query(name, [...preds, d => !!ops[op] && ops[op](d[f], v)]),
  });
  const db = {
    // set: the record that a player's device fetched a part (#reader-layers), the one thing servePart writes.
    doc: (path: string) => ({ path, get: async () => snap(path), set: async (d: Record<string, unknown>) => { fetched[path] = d; } }),
    // servePart reads concertPersonnel by doc (getAll), never as a collection.
    collection: (name: string) => { if (name === 'concertPersonnel') throw new Error('whole concertPersonnel read'); return query(name); },
    getAll: async (...refs: { path: string }[]) => refs.map(r => snap(r.path)),
  } as unknown as Firestore;
  const fetched: Record<string, Record<string, unknown>> = {};
  let size = 8, downloads = 0;
  const bucket = { file: () => ({
    getMetadata: async (): Promise<[{ size?: string }]> => [Number.isNaN(size) ? {} : { size: String(size) }], // NaN: no size at all
    download: async (): Promise<[Buffer]> => { downloads++; return [Buffer.from('%PDF-1.4')]; },
  }) };
  const TODAY = '2027-01-10';
  const status = async (who: string, label: string, piece = 'pc', today = TODAY, now = '09:00') => (await servePart(db, bucket, who, `members/parts/${piece}/${label}.pdf`, { today, now })).status;
  check(await status('a', 'Flute 2') === 200 && await status('a', 'Flute 1') === 403,
    'memberPart hands the usual chair 1, moved by a principal, the part their page lists (Flute 2) and refuses Flute 1');
  check(Object.keys(fetched).join() === 'partFetches/a' && Object.values(fetched['partFetches/a'].parts as Record<string, { path: string }>).map(x => x.path).join() === 'members/parts/pc/Flute 2.pdf',
    'and records, under their own id, the part it handed over and not the one it refused');
  // #reader-layers (Grant, 2026-12-14): a principal has every part of the section they lead.
  check(await status('b', 'Flute 1') === 200 && await status('b', 'Flute 2') === 200,
    'and hands the principal Flute 1, and Flute 2 as the section\'s other part');
  delete store['concertPersonnel/e1'];
  check(await status('a', 'Flute 1') === 200 && await status('a', 'Flute 2') === 403, 'with no principal ticked, chair 1 gets Flute 1 as usual');
  // A chair for this concert only (#concert-chair): the guard seats them as their page does.
  store['concertPersonnel/e1'] = { chairs: [{ personnelId: 'a', section: 'Flute', seat: 2 }] };
  check(await status('a', 'Flute 2') === 200 && await status('a', 'Flute 1') === 403,
    'a chair for this concert only moves the part memberPart serves, as their page lists it');
  delete store['concertPersonnel/e1'];
  // A part over the limit is refused from its size alone: nothing is downloaded.
  size = 9 * 1024 * 1024 + 1; downloads = 0;
  const big = await servePart(db, bucket, 'a', 'members/parts/pc/Flute 1.pdf', { today: TODAY, now: '09:00' });
  check(big.status === 413 && downloads === 0 && /Tell the office/.test(big.message ?? ''), 'a part too large to send is refused before it is downloaded');
  // A part whose size is missing or zero is not served, and the words say it could not be checked.
  for (const odd of [NaN, 0]) {
    size = odd; downloads = 0;
    const r = await servePart(db, bucket, 'a', 'members/parts/pc/Flute 1.pdf', { today: TODAY, now: '09:00' });
    check(r.status === 422 && downloads === 0 && /could not be checked/.test(r.message ?? '') && !/too large/.test(r.message ?? ''), `a part with size ${odd} is refused as unchecked, never downloaded`);
  }
  size = 8;

  // Only the services a player is CALLED to give parts (#parts-guard).
  store['repertoire/solo'] = { eventIds: ['e2'], memberParts: [part('Flute 1')].map(x => ({ ...x, path: 'members/parts/solo/Flute 1.pdf' })) };
  store['events/e2'] = { type: 'Concert', date: '2027-02-10', ensembleIds: ['orch'], pieceIds: ['solo'] };
  store['contracts/kb2'] = { personnelId: 'b', status: 'Signed', eventIds: ['e2'] };
  check(await status('a', 'Flute 1', 'solo') === 403, 'chair 1 is refused Flute 1 on a piece only on a concert they are not called to');
  store['contracts/ka2'] = { personnelId: 'a', status: 'Draft', eventIds: ['e2'] };
  check(await status('a', 'Flute 1', 'solo') === 403, 'a Draft calls nobody (the player never sees it)');
  store['contracts/ka2'] = { personnelId: 'a', status: 'Signed', eventIds: ['e2'] };
  check(await status('a', 'Flute 1', 'solo') === 200, 'and given once a contract calls them to that concert');
  store['contracts/ka2'] = { personnelId: 'a', status: 'Void', eventIds: ['e2'] };
  check(await status('a', 'Flute 1', 'solo') === 403, 'a Void contract calls nobody');
  delete store['contracts/ka2'];
  // A concert-only contract calls the player to that concert's rehearsals too (calledIds, given the events).
  store['repertoire/reh'] = { memberParts: [{ label: 'Flute 1', role: 'part', path: 'members/parts/reh/Flute 1.pdf' }] };
  store['events/r1'] = { type: 'Rehearsal', date: '2027-01-15', ensembleIds: ['orch'], pieceIds: ['reh'] };
  check(await status('a', 'Flute 1', 'reh') === 200, 'a piece on a rehearsal of a concert they are called to is theirs');
  store['events/r1'] = { type: 'Rehearsal', date: '2027-01-25', ensembleIds: ['orch'], pieceIds: ['reh'] };
  check(await status('a', 'Flute 1', 'reh') === 403, 'a rehearsal after that concert is not its lead-up');
  // A piece is on a concert when EITHER side links them.
  store['repertoire/solo'] = { ...store['repertoire/solo'], eventIds: [] };
  store['contracts/ka3'] = { personnelId: 'a', status: 'Signed', eventIds: ['e2'] };
  check(await status('a', 'Flute 1', 'solo') === 200, 'linked from the program side only (the concert\'s pieceIds): served');
  store['repertoire/solo'] = { ...store['repertoire/solo'], eventIds: ['e2'] };
  store['events/e2'] = { ...store['events/e2'], pieceIds: [] };
  check(await status('a', 'Flute 1', 'solo') === 200, 'linked from the piece side only (its eventIds): served');
  delete store['contracts/ka3'];
  check(await status('a', 'Flute 1', 'solo') === 403, 'and refused once they are not called to that concert');
  // A part change governs ONE concert: taken from a on e1, still theirs on e2.
  store['concertPersonnel/e1'] = { partHolders: [{ pieceId: 'pc', label: 'Flute 1', personnelIds: ['b'] }] };
  check(await status('a', 'Flute 1') === 403, 'a part given to someone else on the only concert of the piece: refused');
  store['events/e2'] = { ...store['events/e2'], pieceIds: ['pc'] };
  store['contracts/ka3'] = { personnelId: 'a', status: 'Signed', eventIds: ['e2'] };
  check(await status('a', 'Flute 1') === 200, 'taken on concert A only: still served for concert B');
  delete store['contracts/ka3'];
  delete store['concertPersonnel/e1'];
  store['events/e2'] = { ...store['events/e2'], pieceIds: ['solo'] };
  // One clock with the page: a concert over by the org's clock (isOver) gives nothing, as callPlan drops it.
  store['events/e1'] = { ...store['events/e1'], startTime: '19:30', endTime: '21:00' };
  check(await status('a', 'Flute 1', 'pc', '2027-01-20', '20:59') === 200, 'on the concert\'s day, until it ends: served');
  check(await status('a', 'Flute 1', 'pc', '2027-01-20', '21:00') === 403, 'once it ends by the org\'s clock: refused, as the page stops listing it');
  // The page's window: from today to callsUntil(today); cancelled gives nothing.
  check(await status('a', 'Flute 1', 'pc', '2027-01-21') === 403, 'a concert already past: refused (the page no longer lists it)');
  check(await status('a', 'Flute 1', 'pc', '2026-07-01') === 403, 'a concert past the page\'s 180-day window: refused');
  store['events/e1'] = { ...store['events/e1'], status: 'Cancelled' };
  check(await status('a', 'Flute 1') === 403, 'a cancelled concert: refused');
  for (const k of Object.keys(store)) if (k.startsWith('contracts/')) delete store[k];
  store['events/e1'] = { ...store['events/e1'], status: 'Scheduled' };
  check(await status('a', 'Flute 1') === 403 && await status('b', 'Flute 2') === 403, 'called to nothing: not even the roster seat\'s part');

  // The concertmaster (#concertmaster): the roster row's standing mark, read
  // through memberView's person allowlist, so the guard serves every string
  // book on their calls. A plain Violin 1 player is refused all but their own.
  const strings = ['Violins I', 'Violins II', 'Viola', 'Cello', 'Bass'];
  store['repertoire/nyc'] = { eventIds: ['e1'], memberParts: [...strings, 'Flute 1', 'Score'].map(l => ({ label: l, role: l === 'Score' ? 'score' : 'part', path: `members/parts/nyc/${l}.pdf` })) };
  store['personnel/cm'] = { section: 'Violin I', instrument: 'Violin', seat: 1, concertmaster: true };
  store['personnel/v1'] = { section: 'Violin I', instrument: 'Violin', seat: 1 };
  store['contracts/kcm'] = { personnelId: 'cm', status: 'Sent', eventIds: ['e1'] };
  store['contracts/kv1'] = { personnelId: 'v1', status: 'Sent', eventIds: ['e1'] };
  for (const l of strings) check(await status('cm', l, 'nyc') === 200, `memberPart serves the concertmaster ${l}`);
  check(await status('cm', 'Flute 1', 'nyc') === 403, 'and never a wind book');
  // A score to study (#study-scores; Grant, 2026-12-19): every player a live contract calls to the piece, until the call is over.
  check(await status('cm', 'Score', 'nyc') === 200 && await status('v1', 'Score', 'nyc') === 200, 'every player called to the piece is served its score, to study');
  check(await status('v1', 'Score', 'nyc', '2027-01-20', '20:59') === 200 && await status('v1', 'Score', 'nyc', '2027-01-20', '21:00') === 403
    && await status('v1', 'Score', 'nyc', '2027-01-21') === 403, 'until the concert ends (21:00), and never after it');
  store['contracts/kv1'] = { ...store['contracts/kv1'], status: 'Void' };
  check(await status('v1', 'Score', 'nyc') === 403, 'a voided contract: no score');
  store['contracts/kv1'] = { ...store['contracts/kv1'], status: 'Draft' };
  check(await status('v1', 'Score', 'nyc') === 403, 'a draft contract: no score');
  store['contracts/kv1'] = { ...store['contracts/kv1'], status: 'Sent' };
  check(await status('v1', 'Violins I', 'nyc') === 200 && (await Promise.all(strings.slice(1).map(l => status('v1', l, 'nyc')))).every(s => s === 403),
    'a plain Violin 1 player: Violins I served, every other string book refused');
  store['personnel/cm'] = { ...store['personnel/cm'], concertmaster: 'yes' };
  check(await status('cm', 'Viola', 'nyc') === 403, 'only concertmaster: true counts (rules allow nothing else)');
  store['personnel/cm'] = { ...store['personnel/cm'], concertmaster: true };
  delete store['contracts/kcm'];
  check(await status('cm', 'Viola', 'nyc') === 403, 'not called: the concertmaster gets no string book either');
  for (const k of ['repertoire/nyc', 'personnel/cm', 'personnel/v1', 'contracts/kv1']) delete store[k];
}

// ── The sheet never writes the concertmaster mark (#concertmaster) ──
// It is the office's, set on the player's card. The sync writes a roster row
// with update() (or creates a new one), so a field it never names survives.
{
  const here = dirname(fileURLToPath(import.meta.url));
  for (const f of ['sheetPush.ts', 'sheetAreas.ts', 'sheetPlan.ts', 'sheetTable.ts']) {
    check(!/concertmaster/i.test(readFileSync(resolve(here, f), 'utf8')), `${f} never names the concertmaster mark`);
  }
  const push = readFileSync(resolve(here, 'sheetPush.ts'), 'utf8');
  check(/batch\.update\(ref, \{ \.\.\.data, \.\.\.by \}\)/.test(push) && !/batch\.set\(db\.doc\(`personnel\//.test(push),
    'sheetPush writes an existing roster row by update(), never a set() over it');
}

// ── Staff replace a posted part (#part-replace) ──
{
  const posted = [{ label: 'Flute 1', role: 'part', path: 'members/parts/pc/Flute 1.pdf', sha256: 'old' }, { label: 'Oboe', role: 'part', path: 'members/parts/pc/Oboe.pdf', sha256: 'keep' }];
  let piece: Record<string, unknown> = { memberParts: posted };
  const saved: string[] = [];
  const ref = { get: async () => ({ get: (k: string) => piece[k] }) };
  const db = {
    doc: (p: string) => { if (p !== 'repertoire/pc') throw new Error(`wrote ${p}`); return ref; },
    runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ get: async () => ref.get(), update: (_: unknown, data: Record<string, unknown>) => { piece = { ...piece, ...data }; } }),
  } as unknown as Firestore;
  const steps: string[] = [];
  const bucket = { file: (p: string) => ({ save: async () => { saved.push(p); steps.push('save'); } }) };
  // The claim on the part: the file and the card are written inside it, never outside.
  const lock = (async (key: string, fn: () => Promise<unknown>) => { steps.push(`claim ${key}`); try { return await fn(); } finally { steps.push('let go'); } }) as EntryLock;
  const pdf = Buffer.from('%PDF-1.7 new flute part');
  const ok = await replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', pdf, 'Pat', '2027-01-10', lock);
  check(steps.join() === `claim ${partLockKey('members/parts/pc/Flute 1.pdf')},save,let go` && partLockKey('members/parts/pc/Flute 1.pdf') !== partLockKey('members/parts/pc/Oboe.pdf')
    && /^part__[0-9a-f]{40}$/.test(partLockKey('members/parts/pc/Flute 1.pdf')),
    `one replacement of a part at a time: the file and the card's sha256 are written under one claim on that part (${steps})`);
  const parts = piece.memberParts as typeof posted;
  check(ok.status === 200 && ok.sha256 === sha256Hex(pdf) && parts[0].sha256 === sha256Hex(pdf) && parts[1].sha256 === 'keep' && parts[0].label === 'Flute 1',
    'replacing a part writes the file and sets that part\'s sha256 alone, so a saved copy reads Updated');
  const day = (parts[0] as { changedAt?: number }).changedAt;
  check(typeof day === 'number' && !('changedAt' in parts[1]), 'and the day it changed, on that part alone (#part-dates)');
  piece = { ...piece, memberParts: parts.map((p, i) => (i ? p : { ...p, changedAt: 5 })) };
  await replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', pdf, 'Pat', '2027-01-10', lock);
  check((piece.memberParts as { changedAt?: number }[])[0].changedAt === 5, 'the same file sent again keeps its day');
  saved.length = 1;
  check(saved.join() === 'members/parts/pc/Flute 1.pdf' && piece.updatedBy === 'Pat', 'over the posted file, by the caller');
  saved.length = 0;
  const refused = await Promise.all([
    replacePart(db, bucket, 'members/parts/pc/Horn.pdf', pdf, 'Pat', '2027-01-10', lock),
    replacePart(db, bucket, 'members/parts/pc/../x/Flute 1.pdf', pdf, 'Pat', '2027-01-10', lock),
    replacePart(db, bucket, 'exports/Flute 1.pdf', pdf, 'Pat', '2027-01-10', lock),
    replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', Buffer.from('<html>'), 'Pat', '2027-01-10', lock),
    replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', Buffer.alloc(MAX_PART_BYTES + 1, 0x25), 'Pat', '2027-01-10', lock),
    replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', undefined, 'Pat', '2027-01-10', lock),
  ]);
  check(refused.map(r => r.status).join() === '404,400,400,400,413,400' && saved.length === 0,
    `a part not on the card, a path outside the piece's parts, a file that is not a PDF, one over 9 MB or none: refused, nothing written (${refused.map(r => r.status)})`);
  // Rights class (#reader-addon): a part keeps its rights; a blocked hire part gets no new copy.
  const hire = { c: 'hire', holder: 'B&H', permit: 'letter', until: '2027-01-10' };
  piece = { memberParts: [{ ...posted[0], rights: hire }, posted[1]] };
  const kept = await replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', pdf, 'Pat', '2027-01-10', lock);
  check(kept.status === 200 && JSON.stringify((piece.memberParts as { rights?: unknown }[])[0].rights) === JSON.stringify(hire),
    'replacing a part keeps its rights, and hire with a permission in date may be replaced');
  saved.length = 0;
  const late = await replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', pdf, 'Pat', '2027-01-11', lock);
  piece = { memberParts: [{ ...posted[0], rights: { c: 'hire', holder: 'B&H' } }, posted[1]] };
  const bare = await replacePart(db, bucket, 'members/parts/pc/Flute 1.pdf', pdf, 'Pat', '2027-01-10', lock);
  check(late.status === 403 && bare.status === 403 && saved.length === 0,
    `a hire part whose permission ended, or that has none, is not replaced, and nothing is written (${late.status},${bare.status})`);
  const index = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'personnelIndex.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/\s+/g, ' ');
  const handler = index.slice(index.indexOf('export const replacePart'), index.indexOf('export const memberContractAccept'));
  check(/if \(!isStaffDoc\(staff\.director\)\) \{ refuse\(403/.test(handler) && handler.indexOf('isStaffDoc(') < handler.indexOf('swapPart('),
    'replacePart writes nothing until the caller is an Owner or Admin signed in on their tied Google account');
  check(handler.startsWith('export const replacePart = capped.onRequest(')
    && /if \(Number\(req\.get\('content-length'\) \?\? 0\) > MAX_PART_BYTES\) \{ refuse\(413/.test(handler)
    && handler.indexOf("req.get('content-length')") < handler.indexOf('rawBody'),
    'replacePart runs on the capped instances (MAX_INSTANCES) and refuses a body over 9 MB by its header before looking at it');
  check(/'hub\/busy'\) \{ refuse\(409/.test(handler), 'a replacement that waited too long for the claim says so (409)');
}

// ── A librarian adds a part (#reader-addon, partAdd.ts) ──
{
  let piece: Record<string, unknown> | null = { memberParts: [{ label: 'Flute 1', role: 'part', path: 'members/parts/pc/Flute 1.pdf', sha256: 'f1' }] };
  const stored = new Set<string>(['members/parts/pc/Stray.pdf']);
  const saved: string[] = [];
  const steps: string[] = [];
  const ref = { get: async () => ({ exists: piece !== null, get: (k: string) => piece?.[k] }) };
  const db = {
    doc: (p: string) => { if (p !== 'repertoire/pc' && p !== 'repertoire/gone') throw new Error(`wrote ${p}`); return p === 'repertoire/gone' ? { get: async () => ({ exists: false, get: () => undefined }) } : ref; },
    runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ get: async (r: { get(): Promise<unknown> }) => r.get(), update: (_: unknown, data: Record<string, unknown>) => { piece = { ...piece, ...data }; } }),
  } as unknown as Firestore;
  const deleted: string[] = [];
  const gens = new Map<string, number>();
  const bucket = { file: (p: string) => {
    const f = {
      metadata: {} as { generation?: number },
      exists: async () => [stored.has(p)] as [boolean],
      delete: async (o: { ifGenerationMatch?: string | number }) => { if (o?.ifGenerationMatch !== gens.get(p)) throw Object.assign(new Error('generation'), { code: 412 }); deleted.push(p); stored.delete(p); },
      save: async (_: Buffer, o: { preconditionOpts?: { ifGenerationMatch?: number } }) => {
        if (o.preconditionOpts?.ifGenerationMatch !== 0) throw new Error('save without ifGenerationMatch 0');
        if (stored.has(p)) throw Object.assign(new Error('exists'), { code: 412 });
        saved.push(p); stored.add(p); steps.push('save'); gens.set(p, gens.size + 100); f.metadata = { generation: gens.get(p) };
      },
    };
    return f;
  } };
  const lock = (async (key: string, fn: () => Promise<unknown>) => { steps.push(`claim ${key}`); try { return await fn(); } finally { steps.push('let go'); } }) as EntryLock;
  const pdf = Buffer.from('%PDF-1.7 oboe part');
  const T = '2027-01-10';
  const pd = { c: 'pd' };
  const ok = await addPart(db, bucket, { pieceId: 'pc', label: ' Oboe ', rights: pd }, pdf, 'Lee', T, lock);
  const parts = piece!.memberParts as { label: string; path: string; sha256: string; role: string; rights: unknown }[];
  check(ok.status === 200 && saved.join() === 'members/parts/pc/Oboe.pdf' && parts.length === 2 && parts[0].sha256 === 'f1'
    && JSON.stringify({ ...parts[1], changedAt: 0 }) === JSON.stringify({ label: 'Oboe', role: 'part', path: 'members/parts/pc/Oboe.pdf', sha256: sha256Hex(pdf), rights: { c: 'pd', holder: 'Public domain' }, changedAt: 0 })
    && typeof (parts[1] as { changedAt?: unknown }).changedAt === 'number'
    && piece!.updatedBy === 'Lee' && steps.join() === `claim ${partLockKey('members/parts/pc/oboe.pdf')},save,let go`,
    'adding a part writes its file under the part\'s claim, then appends it with its rights and sha256, leaving the others as they were');
  check(['Score', 'score', 'Full Score', 'Conductor’s Score', 'Conductor Score'].every(l => partRole(l) === 'score') && ['Oboe', 'Score Bassoon', 'Piano Score', 'Scores'].every(l => partRole(l) === 'part')
    && /role: partRole\(ok\.label\)/.test(readFileSync(new URL('./partAdd.ts', import.meta.url), 'utf8')),
    'a file added as the score is filed as the score, so the score book and the conductor get it (Grant, 2027-01-02)');
  saved.length = 0;
  const hire = { c: 'hire', holder: 'B&H', permit: 'letter 2 Dec', until: '2027-02-01' };
  const refused = await Promise.all([
    addPart(db, bucket, { pieceId: 'pc', label: 'Horn', rights: { c: 'hire', holder: 'B&H' } }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: 'Horn', rights: { ...hire, until: '2027-01-09' } }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: 'Horn', rights: { c: 'owned' } }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: 'Horn' }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: 'oboe', rights: pd }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: 'Stray', rights: pd }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: '../x', rights: pd }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: '..', label: 'Horn', rights: pd }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'gone', label: 'Horn', rights: pd }, pdf, 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: 'Horn', rights: pd }, Buffer.from('<html>'), 'Lee', T, lock),
    addPart(db, bucket, { pieceId: 'pc', label: 'Horn', rights: pd }, Buffer.alloc(MAX_PART_BYTES + 1, 0x25), 'Lee', T, lock),
    addPart(db, bucket, null, pdf, 'Lee', T, lock),
  ]);
  check(refused.map(r => r.status).join() === '400,400,400,400,409,409,400,400,404,400,413,400' && saved.length === 0 && (piece!.memberParts as unknown[]).length === 2,
    `hire with no permission or an ended one, owned with no holder, no rights, a name already posted or already stored, a slash, a bad piece, a missing piece, not a PDF, over 9 MB: refused, nothing written (${refused.map(r => r.status)})`);
  const withHire = await addPart(db, bucket, { pieceId: 'pc', label: 'Horn', rights: hire }, pdf, 'Lee', T, lock);
  check(withHire.status === 200 && JSON.stringify((piece!.memberParts as { rights: unknown }[])[2].rights) === JSON.stringify({ c: 'hire', holder: 'B&H', until: '2027-02-01', permit: 'letter 2 Dec' }),
    'hire material with a publisher\'s permission and an end date is added, with both recorded');
  // The card took the name meanwhile: the file this add stored is removed, so the name is not blocked for good.
  const late = { ...db, runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ get: async () => ({ exists: true, get: () => [{ label: 'Tuba', path: 'members/parts/pc/Tuba.pdf' }] }), update: () => { throw new Error('updated'); } }) } as unknown as Firestore;
  deleted.length = 0;
  const meanwhile = await addPart(late, bucket, { pieceId: 'pc', label: 'Tuba', rights: pd }, pdf, 'Lee', T, lock);
  check(meanwhile.status === 409 && deleted.join() === 'members/parts/pc/Tuba.pdf' && !stored.has('members/parts/pc/Tuba.pdf'),
    'a part the card took meanwhile leaves no file behind; every save asks Storage not to write over a file (ifGenerationMatch 0)');
  // A commit that throws after it went through: the card lists the part, so its file stays.
  const committed = { ...db, runTransaction: async () => { piece = { ...piece, memberParts: [...(piece!.memberParts as unknown[]), { label: 'Harp', path: 'members/parts/pc/Harp.pdf' }] }; throw Object.assign(new Error('deadline'), { code: 'deadline-exceeded' }); } } as unknown as Firestore;
  deleted.length = 0;
  const threw = await addPart(committed, bucket, { pieceId: 'pc', label: 'Harp', rights: pd }, pdf, 'Lee', T, lock).then(() => 'answered', () => 'threw');
  check(threw === 'threw' && deleted.length === 0 && stored.has('members/parts/pc/Harp.pdf'),
    'a commit that throws but went through keeps the file the card lists');
  // Storage refusing an overwrite (412) is said as 409, and nothing is deleted.
  const sneaky = { file: (p: string) => ({ ...bucket.file(p), exists: async () => [false] as [boolean] }) };
  stored.add('members/parts/pc/Celesta.pdf'); gens.set('members/parts/pc/Celesta.pdf', 1);
  deleted.length = 0;
  const raced = await addPart(db, sneaky, { pieceId: 'pc', label: 'Celesta', rights: pd }, pdf, 'Lee', T, lock);
  check(raced.status === 409 && deleted.length === 0 && stored.has('members/parts/pc/Celesta.pdf'),
    `a file that appears between the check and the save is refused by Storage (409) and kept (${raced.status})`);
  const index = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'personnelIndex.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/\s+/g, ' ');
  const handler = index.slice(index.indexOf('export const replacePart'), index.indexOf('export const memberContractAccept'));
  const add = handler.slice(handler.indexOf("const adding = req.get('X-Part-Add');"), handler.indexOf("if (!isStaffDoc(staff.director)) { refuse(403, 'Only an Owner or Admin can replace"));
  const at = (t: string) => add.indexOf(t);
  check(at("reader !== 'on') { refuse(404") > 0 && at("roles.includes('librarian'))) { refuse(403") > at("reader !== 'on')") && at('addPart(') > at("roles.includes('librarian')"),
    'Add a part is off unless the reader add-on is on, and writes nothing unless the caller is an Owner, Admin or Librarian');
  check(handler.indexOf("const adding = req.get('X-Part-Add');") > handler.indexOf('staffFromToken(') && handler.indexOf("const adding") > handler.indexOf("req.get('content-length')"),
    'and only after the staff sign-in and the 9 MB header check');
}

// ── A part is renamed (#part-rename, partRename.ts; the save itself is proved in recording-share.emulator-check.mjs) ──
{
  const h = (label: string, pieceId = 'pc') => ({ pieceId, label, personnelIds: [label] });
  const after = (held: string[], was: string, now: string, others: string[] = []) => movedHolders(held.map(l => h(l)), 'pc', was, now, [now, ...others]).map(x => x.label).join();
  check(after(['Trumpet 2', 'Trumpet 1'], 'Trumpet 2', 'Trumpet 2 & 3', ['Trumpet 1']) === 'Trumpet 2,Trumpet 1',
    'a name that gains a chair leaves who plays the chair it had: Trumpet 2 stays Trumpet 2 under "Trumpet 2 & 3"');
  check(after(['Flute 1'], 'Flute 1', 'Flute') === 'Flute' && after(['Horn 1-3', 'Horn 1', 'Horn 3'], 'Horn 1-3', 'Horns 1-3') === 'Horns 1-3,Horns 1,Horns 3',
    'a choice for the whole part, and for each chair of it, goes to the new name');
  check(after(['Trumpet 3'], 'Trumpet 2 & 3', 'Trumpet 2') === 'Trumpet 3' && after(['Flute 1', 'Flute'], 'Flute 1', 'Flute') === 'Flute 1,Flute',
    'a chair the new name has not got is left to be taken off, and a choice already made for the new name is never written over');
  check(JSON.stringify(movedHolders([h('Flute 1', 'other')], 'pc', 'Flute 1', 'Flute', ['Flute'])) === JSON.stringify([h('Flute 1', 'other')]),
    'another piece\'s choices never move');
  const index = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'personnelIndex.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/\s+/g, ' ');
  const at = (t: string) => index.indexOf(t, index.indexOf('export const replacePart'));
  check(at('staffFromToken(') > 0 && at('staffFromToken(') < at("req.get('X-Part-Rename')") && at("refuse(403, 'Only an Owner, Admin or Librarian can rename a part.'); return;") > at("req.get('X-Part-Rename')")
    && at('await renamePart(') > at("refuse(403, 'Only an Owner, Admin or Librarian can rename a part.'); return;")
    && index.includes("if (!isStaffDoc(staff.director) && !(Array.isArray(roles) && roles.includes('librarian'))) { refuse(403, 'Only an Owner, Admin or Librarian can rename a part.'); return; }"),
    'Rename writes nothing until the caller is an Owner, Admin or Librarian signed in on their tied Google account');
}

// ── A principal assigns their own section's chairs (#principal-assign) ──
// The real principalDesks and assignChair over a stand-in store: b leads the
// flutes on e1. They may set who plays Flute 1 or Flute 2 there, only to
// flutists called to e1, and the save changes that ONE chair on the list as
// stored. Nobody else may, and nothing outside the section moves.
{
  const part = (label: string) => ({ label, role: 'part', path: `members/parts/pa/${label}.pdf` });
  const store: Record<string, Record<string, unknown>> = {
    'personnel/a': { name: 'Khoury, Rania', section: 'Flute', instrument: 'Flute', seat: 1 },
    'personnel/b': { name: 'Kowalczyk, Dominik', section: 'Flute', instrument: 'Flute', seat: 2 },
    'personnel/c': { name: 'Lee, Ana', section: 'Flute', instrument: 'Flute', seat: 3 },
    'personnel/o': { name: 'Teixeira, Ines', section: 'Oboe', instrument: 'Oboe', seat: 1 },
    'personnel/x': { name: 'Gone, Old', section: 'Flute', instrument: 'Flute', seat: 4, status: 'Inactive' },
    'repertoire/pa': { eventIds: ['e1'], memberParts: [part('Score'), part('Flute 1'), part('Flute 2'), part('Oboe 1')] },
    'repertoire/elsewhere': { eventIds: ['e9'], memberParts: [part('Flute 1')] },
    'concertPersonnel/e1': { principals: [{ section: 'Flute', personnelId: 'b' }], partHolders: [{ pieceId: 'pa', label: 'Oboe 1', personnelIds: ['o'] }] },
    'events/e1': { type: 'Concert', date: '2027-01-20', ensembleIds: ['orch'], pieceIds: ['pa'] },
    'contracts/ka': { personnelId: 'a', status: 'Signed', eventIds: ['e1'] },
    'contracts/kb': { personnelId: 'b', status: 'Sent', eventIds: ['e1'] },
    'contracts/kc': { personnelId: 'c', status: 'Draft', eventIds: ['e1'] },
    'contracts/ko': { personnelId: 'o', status: 'Signed', eventIds: ['e1'] },
    'contracts/kx': { personnelId: 'x', status: 'Signed', eventIds: ['e1'] },
  };
  const snap = (path: string) => {
    const data = store[path];
    return { id: path.split('/').pop() ?? '', exists: !!data, data: () => data, get: (k: string) => data?.[k] };
  };
  type Pred = (d: Record<string, unknown>) => boolean;
  const ops: Record<string, (a: unknown, b: unknown) => boolean> = {
    '==': (a, b) => a === b, '>=': (a, b) => String(a) >= String(b), '<=': (a, b) => String(a) <= String(b),
    in: (a, b) => Array.isArray(b) && b.includes(a),
  };
  const query = (name: string, preds: Pred[] = []): unknown => ({
    get: async () => ({ docs: Object.keys(store).filter(k => k.startsWith(`${name}/`) && preds.every(p => p(store[k]))).map(snap) }),
    where: (f: string, op: string, v: unknown) => query(name, [...preds, d => !!ops[op] && ops[op](d[f], v)]),
  });
  let txSets = 0;
  const db = {
    doc: (path: string) => ({ path, get: async () => snap(path) }),
    collection: (name: string) => query(name),
    getAll: async (...refs: { path: string }[]) => refs.map(r => snap(r.path)),
    runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
      get: async (ref: { path: string }) => snap(ref.path),
      set: (ref: { path: string }, d: Record<string, unknown>, o: { merge?: boolean }) => { txSets++; check(o?.merge === true, 'the chair is saved with merge, never over the concert\'s record'); store[ref.path] = { ...store[ref.path], ...d }; },
    }),
  } as unknown as Firestore;
  const clock = { today: '2027-01-10', now: '09:00' };
  const desks = async (who: string) => principalDesks(db, who, [snap('concertPersonnel/e1')], clock);
  const [desk] = await desks('b');
  check(desk?.section === 'Flute' && desk.players.map(p => `${p.id}:${p.name}:${p.seat}`).join() === 'b:Dominik Kowalczyk:1,a:Rania Khoury:2',
    `the principal's desk: the flutists e1 calls, principal in chair 1, first name first; no Draft, no archived player, no oboist (${JSON.stringify(desk?.players)})`);
  check(desk?.holders.length === 0, 'and only the changes on the section\'s own books (not the oboe\'s)');
  check((await desks('a')).length === 0 && (await desks('o')).length === 0, 'a player who leads nothing gets no desk');
  const ask = (who: string, a: Record<string, unknown>) => assignChair(db, who, { eventId: 'e1', pieceId: 'pa', ...a }, clock);
  check((await ask('b', { label: 'Flute 2', ids: ['b'] })).status === 200
    && JSON.stringify((store['concertPersonnel/e1'].partHolders as unknown[])) === JSON.stringify([{ pieceId: 'pa', label: 'Oboe 1', personnelIds: ['o'] }, { pieceId: 'pa', label: 'Flute 2', personnelIds: ['b'] }]),
    'the principal gives Flute 2 to themself: that one chair is added, the oboe\'s change is kept');
  check((await ask('b', { label: 'Flute 2', ids: null })).status === 200
    && JSON.stringify(store['concertPersonnel/e1'].partHolders) === JSON.stringify([{ pieceId: 'pa', label: 'Oboe 1', personnelIds: ['o'] }]),
    'back to the usual takes that chair\'s change away and nothing else');
  check((await ask('b', { label: 'Flute 1', ids: ['b'] })).status === 200
    && (store['concertPersonnel/e1'].partHolders as unknown[]).length === 1, 'naming the usual players again stores no change (applyPartChange)');
  txSets = 0;
  const refusedWith = async (who: string, a: Record<string, unknown>) => { const r = await ask(who, a); return r.status !== 200; };
  check(await refusedWith('a', { label: 'Flute 2', ids: ['a'] }), 'a player who is not the principal is refused');
  check(await refusedWith('b', { label: 'Oboe 1', ids: ['b'] }), 'the principal is refused another section\'s chair');
  check(await refusedWith('b', { label: 'Flute 2', ids: ['o'] }) && await refusedWith('b', { label: 'Flute 2', ids: ['c'] }) && await refusedWith('b', { label: 'Flute 2', ids: ['x'] }),
    'and refused a player from another section, one with only a Draft, or an archived one');
  check(await refusedWith('b', { label: 'Score', ids: ['b'] }) && await refusedWith('b', { label: 'Flute 9', ids: ['b'] }), 'and a score or a chair the piece does not post');
  check(await refusedWith('b', { pieceId: 'elsewhere', label: 'Flute 1', ids: ['b'] }), 'and a piece not on that concert');
  check(await refusedWith('b', { eventId: '../x', label: 'Flute 1', ids: ['b'] }) && await refusedWith('b', { label: 'Flute 1', ids: 'b' }), 'and a malformed request');
  store['events/e1'] = { ...store['events/e1'], status: 'Cancelled' };
  check(await refusedWith('b', { label: 'Flute 2', ids: ['b'] }), 'and a cancelled concert');
  store['events/e1'] = { ...store['events/e1'], status: undefined };
  check(!(await refusedWith('b', { label: 'Flute 2', ids: ['b'] })) && (await assignChair(db, 'b', { eventId: 'e1', pieceId: 'pa', label: 'Flute 2', ids: ['b'] }, { today: '2027-01-21', now: '09:00' })).status === 403,
    'and a concert already over by the org\'s clock');
  check(txSets === 1, `a refusal writes nothing (${txSets} writes: only the one save on the open concert)`);
  const idx = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'personnelIndex.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/\s+/g, ' ');
  const mp = idx.slice(idx.indexOf('export const memberPart'));
  check(mp.indexOf('req.body?.assign !== undefined') > mp.indexOf('await ended(personnelId)') && mp.indexOf('assignChair(getFirestore(), personnelId, req.body.assign') > 0,
    'memberPart takes { assign } only after the member sign-in and the archived-player refusal, as the entry\'s own personnelId');
  const home = idx.slice(idx.indexOf('export const memberHome'), idx.indexOf('export const memberPart'));
  check(/const sections = await principalDesks\(db, personnelId, concerts\.docs, orgClock\(ORG\.timezone\)\);/.test(home) && /view: sections\.length \? \{ \.\.\.view, sections \} : view/.test(home),
    'memberHome adds the section desk to a principal\'s view only');
}

check(unclaimedSends === 0, `every email these steps sent took its place on the day's mail count first (${unclaimedSends} did not)`);

// ── Who a concert calls, for the reader's Assign panel (#office-assign) ──
// The Librarian reads it instead of the roster and the contracts, so it carries names and seats and nothing of the pay tier.
{
  const row = { name: 'Sam Example', preferredName: 'Sam', instrument: 'Flute', section: 'Flute', seat: 2, status: 'Contracted',
    notes: 'prefers early calls', baseRateCents: 10000, email: 'sam@example.test', payHandle: '@sam' };
  const out = callRow('p1', row, { status: 'Draft' });
  check(Object.keys(out).every(k => (OFFICE_CALL_KEYS as readonly string[]).includes(k)) && out.draft === true && out.seat === 2 && !('notes' in out),
    'officeCalls: one player is only id, name, preferred name, instrument, section, seat, status and draft; never a note, fee or contact');
  check(!('draft' in callRow('p1', row, { status: 'Signed' })) && !('seat' in callRow('p1', { ...row, seat: '2' }, undefined)),
    'officeCalls: draft only for a Draft contract; a seat only when it is a number');
  const index = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'personnelIndex.ts'), 'utf8');
  check(/body\.op === 'calls' \? \(caller\.owner\.startsWith\('staff:'\) \? await officeCalls\(db, body\.eventId\) : \{ status: 403/.test(index),
    'memberLibrary op calls answers the office only, never a player');
  // Who is at a rehearsal (#rehearsal-panel): a name and a chair, and nothing else, whoever asks.
  const seat = rehearsalSeat({ id: 'p1', ...row, pronunciation: 'eg-ZAM-pul', doubles: ['Piccolo'] } as unknown as Parameters<typeof rehearsalSeat>[0]);
  check(Object.keys(seat).join() === 'id,name,preferredName,instrument,section,seat', `rehearsalPlayers: one player is only ${REHEARSAL_KEYS.join(', ')}: got ${Object.keys(seat).join()}`);
  check(/body\.op === 'rehearsal' \? \(caller\.owner\.startsWith\('staff:'\) \? await rehearsalPlayers\(db, body\.eventId, orgClock\(ORG\.timezone\)\) : \{ status: 403/.test(index),
    'memberLibrary op rehearsal answers the office only');
  const mp = index.slice(index.indexOf('export const memberPart'), index.indexOf('export const memberLibrary'));
  check(mp.indexOf("req.body?.op === 'rehearsal'") > mp.indexOf('await ended(personnelId)') && mp.includes("rehearsalPlayers(getFirestore(), req.body?.eventId, orgClock(ORG.timezone), personnelId)"),
    'memberPart answers who is at a rehearsal only after the member sign-in and the archived-player refusal, as the entry\'s own personnelId');
}

if (failures) {
  console.error(`password setup self-check: ${failures} failure(s)`);
  process.exit(1);
}
console.log('password setup self-check: ok');
