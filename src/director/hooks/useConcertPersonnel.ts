import { useState, useEffect } from 'react';
import { collection, doc, setDoc, deleteDoc, arrayUnion, arrayRemove, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { watchCollection } from '../../shared/watchCollection';
import { reportWriteError, trackWrite } from '../writeStatus';
import { currentDirectorName, currentDirectorRole, useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import type { ConcertPersonnel, PartHolder, SheetLink } from '../types';
import { usePersonnelGate } from './personnelGate';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_CONCERT_PERSONNEL } from './fixturesAdult';
import { fxPatch, fxApply, useFxVersion } from '../personnel/fixtureWrites';
import { applyPartChange, confirmedSave, savePartChange, PART_SAVE_MS, type PartChange } from '../personnel/partAssignment';
import { plainError } from '../../shared/plainError';

/**
 * The concert link (#aiso-personnel, docs/aiso-personnel-screen.md): one doc
 * per concert, id = event id, holding the sections in the sheet's order with
 * the chairs each needs, and who said yes. Owner/Director only, the same gate
 * as every paid-roster hook. Who PLAYS is the contracts, never this doc.
 */
/** A concert chair the Hub refused, or one tried offline (setConcertChair). */
export const CHAIR_NOT_SAVED = 'Concert chair not saved: the Hub could not be reached. Try again.';

export function useConcertPersonnel() {
  const [docs, setDocs] = useState<ConcertPersonnel[]>([]);
  const [settled, setSettled] = useState(false); // see usePersonnel
  const [links, setLinks] = useState<SheetLink[]>([]);
  const gate = usePersonnelGate();
  const loading = Boolean(db) && gate !== 'blocked' && !settled;
  // The sheet registry is Owner and Admin only in the rules: a Personnel entry
  // never listens for it (a refused listener keeps the load-error strip up).
  const office = runsTheOffice(useCurrentDirector());
  const fixtures = !db && FIXTURES_ON && gate === 'open';
  useFxVersion();

  useEffect(() => {
    if (!db || gate !== 'open') return;
    return watchCollection(collection(db, 'concertPersonnel'), 'concertPersonnel',
      snap => setDocs(snap.docs.map(d => ({ id: d.id, ...d.data() } as ConcertPersonnel))), () => setSettled(true));
  }, [gate]);
  useEffect(() => {
    if (!db || gate !== 'open' || !office) return;
    return watchCollection(collection(db, 'sheetLinks'), 'sheetLinks',
      snap => setLinks(snap.docs.map(d => ({ id: d.id, ...d.data() } as SheetLink))));
  }, [gate, office]);

  const all = fixtures ? fxApply('concertPersonnel', FIXTURE_CONCERT_PERSONNEL) : docs;
  const stamps = () => ({ updatedAt: Date.now(), updatedBy: currentDirectorName(), updatedByRole: currentDirectorRole() });

  /** Replace the section list (order and chairs needed). A list is replaced
   *  whole by a merge write, which is what an edit to it means. */
  async function saveSections(eventId: string, sections: NonNullable<ConcertPersonnel['sections']>) {
    const clean = sections.map(s => (s.needed != null ? { name: s.name, needed: s.needed } : { name: s.name }));
    if (!db) { if (fixtures) fxPatch('concertPersonnel', eventId, { sections: clean }); return; }
    const dbRef = db;
    await trackWrite('Chairs needed', () => setDoc(doc(dbRef, 'concertPersonnel', eventId), { sections: clean, ...stamps() }, { merge: true }));
  }

  /** Said yes to this concert, or not (a booking flag, not a signature). */
  async function setSaidYes(eventId: string, personnelId: string, yes: boolean) {
    if (!db) {
      if (fixtures) {
        const cur = all.find(d => d.id === eventId)?.saidYes ?? [];
        fxPatch('concertPersonnel', eventId, { saidYes: yes ? [...new Set([...cur, personnelId])] : cur.filter(id => id !== personnelId) });
      }
      return;
    }
    const dbRef = db;
    await trackWrite('Said yes', () => setDoc(doc(dbRef, 'concertPersonnel', eventId),
      { saidYes: yes ? arrayUnion(personnelId) : arrayRemove(personnelId), ...stamps() }, { merge: true }));
  }

  /** Replace the concert's extra seats (#doubling, personnel/doubling.ts), whole, like the section list. */
  async function saveDoubles(eventId: string, doubles: NonNullable<ConcertPersonnel['doubles']>) {
    const clean = doubles.map(d => ({ personnelId: d.personnelId, n: d.n, section: d.section, ...(d.seat != null ? { seat: d.seat } : {}) }));
    if (!db) { if (fixtures) fxPatch('concertPersonnel', eventId, { doubles: clean }); return; }
    const dbRef = db;
    await trackWrite('Second seat', () => setDoc(doc(dbRef, 'concertPersonnel', eventId), { doubles: clean, ...stamps() }, { merge: true }));
  }

  /** Change ONE chair's holders on one piece (#part-assignment). The list is
   *  one field, so writing it whole from the screen let the last of two
   *  people editing Parts drop the other's change. Instead a transaction
   *  reads the concert's doc and replaces only that piece and label's entry.
   *  A transaction cannot run offline: then the change goes onto the list on
   *  screen and is queued. Online, a failure or a slow answer is refused,
   *  never queued (savePartChange in partAssignment.ts); the caller shows it.
   *  `fresh`: never queued even offline (a Librarian, #office-assign, has no list on screen to queue from). */
  async function savePartHolder(eventId: string, change: PartChange, fresh = false) {
    const next = (cur: PartHolder[] | undefined) => applyPartChange(cur, change)
      .map(h => ({ pieceId: h.pieceId, label: h.label, personnelIds: [...new Set(h.personnelIds)] }));
    const onScreen = all.find(d => d.id === eventId)?.partHolders;
    if (!db) { if (fixtures) fxPatch('concertPersonnel', eventId, { partHolders: next(onScreen) }); return; }
    const dbRef = db;
    const ref = doc(dbRef, 'concertPersonnel', eventId);
    await savePartChange({
      queued: () => setDoc(ref, { partHolders: next(onScreen), ...stamps() }, { merge: true }),
      transaction: () => runTransaction(dbRef, async tx => {
        const stored = (await tx.get(ref)).data() as ConcertPersonnel | undefined;
        tx.set(ref, { partHolders: next(stored?.partHolders), ...stamps() }, { merge: true });
      }),
    }, fresh || navigator.onLine !== false);
  }

  /** Mark (or, with null, clear) a section's principal on this concert
   *  (#section-principal): one per section, so a new mark replaces the old. */
  async function setPrincipal(eventId: string, section: string, personnelId: string | null) {
    const k = section.trim().toLowerCase();
    const cur = all.find(d => d.id === eventId)?.principals ?? [];
    const next = [...cur.filter(x => x.section.trim().toLowerCase() !== k), ...(personnelId ? [{ section: section.trim(), personnelId }] : [])];
    if (!db) { if (fixtures) fxPatch('concertPersonnel', eventId, { principals: next }); return; }
    const dbRef = db;
    await trackWrite('Principal', () => setDoc(doc(dbRef, 'concertPersonnel', eventId), { principals: next, ...stamps() }, { merge: true }));
  }

  /** Seat a roster player for this concert only (#concert-chair), or, with
   *  null, put them back in their usual chair. One per player, so a new chair
   *  replaces the old. The roster row is never written. The list is one
   *  field, so this changes only THIS player's entry on the list as stored,
   *  in a transaction (confirmedSave). Never queued: a write from the screen
   *  could drop a chair someone else set, so offline it is refused. A
   *  refusal or no answer is shown, and the answer says whether it saved. */
  async function setConcertChair(eventId: string, personnelId: string, chair: { section: string; seat?: number } | null): Promise<boolean> {
    const next = (cur: ConcertPersonnel['chairs']) => [...(cur ?? []).filter(x => x.personnelId !== personnelId),
      ...(chair ? [{ personnelId, section: chair.section, ...(chair.seat != null ? { seat: chair.seat } : {}) }] : [])];
    if (!db) {
      if (!fixtures) return false;
      fxPatch('concertPersonnel', eventId, { chairs: next(all.find(d => d.id === eventId)?.chairs) });
      return true;
    }
    const dbRef = db;
    const ref = doc(dbRef, 'concertPersonnel', eventId);
    try {
      if (navigator.onLine === false) throw new Error(CHAIR_NOT_SAVED);
      await confirmedSave(() => runTransaction(dbRef, async tx => {
        const stored = (await tx.get(ref)).data() as ConcertPersonnel | undefined;
        tx.set(ref, { chairs: next(stored?.chairs), ...stamps() }, { merge: true });
      }), PART_SAVE_MS, CHAIR_NOT_SAVED);
      return true;
    } catch (e) {
      reportWriteError(plainError(e, CHAIR_NOT_SAVED));
      return false;
    }
  }

  /** Set up a concert from another one (#copy-concert): the patch from
   *  `copiedSetup`, written once. Never contracts, said-yes or payments. */
  async function copySetup(eventId: string, patch: Pick<ConcertPersonnel, 'sections' | 'principals' | 'chairs' | 'partHolders' | 'copiedFrom'>) {
    if (!db) { if (fixtures) fxPatch('concertPersonnel', eventId, patch); return; }
    const dbRef = db;
    await trackWrite('Copy from last concert', () => setDoc(doc(dbRef, 'concertPersonnel', eventId), { ...patch, ...stamps() }, { merge: true }));
  }

  /** Register a sheet tab as this concert's roster (bound by its gid), or,
   *  with null, unlink it. The registry: `sheetLinks/concertRoster__<id>`. */
  async function linkSheet(concertId: string, tab: { spreadsheetId: string; sheetId: number } | null) {
    const id = `concertRoster__${concertId}`;
    const data = tab && { ...tab, kind: 'concertRoster' as const, concertId, ...stamps() };
    if (!db) { if (fixtures) fxPatch('sheetLinks', id, data); return; }
    const dbRef = db;
    await trackWrite('Sheet link', () => (data ? setDoc(doc(dbRef, 'sheetLinks', id), data) : deleteDoc(doc(dbRef, 'sheetLinks', id))));
  }

  const sheetLinks = fixtures ? fxApply('sheetLinks', [] as SheetLink[]) : links;
  return { concertDocs: all, loading, sheetLinks, saveSections, setSaidYes, saveDoubles, savePartHolder, setPrincipal, setConcertChair, copySetup, linkSheet };
}
