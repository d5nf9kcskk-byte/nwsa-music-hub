import { useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, setDoc, where, writeBatch } from 'firebase/firestore';
import { ref as storageRef } from 'firebase/storage';
import { putFile } from '../../shared/putFile';
import { db } from '../firebase';
import { auth, storage } from '../firebaseAuth';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_MEMBER_REQUESTS, FIXTURE_SERVICE_ATTENDANCE, FIXTURE_THREAD_MESSAGES } from './fixturesAdult';
import { usePersonnelGate } from './personnelGate';
import { serviceAttendanceDocId } from './useServiceAttendance';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import { trackWrite } from '../writeStatus';
import { BUILD_ID } from '../../pwa';
import { formatDate, formatTime } from '../utils';
import { sendOutcome } from '../office/useOffice';
import type { SendResult } from '../office/officeCore';
import type { CalendarEvent } from '../types';

/**
 * A player's request to the office (#member-requests, personnel orgs only):
 * sheet music for a piece on their concerts (kind `part`), or a problem with
 * the app (`appIssue`, #app-issue: the page they were on, what they saw, an
 * optional screenshot at `memberRequestShots/<id>/shot`, and the device facts
 * the page adds itself). Time off is no longer asked here (Grant, 2026-12-19);
 * older `timeOff` requests still show, can be withdrawn while they wait, and
 * the office can still answer them. A player writes one as themself (firestore.rules
 * `memberRequests`) and reads only their own; Owner/Director read and answer
 * every one. An answer goes to the player as an office message in their
 * thread (`threads/{personnelId}`), and as a ping by email only if ticked. A
 * sick notice (`sick`, #sick-notice: the call and a word, both optional) always
 * emails the office, with no tick. Approving time off writes the
 * Excused mark on that service's roll (`serviceAttendance`, the same doc the
 * Attendance sheet writes, id `eventId__personnelId`).
 */
export type MemberRequestKind = 'timeOff' | 'part' | 'appIssue' | 'other' | 'sick';
export type MemberRequestStatus = 'pending' | 'approved' | 'declined';
export interface MemberRequest {
  id: string;
  personnelId: string;
  personnelName: string;
  kind: MemberRequestKind;
  /** timeOff: the service. sick: the call, when they named one. */
  eventId?: string;
  /** part: the piece. */
  pieceId?: string;
  /** What it is about, frozen when sent ("Dress rehearsal · Fri, Jan 2", a piece title). */
  label: string;
  /** timeOff and sick: optional. part: what they need (required). */
  note: string;
  submittedAt: number;
  status: MemberRequestStatus;
  decidedAt?: number;
  decidedBy?: string;
  decisionNote?: string;
  /** appIssue: the sender's sign-in account (the screenshot's upload is checked against it). */
  uid?: string;
  /** appIssue: what the page adds itself, never typed (#app-issue). */
  appVersion?: string;
  agent?: string;
  screen?: string;
  homeScreen?: boolean;
  /** appIssue: a screenshot was chosen; it is at shotPath(id) once its upload finished. */
  shot?: boolean;
  /** appIssue, optional: is it stopping them from doing something. 'yes' sorts it first for the office. */
  blocking?: 'yes' | 'no';
  /** appIssue, optional: when it happened, the org's own clock ("2026-12-19T19:30", ORG.timezone). */
  happenedAt?: string;
  /** appIssue, optional: once, or every time. */
  often?: 'once' | 'always';
  /** part and appIssue, optional: "Anything else?". */
  more?: string;
  /** The player ticked "Also email the office" (#email-opt-in): the function emails nobody without it. */
  email?: boolean;
}
export type NewMemberRequest = Pick<MemberRequest, 'kind' | 'pieceId' | 'eventId' | 'label' | 'note' | 'blocking' | 'happenedAt' | 'often' | 'more' | 'email'>;

/** The words for each kind, on the player's page and the office's. */
export const KIND_WORD: Record<MemberRequestKind, string> = { timeOff: 'Time off', part: 'Sheet music', appIssue: 'App issue', other: 'Something else', sick: 'Sick notice' };
/** Answered, never approved or declined. */
export const isAnswered = (r: Pick<MemberRequest, 'kind'>) => r.kind === 'appIssue' || r.kind === 'other' || r.kind === 'sick';
/** An app issue that stops the player doing something: first in the office's list, and marked. */
export const isBlocking = (r: Pick<MemberRequest, 'kind' | 'blocking' | 'status'>) => r.kind === 'appIssue' && r.blocking === 'yes' && r.status === 'pending';
/** The pages a player can name in an app-issue report (#app-issue): the player page's sections, in its menu's order. */
export const ISSUE_PAGES = [
  'Signing in', 'Next rehearsal', 'Coming up', 'My parts', 'Reading a part (the music reader)', 'From the office',
  'Messages', 'Requests', 'Forms', 'Contract and pay', 'Alerts', 'Help', 'Calendar or an event page', 'Other',
] as const;
/** Where an app-issue report's screenshot lives (storage.rules `memberRequestShots`). Staff read it with getBlob only. */
export const shotPath = (requestId: string) => `memberRequestShots/${requestId}/shot`;
/** Screenshot limits, the same as storage.rules. */
export const SHOT_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const SHOT_MAX = 10 * 1024 * 1024;
/** A `happenedAt` as stored (and as the rules accept it): a datetime-local value. */
export const HAPPENED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/** The device facts an app-issue report carries, read here, never typed. */
export function deviceFacts(): Pick<MemberRequest, 'appVersion' | 'agent' | 'screen' | 'homeScreen'> {
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return {
    appVersion: BUILD_ID.slice(0, 80),
    agent: navigator.userAgent.slice(0, 500),
    screen: `${window.screen.width}x${window.screen.height}, window ${window.innerWidth}x${window.innerHeight}`.slice(0, 40),
    homeScreen: !!standalone,
  };
}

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

/** Staff: every request. Subscribes only for Owner/Director (the pay-tier gate).
 *  `live` is null until the first answer, and `loading` is that wait: an empty list is not "nothing waiting" yet. */
export function useMemberRequests() {
  const gate = usePersonnelGate();
  const fx = useFx();
  const [live, setLive] = useState<MemberRequest[] | null>(null);
  useEffect(() => {
    if (!db || gate !== 'open') return;
    return onSnapshot(collection(db, 'memberRequests'),
      s => setLive(s.docs.map(d => ({ id: d.id, ...d.data() } as MemberRequest))), () => setLive([]));
  }, [gate]);
  const requests = useMemo(() => [...(fixtures ? (gate === 'open' ? fx : []) : live ?? [])].sort(newestFirst), [fx, live, gate]);

  /** Answer one: the answer, the Excused mark for approved time off, and the
   *  message to the player, in ONE batch. A request someone else answered
   *  first is refused by the rules, and then none of the three is written.
   *  `about` is what the request is really for (the service or piece the ids
   *  name), never the label the player typed. False when the write failed
   *  (trackWrite has already said so). `email`: the office ticked the box, so
   *  the player is emailed that they have a message (#email-opt-in). */
  async function decide(r: MemberRequest, status: 'approved' | 'declined', note: string, about = r.label, email = false): Promise<boolean> {
    const decidedAt = Date.now();
    const decidedBy = (currentDirectorName() ?? 'The office').slice(0, 120); // the rules' ceiling
    const decisionNote = note.trim();
    const what = r.kind === 'timeOff' ? `time off from ${about}` : r.kind === 'part' ? `the sheet music request for ${about}` : r.kind === 'appIssue' ? `your report about ${about}` : r.kind === 'sick' ? 'your sick notice' : 'your request';
    const text = `${isAnswered(r) ? 'Answered' : status === 'approved' ? 'Approved' : 'Declined'}: ${what}.${decisionNote ? ` ${decisionNote}` : ''}`;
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
    const me = auth.currentUser.email;
    // A fresh batch on every try: the tray's Retry runs this again, and a committed batch cannot be reused.
    return !!await trackWrite('Request answer', () => {
      const b = writeBatch(dbRef);
      if (excuse) b.set(doc(dbRef, 'serviceAttendance', serviceAttendanceDocId(r.eventId!, r.personnelId)), {
        personnelId: r.personnelId, eventId: r.eventId!, status: 'Excused',
        updatedAt: decidedAt, updatedBy: decidedBy, updatedByRole: currentDirectorRole(),
      });
      b.update(doc(dbRef, 'memberRequests', r.id), { status, decidedAt, decidedBy, ...(decisionNote ? { decisionNote } : {}) });
      b.set(doc(collection(dbRef, 'threads', r.personnelId, 'messages')),
        { from: 'staff', text: text.slice(0, 2000), at: decidedAt, byEmail: me, byName: decidedBy, ...(email ? { email: true } : {}) });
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

  return { requests, loading: !!db && gate !== 'blocked' && !live, decide, remove };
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

  /** `shot`: an app-issue report's screenshot. It uploads only after the
   *  report itself reached the Hub (the Storage rule reads the report), so
   *  `shotSent` is false when the report waited on this device or the upload
   *  failed; the report still stands. */
  async function send(req: NewMemberRequest, onLate?: (r: 'refused' | 'failed') => void, shot?: File | null): Promise<{ result: SendResult; shotSent: boolean }> {
    const issue = req.kind === 'appIssue';
    const more = req.kind !== 'other' && req.kind !== 'sick' && req.more?.trim() ? { more: req.more.trim().slice(0, 1000) } : {};
    const row = {
      personnelId, personnelName: personnelName.slice(0, 120), kind: req.kind, label: req.label.slice(0, 200), note: req.note.trim().slice(0, 1000),
      submittedAt: Date.now(), status: 'pending' as const, ...more, ...(req.email && req.kind !== 'sick' ? { email: true } : {}),
      ...(issue ? {
        uid: auth?.currentUser?.uid ?? '', ...deviceFacts(), shot: !!shot,
        ...(req.blocking ? { blocking: req.blocking } : {}),
        ...(req.happenedAt && HAPPENED.test(req.happenedAt) ? { happenedAt: req.happenedAt } : {}),
        ...(req.often ? { often: req.often } : {}),
      } : req.kind === 'part' ? { pieceId: req.pieceId } : req.kind === 'sick' && req.eventId ? { eventId: req.eventId } : {}),
    };
    if (fixtures) { fxSet(list => [{ id: `fx-r${row.submittedAt}`, ...row }, ...list]); return { result: 'sent', shotSent: !!shot }; }
    if (!db) return { result: 'failed', shotSent: false };
    const ref = doc(collection(db, 'memberRequests'));
    const result = await sendOutcome(setDoc(ref, row), 'Request', onLate);
    if (!shot || result !== 'sent' || !storage) return { result, shotSent: false };
    const shotSent = await putFile(storageRef(storage, shotPath(ref.id)), shot, { contentType: shot.type }).then(() => true, () => false);
    return { result, shotSent };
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
