/**
 * The public records Ask answers from (#ask), each with where it stands.
 *
 * The page hooks (useEvents, useStudentsPublic and the rest) say "loading" or
 * not, and that is not enough here: offline, Firestore hands back an EMPTY
 * list from this device and calls it loaded, and Ask would answer "Nothing is
 * on your schedule tomorrow". So these listeners also ask where each list
 * came from, and askReadiness() answers only over lists the server has
 * confirmed. They are the same queries the pages use, so Firestore serves
 * both from one stream and nothing is read twice.
 *
 * Mounted by AskPanel, so only while the search is open. PUBLIC collections
 * only, and nothing here writes: askLogic.selfcheck.ts reads this file.
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where, type Firestore, type Query } from 'firebase/firestore';
import { db } from '../../director/firebase';
import { normalizeEvent } from '../../director/hooks/useEvents';
import {
  FIXTURES_ON, FIXTURE_ASSIGNMENTS, FIXTURE_ENSEMBLES, FIXTURE_EVENTS, FIXTURE_PIECES, FIXTURE_ROSTER_OVERRIDES,
  FIXTURE_SEATING_CHARTS, FIXTURE_SIGNUPS, FIXTURE_STUDENTS,
} from '../../director/hooks/fixtures';
import { addDays, todayStr } from '../../director/utils';
import type {
  Announcement, Assignment, CalendarEvent, CampusLocation, Ensemble, RepertoirePiece, RosterOverride, SeatingChart,
  SignupForm, SignupSlotBooking, Student,
} from '../../director/types';
import type { PublicLesson } from '../../shared/publicLesson';
import { WINDOW_AHEAD_DAYS, WINDOW_BACK_DAYS } from '../hooks/usePublicEvents';
import type { DateRange } from '../hooks/eventWindow';
import type { AskSource } from './askLogic';
import { roomName } from './askLogic';

type Row = { id: string } & Record<string, unknown>;
interface Source { status: AskSource; rows: Row[] }
const WAITING: Source = { status: 'waiting', rows: [] };

/** One list, by key. The part after the slash is a student id or two dates. */
function queryFor(store: Firestore, key: string): Query {
  const [name, a, b] = key.split('/');
  switch (name) {
    case 'ensembles': return query(collection(store, 'ensembles'), orderBy('order'));
    case 'pieces': return collection(store, 'repertoire');
    case 'assignments': return collection(store, 'assignments');
    case 'announcements': return collection(store, 'announcements');
    case 'forms': return collection(store, 'signupForms');
    case 'charts': return collection(store, 'seatingCharts');
    case 'locations': return query(collection(store, 'locations'), orderBy('room'));
    case 'students': return query(collection(store, 'studentsPublic'), orderBy('name'));
    case 'overrides': return query(collection(store, 'rosterOverridesPublic'));
    case 'season': return query(collection(store, 'events'), where('type', 'in', ['Concert', 'Event']));
    case 'days': return query(collection(store, 'events'), where('date', '>=', a), where('date', '<=', b), orderBy('date'));
    case 'lessons': return query(collection(store, 'lessonsPublic'), where('studentId', '==', a));
    case 'bookings': return query(collection(store, 'signupSlotBookings'), where('studentId', '==', a));
    default: throw new Error(`Ask has no list called ${name}`);
  }
}

const FIXTURES: Record<string, unknown[]> = !FIXTURES_ON ? {} : {
  ensembles: FIXTURE_ENSEMBLES, pieces: FIXTURE_PIECES, assignments: FIXTURE_ASSIGNMENTS, forms: FIXTURE_SIGNUPS,
  charts: FIXTURE_SEATING_CHARTS, students: FIXTURE_STUDENTS, overrides: FIXTURE_ROSTER_OVERRIDES, days: FIXTURE_EVENTS,
};
const RETRY_MS = 3000;

/** Listen to every list named, for as long as it is named. */
function useSources(keys: readonly string[]): (key: string) => Source {
  const [got, setGot] = useState<Record<string, Source>>({});
  const joined = keys.join('|');
  useEffect(() => {
    if (!db || !joined) return;
    const store = db;
    let alive = true;
    const stops = joined.split('|').map(key => {
      let stop = () => {};
      let timer: ReturnType<typeof setTimeout> | undefined;
      const attach = () => {
        let first = true;
        stop = onSnapshot(
          queryFor(store, key),
          // Without this Firestore does not say when the server has confirmed
          // a list this device already had, and Ask would wait for ever.
          { includeMetadataChanges: true },
          snap => {
            const status = snap.metadata.fromCache ? 'cache' : 'server';
            // Only its standing changed: keep the rows, so nothing is worked
            // out again.
            const rows = first || snap.docChanges().length > 0 ? snap.docs.map(d => ({ ...d.data(), id: d.id })) : null;
            first = false;
            setGot(prev => ({ ...prev, [key]: { status, rows: rows ?? prev[key]?.rows ?? [] } }));
          },
          () => {
            // An error ends a listener for good, so start another shortly.
            setGot(prev => ({ ...prev, [key]: { status: 'failed', rows: prev[key]?.rows ?? [] } }));
            if (alive) timer = setTimeout(attach, RETRY_MS);
          },
        );
      };
      attach();
      return () => { clearTimeout(timer); stop(); };
    });
    // What was heard is forgotten with the listener: a list nobody listens to
    // any more is not "confirmed by the server".
    return () => { alive = false; stops.forEach(s => s()); setGot({}); };
  }, [joined]);
  return key => {
    if (db) return got[key] ?? WAITING;
    return { status: FIXTURES_ON ? 'server' : 'failed', rows: (FIXTURES[key.split('/')[0]] ?? []) as Row[] };
  };
}

const SCHOOL = [
  'ensembles', 'pieces', 'assignments', 'announcements', 'forms', 'charts', 'locations', 'students', 'overrides', 'season',
];
const event = (r: Row) => {
  const e = normalizeEvent({ ensembleIds: [], ...r } as unknown as CalendarEvent);
  return e.location ? { ...e, location: roomName(e.location) } : e;
};

/**
 * @param studentIds whose lessons and booked times to load
 * @param more days outside the live window that a question asked about
 */
export function useAskData(studentIds: readonly string[], more: DateRange | null) {
  const [live] = useState<DateRange>(() => ({ from: addDays(todayStr(), -WINDOW_BACK_DAYS), to: addDays(todayStr(), WINDOW_AHEAD_DAYS) }));
  const liveKey = `days/${live.from}/${live.to}`;
  const moreKey = more ? `days/${more.from}/${more.to}` : '';
  const school = useSources([...SCHOOL, liveKey]);
  const own = useSources(studentIds.flatMap(id => [`lessons/${id}`, `bookings/${id}`]));
  const extra = useSources(moreKey ? [moreKey] : []);

  const list = <T,>(key: string) => school(key).rows as unknown as T[];
  const [ensembles, pieces, rawAssignments, announcements, forms, rawCharts, rawLocations, rawStudents, overrides] = [
    list<Ensemble>('ensembles'), list<RepertoirePiece>('pieces'), list<Assignment>('assignments'), list<Announcement>('announcements'),
    list<SignupForm>('forms'), list<SeatingChart>('charts'), list<CampusLocation>('locations'), list<Student>('students'),
    list<RosterOverride>('overrides'),
  ];
  const [season, days, extraDays] = [school('season').rows, school(liveKey).rows, moreKey ? extra(moreKey).rows : WAITING.rows];

  // A record with no status is an active student, as in useStudentsPublic. A
  // list a record leaves out is an empty one: one old record must not stop
  // every answer.
  const students = useMemo(() => rawStudents.map(s => ({ ...s, status: s.status ?? 'Active', ensembleIds: s.ensembleIds ?? [] })), [rawStudents]);
  const assignments = useMemo(() => rawAssignments.map(a => ({ ...a, ensembleIds: a.ensembleIds ?? [] })), [rawAssignments]);
  const charts = useMemo(() => rawCharts.map(c => ({ ...c, sections: (c.sections ?? []).map(s => ({ ...s, seats: s.seats ?? [] })) })), [rawCharts]);
  const locations = useMemo(() => rawLocations.map(l => ({ ...l, room: roomName(l.room) })), [rawLocations]);
  const events = useMemo(() => {
    const byId = new Map([...extraDays, ...season, ...days].map(r => [r.id, event(r)]));
    return [...byId.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [season, days, extraDays]);

  return {
    ensembles, pieces, assignments, announcements, forms, charts, locations, students, overrides, events,
    lessons: studentIds.flatMap(id => own(`lessons/${id}`).rows as unknown as PublicLesson[]).filter(l => !!l.date),
    bookings: studentIds.flatMap(id => own(`bookings/${id}`).rows as unknown as SignupSlotBooking[]),
    sources: [
      ...[...SCHOOL, liveKey].map(k => school(k).status),
      ...studentIds.flatMap(id => [own(`lessons/${id}`).status, own(`bookings/${id}`).status]),
    ],
    /** The live window, then the days asked for once they have arrived. */
    loaded: more && extra(moreKey).status === 'server' ? [live, more] : [live],
    moreStatus: moreKey ? extra(moreKey).status : 'waiting' as AskSource,
  };
}
