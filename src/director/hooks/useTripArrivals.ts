import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { watchCollection } from '../../shared/watchCollection';

/**
 * Who has arrived for a field trip (#trip-arrivals): one doc per student,
 * `tripArrivals/${formId}_${studentId}`, written by a chaperone (or staff who
 * run sign-ups) ticking "Arrived". A head count only. It is NOT the roll:
 * nothing here writes `attendance` or reaches the Gradebook. Unticking
 * deletes the doc (the rules allow no update). Staff-only, no public mirror.
 *
 * Who goes home with a parent instead of riding the bus back (#trip-pickups)
 * is the same thing in `tripPickups`, with `markedAt` for the time.
 */
export const tripArrivalId = (formId: string, studentId: string) => `${formId}_${studentId}`;

type Coll = 'tripArrivals' | 'tripPickups';

// Fixture builds (no Firestore) keep ticks in memory so the screen can be tried.
const fixtureMarks: Record<Coll, Map<string, Set<string>>> = { tripArrivals: new Map(), tripPickups: new Map() };

/** `formId: null` attaches no listener (a screen that shows no trip). */
function useTripMarks(coll: Coll, timeKey: 'arrivedAt' | 'markedAt', formId: string | null) {
  const fixtures = fixtureMarks[coll];
  // Keyed by form, so switching forms never shows the last form's ticks.
  const [state, setState] = useState<{ formId: string | null; ids: Set<string> }>(
    () => ({ formId, ids: new Set(formId ? fixtures.get(formId) : []) }));
  const setIds = (ids: Set<string>) => setState({ formId, ids });
  const ids = state.formId === formId ? state.ids : new Set(formId ? fixtures.get(formId) : []);

  useEffect(() => {
    if (!db || !formId) return;
    return watchCollection(query(collection(db, coll), where('formId', '==', formId)), coll, snap => {
      setState({ formId, ids: new Set(snap.docs.map(d => d.data().studentId as string)) });
    });
  }, [coll, formId]);

  async function setMark(studentId: string, on: boolean, byEmail: string) {
    if (!formId) return;
    if (!db) {
      const next = new Set(fixtures.get(formId));
      if (on) next.add(studentId); else next.delete(studentId);
      fixtures.set(formId, next);
      setIds(next);
      return;
    }
    const ref = doc(db, coll, tripArrivalId(formId, studentId));
    if (on) await setDoc(ref, { formId, studentId, [timeKey]: Date.now(), byEmail });
    else await deleteDoc(ref);
  }

  return { ids, setMark };
}

export function useTripArrivals(formId: string | null) {
  const { ids, setMark } = useTripMarks('tripArrivals', 'arrivedAt', formId);
  return { arrived: ids, setArrival: setMark };
}

/** Students going home with a parent from this trip, not on the bus back. */
export function useTripPickups(formId: string | null) {
  const { ids, setMark } = useTripMarks('tripPickups', 'markedAt', formId);
  return { pickups: ids, setPickup: setMark };
}
