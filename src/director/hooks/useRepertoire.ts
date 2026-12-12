import { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, deleteField, doc, getDocsFromServer, writeBatch, type Firestore } from 'firebase/firestore';
import { db } from '../firebase';
import { noteLoadError, noteLoadOk } from '../../shared/appStatus';
import { offerUndo } from '../writeStatus';
import { currentDirectorName, currentDirectorRole, currentDirectorRoles } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import type { ConcertPersonnel, RepertoirePiece } from '../types';
import { FIXTURES_ON, FIXTURE_PIECES } from './fixtures';
import { proposeWrite } from './usePendingActions';

declare const __ORG_PERSONNEL__: boolean;

/**
 * Personnel orgs (#office-guards): a piece and its part changes
 * (`concertPersonnel.partHolders`) are deleted in ONE batch, so no concert is
 * left assigning a part of a piece that is gone. The piece form already
 * refuses a piece any call has on its program. Only an Owner or Admin can
 * write concertPersonnel; anyone else (a Librarian) cannot even read it, so
 * they are refused a piece with posted parts, the only kind a part can be
 * assigned from. A failed read refuses too. Returns true when part changes
 * went with the piece: Undo would bring the piece back without them, so the
 * caller offers none. The part files in Storage are never touched here: only
 * staff can read them, and the parts upload owns them.
 */
async function deletePieceAndHolders(dbRef: Firestore, pieceId: string, piece: RepertoirePiece | undefined): Promise<boolean> {
  const ref = doc(dbRef, 'repertoire', pieceId);
  if (!runsTheOffice({ roles: currentDirectorRoles() })) {
    if (piece?.memberParts?.length) throw new Error('This piece has posted parts, and their assignments on concerts go with it. Only an Owner or Admin can delete it.');
    await deleteDoc(ref);
    return false;
  }
  let snap;
  try {
    snap = await getDocsFromServer(collection(dbRef, 'concertPersonnel'));
  } catch {
    throw new Error('Could not check the part assignments for this piece. Try again.');
  }
  const batch = writeBatch(dbRef);
  batch.delete(ref);
  let held = 0;
  for (const d of snap.docs) {
    const holders = (d.data() as ConcertPersonnel).partHolders;
    if (!holders?.some(h => h.pieceId === pieceId)) continue;
    held++;
    batch.update(d.ref, {
      partHolders: holders.filter(h => h.pieceId !== pieceId),
      updatedAt: Date.now(), updatedBy: currentDirectorName(), updatedByRole: currentDirectorRole(),
    });
  }
  await batch.commit();
  return held > 0;
}

/**
 * Real-time listener for repertoire pieces. Sorted client-side by order then
 * title so the director can arrange a program and missing-order docs still sort.
 */
export function useRepertoire() {
  const [pieces, setPieces] = useState<RepertoirePiece[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) { if (FIXTURES_ON) setPieces(FIXTURE_PIECES); setLoading(false); return; }
    return onSnapshot(collection(db, 'repertoire'), snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as RepertoirePiece));
      list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title));
      setPieces(list);
      noteLoadOk('repertoire');
      setLoading(false);
    }, () => { noteLoadError('repertoire'); setLoading(false); });
  }, []);

  async function addPiece(data: Omit<RepertoirePiece, 'id'>): Promise<string | undefined> {
    if (!db) return;
    if (await proposeWrite({
      collection: 'repertoire', op: 'create', data,
      label: `Add repertoire: “${data.title}”`,
    })) return;
    const ref = await addDoc(collection(db, 'repertoire'), data);
    return ref.id;
  }

  async function updatePiece(id: string, data: Partial<Omit<RepertoirePiece, 'id'>>) {
    if (!db) return;
    // The form clears an optional field by setting it to `undefined`, but the
    // app initializes Firestore with ignoreUndefinedProperties, which silently
    // DROPS those keys from the patch — the stored value survived every
    // "clear" (this is what kept a piece glued to a concert after unchecking
    // its last "Programmed for" box). Explicit undefined now means DELETE.
    if (await proposeWrite({
      collection: 'repertoire', op: 'update', docId: id, data,
      label: `Edit repertoire: “${pieces.find(p => p.id === id)?.title ?? id}”`,
    })) return;
    const stamped: Record<string, unknown> = { ...data, updatedAt: Date.now(), updatedBy: currentDirectorName() };
    const payload = Object.fromEntries(
      Object.entries(stamped).map(([k, v]) => [k, v === undefined ? deleteField() : v]),
    );
    await updateDoc(doc(db, 'repertoire', id), payload);
  }

  async function deletePiece(id: string) {
    if (!db) return;
    // Undo (#38): capture the doc, delete, offer 10s restore with the same id.
    const gone = pieces.find(x => x.id === id);
    if (await proposeWrite({
      collection: 'repertoire', op: 'delete', docId: id,
      label: `Delete repertoire: “${gone?.title ?? id}”`,
    })) return;
    if (__ORG_PERSONNEL__) {
      if (await deletePieceAndHolders(db, id, gone)) return;
    } else await deleteDoc(doc(db, 'repertoire', id));
    if (gone) {
      const { id: _id, ...data } = gone;
      offerUndo('repertoire', id, data, `Deleted \"${gone.title}\" — restore?`);
    }
  }

  return { pieces, loading, addPiece, updatePiece, deletePiece };
}
