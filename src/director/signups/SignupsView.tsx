import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { formPath } from '../../shared/formLink';
import { FORM_KINDS, FORM_KIND_HINT, FORM_KIND_LABEL, FORM_KIND_PLURAL, chaperoneSees, formKindOf, type FormKind } from '../../shared/formKind';
import { useTripArrivals } from '../hooks/useTripArrivals';
import { NotesText } from '../../public/components/NotesText';
import { RichTextArea } from '../components/RichTextArea';
import {
  ClipboardSignature, Plus, Users, CalendarClock, Check, Copy, Download, Printer,
  Mail, Link2, Lock, Unlock, Trash2, ChevronLeft, Sparkles, AlertTriangle, Clock, Repeat, FileText, Pencil, Ellipsis,
} from 'lucide-react';
import { ref as storageRef, getBlob } from 'firebase/storage';
import { storage } from '../firebaseAuth';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useSignupForms, useSignupResponses, useSignupSlotBookings, useSignupAudiences, useSignupOwners, saveSignupAudience, deleteSignupAudience, saveSignupOwner, removeSlotBooking, latestPerStudent, parseAnswers, responseIsComplete } from '../hooks/useSignups';
import { useStudents } from '../hooks/useStudents';
import { useContacts } from '../hooks/useContacts';
import { useEnsembles } from '../hooks/useEnsembles';
import { useDirectors, useMyDirector, directorEmailId } from '../hooks/useDirectors';
import { useEvents } from '../hooks/useEvents';
import { useRosterOverrides } from '../hooks/useRosterOverrides';
import { useLessons } from '../hooks/useLessons';
import { findLessonConflicts } from '../lessonConflicts';
import { lessonPayloadsFor, schoolYearEnd, skippedNoSchoolDates } from '../lessonSchedule';
import { planLessonsFromSignup } from '../../shared/signupToLessons';
import { directorRoleLabels, directorRoles, hasDirectorRole, isStaffMember } from '../directorRoles';
import { useCurrentDirector } from '../currentDirector';
import { useMinuteTick } from '../hooks/useAnnouncements';
import { SchedulePublishField } from '../components/SchedulePublishField';
import { FileUpload } from '../components/FileUpload';
import { askToClose, registerOverlayClose } from '../../shared/overlayBack';
import { useDissolvedState } from '../../shared/hub2Dissolve';
import { FilterMenu } from '../../shared/FilterMenu';
import { whenQueued } from '../writeStatus';
import { printViaPopup } from '../../shared/printPopup';
import { downloadCsv } from '../attendance/attendanceCsv';
import { addDays, formatDate, todayStr, musicEnsembles, ensembleColor } from '../utils';
import { lastName } from '../scoreOrder';
import { INSTRUMENT_FAMILIES, INSTRUMENT_FAMILY_LABEL } from '../../shared/instrumentFamily';
import { audienceLabel, eligibleForSignup, signupIsOpen, signupIsPublished } from '../../shared/signupEligibility';
import { isTimeslotQuestion, takenSlotIndices } from '../../shared/signupSlots';
import { normalizeTimeslotQuestion, signupQuestionHasContent } from '../../shared/signupSlotTimes';
import { deleteStoredFile } from '../storageCleanup';
import { SignupSlotBuilder } from './SignupSlotBuilder';
import { SignupAppointmentsFeedPanel } from './SignupAppointmentsFeedPanel';
import { SignupRosterIntake } from './SignupRosterIntake';
import { byLastName, emailList, exportSlug, namesList, responsesToCsv } from './signupsExport';
import { allStateTemplate } from './signupTemplates';
import { ORG } from '../../org';
import { studentMatchesQuery } from '../studentSearch';
import type {
  Ensemble, InstrumentFamilyId, SignupForm, SignupQuestion, SignupResponse, SignupSlotBooking, Student, StudentContact,
} from '../types';
import type { Director } from '../hooks/useDirectors';
import { ShareButton } from '../../shared/ShareButton';
import { DirPageHead, MoreRow } from '../quiet/DirPageHead';
import { MenuAction, PersonnelMenu } from '../personnel/PersonnelMenu';
import './signups.css';
import { EmailText } from '../../shared/EmailText';
import { plainError } from '../../shared/plainError';

declare const __ORG_PERSONNEL__: boolean;

// The More menu's styles, behind the constant so the school's bundle has none.
if (__ORG_PERSONNEL__) void import('../personnel/personnel.css');

/** A form a personnel org cannot use: players are not students, so a
 *  pick-your-name form has no roster for them to pick from (INFO-06). */
const NO_PLAYER_CAN = 'No player can fill this in: it asks them to pick their name from a roster the Hub does not publish. Edit it and choose “Let any player with the link fill it in”.';

/**
 * Sign-ups (#signups) — the director side.
 *
 * Built around the workflow a director actually described: "I have to get all
 * of their names, then I have to email the files to them after I put their
 * names in the system, or I post them all in the same place. It's really
 * messy." So this screen is not just a list of answers:
 *
 *   • Copy names       — the paste-into-the-state-system step, one tap.
 *   • Mark entered     — per student, so the second half of that job is
 *                        tracked instead of remembered.
 *   • Email everyone   — every address collected, in one mail.
 *   • Print packet     — every signed form, one per page → Save as PDF →
 *                        drop the file in Drive. No PDF library needed; the
 *                        browser's own print-to-PDF is the export.
 *   • Still waiting    — who hasn't answered, with their names ready to copy
 *                        into a chase-up message.
 */

/** `inviteStudentIds` and `ownerEmail` are editor-only: both land in their own
 *  staff-only doc (signupAudiences / signupOwners), never on the
 *  world-readable form. `ownerName` DOES go on the form — see SignupForm. */
type Draft = Omit<SignupForm, 'id'> & { inviteStudentIds?: string[]; ownerEmail?: string };

export function SignupsView() {
  const now = useMinuteTick();
  const today = todayStr();
  const { forms, loading, addForm, updateForm, deleteForm } = useSignupForms();
  const { responses, setStatus, remove } = useSignupResponses();
  const { byFormId: audiences } = useSignupAudiences();
  const { byFormId: owners } = useSignupOwners();
  const { students, addStudent, updateStudent } = useStudents();
  const { ensembles } = useEnsembles();
  const { directors } = useDirectors();
  const me = useCurrentDirector();
  // The roster intake writes contacts as well as students, so it needs both.
  // Gated on the same check that offers the panel: firestore.rules bars a
  // Student Assistant from `contacts`, and an unwanted listener there trips
  // the "couldn't load" strip for a screen they can otherwise use.
  const canManageRoster = isStaffMember(me);
  const { contacts, saveContact } = useContacts(canManageRoster);
  // A form and its editor are pages in place, so opening either melts.
  const [openId, setOpenId] = useDissolvedState<string | null>(null);
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  if (__ORG_PERSONNEL__) useEffect(() => (openId ? registerOverlayClose(() => setOpenId(null)) : undefined), [openId, setOpenId]);
  const [editing, setEditing] = useDissolvedState<{ form: SignupForm | null; draft: Draft } | null>(null);
  // "New form" first asks what kind (#forms); the kind picks the template.
  const [picking, setPicking] = useState(false);
  const [kindFilter, setKindFilter] = useState<FormKind | 'all'>('all');

  const open = forms.find(f => f.id === openId) ?? null;

  // Do any of MY sign-ups actually offer times? Hand-typed slot labels don't
  // count — they carry no date, so nothing about them can reach a calendar.
  const myEmail = me?.email;
  const iOwnTimeslots = useMemo(
    () => !!myEmail && forms.some(f =>
      owners[f.id] === myEmail
      && (f.questions ?? []).some(q => isTimeslotQuestion(q) && (q.slotDefs?.length ?? 0) > 0)),
    [forms, owners, myEmail],
  );
  // May this viewer actually hold an appointments token? `feedSecrets`
  // allows `appointments__<their email>` to staff and to applied teachers,
  // and deliberately not to Student Assistants — whose sign-up access is a
  // granted capability, not a second calendar carrying every response to
  // their phone. Without this the assistant sees a "Create my private link"
  // button whose only possible outcome is permission-denied.
  const canHoldAppointmentsFeed = !!me && (isStaffMember(me) || hasDirectorRole(me, 'teacher'));

  function newForm(kind: FormKind) {
    setPicking(false);
    // A personnel org publishes no roster to pick a name from (players are
    // not students), so its forms are ALL anyone-with-the-link (INFO-06).
    newSignup(kind === 'registration'
      ? { ...registrationDraft(today), formKind: kind, ...(__ORG_PERSONNEL__ ? { audienceMode: 'open' as const } : {}) }
      : { ...blankDraft(today), formKind: kind, ...(__ORG_PERSONNEL__ || kind === 'open' ? { audienceMode: 'open' as const } : {}) });
  }

  function newSignup(draft?: Draft) {
    // A new sign-up belongs to whoever is making it until they say otherwise —
    // the common case, and it means the appointments have somewhere to go even
    // if nobody touches the picker.
    const base = draft ?? blankDraft(today);
    setEditing({
      form: null,
      draft: { ...base, ownerEmail: base.ownerEmail ?? me?.email, ownerName: base.ownerName ?? me?.name },
    });
  }

  async function save(draft: Draft) {
    if (!editing) return;
    const { inviteStudentIds, ownerEmail, ...formDraft } = draft;
    const mode = formDraft.audienceMode ?? 'groups';
    if (editing.form) {
      await updateForm(editing.form.id, formDraft);
      // Name on the form, email in the staff-only doc — written together, or
      // a sign-up says "Mr. Munger" while its appointments go to someone else.
      await saveSignupOwner(editing.form.id, ownerEmail);
      if (mode === 'students') await saveSignupAudience(editing.form.id, inviteStudentIds ?? []);
      else await deleteSignupAudience(editing.form.id);
    } else {
      const id = await addForm(formDraft);
      if (id) {
        await saveSignupOwner(id, ownerEmail);
        if (mode === 'students') await saveSignupAudience(id, inviteStudentIds ?? []);
        setOpenId(id);
      }
    }
    setEditing(null);
  }

  if (editing) {
    return (
      <SignupEditor
        initial={editing.draft}
        isNew={!editing.form}
        formId={editing.form?.id}
        ensembles={ensembles}
        students={students}
        directors={directors}
        onSave={save}
        onClose={() => setEditing(null)}
      />
    );
  }

  if (open) {
    return (
      <>
        <SignupDetail
          form={open}
          responses={responses.filter(r => r.formId === open.id)}
          students={students}
          iOwn={!!myEmail && owners[open.id] === myEmail}
          ensembles={ensembles}
          audiences={audiences}
          today={today}
          now={now}
          onBack={() => setOpenId(null)}
          onEdit={() => setEditing({ form: open, draft: toDraft(open, audiences, owners) })}
          onToggleClosed={() => void updateForm(open.id, { closed: !open.closed })}
          onExtend={deadline => void updateForm(open.id, { deadline })}
          onSetStatus={setStatus}
          canManageRoster={canManageRoster}
          contacts={contacts}
          onAddStudent={addStudent}
          onUpdateStudent={updateStudent}
          onSaveContact={saveContact}
          onRemoveResponse={remove}
          onDelete={async () => { await deleteForm(open.id); setOpenId(null); }}
        />
      </>
    );
  }

  return (
    <div className="dir-signups">
      {__ORG_PERSONNEL__ ? (
        <div className="dir-section-header">
          <span className="dir-section-title">Forms</span>
          <div className="dir-section-header-actions">
            {/* The editor opens at once: its first box is where the kind is picked. */}
            <button className="dir-btn dir-btn-primary dir-btn-sm" onClick={() => newForm('signup')}>
              <Plus size={15} style={{ verticalAlign: '-3px' }} /> New form
            </button>
          </div>
        </div>
      ) : (
        <div className="dir-signups-toolbar">
          <button className="dir-btn dir-btn-primary" onClick={() => setPicking(p => !p)} aria-expanded={picking}>
            <Plus size={15} /> New form
          </button>
          <button className="dir-btn dir-btn-ghost" onClick={() => newSignup({ ...allStateTemplate(addDays(today, 1)), formKind: 'registration' })}>
            <Sparkles size={15} /> All-State template
          </button>
        </div>
      )}

      {!__ORG_PERSONNEL__ && picking && (
        <div className="dir-form-kinds" role="group" aria-label="What kind of form?">
          {FORM_KINDS.map(k => (
            <button key={k} className="dir-form-kind" onClick={() => newForm(k)}>
              <span className="dir-form-kind-name">{FORM_KIND_LABEL[k]}</span>
              <span className="dir-form-kind-hint">{FORM_KIND_HINT[k]}</span>
            </button>
          ))}
        </div>
      )}

      {/* Only the kinds actually in use get a chip — a filter for a kind
          nobody has made is a question nobody asked. */}
      {new Set(forms.map(formKindOf)).size > 1 && (
        <div className="dir-form-filter" role="group" aria-label="Show">
          {(['all', ...FORM_KINDS.filter(k => forms.some(f => formKindOf(f) === k))] as const).map(k => (
            <button key={k} className={`dir-checkbox-tag ${kindFilter === k ? 'checked' : ''}`}
              aria-pressed={kindFilter === k} onClick={() => setKindFilter(k)}>
              {k === 'all' ? 'All' : FORM_KIND_PLURAL[k]}
            </button>
          ))}
        </div>
      )}

      {!loading && forms.length === 0 && (
        <div className="dir-empty">
          <ClipboardSignature size={40} />
          <h3>No forms yet</h3>
          <p>
            {__ORG_PERSONNEL__
              ? 'A form asks players to say yes or fill out the paperwork in one place. You get their names and signatures without chasing email.'
              : 'A form asks students to say yes or fill out the paperwork in one place — you get their names, grades, and signatures without chasing email. The All-State template sets one up in about a minute.'}
          </p>
        </div>
      )}

      {/* Open, then scheduled, then closed. Closed forms are the ARCHIVE:
          kept here for directors with everything they collected, and gone
          from the public list (director's call, 2026-10-01). */}
      {(['open', 'scheduled', 'closed'] as const).map(group => {
        const inGroup = forms.filter(f => (kindFilter === 'all' || formKindOf(f) === kindFilter)
          && formGroup(f, today, now) === group);
        if (!inGroup.length) return null;
        return (
          <Fragment key={group}>
            <div className="dir-signup-section">
              {group === 'open' ? 'Open' : group === 'scheduled' ? 'Scheduled' : (__ORG_PERSONNEL__ ? 'Closed: archived, not shown to players' : 'Closed — archived, not shown to students')}
            </div>
            {inGroup.map(f => {
        const mine = latestPerStudent(responses.filter(r => r.formId === f.id))
          .filter(r => r.status !== 'withdrawn');
        const target = students.filter(s => eligibleForSignup(s, audienceOf(f, audiences)));
        const complete = mine.filter(r => responseIsComplete(f, r)).length;
        const live = signupIsOpen(f, today, now);
        return (
          <button key={f.id} className="dir-signup-card" onClick={() => setOpenId(f.id)}>
            <div className="dir-signup-card-head">
              <span className="dir-signup-card-title">{f.title}</span>
              {/* "Open form" beside the pill "Open" reads as one word said twice. */}
              {__ORG_PERSONNEL__ && formKindOf(f) === 'open' ? null : <span className="dir-form-kind-chip">{FORM_KIND_LABEL[formKindOf(f)]}</span>}
              <span className={`dir-signup-state ${live ? 'open' : 'closed'}`}>
                {live ? 'Open' : signupIsPublished(f, now) ? 'Closed' : 'Scheduled'}
              </span>
            </div>
            <div className="dir-signup-card-meta">
              <span><Users size={13} /> {respondedLine(f, mine.length, target.length)}</span>
              {(f.signatureStatement || f.signPdf || (f.questions ?? []).length > 0) && (
                <span><Check size={13} /> {complete} complete</span>
              )}
              {f.deadline && (
                <span className={live && f.deadline === today ? 'urgent' : undefined}>
                  <CalendarClock size={13} /> {f.deadline === today ? 'Closes today' : __ORG_PERSONNEL__ ? `${f.deadline < today ? 'Closed' : 'Closes'} ${formatDate(f.deadline)}` : formatDate(f.deadline)}
                </span>
              )}
            </div>
            <div className="dir-signup-card-who">
              {audienceLabel(audienceOf(f, audiences), id => ensembles.find(e => e.id === id)?.name ?? '', fam => INSTRUMENT_FAMILY_LABEL[fam])}
              {f.ownerName && <> · for {f.ownerName}</>}
            </div>
          </button>
        );
            })}
          </Fragment>
        );
      })}

      {/* Only once there is something to put on it — a subscribe panel for an
          empty calendar is a question nobody asked. */}
      {!__ORG_PERSONNEL__ && iOwnTimeslots && canHoldAppointmentsFeed && <SignupAppointmentsFeedPanel />}
    </div>
  );
}

// ── Detail ────────────────────────────────────────────────────────────

interface DetailProps {
  form: SignupForm;
  responses: SignupResponse[];
  students: Student[];
  /** Is the signed-in staff member this sign-up's owner? Gates "make these
   *  weekly lessons": firestore.rules only lets you write your OWN director
   *  doc, so the standing times can only ever land on your own account. */
  iOwn: boolean;
  ensembles: Ensemble[];
  audiences: Record<string, string[]>;
  today: string;
  now: number;
  onBack: () => void;
  onEdit: () => void;
  onToggleClosed: () => void;
  onExtend: (deadline: string) => void;
  onSetStatus: (id: string, status: SignupResponse['status']) => Promise<void>;
  /** May this viewer write the roster? Student Assistants read sign-ups but
   *  never create students — firestore.rules would refuse the write, so the
   *  intake panel is not offered to them. */
  canManageRoster: boolean;
  contacts: Record<string, StudentContact>;
  onAddStudent: (data: Omit<Student, 'id'>) => Promise<string | undefined>;
  onUpdateStudent: (id: string, data: Partial<Omit<Student, 'id'>>) => Promise<void>;
  onSaveContact: (studentId: string, data: Omit<StudentContact, 'id'>) => Promise<void>;
  onRemoveResponse: (id: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

function SignupDetail({
  form, responses, students, iOwn, ensembles, audiences, today, now,
  canManageRoster, contacts, onAddStudent, onUpdateStudent, onSaveContact,
  onBack, onEdit, onToggleClosed, onExtend, onSetStatus, onRemoveResponse, onDelete,
}: DetailProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [freeingId, setFreeingId] = useState<string | null>(null);
  const { bookings: slotBookings } = useSignupSlotBookings(form.id);
  // Chaperones' "Arrived" ticks (#trip-arrivals), only for a form they see.
  const { arrived } = useTripArrivals(chaperoneSees(form) ? form.id : null);

  const latest = useMemo(() => latestPerStudent(responses).sort(byLastName), [responses]);
  const active = latest.filter(r => r.status !== 'withdrawn');
  const target = useMemo(
    () => students.filter(s => eligibleForSignup(s, audienceOf(form, audiences))),
    [students, form, audiences],
  );
  const respondedIds = new Set(active.map(r => r.studentId));
  const waiting = target.filter(s => !respondedIds.has(s.id))
    .sort((a, b) => lastName(a.name).localeCompare(lastName(b.name)));
  const questions = form.questions ?? [];
  const timeslotQuestions = useMemo(() => questions.filter(isTimeslotQuestion), [questions]);
  // A sign-up that only asks for a name and a grade has no "complete" state
  // to report — every response would read Complete, which says nothing.
  const asksForMore = !!form.signatureStatement || !!form.signPdf || questions.length > 0;
  const signedPdfs = active.filter(r => r.signedPdfPath);
  const [pdfBusy, setPdfBusy] = useState('');
  const [pdfError, setPdfError] = useState('');

  // Signed forms are read through the signed-in session (getBlob), never a
  // download URL — a URL would be a permanent public link to a child's
  // medical notes. Same reasoning as the check-in photo wall.
  async function signedBytes(path: string): Promise<Blob> {
    if (!storage) throw new Error('Storage not initialized');
    // The Storage SDK reads a blocked download as a network blip and retries
    // for two minutes, which is what "Opening…" forever was (the bucket had no
    // CORS policy — config/storage-cors.json). Give up after 30s and say so.
    return Promise.race([
      getBlob(storageRef(storage, path)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 30_000)),
    ]);
  }
  function saveBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name.replace(/[\\/:*?"<>|]+/g, '-');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  async function openSigned(r: SignupResponse) {
    if (!r.signedPdfPath || pdfBusy) return;
    setPdfBusy(r.id); setPdfError('');
    try {
      saveBlob(await signedBytes(r.signedPdfPath), `${form.title} - ${r.studentName}.pdf`);
    } catch {
      setPdfError('That signed form could not be opened. Only directors can open signed forms; if you are one, check your connection and try again.');
    } finally {
      setPdfBusy('');
    }
  }
  async function downloadAllSigned() {
    if (!signedPdfs.length || pdfBusy) return;
    setPdfBusy('all'); setPdfError('');
    try {
      const { mergePdfs } = await import('../../shared/pdfStamp');
      const files = await Promise.all(signedPdfs.map(async r => (await signedBytes(r.signedPdfPath!)).arrayBuffer()));
      const merged = await mergePdfs(files);
      saveBlob(new Blob([merged as BlobPart], { type: 'application/pdf' }), `${form.title} - signed forms (${signedPdfs.length}).pdf`);
    } catch {
      setPdfError('The signed forms could not be put together. Check your connection and try again, or open them one at a time.');
    } finally {
      setPdfBusy('');
    }
  }
  // Emergency contacts, read back out of the signed PDFs (#sign-pdf) — the
  // only place those answers are kept.
  async function downloadEmergencyContacts() {
    if (!active.length || pdfBusy) return;
    setPdfBusy('contacts'); setPdfError('');
    try {
      const { emergencyContactsCsv } = await import('./emergencyContacts');
      downloadCsv(`${exportSlug(form)}-emergency-contacts-${today}.csv`,
        await emergencyContactsCsv(form, active, signedBytes));
    } catch {
      setPdfError('The emergency contacts could not be gathered. Check your connection and try again.');
    } finally {
      setPdfBusy('');
    }
  }
  const live = signupIsOpen(form, today, now);
  const publicUrl = `${ORG.publicUrl.replace(/\/$/, '')}${formPath(form.id)}`;
  const docUrl = form.formUrl ?? '';

  async function freeSlot(booking: SignupSlotBooking) {
    if (freeingId) return;
    const who = booking.studentName;
    if (!window.confirm(`Free ${booking.slotLabel}?${who ? ` ${who} could book it again.` : ''}`)) return;
    setFreeingId(booking.id);
    try {
      await removeSlotBooking(booking);
    } finally {
      setFreeingId(null);
    }
  }

  async function copy(what: string, text: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(c => (c === what ? '' : c)), 2200);
    } catch {
      // Clipboard is blocked in some in-app browsers — a prompt still lets
      // the director copy by hand rather than losing the action entirely.
      window.prompt('Copy this:', text);
    }
  }

  function printPacket() {
    if (printRef.current) printViaPopup(`${ORG.brandName} — ${form.title}`, printRef.current.outerHTML);
    else window.print();
  }

  const downloadAnswers = () => downloadCsv(`${exportSlug(form)}-${today}.csv`, responsesToCsv(form, active));
  /** Offered only once the deadline is today or past. */
  const oneMoreDay = form.deadline && form.deadline <= today && !form.closed && (
    <button className="dir-tool-btn" onClick={() => onExtend(addDays(today, 1))}>
      <CalendarClock size={15} /> Give one more day
    </button>
  );

  const mailto = () => {
    const to = emailList(active);
    const subject = encodeURIComponent(form.title);
    return `mailto:?bcc=${encodeURIComponent(to)}&subject=${subject}`;
  };

  return (
    <div className="dir-signups">
      {__ORG_PERSONNEL__ ? (
        // To the right, so the menu's card has the page to open over and not the side menu.
        <div className="pm-tools" style={{ alignItems: 'center', justifyContent: 'flex-end', marginBottom: 8 }}>
          <button type="button" className="dir-drawer-back" style={{ marginRight: 'auto' }} onClick={onBack}>
            <ChevronLeft size={16} /> All forms
          </button>
          <button type="button" className="dir-tool-btn" onClick={onEdit}>Edit form</button>
          {/* A picked line closes the menu, so it is the button that says the names were copied. */}
          <PersonnelMenu icon={<Ellipsis size={17} />} label={copied === 'names' ? 'Copied' : 'More'}>
            <MenuAction icon={form.closed ? <Unlock size={17} /> : <Lock size={17} />} label={form.closed ? 'Reopen' : 'Close now'} small={form.closed ? 'Take answers again' : 'Stop taking answers'} onPick={onToggleClosed} />
            {active.length > 0 && <>
              {/* A real link, drawn as a menu line: it is the one form that opens a mail app everywhere, and the one History records. */}
              {emailList(active) && (
                <a className="dir-fm-opt tick-row" role="menuitem" data-closes href={mailto()} style={{ textDecoration: 'none' }}>
                  <Mail size={17} /><span className="pm-menu-words">Email everyone<small>Everyone who answered with an email</small></span>
                </a>
              )}
              <MenuAction icon={<Copy size={17} />} label="Copy names" onPick={() => void copy('names', namesList(active))} />
              <MenuAction icon={<Download size={17} />} label="CSV" small="Every answer, for a spreadsheet" onPick={downloadAnswers} />
              {form.signPdf && (form.signPdfFields ?? []).length > 0 && (
                <MenuAction icon={<Download size={17} />} label={pdfBusy === 'contacts' ? 'Reading the forms…' : 'Emergency contacts'} small="A spreadsheet, read from the signed forms" onPick={() => void downloadEmergencyContacts()} />
              )}
              {form.signPdf
                ? signedPdfs.length > 0 && <MenuAction icon={<FileText size={17} />} label={pdfBusy === 'all' ? 'Gathering…' : `Download all signed forms (${signedPdfs.length})`} small="One PDF" onPick={() => void downloadAllSigned()} />
                : <MenuAction icon={<Printer size={17} />} label="Print / save PDF" small="Every answer, ready to print" onPick={printPacket} />}
            </>}
          </PersonnelMenu>
        </div>
      ) : (
        <DirPageHead
          title="Forms"
          lead={<button type="button" className="dir-tool-btn dir-back" onClick={onBack}><ChevronLeft size={16} /> All forms</button>}
          more={<>
            <MoreRow label="Edit form" note="The questions, who it is for, the deadline" Icon={Pencil} onClick={onEdit} />
            <MoreRow label={form.closed ? 'Reopen' : 'Close now'} note={form.closed ? 'Take answers again' : 'Stop taking answers'} Icon={form.closed ? Unlock : Lock} onClick={onToggleClosed} />
            <MoreRow label="Email everyone" note="Everyone who answered with an email" Icon={Mail} disabled={!emailList(active)} href={mailto()} />
            <MoreRow label={copied === 'names' ? 'Copied' : 'Copy names'} note="Everyone who answered" Icon={Copy} disabled={!active.length} onClick={() => void copy('names', namesList(active))} />
            <MoreRow label="CSV" note="Every answer, for a spreadsheet" Icon={Download} disabled={!active.length} onClick={downloadAnswers} />
            {form.signPdf && (form.signPdfFields ?? []).length > 0 && (
              <MoreRow label={pdfBusy === 'contacts' ? 'Reading the forms…' : 'Emergency contacts'} note="A spreadsheet, read from the signed forms" Icon={Download} disabled={!active.length || !!pdfBusy} onClick={() => void downloadEmergencyContacts()} />
            )}
            {form.signPdf
              ? <MoreRow label={pdfBusy === 'all' ? 'Gathering…' : `Download all signed forms (${signedPdfs.length})`} note="One PDF" Icon={FileText} disabled={!signedPdfs.length || !!pdfBusy} onClick={() => void downloadAllSigned()} />
              : <MoreRow label="Print / save PDF" note="Every answer, ready to print" Icon={Printer} disabled={!active.length} onClick={printPacket} />}
          </>}
        />
      )}

      <div className="dir-signup-detail-head">
        <div>
          <h2 className="dir-signup-detail-title">{form.title}</h2>
          <div className="dir-signup-card-meta">
            <span className={`dir-signup-state ${live ? 'open' : 'closed'}`}>
              {live ? 'Open' : signupIsPublished(form, now) ? 'Closed' : 'Scheduled'}
            </span>
            <span><Users size={13} /> {respondedLine(form, active.length, target.length)}</span>
            {form.deadline && (
              <span className={live && form.deadline === today ? 'urgent' : undefined}>
                <CalendarClock size={13} /> {__ORG_PERSONNEL__ ? (form.deadline === today ? 'Closes today' : `${form.deadline < today ? 'Closed' : 'Closes'} ${formatDate(form.deadline)}`) : formatDate(form.deadline)}
              </span>
            )}
          </div>
          <div className="dir-signup-card-who">
            {audienceLabel(audienceOf(form, audiences), id => ensembles.find(e => e.id === id)?.name ?? '', fam => INSTRUMENT_FAMILY_LABEL[fam])}
          </div>
        </div>
      </div>

      {/* Share — the students' way in. */}
      <div className="dir-signup-share">
        <div className="dir-signup-share-url">{publicUrl}</div>
        <button className="dir-tool-btn" onClick={() => void copy('link', publicUrl)}>
          <Link2 size={15} /> {copied === 'link' ? 'Copied' : 'Copy link'}
        </button>
        <ShareButton className="dir-tool-btn" url={publicUrl} title={form.title} />
      </div>
      {!__ORG_PERSONNEL__ && oneMoreDay}
      <p className="dir-signup-hint">
        {form.audienceMode === 'open'
          ? (__ORG_PERSONNEL__
            ? 'Anyone with this link can fill it in, on the roster or not. Players also find it on their own page while it is open, so they don’t need the link.'
            : 'Anyone with this link can fill it in, roster or not — send it wherever the people you want are (email, a flyer, a QR code). It won’t appear on the Hub home page.')
          : form.audienceMode === 'students'
          ? (__ORG_PERSONNEL__ ? NO_PLAYER_CAN : 'This form is by invitation — share the link with the students you picked. It won’t appear on the Hub home page.')
          : (__ORG_PERSONNEL__ ? NO_PLAYER_CAN : 'Students also see this on the Hub home page and on their own schedule page — they don’t need the link. It stops showing once they’ve sent it.')}
      </p>

      {__ORG_PERSONNEL__ && oneMoreDay && <div className="pm-tools">{oneMoreDay}</div>}

      {pdfError && <div className="dir-signup-warn"><AlertTriangle size={13} /> {pdfError}</div>}
      {form.signPdf && (
        <p className="dir-signup-hint">
          {__ORG_PERSONNEL__ ? 'Players fill in and sign ' : 'Families fill in and sign '}<a href={form.signPdf.url} target="_blank" rel="noreferrer">this PDF</a> on
          the sign-up page. Each response below carries their signed copy.
        </p>
      )}

      {docUrl && (
        <p className="dir-signup-hint">
          {__ORG_PERSONNEL__ ? 'Players see a link to ' : 'Students see a link to '}<a href={docUrl} target="_blank" rel="noreferrer">the official form</a> on the form’s page.
        </p>
      )}

      {questions.length > 0 && (
        <>
          <div className="dir-signup-section">Questions</div>
          {questions.map(q => (
            <div key={q.id} className="dir-signup-qlist-row">
              <span>{q.label}</span>
              <span className={`dir-signup-tag ${q.required ? 'required' : 'optional'}`}>
                {q.required ? 'Required' : 'Optional'}
              </span>
            </div>
          ))}
        </>
      )}

      {timeslotQuestions.length > 0 && (
        <>
          <div className="dir-signup-section"><Clock size={13} /> Time slots</div>
          {timeslotQuestions.map(q => (
            <SignupSlotSchedule
              key={q.id}
              question={q}
              bookings={slotBookings.filter(b => b.questionId === q.id)}
              freeingId={freeingId}
              onFree={freeSlot}
            />
          ))}
          {/* Hooks live inside, so a director looking at someone else's
              sign-up never opens the lesson listeners at all. */}
          {iOwn && (
            <SignupLessonConverter
              form={form}
              bookings={slotBookings}
              students={students}
              today={today}
            />
          )}
        </>
      )}

      {/* Responses. */}
      <div className="dir-signup-section">Responses{arrived.size > 0 && <> · {arrived.size} arrived</>}</div>
      {latest.length === 0 && (
        <div className="dir-empty-inline">{__ORG_PERSONNEL__ ? 'Nothing in yet. Responses land here the moment someone sends one.' : 'Nothing in yet. Responses land here the moment a student sends one.'}</div>
      )}
      {latest.map(r => {
        const complete = responseIsComplete(form, r);
        const answers = parseAnswers(r);
        const student = students.find(s => s.id === r.studentId);
        const gradeChanged = !!student?.grade && student.grade !== r.grade;
        return (
          <article key={r.id} className={`dir-signup-resp ${r.status === 'withdrawn' ? 'withdrawn' : ''}`}>
            <button className="dir-signup-resp-head" onClick={() => setOpenRow(id => (id === r.id ? null : r.id))} aria-expanded={openRow === r.id}>
              <span className="dir-signup-resp-name">{r.studentName}</span>
              <span className="dir-signup-resp-grade">{r.grade}</span>
              {r.instrument && <span className="dir-signup-resp-instr">{r.instrument}</span>}
              <span className="dir-signup-tags">
                {asksForMore && (complete
                  ? <span className="dir-signup-tag done"><Check size={12} /> Complete</span>
                  : <span className="dir-signup-tag partial">Interest only</span>)}
                {form.signPdf && !r.signedPdfPath && <span className="dir-signup-tag partial">No signed PDF</span>}
                {r.studentId && arrived.has(r.studentId) && <span className="dir-signup-tag done"><Check size={12} /> Arrived</span>}
                {r.status === 'entered' && <span className="dir-signup-tag entered">In the system</span>}
                {r.status === 'withdrawn' && <span className="dir-signup-tag withdrawn">Withdrawn</span>}
              </span>
            </button>
            {openRow === r.id && (
              <div className="dir-signup-resp-body">
                {gradeChanged && (
                  <div className="dir-signup-warn">
                    <AlertTriangle size={13} /> They entered <strong>{r.grade}</strong>; the roster says {student?.grade}.
                  </div>
                )}
                <div className="dir-signup-resp-meta">
                  <span>Sent {__ORG_PERSONNEL__ ? new Date(r.submittedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : new Date(r.submittedAt).toLocaleString()}</span>
                  {r.email && <a href={`mailto:${r.email}`}><EmailText>{r.email}</EmailText></a>}
                  {r.phone && <span>{r.phone}</span>}
                </div>
                {questions.map(q => (
                  <div key={q.id} className="dir-signup-answer">
                    <div className="dir-signup-answer-q">{q.label}</div>
                    <div className="dir-signup-answer-a">{answers[q.id] || <em>{__ORG_PERSONNEL__ ? 'No answer' : '— no answer —'}</em>}</div>
                  </div>
                ))}
                {r.signature && (
                  <div className="dir-signup-answer">
                    <div className="dir-signup-answer-q">{__ORG_PERSONNEL__ ? 'Signed' : 'Signed by student'}</div>
                    <div className="dir-signup-sig">{r.signature}</div>
                  </div>
                )}
                {r.guardianSignature && (
                  <div className="dir-signup-answer">
                    <div className="dir-signup-answer-q">Signed by parent/guardian{r.guardianName ? ` — ${r.guardianName}` : ''}</div>
                    <div className="dir-signup-sig">{r.guardianSignature}</div>
                    {r.guardianEmail && <a className="dir-signup-answer-a" href={`mailto:${r.guardianEmail}`}><EmailText>{r.guardianEmail}</EmailText></a>}
                  </div>
                )}
                <div className="dir-signup-resp-actions">
                  {r.signedPdfPath && (
                    <button className="dir-tool-btn" disabled={!!pdfBusy} onClick={() => void openSigned(r)}>
                      <FileText size={15} /> {pdfBusy === r.id ? 'Opening…' : 'Open signed form'}
                    </button>
                  )}
                  <button
                    className="dir-tool-btn"
                    onClick={() => void onSetStatus(r.id, r.status === 'entered' ? 'submitted' : 'entered')}
                  >
                    <Check size={15} /> {r.status === 'entered' ? 'Not in the system yet' : 'Mark entered in the system'}
                  </button>
                  <button
                    className="dir-tool-btn"
                    onClick={() => void onSetStatus(r.id, r.status === 'withdrawn' ? 'submitted' : 'withdrawn')}
                  >
                    {r.status === 'withdrawn' ? 'Un-withdraw' : 'Mark withdrawn'}
                  </button>
                  <button
                    className="dir-tool-btn dir-btn-danger"
                    onClick={() => { if (window.confirm(`Remove ${r.studentName}'s response?`)) void onRemoveResponse(r.id); }}
                  >
                    <Trash2 size={15} /> Remove
                  </button>
                </div>
              </div>
            )}
          </article>
        );
      })}

      {/* Straight into the roster (#signups). Only the responses that still
          count: a withdrawn one is a person who took their name back. */}
      {/* Not on a personnel org: its people are the paid roster, not students. */}
      {!__ORG_PERSONNEL__ && canManageRoster && (
        <SignupRosterIntake
          form={form}
          responses={active}
          students={students}
          contacts={contacts}
          ensembles={ensembles}
          onAddStudent={onAddStudent}
          onUpdateStudent={onUpdateStudent}
          onSaveContact={onSaveContact}
          onSetStatus={onSetStatus}
        />
      )}

      {/* Who hasn't answered — the chase-up list. */}
      {waiting.length > 0 && (
        <>
          <div className="dir-signup-section">
            Still waiting ({waiting.length})
            <button className="dir-signup-section-btn" onClick={() => void copy('waiting', waiting.map(s => s.name).join('\n'))}>
              <Copy size={13} /> {copied === 'waiting' ? 'Copied' : 'Copy names'}
            </button>
          </div>
          <div className="dir-signup-waiting">
            {waiting.map(s => (
              <span key={s.id} className="dir-signup-waiting-chip">
                {s.name}{s.grade ? ` · ${s.grade}` : ''}{arrived.has(s.id) ? ' · arrived' : ''}
              </span>
            ))}
          </div>
        </>
      )}

      <div className="dir-signup-danger">
        {confirmDelete ? (
          <>
            <span>Delete this form? Responses stay in the database but you won’t see them here.</span>
            <button className="dir-btn dir-btn-danger" onClick={() => void onDelete()}>Delete</button>
            <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
          </>
        ) : (
          <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} /> Delete form
          </button>
        )}
      </div>

      {/* Off-screen print packet: one signed form per page. */}
      <div className="dir-signup-print-host" aria-hidden="true">
        <div ref={printRef} className="signup-packet">
          {active.map(r => {
            const answers = parseAnswers(r);
            return (
              <section key={r.id} className="signup-sheet">
                <header className="signup-sheet-head">
                  <div className="signup-sheet-org">{ORG.orgFullName}</div>
                  <h1>{form.title}</h1>
                </header>
                <dl className="signup-sheet-fields">
                  <dt>{__ORG_PERSONNEL__ ? 'Name' : 'Student'}</dt><dd>{r.studentName}</dd>
                  {__ORG_PERSONNEL__ ? null : <><dt>Grade</dt><dd>{r.grade}</dd></>}
                  {r.instrument && <><dt>Instrument</dt><dd>{r.instrument}</dd></>}
                  {r.email && <><dt>Email</dt><dd><EmailText>{r.email}</EmailText></dd></>}
                  {r.phone && <><dt>Phone</dt><dd>{r.phone}</dd></>}
                  {questions.map(q => (
                    <Fragment key={q.id}>
                      <dt>{q.label}</dt><dd>{answers[q.id] || '—'}</dd>
                    </Fragment>
                  ))}
                </dl>
                {form.signatureStatement && (
                  <div className="signup-sheet-sign">
                    <div className="signup-sheet-statement"><NotesText text={form.signatureStatement} /></div>
                    <div className="signup-sheet-line">
                      <span className="signup-sheet-sig">{r.signature ?? '—'}</span>
                      <span className="signup-sheet-cap">{__ORG_PERSONNEL__ ? 'Signature' : 'Student signature'} (typed) · {__ORG_PERSONNEL__ ? new Date(r.submittedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : new Date(r.submittedAt).toLocaleString()}</span>
                    </div>
                  </div>
                )}
                {form.guardianStatement && (
                  <div className="signup-sheet-sign">
                    <div className="signup-sheet-statement"><NotesText text={form.guardianStatement} /></div>
                    <div className="signup-sheet-line">
                      <span className="signup-sheet-sig">{r.guardianSignature ?? '—'}</span>
                      <span className="signup-sheet-cap">
                        Parent/guardian signature (typed){r.guardianName ? ` · ${r.guardianName}` : ''}
                        <EmailText>{r.guardianEmail ? ` · ${r.guardianEmail}` : ''}</EmailText>
                      </span>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Interview slot schedule (director detail) ─────────────────────────

function SignupSlotSchedule({ question, bookings, freeingId, onFree }: {
  question: SignupQuestion;
  bookings: SignupSlotBooking[];
  freeingId: string | null;
  onFree: (b: SignupSlotBooking) => void;
}) {
  const byIndex = useMemo(() => {
    const map = new Map<number, SignupSlotBooking>();
    for (const b of bookings) map.set(b.slotIndex, b);
    return map;
  }, [bookings]);
  const slots = question.options ?? [];
  const booked = new Set(bookings.map(b => b.slotIndex)).size;
  const open = Math.max(0, slots.length - booked);

  return (
    <div className="dir-signup-slots">
      <div className="dir-signup-slots-head">
        <span className="dir-signup-slots-title">{question.label}</span>
        <span className="dir-signup-slots-count">
          {booked} booked · {open} open
        </span>
      </div>
      {slots.length === 0 ? (
        <div className="dir-empty-inline">No times listed — edit the form to add slots.</div>
      ) : (
        <div className="dir-signup-slots-grid">
          {slots.map((label, i) => {
            const booking = byIndex.get(i);
            return (
              <div key={label} className={`dir-signup-slot-row ${booking ? 'booked' : 'open'}`}>
                <span className="dir-signup-slot-time">{label}</span>
                <span className="dir-signup-slot-who">
                  {booking ? (
                    <strong>{booking.studentName}</strong>
                  ) : (
                    <span className="dir-signup-slot-open">Open</span>
                  )}
                </span>
                {booking && (
                  <button
                    type="button"
                    className="dir-tool-btn dir-signup-slot-free"
                    disabled={freeingId === booking.id}
                    onClick={() => void onFree(booking)}
                  >
                    {freeingId === booking.id ? 'Freeing…' : 'Free slot'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * "Make these weekly lessons" (#signups, #applied).
 *
 * A booked slot already reaches this director's calendar as a ONE-OFF, with
 * no button at all — that is what `appointmentsFeed` has always done, and it
 * is the right answer for an audition or a fitting. This is the other case:
 * the sign-up WAS the scheduling, and every booking is meant to repeat every
 * week for the rest of the year.
 *
 * It writes the same `lessonSlots` the teacher's own sheet writes, then
 * expands them through `lessonPayloadsFor()` — the identical builder — so a
 * lesson born here is indistinguishable from one set by hand, and everything
 * downstream (the grade, the log, the student's own ICS feed) needs to know
 * nothing about sign-ups.
 *
 * Only the sign-up's OWNER sees this. `directors/{email}` is self-write in
 * firestore.rules, so the standing times can only land on your own account;
 * a picker would offer a write the rules refuse.
 *
 * ponytail: for the first week, a converted time shows on BOTH of this
 * director's calendars — once as a sign-up appointment, once as a lesson.
 * Suppressing the appointment means marking the booking converted, and
 * `signupSlotBookings` is `allow update: if false` — deliberately, because it
 * takes unauthenticated writes. Widening that rule to spare one week of
 * overlap is the wrong trade. Revisit if directors actually complain.
 */
function SignupLessonConverter({ form, bookings, students, today }: {
  form: SignupForm;
  bookings: SignupSlotBooking[];
  students: Student[];
  today: string;
}) {
  const me = useCurrentDirector();
  const { director } = useMyDirector(me?.email);
  const { events } = useEvents();
  const { overrides } = useRosterOverrides();
  const { lessons, addLesson } = useLessons();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<
    { people: number; lessons: number; conflicts: number; replaced: number; skipped: number } | null
  >(null);

  const plan = useMemo(
    () => planLessonsFromSignup(form, bookings, students),
    [form, bookings, students],
  );
  const through = schoolYearEnd(today);
  const myId = me ? directorEmailId(me.email) : '';

  // A standing time this director already set for one of these students, and
  // that the sign-up disagrees with. Worth saying out loud before replacing.
  const replacing = plan.planned.filter(p => {
    const held = director?.lessonSlots?.[p.student.id];
    return !!held && (held.weekday !== p.slot.weekday || held.startTime !== p.slot.startTime);
  });

  if (plan.planned.length === 0 && plan.skipped.length === 0) return null;

  async function convert() {
    if (!db || !me || busy) return;
    setBusy(true);
    setError('');
    try {
      // One write for every standing time, not one per student: the slots and
      // the assignments they qualify live on the same doc.
      const nextSlots = { ...(director?.lessonSlots ?? {}) };
      const nextAssigned = new Set(director?.assignedStudentIds ?? []);
      for (const p of plan.planned) {
        nextSlots[p.student.id] = p.slot;
        // Without this the lessons exist but the student is absent from the
        // teacher's own sheet, so the standing time is invisible where it is
        // meant to be edited.
        nextAssigned.add(p.student.id);
      }
      await updateDoc(doc(db, 'directors', directorEmailId(me.email)), {
        lessonSlots: nextSlots,
        assignedStudentIds: [...nextAssigned],
      });

      let made = 0;
      let conflicts = 0;
      let skipped = 0;
      for (const p of plan.planned) {
        const mine = lessons.filter(l => l.teacherEmail === myId && l.studentId === p.student.id);
        // Never backfill: a booked date that has already passed starts the
        // series today instead. Creating lessons in the past would file
        // ungraded sheets for weeks nobody taught.
        const from = p.firstDate > today ? p.firstDate : today;
        // Counted per person and summed: the same skip the teacher's own
        // sheet reports, for the same reason. A booking that yields fewer
        // lessons than weeks must say why.
        skipped += skippedNoSchoolDates(p.slot, mine, from, through).length;
        const payloads = lessonPayloadsFor(
          p.slot, p.student, { email: myId, name: me.name }, mine, from, through,
        );
        for (const payload of payloads) {
          if (findLessonConflicts(
            p.student.id, payload.date, payload.startTime, payload.endTime,
            events, students, overrides,
          ).length > 0) conflicts++;
          await addLesson(payload);
          made++;
        }
      }
      setResult({
        people: plan.planned.length,
        lessons: made,
        conflicts,
        replaced: replacing.length,
        skipped,
      });
      setConfirming(false);
    } catch (e) {
      setError(plainError(e, 'Could not add the lessons. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dir-signup-slots">
      <div className="dir-signup-slots-head">
        <span className="dir-signup-slots-title"><Repeat size={13} /> Weekly lessons</span>
      </div>

      {result ? (
        <>
          <p className="dir-field-hint" style={{ margin: '0 0 6px' }}>
            Added <strong>{result.people}</strong> standing {result.people === 1 ? 'time' : 'times'} and{' '}
            <strong>{result.lessons}</strong> {result.lessons === 1 ? 'lesson' : 'lessons'} through {formatDate(through)}.
            {result.replaced > 0 && ` ${result.replaced} replaced a time you had already set.`}
            {!__ORG_PERSONNEL__ && result.skipped > 0 && ` Skipped ${result.skipped} ${result.skipped === 1 ? 'week' : 'weeks'} MDCPS is closed.`}
          </p>
          {result.conflicts > 0 && (
            <p className="dir-signup-hint">
              <AlertTriangle size={13} /> {result.conflicts}{' '}
              {result.conflicts === 1 ? 'lands' : 'land'} during a rehearsal or class that student
              is expected at. Open My Lessons to cancel or move those — the Hub does not pull
              anyone out of an ensemble on its own.
            </p>
          )}
          <p className="dir-field-hint" style={{ margin: 0 }}>
            They are on your lessons calendar now, and each student&rsquo;s own calendar feed
            picks up the time on its next refresh — nobody has to subscribe to anything new.
          </p>
        </>
      ) : (
        <>
          {plan.planned.length > 0 && (
            <p className="dir-field-hint" style={{ margin: '0 0 8px' }}>
              Booked times are already on your appointments calendar as one-off events. This
              turns them into <strong>repeating lessons</strong> instead: the same day and time
              every week, from each student&rsquo;s booked date through {formatDate(through)}.
            </p>
          )}

          {plan.skipped.length > 0 && (
            <div className="dir-empty-inline">
              {plan.skipped.length} {plan.skipped.length === 1 ? 'booking cannot' : 'bookings cannot'} repeat:{' '}
              {plan.skipped.map(s => `${s.booking.studentName} — ${s.reason}`).join('; ')}.
            </div>
          )}

          {plan.planned.length > 0 && (confirming ? (
            <>
              <p className="dir-signup-hint">
                <strong>{plan.planned.length}</strong>{' '}
                {plan.planned.length === 1 ? 'student' : 'students'}, weekly through{' '}
                {formatDate(through)}. Holidays and breaks are included — cancel those on your
                own sheet. Dates that already have a lesson are left alone, cancelled ones
                included.
                {replacing.length > 0 && (
                  <> {replacing.length} of them already {replacing.length === 1 ? 'has' : 'have'} a
                  different standing time with you, which this replaces:{' '}
                  {replacing.map(p => p.student.name).join(', ')}.</>
                )}
              </p>
              <div className="dir-lessons-feed-actions">
                <button
                  type="button"
                  className="dir-btn dir-btn-primary"
                  disabled={busy}
                  onClick={() => void convert()}
                >
                  {busy ? 'Adding…' : 'Add them'}
                </button>
                <button
                  type="button"
                  className="dir-btn dir-btn-ghost"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="dir-btn dir-btn-primary" onClick={() => setConfirming(true)}>
              <Repeat size={15} /> Make these weekly lessons
            </button>
          ))}

          {error && <div className="dir-sc-error" style={{ margin: '8px 0 0' }}>⚠ {error}</div>}
        </>
      )}
    </div>
  );
}

// ── Editor ────────────────────────────────────────────────────────────

function SignupEditor({ initial, isNew, formId, ensembles, students, directors, onSave, onClose }: {
  initial: Draft;
  isNew: boolean;
  formId?: string;
  ensembles: Ensemble[];
  students: Student[];
  directors: Director[];
  onSave: (draft: Draft) => Promise<void>;
  onClose: () => void;
}) {
  // Deliberately NOT useModalA11y: this is a page now, so trapping Tab would
  // fence the user out of the app's own nav, and Escape-to-close would throw
  // away a long form on a stray keypress. Back still closes it (#back-nav).
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => registerOverlayClose(() => closeRef.current()), []);
  const me = useCurrentDirector();
  const [draft, setDraft] = useState<Draft>(initial);
  /** Typed words are asked about before they go, as in New Event. A save still closes at once. */
  // Not formChanged(): importing formGuards.ts here moves it in the school's built file.
  const typed = __ORG_PERSONNEL__ && JSON.stringify(draft) !== JSON.stringify(initial);
  const leave = () => askToClose(typed, onClose);
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  if (__ORG_PERSONNEL__) useEffect(() => { closeRef.current = leave; });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  // Stable Storage folder so a file can attach before the form doc exists.
  const [uploadId] = useState(() => formId ?? `new-${Date.now()}`);
  // A booking points at a slot's POSITION, so which positions are taken
  // governs what the builder will let the director change.
  const { bookings: slotBookings } = useSignupSlotBookings(formId ?? '');
  const bookedByQuestion = useMemo(() => takenSlotIndices(slotBookings), [slotBookings]);
  const inviteMode = draft.audienceMode === 'students';
  const openMode = draft.audienceMode === 'open';
  const inviteIds = draft.inviteStudentIds ?? [];
  const ensembleOptions = useMemo(
    () => musicEnsembles(ensembles).map(e => ({ value: e.id, label: e.name, color: ensembleColor(e) })),
    [ensembles],
  );
  const familyOptions = useMemo(
    () => INSTRUMENT_FAMILIES.map(f => ({ value: f.id, label: f.label })),
    [],
  );
  // Student Assistants are left out: a sign-up's owner is the person whose
  // working day the appointments land in, and that is never a student.
  //
  // Listing `directors` is the Owner's alone (#roles), so for everyone else
  // this arrives EMPTY — and an applied teacher, who now runs their own
  // sign-ups, would see a dropdown offering only "Nobody in particular"
  // while the draft quietly held their address. The select would show the
  // wrong thing, and one touch of it would clear their own ownership. So
  // when the viewer isn't in the list, they are added: the one owner they
  // can meaningfully pick is themselves, and that is the answer they want.
  const ownerOptions = useMemo(() => {
    const listed = directors.filter(d => directorRoles(d).some(r => r !== 'assistant'));
    if (!me?.email || listed.some(d => d.email === me.email)) return listed;
    return [{ email: me.email, name: me.name, roles: me.roles } as Director, ...listed];
  }, [directors, me]);
  const hasTimeslots = draft.questions.some(isTimeslotQuestion);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(d => ({ ...d, [key]: value }));
  }
  /** Personnel builds: a new registration starts with words to sign. They go in
   *  only while that box is empty, and come out only as they went in, so typed
   *  words are never touched. */
  function pickKind(kind: FormKind) {
    const words = registrationDraft(todayStr()).signatureStatement;
    const [from, to] = kind === 'registration' ? ['', words] : [words, undefined];
    setDraft(d => ({ ...d, formKind: kind, ...(isNew && (d.signatureStatement ?? '') === from ? { signatureStatement: to } : {}) }));
  }
  /** Name and email move together, always. The name is what students and the
   *  calendar show; the email is what routes the appointments. */
  function setOwner(email: string | undefined) {
    // ownerOptions, not `directors` — the viewer's own row may only exist
    // there (see above), and looking it up here is what keeps the stored
    // NAME right for a teacher picking themselves.
    const picked = ownerOptions.find(d => d.email === email);
    setDraft(d => ({
      ...d,
      ownerEmail: email,
      ownerName: email ? (picked?.name?.trim() || email) : undefined,
    }));
  }
  function setAudienceMode(mode: 'groups' | 'students' | 'open') {
    setDraft(d => ({
      ...d,
      audienceMode: mode === 'groups' ? undefined : mode,
      inviteStudentIds: mode === 'students' ? (d.inviteStudentIds ?? []) : [],
      // An open sign-up reaches everyone with the link, so ensemble and
      // instrument filters would be a lie sitting on the doc.
      ensembleIds: mode === 'open' ? [] : d.ensembleIds,
      families: mode === 'open' ? [] : d.families,
    }));
  }
  function toggleInviteStudent(id: string) {
    set('inviteStudentIds', inviteIds.includes(id)
      ? inviteIds.filter(x => x !== id)
      : [...inviteIds, id]);
  }
  const studentMatches = studentQuery.trim()
    ? students.filter(s => s.status === 'Active' && studentMatchesQuery(s, studentQuery)).slice(0, 8)
    : [];
  function setQuestion(i: number, patch: Partial<SignupQuestion>) {
    set('questions', draft.questions.map((q, n) => (n === i ? { ...q, ...patch } : q)));
  }
  function setQuestionReference(i: number, next: SignupQuestion['reference'] | undefined) {
    const prev = draft.questions[i]?.reference;
    if (prev?.url && prev.url !== next?.url) void deleteStoredFile(prev.url);
    setQuestion(i, { reference: next });
  }
  function removeQuestion(i: number) {
    const gone = draft.questions[i];
    if (gone?.reference?.url) void deleteStoredFile(gone.reference.url);
    set('questions', draft.questions.filter((_, n) => n !== i));
  }
  function addQuestion() {
    set('questions', [...draft.questions, { id: newQuestionId(draft.questions), label: '', type: 'short' }]);
  }
  function moveQuestion(i: number, delta: number) {
    const next = [...draft.questions];
    const j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set('questions', next);
  }

  async function handleSave() {
    if (!draft.title.trim()) return;
    if (inviteMode && inviteIds.length === 0) {
      setSaveError(__ORG_PERSONNEL__ ? 'Pick at least one player, or switch back to ensembles.' : 'Pick at least one student, or switch back to ensembles.');
      return;
    }
    // A slot booking is anchored to a student doc in firestore.rules, and an
    // open sign-up has no student doc to anchor to — the claim would be
    // rejected at send time, after the student filled the whole form in.
    // Refused here, which is the only way the combination could be created.
    if (openMode && draft.questions.some(q => q.type === 'timeslot')) {
      setSaveError(__ORG_PERSONNEL__ ? 'A form can’t offer time slots here. Remove the time slot question, then save.' : '“Anyone with the link” forms can’t offer time slots — the slot has to be held for someone on the roster. Remove the time slot question, or pick a different audience.');
      return;
    }
    // Same anchor problem for a signed PDF (#sign-pdf): storage.rules files it
    // under a student doc, and an open sign-up has none.
    if (openMode && draft.signPdf) {
      setSaveError(__ORG_PERSONNEL__ ? 'A form can’t collect a signed PDF here. Remove the PDF, then save.' : '“Anyone with the link” forms can’t collect a signed PDF — the signed form is filed under a student on the roster. Remove the PDF, or pick a different audience.');
      return;
    }
    // A question with slots/options but no label would be filtered away below.
    // Stop instead: silently deleting a built-out time slot grid is data loss.
    const unnamed = draft.questions.findIndex(q => !q.label.trim() && signupQuestionHasContent(q));
    if (unnamed >= 0) {
      setSaveError(__ORG_PERSONNEL__ ? `Question ${unnamed + 1} has no question text. Write the question, or remove it.` : `Question ${unnamed + 1} has answers or time slots but no question text — name it so it isn't dropped.`);
      return;
    }
    setSaving(true); setSaveError('');
    try {
      await whenQueued(onSave({
        ...draft,
        title: draft.title.trim(),
        intro: draft.intro?.trim() || undefined,
        // Cleared together with the email, so the form can never show a name
        // whose appointments have nowhere to go.
        ownerName: draft.ownerEmail ? draft.ownerName?.trim() || undefined : undefined,
        audienceMode: inviteMode ? 'students' : openMode ? 'open' : undefined,
        ensembleIds: inviteMode || openMode ? [] : draft.ensembleIds,
        families: inviteMode || openMode ? [] : draft.families,
        highSchoolOnly: inviteMode || openMode ? undefined : draft.highSchoolOnly || undefined,
        chaperoneVisible: draft.chaperoneVisible || undefined,
        inviteStudentIds: inviteMode ? inviteIds : [],
        // A guardian can only co-sign something the student signed first.
        guardianStatement: draft.signatureStatement?.trim() ? draft.guardianStatement?.trim() || undefined : undefined,
        signatureStatement: draft.signatureStatement?.trim() || undefined,
        formUrl: draft.formUrl?.trim() || undefined,
        signPdf: draft.signPdf ?? undefined,
        questions: draft.questions
          .filter(q => q.label.trim() || signupQuestionHasContent(q))
          .map(q => {
            if (q.type === 'timeslot') return normalizeTimeslotQuestion({ ...q, label: q.label.trim() });
            return {
              ...q,
              label: q.label.trim(),
              options: q.type === 'choice'
                ? (q.options ?? []).map(o => o.trim()).filter(Boolean)
                : undefined,
              help: q.help?.trim() || undefined,
              reference: q.reference,
              optionGrades: undefined,
              slotDefs: undefined,
            };
          }),
      }));
      onClose();
    } catch (err) {
      setSaving(false);
      setSaveError(plainError(err, 'Not saved. Check your connection, then try again.'));
    }
  }

  return (
    <div className="dir-tab-page" {...(__ORG_PERSONNEL__ && typed ? { 'data-typed': '1' } : {})}>
      <button className="dir-drawer-back" onClick={__ORG_PERSONNEL__ ? leave : onClose}>
        <ChevronLeft size={16} /> {isNew ? 'All forms' : 'Back to this form'}
      </button>
      <div className="dir-signup-detail-head">
        <h2 className="dir-signup-detail-title">{isNew ? 'New form' : 'Edit form'}</h2>
      </div>
      <div className="dir-page-body">
          <div className="dir-field">
            <label className="dir-label" htmlFor="form-kind">Kind of form</label>
            <Pick id="form-kind" className="dir-select" value={formKindOf(draft)}
              onChange={__ORG_PERSONNEL__ ? e => pickKind(e.target.value as FormKind) : e => set('formKind', e.target.value as FormKind)}>
              {/* A permission slip files its signed PDF under a student on the
                  roster; a personnel org has none, so it is not offered there. */}
              {(__ORG_PERSONNEL__ ? FORM_KINDS.filter(k => k !== 'permission') : FORM_KINDS).map(k => <option key={k} value={k}>{FORM_KIND_LABEL[k]}</option>)}
            </Pick>
            {__ORG_PERSONNEL__
              ? <div className="dir-signup-help">{FORM_KIND_HINT[formKindOf(draft)]} A label for players and for your list. {isNew ? 'A registration also starts with words to sign, under Signature.' : 'It changes nothing else.'}</div>
              : <div className="dir-signup-help">{FORM_KIND_HINT[formKindOf(draft)]} A label for {__ORG_PERSONNEL__ ? 'members' : 'students'} and for your list — it changes nothing else.</div>}
          </div>

          <div className="dir-field">
            <label className="dir-label">Title *</label>
            <LineBox className="dir-input" value={draft.title} autoFocus
              onChange={e => set('title', e.target.value)}
              placeholder={__ORG_PERSONNEL__ ? 'e.g. Concert availability: who can play?' : "e.g. All-State auditions — who's in?"} />
          </div>

          <div className="dir-field">
            <label className="dir-label" htmlFor="signup-owner">Whose form is this?</label>
            <Pick
              id="signup-owner"
              className="dir-input"
              value={draft.ownerEmail ?? ''}
              onChange={e => setOwner(e.target.value || undefined)}
            >
              <option value="">Nobody in particular</option>
              {ownerOptions.map(d => (
                <option key={d.email} value={d.email}>
                  {d.name?.trim() || d.email}{__ORG_PERSONNEL__ ? ', ' : ' — '}{directorRoleLabels(d)}
                </option>
              ))}
            </Pick>
            {(!__ORG_PERSONNEL__ || draft.ownerEmail) && <div className="dir-signup-help">
              {hasTimeslots ? (
                <>
                  Booked times sync automatically to <strong>{draft.ownerName?.trim() || 'this person'}</strong>&rsquo;s
                  calendar: in the Hub, and in their subscribed <strong>My calendar</strong>{' '}
                  (Apple Calendar, Fantastical, Google), with who booked and what the meeting is for.
                  Students see the name on the form, so they know whose time they&rsquo;re booking.
                </>
              ) : (
                __ORG_PERSONNEL__ ? 'Players see this name on the form.' : <>
                  Students see this name on the form. Add a time slot question below and the
                  booked times will land on this person&rsquo;s calendar too.
                </>
              )}
            </div>}
          </div>

          <div className="dir-field">
            <label className="dir-label">{__ORG_PERSONNEL__ ? 'What players should know' : 'What students should know'}</label>
            <RichTextArea value={draft.intro ?? ''} rows={4}
              onChange={v => set('intro', v)}
              placeholder={__ORG_PERSONNEL__ ? 'Dates, what is involved, what happens next…' : 'Dates, what auditioning involves, what happens next…'} />
          </div>

          <div className="dir-field">
            <label className="dir-label">{__ORG_PERSONNEL__ ? 'Who can fill this in' : 'Who is this for?'}</label>
            {/* The other two modes ask a person to pick their name off
                studentsPublic, which a personnel org does not publish: no
                player could ever send one (INFO-06). */}
            {__ORG_PERSONNEL__ ? null : <div className="dir-checkbox-group" style={{ marginBottom: 10 }}>
              <label className={`dir-checkbox-tag ${!inviteMode && !openMode ? 'checked' : ''}`}>
                <input type="radio" name="audience-mode" checked={!inviteMode && !openMode}
                  onChange={() => setAudienceMode('groups')} />
                Ensembles / instruments
              </label>
              <label className={`dir-checkbox-tag ${inviteMode ? 'checked' : ''}`}>
                <input type="radio" name="audience-mode" checked={inviteMode}
                  onChange={() => setAudienceMode('students')} />
                {__ORG_PERSONNEL__ ? 'Specific players' : 'Specific students'}
              </label>
              <label className={`dir-checkbox-tag ${openMode ? 'checked' : ''}`}>
                <input type="radio" name="audience-mode" checked={openMode}
                  onChange={() => setAudienceMode('open')} />
                Anyone with the link
              </label>
            </div>}

            {__ORG_PERSONNEL__ ? (
              openMode ? (
                <div className="dir-signup-help">
                  Anyone with the link can fill this in. Players also find it on their own page
                  while it is open. They type their own name, so nobody picks it from a list.
                </div>
              ) : (
                <div className="dir-signup-help">
                  No player can fill this form in: it asks them to pick their name from a
                  roster the Hub does not publish.{' '}
                  <button type="button" className="dir-btn dir-btn-ghost" onClick={() => setAudienceMode('open')}>
                    Let any player with the link fill it in
                  </button>
                </div>
              )
            ) : openMode ? (
              <div className="dir-signup-help">
                Nobody picks a name — whoever opens the link types their own, so this
                reaches people who aren’t on a roster yet (new college students,
                incoming freshmen). Share the link directly; it stays off the Hub home
                page. Because there’s no roster behind it, you’ll see a list of
                responses rather than “3 of 14”, and time slots can’t be used.
              </div>
            ) : inviteMode ? (
              <>
                <div className="dir-signup-help" style={{ marginBottom: 8 }}>
                  Only the students you add can submit. Share the link directly — this
                  won’t show on the Hub home page. The invite list stays staff-only.
                </div>
                {inviteIds.length > 0 && (
                  <div className="dir-checkbox-group" style={{ marginBottom: 8 }}>
                    {inviteIds.map(id => {
                      const s = students.find(x => x.id === id);
                      return (
                        <label key={id} className="dir-checkbox-tag checked" onClick={() => toggleInviteStudent(id)}>
                          {s?.name ?? id} ✕
                        </label>
                      );
                    })}
                  </div>
                )}
                <LineBox className="dir-input" value={studentQuery}
                  onChange={e => setStudentQuery(e.target.value)}
                  placeholder={__ORG_PERSONNEL__ ? "Search a player to add…" : "Search a student to add…"} />
                {studentMatches.length > 0 && (
                  <div className="dir-add-sub-list" style={{ marginTop: 6 }}>
                    {studentMatches.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        className="dir-ens-row dir-sc-pick"
                        onClick={() => { toggleInviteStudent(s.id); setStudentQuery(''); }}
                      >
                        <div className="dir-ens-info">
                          <div className="dir-ens-name">{s.name}</div>
                          <div className="dir-ens-sub">{s.instrument}</div>
                        </div>
                        {inviteIds.includes(s.id) ? <span className="dir-sub-badge">Added</span> : <Plus size={16} />}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="dir-signup-audience-fm">
                  <FilterMenu
                    prefix="dir"
                    allLabel="Whole program"
                    options={ensembleOptions}
                    selected={draft.ensembleIds}
                    onChange={ids => set('ensembleIds', ids)}
                    ariaLabel="Ensembles this form is for"
                  />
                </div>
                <div className="dir-signup-help">Whole program = everyone. Pick several ensembles to narrow.</div>
              </>
            )}
          </div>

          {!inviteMode && !openMode && (
          <div className="dir-field">
            <label className="dir-label">Narrow to instruments</label>
            <div className="dir-signup-audience-fm">
              <FilterMenu
                prefix="dir"
                allLabel="All instruments"
                options={familyOptions}
                selected={draft.families}
                onChange={ids => set('families', ids as InstrumentFamilyId[])}
                ariaLabel="Instrument families"
              />
            </div>
            <div className="dir-signup-help">
              All instruments = every instrument. Pick Strings to reach only the string
              players in the ensembles above — harp counts as a string. Students whose
              roster instrument is blank or unrecognized aren’t matched, so fix those on
              the Roster first.
            </div>
            {__ORG_PERSONNEL__ ? null : <label className={`dir-checkbox-tag ${draft.highSchoolOnly ? 'checked' : ''}`} style={{ marginTop: 10 }}>
              <input type="checkbox" className="tick" checked={!!draft.highSchoolOnly}
                onChange={e => set('highSchoolOnly', e.target.checked || undefined)} />
              High school students only
            </label>}
            {__ORG_PERSONNEL__ ? null : <div className="dir-signup-help">
              Leaves out college students (a grade starting with “College”) — for a district
              form like a field-trip permission slip.
            </div>}
          </div>
          )}

          {/* A personnel org has no chaperones. */}
          {__ORG_PERSONNEL__ ? null : <div className="dir-field">
            <label className={`dir-checkbox-tag ${draft.chaperoneVisible || formKindOf(draft) === 'permission' ? 'checked' : ''}`}>
              <input type="checkbox" className="tick"
                checked={!!draft.chaperoneVisible || formKindOf(draft) === 'permission'}
                disabled={formKindOf(draft) === 'permission'}
                onChange={e => set('chaperoneVisible', e.target.checked || undefined)} />
              Chaperones can see this form
            </label>
            <div className="dir-signup-help">
              {__ORG_PERSONNEL__
                ? 'Chaperones see who turned it in and who hasn’t.'
                : 'Chaperones see who turned it in and who hasn’t, and can open signed forms. Permission slips always show to them.'}
            </div>
          </div>}

          <div className="dir-field">
            <label className="dir-label">Answers needed by</label>
            <input className="dir-input" type="date" value={draft.deadline ?? ''}
              onChange={e => set('deadline', e.target.value || undefined)} />
            <div className="dir-signup-help">
              The form stops taking answers after this day. You can always give it one more day.
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Also collect</label>
            <div className="dir-checkbox-group">
              <label className={`dir-checkbox-tag ${draft.collectEmail ? 'checked' : ''}`}>
                <input type="checkbox" className="tick" checked={!!draft.collectEmail} onChange={e => set('collectEmail', e.target.checked || undefined)} />
                {__ORG_PERSONNEL__ ? 'Email' : 'Student email'}
              </label>
              <label className={`dir-checkbox-tag ${draft.collectPhone ? 'checked' : ''}`}>
                <input type="checkbox" className="tick" checked={!!draft.collectPhone} onChange={e => set('collectPhone', e.target.checked || undefined)} />
                Phone
              </label>
            </div>
            <div className="dir-signup-help">
              {openMode
                ? (__ORG_PERSONNEL__ ? 'A name is always collected.' : 'A name is always collected. Grade or year is asked for too, but stays optional — an open form reaches people for whom “9th–12th” may not be the right answer.')
                : (__ORG_PERSONNEL__ ? 'A name is always collected.' : 'Name and grade are always collected.')}
            </div>
          </div>

          <div className="dir-signup-section">Questions</div>
          {draft.questions.map((q, i) => (
            <div key={q.id} className="dir-signup-qedit">
              <div className="dir-signup-qedit-row">
                <LineBox className="dir-input" value={q.label} placeholder="Question"
                  onChange={e => setQuestion(i, { label: e.target.value })} />
                <button className="dir-tool-btn" onClick={() => moveQuestion(i, -1)} aria-label="Move up" disabled={i === 0}>↑</button>
                <button className="dir-tool-btn" onClick={() => moveQuestion(i, 1)} aria-label="Move down" disabled={i === draft.questions.length - 1}>↓</button>
                <button className="dir-tool-btn dir-btn-danger" aria-label="Remove question"
                  onClick={() => removeQuestion(i)}>
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="dir-signup-qedit-row">
                <Pick className="dir-select" value={q.type}
                  onChange={e => setQuestion(i, { type: e.target.value as SignupQuestion['type'] })}>
                  <option value="short">Short answer</option>
                  <option value="long">Long answer</option>
                  <option value="choice">Pick one</option>
                  {/* No AISO form may offer times (handleSave), so only a question that already does still says so. */}
                  {__ORG_PERSONNEL__ && q.type !== 'timeslot' ? null : <option value="timeslot">Time slot</option>}
                  <option value="yesno">Yes / No</option>
                </Pick>
                <label className={`dir-checkbox-tag ${q.required ? 'required' : 'optional'}`}>
                  <input type="checkbox" className="tick" checked={!!q.required} onChange={e => setQuestion(i, { required: e.target.checked || undefined })} />
                  {q.required ? 'Required' : 'Optional'}
                </label>
              </div>
              <LineBox className="dir-input" value={q.help ?? ''}
                placeholder="Hint under the question (optional)"
                onChange={e => setQuestion(i, { help: e.target.value || undefined })} />
              <FileUpload
                folder={`documents/signups/${uploadId}`}
                attachments={q.reference ? [q.reference] : []}
                onChange={atts => setQuestionReference(i, atts[0])}
                single
                accept="image/*,application/pdf"
                label="Attach picture or PDF"
              />
              {q.type === 'choice' && (
                <LineBox className="dir-input" value={(q.options ?? []).join(', ')}
                  placeholder="Choices, separated by commas"
                  onChange={e => setQuestion(i, { options: e.target.value.split(',').map(o => o.trim()).filter(Boolean) })} />
              )}
              {q.type === 'timeslot' && (
                <SignupSlotBuilder
                  slotDefs={q.slotDefs ?? []}
                  manualDraft={q.slotManualDraft ?? (q.slotDefs?.length ? '' : (q.options ?? []).join('\n'))}
                  optionGrades={q.optionGrades}
                  bookedIndices={bookedByQuestion.get(q.id)}
                  onChange={patch => setQuestion(i, patch)}
                />
              )}
            </div>
          ))}
          <button className="dir-btn dir-btn-ghost" onClick={addQuestion}>
            <Plus size={15} /> Add a question
          </button>

          {/* A personnel org's forms cannot be saved with a PDF to sign
              (handleSave), so it is not offered: only one already there shows. */}
          {!__ORG_PERSONNEL__ || draft.signPdf ? <div className="dir-signup-section">The official form, signed on the page</div> : null}
          {!__ORG_PERSONNEL__ || draft.signPdf ? <div className="dir-field">
            <FileUpload
              folder={`documents/signups/${uploadId}`}
              attachments={draft.signPdf ? [draft.signPdf] : []}
              onChange={atts => {
                const prev = draft.signPdf;
                set('signPdf', atts[0]);
                if (prev?.url && prev.url !== atts[0]?.url) void deleteStoredFile(prev.url);
              }}
              single
              accept="application/pdf"
              label="Attach the PDF to sign"
            />
            <div className="dir-signup-help">
              For paperwork that has to come back as the real document — a field trip
              permission form. Families see the PDF, type into its blanks, sign with a
              finger and date it, and you get their filled-in PDF back. Only directors
              can open the signed copies.
            </div>
          </div> : null}

          <div className="dir-signup-section">Signature</div>
          <div className="dir-field">
            <label className="dir-label">{__ORG_PERSONNEL__ ? 'What the signer is agreeing to' : 'What the student is agreeing to'}</label>
            <RichTextArea value={draft.signatureStatement ?? ''} rows={4}
              onChange={v => set('signatureStatement', v)}
              placeholder={__ORG_PERSONNEL__ ? 'Leave empty if no signature is needed.' : 'Leave empty to just collect names and answers — no signature.'} />
            {__ORG_PERSONNEL__ ? <div className="dir-signup-help">
              If you write something here, the player types their full name to sign, and the Hub
              records the date and time with it.
            </div> : <div className="dir-signup-help">
              Filled in = {__ORG_PERSONNEL__ ? 'the player' : 'the student'} types their full name to sign, and the Hub records
              the date and time with it.
            </div>}
          </div>
          {!__ORG_PERSONNEL__ && draft.signatureStatement?.trim() && (
            <div className="dir-field">
              <label className="dir-label">What a parent/guardian is agreeing to</label>
              <RichTextArea value={draft.guardianStatement ?? ''} rows={3}
                onChange={v => set('guardianStatement', v)}
                placeholder="Leave empty if no parent signature is needed." />
            </div>
          )}

          <div className="dir-signup-section">Extras</div>
          <div className="dir-field">
            <label className="dir-label">Link to the official form (optional)</label>
            <LineBox className="dir-input" value={draft.formUrl ?? ''}
              onChange={e => set('formUrl', e.target.value)}
              placeholder={__ORG_PERSONNEL__ ? 'https://…' : 'https://… (Drive, district site, FMEA)'} />
            <div className="dir-signup-help">
              {__ORG_PERSONNEL__
                ? 'Shown on the form’s page, so people can read the real paperwork before they sign here.'
                : 'Shown on the form’s page so students can read the real paperwork before they sign here.'}
            </div>
          </div>

          <SchedulePublishField
            publishAt={draft.publishAt}
            onChange={v => set('publishAt', v)}
            label="Open later"
          />

      </div>
      <div className="dir-page-actions">
        {saveError && <div className="dir-signup-error">⚠ {saveError}</div>}
        <div className="dir-page-actions-row">
          <button className="dir-btn dir-btn-ghost" onClick={__ORG_PERSONNEL__ ? leave : onClose}>Cancel</button>
          <button className="dir-btn dir-btn-primary" disabled={!draft.title.trim() || saving} onClick={handleSave}>
            {saving ? 'Saving…' : isNew ? 'Create form' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── helpers ───────────────────────────────────────────────────────────

/** "3 of 14 responded" needs a roster to count against. An open sign-up has
 *  none — anyone with the link may answer — so it reports what came in. */
function respondedLine(f: SignupForm | Draft, got: number, target: number): string {
  if (f.audienceMode === 'open') return `${got} ${got === 1 ? 'response' : 'responses'}`;
  return `${got} of ${target} responded`;
}

function audienceOf(f: SignupForm | Draft, audiences: Record<string, string[]> = {}) {
  const mode = f.audienceMode ?? 'groups';
  return {
    mode,
    ensembleIds: f.ensembleIds ?? [],
    families: f.families ?? [],
    highSchoolOnly: mode === 'groups' ? f.highSchoolOnly : undefined,
    studentIds: mode === 'students' && 'id' in f
      ? (audiences[f.id] ?? (f as Draft).inviteStudentIds ?? [])
      : mode === 'students'
        ? ((f as Draft).inviteStudentIds ?? [])
        : undefined,
  };
}

function toDraft(
  f: SignupForm,
  audiences: Record<string, string[]>,
  owners: Record<string, string>,
): Draft {
  const { id, ...rest } = f;
  return {
    ...rest,
    inviteStudentIds: f.audienceMode === 'students' ? (audiences[id] ?? []) : [],
    ownerEmail: owners[id],
  };
}

/** Open / scheduled / closed — the director list's three groups. */
function formGroup(f: SignupForm, today: string, now: number): 'open' | 'scheduled' | 'closed' {
  if (signupIsOpen(f, today, now)) return 'open';
  return signupIsPublished(f, now) ? 'closed' : 'scheduled';
}

/** A registration: questions plus a student and a parent signature. Every
 *  word is the director's to change before anything is saved. */
function registrationDraft(today: string): Draft {
  return {
    ...blankDraft(today),
    signatureStatement: __ORG_PERSONNEL__
      ? 'Everything I have entered above is correct, and I will meet every deadline the orchestra gives me.'
      : 'Everything I have entered above is correct, and I will meet every deadline my director gives me.',
    guardianStatement: __ORG_PERSONNEL__ ? undefined : 'I am the parent or guardian of the student above, and I give permission for them to take part.',
  };
}

function blankDraft(today: string): Draft {
  return {
    title: '',
    ensembleIds: [],
    families: [],
    deadline: addDays(today, 7),
    questions: [],
    collectEmail: true,
    createdAt: Date.now(),
  };
}

/** Stable per-question id. Answers key off it, so it must never be reused
 *  for a different question inside the same form. */
function newQuestionId(existing: SignupQuestion[]): string {
  let n = existing.length + 1;
  const taken = new Set(existing.map(q => q.id));
  while (taken.has(`q${n}`)) n++;
  return `q${n}`;
}
