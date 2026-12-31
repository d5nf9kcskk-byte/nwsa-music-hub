/**
 * Mail the Hub sends to players (#messages, personnel orgs, W3b): the ping
 * that says "the office wrote to you", and an announcement's own email.
 *
 * NOBODY IS EMAILED UNLESS THE SENDER TICKED THE BOX (#email-opt-in; Grant,
 * 2026-12-31). Every request, message and player's request carries `email`,
 * and only `email === true` (`asksEmail`) sends one. Missing, as an app copy
 * from before this writes it, means no email. A message's email is a ping:
 * it holds no word of the message and not its subject.
 *
 * Pure, so `memberMail.selfcheck.ts` pins it with no network or mailbox;
 * memberMessages.ts holds the triggers and the reads.
 *
 * WHY THIS IS THE FIRST FREE-TEXT SEND. Every other Hub email is built from
 * stored records. A broadcast's subject and body ARE typed by staff, so the
 * request is held to: Owner or Director only (rules AND re-checked here),
 * recipients read from the stored roster and never from the request, size
 * ceilings (rules: 150 / 5000), a daily cap, reply-to the real sender, and a
 * time-to-live on the `mail` doc (bodies may mention pay).
 */
import { escapeHtml } from './gradeMail.ts';
import type { MailDoc } from './signupConfirmation.ts';
import { parseName } from '../../src/shared/personName.ts';
import type { ContractNotice } from '../../src/shared/memberView.ts';

export const SUBJECT_MAX = 150;
export const BODY_MAX = 5000;
/** Every email the Hub may send in one UTC day, every kind together. The
 *  sending account (Brevo's free plan) sends 300 a day in all and refuses the
 *  rest. So ONE count, `memberMailCaps/<day>.count`, holds every `mail` doc
 *  the personnel functions write (broadcasts, nudges, the office's alerts,
 *  invitations, the links a player asks for, "a password was just set"), and
 *  each kind stops at its own line on it (MAIL_LINE). Pinned in
 *  memberMail.selfcheck.ts and passwordSetup.selfcheck.ts.
 *  ponytail: a UTC day. If Brevo's day starts at another hour, two busy UTC
 *  days can meet inside one of Brevo's; count a rolling 24 hours if that ever
 *  bites. */
export const DAILY_CAP = 300;
/** The top of the day only invitations may use, so a busy day can never use
 *  up the room to invite a whole roster (about 85) in one sitting. */
export const INVITE_RESERVE = 100;
/** Below that, a slice only the office's alerts (a player wrote or asked for
 *  something) and "a password was just set" may use, so a day of broadcasts
 *  cannot use it up first. */
export const OFFICE_RESERVE = 25;
/** Where each kind of mail stops on the day's one count. */
export const MAIL_LINE = {
  /** Invitations from Personnel: the whole day. */
  invite: DAILY_CAP,
  /** The office's alerts and "a password was just set". */
  office: DAILY_CAP - INVITE_RESERVE,
  /** Broadcasts, nudges, and the password links a player asks for. */
  broadcast: DAILY_CAP - INVITE_RESERVE - OFFICE_RESERVE,
} as const;
/** One request may not reach more people than this (a roster is ~85). */
export const MAX_RECIPIENTS = 200;
/** `mail` docs bodies may mention pay: gone after 30 days. Needs the Firestore
 *  TTL policy on `mail.expireAt` (go-live step in the W3b note). */
export const MAIL_TTL_MS = 30 * 86_400_000;
/** The Sent list and its per-player docs: a season's history, then gone. */
export const RECORD_TTL_MS = 90 * 86_400_000;
/** Send later (#send-later): a message whose time came this long ago and was
 *  never claimed (the sweep could not run) is not sent: Sent reads it as not
 *  sent (officeCore STALE_MS, the same day). */
export const SEND_LATE_LIMIT_MS = 86_400_000;
/** A send time at most this far ahead (the rules say the same). */
export const SEND_AHEAD_MAX_MS = 366 * 86_400_000;
/** The office's alert (per player) and a contract's email go at most this often. */
export const NUDGE_EVERY_MS = 2 * 3_600_000;

const DOC_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const isDocId = (v: unknown): v is string => typeof v === 'string' && DOC_ID_RE.test(v);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `call`: the players one call (concert or rehearsal) calls, `playersCalled`. */
export type Audience = 'all' | 'section' | 'person' | 'call';
export interface BroadcastRequest {
  byEmail: string;
  subject: string;
  body: string;
  audience: Audience;
  section?: string;
  personnelId?: string;
  eventId?: string;
  /** The sender ticked the email box (#email-opt-in). */
  email: boolean;
  /** An announcement's own email: which post. Never a message on the Hub. */
  postId?: string;
}

/** Did the sender tick the email box? The one test, on a broadcast, a thread
 *  message and a player's request. Anything but `true` sends no email. */
export const asksEmail = (doc: { email?: unknown } | null | undefined): boolean => doc?.email === true;

/** A request from an app copy older than the email box: it cannot say whether
 *  an email was wanted, and its screen promised one. */
export const OLD_COPY_WORDS = 'Nothing was sent and nobody was emailed. This was sent from an old copy of the Hub. Tap Refresh, then send it again.';
export const NOT_TICKED_WORDS = 'Nobody was emailed, because the email box was not ticked.';

/** The request as the rules shaped it, checked again: null when anything is off. */
export function parseRequest(raw: unknown): BroadcastRequest | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const { byEmail, subject, body, audience, section, personnelId, eventId, postId } = r;
  if (typeof byEmail !== 'string' || !byEmail.includes('@')) return null;
  if (typeof subject !== 'string' || !subject.trim() || subject.length > SUBJECT_MAX) return null;
  if (typeof body !== 'string' || !body.trim() || body.length > BODY_MAX) return null;
  if (audience === 'section' && (typeof section !== 'string' || !section.trim())) return null;
  if (audience === 'person' && !isDocId(personnelId)) return null;
  if (audience === 'call' && !isDocId(eventId)) return null;
  if (audience !== 'all' && audience !== 'section' && audience !== 'person' && audience !== 'call') return null;
  if (postId !== undefined && !isDocId(postId)) return null;
  return {
    byEmail, subject: subject.trim(), body, audience, email: asksEmail(r),
    ...(postId !== undefined ? { postId } : {}),
    ...(audience === 'section' ? { section: String(section).trim() } : {}),
    ...(audience === 'person' ? { personnelId: String(personnelId) } : {}),
    ...(audience === 'call' ? { eventId: String(eventId) } : {}),
  };
}

/** An Owner or Director entry (either spelling of the role, as the rules read it). */
export function isStaffEntry(d: Record<string, unknown> | undefined): boolean {
  if (!d) return false;
  const roles = Array.isArray(d.roles) ? d.roles : [d.role ?? 'director'];
  return roles.some(r => r === 'owner' || r === 'director');
}

export interface Person { id: string; data: Record<string, unknown> }
/** `hub`: the message is on the player's page and no email was asked for. */
export type ToState = 'hub' | 'queued' | 'no-address' | 'shared' | 'failed' | 'sent';
export interface Plan {
  /** One `mail` doc each. */
  send: { personnelId: string; name: string; to: string }[];
  /** Counted, named, and never silently dropped. */
  skipped: { personnelId: string; name: string; state: 'no-address' }[];
  /** On an address already mailed for `with` (a family email): one mail
   *  between them, and a Sent row for this player that says so. */
  shared: { personnelId: string; name: string; state: 'shared'; with: string }[];
}

const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/**
 * Is this player in a section, for a message to it? A Contracted player whose
 * roster row says so, or anyone still playing (a SubList player too) with an
 * extra seat there on the next concert (`extra`, sectionDoublers). The one
 * answer: Write to players and an announcement's phone alert both ask it.
 */
export function inSection(p: Person, section: unknown, extra: ReadonlySet<string>): boolean {
  if (p.data.status === 'Contracted') return extra.has(p.id) || same(p.data.section, section);
  return p.data.status === 'SubList' && extra.has(p.id);
}

/**
 * Who a request reaches: ROSTER people only (a `personnel` row), the stored
 * address, one mail per person. `all` and `section` mean Contracted players;
 * `person` may name a SubList player too. Inactive people are never mailed.
 * `also` is the ids the request reaches beyond that, worked out by the caller
 * from the calendar: for `call`, the players the call calls (`playersCalled`,
 * subs included); for `section`, the players with an extra seat in that
 * section on the next concert (`sectionDoublers`, #doubling). Either way a
 * SubList player counts and an Inactive one never does. For `section` that is
 * on purpose: a sub who doubles in the section sits with it on the next
 * concert, so the section's message is theirs too.
 * A shared address is mailed once (two players on one family email), and the
 * second player's row says so.
 */
export function planRecipients(
  req: Pick<BroadcastRequest, 'audience' | 'section' | 'personnelId'>,
  people: Person[],
  emailOf: (personnelId: string) => unknown,
  also: ReadonlySet<string> = new Set(),
): Plan {
  const chosen = people.filter(p => {
    const status = p.data.status;
    const playing = status === 'Contracted' || status === 'SubList';
    if (!isDocId(p.id)) return false;
    if (req.audience === 'person') return p.id === req.personnelId && playing;
    if (req.audience === 'call') return also.has(p.id) && playing;
    if (req.audience === 'section') return inSection(p, req.section, also);
    return req.audience === 'all' && status === 'Contracted';
  }).slice(0, MAX_RECIPIENTS);
  const plan: Plan = { send: [], skipped: [], shared: [] };
  const seen = new Map<string, string>();
  for (const p of chosen) {
    const name = String(p.data.name ?? '').slice(0, 120);
    const raw = String(emailOf(p.id) ?? '').trim();
    if (!EMAIL_RE.test(raw)) { plan.skipped.push({ personnelId: p.id, name, state: 'no-address' }); continue; }
    const first = seen.get(raw.toLowerCase());
    if (first !== undefined) { plan.shared.push({ personnelId: p.id, name, state: 'shared', with: first }); continue; }
    seen.set(raw.toLowerCase(), name);
    plan.send.push({ personnelId: p.id, name, to: raw });
  }
  return plan;
}

/** A title before a name, never a greeting: "Dr. Maria Lopez" is Maria. */
const HONORIFIC = /^(dr|mr|mrs|ms|miss|mx|prof|professor|rev|fr|sir|dame|maestro|maestra)\.?$/i;

/** What the player is called in a greeting: "Goes by", else the first word of
 *  the first name (parseName: "Kowalczyk, Dominik J." is Dominik), past any
 *  title. The surname only when there is nothing else. */
export function greetingName(data: Record<string, unknown>): string {
  const pref = String(data.preferredName ?? '').trim();
  if (pref) return pref;
  const { first, last } = parseName(String(data.name ?? ''));
  return first.split(' ').find(w => w && !HONORIFIC.test(w)) ?? (HONORIFIC.test(last) ? '' : last);
}

/** `{name}` in the typed text becomes the player's name; nothing else is a template. */
export function mergeName(text: string, name: string): string {
  return text.replace(/\{name\}/gi, name);
}

export interface MemberMail extends MailDoc {
  replyTo: string;
  expireAt: Date;
  /** What the status writeback reads to find the player's row. */
  memberMail: { queueId: string; personnelId: string };
}

/**
 * Why this player got the email, one line at its foot: everyone, a section
 * by name, or one call by name (`callName`, contractLabel's words). A message
 * to one player needs no line. Never merged: `{name}` is for typed text only.
 */
export function audienceLine(req: Pick<BroadcastRequest, 'audience' | 'section'>, callName = ''): string {
  const to = req.audience === 'all' ? 'all contracted players'
    : req.audience === 'section' ? `the ${String(req.section ?? '').trim()} section`
    : req.audience === 'call' ? `the players on ${callName.trim() || 'one call'}`
    : '';
  return to ? `You are getting this because it went to ${to}.` : '';
}

/** A message to players as it stands in each player's own thread: the subject,
 *  the text with their name in it, and who else got it. */
export function broadcastText(req: BroadcastRequest, recipientName: string, callName?: string): string {
  return [mergeName(req.subject, recipientName), mergeName(req.body, recipientName).trim(), audienceLine(req, callName)].filter(Boolean).join('\n\n');
}

/** An ANNOUNCEMENT's email for one player (#announce-email). Subject, body, sender: typed by staff, escaped here. */
export function buildBroadcastMail(args: {
  req: BroadcastRequest; queueId: string; personnelId: string; to: string; recipientName: string;
  senderName: string; orgName: string; now: number; callName?: string;
}): MemberMail {
  const { req, queueId, personnelId, to, recipientName, senderName, orgName, now } = args;
  const sender = senderName.trim().slice(0, 80) || req.byEmail;
  const why = audienceLine(req, args.callName);
  const text = `${mergeName(req.body, recipientName).trim()}\n\nFrom ${sender}\n${orgName}\nReply to this email to reach ${sender}.${why ? `\n\n${why}` : ''}`;
  return {
    to: [to],
    replyTo: req.byEmail,
    message: { subject: mergeName(req.subject, recipientName), text, html: `<p>${escapeHtml(text).replace(/\r?\n/g, '<br>')}</p>` },
    expireAt: new Date(now + MAIL_TTL_MS),
    memberMail: { queueId, personnelId },
  };
}

/** "The office wrote to you": the ping for a thread message and for a message
 *  to players. No message text and no subject, because either may mention pay. */
export function buildNudgeMail(args: { to: string; recipientName: string; orgName: string; url: string; now: number }): MailDoc & { expireAt: Date } {
  const { to, recipientName, orgName, url, now } = args;
  const text = `Hi ${recipientName},\n\nThe ${orgName} office sent you a message. Open the Hub and tap Messages to read it:\n${url}\n\nAnswer it there. A reply to this email does not reach the conversation.`;
  return {
    to: [to],
    message: { subject: `A message from the ${orgName} office`, text, html: `<p>${escapeHtml(text).replace(/\r?\n/g, '<br>')}</p>` },
    expireAt: new Date(now + MAIL_TTL_MS),
  };
}

/**
 * An address inside the Hub: a player's own page (`director`, where a player
 * signs in and reads their messages) or a staff screen (`director/<tab>`).
 * Never the public front page, which has no Messages.
 */
export const hubLink = (publicUrl: string, tab?: string) => new URL(tab ? `director/${tab}` : 'director', publicUrl).href;

export type OfficeAlertKind = 'message' | 'request' | 'sick';

/** A player's sick notice (#sick-notice; Grant, 2026-12-31: "Make the office
 *  get emailed when a player writes in sick"): the ONE player's record that
 *  emails with no tick. Read from the stored kind, never from a flag and never
 *  by looking for words in what they wrote. */
export const isSickNotice = (doc: { kind?: unknown } | null | undefined): boolean => doc?.kind === 'sick';

/**
 * "A player wrote to the office": to the office's own inbox (ORG.contactEmail),
 * so a player who writes "I am sick" on a concert day reaches a person. Who,
 * and where to read it; never what they wrote, which may mention pay. It takes
 * no text to put in, so it cannot carry any. `call`: which rehearsal or
 * concert a sick notice names, in the calendar's own words.
 */
export function buildOfficeAlertMail(args: { to: string; playerName: string; kind: OfficeAlertKind; appName: string; url: string; now: number; call?: string }): MailDoc & { expireAt: Date } {
  const { to, kind, appName, url, now } = args;
  const who = args.playerName.trim().slice(0, 120) || 'A player';
  const [did, screen, verb] = kind === 'message'
    ? ['wrote to the office', 'Messages', 'read it']
    : kind === 'sick' ? ['sent a sick notice', 'Requests', 'read it']
    : ['sent the office a request', 'Requests', 'answer it'];
  const call = kind === 'sick' && args.call ? `\nFor: ${args.call.slice(0, 200)}\n\n` : ' ';
  const text = `${who} ${did} in the ${appName}.${call}Open the Admin Panel, ${screen}, to ${verb}:\n${url}\n\nThis email does not include what they wrote.`;
  return {
    to: [to],
    message: { subject: `A player ${did} in the ${appName}`, text, html: `<p>${escapeHtml(text).replace(/\r?\n/g, '<br>')}</p>` },
    expireAt: new Date(now + MAIL_TTL_MS),
  };
}

/** The UTC day a cap counter belongs to: `memberMailCaps/<this>`. */
export const capDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/** The count after `n` more mails, or null when that would pass `line` (a MAIL_LINE). */
export function withinCap(used: number, n: number, line: number): number | null {
  return used + n <= line ? used + n : null;
}

/** Has one gone out too recently for another? Asked by queueThrottled alone,
 *  for the office's alert and a contract's email. A ping the office ticked is
 *  never held back. */
export const nudgeDue = (lastNudgedAt: unknown, now: number) =>
  typeof lastNudgedAt !== 'number' || now - lastNudgedAt >= NUDGE_EVERY_MS;

/** A thread's one-line preview: what the inbox shows, never the whole message. */
export const preview = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 140);

/**
 * Can this player open the Hub (#21): one of their `directors` entries is a
 * member entry with a password set. The nudge and the contract email go only
 * then; anyone else hears from their invitation first.
 */
export function signsInMember(entries: readonly Record<string, unknown>[]): boolean {
  return entries.some(d => Array.isArray(d.roles) && d.roles.length === 1 && d.roles[0] === 'member' && d.passwordSet === true);
}

/**
 * "Your contract is ready / was updated / was withdrawn" (#contract-mail):
 * what it is for and where to read it. Never the contract's words and never
 * an amount: it takes neither, so it can carry neither. Replies go to the
 * office.
 */
export function buildContractMail(args: {
  to: string; recipientName: string; orgName: string; officeEmail: string;
  what: string; kind: ContractNotice; url: string; now: number;
}): MailDoc & { expireAt: Date; replyTo?: string } {
  const { to, recipientName, orgName, officeEmail, what, kind, url, now } = args;
  const done = kind === 'ready' ? 'is ready' : kind === 'updated' ? 'was updated' : 'was withdrawn';
  const read = kind === 'ready' ? 'Read it under Contract and pay, and accept it there' : 'Read the new version under Contract and pay';
  const text = kind === 'withdrawn'
    ? `Hi ${recipientName},\n\nYour ${orgName} contract for ${what} was withdrawn. Questions: the office. Reply to this email to reach them.`
    : `Hi ${recipientName},\n\nYour ${orgName} contract for ${what} ${done}. ${read}:\n${url}\n\n`
      + 'This email does not include the contract or any amounts. Questions? Reply to this email to reach the office.';
  return {
    to: [to],
    ...(EMAIL_RE.test(officeEmail) ? { replyTo: officeEmail } : {}),
    message: { subject: `Your contract for ${what} ${done}`.slice(0, SUBJECT_MAX), text, html: `<p>${escapeHtml(text).replace(/\r?\n/g, '<br>')}</p>` },
    expireAt: new Date(now + MAIL_TTL_MS),
  };
}

/**
 * The Trigger Email extension's error, in the office's words: a player's card,
 * the office. The school's `plainMailError` (mailStatus.ts) speaks of students
 * and directors and is left as it is. No long dashes.
 */
export function memberMailError(raw: string): string {
  const t = raw.trim();
  if (!t) return 'The mail server refused it and gave no reason.';
  if (/credential|invalid login|535|authenticat/i.test(t)) return 'The Hub’s email account is not signed in, so nothing could send. Check the Hub’s mail settings.';
  if (/enotfound|econnrefused|etimedout|timed? ?out|connection/i.test(t)) return 'Could not reach the mail server. It may be a short outage. Try again later.';
  if (/\brate[ -]?limit(?:ed|ing)?\b|too many|quota/i.test(t)) return 'The mail account hit its sending limit. Wait a while and try again.';
  if (/recipient|no such user|mailbox|address/i.test(t)) return 'The address was rejected. Check the email on the player’s card in Personnel.';
  return t.replace(/^Error:\s*/i, '').replace(/\s*[—–]\s*/g, ', ').slice(0, 200);
}

/**
 * When the day's count starts again, in the org's own time: the count's day
 * is UTC (capDay), so in Atlanta it resets at 7 PM (8 PM in summer), not at
 * midnight. "today at 7:00 PM EST" or "tomorrow at 7:00 PM EST".
 */
export function capResetsAt(now: number, timeZone: string): string {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone });
  const when = day(next) === day(now) ? 'today' : 'tomorrow';
  return `${when} at ${new Date(next).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short' })}`;
}

/** What Sent says when the message is on the Hub but its emails had no room. */
export const pingLimitWords = (now: number, timeZone: string) =>
  `The message is on each player's page in the Hub. Nobody was emailed: the Hub has reached its daily limit for email, which resets ${capResetsAt(now, timeZone)}.`;

/** The refusal when an announcement's email would pass the day's count. */
export const dailyLimitWords = (now: number, timeZone: string) =>
  `The Hub has reached its daily limit for email. Nothing was sent. The limit resets ${capResetsAt(now, timeZone)}. Send it then, or from your own email.`;

/** What a log line may say about a failure: its code, never the error itself
 *  (an error can carry a document's contents, and function logs are kept). */
export const errCode = (err: unknown): string => {
  const c = (err as { code?: unknown } | null)?.code;
  return typeof c === 'string' || typeof c === 'number' ? String(c) : 'no-code';
};
