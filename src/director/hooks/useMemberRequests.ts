import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { auth } from '../firebaseAuth';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_MEMBER_REQUESTS, FIXTURE_SERVICE_ATTENDANCE, FIXTURE_THREAD_MESSAGES } from './fixturesAdult';
import { usePersonnelGate } from './personnelGate';
import { serviceAttendanceDocId } from './useServiceAttendance';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import { trackWrite } from '../writeStatus';
import { formatDate, formatTime } from '../utils';
import { sendOutcome } from '../office/useOffice';
import type { SendResult } from '../office/officeCore';
import type { CalendarEvent } from '../types';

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

/** "Rehearsal · Fri, Jan 2 · 7:00 PM": a service as a request names it. The
 *  time tells two services on one day apart. */
export const serviceLabel = (e: CalendarEvent) =>
  `${e.title || e.type} · ${formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' })}${e.startTime ? ` · ${formatTime(e.startTime)}` : ''}`;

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

  /** Answer one: the answer, the Excused mark for approved time off, and the
   *  message to the player, in ONE batch. A request someone else answered
   *  first is refused by the rules, and then none of the three is written.
   *  `about` is what the request is really for (the service or piece the ids
   *  name), never the label the player typed. False when the write failed
   *  (trackWrite has already said so). */
  async function decide(r: MemberRequest, status: 'approved' | 'declined', note: string, about = r.label): Promise<boolean> {
    const decidedAt = Date.now();
    const decidedBy = (currentDirectorName() ?? 'The office').slice(0, 120); // the rules' ceiling
    const decisionNote = note.trim();
    const what = r.kind === 'timeOff' ? `time off from ${about}` : `the part request for ${about}`;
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
    // A fresh batch on every try: the tray's Retry runs this again, and a committed batch cannot be reused.
    return !!await trackWrite('Request answer', () => {
      const b = writeBatch(dbRef);
      if (excuse) b.set(doc(dbRef, 'serviceAttendance', serviceAttendanceDocId(r.eventId!, r.personnelId)), {
        personnelId: r.personnelId, eventId: r.eventId!, status: 'Excused',
        updatedAt: decidedAt, updatedBy: decidedBy, updatedByRole: currentDirectorRole(),
      });
      b.update(doc(dbRef, 'memberRequests', r.id), { status, decidedAt, decidedBy, ...(decisionNote ? { decisionNote } : {}) });
      b.set(doc(collection(dbRef, 'threads', r.personnelId, 'messages')),
        { from: 'staff', text: text.slice(0, 2000), at: decidedAt, byEmail: email, byName: decidedBy });
      return b.commit().then(() => true);
    });
  }

  /** Only a request still waiting: an answer was told to the player, and an
   *  approval's Excused mark is on the roll (the rules refuse it too). */
  async function remove(r: MemberRequest) {
    if (r.status !== 'pending') return;
    if (fixtures) { fxSet(list => list.filter(x => x.id !== r.id)); return; }
    if (db) { const dbRef = db; await trackWrite('Request delete', () => deleteDoc(doc(dbRef, 'memberRequests', r.id))); }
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

  async function send(req: NewMemberRequest, onLate?: (r: 'refused' | 'failed') => void): Promise<SendResult> {
    const row = {
      personnelId, personnelName: personnelName.slice(0, 120), kind: req.kind, label: req.label.slice(0, 200), note: req.note.trim().slice(0, 1000),
      submittedAt: Date.now(), status: 'pending' as const,
      ...(req.kind === 'timeOff' ? { eventId: req.eventId } : { pieceId: req.pieceId }),
    };
    if (fixtures) { fxSet(list => [{ id: `fx-r${row.submittedAt}`, ...row }, ...list]); return 'sent'; }
    if (!db) return 'failed';
    return sendOutcome(addDoc(collection(db, 'memberRequests'), row), 'Request', onLate);
  }

  /** Withdraw my own request while nobody has answered it. An answered one
   *  stays: the rules refuse its delete, as they refuse the office's. */
  async function withdraw(r: MemberRequest, onLate?: (r: 'refused' | 'failed') => void): Promise<SendResult> {
    if (r.status !== 'pending') return 'refused';
    if (fixtures) { fxSet(list => list.filter(x => x.id !== r.id)); return 'sent'; }
    if (!db) return 'failed';
    return sendOutcome(deleteDoc(doc(db, 'memberRequests', r.id)), 'Request withdrawal', onLate);
  }
  return { requests, send, withdraw };
}
