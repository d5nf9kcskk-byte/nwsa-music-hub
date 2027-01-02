import { useState, useEffect } from 'react';
import {
  collection, onSnapshot, doc, setDoc, updateDoc, deleteDoc, deleteField, query, orderBy,
  arrayUnion, arrayRemove,
} from 'firebase/firestore';
import { db } from '../firebase';
import { noteLoadError, noteLoadOk } from '../../shared/appStatus';
import { trackWrite } from '../writeStatus';
import { FIXTURE_ADMINS } from './fixturesAdult';
// Safe direction: currentDirector.ts imports only TYPES back from this file,
// so the edge is erased at build time and there is no runtime cycle.
import { useCurrentDirector } from '../currentDirector';
import {
  directorRole,
  directorRoles,
  hasDirectorRole,
  isStaffMember,
  primaryDirectorRole,
  directorRoleLabels,
  type DirectorRole,
} from '../directorRoles';

export type { DirectorRole };
export {
  directorRole,
  directorRoles,
  hasDirectorRole,
  isStaffMember,
  primaryDirectorRole,
  directorRoleLabels,
};

/**
 * Director allowlist, stored as data (#deploy-hang fix). Each doc's id is the
 * director's lowercased Google sign-in email; presence grants access. Adding or
 * removing a director is a plain Firestore write — no rules redeploy — which is
 * what ends the old "added a director, their saves silently fail until someone
 * hand-deploys the rules" trap. Enforcement lives in firestore.rules (only the
 * Owner may add/remove/change roles here); this hook powers the Directors screen.
 *
 * Four access levels (#roles) — see StaffRole in types.ts:
 *   • owner     — the one account that can manage this list (add/remove
 *                 directors, change roles). Assigned out-of-band, never through
 *                 the app, so there's never more than one by accident.
 *   • director  — full edit access to everything except this list.
 *   • teacher   — scoped to scheduling private lessons for their own assigned
 *                 students (see Lesson / useLessons). Cannot touch rosters,
 *                 schedule, repertoire, documents, announcements, or this list.
 *   • assistant — Student Assistant: takes roll (attendance) for the
 *                 ensembles in `assignedEnsembleIds`. Optional extras on
 *                 `assistantCapabilities` (schedule / repertoire / sign-ups /
 *                 announcements) — never contacts, notes, or grades.
 * A doc with no `role`/`roles` (every director created before this feature) is
 * treated as ['director'] everywhere — see `directorRoles()`.
 *
 * Multi-role (#roles): one person may hold several levels at once (e.g.
 * director + applied teacher). Stored as `roles: StaffRole[]`; the legacy
 * single `role` field is still read for unmigrated docs.
 */

/**
 * The fields on an entry that record which sign-in account is the person's
 * (#google-binding). The server writes them; nothing here may, and the rules
 * refuse it. `addDirector` and "Reset" are the only places that name them.
 */
export const BINDING_KEYS = ['googleSub', 'boundUid', 'boundAt', 'passwordSet', 'staffPassword'] as const;

/**
 * Has the server recorded this person's sign-in account? An account on
 * record, opened either by their Google account or by a password the server
 * set (#password-sign-in). The switch script counts the same way
 * (scripts/require-google-ties.mjs).
 */
export const isConfirmed = (d: Pick<Director, 'googleSub' | 'boundUid' | 'passwordSet'>): boolean =>
  !!d.boundUid && (!!d.googleSub || d.passwordSet === true);

export interface Director {
  email: string;    // doc id
  name?: string;    // display name — auto-captured from Google profile on
                     // first sign-in (see currentDirector.ts), editable after
  /** @deprecated Prefer `roles`. Still read for unmigrated docs. */
  role?: DirectorRole;
  /** One or more access levels — a director who also teaches lists both. */
  roles?: DirectorRole[];
  addedBy?: string; // email of the director who added them
  addedAt?: number; // epoch ms
  /**
   * Which sign-in account is this person's (#google-binding): Google's id
   * for them, the one Hub account that goes with it, and when it was
   * recorded. Written by the `bindGoogle` Cloud Function ONLY, the first
   * time the person opens the Hub after signing in with Google. The app
   * never sets these (BINDING_KEYS below). The Owner may clear them (the
   * Directors screen's "Reset"), and the person is tied again the next time
   * they open the Hub.
   */
  googleSub?: string;
  boundUid?: string;
  boundAt?: number;
  /** The server has set a password on that account, by the Hub's emailed link (#password-sign-in). */
  passwordSet?: boolean;
  /** The school's server marked this STAFF entry's password (#password-sign-in); the rules' staff arm asks for it. */
  staffPassword?: boolean;
  /** Applied-teacher only: instrument(s) they teach, e.g. ["Violin"]. */
  instruments?: string[];
  /** Applied-teacher only: students they give private lessons to. An Owner/Director
   *  sets this when adding the teacher; the teacher may adjust it themselves
   *  afterward (firestore.rules allows a director to self-edit this field). */
  assignedStudentIds?: string[];
  /** Applied-teacher only: the STANDING weekly lesson time for each assigned
   *  student, keyed by student id (#applied). Lives here, beside the
   *  assignment it qualifies, rather than in a collection of its own — see
   *  src/director/lessonSchedule.ts for why, and for the expansion into
   *  ordinary dated Lesson docs. Staff-only, like the whole directors doc. */
  lessonSlots?: Record<string, import('../lessonSchedule').LessonSlot>;
  /** Applied-teacher only: the parts of the paper High School Lesson Log that
   *  are filled in ONCE per student per term rather than once per lesson —
   *  the Jury Repertoire List and the three signature lines. Keyed by
   *  `sheetKey(studentId, schoolYear, term)` so Fall and Spring are separate
   *  sheets, as on paper. Here beside `lessonSlots` for the same reason: no
   *  new collection and no second query/rule pair (#applied). */
  lessonLogSheets?: Record<string, import('../lessonLog').LessonLogSheet>;
  /** Ensembles / classes this person is responsible for — conducting (director),
   *  roll (assistant), or teaching (classroom). Jazz Combos can also match by
   *  name pattern via `assignedEnsemblePatterns`. */
  assignedEnsembleIds?: string[];
  /** Name patterns (case-insensitive regex) that expand to ensemble ids at read
   *  time — e.g. every "Jazz Combo #N" joins automatically. */
  assignedEnsemblePatterns?: string[];
  /** Student Assistant only: optional extras beyond take-roll (see
   *  AssistantCapability). Absent / empty = roll only. */
  assistantCapabilities?: import('../types').AssistantCapability[];
  /** This person's OWN default playing-exam rubric (#exam-rubric). A new
   *  Playing Exam starts from it, and an exam that never chose one grades
   *  with it, so two directors on the same Hub weight their exams their own
   *  way without either one editing the other's. Here on the staff doc for
   *  the same reason as `lessonSlots` above: no new collection and no second
   *  query/rule pair. Self-editable — which means `examRubric` is in the
   *  directors self-update hasOnly list in firestore.rules, and must stay
   *  there or saving a default starts failing silently. */
  examRubric?: import('../examRubric').RubricCriterion[];
  /** One-off events on this person's "my calendar" beyond their assigned
   *  groups — a rehearsal or class they were pulled into for a day
   *  (#my-calendar-extras). Lives HERE, on the staff-only doc, and never on the
   *  event: `events` is world-readable and a staff email on it would publish
   *  who works here. Self-editable — `extraEventIds` is in the directors
   *  self-update hasOnly list in firestore.rules. */
  extraEventIds?: string[];
  /** MDC work email — shown on ensemble/class pages instead of the Gmail login. */
  mdcEmail?: string;
  phone?: string;
}

/**
 * Save this person's OWN default playing-exam rubric (#exam-rubric). A plain
 * self-update, allowed by the `examRubric` entry in the directors self-update
 * hasOnly list in firestore.rules — that entry and this call ship together.
 */
export async function saveMyExamRubric(
  email: string,
  criteria: import('../examRubric').RubricCriterion[],
): Promise<void> {
  if (!db) return;
  await updateDoc(doc(db, 'directors', directorEmailId(email)), { examRubric: criteria });
}

/** Put one event on (or take it off) this person's OWN "my calendar"
 *  (#my-calendar-extras). The staffFeed function picks it up on the next
 *  refresh; nothing about the event itself changes. */
export async function setEventOnMyCalendar(email: string, eventId: string, on: boolean): Promise<void> {
  if (!db) return;
  await updateDoc(doc(db, 'directors', directorEmailId(email)), {
    extraEventIds: on ? arrayUnion(eventId) : arrayRemove(eventId),
  });
}

/** Normalise an email to the form used as the Firestore doc id. */
export function directorEmailId(email: string): string {
  return email.trim().toLowerCase();
}

declare const __ORG_PERSONNEL__: boolean;

export function useDirectors() {
  const [directors, setDirectors] = useState<Director[]>(__ORG_PERSONNEL__ && import.meta.env.VITE_FIXTURES ? FIXTURE_ADMINS : []);
  const [loading, setLoading] = useState(true);
  // `directors` is `allow list: if isOwner()` — LISTING the staff roster is
  // the Owner's alone (#roles). Three screens call this hook and two of them
  // are reachable by non-Owners (Sign-ups, Private lessons), where the
  // listener could only ever fail: permission-denied, which raises the
  // app-wide "couldn't load" strip over a screen that is working fine.
  // Guarding HERE rather than at each call site is what makes that true for
  // every caller, including the next one. A non-Owner gets an empty list,
  // exactly what the failing listener left them with, minus the false alarm.
  const isOwner = hasDirectorRole(useCurrentDirector(), 'owner');

  useEffect(() => {
    if (!db || !isOwner) { setLoading(false); return; }
    const q = query(collection(db, 'directors'), orderBy('email'));
    return onSnapshot(q, snap => {
      // (#member-sign-in) Players are Directors entries too; they are managed
      // from Personnel, never on the Directors screen.
      setDirectors(__ORG_PERSONNEL__
        ? snap.docs.map(d => ({ email: d.id, ...d.data() } as Director)).filter(d => !(d.roles as string[] | undefined)?.includes('member'))
        : snap.docs.map(d => ({ email: d.id, ...d.data() } as Director)));
      noteLoadOk('directors');
      setLoading(false);
    }, () => { noteLoadError('directors'); setLoading(false); });
  }, [isOwner]);

  /** Add a new director (Owner only — enforced in firestore.rules). Role
   *  defaults to 'director'; 'owner' is never assignable from the app. */
  async function addDirector(email: string, addedBy?: string, extra?: {
    name?: string;
    roles?: Exclude<DirectorRole, 'owner'>[];
    /** @deprecated Use `roles`. */
    role?: Exclude<DirectorRole, 'owner'>;
    instruments?: string[];
    assignedStudentIds?: string[];
    assignedEnsembleIds?: string[];
    assistantCapabilities?: import('../types').AssistantCapability[];
    mdcEmail?: string;
    phone?: string;
  }) {
    if (!db) return;
    const dbRef = db;
    const id = directorEmailId(email);
    const roles = extra?.roles ?? (extra?.role ? [extra.role] : ['director']);
    // (#google-binding) "Adding" an address that is already listed replaces
    // the entry. It must not also wipe which sign-in account is theirs, so
    // that record rides along exactly as the server wrote it. (The rules let
    // a browser carry those fields unchanged, never set or alter them.)
    const existing = directors.find(d => d.email === id);
    const kept = Object.fromEntries(
      BINDING_KEYS.filter(k => existing?.[k] !== undefined).map(k => [k, existing![k]]),
    );
    await trackWrite('Director', () =>
      setDoc(doc(dbRef, 'directors', id), {
        email: id,
        roles,
        ...kept,
        ...(extra?.name ? { name: extra.name } : {}),
        ...(extra?.instruments ? { instruments: extra.instruments } : {}),
        ...(extra?.assignedStudentIds ? { assignedStudentIds: extra.assignedStudentIds } : {}),
        ...(extra?.assignedEnsembleIds ? { assignedEnsembleIds: extra.assignedEnsembleIds } : {}),
        ...(extra?.assistantCapabilities?.length
          ? { assistantCapabilities: extra.assistantCapabilities }
          : {}),
        ...(extra?.mdcEmail ? { mdcEmail: extra.mdcEmail } : {}),
        ...(extra?.phone ? { phone: extra.phone } : {}),
        addedBy: addedBy ?? null,
        addedAt: Date.now(),
      }));
  }

  /**
   * Edit an existing director's name / role / instruments / assigned
   * students or ensembles. Owner can change anything about anyone;
   * firestore.rules also lets a signed-in director update ONLY `name` or
   * `assignedStudentIds` on their OWN doc (self-service name capture and
   * "students assigned to me"). A key explicitly set to `undefined` is
   * DELETED (ignoreUndefinedProperties would otherwise drop it silently and
   * strand e.g. a stale ensemble list on someone switched away from
   * assistant).
   */
  async function updateDirector(email: string, patch: Partial<Omit<Director, 'email'>>) {
    if (!db) return;
    const dbRef = db;
    const id = directorEmailId(email);
    const payload = Object.fromEntries(
      Object.entries(patch).map(([k, v]) => [k, v === undefined ? deleteField() : v]),
    );
    await trackWrite('Director update', () => updateDoc(doc(dbRef, 'directors', id), payload));
  }

  async function removeDirector(email: string) {
    if (!db) return;
    const dbRef = db;
    await trackWrite('Director removal', () =>
      deleteDoc(doc(dbRef, 'directors', directorEmailId(email))));
  }

  return { directors, loading, addDirector, updateDirector, removeDirector };
}

/**
 * A single director's own doc, live. Unlike `useDirectors()` (which lists
 * the whole collection — Owner-only under firestore.rules), this only ever
 * `get`s one doc, which any signed-in user may do for their OWN email — so
 * a Teacher can read/edit their own `assignedStudentIds` without needing
 * list access to everyone else's.
 */
export function useMyDirector(email: string | null | undefined) {
  const [director, setDirector] = useState<Director | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db || !email) { setLoading(false); return; }
    const id = directorEmailId(email);
    return onSnapshot(doc(db, 'directors', id), snap => {
      setDirector(snap.exists() ? ({ email: id, ...snap.data() } as Director) : null);
      setLoading(false);
    }, () => setLoading(false));
  }, [email]);

  return { director, loading };
}

/** What the server last did with the sign-in requirement (#google-binding). */
export interface SignInSwitch {
  /** Is a sign-in honoured only on the account an entry names? */
  required: boolean;
  lastRun?: { mode?: string; result?: string; at?: number; notConfirmed?: number; cleared?: number };
}

/**
 * The sign-in requirement, for the Owner's Directors screen. The rules let
 * only the Owner read `serverConfig/signIn`, and nothing in a browser write
 * it: it is changed by the *Require Google Ties* workflow, whose public log
 * says nothing about the result. This is where the result is said.
 */
export function useSignInSwitch(isOwner: boolean): SignInSwitch | null {
  const [state, setState] = useState<SignInSwitch | null>(null);
  useEffect(() => {
    if (!db || !isOwner) return;
    return onSnapshot(doc(db, 'serverConfig', 'signIn'), snap => {
      setState({ required: snap.get('googleTieRequired') === true, lastRun: snap.get('lastRun') });
    }, () => setState(null));
  }, [isOwner]);
  return state;
}

/** What the *Audit Sign-in Accounts* workflow last found (#google-binding). */
export interface SignInAudit {
  at?: number;
  result?: string;
  /** Sign-in accounts that are not what the Hub expects, by address. */
  needALook: string[];
  /** Listed addresses that have no sign-in account yet. */
  listedWithNoAccount: string[];
}

/**
 * The audit's note, for the Owner's Directors screen. Its public log prints
 * one word; WHICH accounts is said here, where only the Owner can read it.
 */
export function useSignInAudit(isOwner: boolean): SignInAudit | null {
  const [state, setState] = useState<SignInAudit | null>(null);
  useEffect(() => {
    if (!db || !isOwner) return;
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    return onSnapshot(doc(db, 'serverConfig', 'signInAudit'), snap => {
      setState(snap.exists() ? {
        at: snap.get('at'), result: snap.get('result'),
        needALook: list(snap.get('needALook')), listedWithNoAccount: list(snap.get('listedWithNoAccount')),
      } : null);
    }, () => setState(null));
  }, [isOwner]);
  return state;
}
