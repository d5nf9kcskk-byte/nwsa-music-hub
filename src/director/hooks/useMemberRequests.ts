import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { auth } from '../firebaseAuth';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_MEMBER_REQUESTS, FIXTURE_SERVICE_ATTENDANCE, FIXTURE_THREAD_MESSAGES } from './fixturesAdult';
import { usePersonnelGate } from './personnelGate';
import { serviceAttendanceDocId } from './useServiceAttendance';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import { trackWrite } from '../writeStatus';

/**
 * A player's request to the office (#member-requests, personnel orgs only):
 * time off from one service they are called to, or a part for a piece on
 * their concerts. A player writes one as themself (firestore.rules
 * `memberRequests`) and reads only their own; Owner/Director read and answer
 * every one. An answer goes to the player as an office message in their
 * thread (`threads/{personnelId}`), never email. Approving time off writes the
 * Excused mark on that service's roll (`serviceAttendance`, the same doc the
 * Attendance sheet writes, id `eventId__personnelId`).
 */
export type MemberRequestKind = 'timeOff' | 'part';
export type MemberRequestStatus = 'pending' | 'approved' | 'declined';
export interface MemberRequest {
  id: string;
  personnelId: string;
  personnelName: string;
  kind: MemberRequestKind;
  /** timeOff: the service. */
  eventId?: string;
  /** part: the piece. */
  pieceId?: string;
  /** What it is about, frozen when sent ("Dress rehearsal · Fri, Jan 2", a piece title). */
  label: string;
  /** timeOff: optional reason. part: what they need (required). */
  note: string;
  submittedAt: number;
  status: MemberRequestStatus;
  decidedAt?: number;
  decidedBy?: string;
  decisionNote?: string;
}
export type NewMemberRequest = Pick<MemberRequest, 'kind' | 'eventId' | 'pieceId' | 'label' | 'note'>;

const fixtures = !db && FIXTURES_ON;

// Fixture state shared by the badge, the inbox and the player card.
let fxValue: MemberRequest[] = fixtures ? [...FIXTURE_MEMBER_REQUESTS] as MemberRequest[] : [];
const fxSubs = new Set<(v: MemberRequest[]) => void>();
const fxSet = (f: (v: MemberRequest[]) => MemberRequest[]) => { fxValue = f(fxValue); fxSubs.forEach(s => s(fxValue)); };
function useFx(): MemberRequest[] {
  const [v, set] = useState(fxValue);
  useEffect(() => { fxSubs.add(set); return () => { fxSubs.delete(set); }; }, []);
  return v;
}

const newestFirst = (a: MemberRequest, b: MemberRequest) => b.submittedAt - a.submittedAt;

/** Staff: every request. Subscribes only for Owner/Director (the pay-tier gate). */
export function useMemberRequests() {
  const gate = usePersonnelGate();
  const fx = useFx();
  const [live, setLive] = useState<MemberRequest[]>([]);
  useEffect(() => {
    if (!db || gate !== 'open') return;
    return onSnapshot(collection(db, 'memberRequests'),
      s => setLive(s.docs.map(d => ({ id: d.id, ...d.data() } as MemberRequest))), () => setLive([]));
  }, [gate]);
  const requests = useMemo(() => [...(fixtures ? (gate === 'open' ? fx : []) : live)].sort(newestFirst), [fx, live, gate]);

  /** Answer one. Approving time off marks the player Excused on that service first. */
  /** False when a write failed (trackWrite has already said so); later steps are skipped. */
  async function decide(r: MemberRequest, status: 'approved' | 'declined', note: string): Promise<boolean> {
    const decidedAt = Date.now();
    const decidedBy = currentDirectorName() ?? 'The office';
    const decisionNote = note.trim();
    const what = r.kind === 'timeOff' ? `time off from ${r.label}` : `the part request for ${r.label}`;
    const text = `${status === 'approved' ? 'Approved' : 'Declined'}: ${what}.${decisionNote ? ` ${decisionNote}` : ''}`;
    const excuse = status === 'approved' && r.kind === 'timeOff' && r.eventId;
    if (fixtures) {
      if (excuse) {
        const id = serviceAttendanceDocId(r.eventId!, r.personnelId);
        const i = FIXTURE_SERVICE_ATTENDANCE.findIndex(x => x.id === id);
        const rec = { id, personnelId: r.personnelId, eventId: r.eventId!, status: 'Excused' as const, updatedAt: decidedAt, updatedBy: decidedBy, updatedByRole: 'director' as const };
        if (i >= 0) FIXTURE_SERVICE_ATTENDANCE[i] = rec; else FIXTURE_SERVICE_ATTENDANCE.push(rec);
      }
      (FIXTURE_THREAD_MESSAGES[r.personnelId] ??= []).push({ id: `fx-${decidedAt}`, from: 'staff', text, at: decidedAt, byName: decidedBy });
      fxSet(list => list.map(x => x.id === r.id ? { ...x, status, decidedAt, decidedBy, ...(decisionNote ? { decisionNote } : {}) } : x));
      return true;
    }
    if (!db || !auth?.currentUser?.email) return false;
    const dbRef = db;
    const email = auth.currentUser.email;
    if (excuse && !await trackWrite('Attendance mark', () => setDoc(doc(dbRef, 'serviceAttendance', serviceAttendanceDocId(r.eventId!, r.personnelId)), {
        personnelId: r.personnelId, eventId: r.eventId!, status: 'Excused',
        updatedAt: decidedAt, updatedBy: decidedBy, updatedByRole: currentDirectorRole(),
      }).then(() => true))) return false;
    if (!await trackWrite('Request answer', () => updateDoc(doc(dbRef, 'memberRequests', r.id),
      { status, decidedAt, decidedBy, ...(decisionNote ? { decisionNote } : {}) }).then(() => true))) return false;
    return !!await trackWrite('Message', () => addDoc(collection(dbRef, 'threads', r.personnelId, 'messages'),
      { from: 'staff', text: text.slice(0, 2000), at: decidedAt, byEmail: email, byName: decidedBy.slice(0, 120) }).then(() => true));
  }

  async function remove(id: string) {
    if (fixtures) { fxSet(list => list.filter(x => x.id !== id)); return; }
    if (db) { const dbRef = db; await trackWrite('Request delete', () => deleteDoc(doc(dbRef, 'memberRequests', id))); }
  }

  return { requests, decide, remove };
}

/** A player: their own requests only (the query names them, as the rule needs). */
export function useMyRequests(personnelId: string, personnelName: string) {
  const fx = useFx();
  const [live, setLive] = useState<MemberRequest[]>([]);
  useEffect(() => {
    if (!db || !personnelId) return;
    return onSnapshot(query(collection(db, 'memberRequests'), where('personnelId', '==', personnelId)),
      s => setLive(s.docs.map(d => ({ id: d.id, ...d.data() } as MemberRequest))), () => setLive([]));
  }, [personnelId]);
  const requests = useMemo(() => (fixtures ? fx.filter(r => r.personnelId === personnelId) : [...live]).sort(newestFirst), [fx, live, personnelId]);

  async function send(req: NewMemberRequest): Promise<boolean> {
    const row = {
      personnelId, personnelName: personnelName.slice(0, 120), kind: req.kind, label: req.label.slice(0, 200), note: req.note.trim().slice(0, 1000),
      submittedAt: Date.now(), status: 'pending' as const,
      ...(req.kind === 'timeOff' ? { eventId: req.eventId } : { pieceId: req.pieceId }),
    };
    if (fixtures) { fxSet(list => [{ id: `fx-r${row.submittedAt}`, ...row }, ...list]); return true; }
    if (!db) return false;
    const dbRef = db;
    return !!(await trackWrite('Request', () => addDoc(collection(dbRef, 'memberRequests'), row).then(() => true)));
  }
  return { requests, send };
}
