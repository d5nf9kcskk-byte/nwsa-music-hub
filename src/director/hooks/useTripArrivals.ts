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
 */
export const tripArrivalId = (formId: string, studentId: string) => `${formId}_${studentId}`;

// Fixture builds (no Firestore) keep ticks in memory so the screen can be tried.
const fixtureArrived = new Map<string, Set<string>>();

/** `formId: null` attaches no listener (a screen that shows no trip). */
export function useTripArrivals(formId: string | null) {
  // Keyed by form, so switching forms never shows the last form's ticks.
  const [state, setState] = useState<{ formId: string | null; ids: Set<string> }>(
    () => ({ formId, ids: new Set(formId ? fixtureArrived.get(formId) : []) }));
  const setArrived = (ids: Set<string>) => setState({ formId, ids });
  const arrived = state.formId === formId ? state.ids : new Set(formId ? fixtureArrived.get(formId) : []);

  useEffect(() => {
    if (!db || !formId) return;
    return watchCollection(query(collection(db, 'tripArrivals'), where('formId', '==', formId)), 'tripArrivals', snap => {
      setState({ formId, ids: new Set(snap.docs.map(d => d.data().studentId as string)) });
    });
  }, [formId]);

  async function setArrival(studentId: string, on: boolean, byEmail: string) {
    if (!formId) return;
    if (!db) {
      const next = new Set(fixtureArrived.get(formId));
      if (on) next.add(studentId); else next.delete(studentId);
      fixtureArrived.set(formId, next);
      setArrived(next);
      return;
    }
    const ref = doc(db, 'tripArrivals', tripArrivalId(formId, studentId));
    if (on) await setDoc(ref, { formId, studentId, arrivedAt: Date.now(), byEmail });
    else await deleteDoc(ref);
  }

  return { arrived, setArrival };
}
