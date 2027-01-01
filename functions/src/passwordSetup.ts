/**
 * Setting or resetting a password (#password-sign-in, #member-sign-in). ONE
 * implementation for two kinds of entry, chosen by whoever builds the store
 * (passwordSetupStore.ts `entries`), never by the caller:
 *
 *   'member'  a personnel org (AISO, personnelIndex.ts): the players on the
 *             Directors list as `member` entries only. Staff keep Google.
 *   'staff'   the school (index.ts, PR #244): staff entries only, never a
 *             member's. Built and switched off: the function answers nothing
 *             until `features.passwordSignIn` is on.
 *
 * The store hands this file no entry of the other kind, so a link is never
 * sent to, or used on, an address of the wrong kind. The rules agree
 * (firestore.rules / storage.rules honouredSignIn; AISO's generated rules
 * have no staff arm at all).
 *
 * One promise holds the whole design together: NOTHING ABOUT ANYONE'S
 * ACCOUNT CHANGES UNLESS SOMEONE WHO CAN READ THEIR MAIL ASKS FOR IT.
 *
 * Two steps, one emailed link:
 *
 *   request   Anyone may ask for a link for any address. It changes nothing.
 *             If the address is on the Directors list, the Hub emails it a
 *             one-time link; if not, nothing happens. The answer is the same
 *             either way, and takes the same time. Asking never retires an
 *             unused invitation from the office: the invitation keeps
 *             working beside the new link, and setting a password retires
 *             every link the address still holds.
 *
 *   complete  The link opens the Hub's own "choose your password" screen.
 *             Presenting the link's token is the proof of the inbox, and only
 *             then is the account touched: the person's sign-in account is
 *             made afresh with the password the inbox holder chose, and the
 *             entry records it (`boundUid`, `boundAt`, `passwordSet`). The
 *             rules honour a password sign-in on that account only
 *             (firestore.rules honouredSignIn). The person is then told by
 *             email that a password was set.
 *
 * Which account: always a FRESH one, made at completion by the same step the
 * Google tie uses (freshAccount.ts). Whatever stood on the address before is
 * deleted, so every session ever opened on it ends at once. Nothing in the
 * Hub is keyed by account id, so a fresh account loses nothing. When the
 * entry is tied to a Google account (`googleSub`), that Google identity, and
 * no other, is attached to the fresh account, so Sign in with Google keeps
 * opening it. A Google identity that merely sat on the old account is not
 * carried over.
 *
 * The app never creates an account and never sets a password itself.
 *
 * Pure: the sign-in service, the database and the clock are passed in, so
 * the function, the emulator proof and the self-check run the same code.
 */
import { createHash, randomBytes } from 'node:crypto';
import { normaliseEmail, passwordAcceptable, privacyLink, setupLink } from '../../src/shared/passwordSetupLink.ts';
import { freshAccount, type AccountAuth } from './freshAccount.ts';
import { MAIL_LINE, capDay, withinCap } from './memberMail.ts';
// build-org.mjs resolves this to the personnel org's own config.
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };

/** How long an emailed link works. */
export const LINK_LIFETIME_MS = 60 * 60 * 1000;

/**
 * Calls one network address may make in a window, counted SEPARATELY for
 * asking and for completing, so a busy morning of people asking cannot stop
 * anyone finishing. Generous on purpose: a whole campus can sit behind one
 * address. The caps that actually protect an inbox are the ones below.
 */
export const REQUEST_CALLER_LIMIT = { max: 30, windowMs: 15 * 60 * 1000 };
export const COMPLETE_CALLER_LIMIT = { max: 30, windowMs: 15 * 60 * 1000 };
/**
 * Links one inbox may be sent: per hour, and per day. Past either, nothing
 * more is sent and the answer does not change: the links already in the
 * inbox still work, so the real person is never locked out by someone else's
 * asking.
 */
export const ADDRESS_LIMIT = { max: 3, windowMs: 60 * 60 * 1000 };
export const ADDRESS_DAILY_LIMIT = { max: 6, windowMs: 24 * 60 * 60 * 1000 };
/**
 * Invitations the office may send in an hour, everyone together (staff-send).
 * 120, not PR #244's 60: an orchestra invites about 85 players in one
 * sitting. Nobody but an Owner or Director counts against it. Each one also
 * takes its place on the Hub's one daily mail count (takeMail, below).
 */
export const INVITE_LIMIT = { max: 120, windowMs: 60 * 60 * 1000 };
/**
 * Links that ASKING may send in a UTC day, every address together: a count of
 * its own inside the Hub's one daily mail count, where asking also stops at
 * the broadcasts' line (MAIL_LINE.broadcast). So however many addresses are
 * asked for, broadcasts keep most of their room, and the office's alerts and
 * invitations keep all of theirs. Past either, nothing more is sent and the
 * answer does not change, and the office gets one email that day saying so
 * (buildAskedCapMail), so a player whose link did not come can be sent an
 * invitation, which this never stops.
 */
export const ASKED_DAILY_LIMIT = { max: 50, windowMs: 24 * 60 * 60 * 1000 };
/**
 * The school's staff links (#password-sign-in) in an hour, every address
 * together: 60 by asking and, counted apart, 60 the Owner sends. The school
 * keeps no daily mail count (the player functions' memberMailCaps), and its
 * mailbox also carries lesson logs and absence answers.
 */
export const STAFF_LINK_LIMIT = { max: 60, windowMs: 60 * 60 * 1000 };
/**
 * How long an INVITATION works (staff sent it from Personnel). Longer than a
 * link the person asked for themselves, because a player reads the invitation
 * whenever they next read mail, not within the hour. Two weeks, because
 * invitations go out in the busiest gig weeks of the year. Still one use, and
 * a newer link still retires it.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
export const INVITE_LIFETIME_MS = 14 * DAY_MS;
/**
 * Every answer to "request" takes this long, so the time it takes says
 * nothing about the address. It is a fixed budget above the slowest path, a
 * listed address that gets its link: REQUEST_WORST_OPS round trips to the
 * database or the mail queue, each allowed REQUEST_OP_BUDGET_MS, which is a
 * slow one. A round trip is one call on SetupDeps: one read and its write
 * (a transaction reads once, with getAll when it needs two docs).
 * passwordSetup.selfcheck.ts counts the round trips on every path, checks
 * the store's transactions read once, and fails if one more is added
 * without raising this.
 */
export const REQUEST_WORST_OPS = 8;
export const REQUEST_OP_BUDGET_MS = 300;
export const REQUEST_FLOOR_MS = 2500;

export type SetupAuth = AccountAuth;

/**
 * The mail these steps send, and its line on the Hub's one daily mail count
 * (memberMail.ts): an invitation may use the whole day, "a password was just
 * set" stops where the office's alerts stop, and a link a player asks for
 * stops with the broadcasts.
 */
export type SetupMailKind = 'invite' | 'asked' | 'notice';
export const SETUP_MAIL_LINE: Record<SetupMailKind, number> = {
  invite: MAIL_LINE.invite,
  notice: MAIL_LINE.office,
  asked: MAIL_LINE.broadcast,
};
/** May one more `kind` go out, with `used` mails on today's count, `asked` of them links a player asked for? */
export const mailRoom = (kind: SetupMailKind, used: number, asked: number): boolean =>
  withinCap(used, 1, SETUP_MAIL_LINE[kind]) !== null && (kind !== 'asked' || asked < ASKED_DAILY_LIMIT.max);

export interface MailDoc {
  to: string[];
  /** Where a reply goes: the office, so "just reply" reaches a person. */
  replyTo?: string;
  message: { subject: string; text: string; html: string };
}

export interface SetupDeps {
  auth: SetupAuth;
  /** Which kind of entry this store serves (passwordSetupStore.ts). Absent = 'member'. */
  entries?: 'member' | 'staff';
  /** One request at a time per address, shared with the Google step (entryLock.ts). */
  lock<T>(email: string, fn: () => Promise<T>): Promise<T>;
  /** The directors doc for a lowercased address, or undefined when not listed. */
  getDirector(email: string): Promise<Record<string, unknown> | undefined>;
  /** Record the fresh account on an EXISTING directors doc. False if the doc is gone. Never creates one. */
  bind(email: string, uid: string, now: number): Promise<boolean>;
  saveToken(id: string, record: { email: string; expiresAt: number; invite?: true }): Promise<void>;
  /**
   * Throw away every unused link for this address, so only the newest email's
   * link works. With `keepInvites`, an unused invitation (isInvite) stays.
   */
  retireTokens(email: string, keepInvites?: boolean): Promise<void>;
  /** Whose link is this? Read only: the link is NOT used up. Null if there is no such link. */
  peekToken(id: string): Promise<{ email: string } | null>;
  /** Use a token up: the record if it existed and has not expired, else null. Never usable twice. */
  takeToken(id: string, now: number): Promise<{ email: string } | null>;
  sendMail(mail: MailDoc): Promise<void>;
  /**
   * Take one place on today's mail count for a `kind` (mailRoom decides), or
   * false when there is no room. Every sendMail is preceded by one.
   */
  takeMail(kind: SetupMailKind): Promise<boolean>;
  /**
   * Queue `mail` to the office at most once for the UTC `day`, inside the
   * Hub's own daily mail count (memberMail.ts). Never more than one, however
   * often it is asked.
   */
  alertOffice(mail: MailDoc, day: string): Promise<void>;
  /** Count one use of `key`; false once it is over `max` in the window. */
  allow(key: string, max: number, windowMs: number): Promise<boolean>;
  newToken(): string;
  now(): number;
  /** Resolve once the clock has passed `ms`. */
  sleepUntil(ms: number): Promise<void>;
  /** Where the Hub lives, ending in a slash. */
  publicUrl: string;
  appName: string;
}

export const newToken = (): string => randomBytes(32).toString('base64url');
/**
 * Is a stored link an invitation from the office? Marked so since it was
 * issued; one issued before the mark is still known by having more life left
 * than any link a person can ask for.
 */
export const isInvite = (r: { invite?: unknown; expiresAt?: unknown }, now: number): boolean =>
  r.invite === true || (typeof r.expiresAt === 'number' && r.expiresAt - now > LINK_LIFETIME_MS);
/**
 * Tokens are stored hashed: `passwordSetup` never holds a usable link. (The
 * email waiting to be sent, in `mail`, does carry the whole link until it is
 * used or an hour passes. No browser can read `mail`.)
 */
export const tokenId = (token: string): string => createHash('sha256').update(token).digest('hex');
/** A stable, address-free key for a rate-limit doc. */
export const limitKey = (kind: 'req' | 'done' | 'to' | 'day' | 'all', value: string): string =>
  `${kind}_${createHash('sha256').update(value).digest('hex').slice(0, 32)}`;

/**
 * The network address to count a caller by. Google's front end APPENDS the
 * address it saw to X-Forwarded-For, so the LAST entry is the one to trust;
 * everything before it is whatever the caller chose to send.
 */
export function callerAddress(forwardedFor: string | undefined, remote: string | undefined): string {
  const hops = (forwardedFor ?? '').split(',').map(s => s.trim()).filter(Boolean);
  return hops.length ? hops[hops.length - 1] : (remote || 'unknown');
}

/** An entry's name is its address, so "/" can never be part of one. */
export function looksLikeEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email);
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/**
 * Who the emails come from and where the Hub is. A player who has never heard
 * of the Hub must be able to tell, from the email alone, that it is their
 * orchestra's office writing and where to go without the button.
 */
export interface MailOrg {
  appName: string;
  orgFullName: string;
  orgShortName: string;
  /** The Hub's address as printed, no scheme: "app.example.org". */
  hubAt: string;
  /** The office's inbox; every one of these emails replies to it. */
  contactEmail: string;
  /** "What the Hub keeps about you", the public page an invitation links to. */
  privacyUrl: string;
  /** (#password-sign-in) To the school's staff: they turn to the Owner, not to an orchestra's office. */
  staff?: boolean;
}

/** The deps' name and address (the link is made from the same address), the org config for the rest. */
export const mailOrg = (deps: Pick<SetupDeps, 'appName' | 'publicUrl' | 'entries'>): MailOrg => ({
  appName: deps.appName,
  orgFullName: ORG.orgFullName,
  orgShortName: ORG.orgShortName,
  hubAt: deps.publicUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''),
  contactEmail: ORG.contactEmail,
  privacyUrl: privacyLink(deps.publicUrl),
  ...(deps.entries === 'staff' ? { staff: true } : {}),
});

/** A paragraph; a list is lines of one paragraph; `{ link }` is the one-time link, or with `label`, another page. */
type Para = string | string[] | { link: string; label?: string };

/**
 * The one-time link, drawn as a large button (#tech-averse): a plain blue line
 * of text is easy to miss on a phone, and easy to miss with a finger. Inline
 * styles only, which every mail app keeps. The text part still has the bare
 * link on its own line.
 */
const BUTTON = 'display:inline-block;padding:14px 22px;border-radius:10px;background:#1f2937;color:#ffffff;font-size:18px;font-weight:bold;text-decoration:none;';

function renderMail(email: string, org: MailOrg, subject: string, body: Para[]): MailDoc {
  const paras: Para[] = ['Hello,', ...body, org.staff ? ['Questions? Ask the Owner of the Hub.', org.appName]
    : ['Questions? Just reply to this email.', `The ${org.orgShortName} office`]];
  const text = paras.map(p => typeof p === 'string' ? p : Array.isArray(p) ? p.join('\n')
    : p.label ? `${p.label}: ${p.link}` : p.link).join('\n\n');
  const html = paras.map(p => `<p>${typeof p === 'string' ? escapeHtml(p)
    : Array.isArray(p) ? p.map(escapeHtml).join('<br>')
      : p.label ? `<a href="${escapeHtml(p.link)}">${escapeHtml(p.label)}</a>`
        : `<a href="${escapeHtml(p.link)}" style="${BUTTON}">Choose my password</a>`}</p>`).join('');
  return { to: [email], ...(org.staff ? {} : { replyTo: org.contactEmail }), message: { subject, text, html } };
}

/** Which phones can run the Hub, in every email with a password link (#23). */
export const PHONES_LINE = 'The Hub needs an iPhone with iOS 16.4 or newer, or an Android phone with a current version of Chrome. If your phone is older, please update it first.';

/**
 * Using the Hub on a phone, in an invitation (#phone-setup). A bookmark is
 * enough, so it comes first; the steps for a Home Screen icon are on the
 * player's page, shown on the phone it is for (InstallCoach.tsx). A player
 * could not follow the menu-by-menu version this replaced (2026-12-18).
 */
export const installLine = (hubAt: string): string[] => [
  `To use the Hub on your phone, you do not need to install anything. Open ${hubAt} in your phone's web browser (Safari on an iPhone, Chrome on Android), sign in, and save it as a bookmark. News and messages from the office are in the Hub, and most of them are not sent by email, so please open it often.`,
  'Once you are signed in on your phone, the Hub shows you step by step how to save the bookmark, and how to put a Hub icon on your Home Screen if you want one. An iPhone needs that icon to buzz you when a call changes on the day.',
];

/**
 * Getting in, as three numbered steps (#tech-averse): what to tap, what to
 * choose, and what they will see. A player unsure of the technology reads the
 * whole road before setting out.
 */
export const INVITE_STEPS: Para[] = [
  'Getting in takes about two minutes:',
  [
    '1. Tap or click the link below.',
    '2. Choose a password you will remember. A short phrase works well.',
    '3. Sign in with your email and that password. Your own page opens, with your next rehearsal at the top.',
  ],
];

/** For a player who would rather not use the Hub, or gets stuck: a person, by reply. */
export const PAPER_REPLY = 'Stuck, or would you rather have your music and contract on paper? Reply to this email. A person in the office reads every reply and will help.';

export function buildSetupMail(email: string, link: string, org: MailOrg, invite = false): MailDoc {
  const { appName, hubAt } = org;
  if (invite) {
    return renderMail(email, org, `The ${org.orgShortName} office invited you to the ${appName}`, [
      `The office of the ${org.orgFullName} has invited you to the ${appName}, where you will find your calls, your parts and your contract. The Hub is at ${hubAt}, and your sign-in is ${email}.`,
      ...INVITE_STEPS,
      { link },
      ...installLine(hubAt),
      PHONES_LINE,
      PAPER_REPLY,
      'To reach the office once you are in, use Messages.',
      `The link works once, for ${INVITE_LIFETIME_MS / DAY_MS} days. After that, go to ${hubAt} and tap "Set up or reset my password". You are getting this email because the office added you to the Hub.`,
      { link: org.privacyUrl, label: 'What the Hub keeps about you' },
    ]);
  }
  return renderMail(email, org, `${appName}: choose your password`, [
    `Someone asked to set or reset the password for ${email} on the ${appName}, at ${hubAt}.`,
    'If that was you, open this link and choose your password:',
    { link },
    ...(org.staff ? [] : [PHONES_LINE]),
    'The link works once, for one hour. If it was not you, ignore this email. Nothing has changed, and nothing will unless the link is used.',
  ]);
}

/**
 * To the office, once a day at most, when asking has no room left today
 * (ASKED_DAILY_LIMIT, or the broadcasts' line). It names no address.
 */
export function buildAskedCapMail(org: MailOrg): MailDoc {
  const text = [
    `Today the ${org.appName} has sent as many password links as people may ask for in one day.`,
    'Until tomorrow, asking for a link sends nothing.',
    'If a player tells you their link has not come, send them an invitation from Personnel. Invitations keep room of their own.',
  ].join('\n\n');
  return {
    to: [org.contactEmail],
    message: { subject: `${org.appName}: password links are paused for now`, text, html: text.split('\n\n').map(p => `<p>${escapeHtml(p)}</p>`).join('') },
  };
}

/** Sent after a password is set, so its owner hears about it even if someone else did it. No link, no password. */
export function buildDoneMail(email: string, org: MailOrg): MailDoc {
  return renderMail(email, org, `${org.appName}: a password was just set`, [
    `A password was just set for ${email} on the ${org.appName} (${org.hubAt}), using a link that was emailed to this address.`,
    'If that was you, there is nothing more to do.',
    `If it was not you, go to ${org.hubAt}, tap "Set up or reset my password" to choose a new one, and ${org.staff ? 'tell the Owner of the Hub' : 'reply to this email to tell the office'}.`,
  ]);
}

/** 'ok' is the answer whether or not the address is listed. */
export type RequestOutcome = 'ok' | 'limited';

async function requestNow(deps: SetupDeps, rawEmail: unknown, caller: string): Promise<RequestOutcome> {
  if (!await deps.allow(limitKey('req', caller), REQUEST_CALLER_LIMIT.max, REQUEST_CALLER_LIMIT.windowMs)) return 'limited';
  const email = normaliseEmail(rawEmail);
  if (!looksLikeEmail(email)) return 'ok';
  // The school counts every address first and looks at the list last. A player's asking keeps its own order.
  const listLast = deps.entries === 'staff';
  if (!listLast && !await deps.getDirector(email)) return 'ok';
  if (!await deps.allow(limitKey('to', email), ADDRESS_LIMIT.max, ADDRESS_LIMIT.windowMs)) return 'ok';
  if (!await deps.allow(limitKey('day', email), ADDRESS_DAILY_LIMIT.max, ADDRESS_DAILY_LIMIT.windowMs)) return 'ok';
  if (listLast && !await deps.getDirector(email)) return 'ok';
  if (!await deps.takeMail('asked')) {
    // Nothing is sent, so the office hears about it (once a day) instead of a player.
    await deps.alertOffice(buildAskedCapMail(mailOrg(deps)), capDay(deps.now())).catch(() => { /* the answer is the same either way */ });
    return 'ok';
  }
  await issueLink(deps, email);
  return 'ok';
}

/**
 * One live link per address: a new one retires the ones before it. The
 * newest email in the inbox is always the one that works. (Past a cap
 * nothing new is issued, so nothing is retired either.) The one exception: a
 * link someone ASKED for leaves an unused invitation working beside it, so
 * asking in a player's name never undoes the office's invitation. A new
 * invitation retires everything.
 */
async function issueLink(deps: SetupDeps, email: string, invite = false): Promise<void> {
  await deps.retireTokens(email, !invite);
  const token = deps.newToken();
  await deps.saveToken(tokenId(token), invite
    ? { email, expiresAt: deps.now() + INVITE_LIFETIME_MS, invite: true }
    : { email, expiresAt: deps.now() + LINK_LIFETIME_MS });
  await deps.sendMail(buildSetupMail(email, setupLink(deps.publicUrl, token, email, invite), mailOrg(deps), invite));
}

/** 'limited': the invitations' hourly cap. 'full': no room left on today's mail count. */
export type StaffSendOutcome = 'sent' | 'not-listed' | 'limited' | 'full';

/**
 * (#password-sign-in, the school) The Owner sends one listed staff member a
 * link (Directors screen). It is the same one-hour link by the same email,
 * not an invitation, and it too changes nothing until the person uses it. It
 * does not count against that inbox's hourly and daily caps, nor against
 * everyone's asking: those can be used up by anyone asking in the person's
 * name, and the Owner is who a person turns to when that has happened. The
 * caller (index.ts) has already established that it IS the Owner asking.
 */
export async function ownerSendLink(deps: SetupDeps, rawEmail: unknown): Promise<'sent' | 'not-listed' | 'limited'> {
  const email = normaliseEmail(rawEmail);
  if (!looksLikeEmail(email) || !await deps.getDirector(email)) return 'not-listed';
  // Before anything is retired: a refused send leaves the last link working.
  if (!await deps.takeMail('invite')) return 'limited';
  await issueLink(deps, email);
  return 'sent';
}

/**
 * Staff invite one listed player (Personnel → the person → Invite). It is the
 * same kind of link by the same email, and it too changes nothing until the
 * player uses it. It lasts two weeks (INVITE_LIFETIME_MS) and does not count
 * against that inbox's hourly and daily caps: those can be used up by anyone
 * asking in the player's name, and the office is who a player turns to when
 * that has happened. The caller (personnelIndex.ts) has already established
 * that an Owner or Director is asking. Invitations have their own hourly cap
 * (INVITE_LIMIT), which nobody's asking counts against.
 */
export async function staffSendLink(deps: SetupDeps, rawEmail: unknown): Promise<StaffSendOutcome> {
  const email = normaliseEmail(rawEmail);
  if (!looksLikeEmail(email) || !await deps.getDirector(email)) return 'not-listed';
  if (!await deps.allow(limitKey('all', 'invited'), INVITE_LIMIT.max, INVITE_LIMIT.windowMs)) return 'limited';
  // Before anything is retired: a refused invitation leaves the last one working.
  if (!await deps.takeMail('invite')) return 'full';
  await issueLink(deps, email, true);
  return 'sent';
}

/** `caller` is the caller's network address (callerAddress above). */
export async function requestSetup(deps: SetupDeps, rawEmail: unknown, caller: string): Promise<RequestOutcome> {
  const started = deps.now();
  try {
    return await requestNow(deps, rawEmail, caller);
  } finally {
    // Whatever happened, the answer leaves no sooner than this.
    await deps.sleepUntil(started + REQUEST_FLOOR_MS);
  }
}

/**
 * Why a completion did not happen. These names are for the tests and the
 * proof. The CALLER is told only "limited" (decided before the link is
 * looked at) and "busy" (the link was found but not used); both leave the
 * link usable. Every other failure gets one and the same answer (the
 * function in index.ts), so a failed attempt says nothing about the link,
 * the address or the list.
 */
export type CompleteOutcome =
  | { status: 'done'; email: string }
  /** The password is too short, too long, or is the email address itself. The link is used up all the same. */
  | { status: 'weak' }
  /** The link is unknown, used, retired, expired, or its person is no longer listed; or something failed after it was used up. */
  | { status: 'expired' }
  /** Too many tries from this network address. Nothing was looked at; the link still works. */
  | { status: 'limited' }
  /** Another request for this person is still running, or something failed before the link was used. It still works. */
  | { status: 'busy' };

export async function completeSetup(
  deps: SetupDeps, token: unknown, password: unknown, caller: string,
): Promise<CompleteOutcome> {
  let spent = false;
  try {
    return await completeNow(deps, token, password, caller, () => { spent = true; });
  } catch {
    // Nothing escapes as a fault the function would answer "bad link" (400),
    // which the page takes as "throw the link away". Before the link was used
    // up it still works: "busy", try again. After, it is gone: "expired".
    // That includes a claim that could not be had in time (entryLock's
    // hub/busy), which is thrown before anything is looked at.
    return { status: spent ? 'expired' : 'busy' };
  }
}

async function completeNow(
  deps: SetupDeps, token: unknown, password: unknown, caller: string, onSpent: () => void,
): Promise<CompleteOutcome> {
  if (!await deps.allow(limitKey('done', caller), COMPLETE_CALLER_LIMIT.max, COMPLETE_CALLER_LIMIT.windowMs)) return { status: 'limited' };
  if (typeof token !== 'string' || !token) return { status: 'expired' };
  // Whose link is it? Looked up WITHOUT using it up, so that the person's
  // claim can be taken first: a link must not be spent while this waits on
  // a claim that a request which died left behind.
  const named = await deps.peekToken(tokenId(token));
  if (!named) return { status: 'expired' };
  const email = named.email;
  // One request at a time per person, the Google step's requests included
  // (entryLock.ts): the link is used up, the entry read, the account
  // replaced and the record written with no other request for this person
  // in between.
  const outcome = await deps.lock(email, async (): Promise<CompleteOutcome | 'recorded'> => {
    // The token is used up HERE, before anything else is looked at: a link
    // works once, whether or not what follows succeeds. A failure leaves at
    // worst an account the entry does not name, which the rules refuse, and
    // the person asks for a new link. (The token is never compared with a
    // stored secret, so there is no comparison to time: its hash is the name
    // of the record, and the lookup finds that record or does not.)
    const record = await deps.takeToken(tokenId(token), deps.now());
    if (record) onSpent();
    if (!record || record.email !== email) return { status: 'expired' };
    // The screen checks these before it sends, so a person never loses a link
    // to a typo. They are checked again here because the screen is not the
    // only thing that can call this.
    if (!passwordAcceptable(password) || normaliseEmail(password) === email) return { status: 'weak' };
    // Still on the list at this moment, not just when the link was sent.
    const director = await deps.getDirector(email);
    if (!director) return { status: 'expired' };

    // The account that gets recorded is ALWAYS a fresh one (freshAccount.ts).
    // The only thing attached to it besides the password is the Google
    // identity the ENTRY names, if it names one.
    const googleSub = typeof director.googleSub === 'string' ? director.googleSub : '';
    const uid = await freshAccount(deps.auth, {
      email,
      password,
      ...(googleSub ? { google: { providerId: 'google.com', uid: googleSub, email } } : {}),
    });
    // An account on the address was switched off on purpose. A link must not
    // be a way to switch it back on.
    if (!uid) return { status: 'expired' };
    return await deps.bind(email, uid, deps.now()) ? 'recorded' : { status: 'expired' };
  });
  if (outcome !== 'recorded') return outcome;
  // The password is set: every other link the address still holds (an unused
  // invitation, an earlier email) has done its job. If this fails they expire
  // on their own; the password stands either way.
  try { await deps.retireTokens(email); } catch { /* they expire on their own */ }
  // Tell the person, at the address the link went to. If the notice cannot
  // be sent the password is still set; that is not a reason to fail.
  try { if (await deps.takeMail('notice')) await deps.sendMail(buildDoneMail(email, mailOrg(deps))); } catch { /* the password stands */ }
  return { status: 'done', email };
}
