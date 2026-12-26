/**
 * Phone alerts for PLAYERS (#player-push, personnel orgs; Grant, 2026-12-11).
 *
 * The school's sender, `handleEventChange` in pushSend.ts, does all of it:
 * the same-day test (`pushWorthy`), the send-once claim, the words
 * (`buildPushPayload`: the event's title or its ensembles, and the change
 * note, nothing else) and the dead-token cleanup. Only WHO a change reaches is
 * a player's own, and it is decided here: a player's phone hears a change to a
 * service that CALLS them, `calledIds()` given the events, over their
 * contracts as their page reads them (memberView: a Draft was never sent and
 * calls nobody). That is the player page's own answer to "my calls"
 * (MemberApp, and the memberPart guard), never a second one.
 *
 * Pure: personnelIndex.ts reads the documents and hands them in, and
 * pushSend.selfcheck.ts drives these with plain objects.
 */
import { sectionDoublers, type DoubleSeat } from '../../src/director/personnel/doubling.ts';
import { playerEnsembleIds, playersCalled } from '../../src/director/personnel/personnelOrder.ts';
import type { Announcement, CalendarEvent, Contract, Personnel } from '../../src/director/types.ts';
import type { PushPayload, PushSubscriptionDoc } from '../../src/shared/pushAlerts.ts';
import { parseRichText } from '../../src/shared/richTextParse.ts';
import { MEMBER_CONTRACT_STATUSES } from '../../src/shared/memberView.ts';
import { isExpired } from '../../src/shared/whenPick.ts';
import { SEND_LATE_LIMIT_MS, hubLink, inSection } from './memberMail.ts';
import { playerEnded } from './memberToken.ts';

type Doc = Record<string, unknown>;

/** The players this service calls, as each one's page finds their calls.
 *  Lives beside calledIds, so "Players on one call" asks the same question. */
export { playersCalled } from '../../src/director/personnel/personnelOrder.ts';

/**
 * The devices one change goes to: the player devices (`personnelId`) whose
 * player it calls. A staff or family device is never a player's and never
 * goes out from here. Each is handed to handleEventChange as a device that
 * hears what it is given (scope 'all'): the reach was decided above, and the
 * sender's own ensemble filter has nothing on a player's device to read.
 */
export function memberDevices(subs: { id: string; data: Doc }[], called: ReadonlySet<string>): { id: string; data: PushSubscriptionDoc }[] {
  return subs
    .filter(s => typeof s.data.personnelId === 'string' && called.has(s.data.personnelId)
      && typeof s.data.token === 'string' && !!s.data.token)
    .map(s => ({
      id: s.id,
      data: { token: s.data.token as string, studentIds: [], ensembleIds: [], lang: 'en', scope: 'all', createdAt: 0, updatedAt: 0 },
    }));
}

// ── A new announcement (#announce-push; announcementPush.ts reads and sends) ──

export type Post = Partial<Omit<Announcement, 'id'>>;
export type Row = { id: string; data: Record<string, unknown> };

/** A post made before this never alerts (2026-12-26, when this was written).
 *  Never move it later than a deploy that has already happened. */
export const ALERTS_SINCE = Date.UTC(2026, 11, 26, 18, 40);
const TITLE_MAX = 120;
const BODY_MAX = 150;

/** Cut by character, so an emoji is never cut in half. */
const cut = (text: string, max: number) => {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max).join('').trimEnd()}…` : text;
};

/** What to do about a post as it stands now. `waited`: it was set to go up
 *  later, so one the sweep could not reach for a day is too late to announce. */
export function postStep(post: Post, now: number, today: string, waited: boolean): 'send' | 'wait' | 'never' {
  if (typeof post.createdAt === 'number' && post.createdAt < ALERTS_SINCE) return 'never';
  if (post.archivedAt || isExpired(post, today, now)) return 'never';
  if (post.publishAt && post.publishAt > now) return 'wait';
  if (waited && post.publishAt && post.publishAt <= now - SEND_LATE_LIMIT_MS) return 'never';
  return 'send';
}

/** The roster and calendar a post's audience is read from. */
export interface Roster { people: Row[]; contracts: Record<string, unknown>[]; window: CalendarEvent[]; doubles: DoubleSeat[] }

/** The players a post's alert reaches. */
export function postReach(post: Pick<Post, 'ensembleId' | 'sections'>, r: Roster): Set<string> {
  let people = r.people.filter(p => !playerEnded(p.data));
  // A script may write one name instead of a list, or a blank one, which is nobody's section.
  const sections = post.sections === undefined || post.sections === null ? [] : [post.sections].flat().map(String);
  if (sections.length) {
    const seats = sections.filter(s => s.trim()).map(s => ({ s, extra: sectionDoublers(r.doubles, s) }));
    people = people.filter(p => seats.some(({ s, extra }) => inSection(p, s, extra)));
  }
  if (post.ensembleId) {
    const calls = r.window.map(e => ({ e, who: playersCalled(r.contracts, e, r.window) }));
    people = people.filter(p => playerEnsembleIds(
      p.data as unknown as Personnel,
      r.contracts.filter(c => c.personnelId === p.id && MEMBER_CONTRACT_STATUSES.includes(String(c.status))) as unknown as Contract[],
      calls.filter(c => c.who.has(p.id)).map(c => c.e),
    ).includes(post.ensembleId!));
  }
  return new Set(people.map(p => p.id));
}

/** The alert: the title and the start of the message as plain words. A tap
 *  opens the post on the player's own page. A schedule change's banner shares
 *  the change alert's tag, so the lock screen holds one of them, not two. */
export function postPayload(id: string, post: Post, publicUrl: string): PushPayload {
  const words = parseRichText(String(post.body ?? '')).map(b => b.segments.map(s => s.text).join('')).join(' ').replace(/\s+/g, ' ').trim();
  return {
    title: cut(String(post.title ?? '').trim(), TITLE_MAX) || 'New announcement',
    body: cut(words, BODY_MAX),
    url: `${hubLink(publicUrl)}#m-ann-${encodeURIComponent(id)}`,
    tag: post.eventId ? `change-${post.eventId}` : `ann-${id}`,
  };
}
