import { useState, useEffect } from 'react';
import {
  collection, addDoc, updateDoc, doc, query, orderBy, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { watchCollection } from '../../shared/watchCollection';
import { offerUndo, trackWrite } from '../writeStatus';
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
  // behind a deleted person. Undo puts both back, less an address from the
  // sheet (only the sheet sync may write one; the next pass proposes it
  // again). A removed sign-in (`signInGone`) is not undoable, and the toast says so.
  async function deletePersonnel(id: string, contact?: PersonnelContact, signInGone = false) {
    if (!db) return;
    const dbRef = db;
    const gone = personnel.find(x => x.id === id);
    const done = await trackWrite('Delete', async () => {
      const batch = writeBatch(dbRef);
      batch.delete(doc(dbRef, 'personnel', id));
      batch.delete(doc(dbRef, 'personnelContacts', id));
      await batch.commit();
      return true;
    });
    if (!done || !gone) return;
    const { id: _id, ...data } = gone;
    void _id;
    const card = contact ? undoContact(contact) : null;
    offerUndo('personnel', id, data, deleteLabel(gone.name, signInGone),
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
