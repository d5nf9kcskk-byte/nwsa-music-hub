/**
 * NWSA college / dual-enrollment music classes, Fall 2026 and Spring 2027
 * (the music department's printed schedule for each semester).
 * ONE list for group creation and calendar seeding. Teacher names ride on
 * `conductorName` so the class page shows who teaches even when that person
 * has no Hub login. Basic Conducting is intentionally omitted (not offered).
 */
export interface CollegeClassSpec {
  id: string;
  title: string;
  /** Catalog number(s), display-only. */
  courseCode?: string;
  room: string;
  start: string;
  end: string;
  /** Weekday numbers: 1=Mon … 5=Fri (UTC getUTCDay convention in seedCalendar). */
  days: number[];
  order: number;
  /** Instructor — stored as conductorName on the group. */
  teacher: string;
  /** Overrides COLLEGE_TERM: SPRING_TERM for a spring course, BOTH_TERMS for
   *  one that runs all year. Decides which semester its meetings are in. */
  term?: string;
}

/**
 * The semester a class runs unless its spec says otherwise, stored on each
 * group as `Ensemble.term`.
 *
 * It has to be SAID rather than worked out. `ORG.terms` is the MDCPS calendar
 * (its term ids carry the district's grading periods), while these courses run
 * on MDC's. `collegeClassEventDocs()` reads it too: a class is generated only
 * in a semester its term names.
 */
export const COLLEGE_TERM = 'Fall 2026';
export const SPRING_TERM = 'Spring 2027';
export const BOTH_TERMS = `${COLLEGE_TERM} and ${SPRING_TERM}`;

// A personnel build (an adult orchestra, not a school) ships none of the
// school's people. `typeof` because scripts and self-checks load this file
// outside Vite, where the define does not exist; in a build it folds away.
declare const __ORG_PERSONNEL__: boolean | undefined;
const ADULT = typeof __ORG_PERSONNEL__ !== 'undefined' && __ORG_PERSONNEL__;

export const COLLEGE_CLASSES: CollegeClassSpec[] = ADULT ? [] : [
  { id: 'class-college-piano-1', title: 'Class Piano 1', courseCode: 'MVK 1111',
    room: 'Room 4214', start: '08:00', end: '08:50', days: [1, 3], order: 60, teacher: 'Ron Cowler' },
  { id: 'class-college-sightsing-3', title: 'Sight Singing & Ear Training 3', courseCode: 'MUT 2246',
    room: 'Room 4204', start: '08:00', end: '08:50', days: [1, 3], order: 61, teacher: 'Susan Epstein' },
  { id: 'class-college-piano-3', title: 'Class Piano 3', courseCode: 'MVK 2121',
    room: 'Room 4214', start: '09:00', end: '09:50', days: [1, 3], order: 62, teacher: 'Ron Cowler' },
  { id: 'class-college-sightsing-1', title: 'Sight Singing & Ear Training 1', courseCode: 'MUT 1241',
    room: 'Room 4204', start: '09:00', end: '09:50', days: [1, 3], order: 63, teacher: 'Susan Epstein' },
  { id: 'class-college-opera-workshop', title: 'Opera Workshop / Theater', courseCode: 'MUO 1501 / MUO 3652', term: BOTH_TERMS,
    room: 'Room 4302', start: '10:00', end: '12:00', days: [1, 3, 5], order: 64, teacher: 'Sarah Cambidge' },
  { id: 'class-college-string-pedagogy', title: 'String Pedagogy', courseCode: 'MVS 4640',
    room: 'Room 4309', start: '10:30', end: '11:45', days: [1, 3], order: 65, teacher: 'Grant Gilman' },
  { id: 'class-college-forum', title: 'College Forum', term: BOTH_TERMS,
    room: 'Room 4204', start: '12:00', end: '13:00', days: [3], order: 66, teacher: 'Sarah Cambidge' },
  { id: 'class-college-opera-history', title: 'History and Literature of the Opera', courseCode: 'MUL 4662',
    room: 'Room 4309', start: '13:00', end: '14:15', days: [1, 3], order: 67, teacher: 'Richard Fleischman' },
  { id: 'class-college-music-1900', title: 'Music from 1900–1945', courseCode: 'MUC 4572',
    room: 'Room 4302', start: '14:30', end: '15:45', days: [1, 3], order: 68, teacher: 'Richard Fleischman' },
  { id: 'class-college-midi-1', title: 'MIDI Electronic Music 1', courseCode: 'MUM 2623C',
    room: 'Room 4214', start: '14:30', end: '15:20', days: [1, 3], order: 69, teacher: 'Albornoz' },
  { id: 'class-college-theory-1', title: 'Music Theory 1', courseCode: 'MUT 1111',
    room: 'Room 4204', start: '08:25', end: '09:40', days: [2, 4], order: 70, teacher: 'Susan Epstein' },
  { id: 'class-college-theory-3', title: 'Music Theory 3', courseCode: 'MUT 2116',
    room: 'Room 4204', start: '09:50', end: '11:05', days: [2, 4], order: 71, teacher: 'Susan Epstein' },
  { id: 'class-college-survey-history-1', title: 'Survey Music History 1', courseCode: 'MUH 3211',
    room: 'Room 4309', start: '09:50', end: '11:05', days: [2, 4], order: 72, teacher: 'Grant Gilman' },
  { id: 'class-college-form-analysis', title: 'Form & Analysis', courseCode: 'MUT 3611',
    room: 'Room 4204', start: '11:15', end: '12:30', days: [2, 4], order: 73, teacher: 'Susan Epstein' },
  { id: 'class-college-diction-1', title: 'Diction / Singing 1', courseCode: 'MUS 1211',
    room: 'Room 4210', start: '11:15', end: '12:05', days: [2, 4], order: 74, teacher: 'Sarah Cambage' },
  { id: 'class-college-french-singers', title: 'French for Singers', courseCode: 'MUS 3225',
    room: 'Room 4210', start: '13:10', end: '14:25', days: [2, 4], order: 75, teacher: 'Sarah Cambage' },
  // Spring 2027. University Orchestra and College Chamber Orchestra are on the
  // printed schedule too; they are rehearsals of the ensembles, not classes.
  { id: 'class-college-piano-2', title: 'Class Piano 2', courseCode: 'MVK 1112', term: SPRING_TERM,
    room: 'Room 4214', start: '08:00', end: '08:50', days: [1, 3], order: 80, teacher: 'Ron Cowler' },
  { id: 'class-college-sightsing-4', title: 'Sight Singing & Ear Training 4', courseCode: 'MUT 2247', term: SPRING_TERM,
    room: 'Room 4204', start: '08:00', end: '08:50', days: [1, 3], order: 81, teacher: 'Susan Epstein' },
  { id: 'class-college-piano-4', title: 'Class Piano 4', courseCode: 'MVK 2122', term: SPRING_TERM,
    room: 'Room 4214', start: '09:00', end: '09:50', days: [1, 3], order: 82, teacher: 'Ron Cowler' },
  { id: 'class-college-sightsing-2', title: 'Sight Singing & Ear Training 2', courseCode: 'MUT 1242', term: SPRING_TERM,
    room: 'Room 4204', start: '09:00', end: '09:50', days: [1, 3], order: 83, teacher: 'Susan Epstein' },
  { id: 'class-college-mozart', title: 'Music of Mozart', courseCode: 'MUL 4802', term: SPRING_TERM,
    room: 'Room 4309', start: '13:00', end: '14:15', days: [1, 3], order: 84, teacher: 'Richard Fleischman' },
  // Room left blank on purpose (Grant, Dec 26, 2026). The printed schedule says 4302; it does not meet there.
  { id: 'class-college-symphonic-lit', title: 'Symphonic Literature', courseCode: 'MUL 4500', term: SPRING_TERM,
    room: '', start: '14:30', end: '15:45', days: [1, 3], order: 85, teacher: 'Richard Fleischman' },
  { id: 'class-college-arranging', title: 'Arranging', courseCode: 'MUT 3321', term: SPRING_TERM,
    room: 'Room 4103', start: '08:00', end: '08:50', days: [2, 4], order: 86, teacher: 'Grant Gilman' },
  { id: 'class-college-theory-2', title: 'Music Theory 2', courseCode: 'MUT 1112', term: SPRING_TERM,
    room: 'Room 4204', start: '08:25', end: '09:40', days: [2, 4], order: 87, teacher: 'Jim Gasior' },
  { id: 'class-college-theory-4', title: 'Music Theory 4', courseCode: 'MUT 2117', term: SPRING_TERM,
    room: 'Room 4204', start: '09:50', end: '11:05', days: [2, 4], order: 88, teacher: 'Susan Epstein' },
  { id: 'class-college-midi-2', title: 'MIDI Electronic Music 2', courseCode: 'MUM 2624C', term: SPRING_TERM,
    room: 'Room 4214', start: '09:50', end: '10:40', days: [2, 4], order: 89, teacher: 'Albornoz' },
  { id: 'class-college-survey-history-2', title: 'Survey Music History 2', courseCode: 'MUH 3212', term: SPRING_TERM,
    room: 'Room 4309', start: '09:50', end: '11:05', days: [2, 4], order: 90, teacher: 'Grant Gilman' },
  { id: 'class-college-diction-2', title: 'Diction / Singing 2', courseCode: 'MUS 1241', term: SPRING_TERM,
    room: 'Room 4210', start: '11:15', end: '12:05', days: [2, 4], order: 91, teacher: 'Sarah Cambidge' },
  { id: 'class-college-tonal-counterpoint', title: 'Tonal Counterpoint', courseCode: 'MUT 4421', term: SPRING_TERM,
    room: 'Room 4204', start: '11:15', end: '12:30', days: [2, 4], order: 92, teacher: 'Susan Epstein' },
  { id: 'class-college-german-singers', title: 'German for Singers', courseCode: 'MUS 4235', term: SPRING_TERM,
    room: 'Room 4210', start: '13:10', end: '14:25', days: [2, 4], order: 93, teacher: 'Sarah Cambidge' },
  { id: 'class-college-actors-workshop-1', title: 'Actors Workshop 1', courseCode: 'TPP 4920', term: SPRING_TERM,
    room: 'Room 5904', start: '16:00', end: '17:15', days: [2, 4], order: 94, teacher: 'Randolph' },
];

export interface CollegeEnsembleSpec {
  id: string;
  name: string;
  order: number;
  defaultStartTime?: string;
  defaultEndTime?: string;
  meetingDays?: number[];
  defaultLocation?: string;
  conductorName: string;
}

/** College performing ensembles that belong in the College section (not All Ensembles). */
export const COLLEGE_ENSEMBLES: readonly CollegeEnsembleSpec[] = ADULT ? [] : [
  {
    id: 'college-chamber-orchestra',
    name: 'College Chamber Orchestra',
    order: 6,
    defaultStartTime: '14:30',
    defaultEndTime: '15:45',
    meetingDays: [4],
    defaultLocation: 'Room 4302',
    conductorName: 'Grant Gilman',
  },
  {
    id: 'college-vocal-ensemble',
    name: 'College Vocal Ensemble',
    order: 9,
    // Sings for the opera; weekly block TBD — Opera Workshop is the related class.
    conductorName: 'Sarah Cambage',
  },
];

export function collegeClassIdForTitle(title: string): string | undefined {
  return COLLEGE_CLASSES.find(c => c.title === title)?.id;
}

export function collegeClassForId(id: string): CollegeClassSpec | undefined {
  return COLLEGE_CLASSES.find(c => c.id === id);
}

/**
 * Every group id this program creates with `collegeLevel: true` — the ONE
 * list, and the same one `scripts/seed-college.mjs` writes the flag from.
 *
 * It exists for the GENERATORS (#college-hs-calendar-deps). They run from
 * these hardcoded specs, before there is any `ensembles` doc to read
 * `collegeLevel` off, so they cannot call `campusForGroup()` — and a
 * generator that hardcodes "which of these is the college one" a second time
 * is exactly how the College Chamber Orchestra ended up generated against the
 * MDCPS calendar while `collegeChamberRehearsalPatches()` patched it against
 * MDC's.
 */
export const COLLEGE_GROUP_IDS: ReadonlySet<string> = new Set<string>([
  ...COLLEGE_CLASSES.map(c => c.id),
  ...COLLEGE_ENSEMBLES.map(e => e.id),
]);
