/**
 * Two reads both kinds of office message need to know who they reach: the
 * emails (memberMessages.ts) and the phone alert for an announcement
 * (announcementPush.ts). One copy, so a section means the same people in both.
 */
import type { Firestore } from 'firebase-admin/firestore';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { callsUntil, orgClock } from '../../src/shared/memberView.ts';
import { nextConcert } from '../../src/director/personnel/personnelOrder.ts';
import type { CalendarEvent } from '../../src/director/types.ts';
import type { DoubleSeat } from '../../src/director/personnel/doubling.ts';

/** The calendar the player page reads (today to callsUntil), as calledIds wants it. */
export async function callWindow(db: Firestore): Promise<CalendarEvent[]> {
  const { today } = orgClock(ORG.timezone);
  const snap = await db.collection('events').where('date', '>=', today).where('date', '<=', callsUntil(today)).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as CalendarEvent);
}

/** The extra seats on the next concert (#doubling), for sectionDoublers. */
export async function nextDoubles(db: Firestore, window: CalendarEvent[]): Promise<DoubleSeat[]> {
  const next = nextConcert(window, orgClock(ORG.timezone).today);
  const doubles = next ? (await db.doc(`concertPersonnel/${next.id}`).get()).get('doubles') : undefined;
  return Array.isArray(doubles) ? doubles : [];
}
