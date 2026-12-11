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
import { MEMBER_CONTRACT_STATUSES } from '../../src/shared/memberView.ts';
import { calledIds } from '../../src/director/personnel/personnelOrder.ts';
import type { CalendarEvent, Contract } from '../../src/director/types.ts';
import type { PushSubscriptionDoc } from '../../src/shared/pushAlerts.ts';

type Doc = Record<string, unknown>;

/** The players this service calls, as each one's page finds their calls. */
export function playersCalled(contracts: Doc[], service: CalendarEvent, events: readonly CalendarEvent[]): Set<string> {
  const seen = contracts.filter(c => MEMBER_CONTRACT_STATUSES.includes(String(c.status))) as unknown as Contract[];
  return calledIds(seen, service, events);
}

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
