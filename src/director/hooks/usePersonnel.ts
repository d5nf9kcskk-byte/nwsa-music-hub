import { useState, useEffect } from 'react';
import {
  collection, addDoc, updateDoc, doc, query, orderBy, writeBatch, where, limit, getDocsFromServer,
} from 'firebase/firestore';
import { db } from '../firebase';
import { watchCollection } from '../../shared/watchCollection';
import { noteQueued, offerUndo, reportWriteError, trackWrite } from '../writeStatus';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import type { Personnel, PersonnelContact } from '../types';
import { deleteLabel, undoContact } from '../personnel/concertRoster';
import { usePersonnelGate } from './personnelGate';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_PERSONNEL } from './fixturesAdult';

/**
 * The paid adult roster (#personnel — Fair Copy adult orgs). Mirrors
 * useStudents, minus the one thing that must not carry over: there is NO
 * public-mirror batching, because no `personnelPublic` projection exists and
 * none may be added casually — a printed-program roster would be a new,
 * separately reviewed projection, never a copy of the student one.
 *
 * Firestore pins every write to an exact key allowlist mirroring the
 * `Personnel` interface; adding a field to the type means adding it to
 * firestore.rules in the SAME change or every save starts failing.
 */
/** Why Delete Person refused (thrown to the form, which shows it). */
export const DELETE_HAS_CONTRACTS = 'They have a contract, so they cannot be deleted. Archive them instead: their contracts and payments stay.';
export const DELETE_UNCHECKED = 'Could not check their contracts, so nothing was deleted. Try again when the Hub can be reached.';
export const SIGN_IN_LEFT = 'The player is deleted, but their Hub sign-in was not removed. Try again.';

export function usePersonnel(ensembleId?: string) {
  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  // Derived, not set synchronously in the effect (react-hooks lint): loading
  // means "a listener will attach and hasn't answered yet" — a blocked gate
  // or unconfigured Firebase never loads, so it is never loading.
  const [settled, setSettled] = useState(false);
  const gate = usePersonnelGate();
  const loading = Boolean(db) && gate !== 'blocked' && !settled;
  // Local fixtures (no Firebase, VITE_FIXTURES=1) serve the sample roster
  // behind the SAME gate as the listener, so ?role=teacher still sees nobody.
  // Derived, not set in the effect (see useSeatingCharts). The sample has one
  // ensemble and nobody archived, so `ensembleId` has nothing to filter out.
  const fixtures = !db && FIXTURES_ON && gate === 'open';

  useEffect(() => {
    if (!db || gate !== 'open') return;
    const dbRef = db;
    return watchCollection(
      query(collection(dbRef, 'personnel'), orderBy('name')), 'personnel',
      snap => {
        const all = snap.docs.map(d => ({ id: d.id, ...d.data() } as Personnel));
        setPersonnel(
          ensembleId
            ? all.filter(p => p.ensembleIds?.includes(ensembleId) && p.status !== 'Inactive')
            : all
        );
      },
      () => setSettled(true),
    );
  }, [gate, ensembleId]);

  async function addPersonnel(data: Omit<Personnel, 'id'>): Promise<string | undefined> {
    if (!db) return;
    const dbRef = db;
    const payload = {
      ...data,
      updatedAt: Date.now(),
      updatedBy: currentDirectorName(),
      updatedByRole: currentDirectorRole(),
    };
    const ref = await trackWrite('Personnel', () => addDoc(collection(dbRef, 'personnel'), payload));
    return ref?.id;
  }

  async function updatePersonnel(id: string, data: Partial<Omit<Personnel, 'id'>>) {
    if (!db) return;
    const dbRef = db;
    const payload = {
      ...data,
      updatedAt: Date.now(),
      updatedBy: currentDirectorName(),
      updatedByRole: currentDirectorRole(),
    };
    await trackWrite('Personnel update', () => updateDoc(doc(dbRef, 'personnel', id), payload));
  }

  // Once a contract points at someone, prefer archivePersonnel: deleting the
  // roster doc orphans the contract (rules can't check for referencing
  // contracts, so they allow the delete — see the /personnel rule comment).
  //
  // The person and their contact card go in ONE batch, so a failed write never
  // leaves a card (phone, address, pay handle, an address from the sheet)
  // behind a deleted person. Undo puts both back. A sign-in (`removeSignIn`,
  // run only once the batch has gone through) is not undoable, and the toast
  // says so.
  async function deletePersonnel(id: string, contact?: PersonnelContact, removeSignIn?: () => Promise<boolean>) {
    if (!db) return;
    const dbRef = db;
    // Anyone a contract names stays: their contracts, payments, 1099 records
    // and concert seats point at the row. Asked of the server at delete time,
    // never the screen's list; a check that cannot be made refuses.
    const named = await getDocsFromServer(query(collection(dbRef, 'contracts'), where('personnelId', '==', id), limit(1)))
      .then(snap => !snap.empty, () => null);
    if (named === null) throw new Error(DELETE_UNCHECKED);
    if (named) throw new Error(DELETE_HAS_CONTRACTS);
    const gone = personnel.find(x => x.id === id);
    const done = await trackWrite('Delete', async () => {
      const batch = writeBatch(dbRef);
      batch.delete(doc(dbRef, 'personnel', id));
      batch.delete(doc(dbRef, 'personnelContacts', id));
      await batch.commit();
      return true;
    });
    if (!done) return;
    // The sign-in goes only once the row is gone, so a refused delete never
    // leaves a row its player can no longer reach. A failure stays in the tray
    // with Retry.
    const dropSignIn = async (): Promise<void> => { if (removeSignIn && !(await removeSignIn())) reportWriteError(SIGN_IN_LEFT, dropSignIn); };
    await dropSignIn();
    if (!gone) return;
    // No Undo for a card holding an email from the sheet waiting for staff: a
    // restore cannot carry it (the rules refuse it on a create), so the sync's
    // next pass would see the Hub's email move and write it, blank or old,
    // over the address the sheet typed (planSheetSync, "only the Hub moved").
    if (contact?.emailFromSheet) { noteQueued(deleteLabel(gone.name, !!removeSignIn, false)); return; }
    // The concertmaster mark is not restored (#concertmaster): someone else
    // may hold it by then, and there is one. The office ticks it again.
    const { id: _id, concertmaster: _cm, ...data } = gone;
    void _id; void _cm;
    const card = contact ? undoContact(contact) : null;
    offerUndo('personnel', id, data, deleteLabel(gone.name, !!removeSignIn),
      card ? [{ collection: 'personnelContacts', docId: id, data: card }] : undefined);
  }

  /** Off the active roster and sub list, kept for history — contracts point here. */
  async function archivePersonnel(id: string) {
    await updatePersonnel(id, { status: 'Inactive' });
  }

  /** Back onto the active roster. */
  async function restorePersonnel(id: string) {
    await updatePersonnel(id, { status: 'Contracted' });
  }

  return { personnel: fixtures ? FIXTURE_PERSONNEL : personnel, loading, addPersonnel, updatePersonnel, deletePersonnel, archivePersonnel, restorePersonnel };
}
