import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import { useStudents } from '../hooks/useStudents';
import { useEvents } from '../hooks/useEvents';
import { useRepertoire } from '../hooks/useRepertoire';
import { useRosterOverrides } from '../hooks/useRosterOverrides';
import { useSeatingCharts } from '../hooks/useSeatingCharts';
import { resolveRoster } from '../rosterResolver';
import { EVENT_TYPES, TIME_BLOCKS, performingEnsembles, classGroups, isClassGroup, isMasterClass, formatTime, parseDate, toDateStr, WEEKDAY_LABELS } from '../utils';
import { PiecePicker } from '../repertoire/PiecePicker';
import { RichTextArea } from '../components/RichTextArea';
import { EditedByLine } from '../components/EditedByLine';
import { useModalA11y } from '../../shared/useModalA11y';
import { askToClose, leaveOverlays } from '../../shared/overlayBack';
import { shouldProposeWrites } from '../hooks/usePendingActions';
import { useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import { recordActivity } from '../hooks/useActivityLog';
import { whenQueued } from '../writeStatus';
import { isSharedBlock, sharedBlockLabel } from '../../shared/sharedBlock';
import { SENIOR_GRADE, gradeExcusedFromAudience, seniorsExcused } from '../../shared/audienceExcusal';
import { displayName } from '../../shared/personName';
import { enableCheckinPatch } from '../../shared/concertCheckin';
import { studentMatchesQuery } from '../studentSearch';
import { useAnnouncements } from '../hooks/useAnnouncements';
import { announceChange } from './changeOps';
import { cancelPostId, contractsNaming, deleteCallVerdict, formBase, formChanged, uncancelledReceipt, type ContractsRead } from './formGuards';
import { collection, deleteField, doc, getDocsFromServer, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { changeReceipt } from './changePlan';
import { concertChartFor, chartPieceIds, isPieceChart } from '../../shared/concertRosters';
import type { CalendarEvent, Contract, Ensemble, EventType, EventStatus, SeatingChart, EventEquipment } from '../types';
import { backdropClose } from '../../shared/backdropClose';
import { GroupPicker } from '../components/GroupPicker';
import { ChangeNoteEsField } from './ChangeNoteEsField';
import { bannerDrafterOn } from './bannerDrafterFlag';
import { useContractTemplates } from '../hooks/useContractTemplates';
import { useContracts } from '../hooks/useContracts';
import { usePersonnelGate } from '../hooks/personnelGate';
import { serviceReachNote } from '../personnel/concertRoster';
import { isChangedCall } from '../office/officeCore';
import { dressWording } from '../personnel/contractTerms';
import VenueAddressInput from './VenueAddressInput';
import { percussionPlan, shownEquipment, tallyBasis } from '../../shared/equipment';
import { ShareButton } from '../../shared/ShareButton';
import { publicLink } from '../shareLink';
import { schoolTally } from '../../shared/equipmentRoster';
import { GrowTextarea } from '../../shared/GrowTextarea';
import { richTextToPlain } from '../../shared/richTextParse';
import { Fold, SchoolFold } from '../quiet/Fold';
import { plainError } from '../../shared/plainError';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx. Who
// must sit in the audience, whether a concert counts for the semester, and
// the door check-in are a school's questions about students; a personnel org
// has no screen that reads them (#adult-cleanup), so its form does not ask.
declare const __ORG_PERSONNEL__: boolean;
// Saved venues (#venues): personnel builds only, loaded when shown.
const SavedVenues = __ORG_PERSONNEL__ ? lazy(() => import('../personnel/SavedVenues').then(m => ({ default: m.SavedVenues }))) : null;

interface Props {
  event: CalendarEvent | null;
  ensembles: Ensemble[];
  defaultDate: string;
  onSave: (data: Omit<CalendarEvent, 'id'>) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
  /** Prefills a brand-new event (ignored when `event` is set) — used by
   *  Quick Add to hand off its parsed guess for the director to confirm or
   *  correct before anything saves. */
  initialDraft?: Partial<Omit<CalendarEvent, 'id'>>;
}

export function EventForm({ event, ensembles, defaultDate, onSave, onDelete, onClose, initialDraft }: Props) {
  const { events: liveEvents } = useEvents();
  const { students } = useStudents();
  const { overrides } = useRosterOverrides();
  // Concurrent-edit guard (#40): remember what we loaded; compare before save.
  const loadedUpdatedAt = event?.updatedAt ?? 0;
  const liveVersion = event ? liveEvents.find(e => e.id === event.id) : undefined;
  const editedElsewhere = !!(liveVersion?.updatedAt && liveVersion.updatedAt > loadedUpdatedAt);
  const [overrideTheirs, setOverrideTheirs] = useState(false);
  const blank = (): Omit<CalendarEvent, 'id'> => ({
    type: 'Rehearsal',
    ensembleIds: [],
    date: defaultDate,
    startTime: '',
    endTime: '',
    location: '',
    title: '',
    repertoire: '',
    pieceIds: [],
    pieceMovements: {},
    attendanceEnsembleIds: [],
    studentIds: [],
    attendanceStudentIds: [],
    sharedBlock: false,
    status: 'Scheduled',
    notes: '',
    changeNote: '',
    callTime: '',
    dress: '',
    venueAddress: '',
    pickupTime: '',
    // Empty STRING, not undefined: clearing the box has to write something
    // that overwrites the old value, and `undefined` is dropped from the
    // update instead of clearing the field.
    slot: '',
    seatingChartIds: [],
    programChartId: '',
    ...initialDraft,
  });

  const [form, setForm] = useState<Omit<CalendarEvent, 'id'>>(blank);
  // Part books (#part-books): stable React keys for the editable rows, the
  // same scheme as a piece's part rows. Local to this form and never saved.
  const bookSeq = useRef(0);
  const [bookKeys, setBookKeys] = useState<number[]>(() => (event?.partBooks ?? []).map((_, i) => i + 1000));
  function addBook() {
    setForm(f => ({ ...f, partBooks: [...(f.partBooks ?? []), { instrument: '', url: '' }] }));
    setBookKeys(ks => [...ks, bookSeq.current++]);
  }
  function updateBook(i: number, field: 'instrument' | 'url', value: string) {
    setForm(f => ({ ...f, partBooks: (f.partBooks ?? []).map((b, j) => (j === i ? { ...b, [field]: value } : b)) }));
  }
  function removeBook(i: number) {
    setForm(f => ({ ...f, partBooks: (f.partBooks ?? []).filter((_, j) => j !== i) }));
    setBookKeys(ks => ks.filter((_, j) => j !== i));
  }

  // Seating charts a concert can print as its roster pages (#concert-rosters).
  const { charts: seatingCharts } = useSeatingCharts();
  const concertCharts = useMemo(
    () => seatingCharts.filter(c => form.ensembleIds.includes(c.ensembleId)),
    [seatingCharts, form.ensembleIds],
  );
  // Two different jobs, so two lists (#piece-rosters). A general chart is THE
  // concert's roster — pick it once and every work on the program prints
  // under it. A piece chart is one work's own personnel and prints as an
  // extra page under that work; attaching one never makes it the concert's
  // roster. That split is what "same roster for everything, except these
  // two" looks like on screen.
  const generalCharts = useMemo(() => concertCharts.filter(c => !isPieceChart(c)), [concertCharts]);
  const pieceCharts = useMemo(() => concertCharts.filter(c => isPieceChart(c)), [concertCharts]);
  function toggleChart(id: string) {
    setForm(f => {
      const cur = f.seatingChartIds ?? [];
      const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
      // Un-attaching the designated chart drops the designation with it —
      // a pointer to a chart this concert no longer prints is just a trap.
      return { ...f, seatingChartIds: next, programChartId: next.includes(f.programChartId ?? '') ? f.programChartId : '' };
    });
  }

  // Cross-ensemble conflict radar (#48): students on THIS event who are also
  // expected somewhere else at an overlapping time that day.
  const conflicts = useMemo(() => {
    if (!form.date || (form.ensembleIds.length === 0 && !(form.studentIds?.length))) return [];
    const overlap = (aS?: string, aE?: string, bS?: string, bE?: string) =>
      !aS || !bS ? true : (aS < (bE ?? '23:59')) && (bS < (aE ?? '23:59'));
    const eventsById = Object.fromEntries(liveEvents.map(e => [e.id, e]));
    const myIds = new Set<string>(form.studentIds ?? []);
    for (const ensId of form.ensembleIds) {
      for (const r of resolveRoster(students, overrides, { ensembleId: ensId, date: form.date, eventsById })) {
        myIds.add(r.student.id);
      }
    }
    const clashes: { name: string; where: string }[] = [];
    for (const other of liveEvents) {
      if (other.date !== form.date || other.id === event?.id || other.status === 'Cancelled') continue;
      if (!overlap(form.startTime, form.endTime, other.startTime, other.endTime)) continue;
      for (const ensId of other.ensembleIds) {
        if (form.ensembleIds.includes(ensId)) continue;
        for (const r of resolveRoster(students, overrides, { ensembleId: ensId, eventId: other.id, eventsById })) {
          if (myIds.has(r.student.id) && !clashes.some(c => c.name === r.student.name)) {
            clashes.push({ name: r.student.name, where: other.title || other.type });
          }
        }
      }
      for (const sid of other.studentIds ?? []) {
        if (myIds.has(sid) && !clashes.some(c => c.name === (students.find(s => s.id === sid)?.name ?? sid))) {
          const name = students.find(s => s.id === sid)?.name ?? sid;
          clashes.push({ name, where: other.title || other.type });
        }
      }
    }
    return clashes;
  }, [form.date, form.startTime, form.endTime, form.ensembleIds, form.studentIds, liveEvents, students, overrides, event?.id]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Cancelling from HERE used to be the silent path — no revert snapshot, no
  // banner — while the same cancel on Schedule Changes had both. Now both
  // doors run the same changeOps machinery (#schedule-ux-redesign).
  const announcementApi = useAnnouncements();
  const cancellingNow = !!event && event.status !== 'Cancelled' && form.status === 'Cancelled';
  const [notifyCancel, setNotifyCancel] = useState(true);
  // Escape, Back, ×, a tap outside and Cancel ask first when the form holds
  // changes (#office-guards, the school's form too since Dec 2026).
  const panelRef = useModalA11y<HTMLDivElement>(() => closeOrAsk(), true, { closeOnBack: true });

  // Roster preview ("who should be there") — resolved through overrides so it
  // matches the count on the schedule cards behind this form.
  const expected = useMemo(() => {
    const byId = Object.fromEntries(liveEvents.map(e => [e.id, e]));
    const ids = new Set<string>([...(form.studentIds ?? []), ...(form.attendanceStudentIds ?? [])]);
    for (const ensId of form.ensembleIds) {
      for (const r of resolveRoster(students, overrides, { ensembleId: ensId, eventId: event?.id, date: form.date, eventsById: byId })) {
        ids.add(r.student.id);
      }
    }
    for (const ensId of form.attendanceEnsembleIds ?? []) {
      for (const s of students) {
        if (s.status === 'Active' && s.ensembleIds?.includes(ensId) && !gradeExcusedFromAudience(s.grade, { attendanceExcusedGrades: form.attendanceExcusedGrades })) ids.add(s.id);
      }
    }
    return students.filter(s => ids.has(s.id));
  }, [students, overrides, form.ensembleIds, form.attendanceEnsembleIds, form.attendanceExcusedGrades, form.studentIds, form.attendanceStudentIds, form.date, event?.id, liveEvents]);

  const [performerQuery, setPerformerQuery] = useState('');
  const [guestQuery, setGuestQuery] = useState('');
  // Weekly repeat (#classes) — NEW events only. Editing one meeting of a
  // series edits that meeting; there is no series object to re-expand, which
  // is the deliberately cheap version of recurrence: N plain docs, each with
  // its own id, so every existing reader (feeds, roll, ICS UIDs derived from
  // doc ids) works with zero changes.
  // ponytail: no series link — "change every Tuesday at once" means re-running
  // this form; add a seriesId if bulk edits become the common case.
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [repeatUntil, setRepeatUntil] = useState('');
  const [audienceQuery, setAudienceQuery] = useState('');
  const activeStudents = useMemo(
    () => students.filter(s => s.status === 'Active').sort((a, b) => a.name.localeCompare(b.name)),
    [students],
  );
  const performerMatches = useMemo(() => {
    const q = performerQuery.trim();
    if (q.length < 1) return [];
    return activeStudents
      .filter(s => !(form.studentIds ?? []).includes(s.id) && studentMatchesQuery(s, q))
      .slice(0, 8);
  }, [activeStudents, performerQuery, form.studentIds]);
  const audienceMatches = useMemo(() => {
    const q = audienceQuery.trim();
    if (q.length < 1) return [];
    return activeStudents
      .filter(s => !(form.attendanceStudentIds ?? []).includes(s.id) && studentMatchesQuery(s, q))
      .slice(0, 8);
  }, [activeStudents, audienceQuery, form.attendanceStudentIds]);

  function toggleStudentId(field: 'studentIds' | 'attendanceStudentIds', id: string) {
    setForm(f => {
      const cur = f[field] ?? [];
      return { ...f, [field]: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] };
    });
  }

  useEffect(() => {
    if (event) {
      const { id: _id, ...rest } = event;
      setForm({ ...blank(), ...rest });
    } else {
      setForm(blank());
    }
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, defaultDate]);

  // Pieces↔events link from BOTH sides and every reader treats the union as
  // truth, so the picker must show the union too — mirror of the piece form's
  // union seed. A piece linked only via its own eventIds would otherwise
  // render unchecked here, and saving ANY edit would destroy that link
  // through the reverse sync. Merge is add-only and runs once per event.
  const { pieces } = useRepertoire();
  // Hoisted, so the dialog hook above can ask it (#office-guards).
  const changed = formChanged(form, formBase(event, pieces, defaultDate, initialDraft));
  function closeOrAsk() { askToClose(changed, onClose); }
  // Equipment counts itself (#equipment-auto): a school counts the live
  // roster here; a personnel org shows the count the server last wrote.
  const equipmentTally = useMemo(
    () => __ORG_PERSONNEL__ ? form.equipment?.tally : schoolTally({ id: event?.id ?? '', date: form.date, ensembleIds: form.ensembleIds }, students, overrides),
    [form.equipment?.tally, event?.id, form.date, form.ensembleIds, students, overrides],
  );
  const equipmentPlan = useMemo(() => {
    const byId = new Map(pieces.map(p => [p.id, p]));
    return percussionPlan((form.pieceIds ?? []).map(id => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p));
  }, [pieces, form.pieceIds]);
  const shownEq = shownEquipment(form.equipment, equipmentTally, equipmentPlan);
  /** The works a piece chart is the personnel for — one chart can cover a
   *  whole reduced-orchestra half, so this names all of them. */
  const chartWorks = (c: SeatingChart) =>
    chartPieceIds(c).map(id => pieces.find(p => p.id === id)?.title).filter(Boolean).join(', ');
  const mergedForEventId = useRef<string | null>(null);
  useEffect(() => {
    if (!event || pieces.length === 0 || mergedForEventId.current === event.id) return;
    mergedForEventId.current = event.id;
    const viaPieces = pieces.filter(p => (p.eventIds ?? []).includes(event.id)).map(p => p.id);
    if (viaPieces.length === 0) return;
    // One-shot add-only merge once pieces load; must run AFTER the seed
    // effect above (declaration order), so it lives in an effect like it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(f => ({ ...f, pieceIds: [...new Set([...(f.pieceIds ?? []), ...viaPieces])] }));
  }, [event, pieces]);

  function set<K extends keyof typeof form>(k: K, v: typeof form[K]) {
    setForm(f => ({ ...f, [k]: v }));
  }

  /** #banner-drafter: a Spanish line written for the old English note must
   *  never ride along with a new one, so editing the English empties the
   *  Spanish box. With the drafter off the box does not exist and the field
   *  is left alone here (and stripped from the save below). */
  function setChangeNote(v: string) {
    setForm(f => (bannerDrafterOn() && f.changeNoteEs ? { ...f, changeNote: v, changeNoteEs: '' } : { ...f, changeNote: v }));
  }

  /** Not a plain setter: picking the FIRST group pre-fills a blank location
   *  and start/end time from that group's own defaults, which is most of what
   *  makes adding a rehearsal quick. Kept when this became a multi-select —
   *  the picker hands over the whole list, so the newly-ticked group is the
   *  one in `ids` that was not there before. */
  function setEnsembleIds(ids: string[]) {
    setForm(f => {
      const next = { ...f, ensembleIds: ids };
      const added = ids.find(id => !f.ensembleIds.includes(id));
      if (f.ensembleIds.length === 0 && added) {
        const ens = ensembles.find(e => e.id === added);
        if (ens) {
          if (!f.location && ens.defaultLocation) next.location = ens.defaultLocation;
          if (!f.startTime && ens.defaultStartTime) next.startTime = ens.defaultStartTime;
          if (!f.endTime && ens.defaultEndTime) next.endTime = ens.defaultEndTime;
        }
      }
      return next;
    });
  }

  // "Whole Music Division" shortcut (#division-shortcut): the ensemble list
  // mixes actual music ensembles with school divisions (Dance/Theater/Visual
  // Arts, kept selectable for genuine all-school events) — this one-tap
  // toggle adds/removes just the music ensembles instead of checking each one
  // by hand. Additive: it never touches a division checkbox the director
  // already picked.
  // performingEnsembles, not musicEnsembles: classes (theory, master classes)
  // are music groups too, but "the whole music division is called" never means
  // "and also every theory section" — that would put a master class on a concert.
  const musicIds = useMemo(() => performingEnsembles(ensembles).map(e => e.id), [ensembles]);
  const allMusicSelected = musicIds.length > 0 && musicIds.every(id => form.ensembleIds.includes(id));
  function toggleWholeMusicDivision() {
    setForm(f => ({
      ...f,
      ensembleIds: allMusicSelected
        ? f.ensembleIds.filter(id => !musicIds.includes(id))
        : [...new Set([...f.ensembleIds, ...musicIds])],
    }));
  }
  const sharedNames = useMemo(
    () => form.ensembleIds.map(id => ensembles.find(e => e.id === id)?.name ?? '').filter(Boolean),
    [form.ensembleIds, ensembles],
  );
  const attendanceMusicIds = useMemo(
    () => musicIds.filter(id => !form.ensembleIds.includes(id)),
    [musicIds, form.ensembleIds],
  );
  const allAttendanceMusicSelected = attendanceMusicIds.length > 0
    && attendanceMusicIds.every(id => (form.attendanceEnsembleIds ?? []).includes(id));
  function toggleWholeMusicDivisionAttendance() {
    setForm(f => {
      const cur = f.attendanceEnsembleIds ?? [];
      return {
        ...f,
        attendanceEnsembleIds: allAttendanceMusicSelected
          ? cur.filter(id => !attendanceMusicIds.includes(id))
          : [...new Set([...cur, ...attendanceMusicIds])],
      };
    });
  }

  // Rehearsals are taken per-ensemble (you take roll for a group) and need a
  // performing ensemble OR named performers. Academic Classes (theory, etc.)
  // are intentionally school-wide with empty ensembleIds — students are
  // matched by title, not roster (see classSchedule.ts) — so they don't need
  // one. Concerts/events/sectionals can also stand alone.
  // What kind of meeting this is (#classes). The selected group's `kind`
  // decides what the form asks for: repertoire (ensembles), a unit/chapter
  // (academic classes), or performers plus the pieces they bring (master
  // classes). With nothing selected yet, an event typed 'Class' still counts
  // as an academic class so a brand-new theory meeting never offers pieces.
  const selectedGroups = useMemo(
    () => ensembles.filter(e => form.ensembleIds.includes(e.id)),
    [ensembles, form.ensembleIds],
  );
  // Divisions stay in the ensemble column: they are not classes, and genuine
  // all-school events still need them selectable (see musicEnsembles).
  const ensembleChoices = useMemo(() => ensembles.filter(e => !isClassGroup(e)), [ensembles]);
  const classChoices = useMemo(() => classGroups(ensembles), [ensembles]);
  /** Exactly what the two stacked pill rows offered between them, so the
   *  switch to one sectioned list can neither add a group nor lose one. */
  const groupChoices = useMemo(() => [...ensembleChoices, ...classChoices], [ensembleChoices, classChoices]);
  const masterClassEvent = selectedGroups.some(isMasterClass);
  const classEvent = !masterClassEvent
    && (selectedGroups.length > 0 ? selectedGroups.every(isClassGroup) : form.type === 'Class');

  /** Every date this repeat would create, the event's own date included.
   *  Empty when repeat isn't configured — then save writes the single event. */
  const repeatDates = useMemo(() => {
    if (event || repeatDays.length === 0 || !form.date || !repeatUntil) return [];
    if (repeatUntil < form.date) return [];
    const out: string[] = [];
    const cursor = parseDate(form.date);
    const end = parseDate(repeatUntil);
    while (cursor <= end) {
      if (repeatDays.includes(cursor.getDay())) out.push(toDateStr(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return out;
  }, [event, repeatDays, repeatUntil, form.date]);

  // What each closed fold says is set inside it (#quiet-pages).
  const names = (list: string[]) => list.slice(0, 3).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
  const studentName = (id: string) => { const s = students.find(x => x.id === id); return s ? displayName(s.name) : 'someone'; };
  const groupName = (id: string) => ensembles.find(e => e.id === id)?.name ?? 'a group';
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const says = {
    repeats: repeatDays.length === 0 ? 'No'
      : [...repeatDays].sort().map(d => WEEKDAY_LABELS[d]).join(', ') + (repeatUntil
        ? ` until ${parseDate(repeatUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${repeatDates.length} meeting${repeatDates.length === 1 ? '' : 's'}`
        : ', no end date yet'),
    performers: names([...(form.studentIds ?? []).map(studentName), ...(form.guestPerformers ?? [])]),
    audience: [
      form.concertAttendance === 'required' ? 'Required' : form.concertAttendance === 'optional' ? 'Optional' : 'Not tracked',
      form.checkin?.enabled && `check-in on${form.checkin.opensMinutesBefore == null ? '' : `, opens ${form.checkin.opensMinutesBefore} minutes before`}`,
      (form.attendanceEnsembleIds ?? []).length > 0 && `must attend: ${names(form.attendanceEnsembleIds!.map(groupName))}${seniorsExcused(form) ? ' (seniors excused)' : ''}`,
      (form.attendanceStudentIds ?? []).length > 0 && `${form.attendanceStudentIds!.length} by name`,
    ].filter(Boolean).join(', '),
    day: [
      form.callTime && `Call ${formatTime(form.callTime)}`,
      form.pickupTime && `pickup ${formatTime(form.pickupTime)}`,
      form.dress,
      Object.entries(form.equipment ?? {}).some(([k, v]) => k !== 'tally' && v != null && v !== false) && 'equipment',
      form.slot && 'our slot',
      ((form.partBooks ?? []).length > 0 || form.partBooksSharedUrl) && 'part books',
    ].filter(Boolean).join(', '),
    program: [
      (form.pieceIds ?? []).length > 0 && plural(form.pieceIds!.length, 'piece'),
      form.repertoire,
      (form.seatingChartIds ?? []).length > 0 && plural(form.seatingChartIds!.length, 'seating chart'),
    ].filter(Boolean).join(', '),
    status: [form.status === 'Scheduled' ? '' : form.status, form.changeNote === form.status ? '' : form.changeNote].filter(Boolean).join(', ')
      || (event?.changeFrom ? 'Changed' : 'Scheduled'),
    notes: richTextToPlain(form.notes ?? '').replace(/\s+/g, ' ').slice(0, 80),
  };
  /** The box under Status that posts or takes down the cancellation's post. */
  const asksAboutPost = cancellingNow || (!!event && form.status !== 'Cancelled' && !!cancelPostId(event, announcementApi.announcements, liveEvents));

  const needsEnsemble = form.type === 'Rehearsal';
  const canSave = form.ensembleIds.length > 0 || (form.studentIds?.length ?? 0) > 0 || !needsEnsemble;

  async function handleSave() {
    if (editedElsewhere && !overrideTheirs) return; // banner asks first
    if (!canSave) {
      setSaveError('Pick an ensemble or named performers before saving a rehearsal.');
      return;
    }
    if (!form.date) {
      setSaveError('Pick a date before saving.');
      return;
    }
    if (form.startTime && form.endTime && form.endTime <= form.startTime) {
      setSaveError('The end time is before the start time: double-check the times.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      // Closes once the write is queued, not once the server acks it: a
      // rehearsal saved in a basement used to sit on "Saving…" for 15s and
      // then claim it timed out, even though the write synced fine later
      // (audit rec #4).
      // Normalize before writing: isSharedBlock() fails closed on read, but a
      // `true` left behind after the second ensemble was unchecked is still
      // misleading data for anything reading the raw doc.
      const data: Omit<CalendarEvent, 'id'> = { ...form, sharedBlock: isSharedBlock(form) };
      // Part books (#part-books): a half-filled row is not a book. Touched
      // only when the event has them or the director added some, so saving
      // any other event writes no part-book fields at all; clearing every row
      // writes an empty list, which overwrites (undefined would be dropped).
      if (form.partBooks !== undefined) {
        data.partBooks = form.partBooks
          .map(b => ({ instrument: b.instrument.trim(), url: b.url.trim() }))
          .filter(b => b.instrument && b.url);
      }
      if (form.partBooksSharedUrl !== undefined) data.partBooksSharedUrl = form.partBooksSharedUrl.trim();
      // Equipment (#equipment): same discipline as part books — untouched
      // when the loaded event had none and the director added none; saving
      // normalizes to clean totals and trimmed, non-empty percussion lines,
      // and clearing everything writes an empty object, which renders
      // nothing (undefined would be dropped and keep the old values).
      if (form.equipment !== undefined) {
        const eq = form.equipment;
        const cleaned: EventEquipment = {};
        if (eq.chairs != null && Number.isFinite(eq.chairs)) cleaned.chairs = eq.chairs;
        if (eq.stands != null && Number.isFinite(eq.stands)) cleaned.stands = eq.stands;
        if (eq.podium) cleaned.podium = true;
        const percussion = (eq.percussion ?? []).map(s => s.trim()).filter(Boolean);
        if (percussion.length) cleaned.percussion = percussion;
        // The server's count, carried as loaded (#equipment-auto); never typed.
        if (eq.tally) cleaned.tally = eq.tally;
        data.equipment = cleaned;
      }
      // #banner-drafter. Off: no write ever carries a Spanish note (the form
      // copied the loaded event, so drop whatever it copied; useEvents still
      // clears a stale one if the English changed). On: the box's text is the
      // confirmed Spanish, and an empty box clears it.
      if (!bannerDrafterOn()) delete data.changeNoteEs;
      else {
        const es = (form.changeNoteEs ?? '').trim();
        if (es) data.changeNoteEs = es;
        else if (event) data.changeNoteEs = '';
        else delete data.changeNoteEs;
      }
      if (event && repeatDates.length === 0) {
        // The receipt (#change-receipts): an edit that moves this event's
        // date, time, room or status snapshots the ORIGINAL once, exactly as
        // Change a Day does, so its "Back to normal" can put it back. A
        // content-only edit (title, pieces, notes) leaves none.
        Object.assign(data, changeReceipt(event, data));
      }
      if (cancellingNow && event) {
        // Same guarantees as a cancel on Schedule Changes: snapshot for
        // revert (the receipt above), a change note (drives the public
        // red-banner day), and optionally the urgent announcement.
        if (!data.changeNote?.trim()) data.changeNote = 'Cancelled';
      }
      // Put back on (#uncancel, both orgs since Dec 2026): an event drops the
      // note its cancel left (the note it was saved with); a note typed here
      // stays. Clearing writes '' (useEvents' reconcileChangeNoteEs takes the
      // Spanish note with it). Its receipt loses the cancel, keeping any move
      // (uncancelledReceipt), so Back to normal never cancels it again; the
      // urgent post the cancel made comes down when the box under Status is
      // left ticked, once the save has gone through (below).
      let takeDown: string | undefined;
      const asked = shouldProposeWrites();
      if (event && event.status === 'Cancelled' && form.status !== 'Cancelled') {
        // A Student Assistant's save is a request (#approvals), carried as
        // JSON, which cannot hold a deleteField(): there the receipt goes as
        // null, read as none everywhere.
        if ((form.changeNote ?? '') === (event.changeNote ?? '')) data.changeNote = '';
        const kept = uncancelledReceipt(data.changeFrom ?? event.changeFrom, { ...event, ...data });
        if (kept === 'clear') data.changeFrom = (asked ? null : deleteField()) as unknown as CalendarEvent['changeFrom'];
        else if (kept) data.changeFrom = kept;
        if (notifyCancel) takeDown = cancelPostId(event, announcementApi.announcements, liveEvents);
      }
      if (repeatDates.length > 0) {
        // Sequential: onSave also syncs piece↔event links, and firing 40 of
        // those at once is how the offline queue ends up interleaving them.
        for (const date of repeatDates) await whenQueued(onSave({ ...data, date }));
      } else {
        await whenQueued(onSave(data));
      }
      if (takeDown && event) {
        // Only after the save: a refused save leaves the call cancelled, so
        // its post stays up. The delete withdraws the post's unsent alerts
        // (useAnnouncements). An assistant's delete is a request of its own
        // and the link stays: cancelPostId reads a link to a post that is
        // gone as none, and a declined delete leaves the post still linked.
        try {
          await whenQueued(announcementApi.deleteAnnouncement(takeDown));
          if (!asked) unlinkCancelPost(event.id);
        } catch { /* the post stays up, and so does the call's link to it */ }
      }
      if (cancellingNow && event && notifyCancel) {
        const name = form.title
          || form.ensembleIds.map(id => ensembles.find(x => x.id === id)?.name).filter(Boolean).join(' + ')
          || form.type;
        const when = parseDate(form.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        // Fire-and-forget: the banner is best-effort and must not hold the
        // form open (basement-latency rule, audit rec #4). bannersForEvents
        // matches by the announcement's own eventId stamp, so later changes
        // and reverts find this banner without a changeAnnouncementId link.
        // The event records the post (#uncancel), so putting it back on takes
        // down this post and no other.
        void announceChange(announcementApi, form.date, `🚫 ${name}: CANCELLED ${when}`, [event], [name])
          .then(annId => linkCancelPost(event.id, annId))
          .catch(() => { /* best-effort */ });
      }
      recordActivity(event ? 'schedule.edit' : 'schedule.create', form.title || form.type);
      onClose();
    } catch (err) {
      setSaving(false);
      setSaveError(plainError(err, 'Not saved. Check your connection, then try again.'));
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    setSaving(true);
    try {
      await onDelete();
      onClose();
    } catch {
      setSaving(false);
    }
  }

  return (
    // Full screen at every width (Grant, 2026-12-11: "should open into a full
    // page, not a slide-over"): a concert's form runs past twenty fields and a
    // program list, too much for a sheet or a 540px side pane.
    <div className="dir-drawer-overlay dir-drawer-full" data-typed={changed ? '1' : undefined} {...backdropClose(closeOrAsk)}>
      <div className="dir-drawer" data-event-type={form.type} role="dialog" aria-modal="true" aria-label={event ? 'Edit event' : 'New event'} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{event ? 'Edit Event' : 'New Event'}</span>
          {event && <ShareButton className="dir-link-btn" url={publicLink(`/event/${event.id}`)} title={event.title} />}
          <button className="dir-drawer-close" onClick={closeOrAsk}>×</button>
        </div>
        <div className="dir-drawer-body">
          {event && <EditedByLine updatedAt={event.updatedAt} updatedBy={event.updatedBy} />}
          {/* Concurrent-edit guard (#40) */}
          {editedElsewhere && !overrideTheirs && (
            <div className="dir-conflict-banner">
              ⚠ <strong>{liveVersion?.updatedBy || (__ORG_PERSONNEL__ ? 'Someone in the office' : 'Another director')}</strong> edited this event
              {liveVersion?.updatedAt ? ` ${Math.max(1, Math.round((Date.now() - liveVersion.updatedAt) / 60000))} min ago` : ''}
              {liveVersion?.changeLog ? `: "${liveVersion.changeLog}"` : ''}.
              Saving now would overwrite their change.
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="dir-btn dir-btn-ghost dir-sc-small" onClick={onClose}>Close &amp; reload</button>
                <button type="button" className="dir-btn dir-btn-danger dir-sc-small" onClick={() => setOverrideTheirs(true)}>Overwrite anyway</button>
              </div>
            </div>
          )}

          {/* Cross-ensemble conflict radar (#48) */}
          {conflicts.length > 0 && (
            <div className="dir-radar-box">
              🛰 <strong>{conflicts.length} student{conflicts.length !== 1 ? 's' : ''} double-booked</strong> at this time:
              {' '}{conflicts.slice(0, 6).map(c => `${c.name} (${c.where})`).join(', ')}{conflicts.length > 6 ? ` +${conflicts.length - 6} more` : ''}
            </div>
          )}

          <div className="dir-field">
            <label className="dir-label">Type</label>
            <div className="dir-segment">
              {(__ORG_PERSONNEL__ ? EVENT_TYPES.filter(t => t !== 'Class') : EVENT_TYPES).map(t => (
                <button
                  key={t}
                  className={`dir-segment-btn ${form.type === t ? 'active' : ''}`}
                  onClick={() => set('type', t as EventType)}
                  type="button"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Weekly repeat — creating only. A class that meets Mon/Thu until
              December is the case this exists for; it works for any type. */}
          {!event && (
            <SchoolFold title="Repeats" says={says.repeats} open={repeatDays.length > 0 && repeatDates.length === 0}>
            <div className="dir-field">
              <label className="dir-label">Repeats weekly</label>
              <div className="dir-checkbox-group">
                {WEEKDAY_LABELS.map((label, d) => (
                  <label key={d} className={`dir-checkbox-tag ${repeatDays.includes(d) ? 'checked' : ''}`}>
                    <input
                      type="checkbox" className="tick"
                      checked={repeatDays.includes(d)}
                      onChange={() => setRepeatDays(ds => ds.includes(d) ? ds.filter(x => x !== d) : [...ds, d])}
                    />
                    {label}
                  </label>
                ))}
              </div>
              {repeatDays.length > 0 && (
                <>
                  <div className="dir-field" style={{ marginTop: 8 }}>
                    <label className="dir-label">Repeat until</label>
                    <input
                      className="dir-input"
                      type="date"
                      value={repeatUntil}
                      min={form.date}
                      onChange={e => setRepeatUntil(e.target.value)}
                    />
                  </div>
                  <div className="dir-field-hint">
                    {repeatUntil
                      ? repeatDates.length > 0
                        ? `Creates ${repeatDates.length} meeting${repeatDates.length === 1 ? '' : 's'}, ${parseDate(repeatDates[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${parseDate(repeatDates[repeatDates.length - 1]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. Each one can be edited or cancelled on its own.`
                        : 'No dates in that range fall on the days picked.'
                      : 'Pick an end date to see how many meetings this creates.'}
                  </div>
                </>
              )}
            </div>
            </SchoolFold>
          )}

          <div className="dir-field">
            <label className="dir-label">
              Ensemble{form.type === 'Concert' ? 's' : ''} {needsEnsemble && '*'}
            </label>
            {/* Ensembles and classes stay apart (#classes) — a master class
                sitting between Camerata and Symphony reads as another
                orchestra — but they are now sections of ONE list rather than
                two stacks of pills. Both stay selectable together: a class CAN
                be combined with another class (violas joining the violin
                master class when a teacher is out), which is what sharedBlock
                below is for. `groupChoices` is the same union the two stacks
                offered, divisions included: the calendar covers Dance, Theater
                and Visual Arts too. */}
            <GroupPicker
              ensembles={groupChoices}
              value={form.ensembleIds}
              onChange={setEnsembleIds}
              label={__ORG_PERSONNEL__ ? "Ensembles this is for" : "Ensembles and classes this is for"}
              emptyLabel={__ORG_PERSONNEL__ ? 'None chosen. Tap to pick.' : 'None: a school-wide item'}
              tools={musicIds.length > 0 ? (
                <button
                  type="button"
                  className={`dir-tool-btn dir-division-btn${allMusicSelected ? ' active' : ''}`}
                  onClick={toggleWholeMusicDivision}
                >
                  {allMusicSelected ? (__ORG_PERSONNEL__ ? '✓ All ensembles' : '✓ Whole Music Division') : (__ORG_PERSONNEL__ ? 'All ensembles' : 'Whole Music Division')}
                </button>
              ) : undefined}
            />
            {form.ensembleIds.length >= 2 && (
              <label className="dir-checkbox-row" style={{ marginTop: 8 }}>
                <input
                  type="checkbox" className="tick"
                  checked={!!form.sharedBlock}
                  onChange={ev => setForm(f => ({ ...f, sharedBlock: ev.target.checked }))}
                />
                <span>
                  <strong>They meet together</strong>: one room, one downbeat
                  <div className="dir-field-hint" style={{ marginTop: 2 }}>
                    {form.sharedBlock
                      ? `${sharedBlockLabel(sharedNames, { total: ensembles.length })} in ${form.location || 'one room'}. Roll is still taken per ensemble.`
                      : 'Leave off if the groups rehearse separately and this event just concerns both.'}
                  </div>
                </span>
              </label>
            )}
            <SchoolFold title="Individual performers" says={says.performers} open={masterClassEvent}>
            {/* A personnel org's players are not students: no student picker.
                It says instead when no player is called to this (#reach). A
                ternary on an existing child, so the school build is unchanged. */}
            {__ORG_PERSONNEL__ ? (
              <PlayersCalledNote service={{ id: event?.id ?? '', date: form.date, ensembleIds: form.ensembleIds, type: form.type, status: form.status }} events={liveEvents} saved={event} onClose={onClose} />
            ) : (
            <div className="dir-field-hint" style={{ marginTop: 8 }}>
              {masterClassEvent
                ? 'Who is playing in this class'
                : 'Or add individual students (performers)'}
            </div>
            )}
            {!__ORG_PERSONNEL__ && (form.studentIds ?? []).length > 0 && (
              <div className="dir-checkbox-group" style={{ marginBottom: 8 }}>
                {(form.studentIds ?? []).map(id => {
                  const s = students.find(x => x.id === id);
                  return (
                    <label key={id} className="dir-checkbox-tag checked" onClick={() => toggleStudentId('studentIds', id)}>
                      {s?.name ?? id} ✕
                    </label>
                  );
                })}
              </div>
            )}
            {!__ORG_PERSONNEL__ && (
            <LineBox
              className="dir-input"
              value={performerQuery}
              onChange={e => setPerformerQuery(e.target.value)}
              placeholder="Search a student to add as performer…"
            />
            )}
            {!__ORG_PERSONNEL__ && performerMatches.length > 0 && (
              <div className="dir-add-sub-list" style={{ marginTop: 6 }}>
                {performerMatches.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    className="dir-ens-row dir-sc-pick"
                    onClick={() => { toggleStudentId('studentIds', s.id); setPerformerQuery(''); }}
                  >
                    <div className="dir-ens-info">
                      <div className="dir-ens-name">{s.name}</div>
                      <div className="dir-ens-sub">{s.instrument}</div>
                    </div>
                    <Plus size={16} />
                  </button>
                ))}
              </div>
            )}

            {/* Visiting players who are on no Hub roster (#classes) — the
                college students who come and play in a master class. Names
                only: they are not students here, so they never get a record,
                a feed, or an attendance mark. */}
            {masterClassEvent && (
              <>
                <div className="dir-field-hint" style={{ marginTop: 10 }}>
                  Guest performers, visitors who aren't on a Hub roster
                </div>
                {(form.guestPerformers ?? []).length > 0 && (
                  <div className="dir-checkbox-group" style={{ marginBottom: 8 }}>
                    {(form.guestPerformers ?? []).map((g, i) => (
                      <label
                        key={`${g}-${i}`}
                        className="dir-checkbox-tag checked"
                        onClick={() => set('guestPerformers', (form.guestPerformers ?? []).filter((_, j) => j !== i))}
                      >
                        {g} ✕
                      </label>
                    ))}
                  </div>
                )}
                <LineBox
                  className="dir-input"
                  value={guestQuery}
                  onChange={e => setGuestQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const name = guestQuery.trim();
                    if (!name) return;
                    set('guestPerformers', [...(form.guestPerformers ?? []), name]);
                    setGuestQuery('');
                  }}
                  placeholder="Type a name and press Enter, e.g. a visiting college player"
                />
              </>
            )}
            </SchoolFold>
          </div>

          {!__ORG_PERSONNEL__ && (form.type === 'Concert' || form.type === 'Event') && (
            <Fold title="Audience and credit" says={says.audience} open={!!form.checkin?.enabled}>
            <div className="dir-field">
              <label className="dir-label">Also required to attend (not performing)</label>
              <div className="dir-field-hint">
                Members of these ensembles, or specific students, must be in the audience.
                It shows on their schedules as “attendance required.”
              </div>
              {/* A group already performing is not also "in the audience", so
                  it drops out of this list the moment it is picked above. */}
              <GroupPicker
                ensembles={ensembles.filter(e => !form.ensembleIds.includes(e.id))}
                value={form.attendanceEnsembleIds ?? []}
                onChange={ids => setForm(f => ({ ...f, attendanceEnsembleIds: ids }))}
                label="Groups required to attend"
                emptyLabel="Nobody else required"
                tools={attendanceMusicIds.length > 0 ? (
                  <button
                    type="button"
                    className={`dir-tool-btn dir-division-btn${allAttendanceMusicSelected ? ' active' : ''}`}
                    onClick={toggleWholeMusicDivisionAttendance}
                  >
                    {allAttendanceMusicSelected ? '✓ Whole Music Division' : 'Whole Music Division'}
                  </button>
                ) : undefined}
              />
              {(form.attendanceEnsembleIds ?? []).length > 0 && (
                <label className="dir-checkbox-row" style={{ marginTop: 8 }}>
                  <input
                    type="checkbox" className="tick"
                    checked={seniorsExcused(form)}
                    onChange={ev => setForm(f => ({
                      ...f,
                      attendanceExcusedGrades: ev.target.checked
                        ? [...(f.attendanceExcusedGrades ?? []).filter(g => g !== SENIOR_GRADE), SENIOR_GRADE]
                        : (f.attendanceExcusedGrades ?? []).filter(g => g !== SENIOR_GRADE),
                    }))}
                  />
                  <span>
                    <strong>Seniors are excused</strong>
                    <div className="dir-field-hint" style={{ marginTop: 2 }}>
                      12th graders in these groups come off the requirement: their schedules, calendars and the Gradebook's required-concert count. A senior who performs, or one you add by name below, is still expected.
                    </div>
                  </span>
                </label>
              )}
              <div className="dir-field-hint" style={{ marginTop: 8 }}>Or add individual students (attend only)</div>
              {(form.attendanceStudentIds ?? []).length > 0 && (
                <div className="dir-checkbox-group" style={{ marginBottom: 8 }}>
                  {(form.attendanceStudentIds ?? []).map(id => {
                    const s = students.find(x => x.id === id);
                    return (
                      <label key={id} className="dir-checkbox-tag checked" onClick={() => toggleStudentId('attendanceStudentIds', id)}>
                        {s?.name ?? id} ✕
                      </label>
                    );
                  })}
                </div>
              )}
              <LineBox
                className="dir-input"
                value={audienceQuery}
                onChange={e => setAudienceQuery(e.target.value)}
                placeholder={__ORG_PERSONNEL__ ? "Search a player required to attend…" : "Search a student required to attend…"}
              />
              {audienceMatches.length > 0 && (
                <div className="dir-add-sub-list" style={{ marginTop: 6 }}>
                  {audienceMatches.map(s => (
                    <button
                      key={s.id}
                      type="button"
                      className="dir-ens-row dir-sc-pick"
                      onClick={() => { toggleStudentId('attendanceStudentIds', s.id); setAudienceQuery(''); }}
                    >
                      <div className="dir-ens-info">
                        <div className="dir-ens-name">{s.name}</div>
                        <div className="dir-ens-sub">{s.instrument}</div>
                      </div>
                      <Plus size={16} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Concert attendance (#concert-checkin). Two independent switches:
                whether the concert COUNTS (and toward which pot), and whether
                the door station is collecting check-ins. A concert can be
                required for planning without anyone being photographed. */}
            <div className="dir-field">
              <label className="dir-label">Concert attendance</label>
              <div className="dir-field-hint">
                Does this one count toward a student’s concerts for the semester?
                Students see the badge on the concert card and can filter the
                calendar by it.
              </div>
              <div className="dir-checkbox-group">
                {([
                  ['', 'Not tracked'],
                  ['required', 'Required'],
                  ['optional', 'Optional'],
                ] as const).map(([value, label]) => (
                  <label
                    key={label}
                    className={`dir-checkbox-tag ${(form.concertAttendance ?? '') === value ? 'checked' : ''}`}
                  >
                    <input
                      type="radio"
                      name="concertAttendance"
                      checked={(form.concertAttendance ?? '') === value}
                      onChange={() => set('concertAttendance', value === '' ? null : value)}
                    />
                    {label}
                  </label>
                ))}
              </div>

              <label className="dir-checkbox-row" style={{ marginTop: 12 }}>
                <input
                  type="checkbox" className="tick"
                  checked={Boolean(form.checkin?.enabled)}
                  onChange={ev => setForm(f => ({
                    ...f,
                    checkin: ev.target.checked
                      ? enableCheckinPatch(f).checkin
                      : { ...(f.checkin ?? {}), enabled: false },
                  }))}
                />
                <span>
                  <strong>Check-in station</strong>
                  <div className="dir-field-hint" style={{ marginTop: 2 }}>
                    Students check in when they arrive and check out at the end,
                    each with a photo. Opens 10 minutes before the downbeat and
                    closes an hour after the end, unless you change it below.
                  </div>
                </span>
              </label>

              {form.checkin?.enabled && (
                <>
                  <label className="dir-checkbox-row" style={{ marginTop: 8 }}>
                    <input
                      type="checkbox" className="tick"
                      checked={Boolean(form.checkin?.photoOptional)}
                      onChange={ev => setForm(f => ({
                        ...f,
                        checkin: { ...(f.checkin ?? {}), enabled: true, photoOptional: ev.target.checked },
                      }))}
                    />
                    <span>
                      Accept a check-in without a photo
                      <div className="dir-field-hint" style={{ marginTop: 2 }}>
                        The venue fallback. Turn this on from your phone if the
                        cameras or the wifi misbehave: you keep the attendance
                        record and lose only the picture, instead of a student
                        stuck at the door.
                      </div>
                    </span>
                  </label>
                  <label className="dir-checkbox-row" style={{ marginTop: 8 }}>
                    <input
                      type="checkbox" className="tick"
                      checked={Boolean(form.checkin?.entryOnly)}
                      onChange={ev => setForm(f => ({
                        ...f,
                        checkin: { ...(f.checkin ?? {}), enabled: true, entryOnly: ev.target.checked },
                      }))}
                    />
                    <span>
                      Count this concert on the arrival scan alone
                      <div className="dir-field-hint" style={{ marginTop: 2 }}>
                        For the night the check-out did not work: a queue at
                        the door, a dead phone, everyone sent home. The students
                        did nothing wrong and the arrival record is all the
                        school has. Leave it off everywhere else, or the
                        check-out stops meaning anything.
                      </div>
                    </span>
                  </label>
                  <div className="dir-field-hint" style={{ marginTop: 8 }}>
                    Check-in opens this many minutes before the start time
                    (blank = 10):
                  </div>
                  <input
                    className="dir-input"
                    type="number"
                    min={0}
                    max={480}
                    style={{ maxWidth: 120 }}
                    value={form.checkin?.opensMinutesBefore ?? ''}
                    onChange={ev => setForm(f => ({
                      ...f,
                      checkin: {
                        ...(f.checkin ?? {}), enabled: true,
                        opensMinutesBefore: ev.target.value === '' ? null : Number(ev.target.value),
                      },
                    }))}
                  />
                  <div className="dir-field-hint" style={{ marginTop: 8 }}>
                    Stop accepting CHECK-INS this many minutes after the start
                    time (blank = no cut-off). Checking out stays open to the
                    end either way, so a late arrival can still finish the pair:
                  </div>
                  <input
                    className="dir-input"
                    type="number"
                    min={0}
                    max={600}
                    style={{ maxWidth: 120 }}
                    value={form.checkin?.inClosesMinutesAfterStart ?? ''}
                    onChange={ev => setForm(f => ({
                      ...f,
                      checkin: {
                        ...(f.checkin ?? {}), enabled: true,
                        inClosesMinutesAfterStart: ev.target.value === '' ? null : Number(ev.target.value),
                      },
                    }))}
                  />
                  <div className="dir-field-hint" style={{ marginTop: 8 }}>
                    Check-out opens this many minutes after the start time
                    (blank or 0 = any time):
                  </div>
                  <input
                    className="dir-input"
                    type="number"
                    min={0}
                    max={600}
                    style={{ maxWidth: 120 }}
                    value={form.checkin?.minStayMinutes ?? ''}
                    onChange={ev => setForm(f => ({
                      ...f,
                      checkin: {
                        ...(f.checkin ?? {}), enabled: true,
                        minStayMinutes: ev.target.value === '' ? null : Number(ev.target.value),
                      },
                    }))}
                  />
                </>
              )}
            </div>
            </Fold>
          )}

          {/* Personnel orgs name every call: a dress, a sectional, a run-out. */}
          {(__ORG_PERSONNEL__ || form.type === 'Concert' || form.type === 'Event' || form.type === 'Class') && (
            <div className="dir-field">
              <label className="dir-label">Title</label>
              <LineBox
                className="dir-input dir-hall-title"
                value={form.title ?? ''}
                onChange={e => set('title', e.target.value)}
                placeholder={form.type === 'Concert' ? 'e.g. Winter Concert' : form.type === 'Class' ? 'e.g. Music Theory I' : __ORG_PERSONNEL__ && form.type !== 'Event' ? 'e.g. Dress rehearsal, or Strings sectional' : 'Event name'}
              />
            </div>
          )}

          <div className="dir-field">
            <label className="dir-label">Date *</label>
            <input className="dir-input" type="date" value={form.date} onChange={e => set('date', e.target.value)} />
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Start</label>
              <input className="dir-input" type="time" value={form.startTime ?? ''} onChange={e => set('startTime', e.target.value)} />
            </div>
            <div className="dir-field">
              <label className="dir-label">End</label>
              <input className="dir-input" type="time" value={form.endTime ?? ''} onChange={e => set('endTime', e.target.value)} />
            </div>
          </div>
          {/* The school's period times; a personnel org has no periods. */}
          {!__ORG_PERSONNEL__ && (
          <div className="dir-field-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {TIME_BLOCKS.map(b => (
              <button key={b.label} type="button" className="dir-tool-btn" onClick={() => { set('startTime', b.start); set('endTime', b.end); }}>
                {b.label}
              </button>
            ))}
          </div>
          )}

          <div className="dir-field">
            {/* Saved venues (#venues) ride on the label, so the school's field is unchanged. */}
            {__ORG_PERSONNEL__ && SavedVenues ? (
              <>
                <label className="dir-label">Location</label>
                <Suspense fallback={null}>
                  <SavedVenues name={form.location ?? ''} address={form.venueAddress ?? ''} onPick={(name, address) => { set('location', name); set('venueAddress', address); }} />
                </Suspense>
              </>
            ) : <label className="dir-label">Location</label>}
            <LineBox className="dir-input" value={form.location ?? ''} onChange={e => set('location', e.target.value)} placeholder={__ORG_PERSONNEL__ ? 'e.g. Rehearsal hall, or Main stage' : 'e.g. Band Room / Auditorium'} />
          </div>
          <div className="dir-field">
            <label className="dir-label">Venue address</label>
            <VenueAddressInput
              value={form.venueAddress ?? ''}
              onChange={v => set('venueAddress', v)}
              placeholder={__ORG_PERSONNEL__ ? 'Full street address' : 'Full street address only (shows Get directions on the public page)'}
            />
            <div className="dir-field-hint" style={{ marginTop: 4 }}>
              {__ORG_PERSONNEL__ ? 'Leave blank for rooms in your usual hall. Room numbers are not sent to Maps.' : 'Leave blank for campus rooms. Room numbers are not sent to Maps.'}
            </div>
          </div>

          {/* A rehearsal's call time and dress (#rehearsal-call), personnel
              orgs only: a ternary on the concert's existing block, so the
              school's build folds back to that block alone. */}
          {__ORG_PERSONNEL__ && form.type === 'Rehearsal' ? (
            <>
              <div className="dir-section-title" style={{ margin: '6px 0 2px' }}>Call and dress</div>
              <div className="dir-field-hint" style={{ marginBottom: 10 }}>
                Shown on the call on each player's page. Leave blank when there is nothing to say.
              </div>
              <div className="dir-field-row">
                <div className="dir-field">
                  <label className="dir-label">Call time</label>
                  <input className="dir-input" type="time" value={form.callTime ?? ''} onChange={e => set('callTime', e.target.value)} />
                </div>
              </div>
              <div className="dir-field">
                <label className="dir-label">Dress</label>
                <LineBox className="dir-input" value={form.dress ?? ''} onChange={e => set('dress', e.target.value)} placeholder="e.g. Street clothes, or Concert black for the dress" />
              </div>
            </>
          ) : form.type === 'Concert' && (
            <SchoolFold title="Concert day" says={says.day} startOpen>
              <div className="dir-section-title" style={{ margin: '6px 0 2px' }}>Concert day sheet</div>
              <div className="dir-field-hint" style={{ marginBottom: 10 }}>
                {__ORG_PERSONNEL__
                  ? 'Shown to players with the concert: call time, dress, venue.'
                  : 'Shown to families on the public event page: call time, dress, venue, pickup.'}
              </div>
              <div className="dir-field-row">
                <div className="dir-field">
                  <label className="dir-label">Call time</label>
                  <input
                    className="dir-input"
                    type="time"
                    value={form.callTime ?? ''}
                    onChange={e => set('callTime', e.target.value)}
                  />
                </div>
                {!__ORG_PERSONNEL__ && (
                <div className="dir-field">
                  <label className="dir-label">Pickup time</label>
                  <input
                    className="dir-input"
                    type="time"
                    value={form.pickupTime ?? ''}
                    onChange={e => set('pickupTime', e.target.value)}
                  />
                </div>
                )}
              </div>
              <div className="dir-field">
                <label className="dir-label">Dress</label>
                <LineBox
                  className="dir-input"
                  value={form.dress ?? ''}
                  onChange={e => set('dress', e.target.value)}
                  placeholder="e.g. Concert black: long sleeves, black shoes"
                />
                {__ORG_PERSONNEL__ && <ContractDress value={form.dress ?? ''} onPick={dress => set('dress', dress)} />}
              </div>
              <div className="dir-section-title" style={{ margin: '6px 0 2px' }}>Equipment</div>
              <div className="dir-field-hint" style={{ marginBottom: 10 }}>
                {__ORG_PERSONNEL__
                  ? 'Shown on the concert\'s page in the Hub. Chairs, stands and percussion count themselves from the roster and the program; type a number to replace one.'
                  : 'Shown to everyone on the public event page. Chairs, stands and percussion count themselves from the roster and the program; type a number to replace one.'}
              </div>
              <div className="dir-field-row">
                {(['chairs', 'stands'] as const).map(key => {
                  const typed = form.equipment?.[key];
                  const auto = shownEquipment({ ...form.equipment, [key]: undefined }, equipmentTally, equipmentPlan)[key];
                  return (
                    <div className="dir-field" key={key}>
                      <label className="dir-label">{key === 'chairs' ? 'Chairs' : 'Music stands'}</label>
                      <input
                        className="dir-input"
                        type="number"
                        min="0"
                        value={typed ?? ''}
                        placeholder={auto != null ? String(auto) : ''}
                        onChange={e => set('equipment', {
                          ...(form.equipment ?? {}),
                          [key]: e.target.value === '' ? undefined : Number(e.target.value),
                        })}
                      />
                      <div className="dir-field-hint" style={{ marginTop: 4 }}>
                        {typed != null ? (
                          <>
                            Typed by hand{auto != null ? `; the count is ${auto}` : ''}.{' '}
                            <button type="button" className="dir-link-btn"
                              onClick={() => set('equipment', { ...(form.equipment ?? {}), [key]: undefined })}>
                              Back to automatic
                            </button>
                          </>
                        ) : auto != null && equipmentTally ? (
                          <>Automatic: {auto}, {tallyBasis(equipmentTally)}
                            {key === 'stands' && shownEq.percussion.length > 0 ? ' and the percussion stations' : ''}.</>
                        ) : __ORG_PERSONNEL__ ? (
                          'Counted once players are booked on this concert.'
                        ) : (
                          'Counted once the concert has ensembles with players.'
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="dir-field">
                <label className="dir-checkbox-row">
                  <input
                    type="checkbox" className="tick"
                    checked={!!form.equipment?.podium}
                    onChange={e => set('equipment', { ...(form.equipment ?? {}), podium: e.target.checked })}
                  />{' '}
                  Conductor podium/stand
                </label>
              </div>
              <div className="dir-field">
                <label className="dir-label">Percussion</label>
                {form.equipment?.percussion !== undefined ? (
                  <>
                    <GrowTextarea
                      className="dir-input"
                      rows={5}
                      value={form.equipment.percussion.join('\n')}
                      onChange={e => set('equipment', {
                        ...(form.equipment ?? {}),
                        percussion: e.target.value.split('\n'),
                      })}
                      placeholder={'One instrument per line, e.g.\nTimpani: Finlandia\nBass drum: Finlandia, Bolero'}
                    />
                    <div className="dir-field-hint" style={{ marginTop: 4 }}>
                      Typed by hand: this list replaces the one from the program.{' '}
                      <button type="button" className="dir-link-btn"
                        onClick={() => set('equipment', { ...(form.equipment ?? {}), percussion: undefined })}>
                        Back to automatic
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {equipmentPlan.lines.length > 0 ? (
                      <ul style={{ margin: '2px 0 4px', paddingLeft: 18, color: 'var(--dir-text)', fontSize: 14, lineHeight: 1.5 }}>
                        {equipmentPlan.lines.map(line => <li key={line}>{line}</li>)}
                      </ul>
                    ) : equipmentPlan.unlisted.length === 0 && (
                      <div className="dir-field-hint">
                        {(form.pieceIds ?? []).length ? 'None of these pieces uses percussion.' : 'Comes from the program once pieces are on it.'}
                      </div>
                    )}
                    {equipmentPlan.unlisted.length > 0 && (
                      <div role="note" style={{
                        margin: '6px 0', padding: '8px 10px', borderRadius: 'var(--dir-radius-sm)',
                        background: 'var(--dir-late-bg)', border: '1px solid var(--dir-late)', color: 'var(--dir-text)', fontSize: 13,
                      }}>
                        Percussion not listed yet for {equipmentPlan.unlisted.join(', ')}{__ORG_PERSONNEL__
                          ? '. Add it on the piece in Repertoire; the concert\'s page says it is missing until then.'
                          : '. Add it on the piece in Repertoire; the public page says it is missing until then.'}
                      </div>
                    )}
                    <div className="dir-field-hint" style={{ marginTop: 4 }}>
                      From each piece's own percussion list in Repertoire.{' '}
                      <button type="button" className="dir-link-btn"
                        onClick={() => set('equipment', { ...(form.equipment ?? {}), percussion: [...equipmentPlan.lines] })}>
                        Type my own list
                      </button>
                    </div>
                  </>
                )}
              </div>
              <div className="dir-field">
                <label className="dir-label">Our slot</label>
                <LineBox
                  className="dir-input"
                  value={form.slot ?? ''}
                  onChange={e => set('slot', e.target.value)}
                  placeholder="e.g. Opens the show · 20 minutes"
                />
                <div className="dir-field-hint">
                  {__ORG_PERSONNEL__
                    ? 'Only when the date belongs to someone else and we are part of it. Shows on the Concerts page, the event page and subscribed calendars. Leave blank for our own concerts.'
                    : 'Only when the date belongs to someone else and we are part of it. Shows on the Concert Season sheet, the event page and subscribed calendars. Leave blank for our own concerts.'}
                </div>
              </div>
              {/* Personnel orgs: parts reach a player through Posted parts
                  only, each player their own. No book links here. */}
              {__ORG_PERSONNEL__ ? null : <div className="dir-field">
                <div className="dir-label-row">
                  <label className="dir-label">Part books</label>
                  <button className="dir-link-btn" onClick={addBook} type="button">+ Add</button>
                </div>
                <div className="dir-field-hint" style={{ marginBottom: 6 }}>
                  One PDF per player with all of their music for this concert,
                  in program order. Listed on the concert's public page; each
                  musician also gets a My book link on their own schedule.
                </div>
                {(form.partBooks ?? []).length > 0 && (
                  <div className="dir-parts-list">
                    {(form.partBooks ?? []).map((b, i) => (
                      <div key={bookKeys[i] ?? `b${i}`} className="dir-part-row">
                        <LineBox
                          className="dir-input dir-part-instr"
                          placeholder="Player e.g. Violin I"
                          value={b.instrument}
                          onChange={e => updateBook(i, 'instrument', e.target.value)}
                        />
                        <LineBox
                          className="dir-input dir-part-url"
                          placeholder="Link to the PDF"
                          value={b.url}
                          onChange={e => updateBook(i, 'url', e.target.value)}
                          inputMode="url"
                          spellCheck={false}
                        />
                        <button className="dir-icon-btn" onClick={() => removeBook(i)} type="button" aria-label="Remove book">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <LineBox
                  className="dir-input"
                  style={{ marginTop: 6 }}
                  value={form.partBooksSharedUrl ?? ''}
                  onChange={e => set('partBooksSharedUrl', e.target.value)}
                  placeholder="Folder with every book (optional)"
                  inputMode="url"
                  spellCheck={false}
                />
              </div>}
            </SchoolFold>
          )}

          {/* An academic class covers a unit, not repertoire (#classes): no
              repertoire notes, no piece library. A MASTER class keeps the
              piece library — its students bring works to play — but skips the
              ensemble-style "repertoire notes", which mean the group's shared
              program and a master class has none. */}
          {classEvent ? (
            <div className="dir-field">
              <label className="dir-label">Unit / topic covered</label>
              <LineBox
                className="dir-input"
                value={form.unitInfo ?? ''}
                onChange={e => set('unitInfo', e.target.value)}
                placeholder="e.g. Chapter 7: secondary dominants"
              />
              <div className="dir-field-hint">
                What this meeting covers: the unit, chapter, or subject. Shows on
                the class's card and rides along in the calendar feed.
              </div>
            </div>
          ) : (
            <SchoolFold title={masterClassEvent ? 'Pieces being played' : 'Program'} says={says.program} open={form.type === 'Concert' || masterClassEvent}>
              {!masterClassEvent && (
                <div className="dir-field">
                  <label className="dir-label">Repertoire notes</label>
                  <LineBox className="dir-input" value={form.repertoire ?? ''} onChange={e => set('repertoire', e.target.value)} placeholder="Free-text pieces / focus areas" />
                </div>
              )}

              <div className="dir-field">
                <label className="dir-label">
                  {masterClassEvent ? 'Pieces being played' : 'Pieces from library'}
                </label>
                {masterClassEvent && (
                  <div className="dir-field-hint" style={{ marginBottom: 6 }}>
                    What the performers above are bringing to this class.
                  </div>
                )}
                <PiecePicker
                  ensembleIds={form.ensembleIds}
                  ensembles={ensembles}
                  value={form.pieceIds ?? []}
                  onChange={ids => set('pieceIds', ids)}
                  movementSel={form.pieceMovements ?? {}}
                  onMovementSelChange={sel => set('pieceMovements', sel)}
                />
              </div>

              {/* Roster pages (#concert-rosters). Sits with the pieces because
                  it is the other half of the printed program: the order the
                  works go in, and the list of who played them. Attaching
                  nothing keeps the old behaviour exactly — each ensemble's
                  most recent chart. `concertChartFor` owns that decision for
                  both this form's preview line and the program itself. */}
              {/* No Seating on personnel builds, so no seating-chart roster. */}
              {!__ORG_PERSONNEL__ && form.type === 'Concert' && (
                <div className="dir-field">
                  <label className="dir-label">Roster for this concert</label>
                  <div className="dir-field-hint" style={{ marginBottom: 6 }}>
                    Pick one chart and every work on the program prints under it. Pick
                    nothing and the program uses each ensemble's most recent chart, the
                    way it always has.
                  </div>
                  {form.ensembleIds.length === 0 ? (
                    <div className="dir-empty-inline">Pick the ensembles above first.</div>
                  ) : generalCharts.length === 0 ? (
                    <div className="dir-empty-inline">
                      No seating charts yet for these ensembles. Make one under the
                      ensemble's Seating; the program lists the active roster until then.
                    </div>
                  ) : (
                    generalCharts.map(c => {
                      const attached = (form.seatingChartIds ?? []).includes(c.id);
                      const ensName = ensembles.find(e => e.id === c.ensembleId)?.name ?? '';
                      // The designation only has a job when TWO attached charts
                      // cover the same ensemble; on a lone chart it would read
                      // as a second switch that changes nothing.
                      const sibling = generalCharts.some(
                        o => o.id !== c.id && o.ensembleId === c.ensembleId
                          && (form.seatingChartIds ?? []).includes(o.id),
                      );
                      // Checked = what would actually print, undesignated
                      // charts included — the same call the program makes.
                      const printing = concertChartFor(form, c.ensembleId, concertCharts)?.id === c.id;
                      return (
                        <div key={c.id} className="dir-checkbox-row" style={{ marginTop: 6 }}>
                          <input
                            type="checkbox" className="tick"
                            id={`chart-${c.id}`}
                            checked={attached}
                            onChange={() => toggleChart(c.id)}
                          />
                          <span>
                            <label htmlFor={`chart-${c.id}`}>
                              <strong>{c.title || 'Seating'}</strong>
                              {ensName && <>, {ensName}</>}
                              {c.date && <>&nbsp;· {c.date}</>}
                            </label>
                            {attached && sibling && (
                              <label className="dir-field-hint" style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                                <input
                                  type="radio"
                                  name={`programChart-${c.ensembleId}`}
                                  checked={printing}
                                  onChange={() => set('programChartId', c.id)}
                                />
                                <span>Print this one for {ensName || 'this ensemble'}</span>
                              </label>
                            )}
                          </span>
                        </div>
                      );
                    })
                  )}

                  {/* The exceptions. A chart made for one work is never the
                      concert's roster (`concertChartFor` skips piece charts
                      when anything general is attached) — it prints as an
                      extra page under its own work, which is what makes
                      "everything the same, except these two" one tick each. */}
                  {pieceCharts.length > 0 && (
                    <>
                      <div className="dir-label" style={{ marginTop: 12 }}>Works with their own roster</div>
                      <div className="dir-field-hint" style={{ marginBottom: 6 }}>
                        These seat fewer players than the full group. Tick one and it
                        prints as an extra page under its own work; the rest of the
                        program still uses the concert roster above.
                      </div>
                      {pieceCharts.map(c => {
                        const ensName = ensembles.find(e => e.id === c.ensembleId)?.name ?? '';
                        const works = chartWorks(c);
                        return (
                          <div key={c.id} className="dir-checkbox-row" style={{ marginTop: 6 }}>
                            <input
                              type="checkbox" className="tick"
                              id={`chart-${c.id}`}
                              checked={(form.seatingChartIds ?? []).includes(c.id)}
                              onChange={() => toggleChart(c.id)}
                            />
                            <span>
                              <label htmlFor={`chart-${c.id}`}>
                                <strong>{works || c.title || 'Seating'}</strong>
                                {works && c.title ? <>, {c.title}</> : null}
                                {ensName && <>&nbsp;· {ensName}</>}
                                {c.date && <>&nbsp;· {c.date}</>}
                              </label>
                            </span>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
            </SchoolFold>
          )}

          <SchoolFold title="Status and change note" says={says.status} open={form.status !== 'Scheduled' || !!form.changeNote || !!event?.changeFrom || asksAboutPost}>
          <div className="dir-field">
            <label className="dir-label">Status</label>
            <Pick className="dir-select" value={form.status} onChange={e => set('status', e.target.value as EventStatus)}>
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">{__ORG_PERSONNEL__ ? 'Done' : 'Completed'}</option>
              <option value="Cancelled">Cancelled</option>
            </Pick>
            {asksAboutPost && (
              <label className="pub-parent-toggle" style={{ marginTop: 8 }}>
                <input type="checkbox" className="tick" checked={notifyCancel} onChange={e => setNotifyCancel(e.target.checked)} />
                {cancellingNow ? 'Post an urgent announcement (shows a banner on the calendar)'
                  : __ORG_PERSONNEL__ ? 'Take down the urgent post about the cancellation' : 'Take down the urgent announcement about the cancellation'}
              </label>
            )}
          </div>

          <div className="dir-field">
            <label className="dir-label">Schedule change note</label>
            <LineBox
              className="dir-input"
              value={form.changeNote ?? ''}
              onChange={e => setChangeNote(e.target.value)}
              placeholder={__ORG_PERSONNEL__ ? 'e.g. Starts at 7:30; moved to the choir room' : 'e.g. Double block: Ensemble both blocks; moved to Auditorium'}
            />
            <div className="dir-field-hint">{__ORG_PERSONNEL__
              ? 'If set, players see this note on the call. On the day of the call it also goes to phones with alerts on.'
              : 'If set, this event shows a CHANGED tag and the public site shows a red schedule-change banner that day.'}</div>
          </div>
          <ChangeNoteEsField
            english={form.changeNote ?? ''}
            value={form.changeNoteEs ?? ''}
            onChange={v => set('changeNoteEs', v)}
          />
          </SchoolFold>

          <SchoolFold title="Notes" says={says.notes}>
          <div className="dir-field">
            <label className="dir-label">{__ORG_PERSONNEL__ ? 'Notes for players' : 'Notes'}</label>
            <RichTextArea
              value={form.notes ?? ''}
              onChange={v => set('notes', v)}
              placeholder={__ORG_PERSONNEL__ ? 'Players read these notes with the call. Keep office notes out of here.' : 'Planning notes, cancellation reason, etc.'}
            />
          </div>
          </SchoolFold>

          {!__ORG_PERSONNEL__ && (form.ensembleIds.length > 0 || (form.studentIds?.length ?? 0) > 0 || (form.attendanceStudentIds?.length ?? 0) > 0) && (
            <div className="dir-expected">
              <span className="dir-expected-count">{expected.length}</span> student{expected.length !== 1 ? 's' : ''} expected
            </div>
          )}

          {event && onDelete && (
            __ORG_PERSONNEL__ ? (
              <DeleteCall eventId={event.id} status={form.status} savedCancelled={event.status === 'Cancelled'} saving={saving} onDelete={handleDelete} onCancelInstead={() => set('status', 'Cancelled')} />
            ) : confirmDelete ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>Confirm Delete</button>
                <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            ) : (
              <button className="dir-btn dir-btn-danger" onClick={() => setConfirmDelete(true)}>Delete</button>
            )
          )}
        </div>
        {saveError && (
          <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        <div className="dir-drawer-footer">
          <button className="dir-btn dir-btn-ghost" onClick={closeOrAsk}>Cancel</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !canSave || (editedElsewhere && !overrideTheirs)}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Personnel orgs (#office-guards): Delete on a call that a contract names is
 * refused, and Cancel offered instead. A contract is a record and prints its
 * calls; a deleted call would leave it naming nothing, while a cancelled one
 * stays on it and players see that it is off. Own component so the contracts
 * are read only once Delete is pressed, and only by a role that reads the
 * paid roster; anyone else, and any read that fails, gets no Confirm.
 */
function DeleteCall({ eventId, status, savedCancelled, saving, onDelete, onCancelInstead }: {
  eventId: string; status: string; savedCancelled: boolean; saving: boolean;
  onDelete: () => void; onCancelInstead: () => void;
}) {
  const [asked, setAsked] = useState(false);
  if (!asked) return <button className="dir-btn dir-btn-danger" onClick={() => setAsked(true)}>Delete</button>;
  return <DeleteCallAsk eventId={eventId} status={status} savedCancelled={savedCancelled} saving={saving} onDelete={onDelete} onCancelInstead={onCancelInstead} onKeep={() => setAsked(false)} />;
}

function DeleteCallAsk({ eventId, status, savedCancelled, saving, onDelete, onCancelInstead, onKeep }: {
  eventId: string; status: string; savedCancelled: boolean; saving: boolean;
  onDelete: () => void; onCancelInstead: () => void; onKeep: () => void;
}) {
  const gate = usePersonnelGate();
  // Read here, from the server, rather than through a listener: Delete is
  // offered only after a read that SUCCEEDED found no contract. A refused or
  // offline read says so and offers Try again, never Confirm.
  const [read, setRead] = useState<ContractsRead>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (gate !== 'open' || !db) return;
    let live = true;
    getDocsFromServer(collection(db, 'contracts')).then(
      snap => { if (live) setRead({ named: contractsNaming(snap.docs.map(d => d.data() as Contract), eventId).length }); },
      () => { if (live) setRead('failed'); },
    );
    return () => { live = false; };
  }, [gate, eventId, tries]);
  const v = deleteCallVerdict(gate, gate === 'open' && !db ? 'failed' : read);
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <div className="dir-field-hint" role="alert" style={{ flexBasis: '100%', margin: 0 }}>{v.say}</div>
      {v.canDelete ? <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={onDelete} disabled={saving}>Confirm Delete</button> : null}
      {v.failed ? <button className="dir-btn dir-btn-ghost" onClick={() => { setRead(null); setTries(n => n + 1); }}>Try again</button> : null}
      {status === 'Cancelled'
        ? (savedCancelled ? null : <div className="dir-field-hint" style={{ flexBasis: '100%', margin: 0 }}>Status is now Cancelled. Press Save to keep it.</div>)
        : v.waiting ? null : <button className="dir-btn dir-btn-ghost" onClick={onCancelInstead}>Cancel the call instead</button>}
      <button className="dir-btn dir-btn-ghost" onClick={onKeep}>Keep it</button>
    </div>
  );
}

/** #uncancel: the event records the urgent post its cancel made, so putting
 *  it back on takes down that post and no other. */
function linkCancelPost(eventId: string, annId: string | undefined) {
  if (annId && db) void updateDoc(doc(db, 'events', eventId), { changeAnnouncementId: annId }).catch(() => { /* best-effort, like the post */ });
}

/** Put back on: the post is down, so the link goes. */
function unlinkCancelPost(eventId: string) {
  if (db) void updateDoc(doc(db, 'events', eventId), { changeAnnouncementId: deleteField() }).catch(() => { /* a stale link is read as none (cancelPostId) */ });
}

/**
 * Personnel orgs (#reach): a call that reaches no player says so as it is
 * edited, through the same `calledIds` the player page asks. A warning; the
 * event still saves. Its own component so the contracts listener runs only
 * while the form is open, and only where the paid roster is readable.
 */
function PlayersCalledNote({ service, events, saved, onClose }: { service: Parameters<typeof serviceReachNote>[1]; events: CalendarEvent[]; saved?: CalendarEvent | null; onClose: () => void }) {
  const { contracts, loading } = useContracts();
  const gate = usePersonnelGate();
  const navigate = useNavigate();
  const note = gate !== 'open' || loading ? null : serviceReachNote(contracts, service, events);
  // A call that was moved, changed or cancelled (as saved): one tap opens
  // Write to players on this call's players, with what changed as the
  // subject. It sends nothing; Send on that screen does.
  // Offered to the Owner or an Admin only: the rules let no one else send to players.
  const office = runsTheOffice(useCurrentDirector());
  const tell = gate === 'open' && office && saved?.id && isChangedCall(saved) ? saved.id : '';
  // The drawer (and on a phone the day page under it) keeps one history
  // entry for the Back gesture (overlayBack.ts), popped when they close: a
  // pushed move would be undone by that pop. Messages takes that entry
  // instead (leaveOverlays), so Back from Messages returns to Schedule.
  const writeToCall = () => {
    const to = `/director/messages?event=${encodeURIComponent(tell)}`;
    onClose();
    navigate(to, { replace: leaveOverlays() });
  };
  return (
    <>
      {note && <div role="note" style={{
        margin: '8px 0', padding: '8px 10px', borderRadius: 'var(--dir-radius-sm)',
        background: 'var(--dir-late-bg)', border: '1px solid var(--dir-late)', color: 'var(--dir-text)', fontSize: 13,
      }}>{note}</div>}
      {tell && (
        <div style={{ margin: '8px 0' }}>
          <button type="button" className="dir-tool-btn" style={{ minHeight: 44 }} onClick={writeToCall}>
            Write to the players on this call
          </button>
          <div className="dir-field-hint" style={{ marginTop: 4 }}>Opens Write to players with this call’s players and the change filled in. Nothing sends until you press Send, and nobody is emailed unless you tick the box there. Save any edits here first.</div>
        </div>
      )}
    </>
  );
}

/**
 * Under a concert's Dress field: the dress wording from the org's contract
 * templates, one tap to use, so the concert page says what the players
 * signed. Its own component so the templates listener runs only while a
 * concert's Dress field is on screen. It shows nothing to a role the
 * templates are closed to, and nothing once the field already says it.
 */
function ContractDress({ value, onPick }: { value: string; onPick: (dress: string) => void }) {
  const { templates } = useContractTemplates();
  const offers = [...new Set(templates.map(t => dressWording(t.bodyText)))]
    .filter(w => w && w !== value.trim());
  return (
    <>
      {offers.map(w => (
        <div key={w} style={{ marginTop: 6 }}>
          <button type="button" className="dir-tool-btn" onClick={() => onPick(w)}>Use the contract’s wording</button>
          <div className="dir-field-hint" style={{ marginTop: 4 }}>{w}</div>
        </div>
      ))}
    </>
  );
}
