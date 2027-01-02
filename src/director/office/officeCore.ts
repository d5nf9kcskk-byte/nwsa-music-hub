/**
 * The pure parts of messages to players (#messages, personnel orgs): types,
 * unread marks, section-link ids, and a preview of who a broadcast reaches.
 * `officeCore.selfcheck.ts` pins them (and checks the preview against the
 * server's own planRecipients, so the screen cannot promise what the
 * function will not do).
 */
import { richTextToPlain } from '../../shared/richTextParse.ts';

export interface ThreadSummary {
  personnelId: string; name: string; lastAt: number; lastFrom: 'member' | 'staff'; lastText: string;
  staffReadAt?: number; memberReadAt?: number;
  /** The newest message to many players in this thread (Write to players). It is
   *  no turn in the conversation, so `last*` stays as it was, unless the thread
   *  holds nothing else: then `lastAt` equals it. */
  broadcastAt?: number;
}
/** A conversation's newest line. The server keeps its first 140 letters (`preview` in functions/src/memberMail.ts), so a line
 *  that long was cut, most often inside a word. */
export const newestLine = (t: string) => (t.length < 140 ? t : `${t.replace(/\s+\S*$/, '')}…`);
/** `pending`: written on this device and not yet in the Hub (offline). */
export interface ThreadMessage { id: string; from: 'member' | 'staff'; text: string; at: number; byName?: string; pending?: boolean }
/** What a send button hears back: in the Hub, waiting on this device, refused by the rules, or failed. */
export type SendResult = 'sent' | 'queued' | 'refused' | 'failed';
/** `call`: everyone one concert or rehearsal calls (`playersCalled`), subs included. */
export type Audience = 'all' | 'section' | 'person' | 'call';
export interface Broadcast {
  id: string; byEmail: string; subject: string; body: string; audience: Audience;
  section?: string; personnelId?: string; eventId?: string; queuedAt: number;
  /** Send later (#send-later): the time it goes out. No `status` until the
   *  function's minute sweep claims it ('sending'); until then Cancel deletes it. */
  sendAt?: number;
  status?: 'sending' | 'queued' | 'refused';
  /** Why it was refused; on one that did go, why nobody was emailed. */
  reason?: string;
  /** The sender ticked the email box (#email-opt-in). `postId`: an announcement's email. */
  email?: boolean; postId?: string;
  /** The function's plan, then the mail extension's verdicts as they land.
   *  `hub`: how many players have it on their page. */
  counts?: { hub?: number; send: number; noAddress: number; shared?: number; sent?: number; failed?: number };
}
/** `hub`: on the player's page, and no email was asked for. */
export type ToState = 'hub' | 'queued' | 'sent' | 'failed' | 'no-address' | 'shared';
export interface BroadcastTo { personnelId: string; name: string; state: ToState; error?: string; with?: string; updatedAt?: number }

/** Ceilings the rules hold (firestore.rules memberMailOk / threadMessageOk). */
export const SUBJECT_MAX = 150;
export const BODY_MAX = 5000;
export const MESSAGE_MAX = 2000;
/** Where broadcasts stop on the Hub's one daily mail count (memberMail.ts
 *  MAIL_LINE.broadcast), shown on the Write screen. The rest of the day is kept
 *  for invitations and the office's alerts. */
export const DAILY_MAIL_CAP = 175;
/** The day's ONE mail count is filed under the UTC day (memberMail.ts capDay):
 *  `memberMailCaps/<this>`. */
export const mailCapDay = (now: number) => new Date(now).toISOString().slice(0, 10);
/** How many emails Write may still send today: the line less the day's count,
 *  which invitations, alerts and nudges take places on too. */
export const mailLeft = (count: unknown) => Math.max(0, DAILY_MAIL_CAP - (Number(count) || 0));

/** A Social Security or bank-style number typed into a message: 123-45-6789,
 *  123 45 6789 or nine digits in a row. A phone number or a ZIP+4 is not one.
 *  Messages cannot be deleted, so the box refuses it before it is sent. */
export const hasTaxId = (text: string) => /(?:^|\D)\d{3}([- ]?)\d{2}\1\d{4}(?!\d)/.test(text);
/** What every box that refuses one says. */
export const TAX_ID_WORDS = 'Never type a Social Security or bank number here.';

const failure = (e: unknown): 'refused' | 'failed' => ((e as { code?: string } | null)?.code === 'permission-denied' ? 'refused' : 'failed');

/** The answer a send button hears. `race` says whether the write landed or is
 *  waiting on this device (writeStatus.ts whenQueued). A write that was
 *  waiting and is refused later (offline past the rules' 24-hour window, a
 *  sign-in the Hub no longer honours) is not lost in silence: `onLate` hears
 *  it, after the box was already cleared. */
export async function settleSend(
  write: Promise<unknown>,
  race: (w: Promise<unknown>) => Promise<'saved' | 'queued'>,
  onLate: (r: 'refused' | 'failed') => void,
): Promise<SendResult> {
  try {
    if ((await race(write)) === 'saved') return 'sent';
  } catch (e) {
    return failure(e);
  }
  write.catch(e => onLate(failure(e)));
  return 'queued';
}

/** Unsent drafts kept for a tab (sessionStorage): the player's own box and each office conversation. */
export const msgDraftKey = (personnelId: string) => `hub.msgDraft.${personnelId}`;
export const officeDraftKey = (personnelId: string) => `hub.officeDraft.${personnelId}`;
/** Sign-out forgets every draft, so the next person on this tab never sees one. */
export function clearDrafts(store: Pick<Storage, 'length' | 'key' | 'removeItem'>): void {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k?.startsWith('hub.msgDraft.') || k?.startsWith('hub.officeDraft.')) keys.push(k); }
  keys.forEach(k => store.removeItem(k));
}

/** The office has something unread from this player. */
export const staffUnread = (t: ThreadSummary) => t.lastFrom === 'member' && t.lastAt > (t.staffReadAt ?? 0);
/** The player has something unread from the office. */
export const memberUnread = (t: ThreadSummary | null | undefined) => !!t
  && ((t.lastFrom === 'staff' && t.lastAt > (t.memberReadAt ?? 0)) || (t.broadcastAt ?? 0) > (t.memberReadAt ?? 0));
/** Nothing in it but messages to many: no conversation yet, so the office's inbox lists it apart (`inboxRows`). */
export const onlyBroadcasts = (t: ThreadSummary) => t.broadcastAt !== undefined && t.lastAt === t.broadcastAt;
/** How many players a message to many went to. */
export const sentCount = (b: Pick<Broadcast, 'counts'>) => b.counts?.hub ?? b.counts?.send ?? 0;
/**
 * The office's Conversations list (#sent-shows). A message from Write to
 * players is one row at the time it went, among the conversations, whoever or
 * whatever wrote the request; never one that did not go, or a post's email. A
 * player who has only been sent such messages is in `groupOnly`, listed after,
 * so a message to everyone cannot bury the conversations.
 */
export function inboxRows(threads: ThreadSummary[], broadcasts: Broadcast[]): { rows: ({ at: number; thread: ThreadSummary } | { at: number; sent: Broadcast })[]; groupOnly: ThreadSummary[] } {
  const rows = [
    ...threads.filter(t => !onlyBroadcasts(t)).map(thread => ({ at: thread.lastAt, thread })),
    ...broadcasts.filter(b => b.status === 'queued' && !b.postId && sentCount(b) > 0).map(sent => ({ at: sent.sendAt ?? sent.queuedAt, sent })),
  ].sort((a, b) => b.at - a.at);
  return { rows, groupOnly: threads.filter(onlyBroadcasts) };
}
/** A stamp that cannot sit behind the message it marks, whichever clock is ahead. */
export const readStamp = (t: ThreadSummary, now = Date.now()) => Math.max(now, t.lastAt, t.broadcastAt ?? 0);

/** `sectionLinks/<this>`: the section name as a document id. */
export const sectionSlug = (section: string) =>
  section.trim().toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

/** The rules' test for a chat link: https, no spaces, at most 300. */
export const linkOk = (url: string) => /^https:\/\/[^\s]+$/.test(url) && url.length <= 300;

const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const addressOk = (e: unknown) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e ?? '').trim());

/** The sections a message or an announcement's phone alert can go to: every
 *  section with a contracted player in it. */
export const contractedSections = (people: readonly { status?: string; section?: string }[]): string[] =>
  [...new Set(people.flatMap(p => (p.status === 'Contracted' && p.section ? [p.section] : [])))].sort();

type Pick1 = { audience: Audience; section?: string; personnelId?: string; eventId?: string };
/** Who a message goes to: the players themselves, whether or not they have an email. */
export function chosenPlayers<P extends { id: string; section?: string; status: string }>(req: Pick1, people: P[], also: ReadonlySet<string> = new Set()): P[] {
  // No section or call picked is no request (memberMail.ts parseRequest refuses it).
  if (req.audience === 'section' && !String(req.section ?? '').trim()) return [];
  if (req.audience === 'call' && !req.eventId) return [];
  return people.filter(p => {
    const playing = p.status === 'Contracted' || p.status === 'SubList';
    if (req.audience === 'person') return p.id === req.personnelId && playing;
    if (req.audience === 'call') return also.has(p.id) && playing;
    if (req.audience === 'section' && also.has(p.id) && playing) return true;
    return p.status === 'Contracted' && (req.audience === 'all' || same(p.section, req.section));
  });
}

/** The same answer the function will give (memberMail.ts planRecipients), before
 *  the press. `also` is the same set the function works out from the calendar:
 *  a call's players, or a section's extra seats on the next concert. */
export function previewReach(
  req: Pick1,
  people: { id: string; section?: string; status: string }[],
  emailOf: (id: string) => unknown,
  also: ReadonlySet<string> = new Set(),
): { send: number; noAddress: number; shared: number } {
  const seen = new Set<string>();
  let send = 0, noAddress = 0, shared = 0;
  for (const p of chosenPlayers(req, people, also)) {
    const e = String(emailOf(p.id) ?? '').trim().toLowerCase();
    if (!addressOk(e)) { noAddress++; continue; }
    if (seen.has(e)) shared++; else { seen.add(e); send++; }
  }
  return { send, noAddress, shared };
}

/** The question before a message to players goes: how many get it on the Hub,
 *  and whether anyone is emailed (`mails`, how many; none unless the box is ticked). */
export function messageQuestion(players: number, mails: number, target: string, when?: string): string {
  const n = (k: number) => `${k} player${k === 1 ? '' : 's'}`;
  return `Send this message to ${n(players)} (${target})${when ? ` on ${when}` : ''}? It goes on each player's page in the Hub. `
    + (mails ? `${n(mails)} will also be emailed that they have a message, without the message itself.` : 'Nobody will be emailed.')
    + (when ? ' You can cancel it under Sent until then.' : ' This cannot be unsent.');
}

/** The question before an announcement's "Also email everyone": who, who is missed, and that
 *  an email cannot be unsent. `target` names the audience ("all contracted
 *  players"); `when`, the time a message set to send later goes out. */
export function sendQuestion(reach: { send: number; noAddress: number; shared: number }, target: string, when?: string): string {
  const note = (reach.noAddress ? ` ${reach.noAddress} ${reach.noAddress === 1 ? 'player has' : 'players have'} no email on file and will not get it.` : '')
    + (reach.shared ? ` ${reach.shared} ${reach.shared === 1 ? 'player shares an address' : 'players share an address'} with another player and will get that one email.` : '');
  const who = `Email ${reach.send} player${reach.send === 1 ? '' : 's'} (${target})`;
  return when ? `${who} on ${when}?${note} You can cancel it under Sent until then.` : `${who}?${note} This cannot be unsent.`;
}

/** The queue request of a scheduled post's email (#announce-email): one fixed
 *  id per post and time, so editing or deleting the post can find the email
 *  still waiting and cancel it. A Firestore id stays inside `isDocId`. */
export const postMailId = (postId: string, at: number) => `ann_${postId}_${at}`;

/** Where an emailed announcement's link points (#announce-email): the post
 *  itself, the address the form's Share button gives. */
export const announcementLink = (publicUrl: string, id: string) => `${publicUrl.replace(/\/$/, '')}/announcements#ann-${id}`;

/**
 * An announcement's email as a Write to players request (#announce-email): the
 * same queue, function, daily count and Sent list, and nothing else sends
 * mail. `postId` marks it: it is email only, never a message in a player's
 * thread, because the post is on the Hub already. `email: true` is the tick;
 * this is called only when the box is ticked, and the function refuses one without it. The title is the subject; the text is the post's rich text as plain
 * text (a link reads "label (address)"), then the link back to the post. Cut,
 * never refused, to the rules' ceilings.
 */
export function announcementMail(a: { id: string; title: string; body?: string }, publicUrl: string): { audience: 'all'; subject: string; body: string; postId: string; email: true } {
  const link = `Read it in the Hub:\n${announcementLink(publicUrl, a.id)}`;
  const text = a.body ? richTextToPlain(a.body, publicUrl).trim() : '';
  const room = BODY_MAX - link.length - 2;
  const cut = '… (cut short; the rest is in the Hub)';
  const shown = text.length > room ? `${text.slice(0, room - cut.length).trimEnd()}${cut}` : text;
  return { audience: 'all', subject: a.title.trim().slice(0, SUBJECT_MAX), body: shown ? `${shown}\n\n${link}` : link, postId: a.id, email: true };
}

export const STATE_LABEL: Record<ToState, string> = { hub: 'Sent', queued: 'Waiting', sent: 'Emailed', failed: 'Failed', 'no-address': 'No email', shared: 'Same email' };

/** A mail still waiting after a day did not go: the extension settles one in seconds. */
export const STALE_MS = 86_400_000;
/** What one player's row says: a row still waiting after a day reads "Not emailed". */
export const rowLabel = (r: Pick<BroadcastTo, 'state' | 'updatedAt'>, now: number) =>
  r.state === 'queued' && now - (r.updatedAt ?? now) > STALE_MS ? 'Not emailed' : STATE_LABEL[r.state];

/** "Emailed 12 · Failed 1 · Waiting 3 · No email 2 · Same email 1" for a Sent row. */
export function tally(rows: BroadcastTo[], now = Date.now()): string {
  const n = (label: string) => rows.filter(r => rowLabel(r, now) === label).length;
  return ['Sent', 'Emailed', 'Failed', 'Waiting', 'Not emailed', 'No email', 'Same email'].filter(l => n(l)).map(l => `${l} ${n(l)}`).join(' · ');
}

/**
 * The pill on one request in the Sent list, from its counts (the function's
 * plan plus each verdict as it lands): what arrived, what failed, what is
 * still waiting, and a wait past a day as not emailed. "Sent to N" is the players who
 * have it on their page, "Emailed N" the emails (#sent-shows). `tone` picks the colour.
 * The function writes `sent` and `failed` (0) with its plan, so a request
 * with neither was queued before the counts existed: it went out, nothing
 * tallied it, and it says only whom it went to (`plain`), never "Not sent".
 */
export function broadcastPill(b: Pick<Broadcast, 'status' | 'counts' | 'reason' | 'queuedAt' | 'sendAt'>, now: number): { text: string; tone: 'failed' | 'queued' | 'sent' | 'plain' } {
  if (b.status === 'refused') return { text: 'Not sent', tone: 'failed' };
  // A message set to send later waits for its time; past it by a day with
  // nothing done, it never went (memberMail.ts SEND_LATE_LIMIT_MS).
  const from = b.sendAt ?? b.queuedAt;
  if (!b.status && b.sendAt && b.sendAt > now) return { text: 'Scheduled', tone: 'plain' };
  if (!b.status || !b.counts) return now - from > STALE_MS ? { text: 'Not sent', tone: 'failed' } : { text: 'Waiting', tone: 'queued' };
  // On the players' pages and nobody emailed: not asked for, or no room today (`reason`).
  if (b.counts.hub !== undefined && !b.counts.send) {
    return { text: b.counts.hub ? `Sent to ${b.counts.hub}${b.reason ? ' · Not emailed' : ''}` : 'Nobody to send to', tone: b.reason ? 'failed' : 'sent' };
  }
  if (b.counts.sent === undefined && b.counts.failed === undefined) {
    const n = b.counts.send;
    return { text: n ? `To ${n} player${n === 1 ? '' : 's'}` : 'Nothing to send', tone: 'plain' };
  }
  const sent = b.counts.sent ?? 0, failed = b.counts.failed ?? 0;
  const waiting = Math.max(0, b.counts.send - sent - failed);
  const stale = waiting > 0 && now - from > STALE_MS;
  const parts = [b.counts.hub && `Sent to ${b.counts.hub}`, sent && `Emailed ${sent}`, failed && `Failed ${failed}`, waiting && `${stale ? 'Not emailed' : 'Waiting'} ${waiting}`].filter(Boolean);
  return { text: parts.join(' · ') || 'Nothing to send', tone: failed || stale ? 'failed' : waiting ? 'queued' : 'sent' };
}

/** A call staff moved, changed or cancelled: what "Write to the players on this call" is offered on. */
export const isChangedCall = (e: { status?: string; changeNote?: string; changeFrom?: unknown }) =>
  e.status === 'Cancelled' || !!e.changeFrom || !!e.changeNote?.trim();

/** The subject Write to players opens with for a changed call: what happened,
 *  to what, and when ("Cancelled: Rehearsal, Sat, Jan 9"). `when` is the date
 *  as the screen writes it. Within the subject's ceiling. */
export function callChangeSubject(e: { status?: string; title?: string; type?: string }, when: string): string {
  const what = e.title?.trim() || e.type || 'Call';
  return `${e.status === 'Cancelled' ? 'Cancelled' : 'Changed'}: ${what}, ${when}`.slice(0, SUBJECT_MAX);
}

/** A player's request still waiting for the same call (time off) or the same
 *  piece (a part): the page refuses a second one. The first can be withdrawn. */
export const askedAlready = (
  requests: readonly { kind: string; status: string; eventId?: string; pieceId?: string }[], kind: string, id: string,
): boolean => requests.some(r => r.status === 'pending' && r.kind === kind && (kind === 'timeOff' ? r.eventId : r.pieceId) === id);

/** What a waiting time-off request says once its call is gone, cancelled or
 *  over (`over`: isOver, or a day already past), so it no longer reads
 *  "Waiting". '' while the call still stands. */
export const lapsedWord = (call: { status?: string } | null, over: boolean): string =>
  !call || call.status === 'Cancelled' ? 'No answer (the call was cancelled)' : over ? 'No answer (the call is over)' : '';
