/**
 * A concert's roster count for its equipment (#equipment-auto, personnel orgs).
 *
 * Chairs and stands follow who is booked, and who is booked is the contracts
 * that call them: private, so the public event page cannot count them itself.
 * This writes the count onto the event (`equipment.tally`) whenever a
 * contract, a player or a concert changes. These triggers ARE the one place
 * every roster write routes through: the Personnel screen, the importer and
 * the Google Sheet pass all end as writes to those collections.
 *
 * Only the counts leave: players, chairs, stands. Never a name or a fee.
 * Who is on a concert is `calledIds()` taken as written, as the concert
 * roster reads it. A tally that has not changed is not written, so the
 * event write this makes re-runs once and stops.
 * ponytail: any contract or player write re-counts every concert (an
 * orchestra has a dozen a season); key it by concert if that ever grows.
 */
import type { Firestore, QueryDocumentSnapshot, DocumentSnapshot } from 'firebase-admin/firestore';
import { calledIds } from '../../src/director/personnel/personnelOrder.ts';
import { rosterTally } from '../../src/shared/equipment.ts';
import type { CalendarEvent, Contract, EquipmentTally, Personnel } from '../../src/director/types.ts';

const same = (a?: EquipmentTally, b?: EquipmentTally) =>
  !!a && !!b && a.players === b.players && a.chairs === b.chairs && a.stands === b.stands
  && (a.uncounted ?? 0) === (b.uncounted ?? 0);

/** Re-count one concert (eventId) or every concert. */
export async function tallyConcerts(db: Firestore, eventId?: string): Promise<number> {
  const snaps: (QueryDocumentSnapshot | DocumentSnapshot)[] = eventId
    ? [await db.doc(`events/${eventId}`).get()]
    : (await db.collection('events').where('type', '==', 'Concert').get()).docs;
  const concerts = snaps.filter(s => s.exists && s.get('type') === 'Concert');
  if (!concerts.length) return 0;
  const [contractSnap, peopleSnap] = await Promise.all([db.collection('contracts').get(), db.collection('personnel').get()]);
  const contracts = contractSnap.docs.map(d => ({ id: d.id, ...d.data() }) as Contract);
  const people = new Map(peopleSnap.docs.map(d => [d.id, { id: d.id, ...d.data() } as Personnel]));
  let wrote = 0;
  for (const snap of concerts) {
    const ev = { id: snap.id, ...snap.data() } as CalendarEvent;
    const booked = [...calledIds(contracts, ev)].map(id => people.get(id)).filter((p): p is Personnel => !!p);
    const tally = rosterTally(booked);
    if (same(ev.equipment?.tally, tally)) continue;
    await snap.ref.update({ 'equipment.tally': tally });
    wrote++;
  }
  return wrote;
}
